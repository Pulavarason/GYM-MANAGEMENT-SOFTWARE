import test from 'node:test';
import assert from 'node:assert/strict';
import argon2 from 'argon2';
import { createHash, randomBytes } from 'node:crypto';

test('Argon2id password hashes verify without storing the original password', async () => {
  const password = 'Strong gym password 2026!';
  const hash = await argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  assert.notEqual(hash, password);
  assert.match(hash, /^\$argon2id\$/);
  assert.equal(await argon2.verify(hash, password), true);
  assert.equal(await argon2.verify(hash, 'incorrect password'), false);
});

test('Opaque session token hashes are irreversible and token material is unique', () => {
  const tokenA = randomBytes(32).toString('base64url');
  const tokenB = randomBytes(32).toString('base64url');
  const hash = token => createHash('sha256').update(token).digest('hex');
  assert.notEqual(tokenA, tokenB);
  assert.notEqual(hash(tokenA), tokenA);
  assert.notEqual(hash(tokenA), hash(tokenB));
});
