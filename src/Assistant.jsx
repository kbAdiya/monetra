import React, {useState, useRef, useEffect} from 'react';
import {Sparkles, Send} from 'lucide-react';
import {useInterface} from './Interface.jsx';
import {request} from './api.js';
import './assistant.css';
export default function Assistant({onSessionExpired}) {
  const {language,t}=useInterface(); const en=language==='en';
  const [question,setQuestion]=useState(''),[messages,setMessages]=useState([]),[busy,setBusy]=useState(false),[allow,setAllow]=useState(false);
  const controller=useRef(null);
  useEffect(()=>()=>controller.current?.abort(),[]);
  const prompts=en?['Analyze my expenses','How can I save?','Review subscriptions','Help me plan a budget']:['Проанализируй расходы','Как сэкономить?','Проверь подписки','Помоги составить бюджет'];
  async function send(value) {
    if(busy || !value.trim()) return;
    setBusy(true);setQuestion('');setMessages(m=>[...m,{role:'user',text:value}]);
    const c=new AbortController();controller.current=c;
    try {const result=await request('/assistant',{method:'POST',body:{question:value,language,allowExternal:allow},signal:c.signal});if(!c.signal.aborted)setMessages(m=>[...m,{role:'assistant',text:result.answer,mode:result.mode}]);}
    catch(e){if(c.signal.aborted)return;if(e.status===401){onSessionExpired?.(e.message);return;}setMessages(m=>[...m,{role:'assistant',text:t(e.message),mode:'error'}]);}
    finally{if(!c.signal.aborted)setBusy(false);}
  }
  return <><div className="page-title"><span className="section-kicker">MONETRA AI</span><h1>{en?'Financial assistant':'Финансовый ассистент'}</h1><p>{en?'Personal insights from your recorded finances':'Персональные рекомендации на основе ваших операций'}</p></div>
  <section className="surface ai-panel"><div className="ai-heading"><Sparkles size={24}/><strong>Monetra AI</strong></div><p>{en?'Ask about your current month or confirmed subscriptions.':'Спросите о текущем месяце или подтверждённых подписках.'}</p>
  <div className="ai-messages" role="log" aria-live="polite">{messages.map((m,i)=><div key={i} className={`ai-message ai-${m.role}`}><small>{m.role==='user'?(en?'You':'Вы'):m.mode==='ai'?'AI':m.mode==='error'?(en?'Error':'Ошибка'):(en?'Local analytics':'Локальная аналитика')}</small><div>{m.text}</div></div>)}{busy&&<p role="status">{en?'Analyzing…':'Анализируем…'}</p>}</div>
  <div className="ai-prompts">{prompts.map(p=><button className="secondary-button" disabled={busy} key={p} onClick={()=>send(p)}>{p}</button>)}</div>
  <label className="ai-consent"><input type="checkbox" checked={allow} disabled={busy} onChange={e=>setAllow(e.target.checked)}/>{en?'Allow sending my question and aggregated financial totals to OpenAI (if configured).':'Разрешить отправку вопроса и агрегированных финансовых показателей в OpenAI (если настроено).'}</label>
  <form className="ai-form" onSubmit={e=>{e.preventDefault();send(question);}}><input aria-label={en?'Question':'Вопрос'} value={question} maxLength={1000} onChange={e=>setQuestion(e.target.value)} placeholder={en?'Ask a question…':'Задайте вопрос…'}/><button className="primary-button" disabled={busy||!question.trim()} aria-label={en?'Send':'Отправить'}><Send size={18}/></button></form>
  <p className="muted">{en?'Informational budgeting guidance, not professional financial advice. Local mode uses rules, not a language model.':'Справочные рекомендации по бюджету. Локальный режим использует правила, а не языковую модель.'}</p></section></>;
}
