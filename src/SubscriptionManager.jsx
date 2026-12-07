import React, { useRef, useState } from 'react';
import { Bell, CalendarClock, Check, ChevronDown, Pencil, Plus, Search, Sparkles, WalletCards, X } from 'lucide-react';
import { useInterface } from './Interface.jsx';
import { Modal, Reveal } from './Motion.jsx';
import { subscriptionTemplates } from './data.js';

const daysBetween = (date,today) => Math.round((Date.parse(`${date}T00:00:00Z`)-Date.parse(`${today}T00:00:00Z`))/86400000);

function SubscriptionFields({ initial, busy, save, close, create=false }) {
  const { t } = useInterface();
  const [name,setName]=useState(initial.name || ''),[price,setPrice]=useState(initial.price ? String(initial.price) : '');
  const [date,setDate]=useState(initial.nextDate),[reminders,setReminders]=useState(Boolean(initial.reminderEnabled ?? true));
  const [error,setError]=useState('');
  const submit=async event=>{
    event.preventDefault();setError('');
    if(!name.trim())return setError('Укажите название сервиса или продавца.');
    if(!Number(price)||Number(price)<0)return setError('Укажите сумму больше нуля.');
    await save({name:name.trim(),price:Number(price),nextDate:date,reminderEnabled:reminders});
  };
  return <form className="payment-editor subscription-form" onSubmit={submit}><fieldset disabled={busy}>
    <div className="panel-heading"><div><span className="section-kicker">{t("Ежемесячное расписание")}</span><h2>{create?t("Добавить подписку"):t("Изменить подписку")}</h2></div><button type="button" className="icon-button" aria-label={t("Закрыть форму подписки")} onClick={close}><X size={18}/></button></div>
    {create&&<label>{t("Готовый пример")}<div className="select-wrap"><select aria-label={t("Готовый пример подписки")} defaultValue="" onChange={event=>{const template=subscriptionTemplates.find(x=>x.id===event.target.value);if(template){setName(template.name);setPrice(String(template.price));}}}><option value="">{t("Своя подписка")}</option>{subscriptionTemplates.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select><ChevronDown size={16}/></div></label>}
    <label>{t("Продавец или сервис")}<input id="subscription-name" required maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder={t("Например, Spotify")}/></label>
    <label>{t("Сумма, ₸")}<input id="subscription-price" type="number" required min="0.01" max="1000000000" step="0.01" inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)}/></label>
    <label>{t("Следующая ожидаемая оплата")}<input id="subscription-date" type="date" required min="2000-01-01" max="2100-12-31" value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label className="recurring-toggle"><input type="checkbox" checked={reminders} onChange={e=>setReminders(e.target.checked)}/><span>{t("Напоминать об оплате")}</span></label>
    {create&&<p className="muted subscription-form-note">{t("Добавится только расписание. Баланс изменится, когда вы запишете фактическую оплату.")}</p>}
    {error&&<p role="alert" className="form-error">{t(error)}</p>}
    <div className="action-row"><button className="primary-button"><Check size={16}/>{busy?t("Сохранение…"):create?t("Создать подписку"):t("Сохранить")}</button><button type="button" className="secondary-button" onClick={close}>{t("Отмена")}</button></div>
  </fieldset></form>;
}

function PaymentForm({ item,today,busy,save,close }) {
  const { t, money, dateLabel } = useInterface();
  const [occurredAt,setOccurredAt]=useState(`${today}T12:00`);
  return <form className="subscription-payment-form" onSubmit={event=>{event.preventDefault();save({expectedDate:item.nextDate,expectedPrice:item.price,occurredAt});}}><fieldset disabled={busy}>
    <div className="panel-heading"><div><span className="section-kicker">{t("Фактический платёж")}</span><h2>{t("Записать оплату")}</h2></div><button type="button" aria-label={t("Закрыть запись оплаты")} className="icon-button" onClick={close}><X size={18}/></button></div>
    <p className="payment-service">{item.name}<strong>−{money(item.price)}</strong></p><p className="muted">{t("Ожидаемая дата: {date}", { date: dateLabel(item.nextDate) })}</p>
    <label>{t("Когда прошла оплата")}<input id="subscription-paid-at" type="datetime-local" value={occurredAt} required min="2000-01-01T00:00" max={`${today}T23:59`} onChange={e=>setOccurredAt(e.target.value)}/></label>
    <p className="muted subscription-form-note">{t("Добавим расход в историю и перенесём расписание на следующий месяц. Monetra не переводит деньги.")}</p>
    <div className="action-row"><button className="primary-button"><Check size={16}/>{busy?t("Сохранение…"):t("Подтвердить запись оплаты")}</button><button className="secondary-button" type="button" onClick={close}>{t("Отмена")}</button></div>
  </fieldset></form>;
}

export default function SubscriptionManager({ state,actions,busy,error,suggestions }) {
  const { t, money, dateLabel, dueLabel, locale } = useInterface();
  const [tab,setTab]=useState('subscriptions'),[query,setQuery]=useState(''),[filter,setFilter]=useState('all');
  const [selectedId,setSelectedId]=useState(null),[editing,setEditing]=useState(false),[creating,setCreating]=useState(false),[payment,setPayment]=useState(null);
  const tabsRef=useRef(null);
  const rejected=state.rejectedSuggestions || [];
  const selected=state.subscriptions.find(x=>x.id===selectedId);
  const tabs=[['subscriptions','Мои подписки',state.subscriptions.length],['suggestions','Предложения',state.suggestions.length],['rejected','Отклонённые',rejected.length]];
  const items=state.subscriptions.filter(item=>{
    const days=daysBetween(item.nextDate,state.today);
    return item.name.toLocaleLowerCase(locale).includes(query.trim().toLocaleLowerCase(locale)) && (filter==='all'||filter==='soon'&&days>=0&&days<=30||filter==='overdue'&&days<0);
  });
  const overdue=state.subscriptions.filter(x=>daysBetween(x.nextDate,state.today)<0).length;
  const selectTab=id=>{setTab(id);setEditing(false);};
  const keyboardTab=event=>{
    const index=tabs.findIndex(x=>x[0]===tab);
    const next=event.key==='ArrowRight'?(index+1)%3:event.key==='ArrowLeft'?(index+2)%3:event.key==='Home'?0:event.key==='End'?2:null;
    if(next!==null){event.preventDefault();selectTab(tabs[next][0]);tabsRef.current.querySelectorAll('[role="tab"]')[next].focus();}
  };
  return <>
    <div className="page-title subscription-page-title"><div><span className="section-kicker">{t("Подписки и регулярные расходы")}</span><h1>{t("Управление подписками")}</h1><p>{t("Суммы, следующие даты и напоминания — в одном месте.")}</p></div><button className="secondary-button" disabled={busy} onClick={()=>setCreating(true)}><Plus size={17}/>{t("Добавить подписку")}</button></div>
    <div className="subscription-overview"><div><span>{t("Подтверждено")}</span><strong>{state.subscriptions.length}</strong></div><div><span>{t("Ближайшие 30 дней")}</span><strong>{money(state.forecastTotal)}</strong></div><div><span>{t("Требуют проверки")}</span><strong className={overdue?'negative':''}>{overdue}</strong></div></div>
    {state.reminders.length>0&&<section className="reminder-banner" aria-label={t("Напоминания об оплате")}><Bell size={21}/><div><h2>{t("Проверьте предстоящие оплаты")}</h2>{state.reminders.map(item=><p key={item.id}><button className="reminder-link" onClick={()=>{setTab('subscriptions');setSelectedId(item.id);}}>{item.name}</button> · {money(item.price)} · {dueLabel(item.nextDate,state.today)}</p>)}<small>{t("Напоминаем за {days} дн. до оплаты. Окно меняется в настройках.", { days: state.profile.reminderDays })}</small></div></section>}
    <div className="subscription-tabs" role="tablist" aria-label={t("Управление подписками")} ref={tabsRef}>{tabs.map(([id,label,count])=><button key={id} id={`tab-${id}`} role="tab" aria-selected={tab===id} aria-controls={`panel-${id}`} tabIndex={tab===id?0:-1} onKeyDown={keyboardTab} onClick={()=>selectTab(id)}>{t(label)}<span aria-hidden="true">{count}</span></button>)}</div>
    <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="subscription-tab-panel" key={tab}>
      {tab==='subscriptions'&&<section className="surface managed-subscriptions">
        <div className="section-head"><div><span className="section-kicker">{t("Подтверждено вами")}</span><h2>{t("Мои подписки")}</h2></div><CalendarClock size={21} className="sparkle"/></div>
        <div className="filter-row"><label className="search"><Search size={17}/><input aria-label={t("Поиск подписки")} placeholder={t("Найти сервис")} value={query} onChange={e=>setQuery(e.target.value)}/></label><div className="select-wrap subscription-filter"><select aria-label={t("Показать подписки")} value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">{t("Все даты")}</option><option value="soon">{t("Ближайшие 30 дней")}</option><option value="overdue">{t("Требуют проверки")}</option></select><ChevronDown size={16}/></div></div>
        {items.length?<div className="subscription-grid">{items.map(item=><button className={`subscription-card ${daysBetween(item.nextDate,state.today)<0?'overdue':''}`} key={item.id} aria-pressed={selectedId===item.id} onClick={()=>{setSelectedId(item.id);setEditing(false);}}><span className="transaction-icon small"><WalletCards size={18}/></span><div><strong>{item.name}</strong><span>{dueLabel(item.nextDate,state.today)}</span></div><strong className="subscription-price">−{money(item.price)}</strong><span className="subscription-reminder-state"><Bell size={13}/>{item.reminderEnabled?t("Напоминание включено"):t("Без напоминания")}</span></button>)}</div>:<div className="empty">{state.subscriptions.length?t("По этому запросу подписки не найдены."):t("Подтвердите предложение или добавьте подписку вручную.")}</div>}
        <Reveal open={Boolean(selected)}>{selected&&<div className="payment-detail" key={selected.id}><button className="icon-button" aria-label={t("Закрыть подробности")} onClick={()=>setSelectedId(null)}><X size={16}/></button><span className="section-kicker">{t("Повторяющийся платёж")}</span><h3>{selected.name}</h3>{editing?<SubscriptionFields initial={selected} busy={busy} close={()=>setEditing(false)} save={async value=>{if(await actions.update(selected.id,value))setEditing(false);}}/>:<>
          <p><b>{t("Следующая ожидаемая оплата:")}</b> {dateLabel(selected.nextDate)}</p><p><b>{t("Сумма:")}</b> −{money(selected.price)}</p><p><b>{t("Повтор:")}</b> {' '}{t('каждый месяц, {day}-го числа; в коротком месяце — в последний день.', { day: selected.anchorDay })}</p>
          {daysBetween(selected.nextDate,state.today)<0&&<p className="negative">{t("Ожидаемая дата прошла. Если оплата состоялась, запишите её; иначе проверьте расписание.")}</p>}
          {!selected.hasHistory&&selected.source!=='manual'&&<p className="muted">{t("Связанная операция удалена из истории. Проверьте подписку у поставщика услуги.")}</p>}
          <div className="action-row"><button className="secondary-button" disabled={busy} onClick={()=>setPayment(selected)}><Check size={15}/>{t("Записать оплату")}</button><button className="secondary-button" disabled={busy} onClick={()=>setEditing(true)}><Pencil size={14}/>{t("Изменить")}</button><button className="text-button" disabled={busy} onClick={()=>actions.update(selected.id,{reminderEnabled:!selected.reminderEnabled})}>{selected.reminderEnabled?t("Отключить напоминание"):t("Включить напоминание")}</button><button className="text-button" disabled={busy} onClick={()=>actions.removeSubscription(selected.id)}>{t("Убрать из повторяющихся")}</button></div>
        </>}</div>}</Reveal>
        <p className="muted footer-note">{t("Удаление расписания сохраняет операции. Отменить саму услугу нужно у её поставщика.")}</p>
      </section>}
      {tab==='suggestions'&&<>{suggestions}{!state.transactions.length&&<button disabled={busy} className="secondary-button" onClick={actions.samples}><Sparkles size={16}/>{t("Загрузить примеры")}</button>}</>}
      {tab==='rejected'&&<section className="surface"><div className="section-head"><div><span className="section-kicker">{t("Ваши решения")}</span><h2>{t("Отклонённые предложения")}</h2></div></div><p className="muted">{t("Эти предложения не входят в прогноз и напоминания. Их можно вернуть для повторной проверки.")}</p>{rejected.length?rejected.map(item=><div className="rejected-suggestion" key={item.key}><div><strong>{item.name}</strong><span>{money(item.price)} · {t("{count} месяца истории", { count: item.occurrences })}</span></div><button className="secondary-button" disabled={busy} onClick={()=>actions.restoreSuggestion(item)}>{t("Вернуть в предложения")}</button></div>):<div className="empty">{t("Отклонённых предложений пока нет.")}</div>}</section>}
    </div>
    <Modal open={creating} busy={busy} error={error ? t(error) : error} label={t("Добавить подписку")} onClose={()=>setCreating(false)}><SubscriptionFields create initial={{nextDate:state.today}} busy={busy} close={()=>setCreating(false)} save={async value=>{if(await actions.createSubscription(value)){setCreating(false);setTab('subscriptions');setQuery('');setFilter('all');}}}/></Modal>
    <Modal open={Boolean(payment)} busy={busy} error={error ? t(error) : error} label={t("Записать оплату")} onClose={()=>setPayment(null)}>{payment&&<PaymentForm item={payment} today={state.today} busy={busy} close={()=>setPayment(null)} save={async value=>{if(await actions.recordPayment(payment.id,value))setPayment(null);}}/>}</Modal>
  </>;
}
