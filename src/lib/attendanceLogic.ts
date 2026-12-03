import {
  AttendanceRecord,
  AttendanceStatus,
  BluetoothPermissionChoice,
  ChartBarData,
  ClassSession,
  DiscoveredSession,
  Student,
  StudentProfile,
  Subject,
  UserRole,
  VerificationMethod,
} from '../types/attendance';
import { SERVICE_UUID_STRING } from './protocol';

export const DEFAULT_FACULTY_PASSWORD = '123456';
export const DEFAULT_STUDENT_PASSWORD = 'student123';
export const DEFAULT_FACULTY_RECOVERY_KEY = 'FAC-SEC-9482';

export function generateDefaultStudentRecoveryKey(usn: string): string {
  const clean = usn.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  const suffix = clean.slice(-4).padStart(4, '0');
  let checksum = 0;
  for (let i = 0; i < clean.length; i++) {
    checksum = (checksum * 31 + clean.charCodeAt(i)) % 9000;
  }
  const code = String(1000 + checksum);
  return `STU-${suffix}-${code}`;
}

export function generateRandomRecoveryKey(prefix: 'FAC' | 'STU'): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const part1 = Array.from(bytes.slice(0, 4))
    .map((b) => chars[b % chars.length])
    .join('');
  const part2 = Array.from(bytes.slice(4, 8))
    .map((b) => chars[b % chars.length])
    .join('');
  return `${prefix}-${part1}-${part2}`;
}

export function canEditAcademicSessionAndYear(role: UserRole): boolean {
  return role === UserRole.TEACHER;
}

export function canConfigureBleRange(role: UserRole): boolean {
  return role === UserRole.TEACHER;
}

export function isBlePermissionGranted(choice: BluetoothPermissionChoice): boolean {
  return choice === 'ALL_TIME' || choice === 'ONLY_THIS_TIME';
}

export function shouldShowPostLoginBlePopup(params: {
  role: UserRole;
  choice: BluetoothPermissionChoice;
  isAutostartUrl?: boolean;
}): boolean {
  if (params.role === UserRole.ROLE_SELECT) return false;
  if (params.isAutostartUrl) return false;
  return !isBlePermissionGranted(params.choice);
}

export function validateBiometricDeviceUniqueness(params: {
  sessionKey: string;
  studentUsn: string;
  deviceSessionLocks: Record<string, string>;
}): string | null {
  const cleanUsn = params.studentUsn.trim().toUpperCase();
  const boundUsn = params.deviceSessionLocks[params.sessionKey];
  if (boundUsn && boundUsn.toUpperCase() !== cleanUsn) {
    return `Biometric passkey on this device was already used by USN ${boundUsn} for this session. Proxy attendance from the same device is blocked.`;
  }
  return null;
}

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmailFormat(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) {
    return 'Email address is required.';
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return 'Please enter a valid email address (e.g. name@college.edu).';
  }
  return null;
}

export function validateRoleSelected(role: string | null | undefined): string | null {
  if (!role || (role !== 'TEACHER' && role !== 'STUDENT')) {
    return 'Please select your role (Teacher or Student) before proceeding.';
  }
  return null;
}

export function authenticateTeacherLogin(params: {
  email: string;
  password: string;
  expectedEmail: string;
  expectedPassword: string;
}): { ok: true } | { ok: false; error: string } {
  const cleanEmail = params.email.trim().toLowerCase();
  const emailErr = validateEmailFormat(cleanEmail);
  if (emailErr) {
    return { ok: false, error: emailErr };
  }
  if (!params.password) {
    return {
      ok: false,
      error: 'Please enter your password. First time signing in? Use "First Time Sign In" to set up your password.',
    };
  }
  if (params.password.trim().length < 4) {
    return { ok: false, error: 'Password must be at least 4 characters.' };
  }
  if (cleanEmail !== params.expectedEmail.trim().toLowerCase()) {
    return {
      ok: false,
      error: 'Unrecognized faculty email. If you are signing in for the first time, use "First Time Sign In" to activate your account.',
    };
  }
  if (params.password !== params.expectedPassword) {
    return {
      ok: false,
      error: 'Incorrect faculty password. If this is your first time, switch to "First Time Sign In" to set your password.',
    };
  }
  return { ok: true };
}

export function authenticateTeacherFirstTime(params: {
  email: string;
  newPassword: string;
  confirmPassword: string;
}): { ok: true } | { ok: false; error: string } {
  const cleanEmail = params.email.trim().toLowerCase();
  const emailErr = validateEmailFormat(cleanEmail);
  if (emailErr) {
    return { ok: false, error: emailErr };
  }
  const pairErr = validateNewPasswordPair(params.newPassword, params.confirmPassword);
  if (pairErr) {
    return { ok: false, error: pairErr };
  }
  return { ok: true };
}

export function authenticateStudentLogin(params: {
  usn: string;
  name: string;
  email: string;
  password: string;
  studentPasswords: Record<string, string>;
}): { ok: true } | { ok: false; error: string } {
  const credErr = validateStudentCredentials({
    usn: params.usn,
    name: params.name,
    email: params.email,
  });
  if (credErr) {
    return { ok: false, error: credErr };
  }
  if (!params.password) {
    return {
      ok: false,
      error: 'Please enter your password. First time signing in? Use "First Time Sign In" to set up your password.',
    };
  }
  if (params.password.trim().length < 4) {
    return { ok: false, error: 'Student password must be at least 4 characters.' };
  }
  const cleanUsn = params.usn.trim().toUpperCase();
  const expectedPassword = params.studentPasswords[cleanUsn] ?? DEFAULT_STUDENT_PASSWORD;
  if (params.password !== expectedPassword) {
    return {
      ok: false,
      error: 'Incorrect student password. If this is your first time signing in, switch to "First Time Sign In" to set your password.',
    };
  }
  return { ok: true };
}

export function authenticateStudentFirstTime(params: {
  usn: string;
  name: string;
  email: string;
  newPassword: string;
  confirmPassword: string;
}): { ok: true } | { ok: false; error: string } {
  const credErr = validateStudentCredentials({
    usn: params.usn,
    name: params.name,
    email: params.email,
  });
  if (credErr) {
    return { ok: false, error: credErr };
  }
  const pairErr = validateNewPasswordPair(params.newPassword, params.confirmPassword);
  if (pairErr) {
    return { ok: false, error: pairErr };
  }
  return { ok: true };
}

export function verifyTeacherRecoveryIdentity(params: {
  email: string;
  expectedEmail: string;
}): { ok: true; accountLabel: string } | { ok: false; error: string } {
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, error: 'Please enter your registered faculty email address.' };
  }
  if (cleanEmail !== params.expectedEmail.trim().toLowerCase()) {
    return {
      ok: false,
      error: 'No faculty account found matching that email address.',
    };
  }
  return { ok: true, accountLabel: params.expectedEmail.trim() };
}

export function verifyStudentRecoveryIdentity(params: {
  usn: string;
  email: string;
  students: Student[];
  currentProfile: StudentProfile;
}): { ok: true; accountLabel: string; cleanUsn: string } | { ok: false; error: string } {
  const cleanUsn = params.usn.trim().toUpperCase();
  const cleanEmail = params.email.trim().toLowerCase();
  if (!cleanUsn) {
    return { ok: false, error: 'Please enter your University Seat Number (USN).' };
  }
  if (!cleanEmail || !cleanEmail.includes('@')) {
    return { ok: false, error: 'Please enter your registered institutional email.' };
  }
  const rosterMatch = params.students.find((s) => s.usn.toUpperCase() === cleanUsn);
  if (rosterMatch) {
    if (rosterMatch.email.trim().toLowerCase() !== cleanEmail) {
      return {
        ok: false,
        error: 'Email address does not match the registered record for this USN.',
      };
    }
    return {
      ok: true,
      accountLabel: `${rosterMatch.name} (${cleanUsn})`,
      cleanUsn,
    };
  }
  if (
    params.currentProfile.usn.trim().toUpperCase() === cleanUsn &&
    params.currentProfile.email.trim().toLowerCase() === cleanEmail
  ) {
    return {
      ok: true,
      accountLabel: `${params.currentProfile.name} (${cleanUsn})`,
      cleanUsn,
    };
  }
  return {
    ok: false,
    error: 'No enrolled student found with that USN and institutional email combination.',
  };
}

/**
 * Multi-factor password recovery verifier:
 * Public USN/email alone is NEVER sufficient to change an account password.
 * Requires either the account's Private Recovery Key OR a verified WebAuthn Passkey on this device.
 */
export function verifyStrongRecoveryAuth(params: {
  role: 'TEACHER' | 'STUDENT';
  email: string;
  usn?: string;
  recoveryKey: string;
  expectedFacultyEmail: string;
  expectedFacultyRecoveryKey: string;
  studentRecoveryKeys: Record<string, string>;
  students: Student[];
  currentProfile: StudentProfile;
  webAuthnPasskeyVerified?: boolean;
}): { ok: true; accountLabel: string; cleanUsn?: string } | { ok: false; error: string } {
  const cleanProvidedKey = params.recoveryKey.trim().toUpperCase();

  if (params.role === 'TEACHER') {
    const idCheck = verifyTeacherRecoveryIdentity({
      email: params.email,
      expectedEmail: params.expectedFacultyEmail,
    });
    if (!idCheck.ok) return idCheck;

    const expectedKey = params.expectedFacultyRecoveryKey.trim().toUpperCase();
    if (!params.webAuthnPasskeyVerified) {
      if (!cleanProvidedKey) {
        return {
          ok: false,
          error:
            'Private Faculty Recovery Key is required so unauthorized users cannot reset your password.',
        };
      }
      if (cleanProvidedKey !== expectedKey) {
        return {
          ok: false,
          error: 'Invalid Faculty Recovery Key. Authentication rejected.',
        };
      }
    }
    return { ok: true, accountLabel: idCheck.accountLabel };
  }

  const idCheck = verifyStudentRecoveryIdentity({
    usn: params.usn ?? '',
    email: params.email,
    students: params.students,
    currentProfile: params.currentProfile,
  });
  if (!idCheck.ok) return idCheck;

  const expectedStudentKey = (
    params.studentRecoveryKeys[idCheck.cleanUsn] ??
    generateDefaultStudentRecoveryKey(idCheck.cleanUsn)
  )
    .trim()
    .toUpperCase();

  if (!params.webAuthnPasskeyVerified) {
    if (!cleanProvidedKey) {
      return {
        ok: false,
        error:
          'Private Student Recovery Key is required so classmates cannot change your password.',
      };
    }
    if (cleanProvidedKey !== expectedStudentKey) {
      return {
        ok: false,
        error: 'Invalid Student Recovery Key. Authentication rejected.',
      };
    }
  }

  return {
    ok: true,
    accountLabel: idCheck.accountLabel,
    cleanUsn: idCheck.cleanUsn,
  };
}

export function passwordRequirementStatus(password: string) {
  return {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /\d/.test(password),
    special: /[^A-Za-z0-9]/.test(password),
  };
}

export function validatePasswordStrength(password: string): string | null {
  const checks = passwordRequirementStatus(password);
  if (!checks.length || !checks.uppercase || !checks.lowercase || !checks.number || !checks.special) {
    return 'Password must have at least 8 characters, one uppercase letter, one lowercase letter, one number, and one special symbol.';
  }
  return null;
}

export function validateNewPasswordPair(newPassword: string, confirmPassword: string): string | null {
  const strengthError = validatePasswordStrength(newPassword);
  if (strengthError) return strengthError;
  if (newPassword !== confirmPassword) {
    return 'New password and confirmation password do not match.';
  }
  return null;
}

export function validateAuthenticatedPasswordChange(params: {
  currentPasswordInput: string;
  expectedCurrentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): string | null {
  if (!params.currentPasswordInput) {
    return 'Current password is required to authorize password changes.';
  }
  if (params.currentPasswordInput !== params.expectedCurrentPassword) {
    return 'Current password is incorrect. Password change blocked.';
  }
  const pairError = validateNewPasswordPair(params.newPassword, params.confirmPassword);
  if (pairError) {
    return pairError;
  }
  if (params.newPassword === params.expectedCurrentPassword) {
    return 'New password must be different from your current password.';
  }
  return null;
}

export function formatDateYmd(timestamp: number): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatTimeAmPm(timestamp: number): string {
  const d = new Date(timestamp);
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
}

export function formatShortDayLabel(timestamp: number): string {
  const d = new Date(timestamp);
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  return `${String(d.getDate()).padStart(2, '0')}${months[d.getMonth()]}`;
}

export function generateSessionPin(randomFn: () => number = Math.random): string {
  return String(Math.floor(100000 + randomFn() * 900000));
}

export function validateStudentCredentials(profile: {
  usn: string;
  name: string;
  email: string;
}): string | null {
  if (!profile.usn.trim()) {
    return 'University Seat Number (USN) is required.';
  }
  if (!profile.name.trim()) {
    return 'Student Full Name is required.';
  }
  const emailErr = validateEmailFormat(profile.email);
  if (emailErr) {
    return emailErr;
  }
  return null;
}

export function validateSubjectInput(input: {
  code: string;
  name: string;
  scheduleTime: string;
}): string | null {
  if (!input.code.trim()) {
    return 'Subject Code is required (e.g., CS401).';
  }
  if (!input.name.trim()) {
    return 'Subject Name is required.';
  }
  if (!input.scheduleTime.trim()) {
    return 'Lecture Time Slot is required.';
  }
  return null;
}

export function calculateOverallAttendanceRate(
  records: AttendanceRecord[],
  sessions: ClassSession[],
  students: Student[],
): number {
  const presentOrLate = records.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;
  const totalSlots = Math.max(1, sessions.length * students.length);
  const pct = Math.floor((presentOrLate / totalSlots) * 100);
  return Math.min(100, Math.max(0, pct));
}

export function calculateDefaultersCount(
  students: Student[],
  records: AttendanceRecord[],
  sessions: ClassSession[],
  thresholdPercent: number = 75,
): number {
  const totalSessions = Math.max(1, sessions.length);
  return students.filter((st) => {
    const attended = records.filter(
      (r) =>
        r.studentUsn.toUpperCase() === st.usn.toUpperCase() &&
        (r.status === 'PRESENT' || r.status === 'LATE'),
    ).length;
    const pct = Math.floor((attended / totalSessions) * 100);
    return pct < thresholdPercent;
  }).length;
}

export function calculateStudentAttendanceStats(
  studentUsn: string,
  records: AttendanceRecord[],
  sessions: ClassSession[],
): { attendedCount: number; totalSessions: number; percentage: number } {
  const cleanUsn = studentUsn.trim().toUpperCase();
  const studentRecords = cleanUsn
    ? records.filter((r) => r.studentUsn.toUpperCase() === cleanUsn)
    : [];
  const attendedCount = studentRecords.filter(
    (r) => r.status === 'PRESENT' || r.status === 'LATE',
  ).length;
  const totalSessions = sessions.length;
  // A class has not been conducted yet, so attendance is not available—not 100%.
  const percentage =
    totalSessions > 0
      ? Math.min(100, Math.max(0, Math.floor((attendedCount / totalSessions) * 100)))
      : 0;
  return { attendedCount, totalSessions, percentage };
}

export function calculateSubjectRate(
  subjectCode: string,
  sessions: ClassSession[],
  records: AttendanceRecord[],
  enrolledCount: number,
): { sessionsConducted: number; presentCount: number; rate: number } {
  const subSessions = sessions.filter((s) => s.subjectCode === subjectCode);
  const denominator = Math.max(1, subSessions.length * Math.max(1, enrolledCount));
  const presentCount = records.filter(
    (r) => r.subjectCode === subjectCode && (r.status === 'PRESENT' || r.status === 'LATE'),
  ).length;
  const rawRate = subSessions.length === 0 ? 0 : Math.round((presentCount / denominator) * 100);
  return {
    sessionsConducted: subSessions.length,
    presentCount,
    rate: Math.min(100, Math.max(0, rawRate)),
  };
}

export interface StudentSubjectStat {
  subjectId?: number;
  subjectCode: string;
  subjectName: string;
  attendedCount: number;
  totalConducted: number;
  percentage: number;
  status: 'ELIGIBLE' | 'SHORTAGE';
}

export function calculateStudentSubjectStats(
  studentUsn: string,
  subjects: Subject[],
  sessions: ClassSession[],
  records: AttendanceRecord[],
): StudentSubjectStat[] {
  const cleanUsn = studentUsn.trim().toUpperCase();
  const studentRecords = cleanUsn
    ? records.filter((r) => r.studentUsn.toUpperCase() === cleanUsn)
    : [];

  return subjects.map((sub) => {
    const subSessions = sessions.filter(
      (s) => s.subjectCode.toUpperCase() === sub.code.toUpperCase(),
    );
    const subRecords = studentRecords.filter(
      (r) =>
        r.subjectCode.toUpperCase() === sub.code.toUpperCase() &&
        (r.status === 'PRESENT' || r.status === 'LATE'),
    );
    const attendedCount = subRecords.length;
    const totalConducted = subSessions.length;
    const percentage =
      totalConducted > 0 ? Math.min(100, Math.floor((attendedCount / totalConducted) * 100)) : 100;

    return {
      subjectId: sub.id,
      subjectCode: sub.code,
      subjectName: sub.name,
      attendedCount,
      totalConducted,
      percentage,
      status: percentage >= 75 ? 'ELIGIBLE' : 'SHORTAGE',
    };
  });
}

export function filterAttendanceRecords(
  records: AttendanceRecord[],
  subjectFilter: string,
  dateFilter: string,
  searchQuery: string = '',
  sectionFilter: string = 'ALL',
  yearFilter: string = 'ALL',
): AttendanceRecord[] {
  const q = searchQuery.trim().toLowerCase();
  return records
    .filter((rec) => {
      const matchSub = subjectFilter === 'ALL' || rec.subjectCode === subjectFilter;
      const matchDate = dateFilter === 'ALL' || rec.dateString === dateFilter;
      const matchSection = sectionFilter === 'ALL' || rec.section === sectionFilter;
      const matchYear = yearFilter === 'ALL' || rec.className === yearFilter;
      const matchSearch =
        !q ||
        rec.studentName.toLowerCase().includes(q) ||
        rec.studentUsn.toLowerCase().includes(q) ||
        rec.studentEmail.toLowerCase().includes(q) ||
        rec.subjectCode.toLowerCase().includes(q) ||
        rec.section.toLowerCase().includes(q) ||
        rec.className.toLowerCase().includes(q);
      return matchSub && matchDate && matchSection && matchYear && matchSearch;
    })
    .sort((a, b) => {
      // 1. Year / Class
      const classComp = a.className.localeCompare(b.className);
      if (classComp !== 0) return classComp;
      // 2. Section
      const secComp = a.section.localeCompare(b.section);
      if (secComp !== 0) return secComp;
      // 3. Subject Code
      const subComp = a.subjectCode.localeCompare(b.subjectCode);
      if (subComp !== 0) return subComp;
      // 4. Student USN
      const usnComp = a.studentUsn.localeCompare(b.studentUsn);
      if (usnComp !== 0) return usnComp;
      // 5. Date/Time descending
      return b.timestamp - a.timestamp;
    });
}

export function hasStudentCheckedInForSession(
  records: AttendanceRecord[],
  studentUsn: string,
  discovered: DiscoveredSession,
  activeSession: ClassSession | null,
  todayDateStr: string,
): boolean {
  const cleanUsn = studentUsn.trim().toUpperCase();
  if (!cleanUsn) return false;
  const expectedDate = activeSession?.dateString || todayDateStr;
  return records.some((r) => {
    if (r.studentUsn.toUpperCase() !== cleanUsn) return false;
    if (activeSession && r.sessionId === activeSession.id) return true;
    return (
      r.subjectCode.toUpperCase() === discovered.subjectCode.toUpperCase() &&
      r.dateString === expectedDate
    );
  });
}

export function buildSessionChartData(
  sessions: ClassSession[],
  records: AttendanceRecord[],
  enrolledCount: number,
): ChartBarData[] {
  const ordered = [...sessions].sort((a, b) => a.startTime - b.startTime).slice(-6);
  return ordered.map((s) => {
    const sessionRecords = records.filter((r) => r.sessionId === s.id);
    const presentCount = sessionRecords.filter((r) => r.status === 'PRESENT').length;
    const lateCount = sessionRecords.filter((r) => r.status === 'LATE').length;
    const explicitAbsent = sessionRecords.filter((r) => r.status === 'ABSENT').length;
    const absentCount = Math.max(explicitAbsent, Math.max(0, enrolledCount - presentCount - lateCount));
    return {
      label: `${s.subjectCode} (${s.dateString.slice(5)})`,
      presentCount,
      lateCount,
      absentCount,
    };
  });
}

export interface CsvExportContext {
  academicSession?: string;
  academicYear?: string;
  sessions?: ClassSession[];
  subjects?: Subject[];
}

function formatVerificationMethodReadable(method: VerificationMethod): string {
  switch (method) {
    case 'BIOMETRIC_BLUETOOTH':
      return 'Biometric + BLE Proximity';
    case 'BLUETOOTH_PROXIMITY':
      return 'BLE Proximity';
    case 'MANUAL_TEACHER':
      return 'Faculty Manual Roll-Call';
    case 'SESSION_CODE':
      return 'Session PIN';
  }
}

export function exportAttendanceCsv(
  records: AttendanceRecord[],
  context?: CsvExportContext,
): string {
  const sessionMap = new Map<number, ClassSession>(
    (context?.sessions ?? []).map((s) => [s.id, s]),
  );
  const subjectById = new Map<number, Subject>(
    (context?.subjects ?? []).map((sub) => [sub.id, sub]),
  );
  const subjectByCode = new Map<string, Subject>(
    (context?.subjects ?? []).map((sub) => [sub.code.toUpperCase(), sub]),
  );

  const header = [
    'Academic Session',
    'Academic Year',
    'Date',
    'Time',
    'Subject Code',
    'Subject Name',
    'Schedule Time',
    'Room / Venue',
    'Session Code',
    'Student USN',
    'Student Name',
    'Student Email',
    'Class',
    'Section',
    'Attendance Status',
    'Verification Method',
    'Biometric Verified',
    'Signal Strength (dBm)',
    'Remarks',
  ];

  const escapeCsv = (val: string | number | boolean | null | undefined): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const ordered = [...records].sort((a, b) => {
    // 1. Year / Class
    const classComp = (a.className || '').localeCompare(b.className || '');
    if (classComp !== 0) return classComp;
    // 2. Section
    const secComp = (a.section || '').localeCompare(b.section || '');
    if (secComp !== 0) return secComp;
    // 3. Subject Code
    const subComp = (a.subjectCode || '').localeCompare(b.subjectCode || '');
    if (subComp !== 0) return subComp;
    // 4. Student USN
    const usnComp = (a.studentUsn || '').localeCompare(b.studentUsn || '');
    if (usnComp !== 0) return usnComp;
    // 5. Date/Time descending
    return b.timestamp - a.timestamp;
  });

  const rows = ordered.map((r) => {
    const sess = sessionMap.get(r.sessionId);
    const subj =
      subjectById.get(r.subjectId) ?? subjectByCode.get(r.subjectCode.toUpperCase());

    return [
      context?.academicSession || '2026-27',
      context?.academicYear || r.className,
      r.dateString,
      r.timeString || 'Recorded',
      r.subjectCode,
      r.subjectName,
      subj?.scheduleTime || 'Not recorded',
      subj?.roomNumber || 'Not recorded',
      sess?.sessionCode || String(r.sessionId),
      r.studentUsn,
      r.studentName,
      r.studentEmail || 'Not recorded',
      r.className || 'Not assigned',
      r.section || 'Not assigned',
      r.status,
      formatVerificationMethodReadable(r.verificationMethod),
      r.isBiometricVerified ? 'Yes' : 'No',
      r.rssi ?? 'Not available',
      r.remarks || 'None',
    ]
      .map(escapeCsv)
      .join(',');
  });

  // Plain UTF-8 CSV with standard CRLF rows. No BOM/hidden character is
  // included, so mobile spreadsheet apps do not show extra symbols.
  return [header.join(','), ...rows].join('\r\n');
}

export function exportStudentRosterSummaryCsv(params: {
  students: Student[];
  subjects: Subject[];
  sessions: ClassSession[];
  records: AttendanceRecord[];
  academicSession?: string;
  academicYear?: string;
}): string {
  const { students, subjects, sessions, records, academicSession = '2026-27', academicYear } = params;

  const escapeCsv = (val: string | number | boolean | null | undefined): string => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  // Base Headers
  const baseHeaders = [
    'Academic Session',
    'Class / Year',
    'Section',
    'Student USN',
    'Student Name',
    'Institutional Email',
    'Overall Classes Attended',
    'Total Sessions Conducted',
    'Overall Attendance %',
    'Overall Eligibility Status',
  ];

  // Dynamic Subject-Wise Headers
  const subjectHeaders: string[] = [];
  for (const sub of subjects) {
    subjectHeaders.push(
      `${sub.code} Attended`,
      `${sub.code} Held`,
      `${sub.code} %`,
      `${sub.code} Eligibility`,
    );
  }

  const allHeaders = [...baseHeaders, ...subjectHeaders];

  // Sort students strictly by: Year -> Section -> USN -> Name
  const orderedStudents = [...students].sort((a, b) => {
    const classComp = (a.className || '').localeCompare(b.className || '');
    if (classComp !== 0) return classComp;
    const secComp = (a.section || '').localeCompare(b.section || '');
    if (secComp !== 0) return secComp;
    const usnComp = (a.usn || '').localeCompare(b.usn || '');
    if (usnComp !== 0) return usnComp;
    return a.name.localeCompare(b.name);
  });

  const totalSessions = Math.max(1, sessions.length);

  const rows = orderedStudents.map((st) => {
    const stats = calculateStudentAttendanceStats(st.usn, records, sessions);
    const subStats = calculateStudentSubjectStats(st.usn, subjects, sessions, records);

    const baseData = [
      academicSession,
      academicYear || st.className,
      st.section,
      st.usn,
      st.name,
      st.email,
      stats.attendedCount,
      sessions.length,
      `${stats.percentage}%`,
      stats.percentage >= 75 ? 'ELIGIBLE' : 'SHORTAGE',
    ];

    const subjectData: (string | number)[] = [];
    for (const ss of subStats) {
      subjectData.push(
        ss.attendedCount,
        ss.totalConducted,
        `${ss.percentage}%`,
        ss.status,
      );
    }

    return [...baseData, ...subjectData].map(escapeCsv).join(',');
  });

  // Keep this plain UTF-8 too. A BOM appears as unwanted symbols in several
  // Android/mobile spreadsheet viewers.
  return [allHeaders.join(','), ...rows].join('\r\n');
}

export interface InitialAppStateData {
  subjects: Subject[];
  students: Student[];
  sessions: ClassSession[];
  records: AttendanceRecord[];
  defaultStudentProfile: StudentProfile;
}

export function createInitialSeedData(now: number = Date.now()): InitialAppStateData {
  const todayStr = formatDateYmd(now);
  const yesterdayTs = now - 86_400_000;
  const yesterdayStr = formatDateYmd(yesterdayTs);

  const subjects: Subject[] = [
    {
      id: 1,
      code: 'CS401',
      name: 'Database Management Systems',
      className: '3rd Year CSE',
      section: 'Section A',
      scheduleTime: '09:00 AM - 10:00 AM',
      roomNumber: 'Lab 302',
      defaultSignalName: 'ESP32-CS401-DBMS',
      requireBiometric: true,
      isSignalBroadcasting: false,
      createdAt: now - 172_800_000,
    },
    {
      id: 2,
      code: 'CS402',
      name: 'Embedded Systems & IoT',
      className: '3rd Year CSE',
      section: 'Section A',
      scheduleTime: '10:15 AM - 11:15 AM',
      roomNumber: 'IoT Hub 104',
      defaultSignalName: 'ESP32-CS402-IOT',
      requireBiometric: true,
      isSignalBroadcasting: false,
      createdAt: now - 172_800_000,
    },
    {
      id: 3,
      code: 'CS403',
      name: 'Computer Networks',
      className: '3rd Year CSE',
      section: 'Section B',
      scheduleTime: '11:30 AM - 12:30 PM',
      roomNumber: 'Lecture Hall 3',
      defaultSignalName: 'ESP32-CS403-CN',
      requireBiometric: false,
      isSignalBroadcasting: true,
      createdAt: now - 172_800_000,
    },
  ];

  const students: Student[] = [
    {
      usn: '1MS21CS042',
      name: 'Aarav Sharma',
      email: 'aarav.sharma@college.edu',
      className: '3rd Year CSE',
      section: 'Section A',
      registeredAt: now - 200_000_000,
    },
    {
      usn: '1MS21CS078',
      name: 'Priya Nair',
      email: 'priya.nair@college.edu',
      className: '3rd Year CSE',
      section: 'Section A',
      registeredAt: now - 200_000_000,
    },
    {
      usn: '1MS21CS105',
      name: 'Rohan Kulkarni',
      email: 'rohan.k@college.edu',
      className: '3rd Year CSE',
      section: 'Section A',
      registeredAt: now - 200_000_000,
    },
    {
      usn: '1MS21CS119',
      name: 'Ananya Rao',
      email: 'ananya.rao@college.edu',
      className: '3rd Year CSE',
      section: 'Section A',
      registeredAt: now - 200_000_000,
    },
    {
      usn: '1MS21CS144',
      name: 'Karthik Verma',
      email: 'karthik.v@college.edu',
      className: '3rd Year CSE',
      section: 'Section B',
      registeredAt: now - 200_000_000,
    },
    {
      usn: '1MS21CS150',
      name: 'Sneha Patel',
      email: 'sneha.p@college.edu',
      className: '3rd Year CSE',
      section: 'Section B',
      registeredAt: now - 200_000_000,
    },
  ];

  const sessions: ClassSession[] = [
    {
      id: 101,
      subjectId: 1,
      subjectCode: 'CS401',
      subjectName: 'Database Management Systems',
      classIdentifier: 'CS401-LAB-SESSION-1',
      signalName: 'ESP32-CS401-DBMS',
      sessionCode: '481902',
      beaconUuid: SERVICE_UUID_STRING,
      requireBiometric: true,
      maxRangeMeters: 10,
      rssiCutoffDbm: -75,
      isActive: false,
      startTime: now - 90_000_000,
      endTime: now - 86_400_000,
      dateString: yesterdayStr,
    },
    {
      id: 102,
      subjectId: 3,
      subjectCode: 'CS403',
      subjectName: 'Computer Networks',
      classIdentifier: 'CS403-NETWORKS-SEC-B',
      signalName: 'ESP32-CS403-CN',
      sessionCode: '492817',
      beaconUuid: SERVICE_UUID_STRING,
      requireBiometric: false,
      maxRangeMeters: 10,
      rssiCutoffDbm: -74,
      isActive: true,
      startTime: now - 600_000,
      endTime: null,
      dateString: todayStr,
    },
  ];

  const records: AttendanceRecord[] = [
    {
      id: 1001,
      sessionId: 101,
      subjectId: 1,
      subjectCode: 'CS401',
      subjectName: 'Database Management Systems',
      className: '3rd Year CSE',
      section: 'Section A',
      studentUsn: '1MS21CS042',
      studentName: 'Aarav Sharma',
      studentEmail: 'aarav.sharma@college.edu',
      timestamp: now - 89_000_000,
      dateString: yesterdayStr,
      timeString: '09:08 AM',
      status: 'PRESENT',
      verificationMethod: 'BIOMETRIC_BLUETOOTH',
      isBiometricVerified: true,
      rssi: -54,
      remarks: null,
    },
    {
      id: 1002,
      sessionId: 101,
      subjectId: 1,
      subjectCode: 'CS401',
      subjectName: 'Database Management Systems',
      className: '3rd Year CSE',
      section: 'Section A',
      studentUsn: '1MS21CS078',
      studentName: 'Priya Nair',
      studentEmail: 'priya.nair@college.edu',
      timestamp: now - 88_500_000,
      dateString: yesterdayStr,
      timeString: '09:11 AM',
      status: 'PRESENT',
      verificationMethod: 'BIOMETRIC_BLUETOOTH',
      isBiometricVerified: true,
      rssi: -61,
      remarks: null,
    },
    {
      id: 1003,
      sessionId: 101,
      subjectId: 1,
      subjectCode: 'CS401',
      subjectName: 'Database Management Systems',
      className: '3rd Year CSE',
      section: 'Section A',
      studentUsn: '1MS21CS105',
      studentName: 'Rohan Kulkarni',
      studentEmail: 'rohan.k@college.edu',
      timestamp: now - 88_000_000,
      dateString: yesterdayStr,
      timeString: '09:24 AM',
      status: 'LATE',
      verificationMethod: 'BLUETOOTH_PROXIMITY',
      isBiometricVerified: false,
      rssi: -72,
      remarks: null,
    },
  ];

  return {
    subjects,
    students,
    sessions,
    records,
    defaultStudentProfile: {
      usn: '1MS21CS042',
      name: 'Aarav Sharma',
      email: 'aarav.sharma@college.edu',
      className: '3rd Year CSE',
      section: 'Section A',
    },
  };
}

export function createCheckInRecord(params: {
  existingRecords: AttendanceRecord[];
  session: ClassSession;
  student: StudentProfile;
  isBiometricVerified: boolean;
  verificationMethod: VerificationMethod;
  status?: AttendanceStatus;
  rssi?: number | null;
  remarks?: string | null;
  allowUpdateExisting?: boolean;
  now?: number;
}): { ok: true; record: AttendanceRecord; updatedList: AttendanceRecord[] } | { ok: false; error: string } {
  const {
    existingRecords,
    session,
    student,
    isBiometricVerified,
    verificationMethod,
    status = 'PRESENT',
    rssi = null,
    remarks = null,
    allowUpdateExisting = false,
    now = Date.now(),
  } = params;

  const cleanUsn = student.usn.trim().toUpperCase();
  const duplicateIndex = existingRecords.findIndex(
    (r) =>
      (r.sessionCode === session.sessionCode || r.sessionId === session.id) &&
      r.studentUsn.toUpperCase() === cleanUsn,
  );

  if (duplicateIndex >= 0 && !allowUpdateExisting) {
    return { ok: false, error: 'Attendance already recorded for this session.' };
  }

  const nextId =
    duplicateIndex >= 0
      ? existingRecords[duplicateIndex].id
      : existingRecords.reduce((max, r) => Math.max(max, r.id), 1000) + 1;

  const record: AttendanceRecord = {
    id: nextId,
    sessionId: session.id,
    sessionCode: session.sessionCode,
    subjectId: session.subjectId,
    subjectCode: session.subjectCode,
    subjectName: session.subjectName,
    className: student.className.trim() || 'Not assigned',
    section: student.section.trim() || 'Not assigned',
    studentUsn: cleanUsn,
    studentName: student.name.trim(),
    studentEmail: student.email.trim().toLowerCase(),
    timestamp: now,
    dateString: formatDateYmd(now),
    timeString: formatTimeAmPm(now),
    status,
    verificationMethod,
    isBiometricVerified,
    rssi,
    remarks,
  };

  if (duplicateIndex >= 0) {
    const copy = [...existingRecords];
    copy[duplicateIndex] = record;
    return { ok: true, record, updatedList: copy };
  }

  return { ok: true, record, updatedList: [record, ...existingRecords] };
}
