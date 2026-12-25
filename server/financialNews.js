import { validDate } from './domain.js';

const origin = 'https://nationalbank.kz';
const entities = { amp: '&', apos: "'", quot: '"', nbsp: ' ', laquo: '«', raquo: '»', ndash: '–', mdash: '—', lt: '<', gt: '>' };

function plainTitle(html) {
  return html.replace(/<[^>]*>/g, '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name) => {
    if (!name.startsWith('#')) return Object.hasOwn(entities, name) ? entities[name] : entity;
    const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  }).replace(/\s+/g, ' ').trim();
}

export function parsePressReleases(html, language) {
  const articles = new Map();
  const links = [...html.matchAll(/<a\b[^>]*\bhref=["']((?:https:\/\/nationalbank\.kz)?\/(?:ru|en)\/news\/press-relizy\/\d+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  for (const [index, match] of links.entries()) {
    const [, href, markup] = match;
    const url = new URL(href, origin);
    if (!url.pathname.startsWith(`/${language}/`)) continue;
    const end = Math.min(links[index + 1]?.index ?? html.length, match.index + match[0].length + 2000);
    const date = html.slice(match.index + match[0].length, end).match(/<time\b[^>]*\bdatetime=["'](\d{4}-\d{2}-\d{2})["']/i)?.[1];
    const title = plainTitle(markup);
    if (date && validDate(date) && title) articles.set(url.href, { title, date, url: url.href });
  }
  return [...articles.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
}

export function createFinancialNews(fetchFeed = fetch) {
  const cache = new Map();
  return function loadNews(language) {
    const locale = language === 'en' ? 'en' : 'ru';
    const cached = cache.get(locale);
    if (cached && cached.until > Date.now()) return cached.result;

    const entry = { until: Infinity };
    entry.result = (async () => {
      let items = [];
      try {
        const response = await fetchFeed(`${origin}/${locale}/news/press-relizy/rubrics/2367`, {
          signal: AbortSignal.timeout(5000),
        });
        if (response.ok) items = parsePressReleases(await response.text(), locale);
      } catch {
        // The client can still show its bundled educational materials.
      }
      entry.until = Date.now() + (items.length ? 30 * 60_000 : 60_000);
      return { available: items.length > 0, items };
    })();
    cache.set(locale, entry);
    return entry.result;
  };
}
