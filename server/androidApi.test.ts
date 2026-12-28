import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOpenApiSpec,
  generateApiKeyPair,
  hashApiKey,
  parseScopes,
} from './androidApi.ts';

test('generateApiKeyPair creates unique prefixed keys stored only as SHA-256 hash', () => {
  const pair1 = generateApiKeyPair();
  const pair2 = generateApiKeyPair();

  assert.match(pair1.rawKey, /^pad_live_[0-9a-f]{48}$/);
  assert.equal(pair1.keyPrefix, pair1.rawKey.slice(0, 17));
  assert.equal(pair1.keyHash.length, 64);
  assert.equal(hashApiKey(pair1.rawKey), pair1.keyHash);
  assert.notEqual(pair1.rawKey, pair2.rawKey);
  assert.notEqual(pair1.keyHash, pair2.keyHash);
});

test('parseScopes filters out unknown scopes and deduplicates valid entries', () => {
  const parsed = parseScopes(['read:dashboard', 'invalid:scope', 'read:dashboard', 'write:aspirations']);
  assert.deepEqual(parsed, ['read:dashboard', 'write:aspirations']);
  assert.deepEqual(parseScopes('["read:public","bad"]'), ['read:public']);
});

test('buildOpenApiSpec returns valid OpenAPI 3.1 structure with dynamic server URL and security schemes', () => {
  const spec = buildOpenApiSpec('https://contoh.app');
  assert.equal(spec.openapi, '3.1.0');
  assert.equal(spec.servers[0].url, 'https://contoh.app/api/v1');
  assert.ok(spec.components.securitySchemes.BearerAuth);
  assert.ok(spec.components.securitySchemes.ApiKeyAuth);
  assert.ok(spec.paths['/admin/summary']);
  assert.ok(spec.paths['/admin/aspirations']);
  assert.ok(spec.paths['/admin/contacts']);
  assert.ok(spec.paths['/admin/news/scrape']);
});
