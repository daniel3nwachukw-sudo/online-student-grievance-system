const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getAnonymousTrackingId,
  normalizeAnonymousTrackingCode,
} = require('../anonymous-tracking');

test('tracking codes normalize case, separators, and spaces', () => {
  assert.equal(
    normalizeAnonymousTrackingCode(' abcd-efgh-jkmn-pqrs '),
    'ABCDEFGHJKMNPQRS'
  );
});

test('tracking codes reject ambiguous characters and incorrect lengths', () => {
  assert.equal(normalizeAnonymousTrackingCode('ABCDEFGHJKLMNPQ0'), null);
  assert.equal(normalizeAnonymousTrackingCode('ABC'), null);
  assert.equal(normalizeAnonymousTrackingCode(null), null);
});

test('equivalent formatted tracking codes resolve to one lookup ID', () => {
  const first = normalizeAnonymousTrackingCode('ABCD-EFGH-JKMN-PQRS');
  const second = normalizeAnonymousTrackingCode('abcdefghijklmnopqrs');

  assert.ok(first);
  assert.ok(second);
  assert.equal(getAnonymousTrackingId(first), getAnonymousTrackingId(second));
});
