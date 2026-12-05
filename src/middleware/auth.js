const { verifyToken } = require('../utils/crypto');
const store = require('../models/store');
const auditLogger = require('../utils/auditLogger');

/**
 * Verifies the Bearer JWT token and attaches the active user context to req.user.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. Provide a valid Bearer token.'
    });
  }

  const token = authHeader.slice(7).trim();
  const decoded = verifyToken(token);
  if (!decoded || !decoded.sub) {
    return res.status(401).json({
      success: false,
      error: 'Invalid or expired authentication token.'
    });
  }

  const activeUser = store.findUserById(decoded.sub);
  if (!activeUser) {
    return res.status(401).json({
      success: false,
      error: 'Account associated with this token no longer exists.'
    });
  }

  req.user = activeUser;
  next();
}

/**
 * Enforces Role-Based Access Control (RBAC) for Member, Manager, and Admin roles.
 */
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required.'
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      auditLogger.record({
        action: 'RBAC_DENIED',
        actorId: req.user.id,
        actorRole: req.user.role,
        target: `${req.method} ${req.originalUrl}`,
        outcome: 'DENIED',
        ip: req.ip || 'unknown'
      });

      return res.status(403).json({
        success: false,
        error: `Access denied. Required role: ${allowedRoles.join(' or ')}.`
      });
    }

    next();
  };
}

module.exports = {
  authenticate,
  authorizeRoles
};
