import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  reload,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { UserRole, type StudentProfile } from '../types/attendance';
import { validatePasswordStrength } from './attendanceLogic';

export interface AccountProfile {
  uid: string;
  role: UserRole.TEACHER | UserRole.STUDENT;
  email: string;
  usn?: string;
  name?: string;
  className?: string;
  section?: string;
}

const COLLEGE_EMAIL_DOMAIN = '@rvce.edu.in';
// Explicit team-owned demo accounts for hardware/presentation testing only.
// No other non-RVCE address is accepted anywhere in the app.
const DEMO_FACULTY_EMAILS = new Set([
  'demoteacher71@gmail.com',
  'demoteacher72@gmail.com',
]);
// RVCE student example: sureshkumar.ec26@rvce.edu.in
// Faculty example: krishnappahk@rvce.edu.in
const STUDENT_RVCE_EMAIL = /^[a-z0-9]+\.[a-z]{2,6}\d{2}@rvce\.edu\.in$/i;
const FACULTY_RVCE_EMAIL = /^[a-z0-9]+@rvce\.edu\.in$/i;

function isCollegeEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(COLLEGE_EMAIL_DOMAIN);
}

function isApprovedDemoFacultyEmail(email: string): boolean {
  return DEMO_FACULTY_EMAILS.has(email.trim().toLowerCase());
}

function collegeEmailError(): { ok: false; error: string } {
  return { ok: false, error: 'Use your official RVCE email address ending in @rvce.edu.in.' };
}

function roleEmailError(role: UserRole.TEACHER | UserRole.STUDENT): { ok: false; error: string } {
  return role === UserRole.STUDENT
    ? { ok: false, error: 'Use your student RVCE email in the format name.branchYY@rvce.edu.in, where YY is your joining year’s last two digits (for example, 25 or 26).' }
    : { ok: false, error: 'Use your faculty RVCE email in the format name@rvce.edu.in. Student email addresses cannot use Faculty login.' };
}

function hasExpectedRoleEmailFormat(email: string, role: UserRole.TEACHER | UserRole.STUDENT): boolean {
  const clean = email.trim().toLowerCase();
  return role === UserRole.STUDENT
    ? STUDENT_RVCE_EMAIL.test(clean)
    : FACULTY_RVCE_EMAIL.test(clean) || isApprovedDemoFacultyEmail(clean);
}

function messageFor(error: unknown): string {
  const code = (error as { code?: string })?.code;
  const messages: Record<string, string> = {
    'auth/email-already-in-use': 'An account already exists with this email. Please sign in instead.',
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/weak-password': 'Use a strong password: 8+ characters with upper/lowercase letters, a number, and a special symbol.',
    'auth/network-request-failed': 'No internet connection. Sign-in and account creation require internet.',
  };
  return messages[code ?? ''] ?? 'Unable to complete the account request. Please try again.';
}

async function saveProfile(user: User, profile: Omit<AccountProfile, 'uid'>): Promise<AccountProfile> {
  const result: AccountProfile = { ...profile, uid: user.uid };
  await setDoc(doc(db, 'users', user.uid), {
    ...result,
    updatedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
  }, { merge: true });
  return result;
}

export async function createAccount(
  role: UserRole.TEACHER | UserRole.STUDENT,
  email: string,
  password: string,
  student?: StudentProfile,
): Promise<{ ok: true; profile: AccountProfile; verificationSent: true } | { ok: false; error: string }> {
  if (!isCollegeEmail(email) && !(role === UserRole.TEACHER && isApprovedDemoFacultyEmail(email))) return collegeEmailError();
  if (!hasExpectedRoleEmailFormat(email, role)) return roleEmailError(role);
  const passwordError = validatePasswordStrength(password);
  if (passwordError) return { ok: false, error: passwordError };
  try {
    const credential = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    const profile = await saveProfile(credential.user, {
      role,
      email: credential.user.email ?? email.trim().toLowerCase(),
      ...(student ? {
        usn: student.usn.trim().toUpperCase(), name: student.name.trim(),
        className: student.className.trim(), section: student.section.trim(),
      } : {}),
    });
    await sendEmailVerification(credential.user);
    await signOut(auth);
    return { ok: true, profile, verificationSent: true };
  } catch (error) {
    return { ok: false, error: messageFor(error) };
  }
}

export async function signInAccount(
  email: string,
  password: string,
  expectedRole: UserRole.TEACHER | UserRole.STUDENT,
): Promise<{ ok: true; profile: AccountProfile } | { ok: false; error: string }> {
  if (!isCollegeEmail(email) && !(expectedRole === UserRole.TEACHER && isApprovedDemoFacultyEmail(email))) return collegeEmailError();
  if (!hasExpectedRoleEmailFormat(email, expectedRole)) return roleEmailError(expectedRole);
  try {
    const credential = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    await reload(credential.user);
    if (!credential.user.emailVerified) {
      // Re-send safely in case the original verification message expired or was missed.
      await sendEmailVerification(credential.user);
      await signOut(auth);
      return {
        ok: false,
        error: 'Verify your RVCE email first. A fresh Lektiom verification link was sent to your inbox; open it, then sign in again.',
      };
    }
    const snapshot = await getDoc(doc(db, 'users', credential.user.uid));
    if (!snapshot.exists()) {
      await signOut(auth);
      return { ok: false, error: 'This account has no Lektiom profile. Create an account first.' };
    }
    const profile = snapshot.data() as AccountProfile;
    if (profile.role !== expectedRole) {
      await signOut(auth);
      return { ok: false, error: `This is a ${profile.role.toLowerCase()} account. Select the correct role.` };
    }
    return { ok: true, profile: { ...profile, uid: credential.user.uid } };
  } catch (error) {
    return { ok: false, error: messageFor(error) };
  }
}

export async function requestPasswordReset(email: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isCollegeEmail(email) && !isApprovedDemoFacultyEmail(email)) return collegeEmailError();
  try {
    await sendPasswordResetEmail(auth, email.trim().toLowerCase());
    return { ok: true };
  } catch (error) {
    return { ok: false, error: messageFor(error) };
  }
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export async function changeFirebasePassword(currentPassword: string, newPassword: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = auth.currentUser;
  if (!user?.email) return { ok: false, error: 'Your sign-in session has expired. Please sign in again.' };
  const passwordError = validatePasswordStrength(newPassword);
  if (passwordError) return { ok: false, error: passwordError };
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
    await updatePassword(user, newPassword);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: messageFor(error) };
  }
}
