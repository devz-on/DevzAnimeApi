import * as cheerio from 'cheerio';

const BASE_URL = 'https://hianime.to';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

async function fetchText(path, extraHeaders = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    headers: {
      'User-Agent': USER_AGENT,
      ...extraHeaders,
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch ${path}: ${response.status}`);
  }

  return response.text();
}

async function getSearch(query, page = 1) {
  const html = await fetchText(`/search?keyword=${encodeURIComponent(query)}&page=${page}`);
  const $ = cheerio.load(html);
  const results = [];

  $('.film_list-wrap .flw-item').each((_, el) => {
    const anchor = $(el).find('.film-detail .film-name .dynamic-name');
    const href = anchor.attr('href') || '';
    const id = href.split('/').pop()?.split('?')[0] || null;

    results.push({
      title: anchor.text().trim() || null,
      img: $(el).find('.film-poster .film-poster-img').attr('data-src') || null,
      link: href ? `${BASE_URL}${href}` : null,
      id,
      releaseDate: null,
    });
  });

  return results;
}

async function getPopularAnime(page = 1, max = 20) {
  const html = await fetchText(`/most-popular?page=${page}`);
  const $ = cheerio.load(html);
  const results = [];

  $('.film_list-wrap .flw-item').each((_, el) => {
    const anchor = $(el).find('.film-detail .film-name .dynamic-name');
    const href = anchor.attr('href') || '';
    const id = href.split('/').pop()?.split('?')[0] || null;

    results.push({
      title: anchor.text().trim() || null,
      image: $(el).find('.film-poster .film-poster-img').attr('data-src') || null,
      link: href ? `${BASE_URL}${href}` : null,
      id,
      releaseDate: null,
    });
  });

  return results.slice(0, max);
}

async function getRecentAnime(page = 1) {
  const html = await fetchText(`/recently-updated?page=${page}`);
  const $ = cheerio.load(html);
  const results = [];

  $('.film_list-wrap .flw-item').each((_, el) => {
    const anchor = $(el).find('.film-detail .film-name .dynamic-name');
    const href = anchor.attr('href') || '';
    const id = href.split('/').pop()?.split('?')[0] || null;

    results.push({
      title: anchor.text().trim() || null,
      episode: $(el).find('.tick-eps').first().text().trim() || null,
      image: $(el).find('.film-poster .film-poster-img').attr('data-src') || null,
      link: href ? `${BASE_URL}${href}` : null,
      id,
    });
  });

  return results;
}

async function getAnime(id) {
  const html = await fetchText(`/${id}`);
  const $ = cheerio.load(html);

  const data = {
    name: $('.anis-content .film-name').first().text().trim() || '',
    image: $('.anis-content .film-poster-img').first().attr('src') || null,
    id,
    plot_summary: $('.anisc-info-wrap .item:contains("Overview:") .text').text().trim() || null,
    genres: $('.anisc-info-wrap .item:contains("Genres:") a')
      .map((_, el) => $(el).text().trim())
      .get(),
    episodes: [],
  };

  const mediaId = id.split('-').pop();
  if (mediaId && /^\d+$/.test(mediaId)) {
    const epRes = await fetch(`${BASE_URL}/ajax/v2/episode/list/${mediaId}`, {
      headers: {
        Referer: `${BASE_URL}/watch/${id}`,
        'User-Agent': USER_AGENT,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    const epData = await epRes.json();
    const $$ = cheerio.load(epData.html || '');
    const episodes = [];

    $$('.ssl-item.ep-item').each((idx, el) => {
      const epId = $$(el).attr('href')?.replace('/watch/', '').replace('?', '::') || null;
      const epNum =
        Number($$(el).attr('data-number')) || Number($$(el).find('.ssli-order').text()) || idx + 1;
      if (epId) episodes.push([String(epNum), epId]);
    });

    data.episodes = episodes.reverse();
  }

  return data;
}

async function getEpisode(id) {
  const episodeId = id.includes('ep=') ? id.split('ep=').pop() : id.split('::ep=').pop();
  const serverRes = await fetch(`${BASE_URL}/ajax/v2/episode/servers?episodeId=${episodeId}`, {
    headers: {
      Referer: `${BASE_URL}/watch/${id.replace('::', '?')}`,
      'User-Agent': USER_AGENT,
      'X-Requested-With': 'XMLHttpRequest',
    },
  });

  const serverJson = await serverRes.json();
  const $ = cheerio.load(serverJson.html || '');
  const servers = {};
  let primarySource = null;

  const serverNodes = $('.server-item');
  for (const node of serverNodes.toArray()) {
    const el = $(node);
    const name = el.find('a').text().trim().toLowerCase();
    const sid = el.attr('data-id');
    if (!sid) continue;

    const sourceRes = await fetch(`${BASE_URL}/ajax/v2/episode/sources?id=${sid}`, {
      headers: {
        Referer: `${BASE_URL}/watch/${id.replace('::', '?')}`,
        'User-Agent': USER_AGENT,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    const sourceJson = await sourceRes.json();
    servers[name] = sourceJson.link || null;
    if (!primarySource && sourceJson.link) primarySource = sourceJson.link;
  }

  return {
    name: id,
    episodes: null,
    stream: primarySource
      ? {
          Referer: `${BASE_URL}/watch/${id.replace('::', '?')}`,
          sources: [{ file: primarySource, type: 'embed' }],
          sources_bk: [],
        }
      : null,
    servers,
  };
}

async function GogoDLScrapper(id) {
  const data = await getEpisode(id);
  return data.servers;
}

export { getSearch, getAnime, getRecentAnime, getPopularAnime, getEpisode, GogoDLScrapper };
