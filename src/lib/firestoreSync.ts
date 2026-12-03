import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  getDocs,
  query,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  AttendanceRecord,
  ClassSession,
  Student,
  Subject,
} from '../types/attendance';

// Collection references
const SUBJECTS_COLLECTION = 'subjects';
const SESSIONS_COLLECTION = 'sessions';
const RECORDS_COLLECTION = 'records';
const STUDENTS_COLLECTION = 'students';
const SETTINGS_COLLECTION = 'academicSettings';
const MANAGED_STUDENTS_COLLECTION = 'managedStudents';
function requireUserId(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Please sign in before accessing cloud data.');
  return uid;
}

function ownedCollection(name: string) {
  return query(collection(db, name), where('ownerId', '==', requireUserId()));
}

// Numeric IDs are convenient inside the UI, but they are not globally unique:
// every new account starts at 1.  Cloud document IDs must therefore include the
// authenticated account ID so one user's new subject/session can never collide
// with another user's document.
function ownedDocumentId(localId: number | string): string {
  return `${requireUserId()}_${String(localId)}`;
}

function managedStudentId(email: string): string {
  return email.trim().toLowerCase();
}

export function subscribeSubjects(onUpdate: (subjects: Subject[]) => void): () => void {
  const colRef = ownedCollection(SUBJECTS_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: Subject[] = snapshot.docs.map((d) => d.data() as Subject);
      items.sort((a, b) => a.code.localeCompare(b.code));
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, SUBJECTS_COLLECTION);
    }
  );
}

export function subscribeSessions(onUpdate: (sessions: ClassSession[]) => void): () => void {
  const colRef = ownedCollection(SESSIONS_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: ClassSession[] = snapshot.docs.map((d) => d.data() as ClassSession);
      items.sort((a, b) => b.startTime - a.startTime);
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, SESSIONS_COLLECTION);
    }
  );
}

export function subscribeRecords(onUpdate: (records: AttendanceRecord[]) => void): () => void {
  const colRef = ownedCollection(RECORDS_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: AttendanceRecord[] = snapshot.docs.map((d) => d.data() as AttendanceRecord);
      items.sort((a, b) => b.timestamp - a.timestamp);
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, RECORDS_COLLECTION);
    }
  );
}

export function subscribeStudents(onUpdate: (students: Student[]) => void): () => void {
  const colRef = ownedCollection(STUDENTS_COLLECTION);
  return onSnapshot(
    colRef,
    (snapshot) => {
      const items: Student[] = snapshot.docs.map((d) => d.data() as Student);
      items.sort((a, b) => a.name.localeCompare(b.name));
      onUpdate(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, STUDENTS_COLLECTION);
    }
  );
}

export function subscribeAcademicSettings(
  onUpdate: (settings: { academicSession: string; academicYear: string }) => void
): () => void {
  const docRef = doc(db, SETTINGS_COLLECTION, requireUserId());
  return onSnapshot(
    docRef,
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        onUpdate({
          academicSession: data.academicSession || '2026-27',
          academicYear: data.academicYear || '3rd Year CSE',
        });
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, `${SETTINGS_COLLECTION}/global`);
    }
  );
}

// Write mutation operations
export async function saveSubjectToFirestore(subject: Subject): Promise<void> {
  const documentId = ownedDocumentId(subject.id);
  const path = `${SUBJECTS_COLLECTION}/${documentId}`;
  try {
    await setDoc(doc(db, SUBJECTS_COLLECTION, documentId), { ...subject, ownerId: requireUserId() }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, true);
  }
}

export async function deleteSubjectFromFirestore(subjectId: number): Promise<void> {
  const documentId = ownedDocumentId(subjectId);
  const path = `${SUBJECTS_COLLECTION}/${documentId}`;
  try {
    await deleteDoc(doc(db, SUBJECTS_COLLECTION, documentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path, true);
  }
}

export async function saveSessionToFirestore(session: ClassSession): Promise<void> {
  const documentId = ownedDocumentId(session.id);
  const path = `${SESSIONS_COLLECTION}/${documentId}`;
  try {
    await setDoc(doc(db, SESSIONS_COLLECTION, documentId), { ...session, ownerId: requireUserId() }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, true);
  }
}

export async function saveAttendanceRecordToFirestore(record: AttendanceRecord): Promise<void> {
  const documentId = ownedDocumentId(record.id);
  const path = `${RECORDS_COLLECTION}/${documentId}`;
  try {
    await setDoc(doc(db, RECORDS_COLLECTION, documentId), { ...record, ownerId: requireUserId() }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, true);
  }
}

export async function deleteAttendanceRecordFromFirestore(recordId: number): Promise<void> {
  const uid = requireUserId();
  const documentId = ownedDocumentId(recordId);
  const path = `${RECORDS_COLLECTION}/${documentId}`;
  try {
    // Delete the current deterministic document first. This works offline too:
    // Firestore queues the deletion and syncs it once a connection returns.
    await deleteDoc(doc(db, RECORDS_COLLECTION, documentId));

    // Older Lektiom APK builds used different document IDs for some records.
    // Remove any of those legacy copies as well, otherwise a deleted row can
    // reappear after a logout/login when the cloud snapshot is loaded.
    const legacyMatches = await getDocs(
      query(
        collection(db, RECORDS_COLLECTION),
        where('ownerId', '==', uid),
        where('id', '==', recordId),
      ),
    );
    await Promise.all(
      legacyMatches.docs
        .filter((record) => record.id !== documentId)
        .map((record) => deleteDoc(record.ref)),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path, true);
  }
}

export async function saveStudentToFirestore(student: Student): Promise<void> {
  const docId = student.usn.trim().toUpperCase();
  const path = `${STUDENTS_COLLECTION}/${docId}`;
  try {
    await setDoc(doc(db, STUDENTS_COLLECTION, `${requireUserId()}_${docId}`), { ...student, ownerId: requireUserId() }, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, true);
  }
}

/** Removes only a faculty-owned roster copy. It never deletes the student's
 * Firebase Authentication account or their private attendance history. */
export async function deleteStudentFromFirestore(student: Pick<Student, 'usn' | 'email'>): Promise<void> {
  const uid = requireUserId();
  const cleanUsn = student.usn.trim().toUpperCase();
  const cleanEmail = student.email.trim().toLowerCase();

  // The current document ID is deterministic and queues normally while
  // offline. Older APK versions used other document IDs, so remove every
  // matching faculty-owned roster copy as well. Otherwise it returns after a
  // logout/login when Firestore supplies the legacy document again.
  await deleteDoc(doc(db, STUDENTS_COLLECTION, `${uid}_${cleanUsn}`));
  const ownedStudents = await getDocs(
    query(collection(db, STUDENTS_COLLECTION), where('ownerId', '==', uid)),
  );
  await Promise.all(
    ownedStudents.docs
      .filter((entry) => {
        const data = entry.data() as Student;
        return (
          data.usn?.trim().toUpperCase() === cleanUsn ||
          data.email?.trim().toLowerCase() === cleanEmail
        );
      })
      .map((entry) => deleteDoc(entry.ref)),
  );
}

/** Faculty-managed roster assignment. The matching student may read this
 * document by their authenticated Firebase email, while only faculty writes it. */
export async function saveManagedStudent(student: Student): Promise<void> {
  const uid = requireUserId();
  await setDoc(doc(db, MANAGED_STUDENTS_COLLECTION, managedStudentId(student.email)), {
    ...student, ownerId: uid, updatedAt: Date.now(),
  }, { merge: true });
}

export async function deleteManagedStudent(student: Student): Promise<void> {
  await deleteDoc(doc(db, MANAGED_STUDENTS_COLLECTION, managedStudentId(student.email)));
}

export function subscribeManagedStudent(email: string, onUpdate: (student: Student | null) => void): () => void {
  if (!email.trim()) return () => undefined;
  return onSnapshot(
    doc(db, MANAGED_STUDENTS_COLLECTION, managedStudentId(email)),
    (snapshot) => onUpdate(snapshot.exists() ? snapshot.data() as Student : null),
    (error) => handleFirestoreError(error, OperationType.GET, MANAGED_STUDENTS_COLLECTION),
  );
}

export async function saveAcademicSettingsToFirestore(
  academicSession: string,
  academicYear: string
): Promise<void> {
  const path = `${SETTINGS_COLLECTION}/global`;
  try {
    await setDoc(
      doc(db, SETTINGS_COLLECTION, requireUserId()),
      {
        academicSession,
        academicYear,
        ownerId: requireUserId(), updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path, true);
  }
}

