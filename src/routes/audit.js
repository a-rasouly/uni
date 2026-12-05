const express = require('express');
const router = express.Router();
const auditController = require('../controllers/auditController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

router.use(authenticate);
router.get('/', authorizeRoles('admin'), auditController.getAuditLogs);

module.exports = router;
