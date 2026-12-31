'use strict';

/**
 * Streaming-provider catalog in TMDB watch-provider shape: { id, name, logo_path }.
 *
 * Ids are the public TMDB watch-provider ids (usable directly as the
 * `provider` filter on /api/discover, which forwards them to TMDB as
 * `with_watch_providers`). When TMDB is configured the live
 * /watch/providers endpoints are preferred; this static list is the
 * fallback and the mock-mode source.
 *
 * Max note: TMDB has two historical ids for the same service — 384 (old
 * "Max") and 1899 (current; TMDB now names it "HBO Max"). Only 1899 is
 * kept so the home provider list shows Max exactly once; filtering by
 * 1899 works via with_watch_providers.
 */
const STATIC_PROVIDERS = [
  { id: 8, name: 'Netflix', logo_path: null },
  { id: 337, name: 'Disney+', logo_path: null },
  { id: 9, name: 'Amazon Prime Video', logo_path: null },
  { id: 15, name: 'Hulu', logo_path: null },
  { id: 350, name: 'Apple TV+', logo_path: null },
  { id: 531, name: 'Paramount+', logo_path: null },
  { id: 386, name: 'Peacock', logo_path: null },
  { id: 1899, name: 'Max', logo_path: null },
  { id: 2, name: 'Apple TV', logo_path: null },
];

function providerIdOf(raw) {
  const v = raw.provider_id != null ? raw.provider_id : raw.id;
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /^\d+$/.test(v.trim())) return Number(v.trim());
  return null;
}

function providerNameOf(raw) {
  const n = raw.provider_name || raw.name;
  return typeof n === 'string' && n.trim() ? n.trim() : null;
}

/** Preferred id when two ids share one display name (Max: 1899 over 384). */
const PREFERRED_ID_BY_NAME = new Map([['max', 1899]]);

/**
 * Normalize TMDB watch-provider results to {id,name,logo_path}.
 * Accepts both the live TMDB shape ({provider_id,provider_name,logo_path})
 * and the legacy/internal shape ({id,name,logo_path}). De-duplicates by id,
 * then by case-insensitive name (preferring 1899 for "Max"). Falls back to
 * the static catalog when no usable entries remain.
 */
function normalizeProviders(results) {
  const byId = new Map();
  for (const raw of results || []) {
    if (!raw || typeof raw !== 'object') continue;
    const id = providerIdOf(raw);
    const name = providerNameOf(raw);
    if (id === null || !name) continue;
    if (!byId.has(id)) {
      byId.set(id, { id, name, logo_path: raw.logo_path || null });
    }
  }
  const byName = new Map();
  for (const p of byId.values()) {
    const key = p.name.toLowerCase();
    const existing = byName.get(key);
    if (!existing) {
      byName.set(key, p);
      continue;
    }
    const preferred = PREFERRED_ID_BY_NAME.get(key);
    if (preferred != null && p.id === preferred && existing.id !== preferred) {
      byName.set(key, p);
    }
  }
  const list = Array.from(byName.values());
  return list.length ? list : STATIC_PROVIDERS.map((p) => ({ ...p }));
}

/**
 * Home-page provider list: the curated STATIC_PROVIDERS ids (in catalog
 * order) with logo_path merged from live TMDB results when available.
 * The live /watch/providers catalog is the full global list (900+ entries),
 * which is not exposed on home; display names stay with the curated
 * catalog (stable filter labels — in particular 1899 keeps the existing
 * "Max" label even though TMDB now calls it "HBO Max"; the id, hence
 * filtering, is unchanged). Falls back to the static list (logo_path null)
 * when no usable live entries are present.
 */
function pickHomeProviders(results) {
  const liveById = new Map(normalizeProviders(results).map((p) => [p.id, p]));
  return STATIC_PROVIDERS.map((p) => ({
    id: p.id,
    name: p.name,
    logo_path: (liveById.get(p.id) && liveById.get(p.id).logo_path) || null,
  }));
}

module.exports = { STATIC_PROVIDERS, normalizeProviders, pickHomeProviders };
