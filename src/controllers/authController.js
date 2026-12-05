const store = require('../models/store');
const { hashPassword, verifyPassword, signToken } = require('../utils/crypto');
const auditLogger = require('../utils/auditLogger');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_COMPLEXITY = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

exports.register = (req, res) => {
  const { name, email, password, role } = req.body;

  if (!name || typeof name !== 'string' || name.trim() === '') {
    return res.status(400).json({
      success: false,
      error: 'Field "name" is required and must be a non-empty string'
    });
  }

  if (!email || typeof email !== 'string' || !EMAIL_PATTERN.test(email)) {
    return res.status(400).json({
      success: false,
      error: 'Field "email" is required and must be a valid email address'
    });
  }

  if (!password || typeof password !== 'string' || !PASSWORD_COMPLEXITY.test(password)) {
    return res.status(400).json({
      success: false,
      error: 'Password must be at least 8 characters long and contain both letters and numbers'
    });
  }

  // Prevent privilege escalation via self-registration
  if (role && role !== 'member') {
    auditLogger.record({
      action: 'PRIVILEGE_ESCALATION_ATTEMPT',
      target: `register:${email.toLowerCase()}`,
      outcome: 'BLOCKED',
      ip: req.ip || 'unknown'
    });
    return res.status(403).json({
      success: false,
      error: 'Public registration only permits the "member" role'
    });
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (store.findUserByEmail(normalizedEmail)) {
    return res.status(409).json({
      success: false,
      error: `User with email '${normalizedEmail}' already exists`
    });
  }

  const newUser = store.createUser({
    name: name.trim(),
    email: normalizedEmail,
    role: 'member',
    passwordHash: hashPassword(password)
  });

  const token = signToken({ sub: newUser.id, role: newUser.role, email: newUser.email });

  auditLogger.record({
    action: 'AUTH_REGISTER',
    actorId: newUser.id,
    actorRole: newUser.role,
    target: newUser.id,
    outcome: 'SUCCESS',
    ip: req.ip || 'unknown'
  });

  return res.status(201).json({
    success: true,
    message: 'Registration successful',
    token,
    data: newUser
  });
};

exports.login = (req, res) => {
  const { email, password } = req.body;

  if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
    return res.status(400).json({
      success: false,
      error: 'Email and password are required'
    });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = store.findAuthUserByEmail(normalizedEmail);

  if (!user || !verifyPassword(password, user.passwordHash)) {
    auditLogger.record({
      action: 'AUTH_LOGIN_FAILED',
      target: normalizedEmail,
      outcome: 'FAILED',
      ip: req.ip || 'unknown'
    });
    // Generic message prevents account enumeration
    return res.status(401).json({
      success: false,
      error: 'Invalid email or password'
    });
  }

  const token = signToken({ sub: user.id, role: user.role, email: user.email });
  const { passwordHash, ...safeUser } = user;

  auditLogger.record({
    action: 'AUTH_LOGIN_SUCCESS',
    actorId: user.id,
    actorRole: user.role,
    target: user.id,
    outcome: 'SUCCESS',
    ip: req.ip || 'unknown'
  });

  return res.status(200).json({
    success: true,
    message: 'Authentication successful',
    token,
    data: safeUser
  });
};

exports.getProfile = (req, res) => {
  return res.status(200).json({
    success: true,
    data: req.user
  });
};
