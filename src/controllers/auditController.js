const auditLogger = require('../utils/auditLogger');

exports.getAuditLogs = (req, res) => {
  const { limit } = req.query;
  const events = auditLogger.list(limit);
  return res.status(200).json({
    success: true,
    count: events.length,
    data: events
  });
};
