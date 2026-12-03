import { deleteDoc, doc, getDoc, runTransaction, serverTimestamp, Timestamp } from 'firebase/firestore';
import { auth, db } from './firebase';

const LOCKS = 'hubLocks';
const LOCK_TTL_MS = 2 * 60 * 1000;

function requireFaculty(): { uid: string; email: string } {
  const user = auth.currentUser;
  if (!user?.uid || !user.email) throw new Error('Sign in as faculty before connecting an ESP32 hub.');
  return { uid: user.uid, email: user.email };
}

/** Atomically claims this physical ESP32 for the signed-in faculty account. */
export async function claimHubLock(deviceAddress: string): Promise<{ ok: boolean; error?: string }> {
  const { uid, email } = requireFaculty();
  const id = deviceAddress.replace(/[^A-Za-z0-9]/g, '_');
  const ref = doc(db, LOCKS, id);
  try {
    return await runTransaction(db, async (tx) => {
      const existing = await tx.get(ref);
      if (existing.exists()) {
        const data = existing.data();
        const claimedAt = data.claimedAt instanceof Timestamp ? data.claimedAt.toMillis() : 0;
        const isExpired = claimedAt === 0 || Date.now() - claimedAt > LOCK_TTL_MS;
        if (data.ownerId !== uid && !isExpired) {
          return { ok: false, error: 'This ESP32 hub is already in use by another faculty session.' };
        }
      }
      tx.set(ref, { ownerId: uid, ownerEmail: email, deviceAddress, claimedAt: serverTimestamp() }, { merge: true });
      return { ok: true };
    });
  } catch {
    return { ok: false, error: 'Unable to reserve this hub. Check internet and Firestore rules, then try again.' };
  }
}

/** Releases only the signed-in faculty account's own hub lock. */
export async function releaseHubLock(deviceAddress: string | null | undefined): Promise<void> {
  if (!deviceAddress || !auth.currentUser) return;
  const id = deviceAddress.replace(/[^A-Za-z0-9]/g, '_');
  const ref = doc(db, LOCKS, id);
  try {
    const snapshot = await getDoc(ref);
    if (snapshot.exists() && snapshot.data().ownerId === auth.currentUser.uid) await deleteDoc(ref);
  } catch {
    // The hub lock is an extra protection layer; do not block local session close on a network failure.
  }
}
