import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import { createStore } from '../server/store.js';

async function setup(t, store=createStore(':memory:'), clock=()=> '2026-11-01') {
  const {server}=createApp({store,clock});server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(r=>server.close(r));store.close();});
  const base=`http://127.0.0.1:${server.address().port}`;
  let clientNumber=0;
  function client(){let cookie='',csrf='',registered=false;const number=++clientNumber;return async function api(path,method='GET',body){
    if(!registered){registered=true;await api('/auth/register','POST',{name:'Айгерим',email:`test-${number}@example.com`,password:'A long test password 2026!'});}
    const response=await fetch(base+'/api'+path,{method,headers:{'X-Monetra-Request':'1',...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{})},body:body===undefined?undefined:JSON.stringify(body)});
    if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];const data=await response.json();if(data.csrfToken)csrf=data.csrfToken;return {status:response.status,data,cookie};};}
  return {client,store,base};
}
const payment=(date='2026-10-03T12:00',extra={})=>({name:'StreamBox',amount:-3000,category:'Подписки',occurredAt:date,...extra});

test('sample data loads idempotently and creates only unconfirmed suggestions',async t=>{
  const {client}=await setup(t),api=client();let {data}=await api('/samples','POST',{});assert.equal(data.transactions.length,15);assert.equal(data.suggestions.length,3);assert.equal(data.subscriptions.length,0);assert.equal(data.reminders.length,0);assert.equal(data.forecastTotal,0);
  ({data}=await api('/samples','POST',{}));assert.equal(data.transactions.length,15);
});
test('confirm, reject and correct suggestions persist with no duplicates',async t=>{
  const {client}=await setup(t),api=client();let {data}=await api('/samples','POST',{});const first=data.suggestions[0];
  let response=await api('/suggestions/review','POST',{key:first.key,action:'confirm',correction:{name:'Corrected service',price:3500.25,nextDate:'2026-11-02'}});
  assert.equal(response.status,200);assert.equal(response.data.subscriptions.length,1);assert.equal(response.data.reminders.length,1);assert.equal(response.data.forecastTotal,3500.25);assert.equal(response.data.subscriptions[0].name,'Corrected service');
  response=await api('/suggestions/review','POST',{key:first.key,action:'confirm'});assert.equal(response.status,409);
  const second=(await api('/state')).data.suggestions[0];await api('/suggestions/review','POST',{key:second.key,action:'reject'});
  ({data}=await api('/state'));assert.equal(data.suggestions.length,1);assert.equal(data.subscriptions.length,1);
});
test('invalid correction is atomic and leaves suggestion unconfirmed',async t=>{
  const {client}=await setup(t),api=client();const {data}=await api('/samples','POST',{});const key=data.suggestions[0].key;
  assert.equal((await api('/suggestions/review','POST',{key,action:'confirm',correction:{price:0,nextDate:'2026-02-30'}})).status,400);
  const state=(await api('/state')).data;assert.equal(state.subscriptions.length,0);assert.equal(state.suggestions.length,3);
});
test('category alone does not confirm recurrence; explicit repeat creates one schedule',async t=>{
  const {client}=await setup(t),api=client();await api('/transactions','POST',payment());assert.equal((await api('/state')).data.subscriptions.length,0);
  let {data}=await api('/transactions','POST',payment('2026-09-03T12:00',{recurring:true}));assert.equal(data.subscriptions.length,1);
  ({data}=await api('/transactions','POST',payment('2026-10-03T12:00',{recurring:true})));assert.equal(data.subscriptions.length,1);assert.equal(data.forecastTotal,3000);assert.equal(data.subscriptions[0].nextDate,'2026-11-03');
});
test('reminder preferences and cancelled schedule change forecast without deleting history',async t=>{
  const {client}=await setup(t),api=client();let {data}=await api('/transactions','POST',payment('2026-10-03T12:00',{recurring:true}));const id=data.subscriptions[0].id;
  assert.equal(data.reminders.length,1);({data}=await api(`/subscriptions/${id}`,'PATCH',{reminderEnabled:false}));assert.equal(data.reminders.length,0);assert.equal(data.forecastTotal,3000);
  ({data}=await api('/profile','PATCH',{name:'Dana',reminderDays:0}));assert.equal(data.profile.name,'Dana');
  ({data}=await api(`/subscriptions/${id}`,'DELETE'));assert.equal(data.subscriptions.length,0);assert.equal(data.transactions.length,1);assert.equal(data.forecastTotal,0);
});
test('overdue dates are retained but excluded from forecast and reminders',async t=>{
  const {client}=await setup(t),api=client();const {data}=await api('/transactions','POST',payment('2026-08-03T12:00',{recurring:true}));assert.equal(data.subscriptions[0].nextDate,'2026-09-03');assert.equal(data.reminders.length,0);assert.equal(data.forecastTotal,0);
});
test('manual confirmation uses latest recorded payment and paid month-end advances without drifting',async t=>{
  const {client}=await setup(t),api=client();await api('/transactions','POST',payment('2026-10-03T12:00'));
  let {data}=await api('/transactions','POST',payment('2026-09-03T12:00',{recurring:true}));assert.equal(data.subscriptions[0].nextDate,'2026-11-03');
  await api('/transactions','POST',payment('2026-01-31T12:00',{name:'MonthEnd',recurring:true}));
  ({data}=await api('/transactions','POST',payment('2026-02-28T12:00',{name:'MonthEnd'})));assert.equal(data.subscriptions.find(x=>x.name==='MonthEnd').nextDate,'2026-03-31');
});
test('editing merchant and amount keeps one schedule when matching corrected payment is recorded',async t=>{
  const {client}=await setup(t),api=client();let {data}=await api('/transactions','POST',payment('2026-09-03T12:00',{recurring:true}));const id=data.subscriptions[0].id;
  await api('/subscriptions/'+id,'PATCH',{name:'New service',price:3200,nextDate:'2026-10-03'});
  ({data}=await api('/transactions','POST',payment('2026-10-03T12:00',{name:'New service',amount:-3200,recurring:true})));assert.equal(data.subscriptions.length,1);assert.equal(data.subscriptions[0].nextDate,'2026-11-03');
});
test('users cannot read, change or delete another browser history',async t=>{
  const {client}=await setup(t),a=client(),b=client();const {data}=await a('/transactions','POST',payment('2026-10-03T12:00',{recurring:true}));
  assert.equal((await b('/state')).data.transactions.length,0);assert.equal((await b('/transactions/'+data.transactions[0].id,'DELETE')).status,404);assert.equal((await b('/subscriptions/'+data.subscriptions[0].id,'PATCH',{name:'Hijacked'})).status,404);
});
test('delete supporting history recalculates suggestions',async t=>{
  const {client}=await setup(t),api=client();const {data}=await api('/samples','POST',{});const item=data.suggestions[0];const next=await api('/transactions/'+item.evidence[0].id,'DELETE');assert.equal(next.data.suggestions.length,2);
});
test('invalid input is rejected and no partial transaction is saved',async t=>{
  const {client,base}=await setup(t),api=client();assert.equal((await api('/transactions','POST',payment(undefined,{name:''}))).status,400);assert.equal((await api('/state')).data.transactions.length,0);
  const response=await fetch(base+'/api/profile',{method:'PATCH',headers:{'Content-Type':'application/json','Origin':'http://evil.example'},body:'{}'});assert.equal(response.status,403);
  assert.equal((await api('/profile','PATCH',{reminderDays:-1})).status,400);
});
test('legacy import is idempotent and rejects invalid batches atomically',async t=>{
  const {client}=await setup(t),api=client();const records=[{...payment(),id:'old-1',isSubscription:true}];let {data}=await api('/import-local','POST',{transactions:records});assert.equal(data.transactions.length,1);assert.equal(data.subscriptions.length,1);
  ({data}=await api('/import-local','POST',{transactions:records}));assert.equal(data.transactions.length,1);
  assert.equal((await api('/import-local','POST',{transactions:[{...payment(),id:'old-2'},{...payment(),name:''}]})).status,400);assert.equal((await api('/state')).data.transactions.length,1);
});
test('end of month anchor survives confirmation and preference edits',async t=>{
  const {client}=await setup(t),api=client();for(const date of ['2026-08-31','2026-09-30','2026-10-31'])await api('/transactions','POST',payment(date+'T12:00'));
  const item=(await api('/state')).data.suggestions[0];let {data}=await api('/suggestions/review','POST',{key:item.key,action:'confirm'});assert.equal(data.subscriptions[0].anchorDay,31);assert.equal(data.subscriptions[0].nextDate,'2026-11-30');
  ({data}=await api('/subscriptions/'+data.subscriptions[0].id,'PATCH',{reminderEnabled:false}));assert.equal(data.subscriptions[0].anchorDay,31);
});
test('SQLite preserves history, decisions and settings across store restart',()=>{
  const dir=mkdtempSync(join(tmpdir(),'monetra-test-')),file=join(dir,'db.sqlite');let store;
  try{store=createStore(file);const id=store.createUser();store.atomic(()=>store.add(id,{name:'Persisted',amountMinor:-125,category:'Продукты',occurredAt:'2026-10-03T12:00',note:'saved',recurring:true}));store.db.prepare('UPDATE users SET name=? WHERE id=?').run('Dana',id);store.close();store=createStore(file);assert.equal(store.state(id,'2026-11-01').transactions.length,1);assert.equal(store.state(id,'2026-11-01').subscriptions.length,1);assert.equal(store.user(id).name,'Dana');}finally{store?.close();rmSync(dir,{recursive:true,force:true});}
});

test('manual subscriptions track dates and reminders without creating a transaction',async t=>{
  const {client}=await setup(t),api=client();
  const result=await api('/subscriptions','POST',{name:'Manual service',price:1250.50,nextDate:'2026-11-02',reminderEnabled:true});
  assert.equal(result.status,201);assert.equal(result.data.transactions.length,0);assert.equal(result.data.subscriptions[0].source,'manual');assert.equal(result.data.subscriptions[0].hasHistory,false);assert.equal(result.data.forecastTotal,1250.50);assert.equal(result.data.reminders.length,1);
  const refreshed=(await api('/state')).data;assert.equal(refreshed.subscriptions.length,1);assert.equal(refreshed.subscriptions[0].nextDate,'2026-11-02');
  const changed=await api('/subscriptions/'+refreshed.subscriptions[0].id,'PATCH',{name:'Renamed service',price:1300.25,nextDate:'2026-11-03',reminderEnabled:false});
  assert.equal(changed.data.reminders.length,0);assert.equal(changed.data.forecastTotal,1300.25);assert.equal(changed.data.transactions.length,0);
});
test('manual subscription validation rejects invalid fields and duplicates atomically',async t=>{
  const {client}=await setup(t),api=client();const value={name:'Service',price:3000,nextDate:'2026-11-03'};
  for(const bad of [{name:' '},{price:0},{price:-1},{price:'3000'},{price:1.001},{nextDate:'2026-02-30'},{reminderEnabled:'yes'}])assert.equal((await api('/subscriptions','POST',{...value,...bad})).status,400);
  assert.equal((await api('/state')).data.subscriptions.length,0);assert.equal((await api('/subscriptions','POST',value)).status,201);assert.equal((await api('/subscriptions','POST',{...value,name:' SERVICE '})).status,409);assert.equal((await api('/state')).data.subscriptions.length,1);
});
test('rejected suggestions can be restored for review without confirming them',async t=>{
  const {client}=await setup(t),api=client();const item=(await api('/samples','POST',{})).data.suggestions[0];
  await api('/suggestions/review','POST',{key:item.key,action:'reject'});let data=(await api('/state')).data;
  assert.equal(data.rejectedSuggestions.length,1);assert.equal(data.subscriptions.length,0);assert.equal(data.reminders.length,0);assert.equal(data.forecastTotal,0);
  data=(await api('/suggestions/restore','POST',{key:item.key})).data;assert.equal(data.rejectedSuggestions.length,0);assert.equal(data.suggestions.length,3);assert.equal(data.subscriptions.length,0);
  assert.equal((await api('/suggestions/restore','POST',{key:item.key})).status,409);
});
test('recording an actual payment is idempotent and preserves month-end billing',async t=>{
  const {client,store}=await setup(t),api=client();let data=(await api('/subscriptions','POST',{name:'Month end service',price:3000,nextDate:'2026-01-31'})).data;const id=data.subscriptions[0].id;
  const value={expectedDate:'2026-01-31',expectedPrice:3000,occurredAt:'2026-01-31T12:00'};
  data=(await api(`/subscriptions/${id}/payments`,'POST',value)).data;assert.equal(data.transactions.length,1);assert.equal(data.transactions[0].amount,-3000);assert.equal(data.subscriptions[0].nextDate,'2026-02-28');assert.equal(data.subscriptions[0].anchorDay,31);
  data=(await api(`/subscriptions/${id}/payments`,'POST',value)).data;assert.equal(data.transactions.length,1);assert.equal(data.subscriptions[0].nextDate,'2026-02-28');
  data=(await api(`/subscriptions/${id}/payments`,'POST',{expectedDate:'2026-02-28',expectedPrice:3000,occurredAt:'2026-02-28T12:00'})).data;assert.equal(data.transactions.length,2);assert.equal(data.subscriptions[0].nextDate,'2026-03-31');assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM subscription_payments').get().n,2);
});
test('deleting a recorded payment restores its due date and allows payment again', async t => {
  const { client } = await setup(t, undefined, () => '2027-01-26');
  const api = client();
  const { data: created } = await api('/subscriptions', 'POST', { name: 'Service', price: 3000, nextDate: '2026-12-26' });
  const id = created.subscriptions[0].id;
  const record = date => api(`/subscriptions/${id}/payments`, 'POST', {
    expectedDate: date, expectedPrice: 3000, occurredAt: `${date}T12:00`,
  });
  const december = (await record('2026-12-26')).data.transactions[0];
  const { data: paid } = await record('2027-01-26');
  assert.equal(paid.subscriptions[0].nextDate, '2027-02-26');
  assert.equal(paid.forecastTotal, 0);
  const { status, data: restored } = await api(`/transactions/${paid.transactions[0].id}`, 'DELETE');
  assert.equal(status, 200);
  assert.deepEqual(restored.transactions.map(tx => tx.id), [december.id]);
  assert.equal(restored.subscriptions[0].nextDate, '2027-01-26');
  assert.equal(restored.forecastTotal, 3000);
  assert.deepEqual(restored.reminders.map(item => item.id), [id]);

  const { data: recordedAgain } = await record('2027-01-26');
  assert.equal(recordedAgain.transactions.length, 2);
  assert.equal(recordedAgain.subscriptions[0].nextDate, '2027-02-26');
  const { data: earlierDeleted } = await api(`/transactions/${december.id}`, 'DELETE');
  assert.equal(earlierDeleted.subscriptions[0].nextDate, '2027-02-26');
  const { data: unpaid } = await api(`/transactions/${recordedAgain.transactions[0].id}`, 'DELETE');
  assert.equal(unpaid.subscriptions[0].nextDate, '2026-12-26');
  assert.equal(unpaid.transactions.length, 0);
});

test('reopening a legacy database repairs a deleted payment and preserves a manually changed date', () => {
  const dir = mkdtempSync(join(tmpdir(), 'monetra-test-'));
  const file = join(dir, 'db.sqlite');
  let store = createStore(file);
  try {
    const id = store.createUser();
    for (const [name, anchorDay] of [['Repair', 31], ['Manual date', 26]]) {
      store.confirm(id, name, {
        name, amountMinor: 300000, nextDate: `2026-01-${anchorDay}`, anchorDay, source: 'manual',
      });
      const subscription = store.subscriptions(id).find(item => item.name === name);
      store.atomic(() => store.recordPayment(id, subscription.id, {
        expectedDate: subscription.nextDate, expectedPrice: 3000, occurredAt: `${subscription.nextDate}T12:00`,
      }, '2026-02-28'));
    }
    store.db.prepare("UPDATE subscriptions SET next_date='2026-03-26' WHERE name='Manual date'").run();
    store.db.prepare('DELETE FROM transactions WHERE user_id=?').run(id);
    store.close();
    store = createStore(file);
    const dates = Object.fromEntries(store.subscriptions(id).map(item => [item.name, item.nextDate]));
    assert.deepEqual(dates, { Repair: '2026-01-31', 'Manual date': '2026-03-26' });
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('payment recording rejects stale schedules and invalid dates without partial writes',async t=>{
  const {client}=await setup(t),api=client();const data=(await api('/subscriptions','POST',{name:'Service',price:3000,nextDate:'2026-11-01'})).data,id=data.subscriptions[0].id;
  const value={expectedDate:'2026-11-01',expectedPrice:3000,occurredAt:'2026-11-01T12:00'};
  assert.equal((await api(`/subscriptions/${id}/payments`,'POST',{...value,expectedPrice:1000})).status,409);assert.equal((await api(`/subscriptions/${id}/payments`,'POST',{...value,expectedDate:'2026-10-01'})).status,409);assert.equal((await api(`/subscriptions/${id}/payments`,'POST',{...value,occurredAt:'2026-11-02T12:00'})).status,400);
  const unchanged=(await api('/state')).data;assert.equal(unchanged.transactions.length,0);assert.equal(unchanged.subscriptions[0].nextDate,'2026-11-01');
});
test('subscription payment and restoration endpoints enforce account isolation',async t=>{
  const {client}=await setup(t),a=client(),b=client();const data=(await a('/subscriptions','POST',{name:'Private service',price:3000,nextDate:'2026-11-01'})).data;
  assert.equal((await b(`/subscriptions/${data.subscriptions[0].id}/payments`,'POST',{expectedDate:'2026-11-01',expectedPrice:3000,occurredAt:'2026-11-01T12:00'})).status,404);
  const item=(await a('/samples','POST',{})).data.suggestions[0];await a('/suggestions/review','POST',{key:item.key,action:'reject'});assert.equal((await b('/suggestions/restore','POST',{key:item.key})).status,409);assert.equal((await a('/state')).data.rejectedSuggestions.length,1);
});
test('manual creation never overwrites an existing corrected subscription',async t=>{
  const {client}=await setup(t),api=client();const value={name:'Original',price:3000,nextDate:'2026-11-01'};
  let data=(await api('/subscriptions','POST',value)).data;await api('/subscriptions/'+data.subscriptions[0].id,'PATCH',{name:'Corrected',price:3200});
  data=(await api('/subscriptions','POST',value)).data;assert.equal(data.subscriptions.length,2);assert.ok(data.subscriptions.some(x=>x.name==='Corrected'&&x.price===3200));assert.ok(data.subscriptions.some(x=>x.name==='Original'&&x.price===3000));
});
test('team transaction editing still updates a linked schedule without changing its expected date',async t=>{
  const {client}=await setup(t),api=client();await api('/subscriptions','POST',{name:'Linked service',price:3000,nextDate:'2026-11-03'});
  const data=(await api('/transactions','POST',payment('2026-10-03T12:00',{name:'Linked service'}))).data;
  const result=await api('/transactions/'+data.transactions[0].id,'PATCH',payment('2026-10-04T12:00',{name:'Updated service',amount:-3500,note:'Updated note'}));
  assert.equal(result.status,200);assert.equal(result.data.transactions[0].note,'Updated note');assert.equal(result.data.subscriptions[0].name,'Updated service');assert.equal(result.data.subscriptions[0].price,3500);assert.equal(result.data.subscriptions[0].nextDate,'2026-11-03');
});


const challengeInput = {
  name: 'Travel',
  target: 50000,
  deadline: '2027-07-01'
};

test('creates and retrieves savings challenge', async t => {
  const { client } = await setup(t);
  const api = client();

  const response = await api(
    '/savings-challenges', 'POST', challengeInput
  );

  assert.equal(response.status, 201);

  const challenge = response.data.savingsChallenges[0];

  assert.equal(challenge.name, 'Travel');
  assert.equal(challenge.targetMinor, 5000000);
  assert.equal(challenge.savedMinor, 0);

  const result = await api('/savings-challenges');

  assert.equal(result.status, 200);
  assert.equal(result.data.length, 1);
  assert.equal(result.data[0].id, challenge.id);
});

test('rejects invalid savings challenge', async t => {
  const { client } = await setup(t);
  const api = client();

  for (const input of [
    { ...challengeInput, name: '' },
    { ...challengeInput, target: -100 },
    { ...challengeInput, target: 0 },
    { ...challengeInput, deadline: '2026-01-01' },
    { ...challengeInput, deadline: '2027-02-30' }
  ]) {
    const response = await api(
      '/savings-challenges', 'POST', input
    );

    assert.equal(response.status, 400);
  }

  const result = await api('/savings-challenges');

  assert.equal(result.data.length, 0);
});

test('adds savings and completes challenge', async t => {
  const { client } = await setup(t);
  const api = client();

  const income = await api('/transactions', 'POST', {
    name: 'Income',
    amount: 100000,
    category: 'Подписки',
    occurredAt: '2026-10-25T12:00'
  });

  assert.equal(income.status, 201);

  const created = await api(
    '/savings-challenges', 'POST', challengeInput
  );

  const id = created.data.savingsChallenges[0].id;

  let result = await api(
    `/savings-challenges/${id}/savings`,
    'POST', { amount: 20000 }
  );

  assert.equal(result.status, 200);
  assert.equal(
    result.data.savingsChallenges[0].savedMinor,
    2000000
  );

  result = await api(
    `/savings-challenges/${id}/savings`,
    'POST', { amount: 30000 }
  );

  assert.equal(result.status, 200);
  assert.equal(
    result.data.savingsChallenges[0].savedMinor,
    5000000
  );
});

test('rejects savings above challenge target', async t => {
  const { client } = await setup(t);
  const api = client();

  const created = await api(
    '/savings-challenges', 'POST', challengeInput
  );

  const id = created.data.savingsChallenges[0].id;

  const result = await api(
    `/savings-challenges/${id}/savings`,
    'POST', { amount: 60000 }
  );

  assert.equal(result.status, 400);

  const state = await api('/state');

  assert.equal(
    state.data.savingsChallenges[0].savedMinor, 0
  );
});

test('rejects savings with insufficient balance', async t => {
  const { client } = await setup(t);
  const api = client();

  const created = await api(
    '/savings-challenges', 'POST', challengeInput
  );

  const id = created.data.savingsChallenges[0].id;

  const result = await api(
    `/savings-challenges/${id}/savings`,
    'POST', { amount: 10000 }
  );

  assert.equal(result.status, 400);

  const state = await api('/state');

  assert.equal(
    state.data.savingsChallenges[0].savedMinor, 0
  );
});

test('deletes savings challenge', async t => {
  const { client } = await setup(t);
  const api = client();

  const created = await api(
    '/savings-challenges', 'POST', challengeInput
  );

  const id = created.data.savingsChallenges[0].id;

  const result = await api(
    `/savings-challenges/${id}`, 'DELETE'
  );

  assert.equal(result.status, 200);
  assert.equal(result.data.savingsChallenges.length, 0);
});

test('users cannot access another user savings challenge', async t => {
  const { client } = await setup(t);

  const a = client();
  const b = client();

  const created = await a(
    '/savings-challenges', 'POST', challengeInput
  );

  const id = created.data.savingsChallenges[0].id;

  const list = await b('/savings-challenges');

  assert.equal(list.data.length, 0);

  const deposit = await b(
    `/savings-challenges/${id}/savings`,
    'POST', { amount: 1000 }
  );

  assert.equal(deposit.status, 404);

  const deleted = await b(
    `/savings-challenges/${id}`, 'DELETE'
  );

  assert.equal(deleted.status, 404);

  const original = await a('/savings-challenges');

  assert.equal(original.data.length, 1);
});

