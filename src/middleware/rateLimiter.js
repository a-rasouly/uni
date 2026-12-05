const auditLogger = require('../utils/auditLogger');

/**
 * Creates a sliding-window rate limiting middleware for sensitive endpoints.
 */
function createRateLimiter({ windowMs = 60000, maxRequests = 10, message = 'Too many requests, please try again later.' } = {}) {
  const hits = new Map();

  const middleware = (req, res, next) => {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${clientIp}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const windowStart = now - windowMs;

    const existingTimestamps = hits.get(key) || [];
    const activeTimestamps = existingTimestamps.filter(ts => ts > windowStart);

    if (activeTimestamps.length >= maxRequests) {
      const oldestActive = activeTimestamps[0];
      const retryAfterSeconds = Math.max(1, Math.ceil((oldestActive + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));

      auditLogger.record({
        action: 'AUTH_RATE_LIMITED',
        target: `${req.method} ${req.originalUrl}`,
        outcome: 'BLOCKED',
        ip: clientIp
      });

      return res.status(429).json({
        success: false,
        error: message
      });
    }

    hits.set(key, [...activeTimestamps, now]);
    next();
  };

  middleware.reset = () => {
    hits.clear();
  };

  return middleware;
}

module.exports = createRateLimiter;
