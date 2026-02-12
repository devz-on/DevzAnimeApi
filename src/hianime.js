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

function normalizeAnimeId(value = '') {
  if (!value) return '';
  return value.trim().replace(/^\/+/, '').replace(/^watch\//, '').replace(/^anime\//, '');
}

function decodeQueryValue(value = '') {
  if (!value) return '';

  try {
    return decodeURIComponent(value);
  } catch (e) {
    return value;
  }
}

function animeCardToLegacyObject($, el, imageSelector = '.film-poster .film-poster-img') {
  const anchor = $(el).find('.film-detail .film-name .dynamic-name');
  const href = anchor.attr('href') || '';
  const id = href.split('/').pop()?.split('?')[0] || null;

  return {
    title: anchor.text().trim() || null,
    image: $(el).find(imageSelector).attr('data-src') || $(el).find(imageSelector).attr('src') || null,
    img: $(el).find(imageSelector).attr('data-src') || $(el).find(imageSelector).attr('src') || null,
    link: href ? `${BASE_URL}${href}` : null,
    id,
    releaseDate: null,
  };
}

async function getSearch(query, page = 1) {
  const decodedQuery = decodeQueryValue(query);
  const html = await fetchText(`/search?keyword=${encodeURIComponent(decodedQuery)}&page=${page}`);
  const $ = cheerio.load(html);

  return $('.film_list-wrap .flw-item')
    .map((_, el) => animeCardToLegacyObject($, el))
    .get();
}

async function getPopularAnime(page = 1, max = 20) {
  const html = await fetchText(`/most-popular?page=${page}`);
  const $ = cheerio.load(html);

  return $('.film_list-wrap .flw-item')
    .map((_, el) => animeCardToLegacyObject($, el))
    .get()
    .slice(0, max);
}

async function getRecentAnime(page = 1) {
  const html = await fetchText(`/recently-updated?page=${page}`);
  const $ = cheerio.load(html);

  return $('.film_list-wrap .flw-item')
    .map((_, el) => {
      const item = animeCardToLegacyObject($, el);
      return {
        ...item,
        episode: $(el).find('.tick-eps').first().text().trim() || null,
      };
    })
    .get();
}

async function resolveAnimeId(input) {
  const normalized = normalizeAnimeId(input);

  try {
    const html = await fetchText(`/${normalized}`);
    const $ = cheerio.load(html);
    const exists = $('.anis-content .film-name').first().text().trim();
    if (exists) return normalized;
  } catch (e) {
    // fallback to search
  }

  const search = await getSearch(normalized, 1);
  if (!search.length || !search[0].id) {
    throw new Error('Anime not found');
  }

  return search[0].id;
}

async function getAnime(inputId) {
  const id = await resolveAnimeId(inputId);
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

    if (epRes.ok) {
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
  }

  return data;
}

async function getEpisode(id) {
  const normalizedId = id.replace(/^\/+/, '');
  const episodeId = normalizedId.includes('ep=')
    ? normalizedId.split('ep=').pop()
    : normalizedId.split('::ep=').pop();

  const watchReferer = `${BASE_URL}/watch/${normalizedId.replace('::', '?')}`;

  const serverRes = await fetch(`${BASE_URL}/ajax/v2/episode/servers?episodeId=${episodeId}`, {
    headers: {
      Referer: watchReferer,
      'User-Agent': USER_AGENT,
      'X-Requested-With': 'XMLHttpRequest',
    },
  });

  if (!serverRes.ok) {
    throw new Error('Episode servers not found');
  }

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
        Referer: watchReferer,
        'User-Agent': USER_AGENT,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });

    if (!sourceRes.ok) continue;

    const sourceJson = await sourceRes.json();
    servers[name] = sourceJson.link || null;
    if (!primarySource && sourceJson.link) primarySource = sourceJson.link;
  }

  return {
    name: normalizedId,
    episodes: null,
    stream: primarySource
      ? {
          Referer: watchReferer,
          sources: [{ file: primarySource, type: 'embed' }],
          sources_bk: [],
        }
      : null,
    servers,
  };
}

async function getHomeData() {
  const html = await fetchText('/home');
  const $ = cheerio.load(html);

  const trending = [];
  $('#trending-home .swiper-container .swiper-slide').each((idx, el) => {
    const titleEl = $(el).find('.item .film-title');
    const imageEl = $(el).find('.film-poster');
    const href = imageEl.attr('href') || '';

    trending.push({
      title: titleEl.text().trim() || null,
      alternativeTitle: titleEl.attr('data-jname') || null,
      rank: idx + 1,
      poster: imageEl.find('img').attr('data-src') || null,
      id: href.split('/').pop()?.split('?')[0] || null,
    });
  });

  const popular = [];
  $('#anime-featured .anif-block')
    .first()
    .find('.anif-block-ul ul li')
    .each((_, item) => {
      const titleEl = $(item).find('.film-detail .film-name a');
      const href = titleEl.attr('href') || '';

      popular.push({
        title: titleEl.attr('title') || titleEl.text().trim() || null,
        alternativeTitle: titleEl.attr('data-jname') || null,
        id: href.split('/').pop()?.split('?')[0] || null,
        image: $(item).find('.film-poster .film-poster-img').attr('data-src') || null,
        link: href ? `${BASE_URL}${href}` : null,
      });
    });

  return {
    anilistTrending: trending,
    gogoPopular: popular,
  };
}

async function getRecommendations(input) {
  const animeId = await resolveAnimeId(input);
  const html = await fetchText(`/${animeId}`);
  const $ = cheerio.load(html);

  const recommendations = [];
  $('.block_area.block_area_category .tab-content .film_list-wrap .flw-item').each((_, el) => {
    const titleEl = $(el).find('.film-detail .film-name .dynamic-name');
    const href = titleEl.attr('href') || '';
    recommendations.push({
      title: titleEl.text().trim() || null,
      alternativeTitle: titleEl.attr('data-jname') || null,
      id: href.split('/').pop()?.split('?')[0] || null,
      image: $(el).find('.film-poster .film-poster-img').attr('data-src') || null,
      type: $(el).find('.fd-infor .fdi-item').first().text().trim() || null,
      duration: $(el).find('.fd-infor .fdi-duration').text().trim() || null,
    });
  });

  return recommendations;
}

async function getUpcoming(page = 1) {
  const html = await fetchText(`/top-upcoming?page=${page}`);
  const $ = cheerio.load(html);

  return $('.film_list-wrap .flw-item')
    .map((_, el) => animeCardToLegacyObject($, el))
    .get();
}

async function GogoDLScrapper(id) {
  const data = await getEpisode(id);
  return data.servers;
}

export {
  getSearch,
  getAnime,
  getRecentAnime,
  getPopularAnime,
  getEpisode,
  getHomeData,
  getRecommendations,
  getUpcoming,
  GogoDLScrapper,
};
