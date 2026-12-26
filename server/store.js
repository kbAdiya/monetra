import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { detectRecurring, eligibleReminders, patternKey, merchantKey, nextMonth, todayInZone, dayDifference, validDate, InputError, validateTransaction } from './domain.js';

export function createStore(path = 'data/monetra.sqlite') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT 'Айгерим', reminder_days INTEGER NOT NULL DEFAULT 2);
    CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, amount_minor INTEGER NOT NULL, category TEXT NOT NULL, occurred_at TEXT NOT NULL, note TEXT NOT NULL, sample_key TEXT, UNIQUE(user_id,sample_key));
    CREATE INDEX IF NOT EXISTS tx_user ON transactions(user_id, occurred_at);
    CREATE TABLE IF NOT EXISTS decisions (user_id TEXT NOT NULL REFERENCES users(id), pattern_key TEXT NOT NULL, status TEXT NOT NULL, PRIMARY KEY(user_id,pattern_key));
    CREATE TABLE IF NOT EXISTS subscriptions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), pattern_key TEXT NOT NULL, name TEXT NOT NULL, amount_minor INTEGER NOT NULL, next_date TEXT NOT NULL, anchor_day INTEGER NOT NULL, reminder_enabled INTEGER NOT NULL DEFAULT 1, UNIQUE(user_id,pattern_key));`);

  // Savings challenges
  db.exec(`
    CREATE TABLE IF NOT EXISTS savings_challenges (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      target_minor INTEGER NOT NULL CHECK(target_minor > 0),
      saved_minor INTEGER NOT NULL DEFAULT 0 CHECK(saved_minor >= 0),
      start_date TEXT NOT NULL,
      deadline TEXT NOT NULL,
      created_at TEXT NOT NULL,
      CHECK(saved_minor <= target_minor),
      CHECK(deadline >= start_date)
    );

    CREATE INDEX IF NOT EXISTS savings_challenges_user
      ON savings_challenges(user_id);
  `);

    // Additive migration preserves existing anonymous profiles and all finance records.
  const columns = new Set(db.prepare('PRAGMA table_info(users)').all().map(x => x.name));
  for (const [name, type] of [['email', 'TEXT'], ['password_hash', 'TEXT'], ['recovery_hash', 'TEXT']]) {
    if (!columns.has(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${type}`);
  }
  if (!db.prepare('PRAGMA table_info(subscriptions)').all().some(x => x.name === 'source')) db.exec("ALTER TABLE subscriptions ADD COLUMN source TEXT NOT NULL DEFAULT 'history'");
  db.exec(`CREATE TABLE IF NOT EXISTS subscription_payments (
    user_id TEXT NOT NULL REFERENCES users(id), subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
    scheduled_date TEXT NOT NULL, transaction_id TEXT NOT NULL, PRIMARY KEY(user_id,subscription_id,scheduled_date)
  );`);
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS users_email ON users(email) WHERE email IS NOT NULL;
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, last_seen INTEGER NOT NULL, idle_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS auth_limits (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, reset_at INTEGER NOT NULL);`);
  const atomic = (fn) => { db.exec('BEGIN IMMEDIATE'); try { const result=fn(); db.exec('COMMIT'); return result; } catch(e) { db.exec('ROLLBACK'); throw e; } };
  function restoreUnpaidDates(id, subscriptionId) {
    const subscription = db.prepare('SELECT next_date, anchor_day FROM subscriptions WHERE user_id=? AND id=?').get(id, subscriptionId);
    const payments = db.prepare(`
      SELECT p.scheduled_date, t.id AS live_transaction
      FROM subscription_payments p
      LEFT JOIN transactions t ON t.id=p.transaction_id AND t.user_id=p.user_id
      WHERE p.user_id=? AND p.subscription_id=?
      ORDER BY p.scheduled_date DESC
    `).all(id, subscriptionId);
    let nextDate = subscription.next_date;
    for (const payment of payments) {
      // Undo consecutive advances from deleted payments, stopping at a surviving payment or a changed schedule.
      if (payment.live_transaction || nextMonth(payment.scheduled_date, subscription.anchor_day) !== nextDate) break;
      nextDate = payment.scheduled_date;
    }
    if (nextDate !== subscription.next_date) {
      db.prepare('UPDATE subscriptions SET next_date=? WHERE user_id=? AND id=?').run(nextDate, id, subscriptionId);
      db.prepare('DELETE FROM subscription_payments WHERE user_id=? AND subscription_id=? AND scheduled_date>=?')
        .run(id, subscriptionId, nextDate);
    }
  }

  // Older versions deleted the expense but left its payment record and advanced schedule behind.
  atomic(() => {
    const affected = db.prepare(`
      SELECT DISTINCT p.user_id, p.subscription_id FROM subscription_payments p
      WHERE NOT EXISTS (SELECT 1 FROM transactions t WHERE t.id=p.transaction_id AND t.user_id=p.user_id)
    `).all();
    for (const payment of affected) restoreUnpaidDates(payment.user_id, payment.subscription_id);
  });

  function deleteTransaction(id, transactionId) {
    const links = db.prepare('SELECT subscription_id FROM subscription_payments WHERE user_id=? AND transaction_id=?')
      .all(id, transactionId);
    const { changes } = db.prepare('DELETE FROM transactions WHERE id=? AND user_id=?').run(transactionId, id);
    if (!changes) throw new InputError('Операция не найдена.', 404);
    for (const link of links) restoreUnpaidDates(id, link.subscription_id);
  }
  const user = (id) => db.prepare('SELECT id,name,email,reminder_days AS reminderDays FROM users WHERE id=?').get(id);
  const transactions = (id) => db.prepare('SELECT id,name,amount_minor AS amountMinor,category,occurred_at AS occurredAt,note FROM transactions WHERE user_id=? ORDER BY occurred_at DESC,id').all(id);
  const subscriptions = (id) => db.prepare("SELECT id,name,amount_minor / 100.0 AS price,next_date AS nextDate,anchor_day AS anchorDay,reminder_enabled AS reminderEnabled,source,'confirmed' AS status FROM subscriptions WHERE user_id=? ORDER BY next_date,name").all(id);
  function suggestions(id) {
    const decisions = new Set(db.prepare('SELECT pattern_key FROM decisions WHERE user_id=?').all(id).map(x=>x.pattern_key));
    subscriptions(id).forEach(x=>decisions.add(patternKey(x.name,Math.round(x.price*100))));
    return detectRecurring(transactions(id)).filter(x=>!decisions.has(x.key)).map(x=>({...x,status:'unconfirmed'}));
  }
  function rejectedSuggestions(id) {
    const rejected = new Set(db.prepare("SELECT pattern_key FROM decisions WHERE user_id=? AND status='rejected'").all(id).map(x => x.pattern_key));
    const active = new Set(subscriptions(id).map(x => patternKey(x.name, Math.round(x.price * 100))));
    return detectRecurring(transactions(id)).filter(x => rejected.has(x.key) && !active.has(x.key)).map(x => ({ ...x, status: 'rejected' }));
  }
  function confirm(id, key, input) {
    const duplicate=subscriptions(id).some(x=>patternKey(x.name,Math.round(x.price*100))===patternKey(input.name,input.amountMinor)) || db.prepare('SELECT 1 FROM subscriptions WHERE user_id=? AND pattern_key=?').get(id,key);
    if(duplicate) throw new InputError('Такой повторяющийся платёж уже есть в списке.',409);
    db.prepare('INSERT INTO subscriptions(id,user_id,pattern_key,name,amount_minor,next_date,anchor_day,reminder_enabled,source) VALUES(?,?,?,?,?,?,?,?,?)').run(randomUUID(),id,key,input.name,Math.abs(input.amountMinor),input.nextDate,input.anchorDay,Number(input.reminderEnabled ?? true),input.source || 'history');
    db.prepare("INSERT OR REPLACE INTO decisions VALUES(?,?,'confirmed')").run(id,key);
    db.prepare("INSERT OR REPLACE INTO decisions VALUES(?,?,'confirmed')").run(id,patternKey(input.name,input.amountMinor));
  }
  function recordPayment(id, subscriptionId, input, today) {
    const sub = db.prepare('SELECT * FROM subscriptions WHERE id=? AND user_id=?').get(subscriptionId,id);
    if (!sub) throw new InputError('Повторяющийся платёж не найден.',404);
    if (!validDate(input.expectedDate)) throw new InputError('Укажите ожидаемую дату из расписания.');
    if (db.prepare(`
      SELECT 1 FROM subscription_payments p
      JOIN transactions t ON t.id=p.transaction_id AND t.user_id=p.user_id
      WHERE p.user_id=? AND p.subscription_id=? AND p.scheduled_date=?
    `).get(id, subscriptionId, input.expectedDate)) {
      if (sub.next_date === input.expectedDate) throw new InputError('За эту дату оплата уже записана. Исправьте следующую ожидаемую дату.',409);
      return;
    }
    if (sub.next_date !== input.expectedDate || typeof input.expectedPrice !== 'number' || Math.round(input.expectedPrice * 100) !== sub.amount_minor) throw new InputError('Расписание изменилось. Обновите список перед записью оплаты.',409);
    const next = nextMonth(sub.next_date,sub.anchor_day);
    if (!validDate(next)) throw new InputError('Следующая дата выходит за допустимый диапазон.');
    const transaction = validateTransaction({ name:sub.name,amount:-sub.amount_minor/100,category:'Подписки',occurredAt:input.occurredAt,note:`Оплата подписки за ${sub.next_date}` },today);
    const txId = add(id,transaction);
    db.prepare(`
      INSERT INTO subscription_payments VALUES(?,?,?,?)
      ON CONFLICT(user_id, subscription_id, scheduled_date) DO UPDATE SET transaction_id=excluded.transaction_id
    `).run(id, subscriptionId, input.expectedDate, txId);
    db.prepare('UPDATE subscriptions SET next_date=? WHERE id=? AND user_id=?').run(next,subscriptionId,id);
  }
  function findSubscription(id, input) {
    const key = patternKey(input.name, input.amountMinor);
    return db.prepare('SELECT * FROM subscriptions WHERE user_id=? AND pattern_key=?').get(id, key)
      || db.prepare('SELECT * FROM subscriptions WHERE user_id=?').all(id)
        .find(item => merchantKey(item.name) === merchantKey(input.name) && item.amount_minor === Math.abs(input.amountMinor));
  }
  function enableRecurrence(id, input) {
    if (findSubscription(id, input)) return;
    const key = patternKey(input.name, input.amountMinor);
    const latest = transactions(id).find(item => item.amountMinor < 0 && patternKey(item.name, item.amountMinor) === key);
    const anchorDay = Number(input.occurredAt.slice(8, 10));
    confirm(id, key, { ...input, nextDate: nextMonth(latest.occurredAt.slice(0, 10), anchorDay), anchorDay });
  }
  function add(id, input, sampleKey = null) {
    const txId = randomUUID();
    const inserted = db.prepare('INSERT OR IGNORE INTO transactions VALUES(?,?,?,?,?,?,?,?)').run(txId,id,input.name,input.amountMinor,input.category,input.occurredAt,input.note,sampleKey);
    if (!inserted.changes) return;
    const existing = findSubscription(id, input);
    if (input.amountMinor < 0 && existing && input.occurredAt.slice(0,10) >= existing.next_date) {
      db.prepare('UPDATE subscriptions SET next_date=? WHERE id=?').run(nextMonth(input.occurredAt.slice(0,10),existing.anchor_day),existing.id);
    } else if (input.recurring && !existing) {
      enableRecurrence(id, input);
    }
    return txId;
  }

  // Savings Challenges

  function savingsChallenges(id) {
    return db.prepare(`
      SELECT id, name,
        target_minor AS targetMinor,
        saved_minor AS savedMinor,
        start_date AS startDate,
        deadline,
        created_at AS createdAt
      FROM savings_challenges
      WHERE user_id=?
      ORDER BY created_at DESC
    `).all(id);
  }

  function createSavingsChallenge(id, input, today = todayInZone()) {
    const name = typeof input?.name === 'string'
      ? input.name.trim()
      : '';

    if (!name || name.length > 100) {
      throw new InputError('Укажите название челленджа.');
    }

    const targetMinor = Math.round(input.target * 100);

    if (
      typeof input.target !== 'number' ||
      !Number.isSafeInteger(targetMinor) ||
      targetMinor <= 0
    ) {
      throw new InputError('Укажите корректную целевую сумму.');
    }

    if (!validDate(input.deadline) || input.deadline < today) {
      throw new InputError('Укажите корректную дату завершения.');
    }

    const challengeId = randomUUID();

    db.prepare(`
      INSERT INTO savings_challenges
      (id, user_id, name, target_minor, saved_minor,
       start_date, deadline, created_at)
      VALUES (?, ?, ?, ?, 0, ?, ?, ?)
    `).run(
      challengeId,
      id,
      name,
      targetMinor,
      today,
      input.deadline,
      new Date().toISOString()
    );

    return challengeId;
  }

  function addChallengeSavings(id, challengeId, amount) {
    const amountMinor = Math.round(amount * 100);

    if (
      typeof amount !== 'number' ||
      !Number.isSafeInteger(amountMinor) ||
      amountMinor <= 0
    ) {
      throw new InputError('Укажите корректную сумму пополнения.');
    }

    return atomic(() => {
      const challenge = db.prepare(`
        SELECT target_minor, saved_minor
        FROM savings_challenges
        WHERE id=? AND user_id=?
      `).get(challengeId, id);

      if (!challenge) {
        throw new InputError('Челлендж не найден.', 404);
      }

      if (amountMinor > challenge.target_minor - challenge.saved_minor) {
        throw new InputError('Сумма превышает остаток до цели.');
      }

      // Check available balance
      const today = todayInZone();

      const balanceMinor = transactions(id)
        .filter(item => item.occurredAt.slice(0, 10) <= today)
        .reduce((sum, item) => sum + item.amountMinor, 0);

      const reservedMinor = savingsChallenges(id)
        .reduce((sum, item) => sum + item.savedMinor, 0);

      const availableMinor = balanceMinor - reservedMinor;

      if (amountMinor > availableMinor) {
        throw new InputError(
          'Недостаточно свободных средств для пополнения.'
        );
      }

      db.prepare(`
        UPDATE savings_challenges
        SET saved_minor = saved_minor + ?
        WHERE id=? AND user_id=?
      `).run(amountMinor, challengeId, id);
    });
  }

  function deleteSavingsChallenge(id, challengeId) {
    const result = db.prepare(`
      DELETE FROM savings_challenges
      WHERE id=? AND user_id=?
    `).run(challengeId, id);

    if (!result.changes) {
      throw new InputError('Челлендж не найден.', 404);
    }
  }


  function state(id, today = todayInZone()) {
    const tx = transactions(id);
    const subs = subscriptions(id).map(s=>{ const raw=db.prepare('SELECT pattern_key FROM subscriptions WHERE id=? AND user_id=?').get(s.id,id); return {...s,hasHistory:tx.some(x=>x.amountMinor<0 && (patternKey(x.name,x.amountMinor)===raw.pattern_key || (merchantKey(x.name)===merchantKey(s.name) && Math.abs(x.amountMinor)===Math.round(s.price*100))))}; });
    const profile = user(id);
    return { profile, today, savingsChallenges: savingsChallenges(id), transactions:tx.map(x=>({...x,amount:x.amountMinor/100,recurring:x.amountMinor<0 && subs.some(s=>merchantKey(s.name)===merchantKey(x.name) && Math.round(s.price*100)===Math.abs(x.amountMinor))})), subscriptions:subs, suggestions:suggestions(id), rejectedSuggestions:rejectedSuggestions(id), reminders:eligibleReminders(subs.filter(x=>x.reminderEnabled),profile.reminderDays,today), forecastTotal:subs.filter(x=>validDate(x.nextDate) && dayDifference(x.nextDate,today)>=0 && dayDifference(x.nextDate,today)<=30).reduce((sum,x)=>sum+Math.round(x.price*100),0)/100 };
  }
  
  return {
    db,
    atomic,
    user,
    transactions,
    subscriptions,
    suggestions,
    rejectedSuggestions,
    confirm,
    recordPayment,
    deleteTransaction,
    add,
    enableRecurrence,
    state,
    savingsChallenges,
    createSavingsChallenge,
    addChallengeSavings,
    deleteSavingsChallenge,
    createUser: () => {
      const id = randomUUID();
      db.prepare('INSERT INTO users(id,name) VALUES(?,?)')
        .run(id, 'Айгерим');
      return id;
    },
    close: () => db.close()
  };

}
