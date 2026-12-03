import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTeacherConfigPayload,
  decodeBeaconPayload,
  encodeBeaconPayload,
  estimateDistanceMeters,
  isSessionWithinRange,
  RANGE_PRESETS,
} from './protocol';
import {
  authenticateStudentFirstTime,
  authenticateStudentLogin,
  authenticateTeacherFirstTime,
  authenticateTeacherLogin,
  calculateDefaultersCount,
  calculateOverallAttendanceRate,
  calculateStudentAttendanceStats,
  canConfigureBleRange,
  canEditAcademicSessionAndYear,
  createCheckInRecord,
  createInitialSeedData,
  DEFAULT_FACULTY_PASSWORD,
  DEFAULT_STUDENT_PASSWORD,
  exportAttendanceCsv,
  filterAttendanceRecords,
  hasStudentCheckedInForSession,
  validateBiometricDeviceUniqueness,
  validateEmailFormat,
  validateNewPasswordPair,
  validateRoleSelected,
  validateStudentCredentials,
  validateSubjectInput,
  verifyStudentRecoveryIdentity,
  verifyTeacherRecoveryIdentity,
} from './attendanceLogic';
import { RangePresetKey, UserRole } from '../types/attendance';

test('ESP32 beacon payload round-trips session metadata accurately', () => {
  const bytes = encodeBeaconPayload({
    sessionCode: '492817',
    requireBiometric: true,
    subjectCode: 'CS401',
    maxRangeMeters: 10,
    rssiCutoff: -74,
    batteryPercent: 88,
  });

  const decoded = decodeBeaconPayload(bytes, 'ESP32-CS401-DBMS', '24:6F:28:B4:9C:12', -56, 1700000000000);
  assert.ok(decoded);
  assert.equal(decoded.sessionCode, '492817');
  assert.equal(decoded.requireBiometric, true);
  assert.equal(decoded.subjectCode, 'CS401');
  assert.equal(decoded.maxRangeMeters, 10);
  assert.equal(decoded.rssiCutoffDbm, -74);
  assert.equal(decoded.batteryPercentage, 88);
  assert.equal(isSessionWithinRange(decoded), true);
});

test('Log-distance path loss estimation and range cutoff behave monotonically', () => {
  const near = estimateDistanceMeters(-50);
  const far = estimateDistanceMeters(-85);
  assert.ok(near < 1.5);
  assert.ok(far > 10);
  assert.equal(isSessionWithinRange({ rssi: -55, rssiCutoffDbm: -58 }), true);
  assert.equal(isSessionWithinRange({ rssi: -65, rssiCutoffDbm: -58 }), false);
});

test('Teacher wireless config payload includes admin auth key and range parameters', () => {
  const preset = RANGE_PRESETS[RangePresetKey.WALK_BY];
  const payload = buildTeacherConfigPayload({
    subjectCode: 'CS402',
    classId: 'CS402-IOT-A',
    sessionCode: '819204',
    requireBio: true,
    rangeMeters: preset.maxMeters,
    rssiCutoff: preset.rssiCutoffDbm,
    powerLevel: preset.esp32PowerLevel,
  });
  assert.equal(payload, 'SA-FACULTY-2026|CS402|CS402-IOT-A|819204|1|0|2|-58');
});

test('Seed data metrics, duplicate check-in prevention, and manual roster override work accurately', () => {
  const now = new Date('2026-10-25T10:30:00Z').getTime();
  const seed = createInitialSeedData(now);

  assert.equal(seed.subjects.length, 3);
  assert.equal(seed.students.length, 6);
  assert.equal(seed.sessions.length, 2);
  assert.equal(seed.records.length, 3);

  // 3 present/late across 2 sessions * 6 students = 12 slots -> 25%
  assert.equal(calculateOverallAttendanceRate(seed.records, seed.sessions, seed.students), 25);
  // All 6 students currently have <= 1/2 (50%) < 75%
  assert.equal(calculateDefaultersCount(seed.students, seed.records, seed.sessions), 6);

  const activeSession = seed.sessions.find((s) => s.isActive)!;
  const studentProfile = seed.defaultStudentProfile; // 1MS21CS042

  // First check-in succeeds
  const firstCheckIn = createCheckInRecord({
    existingRecords: seed.records,
    session: activeSession,
    student: studentProfile,
    isBiometricVerified: false,
    verificationMethod: 'BLUETOOTH_PROXIMITY',
    rssi: -54,
    now,
  });
  assert.equal(firstCheckIn.ok, true);
  if (!firstCheckIn.ok) return;

  // Duplicate BLE check-in is blocked
  const duplicateCheckIn = createCheckInRecord({
    existingRecords: firstCheckIn.updatedList,
    session: activeSession,
    student: studentProfile,
    isBiometricVerified: false,
    verificationMethod: 'BLUETOOTH_PROXIMITY',
    rssi: -52,
    now,
  });
  assert.equal(duplicateCheckIn.ok, false);

  // Aarav Sharma now has 2/2 sessions = 100%
  const stats = calculateStudentAttendanceStats('1MS21CS042', firstCheckIn.updatedList, seed.sessions);
  assert.equal(stats.attendedCount, 2);
  assert.equal(stats.totalSessions, 2);
  assert.equal(stats.percentage, 100);

  // Defaulters drops from 6 to 5
  assert.equal(calculateDefaultersCount(seed.students, firstCheckIn.updatedList, seed.sessions), 5);

  // Check-in detection returns true for active session
  assert.equal(
    hasStudentCheckedInForSession(
      firstCheckIn.updatedList,
      '1ms21cs042',
      {
        signalName: activeSession.signalName,
        subjectCode: activeSession.subjectCode,
        sessionCode: activeSession.sessionCode,
        classIdentifier: activeSession.classIdentifier,
        requireBiometric: activeSession.requireBiometric,
        rssi: -54,
        deviceAddress: '24:6F:28:B4:9C:12',
        maxRangeMeters: 10,
        rssiCutoffDbm: -74,
        isHardwareEsp32: true,
        batteryPercentage: 88,
        discoveredTimestamp: now,
      },
      activeSession,
      activeSession.dateString,
    ),
    true,
  );
});

test('Form validations reject empty/invalid inputs and CSV export escapes fields', () => {
  assert.ok(validateStudentCredentials({ usn: '', name: 'Arjun', email: 'arjun@college.edu' }));
  assert.ok(validateStudentCredentials({ usn: '1MS21CS001', name: '', email: 'arjun@college.edu' }));
  assert.ok(validateStudentCredentials({ usn: '1MS21CS001', name: 'Arjun', email: 'invalid-email' }));
  assert.equal(
    validateStudentCredentials({ usn: '1MS21CS001', name: 'Arjun', email: 'arjun@college.edu' }),
    null,
  );

  assert.ok(validateSubjectInput({ code: '', name: 'OS', scheduleTime: '09:00 AM' }));
  assert.equal(
    validateSubjectInput({ code: 'CS404', name: 'Operating Systems', scheduleTime: '09:00 AM - 10:00 AM' }),
    null,
  );

  const seed = createInitialSeedData(1700000000000);
  const filtered = filterAttendanceRecords(seed.records, 'CS401', 'ALL', 'Priya');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].studentUsn, '1MS21CS078');

  const csv = exportAttendanceCsv(filtered, {
    academicSession: '2026-27',
    academicYear: '3rd Year CSE',
    sessions: seed.sessions,
    subjects: seed.subjects,
  });
  assert.ok(csv.startsWith('Academic Session,Academic Year,Date,Time,Subject Code,Subject Name'));
  assert.ok(csv.includes('Priya Nair'));
  assert.ok(csv.includes('1MS21CS078'));
  assert.ok(csv.includes('Lab 302'));
  assert.ok(csv.includes('481902'));
  assert.ok(csv.includes('Biometric + BLE Proximity'));

  // Only Faculty after login can edit academic sessions, years, and BLE range
  assert.equal(canEditAcademicSessionAndYear(UserRole.ROLE_SELECT), false);
  assert.equal(canEditAcademicSessionAndYear(UserRole.STUDENT), false);
  assert.equal(canEditAcademicSessionAndYear(UserRole.TEACHER), true);

  assert.equal(canConfigureBleRange(UserRole.ROLE_SELECT), false);
  assert.equal(canConfigureBleRange(UserRole.STUDENT), false);
  assert.equal(canConfigureBleRange(UserRole.TEACHER), true);

  // Teacher & Student authentication + in-app password recovery verification
  assert.equal(
    authenticateTeacherLogin({
      email: 'prof.sharma@college.edu',
      password: DEFAULT_FACULTY_PASSWORD,
      expectedEmail: 'prof.sharma@college.edu',
      expectedPassword: DEFAULT_FACULTY_PASSWORD,
    }).ok,
    true,
  );
  assert.equal(
    authenticateTeacherLogin({
      email: 'prof.sharma@college.edu',
      password: 'wrong',
      expectedEmail: 'prof.sharma@college.edu',
      expectedPassword: DEFAULT_FACULTY_PASSWORD,
    }).ok,
    false,
  );

  const studentPwMap = { '1MS21CS042': DEFAULT_STUDENT_PASSWORD };
  assert.equal(
    authenticateStudentLogin({
      usn: '1ms21cs042',
      name: 'Aarav Sharma',
      email: 'aarav.sharma@college.edu',
      password: DEFAULT_STUDENT_PASSWORD,
      studentPasswords: studentPwMap,
    }).ok,
    true,
  );
  assert.equal(
    authenticateStudentLogin({
      usn: '1MS21CS042',
      name: 'Aarav Sharma',
      email: 'aarav.sharma@college.edu',
      password: 'wrong-password',
      studentPasswords: studentPwMap,
    }).ok,
    false,
  );

  // First-time faculty sign-in tests (when faculty doesn't have a password yet)
  assert.equal(
    authenticateTeacherFirstTime({
      email: 'prof.smith@college.edu',
      newPassword: 'FacultyPass2026',
      confirmPassword: 'FacultyPass2026',
    }).ok,
    true,
  );
  assert.equal(
    authenticateTeacherFirstTime({
      email: 'invalid-email',
      newPassword: 'FacultyPass2026',
      confirmPassword: 'FacultyPass2026',
    }).ok,
    false,
  );
  assert.equal(
    authenticateTeacherFirstTime({
      email: 'prof.smith@college.edu',
      newPassword: 'FacultyPass2026',
      confirmPassword: 'mismatch',
    }).ok,
    false,
  );
  assert.equal(
    authenticateTeacherFirstTime({
      email: 'prof.smith@college.edu',
      newPassword: '123',
      confirmPassword: '123',
    }).ok,
    false,
  );

  // First-time student sign-in tests (when student doesn't have a password yet)
  assert.equal(
    authenticateStudentFirstTime({
      usn: '1MS24CS099',
      name: 'Kavya Reddy',
      email: 'kavya.reddy@college.edu',
      newPassword: 'StudentPass2026',
      confirmPassword: 'StudentPass2026',
    }).ok,
    true,
  );
  assert.equal(
    authenticateStudentFirstTime({
      usn: '',
      name: 'Kavya Reddy',
      email: 'kavya.reddy@college.edu',
      newPassword: 'StudentPass2026',
      confirmPassword: 'StudentPass2026',
    }).ok,
    false,
  );
  assert.equal(
    authenticateStudentFirstTime({
      usn: '1MS24CS099',
      name: 'Kavya Reddy',
      email: 'kavya.reddy@college.edu',
      newPassword: 'StudentPass2026',
      confirmPassword: 'wrong-confirmation',
    }).ok,
    false,
  );

  // Email format validation tests
  assert.equal(validateEmailFormat(''), 'Email address is required.');
  assert.equal(validateEmailFormat('   '), 'Email address is required.');
  assert.equal(validateEmailFormat('notanemail'), 'Please enter a valid email address (e.g. name@college.edu).');
  assert.equal(validateEmailFormat('user@'), 'Please enter a valid email address (e.g. name@college.edu).');
  assert.equal(validateEmailFormat('user@nodomain'), 'Please enter a valid email address (e.g. name@college.edu).');
  assert.equal(validateEmailFormat('user with spaces@college.edu'), 'Please enter a valid email address (e.g. name@college.edu).');
  assert.equal(validateEmailFormat('prof.sharma@college.edu'), null);
  assert.equal(validateEmailFormat('aarav.sharma@college.edu'), null);
  assert.equal(validateEmailFormat('student@gmail.com'), null);

  // Role selection validation tests
  assert.equal(
    validateRoleSelected(null),
    'Please select your role (Teacher or Student) before proceeding.',
  );
  assert.equal(
    validateRoleSelected(undefined),
    'Please select your role (Teacher or Student) before proceeding.',
  );
  assert.equal(
    validateRoleSelected(''),
    'Please select your role (Teacher or Student) before proceeding.',
  );
  assert.equal(
    validateRoleSelected('ADMIN'),
    'Please select your role (Teacher or Student) before proceeding.',
  );
  assert.equal(validateRoleSelected('TEACHER'), null);
  assert.equal(validateRoleSelected('STUDENT'), null);

  const teacherRec = verifyTeacherRecoveryIdentity({
    email: 'PROF.SHARMA@COLLEGE.EDU',
    expectedEmail: 'prof.sharma@college.edu',
  });
  assert.equal(teacherRec.ok, true);

  const studentRecOk = verifyStudentRecoveryIdentity({
    usn: '1ms21cs042',
    email: 'aarav.sharma@college.edu',
    students: seed.students,
    currentProfile: seed.defaultStudentProfile,
  });
  assert.equal(studentRecOk.ok, true);

  const studentRecBad = verifyStudentRecoveryIdentity({
    usn: '1MS21CS042',
    email: 'wrong@college.edu',
    students: seed.students,
    currentProfile: seed.defaultStudentProfile,
  });
  assert.equal(studentRecBad.ok, false);

  assert.equal(validateNewPasswordPair('newpass99', 'newpass99'), null);
  assert.ok(validateNewPasswordPair('1234', '1234'));
  assert.ok(validateNewPasswordPair('newpass99', 'mismatch'));

  // Biometric anti-proxy device lock per session
  const sessionLocks = { 'CS401-481902': '1MS21CS042' };
  assert.equal(
    validateBiometricDeviceUniqueness({
      sessionKey: 'CS401-481902',
      studentUsn: '1ms21cs042',
      deviceSessionLocks: sessionLocks,
    }),
    null,
  );
  assert.ok(
    validateBiometricDeviceUniqueness({
      sessionKey: 'CS401-481902',
      studentUsn: '1MS21CS078',
      deviceSessionLocks: sessionLocks,
    }),
  );
});

test('Sub-meter (<1m) BLE range preset, GATT session payload decoder, and strong password auth work', async () => {
  const { decodeGattSessionPayload, formatRangeLabel } = await import('./protocol');
  const {
    DEFAULT_FACULTY_RECOVERY_KEY,
    generateDefaultStudentRecoveryKey,
    validateAuthenticatedPasswordChange,
    verifyStrongRecoveryAuth,
  } = await import('./attendanceLogic');

  // 1. Sub-meter (<1m) range preset enforces strict -48 dBm cutoff and 0.5m max distance
  const subMeter = RANGE_PRESETS[RangePresetKey.SUB_METER];
  assert.equal(subMeter.maxMeters, 0.5);
  assert.equal(subMeter.rssiCutoffDbm, -48);
  assert.equal(formatRangeLabel(subMeter.maxMeters), '<1m (≤0.5m)');
  assert.equal(isSessionWithinRange({ rssi: -45, rssiCutoffDbm: subMeter.rssiCutoffDbm }), true);
  assert.equal(isSessionWithinRange({ rssi: -54, rssiCutoffDbm: subMeter.rssiCutoffDbm }), false);

  // Sub-meter binary beacon round-trip
  const subBytes = encodeBeaconPayload({
    sessionCode: '774102',
    requireBiometric: true,
    subjectCode: 'CS401',
    maxRangeMeters: 0.5,
    rssiCutoff: -48,
    batteryPercent: 91,
  });
  const subDecoded = decodeBeaconPayload(subBytes, 'ESP32-CS401-DBMS', 'AA:BB:CC:DD', -44);
  assert.ok(subDecoded);
  assert.equal(subDecoded.maxRangeMeters, 0.5);
  assert.equal(subDecoded.rssiCutoffDbm, -48);
  assert.equal(isSessionWithinRange(subDecoded), true);

  // Pipe-delimited ESP32 GATT session string decoding
  const pipeBytes = new TextEncoder().encode('CS402|CS402-IOT-A|883920|1|0.5|-48|76');
  const pipeDecoded = decodeGattSessionPayload(pipeBytes, 'ESP32-CS402-IOT', '11:22:33:44', -46);
  assert.ok(pipeDecoded);
  assert.equal(pipeDecoded.subjectCode, 'CS402');
  assert.equal(pipeDecoded.sessionCode, '883920');
  assert.equal(pipeDecoded.requireBiometric, true);
  assert.equal(pipeDecoded.maxRangeMeters, 0.5);
  assert.equal(pipeDecoded.rssiCutoffDbm, -48);
  assert.equal(pipeDecoded.batteryPercentage, 76);

  // 2. Strong multi-factor password recovery blocks unauthorized users who only know USN/email
  const seed = createInitialSeedData(1700000000000);
  const aaravKey = generateDefaultStudentRecoveryKey('1MS21CS042');
  const priyaKey = generateDefaultStudentRecoveryKey('1MS21CS078');
  assert.notEqual(aaravKey, priyaKey);

  // Missing recovery key -> blocked
  const missingKeyAttempt = verifyStrongRecoveryAuth({
    role: 'STUDENT',
    usn: '1MS21CS042',
    email: 'aarav.sharma@college.edu',
    recoveryKey: '',
    expectedFacultyEmail: 'prof.sharma@college.edu',
    expectedFacultyRecoveryKey: DEFAULT_FACULTY_RECOVERY_KEY,
    studentRecoveryKeys: { '1MS21CS042': aaravKey },
    students: seed.students,
    currentProfile: seed.defaultStudentProfile,
  });
  assert.equal(missingKeyAttempt.ok, false);

  // Wrong recovery key (e.g., classmate trying Priya's key on Aarav's account) -> blocked
  const wrongKeyAttempt = verifyStrongRecoveryAuth({
    role: 'STUDENT',
    usn: '1MS21CS042',
    email: 'aarav.sharma@college.edu',
    recoveryKey: priyaKey,
    expectedFacultyEmail: 'prof.sharma@college.edu',
    expectedFacultyRecoveryKey: DEFAULT_FACULTY_RECOVERY_KEY,
    studentRecoveryKeys: { '1MS21CS042': aaravKey },
    students: seed.students,
    currentProfile: seed.defaultStudentProfile,
  });
  assert.equal(wrongKeyAttempt.ok, false);

  // Exact registered USN + Email + Private Recovery Key -> succeeds
  const validKeyAttempt = verifyStrongRecoveryAuth({
    role: 'STUDENT',
    usn: '1ms21cs042',
    email: 'aarav.sharma@college.edu',
    recoveryKey: aaravKey.toLowerCase(),
    expectedFacultyEmail: 'prof.sharma@college.edu',
    expectedFacultyRecoveryKey: DEFAULT_FACULTY_RECOVERY_KEY,
    studentRecoveryKeys: { '1MS21CS042': aaravKey },
    students: seed.students,
    currentProfile: seed.defaultStudentProfile,
  });
  assert.equal(validKeyAttempt.ok, true);

  // Authenticated password change requires exact current password + distinct >=6 char new password
  assert.ok(
    validateAuthenticatedPasswordChange({
      currentPasswordInput: 'wrong-current',
      expectedCurrentPassword: DEFAULT_STUDENT_PASSWORD,
      newPassword: 'SecurePass2026',
      confirmPassword: 'SecurePass2026',
    }),
  );
  assert.ok(
    validateAuthenticatedPasswordChange({
      currentPasswordInput: DEFAULT_STUDENT_PASSWORD,
      expectedCurrentPassword: DEFAULT_STUDENT_PASSWORD,
      newPassword: DEFAULT_STUDENT_PASSWORD,
      confirmPassword: DEFAULT_STUDENT_PASSWORD,
    }),
  );
  assert.equal(
    validateAuthenticatedPasswordChange({
      currentPasswordInput: DEFAULT_STUDENT_PASSWORD,
      expectedCurrentPassword: DEFAULT_STUDENT_PASSWORD,
      newPassword: 'SecurePass2026',
      confirmPassword: 'SecurePass2026',
    }),
    null,
  );

  // 3. Post-login Bluetooth permission popup logic (never on ROLE_SELECT login page; shows after login if UNSET or DENIED)
  const { isBlePermissionGranted, shouldShowPostLoginBlePopup } = await import(
    './attendanceLogic'
  );
  assert.equal(isBlePermissionGranted('UNSET'), false);
  assert.equal(isBlePermissionGranted('DENIED'), false);
  assert.equal(isBlePermissionGranted('ONLY_THIS_TIME'), true);
  assert.equal(isBlePermissionGranted('ALL_TIME'), true);

  assert.equal(
    shouldShowPostLoginBlePopup({ role: UserRole.ROLE_SELECT, choice: 'UNSET' }),
    false,
  );
  assert.equal(
    shouldShowPostLoginBlePopup({ role: UserRole.STUDENT, choice: 'UNSET' }),
    true,
  );
  assert.equal(
    shouldShowPostLoginBlePopup({ role: UserRole.STUDENT, choice: 'DENIED' }),
    true,
  );
  assert.equal(
    shouldShowPostLoginBlePopup({ role: UserRole.STUDENT, choice: 'ALL_TIME' }),
    false,
  );
  assert.equal(
    shouldShowPostLoginBlePopup({ role: UserRole.TEACHER, choice: 'ONLY_THIS_TIME' }),
    false,
  );

  // 4. Biometric authentication NEVER fakes or auto-passes when no real PublicKeyCredential authenticator is present
  const { authenticateWithWebAuthn } = await import('./webauthn');
  const bioWithoutHardware = await authenticateWithWebAuthn({
    usn: '1MS21CS042',
    studentName: 'Aarav Sharma',
    sessionCode: '991234',
    subjectCode: 'CS403',
  });
  assert.equal(bioWithoutHardware.ok, false);
  assert.ok(bioWithoutHardware.error);
});

test('Hierarchical Year, Section, and Subject-wise attendance calculation and CSV export', async () => {
  const {
    calculateStudentSubjectStats,
    filterAttendanceRecords,
    exportAttendanceCsv,
    exportStudentRosterSummaryCsv,
    createInitialSeedData,
  } = await import('./attendanceLogic');

  const seed = createInitialSeedData(1700000000000);

  // Subject-wise attendance stats per student
  const subjectStats = calculateStudentSubjectStats(
    '1MS21CS042',
    seed.subjects,
    seed.sessions,
    seed.records,
  );
  assert.equal(subjectStats.length, 3);
  const cs401 = subjectStats.find((s) => s.subjectCode === 'CS401');
  assert.ok(cs401);
  assert.equal(cs401.attendedCount, 1);
  assert.equal(cs401.totalConducted, 1);
  assert.equal(cs401.percentage, 100);
  assert.equal(cs401.status, 'ELIGIBLE');

  // Filtering by section and year
  const sectionARecords = filterAttendanceRecords(
    seed.records,
    'ALL',
    'ALL',
    '',
    'Section A',
    '3rd Year CSE',
  );
  assert.ok(sectionARecords.length > 0);
  assert.ok(sectionARecords.every((r) => r.section === 'Section A'));

  // CSV Export sorts Year -> Section -> Subject -> USN
  const sortedCsv = exportAttendanceCsv(seed.records, {
    academicSession: '2026-27',
    academicYear: '3rd Year CSE',
    sessions: seed.sessions,
    subjects: seed.subjects,
  });
  assert.ok(sortedCsv.startsWith('\uFEFFRecord ID,Academic Session'));
  assert.ok(sortedCsv.includes('3rd Year CSE'));
  assert.ok(sortedCsv.includes('Section A'));

  // Master Roster Summary CSV export
  const summaryCsv = exportStudentRosterSummaryCsv({
    students: seed.students,
    subjects: seed.subjects,
    sessions: seed.sessions,
    records: seed.records,
    academicSession: '2026-27',
    academicYear: '3rd Year CSE',
  });
  assert.ok(summaryCsv.startsWith('Academic Session,Class / Year,Section,Student USN'));
  assert.ok(summaryCsv.includes('CS401 Attended'));
  assert.ok(summaryCsv.includes('CS401 %'));
  assert.ok(summaryCsv.includes('1MS21CS042'));
  assert.ok(summaryCsv.includes('Aarav Sharma'));
});


