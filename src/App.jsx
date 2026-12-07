import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, BriefcaseBusiness, CarFront, ChevronDown, Cloud, Coffee, CreditCard, LayoutDashboard, ListFilter, Music2, Play, Plus, Search, Settings, ShoppingBasket, Sparkles, Trash2, TrendingUp, Tv, WalletCards, X, CalendarClock, Bell, Pencil, Check } from 'lucide-react';
import { categories, subscriptionTemplates } from './data.js';
import { request, clearAuth } from './api.js';
import AuthScreen, { AccountSecurity, RecoveryNotice } from './Auth.jsx';
import SubscriptionManager from './SubscriptionManager.jsx';
import { Modal, PageView, Reveal, Toast, transitionView } from './Motion.jsx';

const icons = { coffee: Coffee, briefcase: BriefcaseBusiness, shopping: ShoppingBasket, car: CarFront, play: Play, music: Music2, tv: Tv, cloud: Cloud };
const money = value => `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 }).format(Math.abs(value))} ₸`;
const signedMoney = value => `${value < 0 ? '−' : ''}${money(value)}`;
const dateLabel = value => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${value.slice(0, 10)}T12:00:00`));
const dayDiff = (date, today) => Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
const dueLabel = (date, today) => { const days = dayDiff(date, today); return days < 0 ? `Ожидалась ${dateLabel(date)}` : days === 0 ? 'Ожидается сегодня' : `Через ${days} дн. · ${dateLabel(date)}`; };
const localNow = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const iconFor = item => item.amount > 0 ? 'briefcase' : ({ 'Еда и напитки': 'coffee', Продукты: 'shopping', Транспорт: 'car', Подписки: 'play' }[item.category] || 'wallet');
const legacyData = () => { try { return JSON.parse(localStorage.getItem('monetra-demo-v2')) || {}; } catch { return {}; } };

function Icon({ name, small, color }) { const Item = icons[name] || WalletCards; return <span className={`transaction-icon ${small ? 'small' : ''} ${color || ''}`}><Item size={small ? 17 : 20} /></span>; }
function Nav({ active, icon: Item, children, onClick }) { return <button onClick={onClick} className={`nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}><Item size={19} />{children}</button>; }
function Row({ item, remove, edit, busy }) { return <div className={`transaction-row ${remove ? 'with-actions' : ''}`}><Icon name={iconFor(item)} /><div className="transaction-copy"><strong>{item.name}{item.recurring && <em className="recurring-badge">Повтор</em>}</strong><span>{dateLabel(item.occurredAt)} · {item.occurredAt.slice(11, 16)} · {item.category}{item.note ? ` · ${item.note}` : ''}</span></div><span className={`amount ${item.amount > 0 ? 'positive' : ''}`}>{item.amount > 0 ? '+' : '−'}{money(item.amount)}</span>{edit && <button disabled={busy} className="edit-button" aria-label={`Редактировать операцию ${item.name}`} onClick={() => edit(item)}><Pencil size={16} /></button>}{remove && <button disabled={busy} className="delete-button" aria-label={`Удалить операцию ${item.name}`} onClick={() => remove(item.id)}><Trash2 size={16} /></button>}</div>; }

function TransactionForm({ save, close, busy, today, initial = null }) {
  const [kind, setKind] = useState(initial?.amount > 0 ? 'income' : 'expense');
  const [amount, setAmount] = useState(initial ? String(Math.abs(initial.amount)) : ''), [name, setName] = useState(initial?.name || ''), [category, setCategory] = useState(initial?.category || 'Еда и напитки');
  const [note, setNote] = useState(initial?.note || ''), [occurredAt, setOccurredAt] = useState(initial?.occurredAt || localNow()), [recurring, setRecurring] = useState(Boolean(initial?.recurring));
  const [picker, setPicker] = useState(false), [error, setError] = useState('');
  const submit = async event => {
    event.preventDefault(); setError('');
    const value = Number(amount.replace(',', '.'));
    if (!name.trim()) return setError('Введите название продавца или источника дохода.');
    if (!Number.isFinite(value) || value <= 0) return setError('Введите сумму больше нуля.');
    const ok = await save({ name: name.trim(), amount: kind === 'income' ? value : -value, category, note, occurredAt, recurring: kind === 'expense' && recurring });
    if (ok) { setAmount(''); setName(''); setNote(''); setRecurring(false); }
  };
  const choose = template => { setKind('expense'); setCategory('Подписки'); setAmount(String(template.price)); setName(template.name); setRecurring(true); setPicker(false); };
  return <form className="add-panel" onSubmit={submit}><fieldset disabled={busy}><div className="panel-heading"><div><span className="section-kicker">Ваша запись</span><h2>{initial ? 'Изменить операцию' : 'Новая операция'}</h2></div>{close && <button type="button" aria-label="Закрыть форму" className="icon-button" onClick={close}><X size={18} /></button>}</div><div className="switcher"><button type="button" className={kind === 'expense' ? 'selected' : ''} onClick={() => { setKind('expense'); setCategory('Еда и напитки'); setRecurring(false); }}>Расход</button><button type="button" className={kind === 'income' ? 'selected income-selected' : ''} onClick={() => { setKind('income'); setCategory('Доходы'); setRecurring(false); }}>Доход</button></div>{!initial && kind === 'expense' && <><button type="button" className="subscription-picker-button" aria-expanded={picker} onClick={() => setPicker(!picker)}><Sparkles size={16} />Подписка из готовых примеров<ChevronDown size={16} /></button><Reveal open={picker}><div className="template-picker">{subscriptionTemplates.map(t => <button type="button" key={t.id} onClick={() => choose(t)}><Icon name={t.icon} small color={t.color} /><span>{t.name}<small>{money(t.price)} в месяц</small></span><Plus size={15} /></button>)}</div></Reveal></>}<label>{kind === 'income' ? 'Источник дохода' : 'Продавец или сервис'}<input required value={name} onChange={e => setName(e.target.value)} maxLength={120} placeholder="Например, Spotify" /></label><label>Сумма<div className="input-wrap"><input type="number" required min="0.01" max="1000000000" step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0" /><span>₸</span></div></label><label>Категория<div className="select-wrap"><select value={category} onChange={e => { setCategory(e.target.value); setRecurring(e.target.value === 'Подписки'); }}>{categories.filter(c => kind === 'income' ? c === 'Доходы' : c !== 'Доходы').map(c => <option key={c}>{c}</option>)}</select><ChevronDown size={16} /></div></label><label>Дата и время<input type="datetime-local" required max={`${today}T23:59`} value={occurredAt} onChange={e => setOccurredAt(e.target.value)} /></label><label>Комментарий<input value={note} maxLength={500} onChange={e => setNote(e.target.value)} placeholder="Необязательный комментарий" /></label>{kind === 'expense' && <label className="recurring-toggle"><input type="checkbox" checked={recurring} onChange={e => setRecurring(e.target.checked)} /><span><b>Повторять каждый месяц</b><small>Подтверждаю этот повторяющийся платёж. Можно отключить независимо от категории.</small></span></label>}{error && <p className="form-error" role="alert">{error}</p>}<button className="primary-button"><Check size={19} />{busy ? 'Сохранение…' : initial ? 'Сохранить изменения' : 'Добавить операцию'}</button></fieldset></form>;
}

function PaymentEditor({ item, submit, cancel, busy, suggestion }) {
  const [name, setName] = useState(item.name), [price, setPrice] = useState(String(item.price)), [date, setDate] = useState(item.nextDate);
  const [enabled, setEnabled] = useState(Boolean(item.reminderEnabled ?? true));
  return <form className="payment-editor" onSubmit={event => { event.preventDefault(); submit({ name, price: Number(price), nextDate: date, ...(!suggestion ? { reminderEnabled: enabled } : {}) }); }}><fieldset disabled={busy}><label>Продавец или сервис<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} /></label><label>Сумма<input type="number" required min="0.01" max="1000000000" step="0.01" value={price} onChange={e => setPrice(e.target.value)} /></label><label>Следующая ожидаемая оплата<input type="date" required min="2000-01-01" max="2100-12-31" value={date} onChange={e => setDate(e.target.value)} /></label>{!suggestion && <label className="recurring-toggle"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} /><span>Напоминать об оплате</span></label>}<div className="action-row"><button className="primary-button"><Check size={16} />{suggestion ? 'Сохранить и подтвердить' : 'Сохранить'}</button><button type="button" className="secondary-button" onClick={cancel}>Отмена</button></div></fieldset></form>;
}

function Suggestions({ items, review, busy, today }) {
  const [editing, setEditing] = useState(null);
  return <section className="surface"><div className="section-head"><div><span className="section-kicker">Анализ истории</span><h2>Возможные подписки</h2></div><Sparkles size={20} className="sparkle" /></div><p className="muted rule-note">Заметили похожие платежи. Проверьте их, прежде чем добавить в расписание.</p><details className="detection-rule"><summary>Как мы определяем повтор</summary><p>Один продавец, одинаковая сумма и минимум три последовательных месяца. Допуск даты — 3 дня с учётом конца месяца.</p></details>{items.length ? items.map(item => <article className="suggestion" key={item.key}><div className="suggestion-head"><div><h3>{item.name}<em className="recurring-badge">Не подтверждено</em></h3><p>{item.occurrences} месяца · {dueLabel(item.nextDate, today)}</p></div><strong className="negative">{money(item.price)}</strong></div><details><summary>Платежи, на которых основано предложение</summary><ul>{item.evidence.map(tx => <li key={tx.id}>{dateLabel(tx.occurredAt)} · {money(tx.amount)}</li>)}</ul></details>{editing === item.key ? <PaymentEditor item={item} busy={busy} suggestion cancel={() => setEditing(null)} submit={async correction => { if (await review(item, 'confirm', correction)) setEditing(null); }} /> : <div className="action-row"><button disabled={busy} className="secondary-button confirm-button" onClick={() => review(item, 'confirm')}><Check size={15} />Подтвердить</button><button disabled={busy} className="secondary-button" onClick={() => setEditing(item.key)}><Pencil size={14} />Исправить</button><button disabled={busy} className="text-button" onClick={() => review(item, 'reject')}>Отклонить</button></div>}</article>) : <div className="empty">Новых предложений пока нет. Добавьте историю платежей или загрузите демонстрационные данные.</div>}</section>;
}

function Subscriptions({ state, update, remove, busy, compact = false }) {
  const [selectedId, setSelectedId] = useState(null), [editing, setEditing] = useState(false);
  const selected = state.subscriptions.find(x => x.id === selectedId);
  return <section className="surface subscriptions"><div className="section-head"><div><span className="section-kicker">Подтверждено вами</span><h2>Ближайшие списания</h2></div><CalendarClock size={20} className="sparkle" /></div><p className="muted">Ожидаемые даты — прогноз. Monetra не списывает деньги и не отменяет услуги.</p><div className="upcoming-total"><span>Прогноз на следующие 30 дней</span><strong>−{money(state.forecastTotal)}</strong></div>{state.subscriptions.length ? <div className="subscription-grid">{state.subscriptions.map(item => <button className={`subscription-card ${dayDiff(item.nextDate, state.today) < 0 ? 'overdue' : ''}`} key={item.id} aria-pressed={selectedId === item.id} onClick={() => { setSelectedId(item.id); setEditing(false); }}><Icon name="play" small /><div><strong>{item.name}</strong><span>{dueLabel(item.nextDate, state.today)}</span>{!item.hasHistory && item.source !== 'manual' && <span className="negative">Нет операции в истории</span>}</div><strong className="subscription-price">−{money(item.price)}</strong></button>)}</div> : <div className="empty">Подтвердите возможную подписку или включите повтор при добавлении операции.</div>}<Reveal open={Boolean(selected)}>{selected && <div className="payment-detail" key={selected.id}><button aria-label="Закрыть подробности" className="icon-button" onClick={() => setSelectedId(null)}><X size={16} /></button><span className="section-kicker">Повторяющийся платёж</span><h3>{selected.name}</h3>{!selected.hasHistory && selected.source !== 'manual' && <p className="negative">Связанная операция удалена из истории. Подписка может продолжать списываться — проверьте её у поставщика услуги.</p>}{editing ? <PaymentEditor key={selected.id} item={selected} busy={busy} cancel={() => setEditing(false)} submit={async values => { if (await update(selected.id, values)) setEditing(false); }} /> : <><p><b>Следующая ожидаемая оплата:</b> {dateLabel(selected.nextDate)}</p><p><b>Сумма:</b> −{money(selected.price)}</p><p><b>Повтор:</b> каждый месяц, {selected.anchorDay}-го числа; в коротком месяце — в последний день.</p><p><b>Напоминания:</b> {selected.reminderEnabled ? 'включены' : 'выключены'}</p>{dayDiff(selected.nextDate, state.today) < 0 && <p className="negative">Дата прошла. Проверьте платёж и исправьте ожидаемую дату при необходимости.</p>}<div className="action-row"><button disabled={busy} className="secondary-button" onClick={() => setEditing(true)}><Pencil size={14} />Изменить</button><button disabled={busy} className="text-button" onClick={() => remove(selected.id)}>Убрать из повторяющихся</button></div></>}</div>}</Reveal>{!compact && <p className="muted footer-note">Удаление операции из истории не отменяет подтверждённое вами расписание. Его можно убрать отдельно.</p>}</section>;
}

function Reminders({ state }) {
  if (!state.reminders.length) return null;
  return <section className="reminder-banner" aria-label="Напоминания об оплате"><Bell size={21} /><div><h2>Проверьте предстоящие оплаты</h2>{state.reminders.map(item => <p key={item.id}><b>{item.name}</b> · {money(item.price)} · {dueLabel(item.nextDate, state.today)}</p>)}<small>Только подтверждённые платежи в пределах {state.profile.reminderDays} дн. Окно можно изменить в настройках.</small></div></section>;
}

function BalanceChart({ transactions }) {
  const amounts = [...transactions].sort((a,b) => a.occurredAt.localeCompare(b.occurredAt)).map(x => x.amount);
  let balance = 0; const values = [0, ...amounts.map(x => (balance = Math.round((balance + x) * 100) / 100))];
  const min = Math.min(...values), max = Math.max(...values), range = max - min || 1;
  const points = values.map((v,i) => `${4 + i / Math.max(1, values.length - 1) * 400},${108 - (v - min) / range * 100}`).join(' ');
  return <div className="chart"><div className="chart-labels"><strong>Баланс по вашей истории</strong></div><svg role="img" aria-label="Изменение баланса по операциям" viewBox="0 0 410 116"><polyline points={points} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" /></svg></div>;
}

function Dashboard({ state, actions, busy, go }) {
  const income = state.transactions.filter(x => x.amount > 0).reduce((s,x) => s + Math.round(x.amount*100), 0)/100;
  const expense = state.transactions.filter(x => x.amount < 0).reduce((s,x) => s - Math.round(x.amount*100), 0)/100;
  return <><header><div><p className="date">{new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(state.today + 'T12:00:00'))}</p><h1>Добрый день, {state.profile.name}</h1><p className="welcome">Ваши финансы и ожидаемые платежи в одном месте.</p></div><span className="avatar">{state.profile.name.slice(0,1).toUpperCase()}</span></header><Reminders state={state} /><section className="balance-card"><div><span className="section-kicker">Общий баланс</span><h2>{signedMoney(income - expense)}</h2><p className="balance-change"><Check size={17} /><strong>Сохранено</strong> в базе данных</p></div><BalanceChart transactions={state.transactions} /></section><div className="demo-strip"><span>Без подключения банка. Можно начать с демонстрационной истории.</span><button disabled={busy} className="secondary-button" onClick={actions.samples}>Загрузить примеры</button></div><div className="content-grid"><div className="left-column"><section className="surface transactions"><div className="section-head"><div><span className="section-kicker">Движение денег</span><h2>Последние операции</h2></div><button className="text-button" onClick={() => go('operations')}>Все операции<ArrowUpRight size={16} /></button></div>{state.transactions.length ? state.transactions.slice(0,5).map(item => <Row key={item.id} item={item} />) : <div className="empty">Добавьте первую операцию или загрузите примеры.</div>}</section><Suggestions items={state.suggestions} review={actions.review} busy={busy} today={state.today} /><Subscriptions state={state} update={actions.update} remove={actions.removeSubscription} busy={busy} compact /></div><aside className="right-column"><TransactionForm save={actions.add} today={state.today} busy={busy} /><section className="summary"><span className="section-kicker">Все операции</span><h2>Итоги</h2><div><span className="summary-icon income"><ArrowDownLeft size={18} /></span><p>Доходы</p><strong className="positive">+{money(income)}</strong></div><div><span className="summary-icon expense"><ArrowUpRight size={18} /></span><p>Расходы</p><strong className="negative">−{money(expense)}</strong></div><div><span className="summary-icon rest">=</span><p>Осталось</p><strong>{signedMoney(income-expense)}</strong></div></section></aside></div></>;
}

function Operations({ transactions, remove, update, busy, open, today }) {
  const [query, setQuery] = useState(''), [filter, setFilter] = useState('Все'), [from, setFrom] = useState(''), [to, setTo] = useState(''), [editing, setEditing] = useState(null);
  const items = transactions.filter(x => (filter === 'Все' || x.category === filter) && (!from || x.occurredAt.slice(0,10) >= from) && (!to || x.occurredAt.slice(0,10) <= to) && `${x.name} ${x.note} ${x.category}`.toLocaleLowerCase('ru-RU').includes(query.trim().toLocaleLowerCase('ru-RU')));
  const reset = () => { setQuery(''); setFilter('Все'); setFrom(''); setTo(''); };
  return <><div className="page-title"><span className="section-kicker">История</span><h1>Все операции</h1><p>Ищите, фильтруйте, редактируйте и удаляйте записи.</p></div><button className="secondary-button page-add" onClick={open}><Plus size={17} />Добавить операцию</button><section className="surface all-transactions"><div className="filter-row"><label className="search"><Search size={17} /><input aria-label="Поиск по операциям" value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по операциям" /></label><label className="filter-select"><ListFilter size={17} /><select aria-label="Фильтр по категории" value={filter} onChange={e => setFilter(e.target.value)}><option>Все</option>{categories.map(c => <option key={c}>{c}</option>)}</select></label></div><div className="date-filter-row"><label>С даты<input aria-label="Дата с" type="date" value={from} max={to || today} onChange={e => setFrom(e.target.value)} /></label><label>По дату<input aria-label="Дата по" type="date" value={to} min={from || undefined} max={today} onChange={e => setTo(e.target.value)} /></label></div><div className="results-summary"><span>Найдено операций: {items.length}</span>{(query || filter !== 'Все' || from || to) && <button type="button" className="text-button" onClick={reset}>Сбросить фильтры</button>}</div>{items.length ? items.map(x => <Row key={x.id} item={x} remove={remove} edit={setEditing} busy={busy} />) : <div className="empty">Ничего не найдено.</div>}</section><Modal open={Boolean(editing)} onClose={() => setEditing(null)} busy={busy} label="Редактировать операцию"><>{editing && <TransactionForm key={editing.id} initial={editing} today={today} busy={busy} close={() => setEditing(null)} save={async value => { const ok = await update(editing.id, value); if (ok) setEditing(null); return ok; }} />}</></Modal></>;
}

function Analytics({ state }) {
  const [period, setPeriod] = useState('month');
  const start = new Date(state.today + 'T00:00:00Z');
  if (period === 'week') start.setUTCDate(start.getUTCDate()-6);
  if (period === 'month') start.setUTCDate(1);
  if (period === 'year') { start.setUTCMonth(0); start.setUTCDate(1); }
  const begin = start.toISOString().slice(0,10);
  const data = state.transactions.filter(x => x.occurredAt.slice(0,10) >= begin && x.occurredAt.slice(0,10) <= state.today);
  const expenses = data.filter(x => x.amount < 0);
  const total = expenses.reduce((s,x)=>s-Math.round(x.amount*100),0)/100, income = data.filter(x=>x.amount>0).reduce((s,x)=>s+Math.round(x.amount*100),0)/100;
  const groups = Object.entries(expenses.reduce((s,x)=>{s[x.category]=(s[x.category]||0)-Math.round(x.amount*100);return s;},{})).sort((a,b)=>b[1]-a[1]);
  return <><div className="page-title"><span className="section-kicker">Ваши данные</span><h1>Аналитика расходов</h1><p>Последние 7 дней, текущий календарный месяц или год.</p></div><section className="surface analytics"><div className="period-tabs">{[['week','Неделя'],['month','Месяц'],['year','Год']].map(([id,label])=><button key={id} className={period===id?'active':''} onClick={()=>setPeriod(id)}>{label}</button>)}</div><div className="metrics"><div><span>Расходы</span><strong className="negative">−{money(total)}</strong></div><div><span>Доходы</span><strong className="positive">+{money(income)}</strong></div><div><span>Осталось</span><strong>{signedMoney(income-total)}</strong></div></div><div className="recurring-insight"><span>Прогноз подтверждённых платежей на 30 дней</span><strong>−{money(state.forecastTotal)}</strong><small>Каждое расписание учитывается один раз. Неподтверждённые и просроченные даты в прогноз не входят.</small></div><div className="next-payment-list"><h2>Следующие оплаты</h2>{state.subscriptions.length ? state.subscriptions.map(x=><div key={x.id}><span>{x.name}<small>{dueLabel(x.nextDate,state.today)}</small></span><strong>−{money(x.price)}</strong></div>) : <p className="muted">Пока нет подтверждённых повторяющихся платежей.</p>}</div><h2>Расходы по категориям</h2>{groups.length ? <div className="category-bars">{groups.map(([category,minor])=><div key={category}><span>{category}</span><div className="bar-track"><i style={{width:`${minor/100/total*100}%`}} /></div><strong>{money(minor/100)}</strong></div>)}</div> : <div className="empty">За этот период расходов нет.</div>}</section></>;
}

function SettingsPage({ state, save, busy, importLocal, onAuthResult, onLogout, onSecurityBusy }) {
  const [name,setName]=useState(state.profile.name), [days,setDays]=useState(state.profile.reminderDays);
  const legacy=legacyData();
  return <><div className="page-title"><span className="section-kicker">Профиль</span><h1>Настройки</h1><p>Настройки и операции привязаны к вашему аккаунту.</p></div><form className="surface settings-form" onSubmit={e=>{e.preventDefault();save({name,reminderDays:Number(days)});}}><fieldset disabled={busy}><label>Ваше имя<input required value={name} maxLength={40} onChange={e=>setName(e.target.value)} /></label><label>Напоминать за сколько дней<input type="number" min="0" max="30" required value={days} onChange={e=>setDays(e.target.value)} /></label><p className="muted footer-note">0 — только в день оплаты. Напоминания появляются внутри приложения, когда оно открыто.</p><button className="primary-button">Сохранить настройки</button></fieldset></form><AccountSecurity email={state.profile.email} onResult={onAuthResult} onLogout={onLogout} busy={busy} onBusyChange={onSecurityBusy} />{Array.isArray(legacy.transactions) && legacy.transactions.length > 0 && <section className="surface import-panel"><h2>Операции из прежней версии</h2><p>В этом браузере найдено {legacy.transactions.length} записей. Перенесите их в текущий аккаунт. Исходная история в браузере сохранится; повторный перенос не создаёт копий.</p><button disabled={busy} className="secondary-button" onClick={()=>importLocal(legacy.transactions)}>Перенести операции</button></section>}</>;
}

export default function App() {
  const [state, setState] = useState(null), [page, setPage] = useState('dashboard'), [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [authStatus, setAuthStatus] = useState('loading'), [legacy, setLegacy] = useState({});
  const [authMessage, setAuthMessage] = useState(''), [recoveryCode, setRecoveryCode] = useState(null);
  const pending = useRef(false), revision = useRef(0), requestedPage = useRef('dashboard');
  const pages = [['dashboard', 'Обзор', LayoutDashboard], ['operations', 'Операции', CreditCard], ['recurring', 'Повторяющиеся', CalendarClock], ['analytics', 'Аналитика', TrendingUp], ['settings', 'Настройки', Settings]];

  function applyState(data) {
    const { recoveryCode: code, csrfToken, ...finance } = data;
    setState(finance);
    if (code) setRecoveryCode(code);
  }
  function endSession(message) {
    revision.current++;
    clearAuth(); setState(null); setModal(false); setPage('dashboard'); requestedPage.current = 'dashboard';
    setAuthStatus('guest'); setRecoveryCode(null); setError(''); setNotice(''); setAuthMessage(message || '');
  }
  function authenticated(data) {
    revision.current++; applyState(data); setAuthStatus('authenticated');
    setAuthMessage(''); setError(''); setNotice(''); setPage('dashboard'); requestedPage.current = 'dashboard';
  }
  async function refresh() {
    if (pending.current) return;
    const version = ++revision.current;
    try {
      const session = await request('/auth/session');
      if (version !== revision.current || pending.current) return;
      if (!session.user) { setLegacy(session); endSession(); return; }
      const data = await request('/state');
      if (version === revision.current && !pending.current) { applyState(data); setAuthStatus('authenticated'); setError(''); }
    } catch (e) {
      if (version === revision.current) {
        if (e.status === 401) endSession('Сеанс завершён. Войдите снова.'); else setError(e.message);
      }
    }
  }
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); revision.current++; };
  }, []);
  useEffect(() => {
    document.title = authStatus === 'authenticated' ? `${pages.find(x => x[0] === page)?.[1]} · Monetra` : 'Monetra — личные финансы';
  }, [page, authStatus]);

  function navigate(next) {
    if (next === requestedPage.current) return;
    requestedPage.current = next;
    transitionView(() => { setModal(false); setPage(next); });
  }
  async function mutate(path, method, body, message) {
    if (pending.current) return false;
    pending.current = true; revision.current++; setBusy(true); setError(''); setNotice('');
    try { applyState(await request(path, { method, body })); setNotice(message); return true; }
    catch (e) { if (e.status === 401) endSession('Сеанс завершён. Войдите снова.'); else setError(e.message); return false; }
    finally { pending.current = false; setBusy(false); }
  }
  async function logout(message, all = false) {
    if (message) { endSession(message); return; }
    if (pending.current) return;
    pending.current = true; revision.current++; setBusy(true);
    try { await request(all ? '/auth/logout-all' : '/auth/logout', { method: 'POST', body: {} }); endSession(all ? 'Все сеансы завершены.' : 'Вы вышли из аккаунта.'); }
    catch (e) { if (e.status === 401) endSession('Сеанс завершён.'); else setError(e.message); }
    finally { pending.current = false; setBusy(false); }
  }
  function authBusy(value) { pending.current = value; if (value) revision.current++; setBusy(value); }
  const actions = {
    add: async value => { const ok = await mutate('/transactions', 'POST', value, 'Операция сохранена.'); if (ok) setModal(false); return ok; },
    updateTransaction: (id, value) => mutate(`/transactions/${id}`, 'PATCH', value, 'Операция обновлена.'),
    remove: id => mutate(`/transactions/${id}`, 'DELETE', undefined, 'Операция удалена.'),
    samples: () => mutate('/samples', 'POST', {}, 'Демонстрационная история загружена.'),
    review: (item, action, correction) => mutate('/suggestions/review', 'POST', { key: item.key, action, correction }, action === 'reject' ? 'Предложение отклонено.' : 'Повторяющийся платёж подтверждён.'),
    update: (id, value) => mutate(`/subscriptions/${id}`, 'PATCH', value, 'Расписание обновлено.'),
    removeSubscription: id => mutate(`/subscriptions/${id}`, 'DELETE', undefined, 'Расписание убрано. История операций сохранена.'),
    createSubscription: value => mutate('/subscriptions', 'POST', value, 'Подписка добавлена. Баланс не изменён.'),
    restoreSuggestion: item => mutate('/suggestions/restore', 'POST', {key:item.key}, 'Предложение возвращено для проверки.'),
    recordPayment: (id,value) => mutate(`/subscriptions/${id}/payments`, 'POST', value, 'Оплата записана. Следующая дата обновлена.'),
  };

  if (recoveryCode) return <RecoveryNotice code={recoveryCode} onContinue={() => setRecoveryCode(null)} />;
  if (authStatus === 'guest') return <AuthScreen onAuthenticated={authenticated} legacyAvailable={legacy.legacyAvailable} legacyName={legacy.legacyName} initialMessage={authMessage} onBusyChange={authBusy} />;
  if (authStatus === 'loading') return <div className="auth-shell"><section className="auth-card"><div className="brand"><span className="brand-mark"><i /><i /></span>Monetra</div>{error ? <><p role="alert" className="form-error">{error}</p><button className="primary-button" onClick={refresh}>Повторить загрузку</button></> : <div className="loading-state" role="status"><span className="loading-mark" /><p>Открываем ваш кабинет…</p></div>}</section></div>;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><i /><i /></span>Monetra</div>
      <span className="nav-caption">Личный кабинет</span>
      <nav aria-label="Основная навигация">{pages.map(([id, label, icon]) => <Nav key={id} active={page === id} icon={icon} onClick={() => navigate(id)}>{label}</Nav>)}</nav>
      <div className="sidebar-footer"><div className="sidebar-profile"><span className="profile-initial">{state?.profile.name.slice(0, 1).toUpperCase()}</span><span><strong>{state?.profile.name}</strong><small>{state?.profile.email}</small></span></div><button disabled={busy} className="secondary-button logout-button" onClick={() => logout()}>Выйти из аккаунта</button></div>
    </aside>
    <main className="main-content" aria-busy={busy}>
      <div className="desktop-toolbar"><span>Личный кабинет <i>/</i> <b>{pages.find(x => x[0] === page)?.[1]}</b></span><button className="secondary-button" onClick={() => setModal(true)}><Plus size={16} />Новая операция</button></div>
      <div className="mobile-top"><span className="brand">Monetra</span><div className="mobile-actions"><button disabled={!state} className="primary-button" onClick={() => setModal(true)}><Plus size={18} />Операция</button><button disabled={busy} className="secondary-button mobile-logout" onClick={() => logout()}>Выйти</button></div></div>
      <nav className="mobile-nav" aria-label="Разделы">{pages.map(([id, label]) => <button aria-current={page === id ? 'page' : undefined} key={id} className={page === id ? 'active' : ''} onClick={() => navigate(id)}>{label}</button>)}</nav>
      {error && !modal && <div className="status-message error-message" role="alert"><span>{error}</span><button className="text-button" onClick={refresh}>Повторить загрузку</button></div>}
      <PageView page={page}>
        {state && <>
          {page === 'dashboard' && <Dashboard state={state} actions={actions} busy={busy} go={navigate} />}
          {page === 'operations' && <Operations transactions={state.transactions} remove={actions.remove} update={actions.updateTransaction} busy={busy} today={state.today} open={() => setModal(true)} />}
          {page === 'recurring' && <SubscriptionManager state={state} actions={actions} busy={busy} error={error} suggestions={<Suggestions items={state.suggestions} review={actions.review} busy={busy} today={state.today} />} />}
          {page === 'analytics' && <Analytics state={state} />}
          {page === 'settings' && <SettingsPage state={state} busy={busy} save={value => mutate('/profile', 'PATCH', value, 'Настройки сохранены.')} importLocal={transactions => mutate('/import-local', 'POST', { transactions }, 'История перенесена в базу данных.')} onAuthResult={data => { revision.current++; applyState(data); }} onLogout={logout} onSecurityBusy={authBusy} />}
        </>}
      </PageView>
    </main>
    <Toast message={notice} dismiss={() => setNotice('')} />
    <Modal open={modal && Boolean(state)} onClose={() => setModal(false)} busy={busy} label="Новая операция" error={error}>
      {state && <TransactionForm save={actions.add} close={() => setModal(false)} busy={busy} today={state.today} />}
    </Modal>
  </div>;
}
