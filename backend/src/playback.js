'use strict';

const config = require('./config');
const { invalidParams } = require('./errors');

/**
 * Playback resolution — authorized providers only.
 *
 * A provider is served only when ALL of the following hold:
 *  1. its config entry has enabled === true and authorized === true
 *  2. its url_template expands to an https: URL
 *  3. the final URL host is in allowed_hosts (or, when allowed_hosts is
 *     omitted/empty, equals the template's own host)
 *  4. the template contains no `javascript:` scheme and no arbitrary
 *     external-host placeholder (only {media_type} {tmdb_id} {id}
 *     {season} {episode} are substituted, with validated values)
 *
 * With no authorized provider the endpoint degrades to
 * { playable:false, reason:"not_authorized", sources:[] }.
 * Third-party line URLs/keys are never fetched, scraped or hard-coded here.
 */

const MAX_INTEGER = 100000000;

function parsePositiveInt(value, field, { required = true, fallback = null } = {}) {
  if (value === null || value === undefined || value === '') {
    if (required) throw invalidParams(`${field} is required and must be a positive integer`);
    return fallback;
  }
  const text = String(value).trim();
  if (!/^\d+$/.test(text)) {
    throw invalidParams(`${field} must be a positive integer`);
  }
  const n = Number.parseInt(text, 10);
  if (!Number.isSafeInteger(n) || n < 1 || n > MAX_INTEGER) {
    throw invalidParams(`${field} must be a positive integer`);
  }
  return n;
}

function parseMediaType(value) {
  const t = String(value || '').trim().toLowerCase();
  if (t !== 'movie' && t !== 'tv') {
    throw invalidParams('media_type must be "movie" or "tv"');
  }
  return t;
}

function expandTemplate(template, values) {
  return template.replace(/\{(media_type|tmdb_id|id|season|episode)\}/g, (match, key) => {
    const v = values[key];
    return v === undefined || v === null ? match : encodeURIComponent(String(v));
  });
}

function templateHost(template) {
  try {
    return new URL(template).hostname.toLowerCase();
  } catch (_) {
    return null;
  }
}

function isSafeTemplate(template) {
  if (typeof template !== 'string' || !template.trim()) return false;
  const t = template.trim();
  if (/javascript\s*:/i.test(t)) return false;
  let url;
  try {
    url = new URL(t);
  } catch (_) {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  // Reject placeholders in the host/scheme part (arbitrary external hosts).
  const schemeEnd = t.indexOf('://');
  const authorityEnd = t.indexOf('/', schemeEnd + 3);
  const authority = authorityEnd === -1 ? t.slice(schemeEnd + 3) : t.slice(schemeEnd + 3, authorityEnd);
  if (authority.includes('{') || authority.includes('}')) return false;
  return true;
}

function allowedHostsFor(provider) {
  const list = Array.isArray(provider.allowed_hosts)
    ? provider.allowed_hosts.map((h) => String(h).trim().toLowerCase()).filter(Boolean)
    : [];
  if (list.length) return list;
  const host = templateHost(provider.url_template);
  return host ? [host] : [];
}

function resolvePlayback(query) {
  const mediaType = parseMediaType(query.media_type);
  const tmdbId = parsePositiveInt(query.tmdb_id || query.id, 'tmdb_id');
  const season = parsePositiveInt(query.season, 'season', { required: false, fallback: null });
  const episode = parsePositiveInt(query.episode, 'episode', { required: false, fallback: null });

  if (mediaType === 'tv' && (season === null || episode === null)) {
    throw invalidParams('season and episode are required when media_type=tv');
  }
  if (mediaType === 'movie' && (season !== null || episode !== null)) {
    throw invalidParams('season/episode are not applicable when media_type=movie');
  }

  const values = {
    media_type: mediaType,
    tmdb_id: tmdbId,
    id: tmdbId,
    season,
    episode,
  };

  const sources = [];
  for (const provider of config.playbackProviders || []) {
    if (!provider || provider.enabled !== true || provider.authorized !== true) continue;
    const template = provider.url_template;
    if (!isSafeTemplate(template)) continue;
    // A template referencing season/episode can only serve TV requests (and vice versa).
    if (/\{(season|episode)\}/.test(template) && mediaType !== 'tv') continue;

    const finalUrl = expandTemplate(String(template).trim(), values);
    let parsed;
    try {
      parsed = new URL(finalUrl);
    } catch (_) {
      continue;
    }
    if (parsed.protocol !== 'https:') continue;
    if (finalUrl.includes('{') || finalUrl.includes('}')) continue; // unresolved placeholder

    const allowed = allowedHostsFor(provider);
    if (!allowed.includes(parsed.hostname.toLowerCase())) continue;

    // Frontend consumes sources[].{id,label,provider_name,type,url}:
    // label falls back label -> name -> provider_name -> id; label and
    // provider_name carry the same resolved value. type comes from config
    // (iframe/hls/mp4 only), defaulting to iframe when missing/invalid —
    // never dropped for a type mismatch alone.
    const resolvedLabel =
      provider.label || provider.name || provider.provider_name || provider.id || null;
    const rawType = typeof provider.type === 'string' ? provider.type.trim().toLowerCase() : '';
    const type = ['iframe', 'hls', 'mp4'].includes(rawType) ? rawType : 'iframe';
    sources.push({
      id: provider.id || null,
      provider_id: provider.id || null,
      label: resolvedLabel,
      provider_name: resolvedLabel,
      type,
      url: finalUrl,
    });
  }

  if (!sources.length) {
    return { playable: false, reason: 'not_authorized', sources: [] };
  }
  return { playable: true, sources };
}

function playbackConfigured() {
  return (config.playbackProviders || []).some(
    (p) => p && p.enabled === true && p.authorized === true && isSafeTemplate(p.url_template)
  );
}

module.exports = {
  resolvePlayback,
  playbackConfigured,
  parsePositiveInt,
  parseMediaType,
  isSafeTemplate,
};
