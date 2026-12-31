'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Load a local .env file (next to the backend root) without any dependency.
 * Existing process.env values always win; .env only fills in the gaps.
 * Secrets must ultimately come from the environment — never hard-code them.
 */
function loadDotEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  let content;
  try {
    content = fs.readFileSync(envPath, 'utf8');
  } catch (_) {
    return; // no .env file: pure environment mode
  }
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

function parsePort(raw) {
  const n = Number.parseInt(String(raw || ''), 10);
  if (Number.isInteger(n) && n >= 1 && n <= 65535) return n;
  if (raw !== undefined && raw !== '') {
    console.warn(`[config] Invalid PORT "${raw}", falling back to 8787`);
  }
  return 8787;
}

function parsePlaybackProviders(raw) {
  if (!raw || !String(raw).trim()) return { providers: [], error: null };
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { providers: [], error: 'PLAYBACK_PROVIDERS_JSON must be a JSON array' };
    }
    return { providers: parsed, error: null };
  } catch (err) {
    return { providers: [], error: `PLAYBACK_PROVIDERS_JSON is not valid JSON: ${err.message}` };
  }
}

function normalizeBaseUrl(raw) {
  const fallback = 'https://api.themoviedb.org/3';
  if (!raw) return fallback;
  const trimmed = String(raw).replace(/\/+$/, '');
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:') {
      console.warn('[config] TMDB_BASE_URL must be https, falling back to the default');
      return fallback;
    }
    return trimmed;
  } catch (_) {
    console.warn('[config] TMDB_BASE_URL is not a valid URL, falling back to the default');
    return fallback;
  }
}

const playbackParsed = parsePlaybackProviders(process.env.PLAYBACK_PROVIDERS_JSON);
if (playbackParsed.error) {
  console.warn(`[config] ${playbackParsed.error} — treating playback as not configured`);
}

const tmdbAccessToken = (process.env.TMDB_ACCESS_TOKEN || '').trim();
const tmdbApiKey = (process.env.TMDB_API_KEY || '').trim();

const config = {
  port: parsePort(process.env.PORT),
  tmdbAccessToken,
  tmdbApiKey,
  tmdbConfigured: Boolean(tmdbAccessToken || tmdbApiKey),
  tmdbBaseUrl: normalizeBaseUrl(process.env.TMDB_BASE_URL),
  // Strict mode: when true, catalog endpoints return tmdb_not_configured
  // instead of mock data. Default false so the frontend can preview with mock.
  tmdbRequired: /^(1|true|yes)$/i.test(process.env.TMDB_REQUIRED || ''),
  playbackProviders: playbackParsed.providers,
  playbackConfigError: playbackParsed.error,
  corsOrigin: (process.env.CORS_ORIGIN || '*').trim() || '*',
};

module.exports = config;
