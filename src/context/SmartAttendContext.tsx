import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AttendanceRecord,
  AttendanceStatus,
  BluetoothPermissionChoice,
  ClassSession,
  DiscoveredSession,
  Esp32HubState,
  RangePresetKey,
  Student,
  StudentProfile,
  Subject,
  UserRole,
  VerificationMethod,
} from '../types/attendance';
import {
  canConfigureBleRange,
  canEditAcademicSessionAndYear,
  createCheckInRecord,
  DEFAULT_STUDENT_PASSWORD,
  formatDateYmd,
  formatShortDayLabel,
  generateDefaultStudentRecoveryKey,
  generateRandomRecoveryKey,
  generateSessionPin,
  isBlePermissionGranted,
  shouldShowPostLoginBlePopup,
  validateAuthenticatedPasswordChange,
  validateNewPasswordPair,
  verifyStrongRecoveryAuth,
} from '../lib/attendanceLogic';
import {
  autoConnectAuthorizedStudentBleHub,
  connectFacultyEsp32Gatt,
  connectStudentClassroomHubGatt,
  disconnectFacultyEsp32Gatt,
  disconnectStudentClassroomHubGatt,
  HardwarePermissionsStatus,
  probeHardwarePermissions,
  requestNativeHardwarePermissions,
  requestNativeBluetoothEnabled,
  scanNativeLektiomHubs,
  isNativeLektiomApp,
  setNativeFacultyHubAddress,
  setNativeStudentHubAddress,
  stopNativeFacultyBroadcast,
  writeFacultyConfigToConnectedHub,
  writeStudentCheckinToConnectedHub,
} from '../lib/bleHardware';
import { formatRangeLabel, isSessionWithinRange, RANGE_PRESETS, SERVICE_UUID_STRING } from '../lib/protocol';
import { claimHubLock, releaseHubLock } from '../lib/hubLock';
import { closeLiveSession, getLiveSessionDetails, publishLiveSession, submitLiveCheckin, subscribeLiveCheckins } from '../lib/liveAttendanceSync';
import { useOnlineStatus } from '../lib/networkStatus';
import {
  deleteAttendanceRecordFromFirestore,
  deleteStudentFromFirestore,
  deleteManagedStudent,
  deleteSubjectFromFirestore,
  saveAcademicSettingsToFirestore,
  saveAttendanceRecordToFirestore,
  saveSessionToFirestore,
  saveStudentToFirestore,
  saveManagedStudent,
  saveSubjectToFirestore,
  subscribeAcademicSettings,
  subscribeRecords,
  subscribeSessions,
  subscribeStudents,
  subscribeManagedStudent,
  subscribeSubjects,
} from '../lib/firestoreSync';
import { changeFirebasePassword, createAccount, signInAccount, signOutAccount } from '../lib/accountAuth';
import { auth } from '../lib/firebase';

const STORAGE_KEY = 'smartattend_web_state_v1';
const BLE_PERM_ALL_TIME_KEY = 'smartattend_ble_perm_all_time_v1';
const BLE_PERM_SESSION_KEY = 'smartattend_ble_perm_session_v1';

// The ESP32 broadcasts one compact class identifier.  Keep the separator out
// of normal user input and decode it at check-in, so a faculty-selected subject
// assigns its class/year and section to a student's first real attendance.
function encodeSessionClassAssignment(className: string, section: string): string {
  return `${className.trim() || 'Not assigned'}~${section.trim() || 'Not assigned'}`;
}

function decodeSessionClassAssignment(value: string): { className: string; section: string } | null {
  const divider = value.indexOf('~');
  if (divider <= 0) return null;
  const className = value.slice(0, divider).trim();
  const section = value.slice(divider + 1).trim();
  return className && section ? { className, section } : null;
}

type PendingBleAction = 'STUDENT_MANUAL_SCAN' | 'FACULTY_CONNECT' | null;

interface PersistedState {
  role: UserRole;
  academicSession: string;
  academicYear: string;
  facultyEmail: string;
  facultyPassword: string;
  facultyRecoveryKey: string;
  studentPasswords: Record<string, string>;
  studentRecoveryKeys: Record<string, string>;
  studentProfile: StudentProfile;
  subjects: Subject[];
  students: Student[];
  sessions: ClassSession[];
  records: AttendanceRecord[];
  esp32Hub: Esp32HubState;
}

interface SmartAttendContextValue {
  role: UserRole;
  academicSession: string;
  academicYear: string;
  facultyEmail: string;
  studentProfile: StudentProfile;
  subjects: Subject[];
  students: Student[];
  sessions: ClassSession[];
  activeSession: ClassSession | null;
  records: AttendanceRecord[];
  esp32Hub: Esp32HubState;
  discoveredSessions: DiscoveredSession[];
  isScanning: boolean;
  studentBleStatus: string | null;
  bleIframeBlocked: boolean;
  hardwarePermissions: HardwarePermissionsStatus;
  blePermission: BluetoothPermissionChoice;
  isBlePermissionAllowed: boolean;
  isBlePermissionModalOpen: boolean;
  isSyncing: boolean;
  notification: string | null;

  refreshHardwarePermissions: () => Promise<HardwarePermissionsStatus>;
  openBlePermissionModal: (pendingAction?: PendingBleAction) => void;
  closeBlePermissionModal: () => void;
  setBlePermissionChoice: (choice: 'ALL_TIME' | 'ONLY_THIS_TIME' | 'DENIED') => void;

  selectRole: (newRole: UserRole, emailOverride?: string) => void;
  logout: () => void;
  loginTeacher: (email: string, password: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  firstTimeLoginTeacher: (params: {
    email: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  loginStudent: (params: {
    usn: string;
    name: string;
    email: string;
    password: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  firstTimeLoginStudent: (params: {
    usn: string;
    name: string;
    email: string;
    className?: string;
    section?: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<{ ok: true } | { ok: false; error: string }>;
  verifyRecoveryAccount: (params: {
    role: 'TEACHER' | 'STUDENT';
    email: string;
    usn?: string;
    recoveryKey: string;
    webAuthnPasskeyVerified?: boolean;
  }) => { ok: true; accountLabel: string } | { ok: false; error: string };
  resetAccountPassword: (params: {
    role: 'TEACHER' | 'STUDENT';
    email: string;
    usn?: string;
    recoveryKey: string;
    webAuthnPasskeyVerified?: boolean;
    newPassword: string;
    confirmPassword: string;
  }) => { ok: true; message: string } | { ok: false; error: string };
  changeAuthenticatedPassword: (params: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<{ ok: true; message: string } | { ok: false; error: string }>;
  revealAuthenticatedRecoveryKey: (
    currentPassword: string,
  ) => { ok: true; recoveryKey: string } | { ok: false; error: string };
  rotateAuthenticatedRecoveryKey: (
    currentPassword: string,
  ) => { ok: true; recoveryKey: string; message: string } | { ok: false; error: string };

  updateAcademicSession: (newSession: string, newYear?: string) => void;
  saveStudentProfile: (profile: StudentProfile, options?: { silent?: boolean }) => void;
  enrollNewStudent: (profile: StudentProfile) => void;
  updateEnrolledStudent: (student: Student) => void;
  deleteEnrolledStudent: (student: Student) => void;

  createSubject: (input: Omit<Subject, 'id' | 'createdAt' | 'isSignalBroadcasting'>) => void;
  updateSubject: (updated: Subject) => void;
  deleteSubject: (subjectId: number) => void;
  toggleSubjectSignal: (subject: Subject) => void;

  startClassSession: (params: {
    subject: Subject;
    classIdentifier: string;
    signalName: string;
    requireBiometric: boolean;
  }) => void;
  stopActiveSession: () => void;
  updateActiveSession: (updated: ClassSession) => void;

  connectPocketEsp32: (options?: { acceptAllDevices?: boolean }) => Promise<{
    ok: boolean;
    message: string;
  }>;
  disconnectPocketEsp32: () => void;
  applyEsp32RangePreset: (presetKey: RangePresetKey) => void;

  manualStudentBleScan: () => Promise<{
    ok: boolean;
    message: string;
  }>;

  recordStudentAttendance: (params: {
    session: DiscoveredSession;
    isBiometricVerified: boolean;
    verificationMethod: VerificationMethod;
  }) => Promise<{ ok: boolean; message: string }>;

  manualAttendanceEntry: (params: {
    session: ClassSession;
    student: StudentProfile;
    status: AttendanceStatus;
    remarks: string | null;
  }) => { ok: boolean; message: string };

  quickMarkStudentAttendance: (
    session: ClassSession,
    student: Student,
    status: AttendanceStatus,
  ) => void;
  deleteAttendanceRecord: (recordId: number) => void;
  syncCloudState: () => Promise<void>;
  showNotification: (msg: string) => void;
  clearNotification: () => void;
}

const SmartAttendContext = createContext<SmartAttendContextValue | null>(null);

function isAutostartFromUrl(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

function getInitialRoleFromUrl(storedRole: UserRole): UserRole {
  if (typeof window === 'undefined') return storedRole;
  const params = new URLSearchParams(window.location.search);
  const roleParam = params.get('role')?.toUpperCase();
  if (roleParam === 'TEACHER') return UserRole.TEACHER;
  if (roleParam === 'STUDENT') return UserRole.STUDENT;
  if (params.get('autostart') === '1') {
    return storedRole === UserRole.ROLE_SELECT ? UserRole.TEACHER : storedRole;
  }
  return storedRole;
}

function loadInitialBlePermission(): BluetoothPermissionChoice {
  if (typeof window === 'undefined') return 'UNSET';
  if (isAutostartFromUrl()) return 'ALL_TIME';
  try {
    if (window.localStorage.getItem(BLE_PERM_ALL_TIME_KEY) === 'ALL_TIME') {
      return 'ALL_TIME';
    }
    const sessionVal = window.sessionStorage.getItem(BLE_PERM_SESSION_KEY);
    if (sessionVal === 'ONLY_THIS_TIME') return 'ONLY_THIS_TIME';
    if (sessionVal === 'DENIED') return 'DENIED';
  } catch {
    // Ignore storage restrictions
  }
  return 'UNSET';
}

function loadInitialState(): PersistedState {
  const defaultHub: Esp32HubState = {
    isConnected: false,
    statusText: 'Disconnected',
    deviceName: '',
    deviceModel: '',
    deviceId: '',
    batteryLevel: null,
    maxRangeMeters: 10,
    rssiCutoffDbm: -74,
    txPowerLevel: 1,
    selectedPreset: RangePresetKey.CLASSROOM,
  };

  const cleanState = (): PersistedState => ({
    role: getInitialRoleFromUrl(UserRole.ROLE_SELECT),
    academicSession: '', academicYear: '', facultyEmail: '',
    // Passwords are deliberately never persisted by Lektiom. Firebase Auth owns them.
    facultyPassword: '', facultyRecoveryKey: '', studentPasswords: {}, studentRecoveryKeys: {},
    studentProfile: { usn: '', name: '', email: '', className: '', section: '' },
    subjects: [], students: [], sessions: [], records: [], esp32Hub: defaultHub,
  });
  if (typeof window === 'undefined') return cleanState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const baseRole = parsed.role ?? UserRole.ROLE_SELECT;
      const savedPreset =
        parsed.esp32Hub?.selectedPreset && RANGE_PRESETS[parsed.esp32Hub.selectedPreset]
          ? parsed.esp32Hub.selectedPreset
          : RangePresetKey.CLASSROOM;
      const presetCfg = RANGE_PRESETS[savedPreset];

      return {
        ...cleanState(),
        role: getInitialRoleFromUrl(baseRole),
        academicSession: parsed.academicSession || '',
        academicYear: parsed.academicYear || '',
        facultyEmail: parsed.facultyEmail || '',
        studentProfile: parsed.studentProfile || { usn: '', name: '', email: '', className: '', section: '' },
        // Keep the last account's locally cached working data.  Firestore is
        // still the cloud source of truth, but this makes a newly-created
        // subject/session visible immediately after an Android app restart,
        // including while Firestore is reconnecting or the phone is offline.
        // Credentials are never restored here.
        subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
        students: Array.isArray(parsed.students) ? parsed.students : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        records: Array.isArray(parsed.records) ? parsed.records : [],
        esp32Hub: {
          ...defaultHub,
          selectedPreset: savedPreset,
          maxRangeMeters: parsed.esp32Hub?.maxRangeMeters ?? presetCfg.maxMeters,
          rssiCutoffDbm: parsed.esp32Hub?.rssiCutoffDbm ?? presetCfg.rssiCutoffDbm,
          txPowerLevel: parsed.esp32Hub?.txPowerLevel ?? presetCfg.esp32PowerLevel,
          isConnected: false,
          batteryLevel: null,
          deviceName: '',
          deviceModel: '',
          deviceId: '',
          statusText: 'Disconnected',
        },
      };
    }
  } catch {
    // Fallback to clean seed state if localStorage is unavailable or malformed
  }

  return cleanState();
}

export function SmartAttendProvider({ children }: { children: React.ReactNode }) {
  const { isOnline } = useOnlineStatus();
  const [state, setState] = useState<PersistedState>(loadInitialState);
  const [blePermission, setBlePermission] = useState<BluetoothPermissionChoice>(
    loadInitialBlePermission,
  );
  const [isBlePermissionModalOpen, setIsBlePermissionModalOpen] = useState<boolean>(() =>
    shouldShowPostLoginBlePopup({
      role: loadInitialState().role,
      choice: loadInitialBlePermission(),
      isAutostartUrl: isAutostartFromUrl(),
    }),
  );
  const pendingBleActionRef = useRef<PendingBleAction>(null);
  const facultyAcceptAllRef = useRef<boolean>(false);

  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [studentBleStatus, setStudentBleStatus] = useState<string | null>(null);
  const [bleIframeBlocked, setBleIframeBlocked] = useState<boolean>(false);
  const [hardwareDiscovered, setHardwareDiscovered] = useState<DiscoveredSession[]>([]);

  const [hardwarePermissions, setHardwarePermissions] = useState<HardwarePermissionsStatus>({
    bluetoothSupported: typeof navigator !== 'undefined' && 'bluetooth' in navigator,
    bluetoothAdapterAvailable: false,
    browserBluetoothPermissionState: 'unknown',
    authorizedBleDevicesCount: 0,
    biometricSupported: typeof window !== 'undefined' && 'PublicKeyCredential' in window,
    biometricPlatformAvailable: false,
    isEmbeddedIframe: false,
    checkedAt: Date.now(),
  });

  const [recoveryLockout, setRecoveryLockout] = useState<{
    failedCount: number;
    lockedUntil: number;
  }>({ failedCount: 0, lockedUntil: 0 });
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [notification, setNotification] = useState<string | null>(null);
  const hasPerformedInitialSync = useRef(false);

  const isBlePermissionAllowed = useMemo(
    () => isBlePermissionGranted(blePermission),
    [blePermission],
  );

  const refreshHardwarePermissions = useCallback(async () => {
    const status = await probeHardwarePermissions();
    setHardwarePermissions(status);
    return status;
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  // Real-time Firestore sync for the signed-in account only. There is no seed
  // upload: a new account begins empty and receives only its own cloud data.
  useEffect(() => {
    if (!auth.currentUser || state.role === UserRole.ROLE_SELECT) return;

    const unsubSubjects = subscribeSubjects((remoteSubjects) => {
      // An empty Firestore snapshot is meaningful: it means the faculty
      // deleted every saved subject.  Keeping the old device cache here made
      // removed subjects appear in manual attendance after they were deleted.
      setState((prev) => ({ ...prev, subjects: remoteSubjects }));
    });

    const unsubSessions = subscribeSessions((remoteSessions) => {
      setState((prev) => ({ ...prev, sessions: remoteSessions }));
    });

    const unsubRecords = subscribeRecords((remoteRecords) => {
      setState((prev) => ({ ...prev, records: remoteRecords }));
    });

    const unsubStudents = subscribeStudents((remoteStudents) => {
      setState((prev) => ({ ...prev, students: remoteStudents }));
    });

    const unsubSettings = subscribeAcademicSettings((settings) => {
      setState((prev) => ({
        ...prev,
        academicSession: settings.academicSession || prev.academicSession,
        academicYear: settings.academicYear || prev.academicYear,
      }));
    });

    return () => {
      unsubSubjects();
      unsubSessions();
      unsubRecords();
      unsubStudents();
      unsubSettings();
    };
  }, [state.role]);

  // A faculty roster assignment is the shared source for a student's displayed
  // class/year and section. It never grants access to that student's password
  // or Firebase account.
  useEffect(() => {
    if (state.role !== UserRole.STUDENT || !state.studentProfile.email.trim()) return;
    return subscribeManagedStudent(state.studentProfile.email, (managed) => {
      if (!managed) return;
      setState((prev) => ({
        ...prev,
        studentProfile: {
          ...prev.studentProfile,
          usn: managed.usn || prev.studentProfile.usn,
          name: managed.name || prev.studentProfile.name,
          className: managed.className || prev.studentProfile.className,
          section: managed.section || prev.studentProfile.section,
        },
      }));
    });
  }, [state.role, state.studentProfile.email]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const next = JSON.parse(e.newValue) as PersistedState;
          setState((prev) => ({
            ...next,
            role: prev.role,
            esp32Hub: prev.esp32Hub,
          }));
        } catch {
          // Ignore malformed external updates
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const showNotification = useCallback((msg: string) => {
    setNotification(msg);
  }, []);

  const clearNotification = useCallback(() => {
    setNotification(null);
  }, []);

  useEffect(() => {
    if (!notification) return;
    const timer = window.setTimeout(() => {
      setNotification(null);
    }, 4200);
    return () => window.clearTimeout(timer);
  }, [notification]);

  const activeSession = useMemo(
    () => state.sessions.find((s) => s.isActive) ?? null,
    [state.sessions],
  );

  // Faculty receives student check-ins directly from the shared live session.
  // This is separate from each account's private historical records collection.
  useEffect(() => {
    if (state.role !== UserRole.TEACHER || !activeSession?.isActive) return;
    return subscribeLiveCheckins(activeSession.sessionCode, (incoming) => {
      // A student device has its own local numeric IDs. Convert every live
      // check-in to this faculty session before saving/counting it. Without
      // this, a valid record can be visible but incorrectly count as 0 here.
      const assignment = decodeSessionClassAssignment(activeSession.classIdentifier);
      const canonical = incoming.map((live) => ({
        ...live,
        id: Math.abs(`${activeSession.sessionCode}|${live.studentUsn.toUpperCase()}`
          .split('')
          .reduce((hash, char) => ((hash * 31 + char.charCodeAt(0)) | 0), 17)),
        sessionId: activeSession.id,
        subjectId: activeSession.subjectId,
        subjectCode: activeSession.subjectCode,
        subjectName: activeSession.subjectName,
        className: activeSession.className || assignment?.className || live.className || 'Not assigned',
        section: activeSession.section || assignment?.section || live.section || 'Not assigned',
      }));
      // Keep a faculty-owned historical copy as well as the live session feed.
      // This makes date filtering and CSV exports available after the session
      // ends or the faculty closes the app.
      for (const live of canonical) {
        void saveAttendanceRecordToFirestore(live);
        const rosterStudent = {
          usn: live.studentUsn,
          name: live.studentName,
          email: live.studentEmail,
          className: live.className || 'Not assigned',
          section: live.section || 'Not assigned',
          registeredAt: live.timestamp,
        };
        void saveStudentToFirestore(rosterStudent);
        // This is the shared profile source used by the matching student
        // account, so first successful attendance assigns both dashboards.
        void saveManagedStudent(rosterStudent);
      }
      setState((prev) => {
        const retained = prev.records.filter((record) =>
          !canonical.some((live) =>
            live.studentUsn === record.studentUsn && live.sessionId === record.sessionId,
          ),
        );
        const roster = [...prev.students];
        for (const live of canonical) {
          const index = roster.findIndex((student) => student.usn.toUpperCase() === live.studentUsn.toUpperCase());
          const nextStudent: Student = {
            usn: live.studentUsn,
            name: live.studentName,
            email: live.studentEmail,
            className: live.className || 'Not assigned',
            section: live.section || 'Not assigned',
            registeredAt: live.timestamp,
          };
          if (index >= 0) roster[index] = { ...roster[index], ...nextStudent };
          else roster.push(nextStudent);
        }
        return { ...prev, records: [...canonical, ...retained], students: roster };
      });
    }, (message) => showNotification(message));
  }, [activeSession?.isActive, activeSession?.sessionCode, state.role, showNotification]);

  // Automatic Real-Time Student Nearby BLE Reconnection when permission is ALLOWED
  // Uses browser-authorized Web Bluetooth devices (navigator.bluetooth.getDevices) — zero fake beacons.
  useEffect(() => {
    if (state.role !== UserRole.STUDENT || !isBlePermissionAllowed) {
      setHardwareDiscovered([]);
      return;
    }

    let cancelled = false;

    const attemptSilentHardwareAutoConnect = () => {
      void autoConnectAuthorizedStudentBleHub({
        activeSession,
        facultyDeviceName: state.esp32Hub.deviceName || undefined,
        fallbackRangeMeters: state.esp32Hub.maxRangeMeters,
        fallbackRssiCutoffDbm: state.esp32Hub.rssiCutoffDbm,
        onSessionUpdated: (updated) => {
          if (!cancelled) {
            setHardwareDiscovered([updated]);
          }
        },
        onDisconnected: () => {
          if (!cancelled) {
            setHardwareDiscovered([]);
            setStudentBleStatus(
              'Classroom BLE beacon disconnected or moved out of Bluetooth radio range.',
            );
          }
        },
      }).then((connected) => {
        if (!cancelled && connected) {
          setBleIframeBlocked(false);
          setHardwareDiscovered([connected]);
          setStudentBleStatus(
            `Automatically connected via Bluetooth GATT to ${connected.signalName} (${connected.rssi} dBm)`,
          );
        }
      });
    };

    attemptSilentHardwareAutoConnect();
    const interval = window.setInterval(attemptSilentHardwareAutoConnect, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [
    activeSession,
    isBlePermissionAllowed,
    state.esp32Hub.deviceName,
    state.esp32Hub.maxRangeMeters,
    state.esp32Hub.rssiCutoffDbm,
    state.role,
  ]);

  // Discovered Nearby Classroom BLE Sessions for Student Dashboard:
  // STRICTLY real hardware sessions from Web Bluetooth GATT / advertisements (never simulated).
  const discoveredSessions = useMemo<DiscoveredSession[]>(() => {
    if (state.role !== UserRole.STUDENT || !isBlePermissionAllowed) {
      return [];
    }

    return hardwareDiscovered.map((hw) => {
      if (
        activeSession &&
        hw.subjectCode.toUpperCase() === activeSession.subjectCode.toUpperCase()
      ) {
        return {
          ...hw,
          maxRangeMeters: activeSession.maxRangeMeters,
          rssiCutoffDbm: activeSession.rssiCutoffDbm,
          requireBiometric: activeSession.requireBiometric,
        };
      }
      return hw;
    });
  }, [activeSession, hardwareDiscovered, isBlePermissionAllowed, state.role]);

  const openBlePermissionModal = useCallback((pendingAction: PendingBleAction = null) => {
    pendingBleActionRef.current = pendingAction;
    setIsBlePermissionModalOpen(true);
  }, []);

  const closeBlePermissionModal = useCallback(() => {
    pendingBleActionRef.current = null;
    setIsBlePermissionModalOpen(false);
  }, []);

  const executeFacultyEsp32Connect = useCallback(
    async (acceptAllDevices?: boolean): Promise<{ ok: boolean; message: string }> => {
      // Installed Android builds must never fall through to Web Bluetooth.
      // Native scanning confirms that the selected ESP32 hub is present.
      if (isNativeLektiomApp()) {
        await requestNativeHardwarePermissions();
        const enabled = await requestNativeBluetoothEnabled();
        if (!enabled) {
          const message = 'Bluetooth is off. Allow Android to turn it on, then connect the ESP32 hub again.';
          showNotification(message);
          return { ok: false, message };
        }
        try {
          const hubs = await scanNativeLektiomHubs(true);
          const hub = hubs[0];
          if (!hub) {
            const message = 'No active attendance signal was found nearby. Try again when a class session is available.';
            showNotification(message);
            return { ok: false, message };
          }
          const lock = await claimHubLock(hub.deviceAddress);
          if (!lock.ok) {
            const message = lock.error ?? 'This ESP32 hub is unavailable.';
            showNotification(message);
            return { ok: false, message };
          }
          setNativeFacultyHubAddress(hub.deviceAddress);
          let didSync = false;
          if (activeSession) {
            didSync = await writeFacultyConfigToConnectedHub({
              subjectCode: activeSession.subjectCode,
              classId: activeSession.classIdentifier,
              sessionCode: activeSession.sessionCode,
              requireBio: activeSession.requireBiometric,
              rangeMeters: state.esp32Hub.maxRangeMeters,
              rssiCutoff: state.esp32Hub.rssiCutoffDbm,
              powerLevel: state.esp32Hub.txPowerLevel,
            });
          }
          setState((prev) => ({
            ...prev,
            esp32Hub: {
              ...prev.esp32Hub, isConnected: true,
              statusText: didSync ? 'Hub connected and live session synced' : 'Hub connected — start a session to sync it',
              deviceName: hub.signalName, deviceModel: 'ESP32 BLE Hub', deviceId: hub.deviceAddress,
              batteryLevel: hub.batteryPercentage,
            },
          }));
          const message = didSync
            ? `ESP32 hub connected and updated with the live ${activeSession?.subjectCode} session.`
            : `ESP32 hub connected: ${hub.signalName}. Start a session to send the live broadcast.`;
          showNotification(message);
          return { ok: true, message };
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unable to scan for the ESP32 hub.';
          showNotification(message);
          return { ok: false, message };
        }
      }
      const res = await connectFacultyEsp32Gatt({
        acceptAllDevices,
        activeSession,
        rangeMeters: state.esp32Hub.maxRangeMeters,
        rssiCutoff: state.esp32Hub.rssiCutoffDbm,
        powerLevel: state.esp32Hub.txPowerLevel,
        onBatteryUpdate: (nextBatt) => {
          setState((prev) =>
            prev.esp32Hub.isConnected
              ? {
                  ...prev,
                  esp32Hub: {
                    ...prev.esp32Hub,
                    batteryLevel: nextBatt,
                  },
                }
              : prev,
          );
        },
        onDisconnected: () => {
          setState((prev) => ({
            ...prev,
            esp32Hub: {
              ...prev.esp32Hub,
              isConnected: false,
              batteryLevel: null,
              deviceName: '',
              deviceModel: '',
              deviceId: '',
              statusText: 'Disconnected',
            },
          }));
          showNotification('ESP32 BLE hub disconnected');
        },
      });

      void refreshHardwarePermissions();

      if (!res.ok) {
        setBleIframeBlocked(Boolean(res.iframeBlocked));
        setState((prev) => ({
          ...prev,
          esp32Hub: {
            ...prev.esp32Hub,
            isConnected: false,
            batteryLevel: null,
            statusText: 'Disconnected',
          },
        }));
        showNotification(res.error);
        return { ok: false, message: res.error };
      }

      setBleIframeBlocked(false);
      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.isActive && res.deviceName
            ? {
                ...s,
                signalName: res.deviceName,
              }
            : s,
        ),
        esp32Hub: {
          ...prev.esp32Hub,
          isConnected: true,
          statusText: res.wroteSessionConfig
            ? `Connected & Synced (${formatRangeLabel(prev.esp32Hub.maxRangeMeters)})`
            : 'Hub connected',
          deviceName: res.deviceName,
          deviceModel: 'ESP32 BLE Hub',
          deviceId: res.deviceId,
          batteryLevel: res.batteryLevel,
        },
      }));
      const battMsg = res.batteryLevel !== null ? ` · Battery ${res.batteryLevel}%` : '';
      const msg = `Connected to ${res.deviceName}${battMsg}`;
      showNotification(msg);
      return { ok: true, message: msg };
    },
    [
      activeSession,
      requestNativeBluetoothEnabled,
      requestNativeHardwarePermissions,
      refreshHardwarePermissions,
      showNotification,
      showNotification,
      state.esp32Hub.maxRangeMeters,
      state.esp32Hub.rssiCutoffDbm,
      state.esp32Hub.txPowerLevel,
    ],
  );

  const executeStudentManualBleScan = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    setIsScanning(true);
    setStudentBleStatus('Opening device Bluetooth scanner for nearby classroom BLE beacons...');

    if (isNativeLektiomApp()) {
      await requestNativeHardwarePermissions();
      const enabled = await requestNativeBluetoothEnabled();
      if (!enabled) {
        setIsScanning(false);
        const message = 'Bluetooth is off. Allow Android to turn it on, then tap Scan again.';
        setStudentBleStatus(message);
        showNotification(message);
        return { ok: false, message };
      }
    }

    // Installed Android app: scan advertisements with Android's native BLE API.
    // Browser Web Bluetooth remains only as the desktop-browser fallback.
    try {
      const nativeSessions = await scanNativeLektiomHubs();
      if (nativeSessions.length > 0) {
        const matching = nativeSessions.find((session) =>
          !activeSession || session.sessionCode === activeSession.sessionCode || session.subjectCode === activeSession.subjectCode,
        ) ?? nativeSessions[0];
        // The ESP32 packet provides physical signal data. The corresponding
        // live Firestore session is the faculty-controlled source for class,
        // section and range policy, so student UI and confirmation use the
        // exact same settings as the faculty dashboard.
        const liveSession = await getLiveSessionDetails(matching.sessionCode);
        const facultyControlledSession: DiscoveredSession = liveSession
          ? {
              ...matching,
              classIdentifier: liveSession.classIdentifier,
              maxRangeMeters: liveSession.maxRangeMeters,
              rssiCutoffDbm: liveSession.rssiCutoffDbm,
              requireBiometric: liveSession.requireBiometric,
            }
          : matching;
        setIsScanning(false);
        setBleIframeBlocked(false);
        setNativeStudentHubAddress(facultyControlledSession.deviceAddress);
        setHardwareDiscovered([facultyControlledSession]);
        const message = `Nearby ESP32 hub detected: ${facultyControlledSession.signalName} (${facultyControlledSession.rssi} dBm)`;
        setStudentBleStatus(message);
        showNotification(message);
        return { ok: true, message };
      }
      if (isNativeLektiomApp()) {
        setIsScanning(false);
        const message = 'No active attendance signal was found nearby. Try again when a class session is available.';
        setStudentBleStatus(message);
        showNotification(message);
        return { ok: false, message };
      }
    } catch (error) {
      setIsScanning(false);
      const message = error instanceof Error ? error.message : 'Unable to scan for nearby ESP32 hubs.';
      setStudentBleStatus(message);
      showNotification(message);
      return { ok: false, message };
    }

    const res = await connectStudentClassroomHubGatt({
      acceptAllDevices: true,
      activeSession,
      facultyDeviceName: state.esp32Hub.deviceName || undefined,
      fallbackRangeMeters: state.esp32Hub.maxRangeMeters,
      fallbackRssiCutoffDbm: state.esp32Hub.rssiCutoffDbm,
      onSessionUpdated: (updatedSession) => {
        setHardwareDiscovered([updatedSession]);
      },
      onDisconnected: () => {
        setHardwareDiscovered([]);
        setStudentBleStatus(
          'Classroom BLE beacon disconnected or moved out of Bluetooth radio range.',
        );
      },
    });

    setIsScanning(false);
    void refreshHardwarePermissions();

    if (res.ok) {
      setBleIframeBlocked(false);
      setHardwareDiscovered([res.session]);
      const msg = `Connected to nearby hub ${res.session.signalName} (${res.session.rssi} dBm)`;
      setStudentBleStatus(msg);
      showNotification(msg);
      return { ok: true, message: msg };
    }

    setBleIframeBlocked(Boolean(res.iframeBlocked));
    setStudentBleStatus(res.error);
    showNotification(res.error);
    return { ok: false, message: res.error };
  }, [
    activeSession,
    refreshHardwarePermissions,
    requestNativeBluetoothEnabled,
    requestNativeHardwarePermissions,
    showNotification,
    state.esp32Hub.deviceName,
    state.esp32Hub.maxRangeMeters,
    state.esp32Hub.rssiCutoffDbm,
  ]);

  const setBlePermissionChoice = useCallback(
    async (choice: 'ALL_TIME' | 'ONLY_THIS_TIME' | 'DENIED') => {
      setBlePermission(choice);
      setIsBlePermissionModalOpen(false);

      try {
        if (choice === 'ALL_TIME') {
          window.localStorage.setItem(BLE_PERM_ALL_TIME_KEY, 'ALL_TIME');
          window.sessionStorage.removeItem(BLE_PERM_SESSION_KEY);
        } else if (choice === 'ONLY_THIS_TIME') {
          window.localStorage.removeItem(BLE_PERM_ALL_TIME_KEY);
          window.sessionStorage.setItem(BLE_PERM_SESSION_KEY, 'ONLY_THIS_TIME');
        } else {
          window.localStorage.removeItem(BLE_PERM_ALL_TIME_KEY);
          window.sessionStorage.setItem(BLE_PERM_SESSION_KEY, 'DENIED');
        }
      } catch {
        // Ignore storage restrictions
      }

      const pending = pendingBleActionRef.current;
      pendingBleActionRef.current = null;

      if (choice === 'DENIED') {
        disconnectStudentClassroomHubGatt();
        disconnectFacultyEsp32Gatt();
        setHardwareDiscovered([]);
        setStudentBleStatus('Bluetooth permission denied. Allow permission to scan or connect.');
        showNotification('Bluetooth permission denied');
        return;
      }

      // The visible choice alone is not a system permission. On Android this
      // invokes the real Nearby Devices permission prompt before any scan.
      await requestNativeHardwarePermissions();
      await refreshHardwarePermissions();

      // Trigger real OS/Browser Web Bluetooth permission & device connection synchronously on this user gesture
      if (state.role === UserRole.TEACHER) {
        if (pending === 'FACULTY_CONNECT' || hardwarePermissions.authorizedBleDevicesCount === 0) {
          void executeFacultyEsp32Connect(facultyAcceptAllRef.current);
          return;
        }
      } else if (state.role === UserRole.STUDENT) {
        if (
          pending === 'STUDENT_MANUAL_SCAN' ||
          hardwarePermissions.authorizedBleDevicesCount === 0
        ) {
          void executeStudentManualBleScan();
          return;
        }
      }

      void refreshHardwarePermissions();
      showNotification(
        choice === 'ALL_TIME'
          ? 'Bluetooth allowed all the time when opened'
          : 'Bluetooth allowed for this session',
      );
    },
    [
      executeFacultyEsp32Connect,
      executeStudentManualBleScan,
      hardwarePermissions.authorizedBleDevicesCount,
      refreshHardwarePermissions,
      showNotification,
      state.role,
    ],
  );

  const selectRole = useCallback((newRole: UserRole, emailOverride?: string) => {
    setState((prev) => ({
      ...prev,
      role: newRole,
      facultyEmail: emailOverride ? emailOverride.trim() : prev.facultyEmail,
    }));
  }, []);

  const logout = useCallback(() => {
    void signOutAccount();
    disconnectFacultyEsp32Gatt();
    disconnectStudentClassroomHubGatt();
    setHardwareDiscovered([]);
    setStudentBleStatus(null);
    setIsBlePermissionModalOpen(false);
    pendingBleActionRef.current = null;
    setNotification(null);

    // Clear ONLY_THIS_TIME or DENIED session permission on logout; keep ALL_TIME intact
    setBlePermission((prev) => {
      if (prev === 'ALL_TIME') return 'ALL_TIME';
      try {
        window.sessionStorage.removeItem(BLE_PERM_SESSION_KEY);
      } catch {
        // Ignore
      }
      return 'UNSET';
    });

    setState((prev) => ({
      ...prev,
      role: UserRole.ROLE_SELECT,
      esp32Hub: {
        ...prev.esp32Hub,
        isConnected: false,
        batteryLevel: null,
        deviceName: '',
        deviceModel: '',
        deviceId: '',
        statusText: 'Disconnected',
      },
    }));
  }, []);

  const loginTeacher = useCallback(
    async (email: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> => {
      const res = await signInAccount(email, password, UserRole.TEACHER);
      if (!res.ok) return res;
      setNotification(null);
      setState((prev) => ({
        ...prev,
        role: UserRole.TEACHER,
        facultyEmail: res.profile.email,
      }));
      if (
        shouldShowPostLoginBlePopup({
          role: UserRole.TEACHER,
          choice: blePermission,
          isAutostartUrl: isAutostartFromUrl(),
        })
      ) {
        pendingBleActionRef.current = null;
        setIsBlePermissionModalOpen(true);
      }
      return { ok: true };
    },
    [blePermission],
  );

  const upsertStudentList = (students: Student[], profile: StudentProfile): Student[] => {
    const cleanUsn = profile.usn.trim().toUpperCase();
    const entry: Student = {
      usn: cleanUsn,
      name: profile.name.trim(),
      email: profile.email.trim().toLowerCase(),
      className: profile.className.trim() || 'Not assigned',
      section: profile.section.trim() || 'Not assigned',
      registeredAt: Date.now(),
    };
    const idx = students.findIndex((s) => s.usn.toUpperCase() === cleanUsn);
    if (idx >= 0) {
      const copy = [...students];
      copy[idx] = { ...copy[idx], ...entry, registeredAt: copy[idx].registeredAt };
      return copy;
    }
    return [...students, entry].sort((a, b) => a.name.localeCompare(b.name));
  };

  const loginStudent = useCallback(
    async (params: {
      usn: string;
      name: string;
      email: string;
      password: string;
    }): Promise<{ ok: true } | { ok: false; error: string }> => {
      const res = await signInAccount(params.email, params.password, UserRole.STUDENT);
      if (!res.ok) return res;

      const cleanUsn = (res.profile.usn ?? params.usn).trim().toUpperCase();
      setNotification(null);
      setState((prev) => {
        const existingEnrolled = prev.students.find((s) => s.usn.toUpperCase() === cleanUsn);
        const assignedClass = existingEnrolled?.className || 'Not assigned';
        const assignedSection = existingEnrolled?.section || 'Not assigned';
        const cleanProfile: StudentProfile = {
          usn: cleanUsn,
          name: res.profile.name ?? params.name.trim(), email: res.profile.email,
          className: res.profile.className ?? assignedClass, section: res.profile.section ?? assignedSection,
        };
        return {
          ...prev,
          role: UserRole.STUDENT,
          studentProfile: cleanProfile,
          students: upsertStudentList(prev.students, cleanProfile),
        };
      });

      if (
        shouldShowPostLoginBlePopup({
          role: UserRole.STUDENT,
          choice: blePermission,
          isAutostartUrl: isAutostartFromUrl(),
        })
      ) {
        pendingBleActionRef.current = null;
        setIsBlePermissionModalOpen(true);
      }

      return { ok: true };
    },
    [blePermission],
  );

  const firstTimeLoginTeacher = useCallback(
    async (params: {
      email: string;
      newPassword: string;
      confirmPassword: string;
    }): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (params.newPassword !== params.confirmPassword) return { ok: false, error: 'Passwords do not match.' };
      const res = await createAccount(UserRole.TEACHER, params.email, params.newPassword);
      if (!res.ok) return res;

      showNotification('Verification link sent to your RVCE email. Open it, then sign in with your new password.');
      return { ok: true };

      const cleanEmail = params.email.trim().toLowerCase();
      setNotification(null);
      setState((prev) => ({
        ...prev,
        role: UserRole.TEACHER,
        facultyEmail: cleanEmail,
      }));
      showNotification('Welcome! Your faculty password has been created.');

      if (
        shouldShowPostLoginBlePopup({
          role: UserRole.TEACHER,
          choice: blePermission,
          isAutostartUrl: isAutostartFromUrl(),
        })
      ) {
        pendingBleActionRef.current = null;
        setIsBlePermissionModalOpen(true);
      }
      return { ok: true };
    },
    [blePermission, showNotification],
  );

  const firstTimeLoginStudent = useCallback(
    async (params: {
      usn: string;
      name: string;
      email: string;
      className?: string;
      section?: string;
      newPassword: string;
      confirmPassword: string;
    }): Promise<{ ok: true } | { ok: false; error: string }> => {
      if (params.newPassword !== params.confirmPassword) return { ok: false, error: 'Passwords do not match.' };
      const cleanUsn = params.usn.trim().toUpperCase();
      const student: StudentProfile = {
        usn: cleanUsn, name: params.name.trim(), email: params.email.trim().toLowerCase(),
        className: params.className?.trim() || 'Not assigned',
        section: params.section?.trim() || 'Not assigned',
      };
      const res = await createAccount(UserRole.STUDENT, params.email, params.newPassword, student);
      if (!res.ok) return res;
      showNotification('Verification link sent to your RVCE email. Open it, then sign in with your new password.');
      return { ok: true };
      setNotification(null);
      setState((prev) => {
        const existingEnrolled = prev.students.find((s) => s.usn.toUpperCase() === cleanUsn);
        const assignedClass =
          params.className?.trim() ||
          existingEnrolled?.className ||
          'Not assigned';
        const assignedSection =
          params.section?.trim() || existingEnrolled?.section || 'Not assigned';
        const cleanProfile: StudentProfile = {
          usn: cleanUsn,
          name: params.name.trim(),
          email: params.email.trim().toLowerCase(),
          className: assignedClass,
          section: assignedSection,
        };
        return {
          ...prev,
          role: UserRole.STUDENT,
          studentProfile: cleanProfile,
          students: upsertStudentList(prev.students, cleanProfile),
        };
      });
      showNotification(`Welcome, ${params.name.trim()}! Your student password has been created.`);

      if (
        shouldShowPostLoginBlePopup({
          role: UserRole.STUDENT,
          choice: blePermission,
          isAutostartUrl: isAutostartFromUrl(),
        })
      ) {
        pendingBleActionRef.current = null;
        setIsBlePermissionModalOpen(true);
      }

      return { ok: true };
    },
    [blePermission, showNotification],
  );

  const verifyRecoveryAccount = useCallback(
    (params: {
      role: 'TEACHER' | 'STUDENT';
      email: string;
      usn?: string;
      recoveryKey: string;
      webAuthnPasskeyVerified?: boolean;
    }): { ok: true; accountLabel: string } | { ok: false; error: string } => {
      const now = Date.now();
      if (recoveryLockout.lockedUntil > now) {
        const secs = Math.ceil((recoveryLockout.lockedUntil - now) / 1000);
        return {
          ok: false,
          error: `Too many failed recovery attempts. Security lockout active for ${secs}s.`,
        };
      }

      const res = verifyStrongRecoveryAuth({
        role: params.role,
        email: params.email,
        usn: params.usn,
        recoveryKey: params.recoveryKey,
        expectedFacultyEmail: state.facultyEmail,
        expectedFacultyRecoveryKey: state.facultyRecoveryKey,
        studentRecoveryKeys: state.studentRecoveryKeys,
        students: state.students,
        currentProfile: state.studentProfile,
        webAuthnPasskeyVerified: params.webAuthnPasskeyVerified,
      });

      if (!res.ok) {
        setRecoveryLockout((prev) => {
          const nextCount = prev.failedCount + 1;
          if (nextCount >= 4) {
            return { failedCount: 0, lockedUntil: Date.now() + 60_000 };
          }
          return { failedCount: nextCount, lockedUntil: 0 };
        });
        return res;
      }

      setRecoveryLockout({ failedCount: 0, lockedUntil: 0 });
      return { ok: true, accountLabel: res.accountLabel };
    },
    [
      recoveryLockout.lockedUntil,
      state.facultyEmail,
      state.facultyRecoveryKey,
      state.studentProfile,
      state.studentRecoveryKeys,
      state.students,
    ],
  );

  const resetAccountPassword = useCallback(
    (params: {
      role: 'TEACHER' | 'STUDENT';
      email: string;
      usn?: string;
      recoveryKey: string;
      webAuthnPasskeyVerified?: boolean;
      newPassword: string;
      confirmPassword: string;
    }): { ok: true; message: string } | { ok: false; error: string } => {
      const pwError = validateNewPasswordPair(params.newPassword, params.confirmPassword);
      if (pwError) {
        return { ok: false, error: pwError };
      }

      const verified = verifyStrongRecoveryAuth({
        role: params.role,
        email: params.email,
        usn: params.usn,
        recoveryKey: params.recoveryKey,
        expectedFacultyEmail: state.facultyEmail,
        expectedFacultyRecoveryKey: state.facultyRecoveryKey,
        studentRecoveryKeys: state.studentRecoveryKeys,
        students: state.students,
        currentProfile: state.studentProfile,
        webAuthnPasskeyVerified: params.webAuthnPasskeyVerified,
      });
      if (!verified.ok) return verified;

      if (params.role === 'TEACHER') {
        setState((prev) => ({
          ...prev,
          facultyPassword: params.newPassword,
        }));
        return {
          ok: true,
          message: `Faculty password updated for ${verified.accountLabel}. Sign in with your new password.`,
        };
      }

      const cleanUsn = verified.cleanUsn!;
      setState((prev) => ({
        ...prev,
        studentPasswords: {
          ...prev.studentPasswords,
          [cleanUsn]: params.newPassword,
        },
      }));
      return {
        ok: true,
        message: `Student password updated for ${verified.accountLabel}. Sign in with your new password.`,
      };
    },
    [
      state.facultyEmail,
      state.facultyRecoveryKey,
      state.studentProfile,
      state.studentRecoveryKeys,
      state.students,
    ],
  );

  const changeAuthenticatedPassword = useCallback(
    async (params: {
      currentPassword: string;
      newPassword: string;
      confirmPassword: string;
    }): Promise<{ ok: true; message: string } | { ok: false; error: string }> => {
      if (params.newPassword !== params.confirmPassword) return { ok: false, error: 'New passwords do not match.' };
      const result = await changeFirebasePassword(params.currentPassword, params.newPassword);
      if (!result.ok) return result;
      showNotification('Firebase password updated securely');
      return { ok: true, message: 'Password changed successfully.' };
    },
    [showNotification],
  );

  const revealAuthenticatedRecoveryKey = useCallback(
    (
      currentPassword: string,
    ): { ok: true; recoveryKey: string } | { ok: false; error: string } => {
      if (!currentPassword) {
        return {
          ok: false,
          error: 'Enter your current password to view your Private Recovery Key.',
        };
      }
      if (state.role === UserRole.TEACHER) {
        if (currentPassword !== state.facultyPassword) {
          return { ok: false, error: 'Current password is incorrect.' };
        }
        return { ok: true, recoveryKey: state.facultyRecoveryKey };
      }
      if (state.role === UserRole.STUDENT) {
        const cleanUsn = state.studentProfile.usn.trim().toUpperCase();
        const expectedPw = state.studentPasswords[cleanUsn] ?? DEFAULT_STUDENT_PASSWORD;
        if (currentPassword !== expectedPw) {
          return { ok: false, error: 'Current password is incorrect.' };
        }
        const key =
          state.studentRecoveryKeys[cleanUsn] ?? generateDefaultStudentRecoveryKey(cleanUsn);
        return { ok: true, recoveryKey: key };
      }
      return { ok: false, error: 'Not signed in.' };
    },
    [
      state.facultyPassword,
      state.facultyRecoveryKey,
      state.role,
      state.studentPasswords,
      state.studentProfile.usn,
      state.studentRecoveryKeys,
    ],
  );

  const rotateAuthenticatedRecoveryKey = useCallback(
    (
      currentPassword: string,
    ): { ok: true; recoveryKey: string; message: string } | { ok: false; error: string } => {
      const check = revealAuthenticatedRecoveryKey(currentPassword);
      if (!check.ok) return check;

      if (state.role === UserRole.TEACHER) {
        const nextKey = generateRandomRecoveryKey('FAC');
        setState((prev) => ({
          ...prev,
          facultyRecoveryKey: nextKey,
        }));
        return {
          ok: true,
          recoveryKey: nextKey,
          message: 'New Faculty Recovery Key generated. Save it privately.',
        };
      }

      const cleanUsn = state.studentProfile.usn.trim().toUpperCase();
      const nextKey = generateRandomRecoveryKey('STU');
      setState((prev) => ({
        ...prev,
        studentRecoveryKeys: {
          ...prev.studentRecoveryKeys,
          [cleanUsn]: nextKey,
        },
      }));
      return {
        ok: true,
        recoveryKey: nextKey,
        message: 'New Student Recovery Key generated. Save it privately.',
      };
    },
    [revealAuthenticatedRecoveryKey, state.role, state.studentProfile.usn],
  );

  const updateAcademicSession = useCallback(
    (newSession: string, newYear?: string) => {
      const trimmedSession = newSession.trim();
      if (!trimmedSession) return;
      const targetYear = newYear !== undefined ? newYear.trim() || state.academicYear : state.academicYear;
      void saveAcademicSettingsToFirestore(trimmedSession, targetYear);
      setState((prev) => {
        if (!canEditAcademicSessionAndYear(prev.role)) {
          return prev;
        }
        const trimmedYear =
          newYear !== undefined ? newYear.trim() || prev.academicYear : prev.academicYear;
        const updatedStudents = prev.students.map((st) =>
          st.className === prev.academicYear ? { ...st, className: trimmedYear } : st,
        );
        return {
          ...prev,
          academicSession: trimmedSession,
          academicYear: trimmedYear,
          studentProfile: {
            ...prev.studentProfile,
            className: trimmedYear,
          },
          students: updatedStudents,
        };
      });
      showNotification(
        newYear?.trim()
          ? `Academic session & year updated to ${trimmedSession} · ${newYear.trim()}`
          : `Academic session updated to ${trimmedSession}`,
      );
    },
    [showNotification, state.academicYear],
  );

  const saveStudentProfile = useCallback(
    (profile: StudentProfile, options?: { silent?: boolean }) => {
      const cleanUsn = profile.usn.trim().toUpperCase();
      const assignedClass = profile.className.trim() || 'Not assigned';
      const cleanProfile: StudentProfile = {
        usn: cleanUsn,
        name: profile.name.trim(),
        email: profile.email.trim().toLowerCase(),
        className: assignedClass,
        section: profile.section?.trim() || 'Not assigned',
      };
      void saveStudentToFirestore({
        usn: cleanUsn,
        name: cleanProfile.name,
        email: cleanProfile.email,
        className: cleanProfile.className,
        section: cleanProfile.section,
        registeredAt: Date.now(),
      });
      setState((prev) => {
        return {
          ...prev,
          studentProfile: cleanProfile,
          studentRecoveryKeys: {
            ...prev.studentRecoveryKeys,
            [cleanUsn]:
              prev.studentRecoveryKeys[cleanUsn] ?? generateDefaultStudentRecoveryKey(cleanUsn),
          },
          students: upsertStudentList(prev.students, cleanProfile),
        };
      });
      if (!options?.silent) {
        showNotification('Student credentials saved to roster');
      }
    },
    [showNotification, state.academicYear],
  );

  const enrollNewStudent = useCallback(
    (profile: StudentProfile) => {
      const cleanUsn = profile.usn.trim().toUpperCase();
      const cleanProfile: StudentProfile = {
        usn: cleanUsn,
        name: profile.name.trim(),
        email: profile.email.trim().toLowerCase(),
        className: profile.className.trim() || 'Not assigned',
        section: profile.section.trim() || 'Not assigned',
      };
      void saveStudentToFirestore({
        usn: cleanUsn,
        name: cleanProfile.name,
        email: cleanProfile.email,
        className: cleanProfile.className,
        section: cleanProfile.section,
        registeredAt: Date.now(),
      });
      void saveManagedStudent({
        usn: cleanProfile.usn, name: cleanProfile.name, email: cleanProfile.email,
        className: cleanProfile.className, section: cleanProfile.section, registeredAt: Date.now(),
      });
      setState((prev) => ({
        ...prev,
        students: upsertStudentList(prev.students, cleanProfile),
      }));
      showNotification(`Enrolled ${cleanProfile.name} (${cleanProfile.usn})`);
    },
    [showNotification, state.studentPasswords],
  );

  const updateEnrolledStudent = useCallback((student: Student) => {
    const clean: Student = {
      ...student,
      usn: student.usn.trim().toUpperCase(),
      name: student.name.trim(),
      email: student.email.trim().toLowerCase(),
      className: student.className.trim() || 'Not assigned',
      section: student.section.trim() || 'Not assigned',
    };
    const previous = state.students.find((item) => item.email.toLowerCase() === clean.email);
    if (previous && previous.usn.toUpperCase() !== clean.usn.toUpperCase()) {
      void deleteStudentFromFirestore(previous);
    }
    void saveStudentToFirestore(clean);
    void saveManagedStudent(clean);
    setState((prev) => ({ ...prev, students: upsertStudentList(prev.students, clean) }));
    showNotification(`Updated roster details for ${clean.name}`);
  }, [showNotification, state.students]);

  const deleteEnrolledStudent = useCallback(async (student: Student) => {
    setState((prev) => ({ ...prev, students: prev.students.filter((item) => item.email.toLowerCase() !== student.email.toLowerCase()) }));
    try {
      await Promise.all([
        deleteStudentFromFirestore(student),
        deleteManagedStudent(student),
      ]);
      showNotification(`${student.name} was removed from this faculty roster and cloud data. Their login account was not deleted.`);
    } catch {
      showNotification(`${student.name} was removed locally and will retry cloud removal when online.`);
    }
  }, [showNotification]);

  const createSubject = useCallback(
    (input: Omit<Subject, 'id' | 'createdAt' | 'isSignalBroadcasting'>) => {
      const cleanCode = input.code.trim().toUpperCase();
      const nextId = state.subjects.reduce((max, s) => Math.max(max, s.id), 0) + 1;
      const newSub: Subject = {
        id: nextId,
        code: cleanCode,
        name: input.name.trim(),
        className: input.className.trim() || '3rd Year CSE',
        section: input.section.trim() || 'Section A',
        scheduleTime: input.scheduleTime.trim() || '09:00 AM - 10:00 AM',
        roomNumber: input.roomNumber.trim() || 'Room 302',
        defaultSignalName: input.defaultSignalName.trim() || `ESP32-${cleanCode}`,
        requireBiometric: input.requireBiometric,
        isSignalBroadcasting: false,
        createdAt: Date.now(),
      };
      void saveSubjectToFirestore(newSub);
      setState((prev) => {
        return {
          ...prev,
          subjects: [...prev.subjects.filter((s) => s.id !== newSub.id), newSub].sort((a, b) =>
            a.code.localeCompare(b.code),
          ),
        };
      });
      showNotification(`Subject ${cleanCode} (${input.scheduleTime}) added`);
    },
    [showNotification, state.subjects],
  );

  const updateSubject = useCallback(
    (updated: Subject) => {
      const cleanCode = updated.code.trim().toUpperCase();
      const cleanSub: Subject = {
        ...updated,
        code: cleanCode,
        name: updated.name.trim(),
        defaultSignalName: updated.defaultSignalName.trim() || `ESP32-${cleanCode}`,
      };
      void saveSubjectToFirestore(cleanSub);
      setState((prev) => ({
        ...prev,
        subjects: prev.subjects.map((s) => (s.id === cleanSub.id ? cleanSub : s)),
      }));
      showNotification(`Subject ${cleanCode} updated`);
    },
    [showNotification],
  );

  const deleteSubject = useCallback(
    (subjectId: number) => {
      void deleteSubjectFromFirestore(subjectId);
      setState((prev) => {
        const target = prev.subjects.find((s) => s.id === subjectId);
        const now = Date.now();
        const updatedSessions = prev.sessions.map((sess) => {
          if (sess.subjectId === subjectId && sess.isActive) {
            const ended = { ...sess, isActive: false, endTime: now };
            void saveSessionToFirestore(ended);
            return ended;
          }
          return sess;
        });
        if (target) {
          showNotification(`Subject ${target.code} deleted`);
        }
        return {
          ...prev,
          subjects: prev.subjects.filter((s) => s.id !== subjectId),
          sessions: updatedSessions,
        };
      });
    },
    [showNotification],
  );

  const startClassSession = useCallback(
    (params: {
      subject: Subject;
      classIdentifier: string;
      signalName: string;
      requireBiometric: boolean;
    }) => {
      const now = Date.now();
      const pin = generateSessionPin();
      const cleanClassId =
        params.classIdentifier.trim() ||
        `${params.subject.code}-${formatShortDayLabel(now)}-LEC`;
      const cleanSignal = params.signalName.trim() || params.subject.defaultSignalName;
      const hubClassAssignment = encodeSessionClassAssignment(
        params.subject.className,
        params.subject.section,
      );

      void writeFacultyConfigToConnectedHub({
        subjectCode: params.subject.code,
        classId: hubClassAssignment,
        sessionCode: pin,
        requireBio: params.requireBiometric,
        rangeMeters: state.esp32Hub.maxRangeMeters,
        rssiCutoff: state.esp32Hub.rssiCutoffDbm,
        powerLevel: state.esp32Hub.txPowerLevel,
      });

      const nextId = state.sessions.reduce((max, s) => Math.max(max, s.id), 100) + 1;
      const deactivated = state.sessions.map((s) =>
        s.isActive ? { ...s, isActive: false, endTime: now } : s,
      );
      const newSession: ClassSession = {
        id: nextId,
        subjectId: params.subject.id,
        subjectCode: params.subject.code,
        subjectName: params.subject.name,
        classIdentifier: cleanClassId,
        className: params.subject.className,
        section: params.subject.section,
        signalName: cleanSignal,
        sessionCode: pin,
        beaconUuid: SERVICE_UUID_STRING,
        requireBiometric: params.requireBiometric,
        maxRangeMeters: state.esp32Hub.maxRangeMeters,
        rssiCutoffDbm: state.esp32Hub.rssiCutoffDbm,
        isActive: true,
        startTime: now,
        endTime: null,
        dateString: formatDateYmd(now),
      };
      const updatedSubjects = state.subjects.map((sub) => ({
        ...sub,
        isSignalBroadcasting: sub.id === params.subject.id,
      }));

      void saveSessionToFirestore(newSession);
      void publishLiveSession(newSession).catch(() => {
        showNotification('Session started locally. Connect to the internet to enable live faculty attendance updates.');
      });
      for (const dSess of deactivated) {
        if (!dSess.isActive) {
          void saveSessionToFirestore(dSess);
        }
      }
      for (const uSub of updatedSubjects) {
        void saveSubjectToFirestore(uSub);
      }

      setState((prev) => {
        return {
          ...prev,
          subjects: updatedSubjects,
          sessions: [newSession, ...deactivated],
        };
      });
      showNotification(
        `Broadcast signal active for ${params.subject.code} (Range: ${formatRangeLabel(state.esp32Hub.maxRangeMeters)})`,
      );
    },
    [
      showNotification,
      state.esp32Hub.maxRangeMeters,
      state.esp32Hub.rssiCutoffDbm,
      state.esp32Hub.txPowerLevel,
      state.sessions,
      state.subjects,
    ],
  );

  const stopActiveSession = useCallback(() => {
    void stopNativeFacultyBroadcast();
    void releaseHubLock(state.esp32Hub.deviceId);
    const now = Date.now();
    state.sessions
      .filter((s) => s.isActive)
      .forEach((s) => {
        void saveSessionToFirestore({ ...s, isActive: false, endTime: now });
        void closeLiveSession(s.sessionCode);
      });
    state.subjects
      .filter((s) => s.isSignalBroadcasting)
      .forEach((s) => {
        void saveSubjectToFirestore({ ...s, isSignalBroadcasting: false });
      });
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((s) => ({ ...s, isSignalBroadcasting: false })),
      sessions: prev.sessions.map((s) =>
        s.isActive ? { ...s, isActive: false, endTime: now } : s,
      ),
    }));
    showNotification('Attendance session & BLE broadcast stopped');
  }, [showNotification, state.sessions, state.subjects]);

  const toggleSubjectSignal = useCallback(
    (subject: Subject) => {
      const isCurrentlyActive = activeSession?.subjectId === subject.id;
      if (isCurrentlyActive) {
        stopActiveSession();
      } else {
        const dayStr = formatShortDayLabel(Date.now());
        startClassSession({
          subject,
          classIdentifier: `${subject.code}-${dayStr}-LEC`,
          signalName: subject.defaultSignalName,
          requireBiometric: subject.requireBiometric,
        });
      }
    },
    [activeSession, startClassSession, stopActiveSession],
  );

  const updateActiveSession = useCallback(
    (updated: ClassSession) => {
      const subjectAssignment = state.subjects.find((subject) => subject.id === updated.subjectId);
      const hubClassAssignment = encodeSessionClassAssignment(
        subjectAssignment?.className || 'Not assigned',
        subjectAssignment?.section || 'Not assigned',
      );
      void writeFacultyConfigToConnectedHub({
        subjectCode: updated.subjectCode,
        classId: hubClassAssignment,
        sessionCode: updated.sessionCode,
        requireBio: updated.requireBiometric,
        rangeMeters: updated.maxRangeMeters,
        rssiCutoff: updated.rssiCutoffDbm,
        powerLevel: state.esp32Hub.txPowerLevel,
      });
      void saveSessionToFirestore(updated);
      void publishLiveSession(updated);
      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) => (s.id === updated.id ? updated : s)),
      }));
      showNotification(`Session configuration updated for ${updated.subjectCode}`);
    },
    [showNotification, state.esp32Hub.txPowerLevel, state.subjects],
  );

  const connectPocketEsp32 = useCallback(
    async (options?: {
      acceptAllDevices?: boolean;
    }): Promise<{ ok: boolean; message: string }> => {
      facultyAcceptAllRef.current = Boolean(options?.acceptAllDevices);
      if (!isBlePermissionAllowed) {
        openBlePermissionModal('FACULTY_CONNECT');
        return {
          ok: false,
          message: 'Allow Bluetooth permission in the prompt to connect to your Pocket ESP32.',
        };
      }
      return executeFacultyEsp32Connect(options?.acceptAllDevices);
    },
    [executeFacultyEsp32Connect, isBlePermissionAllowed, openBlePermissionModal],
  );

  const disconnectPocketEsp32 = useCallback(() => {
    disconnectFacultyEsp32Gatt();
    void releaseHubLock(state.esp32Hub.deviceId);
    setNativeFacultyHubAddress(null);
    setState((prev) => ({
      ...prev,
      esp32Hub: {
        ...prev.esp32Hub,
        isConnected: false,
        batteryLevel: null,
        deviceName: '',
        deviceModel: '',
        deviceId: '',
        statusText: 'Disconnected',
      },
    }));
    showNotification('Disconnected from ESP32 Pocket Hub');
  }, [showNotification]);

  const applyEsp32RangePreset = useCallback(
    (presetKey: RangePresetKey) => {
      if (!canConfigureBleRange(state.role)) {
        return;
      }
      const preset = RANGE_PRESETS[presetKey];
      if (!preset) return;

      if (activeSession) {
        const sessionSubject = state.subjects.find((subject) => subject.id === activeSession.subjectId);
        const hubClassAssignment = encodeSessionClassAssignment(
          sessionSubject?.className || 'Not assigned',
          sessionSubject?.section || 'Not assigned',
        );
        void writeFacultyConfigToConnectedHub({
          subjectCode: activeSession.subjectCode,
          classId: hubClassAssignment,
          sessionCode: activeSession.sessionCode,
          requireBio: activeSession.requireBiometric,
          rangeMeters: preset.maxMeters,
          rssiCutoff: preset.rssiCutoffDbm,
          powerLevel: preset.esp32PowerLevel,
        });
      }

      if (activeSession) {
        const syncedSession = {
          ...activeSession,
          maxRangeMeters: preset.maxMeters,
          rssiCutoffDbm: preset.rssiCutoffDbm,
        };
        void saveSessionToFirestore(syncedSession);
        void publishLiveSession(syncedSession);
      }

      setState((prev) => {
        if (!canConfigureBleRange(prev.role)) {
          return prev;
        }
        return {
          ...prev,
          sessions: prev.sessions.map((s) =>
            s.isActive
              ? {
                  ...s,
                  maxRangeMeters: preset.maxMeters,
                  rssiCutoffDbm: preset.rssiCutoffDbm,
                }
              : s,
          ),
          esp32Hub: {
            ...prev.esp32Hub,
            selectedPreset: presetKey,
            maxRangeMeters: preset.maxMeters,
            rssiCutoffDbm: preset.rssiCutoffDbm,
            txPowerLevel: preset.esp32PowerLevel,
            statusText: prev.esp32Hub.isConnected
              ? `Synced (${formatRangeLabel(preset.maxMeters)} · ${preset.rssiCutoffDbm} dBm)`
              : 'Disconnected',
          },
        };
      });
      showNotification(
        `Classroom BLE range set to ${formatRangeLabel(preset.maxMeters)} (${preset.title})`,
      );
    },
    [activeSession, showNotification, state.role, state.subjects],
  );

  const manualStudentBleScan = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    if (!isBlePermissionAllowed) {
      openBlePermissionModal('STUDENT_MANUAL_SCAN');
      return {
        ok: false,
        message: 'Allow Bluetooth permission in the prompt to scan nearby classroom beacons.',
      };
    }
    return executeStudentManualBleScan();
  }, [executeStudentManualBleScan, isBlePermissionAllowed, openBlePermissionModal]);

  const recordStudentAttendance = useCallback(
    async (params: {
      session: DiscoveredSession;
      isBiometricVerified: boolean;
      verificationMethod: VerificationMethod;
    }): Promise<{ ok: boolean; message: string }> => {
      if (!isBlePermissionAllowed) {
        openBlePermissionModal();
        return {
          ok: false,
          message: 'Allow Bluetooth permission before confirming classroom BLE attendance.',
        };
      }

      const profile = state.studentProfile;
      if (!profile.usn.trim() || !profile.name.trim()) {
        return { ok: false, message: 'Please complete your Student Credentials first.' };
      }

      const cloudSession = await getLiveSessionDetails(params.session.sessionCode);
      const effectiveSession: DiscoveredSession = cloudSession
        ? {
            ...params.session,
            classIdentifier: cloudSession.classIdentifier,
            maxRangeMeters: cloudSession.maxRangeMeters,
            rssiCutoffDbm: cloudSession.rssiCutoffDbm,
            requireBiometric: cloudSession.requireBiometric,
          }
        : params.session;

      if (!isSessionWithinRange(effectiveSession)) {
        return {
          ok: false,
          message: `Signal (${effectiveSession.rssi} dBm) is outside the required ${formatRangeLabel(effectiveSession.maxRangeMeters)} range (${effectiveSession.rssiCutoffDbm} dBm cutoff). Move closer to the classroom beacon.`,
        };
      }

      const targetSession =
        cloudSession ??
        state.sessions.find(
          (s) =>
            s.isActive &&
            (s.sessionCode === params.session.sessionCode ||
              s.subjectCode.toUpperCase() === params.session.subjectCode.toUpperCase()),
        ) ??
        state.sessions.find(
          (s) =>
            s.sessionCode === params.session.sessionCode ||
            s.subjectCode.toUpperCase() === params.session.subjectCode.toUpperCase(),
        ) ??
        activeSession ?? {
          // The ESP32 advertisement is the live authority for a student account.
          // A student's own private Firestore workspace does not contain the
          // faculty's local session list.
          id: Number(params.session.sessionCode) || Date.now(),
          subjectId: Number(params.session.sessionCode) || Date.now(),
          subjectCode: effectiveSession.subjectCode,
          subjectName: `${effectiveSession.subjectCode} Class Session`,
          classIdentifier: effectiveSession.classIdentifier,
          className: undefined,
          section: undefined,
          signalName: effectiveSession.signalName,
          sessionCode: effectiveSession.sessionCode,
          beaconUuid: SERVICE_UUID_STRING,
          requireBiometric: effectiveSession.requireBiometric,
          maxRangeMeters: effectiveSession.maxRangeMeters,
          rssiCutoffDbm: effectiveSession.rssiCutoffDbm,
          isActive: true,
          startTime: effectiveSession.discoveredTimestamp,
          endTime: null,
          dateString: formatDateYmd(Date.now()),
        };

      if (!targetSession) {
        return {
          ok: false,
          message: `No active session matching ${params.session.subjectCode} found.`,
        };
      }

      // Prefer the class/section set by the faculty's selected subject. This
      // replaces the student's temporary "Not assigned" profile values after
      // their first legitimate attendance check-in.
      const facultyAssignment = decodeSessionClassAssignment(targetSession.classIdentifier);
      const attendanceProfile: StudentProfile = {
        ...profile,
        className: targetSession.className || facultyAssignment?.className || profile.className || 'Not assigned',
        section: targetSession.section || facultyAssignment?.section || profile.section || 'Not assigned',
      };

      const res = createCheckInRecord({
        existingRecords: state.records,
        session: targetSession,
        student: attendanceProfile,
        isBiometricVerified: params.isBiometricVerified,
        verificationMethod: params.verificationMethod,
        rssi: effectiveSession.rssi,
        allowUpdateExisting: false,
      });

      if (!res.ok) {
        return { ok: false, message: res.error };
      }

      void writeStudentCheckinToConnectedHub({
        usn: profile.usn,
        studentName: profile.name,
        sessionCode: targetSession.sessionCode,
        rssi: effectiveSession.rssi,
        biometricVerified: params.isBiometricVerified,
      });

      void saveAttendanceRecordToFirestore(res.record);
      void submitLiveCheckin(targetSession.sessionCode, res.record).catch(() => {
        // The student's private offline record remains queued locally and will
        // sync when the phone reconnects.
      });
      void saveStudentToFirestore({
        usn: attendanceProfile.usn.trim().toUpperCase(),
        name: attendanceProfile.name.trim(),
        email: attendanceProfile.email.trim().toLowerCase(),
        className: attendanceProfile.className,
        section: attendanceProfile.section,
        registeredAt: Date.now(),
      });

      setState((prev) => ({
        ...prev,
        studentProfile: attendanceProfile,
        students: upsertStudentList(prev.students, attendanceProfile),
        records: res.updatedList,
      }));
      return {
        ok: true,
        message: isOnline
          ? `Attendance confirmed for ${targetSession.subjectCode} (${targetSession.subjectName}).`
          : `Offline: attendance for ${targetSession.subjectCode} is saved on this device and will sync automatically.`,
      };
    },
    [
      activeSession,
      isBlePermissionAllowed,
      openBlePermissionModal,
      state.records,
      state.sessions,
      state.studentProfile,
      isOnline,
    ],
  );

  const manualAttendanceEntry = useCallback(
    (params: {
      session: ClassSession;
      student: StudentProfile;
      status: AttendanceStatus;
      remarks: string | null;
    }): { ok: boolean; message: string } => {
      if (!params.student.usn.trim() || !params.student.name.trim()) {
        return { ok: false, message: 'USN and Student Full Name are required.' };
      }

      const cleanStudent: StudentProfile = {
        usn: params.student.usn.trim().toUpperCase(),
        name: params.student.name.trim(),
        email:
          params.student.email.trim().toLowerCase() ||
          `${params.student.usn.trim().toLowerCase()}@college.edu`,
        className: params.student.className.trim() || 'Not assigned',
        section: params.student.section.trim() || 'Not assigned',
      };

      const res = createCheckInRecord({
        existingRecords: state.records,
        session: params.session,
        student: cleanStudent,
        isBiometricVerified: false,
        verificationMethod: 'MANUAL_TEACHER',
        status: params.status,
        remarks: params.remarks,
        allowUpdateExisting: true,
      });

      if (!res.ok) {
        return { ok: false, message: res.error };
      }

      void saveAttendanceRecordToFirestore(res.record);
      void saveStudentToFirestore({
        usn: cleanStudent.usn,
        name: cleanStudent.name,
        email: cleanStudent.email,
        className: cleanStudent.className,
        section: cleanStudent.section,
        registeredAt: Date.now(),
      });

      setState((prev) => ({
        ...prev,
        students: upsertStudentList(prev.students, cleanStudent),
        records: res.updatedList,
      }));
      const message = isOnline
        ? `Manual record saved for ${cleanStudent.usn} (${params.status})`
        : 'Offline: manual attendance is saved on this device and will sync automatically.';
      showNotification(message);
      return { ok: true, message };
    },
    [isOnline, showNotification, state.records],
  );

  const quickMarkStudentAttendance = useCallback(
    (session: ClassSession, student: Student, status: AttendanceStatus) => {
      const res = createCheckInRecord({
        existingRecords: state.records,
        session,
        student: {
          usn: student.usn,
          name: student.name,
          email: student.email,
          className: student.className,
          section: student.section,
        },
        isBiometricVerified: false,
        verificationMethod: 'MANUAL_TEACHER',
        status,
        remarks: 'Direct Faculty Roster',
        allowUpdateExisting: true,
      });

      if (res.ok) {
        void saveAttendanceRecordToFirestore(res.record);
        setState((prev) => ({
          ...prev,
          records: res.updatedList,
        }));
        showNotification(
          isOnline
            ? `Marked ${student.name} as ${status}`
            : `Offline: ${student.name}'s attendance is saved on this device and will sync automatically.`,
        );
      }
    },
    [isOnline, showNotification, state.records],
  );

  const deleteAttendanceRecord = useCallback(
    async (recordId: number) => {
      setState((prev) => ({
        ...prev,
        records: prev.records.filter((r) => r.id !== recordId),
      }));
      try {
        await deleteAttendanceRecordFromFirestore(recordId);
        showNotification('Attendance record removed from this device and cloud history');
      } catch {
        showNotification('Record was removed locally. It will retry when the device is online.');
      }
    },
    [showNotification],
  );

  const syncCloudState = useCallback(async () => {
    setIsSyncing(true);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      for (const sub of state.subjects) {
        await saveSubjectToFirestore(sub);
      }
      for (const sess of state.sessions) {
        await saveSessionToFirestore(sess);
      }
      for (const rec of state.records) {
        await saveAttendanceRecordToFirestore(rec);
      }
      for (const st of state.students) {
        await saveStudentToFirestore(st);
      }
      await saveAcademicSettingsToFirestore(state.academicSession, state.academicYear);
      showNotification(
        `Cloud Firestore Synced! ${state.records.length} records & ${state.subjects.length} subjects live across users.`,
      );
    } catch {
      showNotification('Offline: changes are saved on this device and will sync when internet returns.');
    } finally {
      setIsSyncing(false);
    }
  }, [showNotification, state]);

  useEffect(() => {
    const syncWhenConnected = () => {
      if (!navigator.onLine) return;
      showNotification('Internet restored. Syncing saved attendance automatically.');
      void syncCloudState();
    };
    const announceOffline = () => {
      showNotification('Offline: attendance remains available and is saved on this device.');
    };

    if (!hasPerformedInitialSync.current && navigator.onLine) {
      hasPerformedInitialSync.current = true;
      void syncCloudState();
    }
    window.addEventListener('online', syncWhenConnected);
    window.addEventListener('offline', announceOffline);
    return () => {
      window.removeEventListener('online', syncWhenConnected);
      window.removeEventListener('offline', announceOffline);
    };
  }, [showNotification, syncCloudState]);

  const value = useMemo<SmartAttendContextValue>(
    () => ({
      role: state.role,
      academicSession: state.academicSession,
      academicYear: state.academicYear,
      facultyEmail: state.facultyEmail,
      studentProfile: state.studentProfile,
      subjects: state.subjects,
      students: state.students,
      sessions: state.sessions,
      activeSession,
      records: state.records,
      esp32Hub: state.esp32Hub,
      discoveredSessions,
      isScanning,
      studentBleStatus,
      bleIframeBlocked,
      hardwarePermissions,
      blePermission,
      isBlePermissionAllowed,
      isBlePermissionModalOpen,
      isSyncing,
      notification,

      refreshHardwarePermissions,
      openBlePermissionModal,
      closeBlePermissionModal,
      setBlePermissionChoice,

      selectRole,
      logout,
      loginTeacher,
      firstTimeLoginTeacher,
      loginStudent,
      firstTimeLoginStudent,
      verifyRecoveryAccount,
      resetAccountPassword,
      changeAuthenticatedPassword,
      revealAuthenticatedRecoveryKey,
      rotateAuthenticatedRecoveryKey,
      updateAcademicSession,
      saveStudentProfile,
      enrollNewStudent,
      updateEnrolledStudent,
      deleteEnrolledStudent,

      createSubject,
      updateSubject,
      deleteSubject,
      toggleSubjectSignal,

      startClassSession,
      stopActiveSession,
      updateActiveSession,

      connectPocketEsp32,
      disconnectPocketEsp32,
      applyEsp32RangePreset,

      manualStudentBleScan,

      recordStudentAttendance,
      manualAttendanceEntry,
      quickMarkStudentAttendance,
      deleteAttendanceRecord,
      syncCloudState,
      showNotification,
      clearNotification,
    }),
    [
      state,
      activeSession,
      discoveredSessions,
      isScanning,
      studentBleStatus,
      bleIframeBlocked,
      hardwarePermissions,
      blePermission,
      isBlePermissionAllowed,
      isBlePermissionModalOpen,
      isSyncing,
      notification,
      refreshHardwarePermissions,
      openBlePermissionModal,
      closeBlePermissionModal,
      setBlePermissionChoice,
      selectRole,
      logout,
      loginTeacher,
      firstTimeLoginTeacher,
      loginStudent,
      firstTimeLoginStudent,
      verifyRecoveryAccount,
      resetAccountPassword,
      changeAuthenticatedPassword,
      revealAuthenticatedRecoveryKey,
      rotateAuthenticatedRecoveryKey,
      updateAcademicSession,
      saveStudentProfile,
      enrollNewStudent,
      updateEnrolledStudent,
      deleteEnrolledStudent,
      createSubject,
      updateSubject,
      deleteSubject,
      toggleSubjectSignal,
      startClassSession,
      stopActiveSession,
      updateActiveSession,
      connectPocketEsp32,
      disconnectPocketEsp32,
      applyEsp32RangePreset,
      manualStudentBleScan,
      recordStudentAttendance,
      manualAttendanceEntry,
      quickMarkStudentAttendance,
      deleteAttendanceRecord,
      syncCloudState,
      showNotification,
      clearNotification,
    ],
  );

  return <SmartAttendContext.Provider value={value}>{children}</SmartAttendContext.Provider>;
}

export function useSmartAttend(): SmartAttendContextValue {
  const ctx = useContext(SmartAttendContext);
  if (!ctx) {
    throw new Error('useSmartAttend must be used inside SmartAttendProvider');
  }
  return ctx;
}
