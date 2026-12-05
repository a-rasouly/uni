const crypto = require('node:crypto');
const { hashPassword } = require('../utils/crypto');

const VALID_ROLES = ['member', 'manager', 'admin'];

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, ...safeFields } = user;
  return { ...safeFields };
}

/**
 * In-memory data store with immutable updates, sanitized user views, and initial seed data.
 */
class DataStore {
  constructor() {
    this.users = new Map();
    this.tasks = new Map();
    this.seed();
  }

  seed() {
    const seedPassword = process.env.SEED_DEFAULT_SECRET || crypto.randomBytes(24).toString('hex');
    const now = new Date().toISOString();

    const initialUsers = [
      {
        id: 'usr-101',
        name: 'Arash Rasouli',
        email: 'arash@example.com',
        role: 'admin',
        passwordHash: hashPassword(seedPassword),
        createdAt: now
      },
      {
        id: 'usr-102',
        name: 'Ali Rezaei',
        email: 'ali@example.com',
        role: 'manager',
        passwordHash: hashPassword(seedPassword),
        createdAt: now
      },
      {
        id: 'usr-103',
        name: 'Sara Karimi',
        email: 'sara@example.com',
        role: 'member',
        passwordHash: hashPassword(seedPassword),
        createdAt: now
      }
    ];

    initialUsers.forEach(u => this.users.set(u.id, u));

    const initialTasks = [
      {
        id: 'tsk-201',
        title: 'Initialize Git Repository',
        description: 'Set up remote, branching model, and meaningful commits',
        status: 'DONE',
        priority: 'HIGH',
        assignedUserId: 'usr-101',
        dueDate: '2026-11-20T23:59:59.000Z',
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'tsk-202',
        title: 'Design API Contract',
        description: 'Specify Users and Tasks endpoints, methods, and status codes',
        status: 'DONE',
        priority: 'HIGH',
        assignedUserId: 'usr-102',
        dueDate: '2026-11-22T23:59:59.000Z',
        createdAt: now,
        updatedAt: now
      },
      {
        id: 'tsk-203',
        title: 'Build Docker Container',
        description: 'Create Dockerfile, .dockerignore, and test port mapping',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        assignedUserId: 'usr-103',
        dueDate: '2026-11-25T23:59:59.000Z',
        createdAt: now,
        updatedAt: now
      }
    ];

    initialTasks.forEach(t => this.tasks.set(t.id, t));
  }

  // Users Operations
  findAllUsers() {
    return Array.from(this.users.values()).map(sanitizeUser);
  }

  findUserById(id) {
    return sanitizeUser(this.users.get(id) || null);
  }

  findUserByEmail(email) {
    for (const user of this.users.values()) {
      if (user.email.toLowerCase() === email.toLowerCase()) {
        return sanitizeUser(user);
      }
    }
    return null;
  }

  /**
   * Internal lookup retaining passwordHash strictly for credential verification.
   */
  findAuthUserByEmail(email) {
    for (const user of this.users.values()) {
      if (user.email.toLowerCase() === email.toLowerCase()) {
        return { ...user };
      }
    }
    return null;
  }

  createUser(userData) {
    const id = `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const newUser = {
      id,
      name: userData.name,
      email: userData.email,
      role: VALID_ROLES.includes(userData.role) ? userData.role : 'member',
      passwordHash: userData.passwordHash || hashPassword(crypto.randomBytes(24).toString('hex')),
      createdAt: new Date().toISOString()
    };
    this.users.set(id, newUser);
    return sanitizeUser(newUser);
  }

  updateUser(id, updateData) {
    const user = this.users.get(id);
    if (!user) return null;
    const updated = {
      ...user,
      name: updateData.name !== undefined ? updateData.name : user.name,
      email: updateData.email !== undefined ? updateData.email : user.email,
      role: updateData.role !== undefined ? updateData.role : user.role
    };
    this.users.set(id, updated);
    return sanitizeUser(updated);
  }

  deleteUser(id) {
    if (!this.users.has(id)) return false;
    this.users.delete(id);
    // Immutable update to unassign tasks owned by deleted user
    for (const [taskId, task] of this.tasks.entries()) {
      if (task.assignedUserId === id) {
        this.tasks.set(taskId, {
          ...task,
          assignedUserId: null,
          updatedAt: new Date().toISOString()
        });
      }
    }
    return true;
  }

  // Tasks Operations
  findAllTasks(filters = {}) {
    let list = Array.from(this.tasks.values());
    if (filters.status) {
      list = list.filter(t => t.status === filters.status);
    }
    if (filters.priority) {
      list = list.filter(t => t.priority === filters.priority);
    }
    if (filters.assignedUserId) {
      list = list.filter(t => t.assignedUserId === filters.assignedUserId);
    }
    return list.map(t => ({ ...t }));
  }

  findTaskById(id) {
    const task = this.tasks.get(id);
    return task ? { ...task } : null;
  }

  createTask(taskData) {
    const id = `tsk-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const now = new Date().toISOString();
    const newTask = {
      id,
      title: taskData.title,
      description: taskData.description || '',
      status: taskData.status || 'TODO',
      priority: taskData.priority || 'MEDIUM',
      assignedUserId: taskData.assignedUserId || null,
      dueDate: taskData.dueDate || null,
      createdAt: now,
      updatedAt: now
    };
    this.tasks.set(id, newTask);
    return { ...newTask };
  }

  updateTask(id, updateData) {
    const task = this.tasks.get(id);
    if (!task) return null;
    const updated = {
      ...task,
      title: updateData.title !== undefined ? updateData.title : task.title,
      description: updateData.description !== undefined ? updateData.description : task.description,
      status: updateData.status !== undefined ? updateData.status : task.status,
      priority: updateData.priority !== undefined ? updateData.priority : task.priority,
      assignedUserId: updateData.assignedUserId !== undefined ? updateData.assignedUserId : task.assignedUserId,
      dueDate: updateData.dueDate !== undefined ? updateData.dueDate : task.dueDate,
      updatedAt: new Date().toISOString()
    };
    this.tasks.set(id, updated);
    return { ...updated };
  }

  deleteTask(id) {
    return this.tasks.delete(id);
  }

  reset() {
    this.users.clear();
    this.tasks.clear();
    this.seed();
  }
}

module.exports = new DataStore();
