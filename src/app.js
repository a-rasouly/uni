const express = require('express');
const securityHeaders = require('./middleware/securityHeaders');
const inputSanitizer = require('./middleware/inputSanitizer');
const authRouter = require('./routes/auth');
const usersRouter = require('./routes/users');
const tasksRouter = require('./routes/tasks');
const auditRouter = require('./routes/audit');
const storageRouter = require('./routes/storage');

const app = express();

// Disable server framework fingerprint header
app.disable('x-powered-by');

// Security & Parsing Middlewares
app.use(securityHeaders);
app.use(express.json({ limit: '100kb' }));
app.use(inputSanitizer);

// Request logger middleware
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ${res.statusCode} - ${duration}ms`);
  });
  next();
});

// Public health check endpoint (for Docker & Load Balancer)
app.get('/health', (req, res) => {
  return res.status(200).json({
    status: 'UP',
    timestamp: new Date().toISOString(),
    service: 'task-manager-backend',
    version: '1.0.0'
  });
});

// Mount Resource Routers
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/users', usersRouter);
app.use('/api/v1/tasks', tasksRouter);
app.use('/api/v1/audit-logs', auditRouter);
app.use('/api/v1/storage', storageRouter);

// 404 Route Handler
app.use((req, res) => {
  return res.status(404).json({
    success: false,
    error: `Cannot ${req.method} ${req.originalUrl}`
  });
});

// Global Error Handler (sanitized response without leaking stack traces)
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      error: 'Malformed JSON request payload'
    });
  }
  console.error('Unhandled Server Error:', err);
  return res.status(500).json({
    success: false,
    error: 'Internal Server Error'
  });
});

module.exports = app;
