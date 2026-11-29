import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, collection, doc, writeBatch, serverTimestamp, Timestamp } from 'firebase/firestore';
import { registerCustomer } from '../src/customer-data.js';
import { saveMembershipPlan, purchaseMembership } from '../src/subscription-data.js';
import { cambodiaDate, cambodiaMidnight } from '../src/cambodia-day.js';
import { addCalendarMonths } from '../src/subscription-domain.js';
import { checkInMember } from '../src/member-visits-data.js';
import { checkInWalkIn } from '../src/walk-in-data.js';

test('server rules accept clipped leap-month and yearly renewals', async t => {
  const app = initializeApp({ projectId: 'demo-smart-gym', apiKey: 'emulator-only' }, randomUUID());
  t.after(() => deleteApp(app));
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const staff = 'emulator-approved-staff';
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: staff } });
  const futureYear = Number(cambodiaDate().slice(0, 4)) + 4;
  const leapYear = futureYear + (4 - futureYear % 4) % 4;
  for (const [startDay, months] of [
    [leapYear + '-01-31', 1],
    [(leapYear + 1) + '-01-31', 1],
    [leapYear + '-02-29', 12]
  ]) {
    const customerId = await registerCustomer(db, { fullName: 'Calendar Renewal', phone: '', email: '' });
    const planId = await saveMembershipPlan(db, staff, { label: 'Calendar plan', months, amountMinor: 5000 });
    const url = 'http://' + process.env.FIRESTORE_EMULATOR_HOST +
      '/v1/projects/demo-smart-gym/databases/(default)/documents/customerMemberships/' + customerId;
    const today = cambodiaDate();
    const seeded = await fetch(url, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: {
        customerId: { stringValue: customerId },
        coveredFromDay: { stringValue: today },
        paidThroughExclusive: { stringValue: startDay },
        coveredFromAt: { timestampValue: new Date(cambodiaMidnight(today)).toISOString() },
        paidThroughAt: { timestampValue: new Date(cambodiaMidnight(startDay)).toISOString() },
        latestSubscriptionId: { stringValue: 'HistoricalSubscription' }
      } })
    });
    assert.equal(seeded.status, 200);
    const result = await purchaseMembership(db, staff, {
      customerId, planId, operationId: doc(collection(db, 'subscriptions')).id,
      method: 'cash', paymentReceived: true
    });
    assert.equal(result.purpose, 'renewal');
    assert.equal(result.startDay, startDay);
    assert.equal(result.endDayExclusive, addCalendarMonths(startDay, months));
  }
});

test('expired server-side coverage rejects member entry and still permits paid walk-in', async t => {
  const app = initializeApp({ projectId: 'demo-smart-gym', apiKey: 'emulator-only' }, randomUUID());
  t.after(() => deleteApp(app));
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const staff = 'emulator-approved-staff';
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: staff } });
  const customerId = await registerCustomer(db, { fullName: 'Expired Security', phone: '', email: '' });
  // Seed a historical entitlement only in the isolated demo emulator.
  const url = 'http://' + process.env.FIRESTORE_EMULATOR_HOST +
    '/v1/projects/demo-smart-gym/databases/(default)/documents/customerMemberships/' + customerId;
  const result = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: {
      customerId: { stringValue: customerId },
      coveredFromDay: { stringValue: '2020-01-01' },
      paidThroughExclusive: { stringValue: '2020-02-01' },
      coveredFromAt: { timestampValue: '2019-12-31T17:00:00Z' },
      paidThroughAt: { timestampValue: '2020-01-31T17:00:00Z' },
      latestSubscriptionId: { stringValue: 'HistoricalSubscription' }
    } })
  });
  assert.equal(result.status, 200);
  await assert.rejects(checkInMember(db, staff, customerId), /no active subscription/);
  const forged = writeBatch(db);
  forged.set(doc(db, 'openMemberVisits', customerId), {
    customerId, customerName: 'Expired Security', visitId: doc(collection(db, 'memberVisitHistory')).id,
    subscriptionId: 'HistoricalSubscription', checkedInAt: serverTimestamp(), checkedInBy: staff
  });
  await assert.rejects(forged.commit(), { code: 'permission-denied' });
  assert.ok((await checkInWalkIn(db, staff, { customerId })).visitId);
});

test('rules reject plausible but incorrect calendar expiry and a future purchase start', async t => {
  const app = initializeApp({ projectId: 'demo-smart-gym', apiKey: 'emulator-only' }, randomUUID());
  t.after(() => deleteApp(app));
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const staff = 'emulator-approved-staff';
  connectFirestoreEmulator(db, host, Number(port), { mockUserToken: { sub: staff } });
  const customerId = await registerCustomer(db, { fullName: 'Calendar Security', phone: '', email: '' });
  const planId = await saveMembershipPlan(db, staff, { label: 'Monthly', months: 1, amountMinor: 5000 });
  const today = cambodiaDate();
  const correctEnd = addCalendarMonths(today, 1);
  const wrongEnd = new Date(cambodiaMidnight(correctEnd) + 86400000 + 7 * 3600000).toISOString().slice(0, 10);
  for (const [startDay, endDayExclusive] of [[today, wrongEnd], [correctEnd, addCalendarMonths(correctEnd, 1)]]) {
    const id = doc(collection(db, 'subscriptions')).id;
    const batch = writeBatch(db);
    batch.set(doc(db, 'subscriptions', id), {
      customerId, planId, planName: 'Monthly', months: 1, amountMinor: 5000, currency: 'USD',
      startDay, endDayExclusive, purpose: 'purchase', recordedAt: serverTimestamp(), recordedBy: staff
    });
    batch.set(doc(db, 'subscriptionPayments', id), {
      customerId, subscriptionId: id, planId, purpose: 'purchase', amountMinor: 5000, currency: 'USD',
      method: 'cash', status: 'paid', receivedAt: serverTimestamp(), recordedBy: staff
    });
    batch.set(doc(db, 'customerMemberships', customerId), {
      customerId, coveredFromDay: startDay, paidThroughExclusive: endDayExclusive,
      coveredFromAt: Timestamp.fromMillis(cambodiaMidnight(startDay)),
      paidThroughAt: Timestamp.fromMillis(cambodiaMidnight(endDayExclusive)),
      latestSubscriptionId: id, updatedAt: serverTimestamp(), updatedBy: staff
    });
    await assert.rejects(batch.commit(), { code: 'permission-denied' });
  }
});
