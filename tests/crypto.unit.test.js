const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { hashPassword, verifyPassword, signToken, verifyToken } = require('../src/utils/crypto');

describe('Crypto & Token Utility Unit Tests', () => {
  test('hashPassword creates unique salted hashes and verifyPassword validates correctly', () => {
    const sample = 'TestPass987!';
    const hash1 = hashPassword(sample);
    const hash2 = hashPassword(sample);

    assert.notEqual(hash1, hash2);
    assert.ok(hash1.includes(':'));
    assert.equal(verifyPassword(sample, hash1), true);
    assert.equal(verifyPassword('WrongPass987!', hash1), false);
    assert.equal(verifyPassword(sample, 'malformed-hash'), false);
  });

  test('signToken and verifyToken handle valid, tampered, and expired tokens', () => {
    const token = signToken({ sub: 'usr-101', role: 'admin' }, 60);
    const decoded = verifyToken(token);
    assert.ok(decoded);
    assert.equal(decoded.sub, 'usr-101');
    assert.equal(decoded.role, 'admin');

    // Tamper signature
    const parts = token.split('.');
    const tampered = `${parts[0]}.${parts[1]}.invalid_signature`;
    assert.equal(verifyToken(tampered), null);

    // Expired token
    const expired = signToken({ sub: 'usr-101', role: 'admin' }, -10);
    assert.equal(verifyToken(expired), null);
  });
});
