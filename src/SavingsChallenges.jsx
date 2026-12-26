
import React, { useState } from 'react';
import { PiggyBank, Plus, Trash2, Trophy } from 'lucide-react';
import { useInterface } from './Interface.jsx';
import './challenges.css';

export default function SavingsChallenges({ state, actions, busy }) {
  const { t, money, dateLabel } = useInterface();

  const challenges = state.savingsChallenges || [];

  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [deadline, setDeadline] = useState('');
  const [deposits, setDeposits] = useState({});

  const totalSaved = challenges.reduce(
    (sum, item) => sum + item.savedMinor, 0
  );

  const completed = challenges.filter(
    item => item.savedMinor >= item.targetMinor
  ).length;

  async function create(event) {
    event.preventDefault();

    const ok = await actions.createChallenge({
      name: name.trim(),
      target: Number(target),
      deadline
    });

    if (ok) {
      setName('');
      setTarget('');
      setDeadline('');
    }
  }

  async function deposit(event, id) {
    event.preventDefault();

    const ok = await actions.depositChallenge(
      id,
      Number(deposits[id])
    );

    if (ok) {
      setDeposits(previous => ({
        ...previous,
        [id]: ''
      }));
    }
  }

  return <>
    <header className="page-title">
      <h1>{t('Челленджи накоплений')}</h1>
      <p>{t('Ставьте финансовые цели и отслеживайте свой прогресс.')}</p>
    </header>

    <div className="challenge-summary">
      <section className="surface">
        <PiggyBank size={24} />
        <p className="muted">{t('Всего накоплено')}</p>
        <h2>{money(totalSaved / 100)}</h2>
      </section>

      <section className="surface">
        <Trophy size={24} />
        <p className="muted">{t('Завершённые челленджи')}</p>
        <h2>{completed} / {challenges.length}</h2>
      </section>
    </div>

    <section className="surface challenge-create">
      <h2>{t('Новый челлендж')}</h2>

      <form className="savings-controls" onSubmit={create}>
        <label>
          {t('Название')}
          <input
            required
            maxLength={100}
            value={name}
            placeholder={t('Например, путешествие')}
            onChange={e => setName(e.target.value)}
          />
        </label>

        <label>
          {t('Целевая сумма')}
          <input
            type="number"
            min="0.01"
            step="0.01"
            required
            value={target}
            onChange={e => setTarget(e.target.value)}
          />
        </label>

        <label>
          {t('Дата завершения')}
          <input
            type="date"
            min={state.today}
            required
            value={deadline}
            onChange={e => setDeadline(e.target.value)}
          />
        </label>

        <button
          type="submit"
          className="primary-button"
          disabled={busy}
        >
          <Plus size={18} />
          {t('Создать челлендж')}
        </button>
      </form>
    </section>

    <div className="challenge-list">
      {challenges.length === 0 && (
        <section className="surface">
          <h2>{t('Пока нет челленджей')}</h2>
          <p className="muted">
            {t('Создайте свою первую цель накопления.')}
          </p>
        </section>
      )}

      {challenges.map(item => {
        const progress = Math.min(
          100,
          item.savedMinor / item.targetMinor * 100
        );

        const done = item.savedMinor >= item.targetMinor;
        const overdue = !done && item.deadline < state.today;
        const remaining = item.targetMinor - item.savedMinor;

        return (
          <section className="surface challenge-card" key={item.id}>
            <div className="challenge-header">
              <div>
                <h2>{item.name}</h2>
                <p className="muted">
                  {t('До')} {dateLabel(item.deadline)}
                </p>
              </div>

              <button
                type="button"
                className="delete-button"
                aria-label={t('Удалить челлендж')}
                disabled={busy}
                onClick={() => {
                  if (window.confirm(t('Удалить этот челлендж?'))) {
                    actions.deleteChallenge(item.id);
                  }
                }}
              >
                <Trash2 size={18} />
              </button>
            </div>

            <span className="challenge-status">
              {done
                ? t('Цель достигнута')
                : overdue
                  ? t('Срок истёк')
                  : t('В процессе')}
            </span>

            <div className="challenge-amount">
              <strong>{money(item.savedMinor / 100)}</strong>
              <span className="muted">
                / {money(item.targetMinor / 100)}
              </span>
            </div>

            <progress max={100} value={progress} />

            <div className="challenge-header">
              <span>{Math.floor(progress)}%</span>
              <span className="muted">
                {t('Осталось')}: {money(remaining / 100)}
              </span>
            </div>

            {!done && (
              <form
                className="challenge-deposit"
                onSubmit={event => deposit(event, item.id)}
              >
                <input
                  type="number"
                  min="0.01"
                  max={remaining / 100}
                  step="0.01"
                  required
                  aria-label={t('Сумма пополнения')}
                  placeholder={t('Сумма пополнения')}
                  value={deposits[item.id] || ''}
                  onChange={event => setDeposits(previous => ({
                    ...previous,
                    [item.id]: event.target.value
                  }))}
                />

                <button
                  type="submit"
                  className="secondary-button"
                  disabled={busy}
                >
                  <Plus size={16} />
                  {t('Пополнить')}
                </button>
              </form>
            )}
          </section>
        );
      })}
    </div>
  </>;
}
