import React, { useMemo } from 'react';
import { financialHealth } from '../shared/financialAnalysis.js';
import { useInterface } from './Interface.jsx';
import './financialHealth.css';

export default function FinancialHealth({ transactions, today }) {
  const { t, locale, signedMoney, dateLabel } = useInterface();
  const health = useMemo(() => financialHealth(transactions, today), [transactions, today]);
  const { summary, score, cashFlow, consistency, balanced, active, periods } = health;
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const shortDate = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' });
  const day = value => shortDate.format(new Date(value + 'T12:00:00'));
  return <section className="surface financial-health" aria-labelledby="health-heading">
    <div className="health-overview">
      <div className="health-ring" style={{ '--score': (score ?? 0) + '%' }}>
        <strong>{score ?? '—'}</strong><span>/ 100</span>
      </div>
      <div>
        <span className="section-kicker">{t('Последние 90 дней')}</span>
        <h2 id="health-heading">{t('Финансовое здоровье')}</h2>
        {score === null
          ? <p className="muted">{t('Для оценки нужны и доходы, и расходы за последние 90 дней.')}</p>
          : <>
            <p>{t('Остаток за период')} <b>{signedMoney(summary.netMinor / 100)}</b></p>
            {active < 3 && <small className="muted">{t('Предварительная оценка. История есть не во всех периодах.')}</small>}
          </>}
      </div>
      {score !== null && <div className="health-factors">
        <div><span>{t('Остаток от дохода')} · {percent.format(summary.retainedShare)}</span><b>{cashFlow} / 60</b></div>
        <div><span>{t('Периоды без дефицита')} · {balanced}/{active}</span><b>{consistency} / 40</b></div>
      </div>}
    </div>
    <details>
      <summary>{t('Как рассчитывается оценка')}</summary>
      <p>{dateLabel(summary.start)} – {dateLabel(today)} · {t('Операций за период')} {summary.count}</p>
      <p>{t('Из доходов вычитаем расходы и делим остаток на доходы. При −20% и ниже даём 0 баллов, при 0% — 30, при +20% и выше — 60. Между этими точками баллы растут равномерно.')}</p>
      <p>{t('Ещё 40 баллов умножаем на долю 30-дневных периодов, в которых расходы не превысили доходы. Пустые периоды пропускаем. Оба результата округляем и складываем.')}</p>
      {periods.map(p => <div className="health-period" key={p.start}>
        <span>{day(p.start)} – {day(p.end)}</span>
        <b>{p.count ? signedMoney(p.netMinor / 100) : t('Нет операций')}</b>
      </div>)}
      <p>{t('Оценка Monetra зависит от полноты записей. Учитываются только внесённые операции, без прогнозов списаний.')}</p>
    </details>
  </section>;
}
