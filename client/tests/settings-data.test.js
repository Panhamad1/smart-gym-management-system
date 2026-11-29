import test from 'node:test';
import assert from 'node:assert/strict';
import { gymSettingsPayload, validateDisplayName } from '../src/settings-data.js';

test('gym settings cannot configure the fixed walk-in fee', () => {
  assert.deepEqual(gymSettingsPayload({ gymName: 'Gym', walkInAmountMinor: 999 }), { gymName: 'Gym' });
});

test('settings names are trimmed and limits are enforced', () => {
  assert.equal(validateDisplayName('  Staff  '), 'Staff');
  assert.deepEqual(gymSettingsPayload({ gymName: '  My Gym  ' }), { gymName: 'My Gym' });
  for (const value of ['', '  ', 'a'.repeat(81)]) {
    assert.throws(() => validateDisplayName(value));
    assert.throws(() => gymSettingsPayload({ gymName: value }));
  }
});
