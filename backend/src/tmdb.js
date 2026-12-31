'use strict';

const config = require('./config');
const { rateLimited, tmdbUpstreamError, notFound } = require('./errors');

const TIMEOUT_MS = 8000;
const MAX_RETRIES = 1;

/**
 * Fetch a TMDB v3 path (e.g. "/trending/all/week") with:
 *  - Bearer auth from TMDB_ACCESS_TOKEN when set, otherwise ?api_key=TMDB_API_KEY
 *  - 8 second timeout per attempt (AbortController)
 *  - exactly one retry on HTTP 429 / 5xx / network errors
 * Credentials are read from config (environment only) and never logged.
 */
async function tmdbGet(pathname, params) {
  const url = new URL(`${config.tmdbBaseUrl}${pathname}`);
  const query = { ...(params || {}) };
  const headers = { Accept: 'application/json' };

  if (config.tmdbAccessToken) {
    headers.Authorization = `Bearer ${config.tmdbAccessToken}`;
  } else if (config.tmdbApiKey) {
    query.api_key = config.tmdbApiKey;
  }
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }

  let lastError = null;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { headers, signal: controller.signal });
      clearTimeout(timer);

      if (res.status === 404) {
        throw notFound(`TMDB resource not found: ${pathname}`);
      }
      if (res.status === 429 || res.status >= 500) {
        if (attempt < MAX_RETRIES) continue;
        if (res.status === 429) {
          throw rateLimited('TMDB rate limit exceeded (HTTP 429)');
        }
        throw tmdbUpstreamError(`TMDB upstream error (HTTP ${res.status})`);
      }
      if (!res.ok) {
        throw tmdbUpstreamError(`TMDB upstream error (HTTP ${res.status})`);
      }
      return await res.json();
    } catch (err) {
      clearTimeout(timer);
      if (err && err.name === 'ApiError') throw err;
      lastError = err;
      if (attempt < MAX_RETRIES) continue;
      const isTimeout = err && (err.name === 'AbortError' || err.code === 'ABORT_ERR');
      throw tmdbUpstreamError(
        isTimeout ? 'TMDB request timed out after 8s' : 'TMDB request failed (network error)'
      );
    }
  }
  throw tmdbUpstreamError(lastError ? lastError.message : 'TMDB request failed');
}

/** Normalize a raw TMDB movie/tv object into the contract MediaItem shape. */
function toMediaItem(raw, fallbackType) {
  if (!raw || typeof raw !== 'object') return null;
  const mediaType = raw.media_type || fallbackType || null;
  const releaseDate = raw.release_date || raw.first_air_date || null;
  let year = null;
  if (releaseDate) {
    const y = Number.parseInt(String(releaseDate).slice(0, 4), 10);
    year = Number.isFinite(y) ? y : null;
  }
  return {
    id: raw.id,
    media_type: mediaType,
    title: raw.title || raw.name || null,
    poster_path: raw.poster_path || null,
    backdrop_path: raw.backdrop_path || null,
    year,
    release_date: releaseDate,
    vote_average: typeof raw.vote_average === 'number' ? raw.vote_average : null,
    genre_ids: Array.isArray(raw.genre_ids) ? raw.genre_ids : [],
    overview: raw.overview || '',
  };
}

function toMediaItems(list, fallbackType) {
  return (list || []).map((raw) => toMediaItem(raw, fallbackType)).filter(Boolean);
}

function toPage(data, fallbackType) {
  const d = data || {};
  return {
    page: typeof d.page === 'number' ? d.page : 1,
    total_pages: typeof d.total_pages === 'number' ? d.total_pages : 1,
    total_results: typeof d.total_results === 'number' ? d.total_results : 0,
    results: toMediaItems(d.results, fallbackType),
  };
}

/* ------------------------------ trailers ------------------------------ */
// TMDB /videos returns no playable file URL — only site+key references
// (YouTube in practice). We normalize the best pick into a stable trailer
// object; embed_url/thumbnail are derived from the YouTube key.
const TRAILER_TYPE_RANK = { Trailer: 0, Teaser: 1, Clip: 2 };

// Fan-made / unofficial uploads sometimes carry official:true on TMDB.
// Any title advertising itself as a fan edit/trailer is excluded from both
// the single `trailer` pick and every `trailers` candidate list.
const FAN_LIKE_RE = /fan\s*edit|fan\s*trailer|fan[-\s]?made|unofficial/i;

function isFanLike(video) {
  return FAN_LIKE_RE.test((video && video.name) || '');
}

function toTrailer(video) {
  if (!video || !video.key) return null;
  const key = String(video.key);
  return {
    key,
    site: video.site || null,
    type: video.type || null,
    official: video.official === true,
    name: video.name || null,
    published_at: video.published_at || null,
    embed_url: `https://www.youtube-nocookie.com/embed/${key}`,
    thumbnail: `https://i.ytimg.com/vi/${key}/hqdefault.jpg`,
  };
}

function trailerCandidates(videos) {
  return (Array.isArray(videos) ? videos : []).filter(
    (v) => v && v.site === 'YouTube' && v.key && v.type in TRAILER_TYPE_RANK && !isFanLike(v)
  );
}

function compareVideos(a, b) {
  const rankDiff = TRAILER_TYPE_RANK[a.type] - TRAILER_TYPE_RANK[b.type];
  if (rankDiff !== 0) return rankDiff;
  const offDiff = (b.official === true ? 1 : 0) - (a.official === true ? 1 : 0);
  if (offDiff !== 0) return offDiff;
  const sizeDiff = (b.size || 0) - (a.size || 0);
  if (sizeDiff !== 0) return sizeDiff;
  return String(b.published_at || '').localeCompare(String(a.published_at || ''));
}

/** Best single trailer: Trailer > Teaser > Clip, official first, larger size first. */
function pickBestTrailer(videos) {
  const candidates = trailerCandidates(videos).sort(compareVideos);
  return candidates.length ? toTrailer(candidates[0]) : null;
}

/** Up to `limit` official Trailers (detail-page switcher); [] when none. */
function pickOfficialTrailers(videos, limit = 3) {
  const seen = new Set();
  return trailerCandidates(videos)
    .filter((v) => v.type === 'Trailer' && v.official === true)
    .sort(compareVideos)
    .filter((v) => (seen.has(v.key) ? false : (seen.add(v.key), true)))
    .slice(0, limit)
    .map(toTrailer);
}

/**
 * Up to `limit` fallback candidates across types (home hero switcher):
 * best eligible Trailer/Teaser/Clip picks in the same sort order, deduped
 * by key. The first entry is normally the same video as `trailer`.
 */
function pickTrailerCandidates(videos, limit = 3) {
  const seen = new Set();
  return trailerCandidates(videos)
    .sort(compareVideos)
    .filter((v) => (seen.has(v.key) ? false : (seen.add(v.key), true)))
    .slice(0, limit)
    .map(toTrailer);
}

/**
 * Fetch the trailer set for one title. Always queried with language=en-US:
 * TMDB returns zero videos under zh-CN for titles that have trailers, so
 * following the request language would always yield trailer:null.
 * Any upstream failure degrades to { trailer: null, trailers: [] }.
 */
async function fetchTrailerSet(mediaType, id) {
  try {
    const data = await tmdbGet(`/${mediaType}/${id}/videos`, { language: 'en-US' });
    const videos = (data && data.results) || [];
    return { trailer: pickBestTrailer(videos), trailers: pickOfficialTrailers(videos) };
  } catch (_) {
    return { trailer: null, trailers: [] };
  }
}

module.exports = {
  tmdbGet,
  toMediaItem,
  toMediaItems,
  toPage,
  TIMEOUT_MS,
  toTrailer,
  isFanLike,
  pickBestTrailer,
  pickOfficialTrailers,
  pickTrailerCandidates,
  fetchTrailerSet,
};
