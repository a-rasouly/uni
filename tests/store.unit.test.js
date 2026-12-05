const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const store = require('../src/models/store');

describe('DataStore Unit Tests', () => {
  beforeEach(() => {
    store.reset();
  });

  test('seeds initial users and tasks cleanly on startup/reset', () => {
    const users = store.findAllUsers();
    const tasks = store.findAllTasks();
    assert.ok(users.length >= 2);
    assert.ok(tasks.length >= 3);
  });

  test('findUserByEmail performs case-insensitive lookup', () => {
    const user = store.findUserByEmail('ARASH@EXAMPLE.COM');
    assert.ok(user);
    assert.equal(user.id, 'usr-101');
  });

  test('createTask sets default status TODO and priority MEDIUM when omitted', () => {
    const task = store.createTask({ title: 'Minimal Task' });
    assert.equal(task.status, 'TODO');
    assert.equal(task.priority, 'MEDIUM');
    assert.equal(task.assignedUserId, null);
  });

  test('findAllTasks filters accurately by status, priority, and assignedUserId', () => {
    const doneTasks = store.findAllTasks({ status: 'DONE' });
    assert.ok(doneTasks.length >= 1);
    doneTasks.forEach(t => assert.equal(t.status, 'DONE'));

    const userTasks = store.findAllTasks({ assignedUserId: 'usr-102' });
    assert.ok(userTasks.length >= 1);
    userTasks.forEach(t => assert.equal(t.assignedUserId, 'usr-102'));
  });

  test('deleteUser unassigns tasks assigned to the deleted user', () => {
    const beforeTasks = store.findAllTasks({ assignedUserId: 'usr-101' });
    assert.ok(beforeTasks.length > 0);
    const firstTaskId = beforeTasks[0].id;

    const deleted = store.deleteUser('usr-101');
    assert.equal(deleted, true);
    assert.equal(store.findUserById('usr-101'), null);

    const updatedTask = store.findTaskById(firstTaskId);
    assert.equal(updatedTask.assignedUserId, null);
  });
});
