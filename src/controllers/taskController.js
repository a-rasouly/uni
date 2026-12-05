const store = require('../models/store');
const auditLogger = require('../utils/auditLogger');

const VALID_STATUSES = ['TODO', 'IN_PROGRESS', 'DONE'];
const VALID_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];

exports.getAllTasks = (req, res) => {
  const { status, priority, userId } = req.query;
  const tasks = store.findAllTasks({ status, priority, assignedUserId: userId });
  return res.status(200).json({
    success: true,
    count: tasks.length,
    data: tasks
  });
};

exports.getTaskById = (req, res) => {
  const { id } = req.params;
  const task = store.findTaskById(id);
  if (!task) {
    return res.status(404).json({
      success: false,
      error: `Task with id '${id}' was not found`
    });
  }
  return res.status(200).json({
    success: true,
    data: task
  });
};

exports.createTask = (req, res) => {
  const { title, description, status, priority, assignedUserId, dueDate } = req.body;

  if (!title || typeof title !== 'string' || title.trim() === '') {
    return res.status(400).json({
      success: false,
      error: 'Field "title" is required and must be a non-empty string'
    });
  }

  if (status && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({
      success: false,
      error: `Field "status" must be one of: ${VALID_STATUSES.join(', ')}`
    });
  }

  if (priority && !VALID_PRIORITIES.includes(priority)) {
    return res.status(400).json({
      success: false,
      error: `Field "priority" must be one of: ${VALID_PRIORITIES.join(', ')}`
    });
  }

  if (assignedUserId) {
    const user = store.findUserById(assignedUserId);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: `Assigned user with id '${assignedUserId}' does not exist`
      });
    }
  }

  const newTask = store.createTask({
    title: title.trim(),
    description: description || '',
    status: status || 'TODO',
    priority: priority || 'MEDIUM',
    assignedUserId: assignedUserId || null,
    dueDate: dueDate || null
  });

  return res.status(201).json({
    success: true,
    message: 'Task created successfully',
    data: newTask
  });
};

exports.updateTask = (req, res) => {
  const { id } = req.params;
  const { title, description, status, priority, assignedUserId, dueDate } = req.body;

  const existing = store.findTaskById(id);
  if (!existing) {
    return res.status(404).json({
      success: false,
      error: `Task with id '${id}' was not found`
    });
  }

  if (status && !VALID_STATUSES.includes(status)) {
    return res.status(400).json({
      success: false,
      error: `Field "status" must be one of: ${VALID_STATUSES.join(', ')}`
    });
  }

  if (priority && !VALID_PRIORITIES.includes(priority)) {
    return res.status(400).json({
      success: false,
      error: `Field "priority" must be one of: ${VALID_PRIORITIES.join(', ')}`
    });
  }

  if (assignedUserId && assignedUserId !== existing.assignedUserId) {
    const user = store.findUserById(assignedUserId);
    if (!user) {
      return res.status(404).json({
        success: false,
        error: `Assigned user with id '${assignedUserId}' does not exist`
      });
    }
  }

  const updated = store.updateTask(id, {
    title,
    description,
    status,
    priority,
    assignedUserId,
    dueDate
  });

  return res.status(200).json({
    success: true,
    message: 'Task updated successfully',
    data: updated
  });
};

exports.updateTaskStatus = (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const existing = store.findTaskById(id);
  if (!existing) {
    return res.status(404).json({
      success: false,
      error: `Task with id '${id}' was not found`
    });
  }

  // Ownership check: Members can only transition tasks assigned directly to them
  if (req.user.role === 'member' && existing.assignedUserId !== req.user.id) {
    auditLogger.record({
      action: 'RBAC_OWNERSHIP_DENIED',
      actorId: req.user.id,
      actorRole: req.user.role,
      target: id,
      outcome: 'DENIED',
      ip: req.ip || 'unknown'
    });
    return res.status(403).json({
      success: false,
      error: 'Members can only update the status of tasks assigned to themselves'
    });
  }

  if (!status || !VALID_STATUSES.includes(status)) {
    return res.status(400).json({
      success: false,
      error: `Status is required and must be one of: ${VALID_STATUSES.join(', ')}`
    });
  }

  const updated = store.updateTask(id, { status });
  return res.status(200).json({
    success: true,
    message: `Task status updated to '${status}'`,
    data: updated
  });
};

exports.deleteTask = (req, res) => {
  const { id } = req.params;
  const deleted = store.deleteTask(id);
  if (!deleted) {
    return res.status(404).json({
      success: false,
      error: `Task with id '${id}' was not found`
    });
  }

  auditLogger.record({
    action: 'TASK_DELETED',
    actorId: req.user.id,
    actorRole: req.user.role,
    target: id,
    outcome: 'SUCCESS',
    ip: req.ip || 'unknown'
  });

  return res.status(204).send();
};
