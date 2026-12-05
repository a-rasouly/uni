const express = require('express');
const router = express.Router();
const userController = require('../controllers/userController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

router.use(authenticate);

router.get('/', authorizeRoles('manager', 'admin'), userController.getAllUsers);
router.get('/:id', authorizeRoles('member', 'manager', 'admin'), userController.getUserById);
router.post('/', authorizeRoles('admin'), userController.createUser);
router.put('/:id', authorizeRoles('member', 'manager', 'admin'), userController.updateUser);
router.patch('/:id/role', authorizeRoles('admin'), userController.updateUserRole);
router.delete('/:id', authorizeRoles('admin'), userController.deleteUser);

module.exports = router;
