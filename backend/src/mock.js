'use strict';

const { STATIC_PROVIDERS } = require('./providerCatalog');
const { notFound } = require('./errors');

/**
 * Mock catalog used when TMDB credentials are not configured.
 *
 * Every payload has exactly the same shape as the live TMDB-backed
 * responses, so the frontend can preview without changes. All entries
 * below are clearly labelled placeholders ("Mock ..."): titles, images
 * and people are invented for layout preview only — never treat them as
 * real catalog data. Setting TMDB credentials switches to live data.
 *
 * MediaItem shape:
 * { id, media_type, title, poster_path, backdrop_path, year,
 *   release_date, vote_average, genre_ids, overview }
 */

const MOCK_NOTE = 'Mock placeholder data (TMDB not configured). Set TMDB_ACCESS_TOKEN or TMDB_API_KEY to load live catalog data.';

function item(partial) {
  return {
    id: partial.id,
    media_type: partial.media_type || 'movie',
    title: partial.title,
    poster_path: partial.poster_path !== undefined ? partial.poster_path : null,
    backdrop_path: partial.backdrop_path !== undefined ? partial.backdrop_path : null,
    year: partial.year !== undefined ? partial.year : null,
    release_date: partial.release_date || null,
    vote_average: partial.vote_average !== undefined ? partial.vote_average : null,
    genre_ids: partial.genre_ids || [],
    overview: partial.overview || '',
  };
}

const MOVIES = [
  item({ id: 900001, media_type: 'movie', title: 'Mock Movie: The Shawshank Placeholder', release_date: '2024-03-15', year: 2024, vote_average: 8.7, genre_ids: [18, 80], overview: 'Mock placeholder synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 900002, media_type: 'movie', title: 'Mock Movie: Interstellar Placeholder', release_date: '2024-07-22', year: 2024, vote_average: 8.4, genre_ids: [878, 12], overview: 'Mock placeholder synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 900003, media_type: 'movie', title: 'Mock Movie: Inception Placeholder', release_date: '2023-11-03', year: 2023, vote_average: 8.3, genre_ids: [28, 878], overview: 'Mock placeholder synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 900004, media_type: 'movie', title: 'Mock Movie: The Dark Knight Placeholder', release_date: '2023-05-19', year: 2023, vote_average: 8.5, genre_ids: [28, 80, 18], overview: 'Mock placeholder synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 900005, media_type: 'movie', title: 'Mock Movie: Pulp Fiction Placeholder', release_date: '2022-09-30', year: 2022, vote_average: 8.2, genre_ids: [80, 18], overview: 'Mock placeholder synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 900006, media_type: 'movie', title: 'Mock Movie: Forrest Gump Placeholder', release_date: '2022-02-11', year: 2022, vote_average: 8.1, genre_ids: [18, 35], overview: 'Mock placeholder synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 900007, media_type: 'movie', title: 'Mock Movie: The Matrix Placeholder', release_date: '2021-12-17', year: 2021, vote_average: 8.0, genre_ids: [28, 878], overview: 'Mock placeholder synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 900008, media_type: 'movie', title: 'Mock Movie: Parasite Placeholder', release_date: '2021-06-25', year: 2021, vote_average: 7.9, genre_ids: [18, 53], overview: 'Mock placeholder synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 900009, media_type: 'movie', title: 'Mock Movie: Spirited Away Placeholder', release_date: '2020-10-09', year: 2020, vote_average: 8.2, genre_ids: [16, 14], overview: 'Mock placeholder synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 900010, media_type: 'movie', title: 'Mock Movie: Dune Placeholder', release_date: '2024-09-13', year: 2024, vote_average: 7.8, genre_ids: [878, 12], overview: 'Mock placeholder synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
];

const TV = [
  item({ id: 910001, media_type: 'tv', title: 'Mock Series: Breaking Placeholder', release_date: '2024-01-19', year: 2024, vote_average: 9.0, genre_ids: [18, 80], overview: 'Mock placeholder series synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 910002, media_type: 'tv', title: 'Mock Series: Game of Placeholder Thrones', release_date: '2023-08-04', year: 2023, vote_average: 8.4, genre_ids: [18, 10759], overview: 'Mock placeholder series synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 910003, media_type: 'tv', title: 'Mock Series: Stranger Placeholder Things', release_date: '2023-03-31', year: 2023, vote_average: 8.2, genre_ids: [18, 9648], overview: 'Mock placeholder series synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 910004, media_type: 'tv', title: 'Mock Series: The Office Placeholder', release_date: '2022-07-15', year: 2022, vote_average: 8.3, genre_ids: [35], overview: 'Mock placeholder series synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 910005, media_type: 'tv', title: 'Mock Series: Chernobyl Placeholder', release_date: '2022-04-08', year: 2022, vote_average: 8.8, genre_ids: [18, 36], overview: 'Mock placeholder series synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
  item({ id: 910006, media_type: 'tv', title: 'Mock Series: True Detective Placeholder', release_date: '2021-10-01', year: 2021, vote_average: 8.1, genre_ids: [80, 9648], overview: 'Mock placeholder series synopsis for layout preview. Replace with live TMDB data once credentials are configured.' }),
];

const TRENDING = [MOVIES[0], TV[0], MOVIES[1], TV[1], MOVIES[2], TV[2], MOVIES[3], TV[3], MOVIES[4], TV[4]];

const GENRE_NAMES = {
  28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime',
  99: 'Documentary', 18: 'Drama', 14: 'Fantasy', 36: 'History', 27: 'Horror',
  53: 'Thriller', 878: 'Science Fiction', 10759: 'Action & Adventure', 9648: 'Mystery',
};

// De-duplicated catalog pool (by media_type+id) for search.
const ALL_ITEMS = Array.from(
  new Map([...MOVIES, ...TV].map((m) => [`${m.media_type}:${m.id}`, m])).values()
);

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

function paginate(list, page, pageSize) {
  const size = pageSize || 20;
  const totalResults = list.length;
  const totalPages = Math.max(1, Math.ceil(totalResults / size));
  const safePage = Math.min(Math.max(1, page || 1), totalPages);
  const start = (safePage - 1) * size;
  return {
    page: safePage,
    total_pages: totalPages,
    total_results: totalResults,
    results: clone(list.slice(start, start + size)),
  };
}

function sortByKey(list, sortBy) {
  const arr = list.slice();
  switch (sortBy) {
    case 'vote_average.desc':
      arr.sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0));
      break;
    case 'release_date.desc':
      arr.sort((a, b) => String(b.release_date || '').localeCompare(String(a.release_date || '')));
      break;
    case 'release_date.asc':
      arr.sort((a, b) => String(a.release_date || '').localeCompare(String(b.release_date || '')));
      break;
    case 'title.asc':
      arr.sort((a, b) => a.title.localeCompare(b.title));
      break;
    default:
      break; // popularity.desc / undefined: keep catalog order
  }
  return arr;
}

function mockHome() {
  return {
    // Hero is always MediaItem[] (first 5 trending), never a single object/null.
    // Hero items carry `trailer` (null in mock mode) and `trailers`
    // ([] in mock mode), mirroring the real path where only hero items
    // are trailer-enriched; rails stay plain.
    hero: clone(TRENDING.slice(0, 5)).map((item) => ({ ...item, trailer: null, trailers: [] })),
    providers: clone(STATIC_PROVIDERS),
    top10: clone(TRENDING.slice(0, 10)),
    collections: [
      {
        id: 900100,
        // Frontend renders collections by `title` and shows a badge when
        // `item_count != null`; provide both, with title === name.
        title: 'Mock Collection: Placeholder Saga',
        name: 'Mock Collection: Placeholder Saga',
        item_count: 3,
        poster_path: null,
        backdrop_path: null,
        overview: 'Mock placeholder collection for layout preview.',
      },
    ],
    rails: [
      { id: 'trending', title: 'Trending Now', items: clone(TRENDING) },
      { id: 'popular-movies', title: 'Popular Movies', items: clone(MOVIES) },
      { id: 'popular-tv', title: 'Popular TV', items: clone(TV) },
      { id: 'top-rated-movies', title: 'Top Rated Movies', items: clone(sortByKey(MOVIES, 'vote_average.desc')) },
      { id: 'top-rated-tv', title: 'Top Rated TV', items: clone(sortByKey(TV, 'vote_average.desc')) },
    ],
    _mock: true,
    _note: MOCK_NOTE,
  };
}

function mockDetail(mediaType, id) {
  const pool = mediaType === 'tv' ? TV : MOVIES;
  const base = pool.find((m) => m.id === Number(id));
  if (!base) {
    throw notFound(`Mock ${mediaType} not found: ${id}`);
  }
  const similarPool = (mediaType === 'tv' ? TV : MOVIES).filter((m) => m.id !== base.id);
  const detail = {
    ...clone(base),
    genres: (base.genre_ids || []).map((gid) => ({ id: gid, name: GENRE_NAMES[gid] || `Genre ${gid}` })),
    runtime: mediaType === 'tv' ? 52 : 118,
    seasons: mediaType === 'tv'
      ? [
          { id: 900201, name: 'Mock Season 1', season_number: 1, episode_count: 8 },
          { id: 900202, name: 'Mock Season 2', season_number: 2, episode_count: 8 },
        ]
      : [],
    status: 'Released',
    original_language: 'en',
    credits: {
      cast: [
        { id: 990001, name: 'Mock Actor One', character: 'Mock Lead Role', profile_path: null, order: 0 },
        { id: 990002, name: 'Mock Actor Two', character: 'Mock Supporting Role', profile_path: null, order: 1 },
        { id: 990003, name: 'Mock Actor Three', character: 'Mock Guest Role', profile_path: null, order: 2 },
      ],
    },
    // Frontend consumes `similar` as MediaItem[] directly — always an array.
    similar: clone(similarPool.slice(0, 6)),
    // Shape: {id,title,name,poster_path,backdrop_path,overview,item_count,items}
    // (title === name); null when the title belongs to no collection.
    belongs_to_collection:
      base.id === 900001
        ? {
            id: 900100,
            title: 'Mock Collection: Placeholder Saga',
            name: 'Mock Collection: Placeholder Saga',
            poster_path: null,
            backdrop_path: null,
            overview: 'Mock placeholder collection for layout preview.',
            item_count: 3,
            items: clone([MOVIES[0], MOVIES[1], MOVIES[2]]),
          }
        : null,
    images: { backdrops: [] },
    // Mock mode has no trailers; fields still always present.
    trailer: null,
    trailers: [],
    _mock: true,
    _note: MOCK_NOTE,
  };
  return detail;
}

function mockSearch(query, mediaType, page) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) {
    return { page: 1, total_pages: 1, total_results: 0, results: [], _mock: true, _note: MOCK_NOTE };
  }
  let pool = ALL_ITEMS;
  if (mediaType === 'movie') pool = MOVIES;
  else if (mediaType === 'tv') pool = TV;
  const matched = pool.filter(
    (m) => m.title.toLowerCase().includes(q) || m.overview.toLowerCase().includes(q)
  );
  const out = paginate(matched, page, 20);
  out._mock = true;
  out._note = MOCK_NOTE;
  return out;
}

function mockDiscover(filters, page) {
  let pool = ALL_ITEMS;
  if (filters.media_type === 'movie') pool = MOVIES;
  else if (filters.media_type === 'tv') pool = TV;
  // media_type=all falls through to ALL_ITEMS (MOVIES+TV merged pool).
  let list = pool.slice();
  if (filters.genre) {
    const gid = Number(filters.genre);
    if (Number.isFinite(gid)) list = list.filter((m) => m.genre_ids.includes(gid));
  }
  if (filters.year) {
    const y = Number(filters.year);
    if (Number.isFinite(y)) list = list.filter((m) => m.year === y);
  }
  if (filters.origin_country) {
    // Mock catalog carries no country data; keep the full pool rather than emptying it.
  }
  list = sortByKey(list, filters.sort_by);
  const out = paginate(list, page, 20);
  out._mock = true;
  out._note = MOCK_NOTE;
  return out;
}

function mockCollection(id) {
  if (Number(id) !== 900100) {
    throw notFound(`Mock collection not found: ${id}`);
  }
  const items = clone([MOVIES[0], MOVIES[1], MOVIES[2]]);
  return {
    id: 900100,
    name: 'Mock Collection: Placeholder Saga',
    title: 'Mock Collection: Placeholder Saga',
    overview: 'Mock placeholder collection for layout preview.',
    poster_path: null,
    backdrop_path: null,
    item_count: items.length,
    items,
    // Compatibility alias: same array as `items`.
    parts: clone(items),
    _mock: true,
    _note: MOCK_NOTE,
  };
}

module.exports = {
  MOCK_NOTE,
  mockHome,
  mockDetail,
  mockSearch,
  mockDiscover,
  mockCollection,
};
