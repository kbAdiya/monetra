import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeFinance,answerAssistant} from '../server/assistant.js';
const state={today:'2026-12-13',transactions:[{occurredAt:'2026-12-01',amountMinor:100000,category:'Income'},{occurredAt:'2026-12-02',amountMinor:-30000,category:'Food'},{occurredAt:'2026-11-02',amountMinor:-50000,category:'Other'}],subscriptions:[{price:100}],forecastTotal:100};
test('current month totals in tenge',()=>{const s=summarizeFinance(state);assert.equal(s.net,700);assert.equal(s.expenses,300);assert.equal(s.monthlySubscriptions,100);});
test('local without consent never calls API',async()=>{const r=await answerAssistant({question:'expenses',language:'en'},state,{key:'x',model:'x',fetcher:()=>assert.fail()});assert.equal(r.mode,'local');assert.match(r.answer,/300/);});
test('AI receives only aggregate data and question',async()=>{const r=await answerAssistant({question:'expenses',language:'en',allowExternal:true},state,{key:'x',model:'x',fetcher:async(url,opts)=>{const payload=JSON.parse(JSON.parse(opts.body).messages[1].content);assert.equal(payload.summary.expenses,300);assert.equal(payload.summary.transactions,undefined);return {ok:true,json:async()=>({choices:[{message:{content:'Answer'}}]})};}});assert.deepEqual(r,{mode:'ai',answer:'Answer'});});
test('API failure falls back',async()=>{const r=await answerAssistant({question:'budget',allowExternal:true},state,{key:'x',model:'x',fetcher:async()=>({ok:false})});assert.equal(r.mode,'local');});
test('reject empty question',async()=>assert.rejects(answerAssistant({question:' '},state)));
