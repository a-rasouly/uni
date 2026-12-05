const crypto = require('node:crypto');

const MAX_AUDIT_ENTRIES = 500;

class AuditLogger {
  constructor() {
    this.events = [];
  }

  /**
   * Records a security or administrative event without capturing sensitive credentials.
   */
  record({ action, actorId = 'anonymous', actorRole = 'none', target = '-', outcome = 'INFO', ip = 'unknown' }) {
    const entry = {
      id: `aud-${crypto.randomUUID()}`,
      timestamp: new Date().toISOString(),
      action,
      actorId,
      actorRole,
      target,
      outcome,
      ip
    };
    this.events = [entry, ...this.events].slice(0, MAX_AUDIT_ENTRIES);
    return entry;
  }

  list(limit = 50) {
    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), MAX_AUDIT_ENTRIES);
    return this.events.slice(0, safeLimit);
  }

  clear() {
    this.events = [];
  }
}

module.exports = new AuditLogger();
