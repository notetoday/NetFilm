'use strict';

/**
 * Unified API error shape: { error: { code, message } }
 *
 * Codes defined by the contract:
 *  - invalid_params       (400) request parameters failed validation
 *  - not_found            (404) resource does not exist
 *  - tmdb_not_configured  (503) TMDB credentials missing (strict mode, see README)
 *  - tmdb_upstream_error  (502) TMDB request failed after retry
 *  - rate_limited         (429) TMDB kept returning 429 after retry
 *  - internal_error       (500) unexpected server error (extension beyond the contract set)
 */
const ERROR_CODES = Object.freeze({
  INVALID_PARAMS: 'invalid_params',
  NOT_FOUND: 'not_found',
  TMDB_NOT_CONFIGURED: 'tmdb_not_configured',
  TMDB_UPSTREAM_ERROR: 'tmdb_upstream_error',
  RATE_LIMITED: 'rate_limited',
  INTERNAL_ERROR: 'internal_error',
});

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

function invalidParams(message) {
  return new ApiError(400, ERROR_CODES.INVALID_PARAMS, message);
}

function notFound(message) {
  return new ApiError(404, ERROR_CODES.NOT_FOUND, message);
}

function tmdbNotConfigured(message) {
  return new ApiError(
    503,
    ERROR_CODES.TMDB_NOT_CONFIGURED,
    message || 'TMDB is not configured: set TMDB_ACCESS_TOKEN or TMDB_API_KEY'
  );
}

function tmdbUpstreamError(message) {
  return new ApiError(502, ERROR_CODES.TMDB_UPSTREAM_ERROR, message || 'TMDB upstream request failed');
}

function rateLimited(message) {
  return new ApiError(429, ERROR_CODES.RATE_LIMITED, message || 'TMDB rate limit exceeded');
}

function internalError(message) {
  return new ApiError(500, ERROR_CODES.INTERNAL_ERROR, message || 'Internal server error');
}

function toErrorBody(err) {
  if (err instanceof ApiError) {
    return { error: { code: err.code, message: err.message } };
  }
  return { error: { code: ERROR_CODES.INTERNAL_ERROR, message: 'Internal server error' } };
}

module.exports = {
  ERROR_CODES,
  ApiError,
  invalidParams,
  notFound,
  tmdbNotConfigured,
  tmdbUpstreamError,
  rateLimited,
  internalError,
  toErrorBody,
};
