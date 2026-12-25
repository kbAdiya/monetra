import React, { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { request } from './api.js';
import { articlesByLanguage } from './educationArticles.js';
import { useInterface } from './Interface.jsx';

function Publication({ item }) {
  const { dateLabel, t } = useInterface();
  return <article className="publication">
    <p className="publication-meta muted">
      {item.source} · <time dateTime={item.date}>{dateLabel(item.date)}</time>
      {item.language && <> · {t(item.language === 'ru' ? 'Оригинал на русском' : 'Оригинал на английском')}</>}
    </p>
    <h3>
      <a href={item.url} target="_blank" rel="noopener noreferrer">
        {item.title} <ExternalLink size={15} aria-hidden="true" />
      </a>
    </h3>
    {item.summary && <p>{item.summary}</p>}
  </article>;
}

export default function FinancialEducation({ onSessionExpired }) {
  const { t, language } = useInterface();
  const [feed, setFeed] = useState(null);
  const news = feed?.language === language ? feed.data : null;

  useEffect(() => {
    const controller = new AbortController();
    request(`/financial-news?lang=${language}`, { signal: controller.signal }).then(
      data => { if (!controller.signal.aborted) setFeed({ language, data }); },
      error => {
        if (controller.signal.aborted) return;
        if (error.status === 401) onSessionExpired(error.message);
        else setFeed({ language, data: { available: false, items: [] } });
      },
    );
    return () => controller.abort();
  }, [language, onSessionExpired]);

  const source = t('Национальный Банк Казахстана');
  const pressPage = `https://nationalbank.kz/${language}/news/press-relizy/rubrics/2367`;
  return <>
    <header className="page-title">
      <h1>{t('Финансовая грамотность')}</h1>
      <p>{t('Новости и учебные материалы о личных финансах. Материалы носят общий образовательный характер.')}</p>
    </header>
    <div className="education-layout">
      <section className="surface education-section">
        <h2>{t('Учебные статьи')}</h2>
        {articlesByLanguage[language].map(item => <Publication key={item.url} item={{ ...item, language }} />)}
      </section>
      <section className="surface education-section" aria-busy={news === null}>
        <h2>{t('Новости Нацбанка')}</h2>
        {news === null && <p className="muted" role="status">{t('Загружаем новости…')}</p>}
        {news?.available && news.items.map(item => <Publication key={item.url} item={{ ...item, source }} />)}
        {news && !news.available && <p className="muted" role="status">{t('Новости временно недоступны. Учебные статьи по-прежнему доступны.')}</p>}
        <a className="publication-source" href={pressPage} target="_blank" rel="noopener noreferrer">{t('Все пресс-релизы')} <ExternalLink size={15} aria-hidden="true" /></a>
      </section>
    </div>
  </>;
}
