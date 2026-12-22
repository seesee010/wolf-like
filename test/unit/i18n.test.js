import test from 'node:test';
import assert from 'node:assert/strict';
import { TEXTS, pickLanguage } from '../../js/i18n.js';
import { ROLES } from '../../js/engine.js';

function shape(value) {
  if (typeof value === 'function') return `function(${value.length})`;
  if (Array.isArray(value)) return value.map(shape);
  if (typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, shape(value[k])]));
  }
  assert.ok(value.trim(), 'empty text');
  return 'text';
}

test('German and English have the same texts', () => {
  assert.deepEqual(shape(TEXTS.de), shape(TEXTS.en));
});

test('every role has a name and descriptions', () => {
  for (const texts of Object.values(TEXTS)) {
    for (const role of ROLES) assert.ok(texts.role[role] && texts.roleShort[role] && texts.roleLong[role], role);
  }
});

test('the language follows the browser unless one was chosen', () => {
  assert.equal(pickLanguage(null, ['fr-FR', 'de-AT']), 'de');
  assert.equal(pickLanguage('en', ['de-AT']), 'en');
  assert.equal(pickLanguage(null, ['fr']), 'en');
});
