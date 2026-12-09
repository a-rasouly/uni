/**
 * Schema-flexible Document Store (MongoDB-compatible model) for variable Task metadata
 * such as checklists, arbitrary custom fields, labels, and attachments.
 */
class DocumentStore {
  constructor() {
    this.collections = new Map();
    this.seed();
  }

  seed() {
    const now = new Date().toISOString();
    this.collections.set('tsk-201', {
      taskId: 'tsk-201',
      checklist: [
        { item: 'Initialize repository', done: true },
        { item: 'Configure branch protection rules', done: true }
      ],
      labels: ['git', 'workflow'],
      customFields: { repositoryProvider: 'GitHub', branchModel: 'feature-branch' },
      attachments: [],
      notes: 'Base repository workflow established.',
      updatedAt: now
    });

    this.collections.set('tsk-203', {
      taskId: 'tsk-203',
      checklist: [
        { item: 'Write Alpine Dockerfile', done: true },
        { item: 'Verify port mapping 3000:3000', done: false }
      ],
      labels: ['docker', 'devops'],
      customFields: { baseImage: 'node:20-alpine', exposedPort: 3000 },
      attachments: [{ name: 'docker-architecture.svg', sizeBytes: 4096 }],
      notes: 'Containerization and compose configuration.',
      updatedAt: now
    });
  }

  getMetadata(taskId) {
    const doc = this.collections.get(taskId);
    if (!doc) {
      return {
        taskId,
        checklist: [],
        labels: [],
        customFields: {},
        attachments: [],
        notes: '',
        updatedAt: null
      };
    }
    return structuredClone(doc);
  }

  upsertMetadata(taskId, payload = {}) {
    const existing = this.collections.get(taskId) || {
      taskId,
      checklist: [],
      labels: [],
      customFields: {},
      attachments: [],
      notes: ''
    };

    const nextDoc = {
      taskId,
      checklist: Array.isArray(payload.checklist) ? structuredClone(payload.checklist) : existing.checklist,
      labels: Array.isArray(payload.labels) ? [...payload.labels] : existing.labels,
      customFields:
        payload.customFields && typeof payload.customFields === 'object' && !Array.isArray(payload.customFields)
          ? { ...existing.customFields, ...structuredClone(payload.customFields) }
          : existing.customFields,
      attachments: Array.isArray(payload.attachments) ? structuredClone(payload.attachments) : existing.attachments,
      notes: typeof payload.notes === 'string' ? payload.notes : existing.notes,
      updatedAt: new Date().toISOString()
    };

    this.collections.set(taskId, nextDoc);
    return structuredClone(nextDoc);
  }

  deleteMetadata(taskId) {
    return this.collections.delete(taskId);
  }

  countDocuments() {
    return this.collections.size;
  }

  reset() {
    this.collections.clear();
    this.seed();
  }
}

module.exports = new DocumentStore();
