const store = require('../models/store');
const { hashPassword } = require('../utils/crypto');
const auditLogger = require('../utils/auditLogger');
const cacheManager = require('../storage/cacheManager');

const VALID_ROLES = ['member', 'manager', 'admin'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

exports.getAllUsers = (req, res) => {
  const users = store.findAllUsers();
  return res.status(200).json({
    success: true,
    count: users.length,
    data: users
  });
};

exports.getUserById = (req, res) => {
  const { id } = req.params;

  // Members can only view their own profile; Managers and Admins can view any
  if (req.user.role === 'member' && req.user.id !== id) {
    return res.status(403).json({
      success: false,
      error: 'Access denied. Members may only access their own user profile.'
    });
  }

  const user = store.findUserById(id);
  if (!user) {
    return res.status(404).json({
      success: false,
      error: `User with id '${id}' was not found`
    });
  }
  return res.status(200).json({
    success: true,
    data: user
  });
};

exports.createUser = (req, res) => {
  const { name, email, role, password } = req.body;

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

  const existing = store.findUserByEmail(email);
  if (existing) {
    return res.status(409).json({
      success: false,
      error: `User with email '${email}' already exists`
    });
  }

  if (role && !VALID_ROLES.includes(role)) {
    return res.status(400).json({
      success: false,
      error: `Role must be one of: ${VALID_ROLES.join(', ')}`
    });
  }

  const newUser = store.createUser({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    role: role || 'member',
    passwordHash: password ? hashPassword(password) : undefined
  });

  auditLogger.record({
    action: 'USER_CREATED',
    actorId: req.user.id,
    actorRole: req.user.role,
    target: newUser.id,
    outcome: 'SUCCESS',
    ip: req.ip || 'unknown'
  });

  return res.status(201).json({
    success: true,
    message: 'User created successfully',
    data: newUser
  });
};

exports.updateUser = (req, res) => {
  const { id } = req.params;
  const { name, email, role } = req.body;

  // Members can only edit their own name/email
  if (req.user.role === 'member' && req.user.id !== id) {
    return res.status(403).json({
      success: false,
      error: 'Access denied. Members may only update their own profile.'
    });
  }

  const existing = store.findUserById(id);
  if (!existing) {
    return res.status(404).json({
      success: false,
      error: `User with id '${id}' was not found`
    });
  }

  // Prevent non-admin users from altering roles or editing admins
  if (role !== undefined && req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      error: 'Only administrators can modify user roles.'
    });
  }

  if (req.user.role === 'manager' && existing.role === 'admin') {
    return res.status(403).json({
      success: false,
      error: 'Managers cannot modify administrator accounts.'
    });
  }

  if (email && email.toLowerCase() !== existing.email) {
    if (!EMAIL_PATTERN.test(email)) {
      return res.status(400).json({
        success: false,
        error: 'Invalid email format'
      });
    }
    const conflict = store.findUserByEmail(email);
    if (conflict && conflict.id !== id) {
      return res.status(409).json({
        success: false,
        error: `Email '${email}' is already in use by another user`
      });
    }
  }

  const updated = store.updateUser(id, {
    name,
    email: email ? email.toLowerCase() : undefined,
    role: req.user.role === 'admin' ? role : undefined
  });

  return res.status(200).json({
    success: true,
    message: 'User updated successfully',
    data: updated
  });
};

exports.updateUserRole = (req, res) => {
  const { id } = req.params;
  const { role } = req.body;

  if (!role || !VALID_ROLES.includes(role)) {
    return res.status(400).json({
      success: false,
      error: `Field "role" is required and must be one of: ${VALID_ROLES.join(', ')}`
    });
  }

  const existing = store.findUserById(id);
  if (!existing) {
    return res.status(404).json({
      success: false,
      error: `User with id '${id}' was not found`
    });
  }

  const updated = store.updateUser(id, { role });

  auditLogger.record({
    action: 'USER_ROLE_CHANGED',
    actorId: req.user.id,
    actorRole: req.user.role,
    target: `${id}:${role}`,
    outcome: 'SUCCESS',
    ip: req.ip || 'unknown'
  });

  return res.status(200).json({
    success: true,
    message: `User role updated to '${role}'`,
    data: updated
  });
};

exports.deleteUser = (req, res) => {
  const { id } = req.params;
  const deleted = store.deleteUser(id);
  if (!deleted) {
    return res.status(404).json({
      success: false,
      error: `User with id '${id}' was not found`
    });
  }

  cacheManager.invalidatePrefix('tasks:');

  auditLogger.record({
    action: 'USER_DELETED',
    actorId: req.user.id,
    actorRole: req.user.role,
    target: id,
    outcome: 'SUCCESS',
    ip: req.ip || 'unknown'
  });

  return res.status(204).send();
};
