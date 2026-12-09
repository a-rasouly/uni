const express = require('express');
const router = express.Router();
const storageController = require('../controllers/storageController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

router.use(authenticate);
router.get('/stats', authorizeRoles('admin'), storageController.getStorageStats);

module.exports = router;
