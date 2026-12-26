
import React, { useState } from 'react';
import {
  Wallet, CalendarClock, PiggyBank,
  Receipt, AlertTriangle
} from 'lucide-react';
import { useInterface } from './Interface.jsx';
import { calculateSafeToSpend } from './safeToSpend.js';
import './safeToSpend.css';

export default function SafeToSpend({ state }) {
  const { t, money, signedMoney } = useInterface();

  const [nextIncomeDate, setNextIncomeDate] = useState('');
  const [plannedExpenses, setPlannedExpenses] = useState('');

  const result = calculateSafeToSpend(
    state,
    nextIncomeDate,
    Number(plannedExpenses)
  );

  return <>
    <header className="page-title">
      <h1>{t('Доступно для трат')}</h1>
      <p>
        {t('Узнайте, сколько можно потратить до следующего дохода.')}
      </p>
    </header>

    <section className="surface safe-settings">
      <h2>{t('Параметры расчёта')}</h2>

      <div className="safe-controls">
        <label>
          {t('Дата следующего дохода')}
          <input
            type="date"
            min={state.today}
            value={nextIncomeDate}
            onChange={e => setNextIncomeDate(e.target.value)}
          />
        </label>

        <label>
          {t('Дополнительные расходы')}
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="0"
            value={plannedExpenses}
            onChange={e => setPlannedExpenses(e.target.value)}
          />
        </label>
      </div>

      <p className="muted">
        {t('Баланс, подписки и накопления учитываются автоматически.')}
      </p>
    </section>

    {!result ? (
      <section className="surface safe-empty">
        <CalendarClock size={32} />
        <h2>{t('Укажите дату следующего дохода')}</h2>
        <p className="muted">
          {t('Выберите будущую дату и укажите расходы, если они есть.')}
        </p>
      </section>
    ) : (
      <>
        <div className="safe-summary">
          <section className="surface safe-hero">
            <Wallet size={26} />
            <p>{t('Безопасная сумма для трат')}</p>
            <h2>{money(result.safeToSpend)}</h2>
            <span>
              {t('Дней до дохода')}: {result.days}
            </span>
          </section>

          <section className="surface safe-daily">
            <CalendarClock size={26} />
            <p className="muted">
              {t('Безопасный дневной лимит')}
            </p>
            <h2>{money(result.dailyLimit)}</h2>
            <span className="muted">{t('В день')}</span>
          </section>
        </div>

        <section className="surface safe-breakdown">
          <h2>{t('Детализация расчёта')}</h2>

          <div className="safe-row">
            <span>
              <Wallet size={20} />
              {t('Текущий баланс')}
            </span>
            <strong>{signedMoney(result.balance)}</strong>
          </div>

          <div className="safe-row">
            <span>
              <CalendarClock size={20} />
              {t('Предстоящие регулярные платежи')}
            </span>
            <strong>−{money(result.subscriptions)}</strong>
          </div>

          <div className="safe-row">
            <span>
              <PiggyBank size={20} />
              {t('Зарезервированные накопления')}
            </span>
            <strong>−{money(result.savings)}</strong>
          </div>

          <div className="safe-row">
            <span>
              <Receipt size={20} />
              {t('Дополнительные расходы')}
            </span>
            <strong>−{money(result.plannedExpenses)}</strong>
          </div>

          <div className="safe-row safe-total">
            <span>{t('Доступно для трат')}</span>
            <strong>{money(result.safeToSpend)}</strong>
          </div>
        </section>

        {result.shortfall > 0 && (
          <section className="surface safe-warning">
            <AlertTriangle size={24} />
            <div>
              <h3>{t('Дефицит бюджета')}</h3>
              <p>
                {t('Не хватает')}: {money(result.shortfall)}
              </p>
              <p>
                {t('Пересмотрите запланированные расходы.')}
              </p>
            </div>
          </section>
        )}
      </>
    )}
  </>;
}
