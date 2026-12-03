const { createHash } = require('crypto');

const ANONYMOUS_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{16}$/;

function normalizeAnonymousTrackingCode(value) {
  const code =
    typeof value === 'string'
      ? value.replace(/[-\s]/g, '').toUpperCase()
      : '';

  return ANONYMOUS_CODE_PATTERN.test(code) ? code : null;
}

function getAnonymousTrackingId(code) {
  return createHash('sha256').update(code).digest('hex');
}

module.exports = {
  getAnonymousTrackingId,
  normalizeAnonymousTrackingCode,
};
