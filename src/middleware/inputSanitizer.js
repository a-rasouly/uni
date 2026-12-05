const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively creates a sanitized clone removing prototype pollution keys.
 */
function sanitizeValue(value) {
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }
  if (value !== null && typeof value === 'object') {
    const cleanObj = {};
    for (const key of Object.keys(value)) {
      if (!DANGEROUS_KEYS.has(key)) {
        cleanObj[key] = sanitizeValue(value[key]);
      }
    }
    return cleanObj;
  }
  if (typeof value === 'string') {
    return value.trim();
  }
  return value;
}

/**
 * Express middleware to sanitize incoming request body and query objects.
 */
function inputSanitizer(req, res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    const cleanQuery = sanitizeValue(req.query);
    Object.keys(req.query).forEach(k => delete req.query[k]);
    Object.assign(req.query, cleanQuery);
  }
  next();
}

module.exports = inputSanitizer;
