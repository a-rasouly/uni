const express = require('express');
const router = express.Router();
const taskController = require('../controllers/taskController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

router.use(authenticate);

router.get('/', authorizeRoles('member', 'manager', 'admin'), taskController.getAllTasks);
router.get('/:id', authorizeRoles('member', 'manager', 'admin'), taskController.getTaskById);
router.post('/', authorizeRoles('manager', 'admin'), taskController.createTask);
router.put('/:id', authorizeRoles('manager', 'admin'), taskController.updateTask);
router.patch('/:id/status', authorizeRoles('member', 'manager', 'admin'), taskController.updateTaskStatus);
router.delete('/:id', authorizeRoles('manager', 'admin'), taskController.deleteTask);

module.exports = router;
