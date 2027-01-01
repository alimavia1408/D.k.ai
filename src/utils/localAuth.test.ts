import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractDisplayIdentifier,
  formatRoleLabel,
  hashPasswordOffline,
  isValidLoginUsername,
  normalizeLoginUsername,
  verifyPasswordOffline,
} from './localAuth.ts';

test('normalizeLoginUsername and isValidLoginUsername enforce clean usernames', () => {
  assert.equal(normalizeLoginUsername('  Ahmad.Shop_01!  '), 'ahmad.shop_01');
  assert.equal(isValidLoginUsername('ahmad.shop_01'), true);
  assert.equal(isValidLoginUsername('ab'), false);
  assert.equal(isValidLoginUsername('.badstart'), false);
  assert.equal(isValidLoginUsername('ali-manager'), true);
});

test('extractDisplayIdentifier returns clean username or email without cloud domain logic', () => {
  assert.equal(extractDisplayIdentifier('Ali.Owner', 'ali@example.com'), 'Ali.Owner');
  assert.equal(extractDisplayIdentifier(undefined, 'shop@example.com'), 'shop@example.com');
  assert.equal(extractDisplayIdentifier(undefined, undefined), 'owner');
});

test('hashPasswordOffline generates unique salted PBKDF2 verifiers and never stores plain-text', async () => {
  const secret = 'Dukaan@12345';
  const hash1 = await hashPasswordOffline(secret, 20_000);
  const hash2 = await hashPasswordOffline(secret, 20_000);

  assert.notEqual(hash1, hash2);
  assert.equal(hash1.startsWith('pbkdf2$20000$'), true);
  assert.equal(hash1.includes(secret), false);

  assert.equal(await verifyPasswordOffline(secret, hash1), true);
  assert.equal(await verifyPasswordOffline(secret, hash2), true);
  assert.equal(await verifyPasswordOffline('wrong-pass', hash1), false);
  assert.equal(await verifyPasswordOffline(secret, 'not-a-hash'), false);
});

test('formatRoleLabel supports Owner, Manager, and Employee roles', () => {
  assert.equal(formatRoleLabel('owner'), 'Owner');
  assert.equal(formatRoleLabel('manager'), 'Manager');
  assert.equal(formatRoleLabel('employee'), 'Employee');
  assert.equal(formatRoleLabel('cashier'), 'Employee (Cashier)');
  assert.equal(formatRoleLabel('inventory_clerk'), 'Inventory Clerk');
});
