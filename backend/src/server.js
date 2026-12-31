'use strict';

/**
 * NetFilm catalog backend (Node.js standard library only).
 *
 * Routes:
 *  GET /api/health
 *  GET /api/home
 *  GET /api/detail/:media_type/:id
 *  GET /api/search
 *  GET /api/discover
 *  GET /api/collection/:id
 *  GET /api/playback
 *
 * When TMDB credentials are configured these proxy TMDB; otherwise the
 * catalog endpoints return shape-identical mock data (see mock.js) so the
 * frontend can preview, and /api/health reports tmdb_configured:false.
 * Set TMDB_REQUIRED=1 to get the strict tmdb_not_configured error instead.
 * Errors always use { error: { code, message } }.
 */

const http = require('http');
const config = require('./config');
const { ApiError, invalidParams, notFound, tmdbNotConfigured, toErrorBody } = require('./errors');
const {
  tmdbGet,
  toMediaItem,
  toMediaItems,
  toPage,
  fetchTrailerSet,
  pickTrailerCandidates,
  pickBestTrailer,
} = require('./tmdb');
const { pickHomeProviders, STATIC_PROVIDERS } = require('./providerCatalog');
const mock = require('./mock');
const { resolvePlayback, playbackConfigured, parsePositiveInt, parseMediaType } = require('./playback');

const CACHE = {
  home: 'public, max-age=300',
  discover: 'public, max-age=180',
  search: 'public, max-age=180',
  detail: 'public, max-age=3600',
  collection: 'public, max-age=3600',
  playback: 'no-store',
  health: 'no-store',
};

const DETAIL_APPEND = 'credits,similar,collection,images,external_ids';
const MAX_PAGE = 500;

function sendJson(res, status, body, cacheControl) {
  const payload = JSON.stringify(body);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': cacheControl || 'no-store',
  };
  if (config.corsOrigin === '*') {
    headers['Access-Control-Allow-Origin'] = '*';
  } else if (config.corsOrigin) {
    headers['Access-Control-Allow-Origin'] = config.corsOrigin;
    headers['Vary'] = 'Origin';
  }
  headers['Access-Control-Allow-Methods'] = 'GET, OPTIONS';
  headers['Access-Control-Allow-Headers'] = 'Content-Type';
  res.writeHead(status, headers);
  res.end(payload);
}

function parsePage(query) {
  const raw = query.get('page');
  if (raw === null || raw === '') return 1;
  const n = parsePositiveInt(raw, 'page');
  if (n > MAX_PAGE) throw invalidParams(`page must be between 1 and ${MAX_PAGE}`);
  return n;
}

function languageOf(query) {
  return (query.get('language') || 'en-US').trim() || 'en-US';
}

function regionOf(query) {
  return (query.get('region') || 'US').trim().toUpperCase() || 'US';
}

function useMock() {
  return !config.tmdbConfigured && !config.tmdbRequired;
}

function requireTmdb() {
  if (!config.tmdbConfigured) {
    throw tmdbNotConfigured();
  }
}

/* ---------------------------------- home ---------------------------------- */

async function handleHome(query) {
  const language = languageOf(query);
  const region = regionOf(query);

  if (useMock()) return mock.mockHome();
  requireTmdb();

  const [trending, popularMovies, popularTv, topMovies, topTv] = await Promise.all([
    tmdbGet('/trending/all/week', { language, page: 1 }),
    tmdbGet('/movie/popular', { language, page: 1, region }),
    tmdbGet('/tv/popular', { language, page: 1 }),
    tmdbGet('/movie/top_rated', { language, page: 1 }),
    tmdbGet('/tv/top_rated', { language, page: 1 }),
  ]);

  const trendingItems = toMediaItems(trending.results, null);
  // Hero is always an array (frontend consumes data.hero as MediaItem[]):
  // the first 5 trending items, or [] when there is no data. Never null/object.
  // Only hero items are enriched with `trailer` + `trailers` candidates
  // (concurrent en-US /videos lookups; any failure degrades that item to
  // trailer:null / trailers:[]). `trailers` holds up to 3 fallback picks
  // across Trailer/Teaser/Clip so the frontend can switch candidates when
  // the first embed does not start playing. Rail items keep the plain
  // MediaItem shape without trailer fields. Spread copies are used so the
  // trending rail items are not mutated.
  const hero = await Promise.all(
    trendingItems.slice(0, 5).map(async (item) => {
      if (!item || (item.media_type !== 'movie' && item.media_type !== 'tv') || item.id == null) {
        return { ...item, trailer: null, trailers: [] };
      }
      // Single en-US /videos fetch per hero item derives both the best
      // single pick and the cross-type fallback candidates.
      let trailer = null;
      let trailers = [];
      try {
        const data = await tmdbGet(`/${item.media_type}/${item.id}/videos`, { language: 'en-US' });
        const videos = (data && data.results) || [];
        trailer = pickBestTrailer(videos);
        trailers = pickTrailerCandidates(videos, 3);
      } catch (_) {
        trailer = null;
        trailers = [];
      }
      return { ...item, trailer, trailers };
    })
  );

  // Home shows the curated provider catalog (STATIC_PROVIDERS ids; Max is
  // 1899 only). Live /watch/providers results use the provider_id /
  // provider_name shape and hold the full global catalog (900+ entries),
  // so they are merged in for logo_path via pickHomeProviders rather than
  // exposed wholesale on home.
  let providers = STATIC_PROVIDERS.map((p) => ({ ...p }));
  try {
    const [movieProviders, tvProviders] = await Promise.all([
      tmdbGet(`/watch/providers/movie`, { language }),
      tmdbGet(`/watch/providers/tv`, { language }),
    ]);
    providers = pickHomeProviders([
      ...((movieProviders && movieProviders.results) || []),
      ...((tvProviders && tvProviders.results) || []),
    ]);
  } catch (_) {
    // Keep the static catalog if the provider endpoints fail.
  }

  return {
    hero,
    providers,
    top10: trendingItems.slice(0, 10),
    // Real-path collections stay []: TMDB has no collections-list endpoint
    // and list payloads carry no belongs_to_collection (see README).
    collections: [],
    rails: [
      { id: 'trending', title: 'Trending Now', items: trendingItems },
      { id: 'popular-movies', title: 'Popular Movies', items: toMediaItems(popularMovies.results, 'movie') },
      { id: 'popular-tv', title: 'Popular TV', items: toMediaItems(popularTv.results, 'tv') },
      { id: 'top-rated-movies', title: 'Top Rated Movies', items: toMediaItems(topMovies.results, 'movie') },
      { id: 'top-rated-tv', title: 'Top Rated TV', items: toMediaItems(topTv.results, 'tv') },
    ],
  };
}

/* --------------------------------- detail --------------------------------- */

function normalizeDetail(raw, mediaType, trailerSet) {
  const base = toMediaItem(raw, mediaType);
  const genres = Array.isArray(raw.genres)
    ? raw.genres.map((g) => ({ id: g.id, name: g.name }))
    : (base.genre_ids || []).map((id) => ({ id, name: null }));

  const castRaw = (raw.credits && raw.credits.cast) || [];
  const cast = castRaw.slice(0, 20).map((c) => ({
    id: c.id,
    name: c.name || null,
    character: c.character || null,
    profile_path: c.profile_path || null,
    order: typeof c.order === 'number' ? c.order : null,
  }));

  const seasons = Array.isArray(raw.seasons)
    ? raw.seasons.map((s) => ({
        id: s.id,
        name: s.name || null,
        season_number: typeof s.season_number === 'number' ? s.season_number : null,
        episode_count: typeof s.episode_count === 'number' ? s.episode_count : null,
      }))
    : [];

  const backdrops = (raw.images && raw.images.backdrops) || [];

  // belongs_to_collection: unified shape {id,title,name,poster_path,
  // backdrop_path,overview,item_count,items}; null when none. TMDB detail
  // only carries summary fields (+ parts when appended), so item_count/items
  // are derived from parts when present, otherwise item_count is null and
  // items is [] (the frontend fetches the full collection by id anyway).
  let belongsToCollection = null;
  if (raw.belongs_to_collection && raw.belongs_to_collection.id != null) {
    const bc = raw.belongs_to_collection;
    const bcItems = toMediaItems(bc.parts, 'movie');
    const bcName = bc.name || bc.title || null;
    belongsToCollection = {
      id: bc.id,
      title: bcName,
      name: bcName,
      poster_path: bc.poster_path || null,
      backdrop_path: bc.backdrop_path || null,
      overview: bc.overview || '',
      item_count: Array.isArray(bc.parts) ? bcItems.length : null,
      items: bcItems,
    };
  }

  return {
    ...base,
    genres,
    runtime: typeof raw.runtime === 'number' ? raw.runtime : null,
    seasons,
    status: raw.status || null,
    original_language: raw.original_language || null,
    credits: { cast },
    // Frontend consumes `similar` as MediaItem[] directly — always an array.
    similar: toMediaItems((raw.similar && raw.similar.results) || [], mediaType),
    belongs_to_collection: belongsToCollection,
    images: { backdrops },
    // Trailer fields always present: trailer is the best pick or null,
    // trailers holds up to 3 official Trailers ([] when none).
    trailer: (trailerSet && trailerSet.trailer) || null,
    trailers: (trailerSet && trailerSet.trailers) || [],
  };
}

async function handleDetail(mediaTypeRaw, idRaw, query) {
  const mediaType = parseMediaType(mediaTypeRaw);
  const id = parsePositiveInt(idRaw, 'id');
  const language = languageOf(query);

  if (useMock()) return mock.mockDetail(mediaType, id);
  requireTmdb();

  const raw = await tmdbGet(`/${mediaType}/${id}`, {
    language,
    append_to_response: DETAIL_APPEND,
    include_image_language: language.split('-')[0],
  });
  // Trailers are fetched separately with language=en-US (never the request
  // language): TMDB returns zero videos under zh-CN. Failure degrades to
  // trailer:null / trailers:[] without failing the detail request.
  const trailerSet = await fetchTrailerSet(mediaType, id);
  return normalizeDetail(raw, mediaType, trailerSet);
}


/* --------------------------------- search --------------------------------- */

async function handleSearch(query) {
  const q = (query.get('q') || '').trim();
  const mediaType = (query.get('media_type') || 'all').trim().toLowerCase();
  if (!['all', 'movie', 'tv'].includes(mediaType)) {
    throw invalidParams('media_type must be one of: all, movie, tv');
  }
  const page = parsePage(query);
  const language = languageOf(query);

  if (!q) {
    return { page: 1, total_pages: 1, total_results: 0, results: [] };
  }

  if (useMock()) return mock.mockSearch(q, mediaType, page);
  requireTmdb();

  const includeAdult = query.get('include_adult') === 'true';
  if (mediaType === 'movie' || mediaType === 'tv') {
    const data = await tmdbGet(`/search/${mediaType}`, {
      query: q,
      page,
      language,
      include_adult: includeAdult,
    });
    return toPage(data, mediaType);
  }
  const data = await tmdbGet('/search/multi', {
    query: q,
    page,
    language,
    include_adult: includeAdult,
  });
  return toPage(data, null);
}

/* -------------------------------- discover -------------------------------- */

async function handleDiscover(query) {
  const mediaTypeRaw = (query.get('media_type') || 'movie').trim().toLowerCase();
  if (!['all', 'movie', 'tv'].includes(mediaTypeRaw)) {
    throw invalidParams('media_type must be one of: all, movie, tv');
  }
  const page = parsePage(query);
  const language = languageOf(query);
  const region = regionOf(query);

  const provider = (query.get('provider') || '').trim();
  if (provider && !/^\d+$/.test(provider)) {
    throw invalidParams('provider must be a numeric TMDB watch-provider id');
  }
  const genre = (query.get('genre') || '').trim();
  if (genre && !/^\d+(,\d+)*$/.test(genre)) {
    throw invalidParams('genre must be a comma-separated list of numeric genre ids');
  }
  const year = (query.get('year') || '').trim();
  if (year && !/^\d{4}$/.test(year)) {
    throw invalidParams('year must be a 4-digit year');
  }
  const originCountry = (query.get('origin_country') || '').trim().toUpperCase();
  if (originCountry && !/^[A-Z]{2}$/.test(originCountry)) {
    throw invalidParams('origin_country must be a 2-letter country code');
  }
  const sortBy = (query.get('sort_by') || '').trim();
  if (sortBy && !/^[a-z_]+\.(asc|desc)$/.test(sortBy)) {
    throw invalidParams('sort_by must look like "<field>.asc" or "<field>.desc"');
  }

  const filters = {
    media_type: mediaTypeRaw,
    provider: provider || null,
    genre: genre || null,
    year: year || null,
    origin_country: originCountry || null,
    sort_by: sortBy || null,
  };

  if (useMock()) return mock.mockDiscover(filters, page);
  requireTmdb();

  const effectiveSort = sortBy || 'popularity.desc';
  function discoverParams(mt, pg) {
    // TMDB discover requires watch_region (not region) for with_watch_providers
    // filtering to take effect; sending region here is silently ignored and
    // every provider returns the same unfiltered popular list. The frontend
    // sends region=US to this backend, so map it to watch_region here.
    // (Other endpoints such as /movie/popular keep region — TMDB accepts it there.)
    const params = { page: pg, language, watch_region: region, sort_by: effectiveSort };
    if (provider) params.with_watch_providers = provider;
    if (genre) params.with_genres = genre;
    if (year) {
      if (mt === 'movie') params.primary_release_year = year;
      else params.first_air_date_year = year;
    }
    if (originCountry) params.with_origin_country = originCountry;
    return params;
  }

  if (mediaTypeRaw !== 'all') {
    const data = await tmdbGet(`/discover/${mediaTypeRaw}`, discoverParams(mediaTypeRaw, page));
    return toPage(data, mediaTypeRaw);
  }

  // media_type=all: fetch both catalogs, merge by popularity, then paginate.
  // TMDB discover has no popularity score in the normalized MediaItem, so we
  // fetch the requested page window from each side, interleave by alternating
  // rank (movie[0], tv[0], movie[1], tv[1], ...), and slice to a 20-item page.
  // total_results/total_pages are the sum of both sides (approximate when the
  // requested page exceeds what was fetched from each side).
  const PAGE_SIZE = 20;
  const fetchPage = Math.max(page, 1);
  const [movieData, tvData] = await Promise.all([
    tmdbGet('/discover/movie', discoverParams('movie', fetchPage)),
    tmdbGet('/discover/tv', discoverParams('tv', fetchPage)),
  ]);
  const movieItems = toMediaItems(movieData.results, 'movie');
  const tvItems = toMediaItems(tvData.results, 'tv');
  const merged = [];
  const maxLen = Math.max(movieItems.length, tvItems.length);
  for (let i = 0; i < maxLen; i++) {
    if (movieItems[i]) merged.push(movieItems[i]);
    if (tvItems[i]) merged.push(tvItems[i]);
  }
  const totalResults =
    (typeof movieData.total_results === 'number' ? movieData.total_results : movieItems.length) +
    (typeof tvData.total_results === 'number' ? tvData.total_results : tvItems.length);
  return {
    page,
    total_pages: Math.max(1, Math.ceil(totalResults / PAGE_SIZE)),
    total_results: totalResults,
    results: merged.slice(0, PAGE_SIZE),
  };
}

/* -------------------------------- collection ------------------------------- */

async function handleCollection(idRaw, query) {
  const id = parsePositiveInt(idRaw, 'id');
  const language = languageOf(query);

  if (useMock()) return mock.mockCollection(id);
  requireTmdb();

  const raw = await tmdbGet(`/collection/${id}`, { language });
  const items = toMediaItems(raw.parts, null);
  const collName = raw.name || raw.title || null;
  return {
    id: raw.id,
    // title === name (frontend reads both; unified shape).
    title: collName,
    name: collName,
    overview: raw.overview || '',
    poster_path: raw.poster_path || null,
    backdrop_path: raw.backdrop_path || null,
    item_count: items.length,
    items,
    // Compatibility alias: same array as `items`.
    parts: items,
  };
}

/* --------------------------------- routing --------------------------------- */

async function route(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const query = url.searchParams;

  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {}, CACHE.health);
    return;
  }
  if (req.method !== 'GET') {
    throw new ApiError(405, 'invalid_params', `Method ${req.method} is not allowed`);
  }

  if (pathname === '/api/health') {
    sendJson(
      res,
      200,
      {
        status: 'ok',
        tmdb_configured: config.tmdbConfigured,
        playback_configured: playbackConfigured(),
      },
      CACHE.health
    );
    return;
  }

  if (pathname === '/api/home') {
    sendJson(res, 200, await handleHome(query), CACHE.home);
    return;
  }

  if (pathname === '/api/search') {
    sendJson(res, 200, await handleSearch(query), CACHE.search);
    return;
  }

  if (pathname === '/api/discover') {
    sendJson(res, 200, await handleDiscover(query), CACHE.discover);
    return;
  }

  if (pathname === '/api/playback') {
    const queryObj = Object.fromEntries(query.entries());
    sendJson(res, 200, resolvePlayback(queryObj), CACHE.playback);
    return;
  }

  const detailMatch = pathname.match(/^\/api\/detail\/([^/]+)\/([^/]+)$/);
  if (detailMatch) {
    sendJson(
      res,
      200,
      await handleDetail(decodeURIComponent(detailMatch[1]), decodeURIComponent(detailMatch[2]), query),
      CACHE.detail
    );
    return;
  }

  const collectionMatch = pathname.match(/^\/api\/collection\/([^/]+)$/);
  if (collectionMatch) {
    sendJson(
      res,
      200,
      await handleCollection(decodeURIComponent(collectionMatch[1]), query),
      CACHE.collection
    );
    return;
  }

  throw notFound(`Route not found: ${pathname}`);
}

const server = http.createServer((req, res) => {
  route(req, res).catch((err) => {
    if (err instanceof ApiError) {
      sendJson(res, err.status, toErrorBody(err), 'no-store');
    } else {
      console.error('[server] Unhandled error:', err && err.message);
      sendJson(res, 500, toErrorBody(err), 'no-store');
    }
  });
});

server.listen(config.port, () => {
  console.log(
    `[netfilm-backend] listening on http://localhost:${config.port} ` +
      `(tmdb_configured=${config.tmdbConfigured}, playback_configured=${playbackConfigured()})`
  );
  if (!config.tmdbConfigured) {
    console.log('[netfilm-backend] TMDB credentials not set — serving mock catalog data (see README).');
  }
});
