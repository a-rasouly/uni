const store = require('../models/store');
const cacheManager = require('../storage/cacheManager');
const documentStore = require('../storage/documentStore');
const auditLogger = require('../utils/auditLogger');

exports.getStorageStats = (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      relationalSqlTier: {
        engineTarget: 'PostgreSQL 17',
        usersCount: store.findAllUsers().length,
        tasksCount: store.findAllTasks().length,
        auditLogsCount: auditLogger.list(500).length
      },
      cacheTier: {
        engineTarget: 'Redis 7 (Cache-Aside TTL)',
        ...cacheManager.getStats()
      },
      documentTier: {
        engineTarget: 'MongoDB 7 (Variable Task Metadata)',
        documentsCount: documentStore.countDocuments()
      }
    }
  });
};
