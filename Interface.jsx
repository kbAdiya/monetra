import React, { createContext, useContext, useEffect, useState } from 'react';
import { english } from './translations.js';

const storageKey = 'monetra-interface';
const defaults = { language: 'ru', theme: 'light' };
const locales = { ru: 'ru-RU', en: 'en-KZ' };

function translate(language, text, values = {}) {
  const lengthError = language === 'en' && text.match(/^(.+): введите от 1 до (\d+) символов\.$/);
  if (lengthError) {
    const [, label, max] = lengthError;
    return translate(language, '{label}: введите от 1 до {max} символов.', { label: translate(language, label), max });
  }
  const message = language === 'en' && Object.hasOwn(english, text) ? english[text] : text;
  return message.replace(/\{(\w+)\}/g, (match, key) => Object.hasOwn(values, key) ? values[key] : match);
}

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return {
      language: saved?.language === 'en' ? 'en' : defaults.language,
      theme: saved?.theme === 'dark' ? 'dark' : defaults.theme,
    };
  } catch {
    return defaults;
  }
}

const InterfaceContext = createContext(null);

export function InterfaceProvider({ children }) {
  const [preferences, setPreferences] = useState(readPreferences);
  const { language, theme } = preferences;

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(storageKey, JSON.stringify(preferences));
    } catch {
      // Browser storage can be disabled. Keep the preference for this visit.
    }
  }, [preferences, language, theme]);

  const locale = locales[language];
  const t = (text, values) => translate(language, text, values);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  const money = value => `${number.format(Math.abs(value))} ₸`;
  const signedMoney = value => `${value < 0 ? '−' : ''}${money(value)}`;
  const dateLabel = value => date.format(new Date(`${value.slice(0, 10)}T12:00:00`));
  const dueLabel = (value, today) => {
    const days = Math.round((Date.parse(value) - Date.parse(today)) / 86400000);
    if (days === 0) return t('Ожидается сегодня');
    const formatted = dateLabel(value);
    return days < 0 ? t('Ожидалась {date}', { date: formatted }) : t('Через {days} дн. · {date}', { days, date: formatted });
  };
  const update = (key, value) => setPreferences(current => ({ ...current, [key]: value }));
  return <InterfaceContext.Provider value={{ language, theme, locale, t, money, signedMoney, dateLabel, dueLabel, update }}>
    {children}
  </InterfaceContext.Provider>;
}

export const useInterface = () => useContext(InterfaceContext);

export function InterfaceSettings({ compact = false }) {
  const { language, theme, t, update } = useInterface();
  return <section className={compact ? 'interface-settings interface-settings-compact' : 'surface interface-settings'}>
    {!compact && <h2>{t('Оформление')}</h2>}
    <div className="interface-controls">
      <label>{t('Язык')}
        <select value={language} onChange={event => update('language', event.target.value)}>
          <option value="ru" lang="ru">Русский</option>
          <option value="en" lang="en">English</option>
        </select>
      </label>
      <label>{t('Тема')}
        <select value={theme} onChange={event => update('theme', event.target.value)}>
          <option value="light">{t('Светлая')}</option>
          <option value="dark">{t('Тёмная')}</option>
        </select>
      </label>
    </div>
  </section>;
}
