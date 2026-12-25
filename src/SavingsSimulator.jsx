import React, { useMemo, useState } from 'react';
import { useInterface } from './Interface.jsx';
import { monthlyExpenses, projectSavings } from './savings.js';

export default function SavingsSimulator({ transactions, today, openTransaction }) {
  const { t, money, dateLabel, locale } = useInterface();
  const expenses = useMemo(() => monthlyExpenses(transactions), [transactions]);
  const months = [...expenses.keys()].sort().reverse();
  const [month, setMonth] = useState('');
  const [category, setCategory] = useState('');
  const [reduction, setReduction] = useState('25');
  const [duration, setDuration] = useState('6');
  const selectedMonth = expenses.has(month) ? month : months[0];
  const totals = expenses.get(selectedMonth);
  const categories = totals ? [...totals.keys()].sort((a, b) => t(a).localeCompare(t(b), locale)) : [];
  const selectedCategory = totals?.has(category) ? category : categories[0];
  const selectedExpenses = totals?.get(selectedCategory);
  const projection = projectSavings(selectedExpenses?.amountMinor, reduction === '' ? NaN : Number(reduction), Number(duration));
  const monthLabel = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });

  return <>
    <header className="page-title">
      <h1>{t('Симулятор экономии')}</h1>
      <p>{t('Посмотрите, сколько можно сэкономить при сокращении расходов в одной категории.')}</p>
    </header>
    {!selectedExpenses ? <section className="surface savings-empty">
      <h2>{t('Пока нет расходов для расчёта')}</h2>
      <p className="muted">{t('Добавьте расход, чтобы использовать его в сценарии.')}</p>
      <button type="button" className="secondary-button" onClick={openTransaction}>{t('Новая операция')}</button>
    </section> : <div className="savings-layout">
      <section className="surface">
        <h2>{t('Параметры сценария')}</h2>
        <div className="savings-controls">
          <label>{t('Месяц расходов')}
            <select value={selectedMonth} onChange={event => setMonth(event.target.value)}>
              {months.map(value => <option key={value} value={value}>{monthLabel.format(new Date(value + '-01T00:00:00Z'))}</option>)}
            </select>
          </label>
          <label>{t('Категория')}
            <select value={selectedCategory} onChange={event => setCategory(event.target.value)}>
              {categories.map(value => <option key={value} value={value}>{t(value)}</option>)}
            </select>
          </label>
          <label>{t('Сокращение расходов, %')}
            <input type="number" min="0" max="100" step="1" required value={reduction} onChange={event => setReduction(event.target.value)} />
          </label>
          <label>{t('Срок, месяцев')}
            <input type="number" min="1" max="60" step="1" required value={duration} onChange={event => setDuration(event.target.value)} />
          </label>
        </div>
        {!projection && <p role="status" className="muted">{t('Введите целый процент от 0 до 100 и срок от 1 до 60 месяцев.')}</p>}
        {selectedMonth === today.slice(0, 7) && <p className="muted">{t('Текущий месяц ещё идёт. В расчёте только уже записанные расходы.')}</p>}
      </section>
      <section className="surface savings-result">
        <h2>{t('Гипотетическая экономия')}</h2>
        <dl>
          <div><dt>{t('Расходы за месяц в выбранной категории')}</dt><dd>{money(selectedExpenses.amountMinor / 100)}</dd></div>
        </dl>
        <details className="savings-expenses">
          <summary>{t('Операции в расчёте ({count})', { count: selectedExpenses.transactions.length })}</summary>
          <ul>
            {selectedExpenses.transactions.map(transaction => (
              <li key={transaction.id}>
                <span><strong>{transaction.name}</strong><time dateTime={transaction.occurredAt}>{dateLabel(transaction.occurredAt)}</time></span>
                <span>{money(-transaction.amountMinor / 100)}</span>
              </li>
            ))}
          </ul>
        </details>
        <dl aria-live="polite" aria-atomic="true">
          <div><dt>{t('Экономия в месяц')}</dt><dd>{projection ? money(projection.monthly / 100) : '—'}</dd></div>
          <div><dt>{t('Экономия за весь срок')}</dt><dd><strong>{projection ? money(projection.total / 100) : '—'}</strong></dd></div>
        </dl>
        <p className="muted">{t('Расчёт предполагает, что расходы выбранного месяца повторялись бы каждый месяц.')}</p>
      </section>
    </div>}
  </>;
}
