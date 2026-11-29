import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import {
  connectFirestoreEmulator, doc, getDocFromServer, getFirestore, serverTimestamp, setDoc
} from 'firebase/firestore';
import { execFileSync } from 'node:child_process';
import { requestStaffPasswordReset, saveGymSettings, saveStaffDisplayName } from '../src/settings-data.js';

const staff = 'emulator-approved-staff';

function database(t, uid = staff) {
  const app = initializeApp({ projectId: 'demo-smart-gym', apiKey: 'emulator-only' }, randomUUID());
  t.after(() => deleteApp(app));
  const db = getFirestore(app);
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  assert.equal(host, '127.0.0.1');
  connectFirestoreEmulator(db, host, Number(port), uid ? { mockUserToken: { sub: uid } } : {});
  return db;
}

test('gym settings persist and conflicting edits are rejected', async t => {
  const db = database(t);
  await saveGymSettings(db, staff, { gymName: 'Settings test gym', walkInAmountMinor: 250 });
  const first = (await getDocFromServer(doc(db, 'gymSettings', 'general'))).data();
  assert.equal(first.gymName, 'Settings test gym');
  assert.equal(first.walkInAmountMinor, 250);
  const fresh = database(t);
  assert.equal((await getDocFromServer(doc(fresh, 'gymSettings', 'general'))).data().walkInAmountMinor, 250);
  await saveGymSettings(db, staff, { gymName: 'New gym', walkInAmountMinor: 300 }, first.updatedAt);
  await assert.rejects(saveGymSettings(fresh, staff, { gymName: 'Stale gym', walkInAmountMinor: 400 }, first.updatedAt), /another session/);
  await saveGymSettings(db, staff, { gymName: 'Smart Gym', walkInAmountMinor: 200 });
});

test('unapproved users and signed-out clients cannot access gym settings', async t => {
  for (const uid of [null, 'unapproved']) {
    const db = database(t, uid);
    await assert.rejects(getDocFromServer(doc(db, 'gymSettings', 'general')), { code: 'permission-denied' });
    await assert.rejects(saveGymSettings(db, uid, { gymName: 'Unauthorized', walkInAmountMinor: 0 }));
  }
  const db = database(t);
  for (const patch of [{ walkInAmountMinor: -1 }, { updatedBy: 'another-user' }, { extra: true }]) {
    await assert.rejects(setDoc(doc(db, 'gymSettings', 'general'), {
      gymName: 'Gym', walkInAmountMinor: 200, updatedAt: serverTimestamp(), updatedBy: staff, ...patch
    }), { code: 'permission-denied' });
  }
});

test('staff display name persists and reset email targets only the signed-in account', async t => {
  const credentials = execFileSync(process.execPath, ['scripts/seed-emulator.mjs'], { encoding: 'utf8' });
  const [email, password] = credentials.trim().split(/\r?\n/).find(line => line.startsWith('staff@example.test ')).trim().split(/\s+/);
  const app = initializeApp({ projectId: 'demo-smart-gym', apiKey: 'emulator-only' }, randomUUID());
  t.after(() => deleteApp(app));
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST, { disableWarnings: true });
  await signInWithEmailAndPassword(auth, email, password);
  const profile = await saveStaffDisplayName(auth, 'Settings Test Staff');
  assert.equal(profile.uid, auth.currentUser.uid);
  await auth.currentUser.reload();
  assert.equal(auth.currentUser.displayName, 'Settings Test Staff');
  await assert.rejects(saveStaffDisplayName(auth, '   '), /display name/);
  await requestStaffPasswordReset(auth);
  const codes = await (await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST +
    '/emulator/v1/projects/demo-smart-gym/oobCodes')).json();
  assert.ok(codes.oobCodes.some(code => code.email === email && code.requestType === 'PASSWORD_RESET'));
  await signOut(auth);
  await assert.rejects(requestStaffPasswordReset(auth), /signed-in account/);
});
