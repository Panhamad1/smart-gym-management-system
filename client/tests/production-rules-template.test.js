import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const template = readFileSync(new URL('../rules/production.template.rules', import.meta.url), 'utf8');
const emulator = readFileSync(new URL('./firestore.emulator.rules', import.meta.url), 'utf8');

// Compare the actual Firestore policy logic, ignoring only human comments and whitespace.
// No production UID is stored in this public repository.
function canonical(policy) {
  return policy.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, '');
}

test('production Firestore template matches all tested emulator permissions except the staff UID', () => {
  const placeholder = 'THE_PLACEHOLDER_STAFF_UID';
  assert.ok(template.includes(placeholder), 'A human must insert the existing production UID before publishing');
  assert.ok(!template.includes('emulator-approved-staff'), 'A synthetic emulator UID must not enter production');
  assert.ok(!template.includes('allow read, write: if true') && !template.includes('allow read,write:if true'));
  const expected = canonical(emulator);
  const actual = canonical(template.replaceAll(placeholder, 'emulator-approved-staff'));
  assert.equal(actual, expected, 'Production template differs from the tested emulator policy');
});

test('production template explicitly guards customer, walk-in and membership collections', () => {
  for (const name of ['customers','openWalkIns','walkInReceipts','membershipPlans',
                      'customerMemberships','subscriptions','subscriptionPayments',
                      'openMemberVisits','memberVisitHistory']) {
    assert.match(template, new RegExp('match \\/' + name + '\\/\\{'));
  }
  assert.match(template, /function isApprovedStaff\(\)/);
});
