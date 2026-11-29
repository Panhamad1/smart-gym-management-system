import test from 'node:test';
import assert from 'node:assert/strict';
import { gymSettingsPayload, parseUsdFee, validateDisplayName } from '../src/settings-data.js';

test('gym fee parses exact cents and rejects blank, negative and over-precision input', () => {
  assert.equal(parseUsdFee('2.50'), 250);
  assert.equal(parseUsdFee('0'), 0);
  assert.equal(parseUsdFee(' 12.3 '), 1230);
  for (const value of ['', '-1', '2.005', 'abc', 'Infinity', '1e2', '1000001']) {
    assert.throws(() => parseUsdFee(value));
  }
});

test('settings names are trimmed and limits are enforced', () => {
  assert.equal(validateDisplayName('  Staff  '), 'Staff');
  assert.deepEqual(gymSettingsPayload({ gymName: '  My Gym  ', walkInAmountMinor: 250 }),
    { gymName: 'My Gym', walkInAmountMinor: 250 });
  for (const value of ['', '  ', 'a'.repeat(81)]) {
    assert.throws(() => validateDisplayName(value));
    assert.throws(() => gymSettingsPayload({ gymName: value, walkInAmountMinor: 200 }));
  }
  for (const fee of [-1, 2.5, NaN, 100000001]) {
    assert.throws(() => gymSettingsPayload({ gymName: 'Gym', walkInAmountMinor: fee }));
  }
});
