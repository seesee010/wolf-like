import test from 'node:test';
import assert from 'node:assert/strict';
import { moonPath } from '../../js/scene.js';

/** Lit width along the middle of the moon, read from the path. */
function litWidth(light) {
  const [, bulge, sweep] = moonPath(light).match(/62A([\d.]+) 30 0 0 (\d)/);
  return sweep === '0' ? 30 + Number(bulge) : 30 - Number(bulge);
}

test('the moon is full at the start and gone at the end', () => {
  assert.equal(litWidth(1), 60);
  assert.equal(litWidth(0.75), 45);
  assert.equal(litWidth(0.5), 30);
  assert.equal(litWidth(0.25), 15);
  assert.equal(litWidth(0), 0);
});
