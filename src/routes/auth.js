const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const createRateLimiter = require('../middleware/rateLimiter');

const authRateLimiter = createRateLimiter({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 60000,
  maxRequests: Number(process.env.RATE_LIMIT_MAX) || 10,
  message: 'Too many authentication attempts. Please try again later.'
});

router.post('/register', authRateLimiter, authController.register);
router.post('/login', authRateLimiter, authController.login);
router.get('/me', authenticate, authController.getProfile);

router.authRateLimiter = authRateLimiter;

module.exports = router;
