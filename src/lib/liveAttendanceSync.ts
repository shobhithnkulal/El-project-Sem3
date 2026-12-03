import { collection, doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { AttendanceRecord, ClassSession } from '../types/attendance';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

const LIVE_SESSIONS = 'liveSessions';

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Please sign in before using live attendance.');
  return uid;
}

export async function publishLiveSession(session: ClassSession): Promise<void> {
  const uid = requireUid();
  await setDoc(doc(db, LIVE_SESSIONS, session.sessionCode), {
    ...session, ownerId: uid, isActive: true, updatedAt: Date.now(),
  });
}

export async function closeLiveSession(sessionCode: string): Promise<void> {
  const uid = requireUid();
  await setDoc(doc(db, LIVE_SESSIONS, sessionCode), {
    ownerId: uid, isActive: false, closedAt: Date.now(), updatedAt: Date.now(),
  }, { merge: true });
}

/** Reads the faculty-owned details for the BLE session code. Student devices
 * use this instead of trusting a locally cached class/year/section. */
export async function getLiveSessionDetails(sessionCode: string): Promise<ClassSession | null> {
  try {
    const snapshot = await getDoc(doc(db, LIVE_SESSIONS, sessionCode));
    if (!snapshot.exists()) return null;
    const session = snapshot.data() as ClassSession;
    return session.isActive ? session : null;
  } catch {
    // BLE remains usable while offline; a later cloud sync still applies the
    // faculty-owned managed-student assignment.
    return null;
  }
}

export async function submitLiveCheckin(sessionCode: string, record: AttendanceRecord): Promise<void> {
  const uid = requireUid();
  await setDoc(doc(db, LIVE_SESSIONS, sessionCode, 'checkins', uid), {
    // Required by the Firestore rule as well as by the faculty-side live
    // validator.  It prevents a queued check-in being written to a different
    // session path after an offline retry.
    ...record, sessionCode, studentUid: uid, updatedAt: Date.now(),
  });
}

export function subscribeLiveCheckins(
  sessionCode: string,
  onUpdate: (records: AttendanceRecord[]) => void,
  onError?: (message: string) => void,
): () => void {
  return onSnapshot(
    collection(db, LIVE_SESSIONS, sessionCode, 'checkins'),
    (snapshot) => onUpdate(snapshot.docs.map((item) => item.data() as AttendanceRecord)),
    (error) => {
      handleFirestoreError(error, OperationType.GET, `${LIVE_SESSIONS}/${sessionCode}/checkins`);
      onError?.('Live attendance access was blocked. Check the published Firestore rules and internet connection.');
    },
  );
}
