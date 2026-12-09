const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');

process.env.TOKEN_SECRET = crypto.randomBytes(32).toString('hex');

const app = require('../src/app');
const store = require('../src/models/store');
const authRouter = require('../src/routes/auth');
const auditLogger = require('../src/utils/auditLogger');
const cacheManager = require('../src/storage/cacheManager');
const documentStore = require('../src/storage/documentStore');
const { hashPassword } = require('../src/utils/crypto');

let server;
let baseUrl;
let adminToken;
let managerToken;
let memberToken;
let memberId;
const TEST_PASS = 'Str0ngTestKey#2026';

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const reqOptions = {
      method: options.method || 'GET',
      headers: { ...(options.headers || {}) }
    };

    if (options.token) {
      reqOptions.headers['Authorization'] = `Bearer ${options.token}`;
    }

    if (options.rawBody || options.body) {
      reqOptions.headers['Content-Type'] = 'application/json';
    }

    const req = http.request(url, reqOptions, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let json = null;
        try {
          if (data) json = JSON.parse(data);
        } catch {
          json = data;
        }
        resolve({ status: res.statusCode, headers: res.headers, body: json });
      });
    });

    req.on('error', reject);

    if (options.rawBody) {
      req.write(options.rawBody);
    } else if (options.body) {
      req.write(JSON.stringify(options.body));
    }
    req.end();
  });
}

async function loginAs(email, password) {
  const res = await request('/api/v1/auth/login', {
    method: 'POST',
    body: { email, password }
  });
  return res.body.token;
}

describe('Task Management API & Security Integration Suite', () => {
  before((_, done) => {
    server = app.listen(0, () => {
      const port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      done();
    });
  });

  after((_, done) => {
    server.close(done);
  });

  beforeEach(async () => {
    store.reset();
    auditLogger.clear();
    cacheManager.clear();
    documentStore.reset();
    authRouter.authRateLimiter.reset();

    // Seed predictable test accounts for Admin, Manager, and Member roles
    const passHash = hashPassword(TEST_PASS);
    const admin = store.createUser({ name: 'Test Admin', email: 'admin.test@example.com', role: 'admin', passwordHash: passHash });
    const manager = store.createUser({ name: 'Test Manager', email: 'manager.test@example.com', role: 'manager', passwordHash: passHash });
    const member = store.createUser({ name: 'Test Member', email: 'member.test@example.com', role: 'member', passwordHash: passHash });
    memberId = member.id;

    // Assign seeded task tsk-203 to test member for ownership tests
    store.updateTask('tsk-203', { assignedUserId: member.id });

    adminToken = await loginAs(admin.email, TEST_PASS);
    managerToken = await loginAs(manager.email, TEST_PASS);
    memberToken = await loginAs(member.email, TEST_PASS);
    authRouter.authRateLimiter.reset();
  });

  describe('Health & Security Headers', () => {
    test('GET /health returns 200 UP with security headers and no X-Powered-By', async () => {
      const res = await request('/health');
      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'UP');
      assert.equal(res.headers['x-content-type-options'], 'nosniff');
      assert.equal(res.headers['x-frame-options'], 'DENY');
      assert.equal(res.headers['x-powered-by'], undefined);
    });
  });

  describe('Authentication & Registration', () => {
    test('POST /api/v1/auth/register creates member user without returning passwordHash', async () => {
      const res = await request('/api/v1/auth/register', {
        method: 'POST',
        body: { name: 'New Member', email: 'newmember@example.com', password: 'ValidPass123' }
      });
      assert.equal(res.status, 201);
      assert.equal(res.body.data.role, 'member');
      assert.equal(res.body.data.passwordHash, undefined);
      assert.ok(res.body.token);
    });

    test('POST /api/v1/auth/register blocks role escalation to admin (403)', async () => {
      const res = await request('/api/v1/auth/register', {
        method: 'POST',
        body: { name: 'Attacker', email: 'hack@example.com', password: 'ValidPass123', role: 'admin' }
      });
      assert.equal(res.status, 403);
      assert.equal(res.body.success, false);
    });

    test('POST /api/v1/auth/register rejects weak password and duplicate email', async () => {
      const weak = await request('/api/v1/auth/register', {
        method: 'POST',
        body: { name: 'Weak', email: 'weak@example.com', password: '123' }
      });
      assert.equal(weak.status, 400);

      const dup = await request('/api/v1/auth/register', {
        method: 'POST',
        body: { name: 'Dup Admin', email: 'admin.test@example.com', password: 'ValidPass123' }
      });
      assert.equal(dup.status, 409);
    });

    test('POST /api/v1/auth/login returns 401 on wrong password and triggers 429 rate limit', async () => {
      for (let i = 0; i < 10; i++) {
        const fail = await request('/api/v1/auth/login', {
          method: 'POST',
          body: { email: 'admin.test@example.com', password: 'WrongPassword99' }
        });
        assert.equal(fail.status, 401);
      }

      const blocked = await request('/api/v1/auth/login', {
        method: 'POST',
        body: { email: 'admin.test@example.com', password: TEST_PASS }
      });
      assert.equal(blocked.status, 429);
      assert.ok(blocked.headers['retry-after']);
    });

    test('GET /api/v1/auth/me requires valid Bearer token', async () => {
      const noAuth = await request('/api/v1/auth/me');
      assert.equal(noAuth.status, 401);

      const invalidAuth = await request('/api/v1/auth/me', { token: 'invalid.jwt.token' });
      assert.equal(invalidAuth.status, 401);

      const ok = await request('/api/v1/auth/me', { token: memberToken });
      assert.equal(ok.status, 200);
      assert.equal(ok.body.data.role, 'member');
    });
  });

  describe('Users RBAC (Member, Manager, Admin)', () => {
    test('GET /api/v1/users allows Manager & Admin, blocks Member (403)', async () => {
      const memberRes = await request('/api/v1/users', { token: memberToken });
      assert.equal(memberRes.status, 403);

      const managerRes = await request('/api/v1/users', { token: managerToken });
      assert.equal(managerRes.status, 200);
      managerRes.body.data.forEach(u => assert.equal(u.passwordHash, undefined));
    });

    test('GET /api/v1/users/:id enforces Member self-only access', async () => {
      const selfRes = await request(`/api/v1/users/${memberId}`, { token: memberToken });
      assert.equal(selfRes.status, 200);

      const otherRes = await request('/api/v1/users/usr-101', { token: memberToken });
      assert.equal(otherRes.status, 403);
    });

    test('POST, PATCH role, and DELETE /api/v1/users require Admin role', async () => {
      const managerCreate = await request('/api/v1/users', {
        method: 'POST',
        token: managerToken,
        body: { name: 'Blocked User', email: 'blocked@example.com' }
      });
      assert.equal(managerCreate.status, 403);

      const adminCreate = await request('/api/v1/users', {
        method: 'POST',
        token: adminToken,
        body: { name: 'Created User', email: 'created@example.com', role: 'member' }
      });
      assert.equal(adminCreate.status, 201);
      const createdId = adminCreate.body.data.id;

      const managerRoleChange = await request(`/api/v1/users/${createdId}/role`, {
        method: 'PATCH',
        token: managerToken,
        body: { role: 'manager' }
      });
      assert.equal(managerRoleChange.status, 403);

      const adminRoleChange = await request(`/api/v1/users/${createdId}/role`, {
        method: 'PATCH',
        token: adminToken,
        body: { role: 'manager' }
      });
      assert.equal(adminRoleChange.status, 200);
      assert.equal(adminRoleChange.body.data.role, 'manager');

      const managerDelete = await request(`/api/v1/users/${createdId}`, {
        method: 'DELETE',
        token: managerToken
      });
      assert.equal(managerDelete.status, 403);

      // Member self update succeeds, Manager updating admin fails (403)
      const memberSelfUpdate = await request(`/api/v1/users/${memberId}`, {
        method: 'PUT',
        token: memberToken,
        body: { name: 'Updated Member Name' }
      });
      assert.equal(memberSelfUpdate.status, 200);
      assert.equal(memberSelfUpdate.body.data.name, 'Updated Member Name');

      const managerUpdateAdmin = await request('/api/v1/users/usr-101', {
        method: 'PUT',
        token: managerToken,
        body: { name: 'Should Fail' }
      });
      assert.equal(managerUpdateAdmin.status, 403);

      const adminDelete = await request(`/api/v1/users/${createdId}`, {
        method: 'DELETE',
        token: adminToken
      });
      assert.equal(adminDelete.status, 204);
    });
  });

  describe('Tasks RBAC & Input Validation', () => {
    test('GET, POST, PUT, and DELETE /api/v1/tasks enforce RBAC and CRUD flows', async () => {
      const listTasks = await request('/api/v1/tasks?status=DONE', { token: memberToken });
      assert.equal(listTasks.status, 200);
      assert.ok(listTasks.body.data.length >= 1);

      const singleTask = await request('/api/v1/tasks/tsk-201', { token: memberToken });
      assert.equal(singleTask.status, 200);

      const missingTask = await request('/api/v1/tasks/tsk-not-found', { token: memberToken });
      assert.equal(missingTask.status, 404);

      const memberCreate = await request('/api/v1/tasks', {
        method: 'POST',
        token: memberToken,
        body: { title: 'Unauthorized Task' }
      });
      assert.equal(memberCreate.status, 403);

      const managerCreate = await request('/api/v1/tasks', {
        method: 'POST',
        token: managerToken,
        body: { title: 'Manager Sprint Task', priority: 'HIGH', assignedUserId: memberId }
      });
      assert.equal(managerCreate.status, 201);
      const taskId = managerCreate.body.data.id;

      const managerUpdate = await request(`/api/v1/tasks/${taskId}`, {
        method: 'PUT',
        token: managerToken,
        body: { title: 'Updated Sprint Task', priority: 'LOW' }
      });
      assert.equal(managerUpdate.status, 200);
      assert.equal(managerUpdate.body.data.title, 'Updated Sprint Task');

      const memberDelete = await request(`/api/v1/tasks/${taskId}`, {
        method: 'DELETE',
        token: memberToken
      });
      assert.equal(memberDelete.status, 403);

      const managerDelete = await request(`/api/v1/tasks/${taskId}`, {
        method: 'DELETE',
        token: managerToken
      });
      assert.equal(managerDelete.status, 204);
    });

    test('PATCH /api/v1/tasks/:id/status allows Member only for assigned tasks', async () => {
      // tsk-203 is assigned to memberId
      const ownTaskUpdate = await request('/api/v1/tasks/tsk-203/status', {
        method: 'PATCH',
        token: memberToken,
        body: { status: 'DONE' }
      });
      assert.equal(ownTaskUpdate.status, 200);
      assert.equal(ownTaskUpdate.body.data.status, 'DONE');

      // tsk-201 belongs to usr-101, not memberId
      const otherTaskUpdate = await request('/api/v1/tasks/tsk-201/status', {
        method: 'PATCH',
        token: memberToken,
        body: { status: 'TODO' }
      });
      assert.equal(otherTaskUpdate.status, 403);
    });

    test('POST /api/v1/tasks handles foreign key 404, invalid enums 400, and malformed JSON 400', async () => {
      const missingFk = await request('/api/v1/tasks', {
        method: 'POST',
        token: managerToken,
        body: { title: 'Broken FK', assignedUserId: 'usr-missing' }
      });
      assert.equal(missingFk.status, 404);

      const badEnum = await request('/api/v1/tasks', {
        method: 'POST',
        token: managerToken,
        body: { title: 'Bad Priority', priority: 'URGENT' }
      });
      assert.equal(badEnum.status, 400);

      const badJson = await request('/api/v1/tasks', {
        method: 'POST',
        token: managerToken,
        rawBody: '{"title": "broken json"'
      });
      assert.equal(badJson.status, 400);
    });
  });

  describe('Security Audit Logs & Edge Cases', () => {
    test('GET /api/v1/audit-logs is strictly Admin-only', async () => {
      const memberAudit = await request('/api/v1/audit-logs', { token: memberToken });
      assert.equal(memberAudit.status, 403);

      const managerAudit = await request('/api/v1/audit-logs', { token: managerToken });
      assert.equal(managerAudit.status, 403);

      const adminAudit = await request('/api/v1/audit-logs', { token: adminToken });
      assert.equal(adminAudit.status, 200);
      assert.ok(adminAudit.body.count > 0);
    });

    test('Prototype pollution keys are stripped from payload and unknown routes return 404', async () => {
      const res = await request('/api/v1/tasks', {
        method: 'POST',
        token: managerToken,
        rawBody: '{"title":"Safe Task","__proto__":{"polluted":true}}'
      });
      assert.equal(res.status, 201);
      assert.equal({}.polluted, undefined);

      const notFound = await request('/api/v1/nonexistent', { token: adminToken });
      assert.equal(notFound.status, 404);
    });
  });

  describe('Polyglot Storage, Cache-Aside & Variable Metadata', () => {
    test('GET /api/v1/tasks sets X-Cache MISS then HIT and invalidates on write', async () => {
      const first = await request('/api/v1/tasks', { token: memberToken });
      assert.equal(first.status, 200);
      assert.equal(first.headers['x-cache'], 'MISS');

      const second = await request('/api/v1/tasks', { token: memberToken });
      assert.equal(second.status, 200);
      assert.equal(second.headers['x-cache'], 'HIT');

      const singleFirst = await request('/api/v1/tasks/tsk-201', { token: memberToken });
      assert.equal(singleFirst.headers['x-cache'], 'MISS');
      const singleSecond = await request('/api/v1/tasks/tsk-201', { token: memberToken });
      assert.equal(singleSecond.headers['x-cache'], 'HIT');

      // Mutate task -> invalidates cache
      await request('/api/v1/tasks/tsk-203/status', {
        method: 'PATCH',
        token: memberToken,
        body: { status: 'DONE' }
      });

      const afterWrite = await request('/api/v1/tasks', { token: memberToken });
      assert.equal(afterWrite.headers['x-cache'], 'MISS');
    });

    test('GET and PUT /api/v1/tasks/:id/metadata enforce RBAC ownership for variable documents', async () => {
      const readMeta = await request('/api/v1/tasks/tsk-203/metadata', { token: memberToken });
      assert.equal(readMeta.status, 200);
      assert.equal(readMeta.body.storageTier, 'document-store');

      // Member owns tsk-203
      const ownWrite = await request('/api/v1/tasks/tsk-203/metadata', {
        method: 'PUT',
        token: memberToken,
        body: { labels: ['docker', 'verified'], customFields: { containerPort: 3000 } }
      });
      assert.equal(ownWrite.status, 200);
      assert.equal(ownWrite.body.data.customFields.containerPort, 3000);

      // Member does not own tsk-201 -> 403
      const otherWrite = await request('/api/v1/tasks/tsk-201/metadata', {
        method: 'PUT',
        token: memberToken,
        body: { notes: 'Unauthorized edit' }
      });
      assert.equal(otherWrite.status, 403);
    });

    test('GET /api/v1/storage/stats exposes SQL, Cache, and Document metrics to Admin only', async () => {
      const memberStats = await request('/api/v1/storage/stats', { token: memberToken });
      assert.equal(memberStats.status, 403);

      const managerStats = await request('/api/v1/storage/stats', { token: managerToken });
      assert.equal(managerStats.status, 403);

      const adminStats = await request('/api/v1/storage/stats', { token: adminToken });
      assert.equal(adminStats.status, 200);
      assert.equal(adminStats.body.data.relationalSqlTier.engineTarget, 'PostgreSQL 17');
      assert.equal(adminStats.body.data.cacheTier.engineTarget, 'Redis 7 (Cache-Aside TTL)');
      assert.equal(adminStats.body.data.documentTier.engineTarget, 'MongoDB 7 (Variable Task Metadata)');
    });
  });
});
