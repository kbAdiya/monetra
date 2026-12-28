import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
import { JSDOM } from 'jsdom';
import { once } from 'node:events';
import { createApp } from '../server/app.js';
import { createStore } from '../server/store.js';

test('interface completes sample → correct/confirm/reject → reminder → settings → reload → add/delete journey',async t=>{
  const dom=new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>',{url:'http://localhost:5173'});
  globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.localStorage=dom.window.localStorage;
  globalThis.HTMLElement=dom.window.HTMLElement;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  window.scrollTo=()=>{};
  let reduceMotion=false;
  window.matchMedia=()=>({matches:reduceMotion,addEventListener(){},removeEventListener(){}});
  const hook = registerHooks({
    load(url, context, next) {
      if (url.endsWith('.css')) {
        return { format: 'module', shortCircuit: true, source: 'export {};' };
      }
      if (url.endsWith('.jsx')) {
        const { code } = transformSync(readFileSync(new URL(url), 'utf8'), { loader: 'jsx', format: 'esm' });
        return { format: 'module', shortCircuit: true, source: code };
      }
      return next(url, context);
    },
  });
  t.after(() => hook.deregister());
  const {default:React,act}=await import('react');const {createRoot}=await import('react-dom/client');const {default:App}=await import('../src/App.jsx');
  let newsAvailable = true;
  const store=createStore(':memory:'),{server}=createApp({
    store, clock: () => '2026-11-01',
    financialNews: async language => ({
      available: newsAvailable,
      items: newsAvailable ? [{
        title: language === 'en' ? 'National Bank press release' : 'Пресс-релиз Нацбанка',
        date: '2026-10-31',
        url: `https://nationalbank.kz/${language}/news/press-relizy/20503`,
      }] : [],
    }),
  });server.listen(0,'127.0.0.1');await once(server,'listening');
  const realFetch=globalThis.fetch;let cookie='',root;const pending=new Set();
  globalThis.fetch=(path,options={})=>{
    const promise=realFetch(`http://127.0.0.1:${server.address().port}${path}`,{...options,headers:{...options.headers,...(cookie?{Cookie:cookie}:{})}}).then(async response=>{
      if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
      // Read the body before marking this request settled so component updates can flush in act.
      const data=await response.json();return {ok:response.ok,status:response.status,json:async()=>data};
    });pending.add(promise);promise.finally(()=>pending.delete(promise));return promise;
  };
  t.after(async()=>{if(root)await act(async()=>root.unmount());globalThis.fetch=realFetch;server.closeAllConnections();await new Promise(r=>server.close(r));store.close();dom.window.close();});
  const settle=async()=>{for(let i=0;i<12;i++){await new Promise(r=>setTimeout(r,0));if(pending.size)await Promise.all([...pending]);else break;}};
  const step=async fn=>{await act(async()=>{fn?.();});await act(async()=>{await settle();});};
  const all=(selector)=>[...document.querySelectorAll(selector)];
  const button=(label,scope=document)=>{const node=[...scope.querySelectorAll('button')].find(x=>x.textContent.trim()===label);assert.ok(node,`Button exists: ${label}`);return node;};
  const click=async(label,scope=document)=>step(()=>button(label,scope).click());
  const input=async(selector,value)=>step(()=>{const el=document.querySelector(selector);assert.ok(el,selector);const proto=el.tagName==='SELECT'?window.HTMLSelectElement.prototype:window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);el.dispatchEvent(new window.Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));});
  const text=()=>document.body.textContent;
  await step(()=>{root=createRoot(document.getElementById('root'));root.render(React.createElement(React.StrictMode,null,React.createElement(App)));});
  assert.match(text(),/С возвращением/);assert.equal(all('.app-shell').length,0);
  await click('Регистрация');await input('#register-name','Айгерим');await input('#auth-email','ui@example.com');await input('#auth-password','Mx26!a');await input('#auth-confirm','Mx26!a');await click('Создать аккаунт');
  assert.match(text(),/Ваш резервный код/);assert.equal(all('.app-shell').length,0);
  await step(()=>document.querySelector('.recovery-card input[type="checkbox"]').click());await click('Продолжить');
  assert.match(text(),/Добрый день/);assert.match(text(),/Добавьте первую операцию/);
  const trigger=button('Новая операция',document.querySelector('.desktop-toolbar'));
  await step(()=>{trigger.focus();trigger.click();});
  assert.equal(document.body.style.overflow,'hidden');
  assert.ok(document.querySelector('[role="dialog"]'));
  assert.equal(document.activeElement,document.querySelector('[role="dialog"] input'));
  const modalControls=[...document.querySelectorAll('[role="dialog"] button, [role="dialog"] input, [role="dialog"] select')];
  await step(()=>{modalControls.at(-1).focus();document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));});
  assert.equal(document.activeElement,modalControls[0]);
  await step(()=>document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
  assert.ok(document.querySelector('.modal-dialog.is-closing'),'dialog remains mounted for its exit transition');
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,180));});
  assert.equal(document.querySelector('[role="dialog"]'),null);assert.equal(document.body.style.overflow,'');assert.ok(document.activeElement===trigger,'focus returns to the opening button');
  reduceMotion=true;await step(()=>trigger.click());await step(()=>document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
  assert.equal(document.querySelector('[role="dialog"]'),null,'reduced motion closes without a delay');reduceMotion=false;
  const viewUpdates=[];
  document.startViewTransition=update=>({finished:new Promise(resolve=>viewUpdates.push(()=>{update();resolve();})),skipTransition(){}});
  await step(()=>{button('Аналитика',document.querySelector('.sidebar')).click();button('Обзор',document.querySelector('.sidebar')).click();});
  await step(()=>viewUpdates.forEach(update=>update()));
  assert.equal(document.querySelector('.page-view').dataset.page,'dashboard','latest navigation wins while a view transition is pending');
  delete document.startViewTransition;
  await click('Загрузить примеры');assert.equal(all('.suggestion').length,3);assert.equal(all('.subscription-card').length,0);
  await click('Аналитика', document.querySelector('.sidebar'));
  const score = () => document.querySelector('.health-ring strong').textContent;
  assert.match(score(), /^\d+$/);
  const initialScore = score();
  assert.equal(all('.health-period').length, 3);
  await click('Неделя', document.querySelector('.period-tabs'));
  assert.equal(score(), initialScore);
  await click('Обзор', document.querySelector('.sidebar'));
  const first=all('.suggestion')[0];await click('Исправить',first);
  await input('.payment-editor input[type="number"]','3500.25');await input('.payment-editor input[type="date"]','2026-11-02');
  await click('Сохранить и подтвердить');assert.equal(all('.subscription-card').length,1);assert.equal(all('.suggestion').length,2);assert.match(text(),/Проверьте предстоящие оплаты/);assert.match(document.querySelector('.upcoming-total').textContent,/3\s*500,25/);
  await click('Отклонить',all('.suggestion')[0]);assert.equal(all('.suggestion').length,1);
  await click('Настройки',document.querySelector('.sidebar'));
  await input('.settings-form input[maxlength="40"]','Dana');await input('.settings-form input[type="number"]','0');await click('Сохранить настройки');assert.match(text(),/Настройки сохранены/);
  await click('Обзор',document.querySelector('.sidebar'));assert.match(text(),/Добрый день, Dana/);assert.equal(all('.reminder-banner').length,0);
  await click('Подписка из готовых примеров');await step(()=>{const node=all('.template-picker button').find(x=>x.textContent.includes('YouTube Premium'));assert.ok(node);node.click();});
  await input('.add-panel input[type="datetime-local"]','2026-10-03T12:00');await click('Добавить операцию');assert.equal(all('.subscription-card').length,2);assert.match(text(),/Операция сохранена/);
  await click('Операции',document.querySelector('.sidebar'));assert.equal(document.title,'Операции · Monetra');assert.equal(document.activeElement,document.querySelector('.page-view'));
  const operationTotals = () => all('.operations-summary .metrics strong').map(value => value.textContent.replace(/\s/g, ''));
  const allTimeTotals = operationTotals();
  assert.equal(allTimeTotals[1], '+150000₸');
  assert.match(document.querySelector('.operations-summary h2').textContent, /Итоги по всем операциям/);
  await input('input[aria-label="Дата с"]', '2026-10-25');
  await input('input[aria-label="Дата по"]', '2026-10-25');
  assert.deepEqual(operationTotals(), ['0₸', '+150000₸', '150000₸']);
  await input('select[aria-label="Фильтр по категории"]', 'Подписки');
  assert.deepEqual(operationTotals(), ['0₸', '0₸', '0₸']);
  await click('Сбросить фильтры');
  assert.deepEqual(operationTotals(), allTimeTotals);
  await input('input[aria-label="Поиск по операциям"]','YouTube Premium');assert.equal(all('.transaction-row').length,1);
  assert.match(document.querySelector('.operations-summary h2').textContent, /Итоги по фильтрам/);
  assert.deepEqual(operationTotals(), ['−2500₸', '0₸', '−2500₸']);
  assert.match(document.querySelector('.results-summary').textContent,/Найдено операций: 1/);
  const download = button('Скачать CSV');
  assert.equal(download.disabled, false);
  const clickLink = window.HTMLAnchorElement.prototype.click;
  let exported;
  let filename;
  const createUrl = URL.createObjectURL;
  try {
    URL.createObjectURL = file => { exported = file; return createUrl(file); };
    window.HTMLAnchorElement.prototype.click = function () { filename = this.download; };
    await step(() => download.click());
  } finally {
    URL.createObjectURL = createUrl;
    window.HTMLAnchorElement.prototype.click = clickLink;
  }
  assert.equal(filename, 'monetra-transactions.csv');
  const csv = await exported.text();
  assert.match(csv, /YouTube Premium/);
  assert.equal(csv.trimEnd().split('\r\n').length, 2, 'only the filtered transaction is exported');

  await step(()=>document.querySelector('.edit-button').click());
  await input('[role="dialog"] .add-panel input[maxlength="120"]','YouTube Premium Edited');await click('Сохранить изменения',document.querySelector('[role="dialog"]'));
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,180));});assert.match(document.querySelector('.transaction-copy').textContent,/YouTube Premium Edited/);
  await step(()=>document.querySelector('.delete-button').click());assert.equal(all('.transaction-row').length,0);
  assert.deepEqual(operationTotals(), ['0₸', '0₸', '0₸']);
  await click('Настройки', document.querySelector('.sidebar'));
  await input('.interface-controls select:first-of-type', 'en');
  await input('.interface-controls label:nth-child(2) select', 'dark');
  assert.equal(document.documentElement.lang, 'en');
  assert.equal(document.documentElement.dataset.theme, 'dark');
  assert.equal(document.title, 'Settings · Monetra');
  assert.match(text(), /Appearance/);
  assert.equal(window.location.hash, '#settings');
  await act(async () => {
    const navigated = once(window, 'popstate');
    window.history.back();
    await navigated;
  });
  assert.equal(document.querySelector('.page-view').dataset.page, 'operations');
  assert.match(text(), /Subscriptions/);
  await act(async () => {
    const navigated = once(window, 'popstate');
    window.history.forward();
    await navigated;
  });
  assert.equal(document.querySelector('.page-view').dataset.page, 'settings');
  await step(()=>root.unmount());await step(()=>{root=createRoot(document.getElementById('root'));root.render(React.createElement(App));});
  assert.equal(document.title, 'Settings · Monetra');
  assert.equal(document.documentElement.dataset.theme, 'dark');
  await input('.interface-controls select:first-of-type', 'ru');
  await input('.interface-controls label:nth-child(2) select', 'light');
  await click('Обзор', document.querySelector('.sidebar'));
  assert.match(text(),/Добрый день, Dana/);assert.equal(all('.subscription-card').length,2);assert.equal(all('.suggestion').length,1);
  await click('Повторяющиеся',document.querySelector('.sidebar'));
  await step(()=>document.getElementById('tab-rejected').click());assert.equal(all('.rejected-suggestion').length,1);
  await click('Вернуть в предложения');assert.equal(all('.rejected-suggestion').length,0);
  await step(()=>document.getElementById('tab-suggestions').click());assert.equal(all('.suggestion').length,2);
  await click('Отклонить',all('.suggestion')[0]);assert.equal(all('.suggestion').length,1);
  await step(()=>document.getElementById('tab-subscriptions').click());
  const countBefore=store.db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n;
  await click('Добавить подписку');await input('#subscription-name','Manual UI Service');await input('#subscription-price','1000.50');await input('#subscription-date','2026-11-01');await click('Создать подписку');
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,180));});
  assert.equal(all('.subscription-card').length,3);assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n,countBefore);assert.match(document.querySelector('.reminder-banner').textContent,/Manual UI Service/);
  await step(()=>all('.subscription-card').find(x=>x.textContent.includes('Manual UI Service')).click());await click('Записать оплату');await input('#subscription-paid-at','2026-11-01T10:00');await click('Подтвердить запись оплаты');
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,180));});
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n,countBefore+1);assert.equal(store.db.prepare("SELECT next_date FROM subscriptions WHERE name='Manual UI Service'").get().next_date,'2026-12-01');
  await click('Отключить напоминание');assert.equal(store.db.prepare("SELECT reminder_enabled FROM subscriptions WHERE name='Manual UI Service'").get().reminder_enabled,0);
  await click('Изменить',document.querySelector('.payment-detail'));await input('#subscription-price','1100.25');await click('Сохранить',document.querySelector('.payment-detail'));assert.equal(store.db.prepare("SELECT amount_minor FROM subscriptions WHERE name='Manual UI Service'").get().amount_minor,110025);
  await click('Убрать из повторяющихся');assert.equal(all('.subscription-card').length,2);
  await click('Операции', document.querySelector('.sidebar'));
  await input('input[aria-label="Поиск по операциям"]', 'Manual UI Service');
  assert.equal(all('.transaction-row').length, 1);
  await step(() => document.querySelector('.edit-button').click());
  const repeat = document.querySelector('[role="dialog"] .recurring-toggle input');
  assert.equal(repeat.checked, false);
  await step(() => repeat.click());
  assert.equal(repeat.checked, true);
  await click('Сохранить изменения', document.querySelector('[role="dialog"]'));
  assert.equal(all('.transaction-row').length, 1);
  assert.equal(all('.recurring-badge').length, 1);
  await click('Повторяющиеся', document.querySelector('.sidebar'));
  const restored = all('.subscription-card').find(card => card.textContent.includes('Manual UI Service'));
  assert.ok(restored);
  assert.equal(store.db.prepare("SELECT next_date FROM subscriptions WHERE name='Manual UI Service'").get().next_date, '2026-12-01');
  await step(() => restored.click());
  await click('Убрать из повторяющихся');
  assert.equal(all('.subscription-card').length, 2);
  await step(()=>all('.subscription-card')[0].click());await click('Убрать из повторяющихся');assert.equal(all('.subscription-card').length,1);
  assert.equal(all('[role="alert"]').length,0);
  await click('Настройки',document.querySelector('.sidebar'));
  await input('#current-password','Mx26!a');await input('#new-password','Mx26!b');await input('#confirm-password','Mx26!b');await click('Изменить пароль');
  const recovery=document.querySelector('.recovery-code').value;
  await step(()=>document.querySelector('.recovery-card input[type="checkbox"]').click());await click('Продолжить');
  await click('Выйти из аккаунта',document.querySelector('.sidebar'));assert.match(text(),/С возвращением/);assert.equal(all('.app-shell').length,0);
  await input('#auth-email','ui@example.com');await input('#auth-password','Mx26!a');await click('Войти');assert.match(text(),/Неверный email или пароль/);
  await click('Забыли пароль?');await input('#recovery-code',recovery);await input('#auth-password','Mx26!c');await input('#auth-confirm','Mx26!c');await click('Восстановить пароль');assert.match(text(),/Ваш резервный код/);
  await step(()=>document.querySelector('.recovery-card input[type="checkbox"]').click());await click('Продолжить');
  await input('#auth-password','Mx26!c');await click('Войти');assert.match(text(),/Добрый день, Dana/);assert.equal(all('.subscription-card').length,1);
  await click('ИИ-ассистент', document.querySelector('.sidebar'));
  await click('Проверь подписки');
  const assistantLog = document.querySelector('.ai-messages');
  assert.match(assistantLog.textContent, /Локальная аналитика/);
  assert.match(assistantLog.textContent, /Подтверждённых подписок: 1/);
  await click('Симулятор экономии', document.querySelector('.sidebar'));
  await input('.savings-controls input:nth-of-type(1)', '25');
  const savings = document.querySelector('.savings-result');
  assert.match(savings.textContent, /Гипотетическая экономия/);
  assert.notEqual(savings.querySelector('dd strong').textContent, '—');
  await input('.savings-controls label:nth-child(1) select', '2026-11');
  await input('.savings-controls label:nth-child(2) select', 'Подписки');
  const expenses = savings.querySelector('.savings-expenses');
  await step(() => expenses.querySelector('summary').click());
  assert.equal(expenses.open, true);
  assert.match(expenses.textContent, /Manual UI Service/);
  assert.ok(all('.savings-expenses time').every(time => time.dateTime.startsWith('2026-11-')));
  await input('.savings-controls label:nth-child(1) select', '2026-10');
  assert.doesNotMatch(expenses.textContent, /Manual UI Service/);
  assert.ok(all('.savings-expenses time').every(time => time.dateTime.startsWith('2026-10-')));
  await input('.savings-controls label:nth-child(3) input', '101');
  assert.match(text(), /целый процент от 0 до 100/);
  assert.equal(savings.querySelector('dd strong').textContent, '—');

  await click('Финансовая грамотность', document.querySelector('.sidebar'));
  assert.equal(all('.publication').length, 4);
  assert.equal(document.querySelector('.publication a[href*="fingramota.kz"]').target, '_blank');
  assert.match(text(), /Пресс-релиз Нацбанка/);
  newsAvailable = false;
  await click('Симулятор экономии', document.querySelector('.sidebar'));
  await click('Финансовая грамотность', document.querySelector('.sidebar'));
  assert.equal(all('.publication').length, 3);
  assert.match(text(), /Новости временно недоступны/);
  await click('Настройки', document.querySelector('.sidebar'));
  await input('.interface-controls select:first-of-type', 'en');
  newsAvailable = true;
  await click('Financial education', document.querySelector('.sidebar'));
  assert.match(text(), /National Bank press release/);
  const educationLinks = all('.education-section:first-child .publication a');
  assert.equal(educationLinks.length, 3);
  assert.ok(educationLinks.every(link => link.href.startsWith('https://www.canada.ca/en/')));
  assert.match(text(), /Original in English/);
  assert.doesNotMatch(text(), /Fingramota\.kz/);
  await click('Settings', document.querySelector('.sidebar'));
  await input('.interface-controls select:first-of-type', 'ru');
  store.db.exec('DELETE FROM sessions');await step(()=>window.dispatchEvent(new window.Event('focus')));assert.equal(all('.app-shell').length,0);assert.match(text(),/С возвращением/);
});
