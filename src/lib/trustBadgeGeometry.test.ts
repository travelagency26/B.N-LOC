import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBadgeTraceGeometry } from './trustBadgeGeometry';

test('caps pill rx at half of rect height when CSS border-radius is 999px', () => {
  const geom = computeBadgeTraceGeometry(240, 41, 999, 12);
  assert.ok(geom);
  assert.equal(geom.viewBox, '0 0 264 65');
  assert.equal(geom.x, 12.5);
  assert.equal(geom.y, 12.5);
  assert.equal(geom.width, 239);
  assert.equal(geom.height, 40);
  assert.equal(geom.rx, 20);
  assert.equal(geom.ry, 20);
});

test('uses exact CSS radius when smaller than half height', () => {
  const geom = computeBadgeTraceGeometry(180, 45, 10, 12);
  assert.ok(geom);
  assert.equal(geom.rx, 10);
  assert.equal(geom.ry, 10);
});

test('returns null for collapsed zero-size element', () => {
  assert.equal(computeBadgeTraceGeometry(0, 40, 999), null);
  assert.equal(computeBadgeTraceGeometry(120, 0, 999), null);
});
