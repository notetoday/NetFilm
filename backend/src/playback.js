'use strict';

const config = require('./config');
const { invalidParams } = require('./errors');

/**
 * Playback resolution — enabled providers only.
 *
 * Every config entry with enabled === true is expanded and returned as a
 * source. With no enabled provider the endpoint degrades to
 * { playable:false, reason:"no_sources", sources:[] }.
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
    if (!provider || provider.enabled !== true) continue;
    const template = typeof provider.url_template === 'string' ? provider.url_template.trim() : '';
    if (!template) continue;

    const finalUrl = expandTemplate(template, values);
    const resolvedLabel =
      provider.label || provider.name || provider.provider_name || provider.id || null;
    const type = provider.type || 'iframe';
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
    return { playable: false, reason: 'no_sources', sources: [] };
  }
  return { playable: true, sources };
}

function playbackConfigured() {
  return (config.playbackProviders || []).some(
    (p) => p && p.enabled === true && typeof p.url_template === 'string' && p.url_template.trim()
  );
}

module.exports = {
  resolvePlayback,
  playbackConfigured,
  parsePositiveInt,
  parseMediaType,
};
