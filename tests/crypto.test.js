import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createVault,
  unlockVault,
  encryptWorkspace,
  decryptWorkspace
} from '../src/lib/crypto.js';

const userId = 'bms-test-user-001';
const sampleWorkspace = () => ({
  customers: [{ id: 'CUS-1', name: 'Private Test Customer' }],
  orders: [],
  services: [],
  invoices: [],
  expenses: [],
  settings: { business: 'Private Test Business', currency: 'USD' }
});

test('creates a random vault with expected cryptographic parameters', async () => {
  const vault = await createVault(userId);
  assert.equal(vault.keyEnvelope.type, 'bms-key-envelope');
  assert.equal(vault.keyEnvelope.algorithm, 'AES-256-GCM');
  assert.equal(vault.keyEnvelope.kdf, 'PBKDF2-SHA256');
  assert.equal(vault.keyEnvelope.iterations, 600000);
  assert.equal(vault.recoveryKey.length, 43);
});

test('encrypted payload does not expose workspace plaintext', async () => {
  const vault = await createVault(userId);
  const payload = await encryptWorkspace(userId, sampleWorkspace(), vault.dataKey);
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes('Private Test Customer'), false);
  assert.equal(serialized.includes('Private Test Business'), false);
});

test('recovery key unlocks and decrypts the workspace', async () => {
  const vault = await createVault(userId);
  const payload = await encryptWorkspace(userId, sampleWorkspace(), vault.dataKey);
  const key = await unlockVault(userId, vault.recoveryKey, vault.keyEnvelope);
  const opened = await decryptWorkspace(userId, payload, key);
  assert.deepEqual(opened, sampleWorkspace());
});

test('rejects an incorrect recovery key', async () => {
  const vault = await createVault(userId);
  await assert.rejects(
    unlockVault(userId, 'x'.repeat(43), vault.keyEnvelope)
  );
});

test('rejects tampered ciphertext', async () => {
  const vault = await createVault(userId);
  const payload = await encryptWorkspace(userId, sampleWorkspace(), vault.dataKey);
  const changed = { ...payload, ciphertext: `${payload.ciphertext[0] === 'A' ? 'B' : 'A'}${payload.ciphertext.slice(1)}` };
  await assert.rejects(decryptWorkspace(userId, changed, vault.dataKey));
});

test('prevents cross-account workspace decryption', async () => {
  const vault = await createVault(userId);
  const payload = await encryptWorkspace(userId, sampleWorkspace(), vault.dataKey);
  await assert.rejects(decryptWorkspace('another-user', payload, vault.dataKey));
});

test('rejects malformed key envelopes', async () => {
  const vault = await createVault(userId);
  await assert.rejects(
    unlockVault(userId, vault.recoveryKey, { ...vault.keyEnvelope, salt: 'AA==' })
  );
});

test('rejects malformed encrypted workspace envelopes', async () => {
  const vault = await createVault(userId);
  await assert.rejects(
    decryptWorkspace(userId, { type: 'wrong-type', version: 1 }, vault.dataKey)
  );
});

test('rejects invalid workspace structures before encryption', async () => {
  const vault = await createVault(userId);
  await assert.rejects(
    encryptWorkspace(userId, { customers: 'not-an-array' }, vault.dataKey)
  );
});

test('rejects workspaces larger than 10 MB', async () => {
  const vault = await createVault(userId);
  const oversized = {
    customers: [],
    orders: [],
    services: [],
    invoices: [],
    expenses: [],
    settings: { notes: 'x'.repeat(10 * 1024 * 1024) }
  };
  await assert.rejects(
    encryptWorkspace(userId, oversized, vault.dataKey),
    /10 MB/
  );
});
