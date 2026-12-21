import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveInstallLink } from '../src/installLink.ts';

test('install link accepts a valid HTTPS destination', () => {
  assert.equal(resolveInstallLink('https://chromewebstore.google.com/detail/example'), 'https://chromewebstore.google.com/detail/example');
});

test('install link remains unavailable when unset or unsafe', () => {
  assert.equal(resolveInstallLink(''), null);
  assert.equal(resolveInstallLink(' https:// '), null);
  assert.equal(resolveInstallLink('javascript:alert(1)'), null);
  assert.equal(resolveInstallLink('http://example.com'), null);
});
