import { doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { sendPasswordResetEmail, updateProfile } from 'firebase/auth';

export const defaultGymSettings = Object.freeze({ gymName: 'Smart Gym' });

export function validateDisplayName(value) {
  const name = String(value ?? '').trim();
  if (!name || name.length > 80) throw new Error('Enter a display name of 1–80 characters.');
  return name;
}

export function gymSettingsPayload({ gymName }) {
  const name = String(gymName ?? '').trim();
  if (!name || name.length > 80) throw new Error('Enter a gym name of 1–80 characters.');
  return { gymName: name };
}

export async function saveGymSettings(db, staffId, input, expectedUpdatedAt) {
  if (!staffId) throw new Error('Staff login required.');
  const value = gymSettingsPayload(input);
  if (globalThis.navigator?.onLine === false) throw new Error('Reconnect before saving gym settings.');
  const ref = doc(db, 'gymSettings', 'general');
  await runTransaction(db, async transaction => {
    const current = await transaction.get(ref);
    const actual = current.data()?.updatedAt ?? null;
    const sameVersion = expectedUpdatedAt === null ? actual === null : actual !== null && expectedUpdatedAt?.isEqual(actual);
    if (expectedUpdatedAt !== undefined && !sameVersion) {
      throw new Error('Gym settings changed in another session. Discard your draft and review the latest settings.');
    }
    transaction.set(ref, { ...value, updatedAt: serverTimestamp(), updatedBy: staffId });
  });
}

export async function saveStaffDisplayName(auth, value) {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in before updating your account.');
  const displayName = validateDisplayName(value);
  await updateProfile(user, { displayName });
  return { uid: user.uid, fullName: displayName };
}

export async function requestStaffPasswordReset(auth) {
  const email = auth.currentUser?.email;
  if (!email) throw new Error('Your signed-in account has no email address.');
  await sendPasswordResetEmail(auth, email);
}

export function settingsError(error) {
  if (error?.code === 'permission-denied') return 'Your account does not have access to gym settings.';
  if (error?.code === 'auth/too-many-requests') return 'Too many requests. Please try again later.';
  if (error?.code) return 'Unable to complete the request. Check your connection and try again.';
  return error?.message || 'Unable to complete the request.';
}
