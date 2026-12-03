import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  Bluetooth,
  BluetoothOff,
  CheckCircle2,
  ClipboardCheck,
  Edit2,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Square,
  Trash2,
} from 'lucide-react';
import { useSmartAttend } from '../../context/SmartAttendContext';
import {
  buildSessionChartData,
  calculateDefaultersCount,
  calculateOverallAttendanceRate,
  calculateSubjectRate,
} from '../../lib/attendanceLogic';
import { formatRangeLabel, RANGE_PRESETS } from '../../lib/protocol';
import {
  enrollAccountSecurityPasskey,
  hasRegisteredAccountPasskey,
} from '../../lib/webauthn';
import { requestPasswordReset } from '../../lib/accountAuth';
import { RangePresetKey } from '../../types/attendance';
import {
  CampusHeroImage,
  ModalShell,
  PasswordRequirementChecklist,
  StatusIndicator,
  VerificationLabel,
  WeeklyAttendanceChart,
} from '../CommonUI';
import {
  ClassroomManualAttendanceModal,
  EditSessionModal,
  StartSessionModal,
  SubjectFormModal,
} from './TeacherModals';

export function TeacherDashboardView({
  onNavigateSubjects,
  onNavigateHistory,
  onNavigateStudents,
}: {
  onNavigateSubjects: () => void;
  onNavigateHistory: () => void;
  onNavigateStudents: () => void;
}) {
  const {
    academicSession,
    facultyEmail,
    updateAcademicSession,
    subjects,
    sessions,
    activeSession,
    students,
    records,
    esp32Hub,
    bleIframeBlocked,
    createSubject,
    deleteSubject,
    toggleSubjectSignal,
    startClassSession,
    stopActiveSession,
    updateActiveSession,
    connectPocketEsp32,
    disconnectPocketEsp32,
    applyEsp32RangePreset,
    quickMarkStudentAttendance,
    manualAttendanceEntry,
    showNotification,
    changeAuthenticatedPassword,
    revealAuthenticatedRecoveryKey,
    rotateAuthenticatedRecoveryKey,
  } = useSmartAttend();

  const [showAddSubjectModal, setShowAddSubjectModal] = useState(false);
  const [showStartSessionModal, setShowStartSessionModal] = useState(false);
  const [showEditSessionModal, setShowEditSessionModal] = useState(false);
  const [showManualModal, setShowManualModal] = useState(false);
  const [showAcademicModal, setShowAcademicModal] = useState(false);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  // Start clean on a phone: a faculty member chooses the class/year they are
  // working with instead of seeing every previously configured BLE signal.
  const [selectedClassFilter, setSelectedClassFilter] = useState('');
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState('ALL');

  const [tempSession, setTempSession] = useState(academicSession);

  // BLE Hardware Connection UI State
  const [acceptAllBleDevices, setAcceptAllBleDevices] = useState(false);
  const [isConnectingBle, setIsConnectingBle] = useState(false);
  const [bleActionMessage, setBleActionMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Faculty Security & Password Modal State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrPw, setShowCurrPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfPw, setShowConfPw] = useState(false);
  const [securityFeedback, setSecurityFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [recoveryAuthPassword, setRecoveryAuthPassword] = useState('');
  const [revealedRecoveryKey, setRevealedRecoveryKey] = useState<string | null>(null);
  const [enrollingPasskey, setEnrollingPasskey] = useState(false);
  const [passkeyEnrolledState, setPasskeyEnrolledState] = useState(() =>
    hasRegisteredAccountPasskey(`FACULTY:${facultyEmail.toLowerCase()}`),
  );

  const avgAttendance = useMemo(
    () => calculateOverallAttendanceRate(records, sessions, students),
    [records, sessions, students],
  );

  const defaultersCount = useMemo(
    () => calculateDefaultersCount(students, records, sessions),
    [students, records, sessions],
  );

  const currentSessionRecords = useMemo(
    () =>
      activeSession
        ? records.filter(
            (r) =>
              r.sessionCode === activeSession.sessionCode ||
              r.sessionId === activeSession.id,
          )
        : [],
    [activeSession, records],
  );

  // Manual records must never be attached to an old session whose subject was
  // deleted.  A current active session also gives every manual record a clear,
  // faculty-selected subject and class assignment.
  const manualSession = useMemo(
    () =>
      activeSession && subjects.some((subject) => subject.id === activeSession.subjectId)
        ? activeSession
        : null,
    [activeSession, subjects],
  );

  const openManualAttendance = () => {
    if (!manualSession) {
      showNotification(
        subjects.length === 0
          ? 'First add a subject before taking manual attendance.'
          : 'Start a session for a saved subject before taking manual attendance.',
      );
      return;
    }
    setShowManualModal(true);
  };

  const chartData = useMemo(
    () => buildSessionChartData(sessions, records, students.length),
    [sessions, records, students.length],
  );

  // Keep the dashboard compact when a faculty account has many classes.  The
  // currently broadcasting subject stays visible so it can always be stopped.
  const classOptions = useMemo(
    () => Array.from(new Set(subjects.map((subject) => subject.className))).sort(),
    [subjects],
  );

  const visibleSubjects = useMemo(() => {
    const filtered = subjects.filter((subject) =>
      selectedClassFilter !== '' &&
      (selectedClassFilter === 'ALL' || subject.className === selectedClassFilter) &&
      (selectedSubjectFilter === 'ALL' || subject.id === Number(selectedSubjectFilter)),
    );
    if (activeSession) {
      const activeSubject = subjects.find((subject) => subject.id === activeSession.subjectId);
      if (activeSubject && !filtered.some((subject) => subject.id === activeSubject.id)) {
        return [activeSubject, ...filtered];
      }
    }
    return filtered;
  }, [activeSession, selectedClassFilter, selectedSubjectFilter, subjects]);

  const todayFormatted = useMemo(
    () =>
      new Intl.DateTimeFormat('en-US', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(new Date()),
    [],
  );

  const handleConnectBleClick = async () => {
    setIsConnectingBle(true);
    setBleActionMessage(null);
    const res = await connectPocketEsp32({ acceptAllDevices: acceptAllBleDevices });
    setIsConnectingBle(false);
    setBleActionMessage({ ok: res.ok, text: res.message });
  };

  const handleOpenSecurityModal = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrPw(false);
    setShowNewPw(false);
    setShowConfPw(false);
    setSecurityFeedback(null);
    setRecoveryAuthPassword('');
    setRevealedRecoveryKey(null);
    setPasskeyEnrolledState(
      hasRegisteredAccountPasskey(`FACULTY:${facultyEmail.toLowerCase()}`),
    );
    setShowSecurityModal(true);
  };

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await changeAuthenticatedPassword({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!res.ok) {
      setSecurityFeedback({ ok: false, text: res.error });
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setSecurityFeedback({ ok: true, text: res.message });
  };

  const handlePasswordResetEmail = async () => {
    const res = await requestPasswordReset(recoveryAuthPassword.trim() || facultyEmail);
    setSecurityFeedback(res.ok
      ? { ok: true, text: 'Password-reset email sent. Check your inbox and spam folder.' }
      : { ok: false, text: res.error });
  };

  const handleEnrollFacultyPasskey = async () => {
    setEnrollingPasskey(true);
    setSecurityFeedback(null);
    const res = await enrollAccountSecurityPasskey({
      accountKey: `FACULTY:${facultyEmail.toLowerCase()}`,
      displayName: `Faculty (${facultyEmail})`,
    });
    setEnrollingPasskey(false);
    if (!res.ok) {
      setSecurityFeedback({
        ok: false,
        text: res.error || 'Could not enroll device passkey.',
      });
      return;
    }
    setPasskeyEnrolledState(true);
    setSecurityFeedback({
      ok: true,
      text: 'Device Passkey enrolled for secure multi-factor password recovery.',
    });
  };

  return (
    <div className="space-y-6">
      {/* Campus Curriculum & Attendance Command — Clean Image (No Text Overlay) + Faculty Header */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-4 h-36 sm:h-44 lg:h-auto bg-slate-900">
          <CampusHeroImage className="w-full h-full object-cover" />
        </div>
        <div className="lg:col-span-8 p-4 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-500">
              <span className="text-blue-900 font-semibold">Faculty Command</span>
              <span className="tabular-nums">Session {academicSession}</span>
              <span className="text-slate-400">{todayFormatted}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              Curriculum &amp; Attendance Command
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
              Control ESP32 BLE classroom signals, verify student biometric check-ins, and manage
              roll-call rosters in real time.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setTempSession(academicSession);
                setShowAcademicModal(true);
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Edit2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Edit Academic Session</span>
            </button>
            <button
              type="button"
              onClick={handleOpenSecurityModal}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Security &amp; Password</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAddSubjectModal(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Add Subject</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4-Column Academic KPI Strip */}
      <section aria-label="Academic metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Configured Subjects</span>
            <button
              type="button"
              onClick={onNavigateSubjects}
              className="text-xs font-semibold text-blue-800 hover:underline cursor-pointer"
            >
              Manage
            </button>
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-2">{subjects.length}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Enrolled Students</span>
            <button
              type="button"
              onClick={onNavigateStudents}
              className="text-xs font-semibold text-blue-800 hover:underline cursor-pointer"
            >
              Roster
            </button>
          </div>
          <p className="text-2xl font-bold text-slate-900 tabular-nums mt-2">{students.length}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Average Attendance</span>
            <button
              type="button"
              onClick={onNavigateHistory}
              className="text-xs font-semibold text-blue-800 hover:underline cursor-pointer"
            >
              Ledger
            </button>
          </div>
          <p className="text-2xl font-bold text-emerald-700 tabular-nums mt-2">{avgAttendance}%</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Below 75% Threshold</span>
            <span className="text-xs text-slate-400">Defaulters</span>
          </div>
          <p
            className={`text-2xl font-bold tabular-nums mt-2 ${
              defaultersCount > 0 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {defaultersCount}
          </p>
        </div>
      </section>

      {/* Main 2-Column Workspace Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: Subject Signal Switchboard + Confirmed Roster */}
        <div className="xl:col-span-7 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Class Subjects &amp; Signal Switchboard
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Toggle BLE classroom broadcast signals ON or OFF per scheduled course
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateSubjects}
                className="text-xs font-semibold text-blue-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                View All ({subjects.length})
              </button>
            </div>

            {subjects.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-800">No Subjects Configured</p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Add your college courses with schedule time, class, and section to broadcast BLE
                  attendance signals.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddSubjectModal(true)}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-800 rounded-lg cursor-pointer"
                >
                  Add First Subject
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-5 py-3 bg-slate-50 border-b border-slate-200">
                  <label className="text-xs font-semibold text-slate-600">
                    Class / year
                    <select
                      value={selectedClassFilter}
                      onChange={(event) => {
                        setSelectedClassFilter(event.target.value);
                        setSelectedSubjectFilter('ALL');
                      }}
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
                    >
                      <option value="">Choose a class / year</option>
                      <option value="ALL">All classes</option>
                      {classOptions.map((className) => <option key={className} value={className}>{className}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">
                    Subject
                    <select
                      value={selectedSubjectFilter}
                      onChange={(event) => setSelectedSubjectFilter(event.target.value)}
                      disabled={!selectedClassFilter}
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800"
                    >
                      <option value="ALL">All subjects in selected class</option>
                      {subjects.filter((subject) => selectedClassFilter === 'ALL' || subject.className === selectedClassFilter).map((subject) => (
                        <option key={subject.id} value={subject.id}>{subject.code} — {subject.name}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {visibleSubjects.length === 0 ? (
                  <p className="px-5 py-8 text-center text-sm text-slate-500">{selectedClassFilter ? 'No subjects match this class and subject selection.' : 'Choose a class / year to view and start its configured subject signals.'}</p>
                ) : (
              <div className="divide-y divide-slate-200">
                {visibleSubjects.map((sub) => {
                  const isBroadcasting =
                    activeSession?.subjectId === sub.id || sub.isSignalBroadcasting;
                  return (
                    <div
                      key={sub.id}
                      className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                        isBroadcasting ? 'bg-emerald-50/40' : 'bg-white'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2.5">
                          <span className="font-mono text-xs font-bold text-blue-900">
                            {sub.code}
                          </span>
                          <h3 className="text-sm font-bold text-slate-900 truncate">{sub.name}</h3>
                          {isBroadcasting && <StatusIndicator status="ACTIVE" />}
                        </div>
                        <p className="text-xs text-slate-500">
                          <span>
                            {sub.className} ({sub.section})
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span className="tabular-nums">{sub.scheduleTime}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{sub.roomNumber}</span>
                        </p>
                        <p className="text-[11px] text-slate-500">
                          <span className="text-slate-600">Hub: {sub.defaultSignalName}</span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {sub.requireBiometric ? 'Biometric Required' : 'Proximity Only'}
                          </span>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleSubjectSignal(sub)}
                        aria-label={
                          isBroadcasting
                            ? `Turn OFF Signal for ${sub.code}`
                            : `Turn ON Signal for ${sub.code}`
                        }
                        className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isBroadcasting
                            ? 'bg-red-600 hover:bg-red-700 text-white'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        }`}
                      >
                        {isBroadcasting ? (
                          <>
                            <Square className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Turn OFF Signal</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Turn ON Signal</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isBroadcasting}
                        onClick={() => {
                          if (window.confirm(`Delete ${sub.code} (${sub.name}) from saved subject signals? Past attendance records will be kept.`)) {
                            deleteSubject(sub.id);
                          }
                        }}
                        title={isBroadcasting ? 'Turn off the active signal before deleting it' : 'Delete saved subject signal'}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-red-700 border border-red-200 bg-red-50 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  );
                })}
              </div>
                )}
              </>
            )}
          </section>

          {/* Confirmed Attendance Roster for Active Session */}
          {activeSession && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Confirmed Attendance Roster ({activeSession.subjectCode})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Real-time student check-ins recorded for {activeSession.classIdentifier}
                  </p>
                </div>
                <span className="text-xs font-semibold text-emerald-700 tabular-nums whitespace-nowrap shrink-0">
                  {currentSessionRecords.length} Confirmed
                </span>
              </div>

              {currentSessionRecords.length === 0 ? (
                <div className="p-6 text-sm text-slate-500">
                  No student check-ins yet for this live session. Students connected near the
                  classroom BLE hub will appear here, or click{' '}
                  <button
                    type="button"
                    onClick={openManualAttendance}
                    className="font-semibold text-blue-800 hover:underline cursor-pointer"
                  >
                    Take Manual Attendance
                  </button>{' '}
                  to mark roll-call.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {currentSessionRecords.map((rec) => (
                    <div
                      key={rec.id}
                      className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900">
                            {rec.studentName}
                          </span>
                          <span className="text-xs font-mono font-semibold text-blue-800">
                            {rec.studentUsn}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          <span>{rec.studentEmail}</span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {rec.className} ({rec.section})
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span className="tabular-nums">
                            {rec.dateString} {rec.timeString}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-4">
                        <VerificationLabel
                          method={rec.verificationMethod}
                          isBiometricVerified={rec.isBiometricVerified}
                          rssi={rec.rssi}
                        />
                        <StatusIndicator status={rec.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* A cleared faculty account has no subject analytics or old-session chart. */}
          {subjects.length > 0 && (
            <WeeklyAttendanceChart title="Recent Session Check-In Trend" data={chartData} />
          )}
        </div>

        {/* Right 5 Columns: Active Session Control + Pocket ESP32 Beacon + Curriculum Analytics */}
        <div className="xl:col-span-5 space-y-6">
          {/* Active Session Control Card */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">
                {activeSession ? 'Live Class Attendance Session' : 'Session Broadcast Idle'}
              </span>
              <StatusIndicator status={activeSession ? 'ACTIVE' : 'STANDBY'} />
            </div>

            {activeSession ? (
              <>
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {activeSession.subjectCode} — {activeSession.subjectName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    <span>{activeSession.classIdentifier}</span>
                    <span aria-hidden="true"> · </span>
                    <span>Hub: {activeSession.signalName}</span>
                  </p>
                </div>

                <div className="py-3.5 border-y border-slate-100 flex items-center justify-between gap-4">
                  <div>
                    <span className="block text-[11px] font-medium text-slate-500">
                      Classroom Range Limit
                    </span>
                    <span className="text-base font-bold text-blue-900 tabular-nums">
                      {formatRangeLabel(activeSession.maxRangeMeters)} (
                      {activeSession.rssiCutoffDbm} dBm)
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-xs font-semibold text-slate-800">
                      {activeSession.requireBiometric ? 'Biometric Mandatory' : 'Proximity Mode'}
                    </span>
                    <span className="block text-xs text-slate-500 tabular-nums mt-0.5">
                      {currentSessionRecords.length} Checked In
                    </span>
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={openManualAttendance}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <ClipboardCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Take Manual Attendance (Roster)</span>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={stopActiveSession}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>End Class</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEditSessionModal(true)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Edit Signal</span>
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-slate-600">
                  No classroom broadcast is currently active. Start a session to broadcast your
                  classroom BLE signal and enable student check-ins.
                </p>
                <button
                  type="button"
                  onClick={() => setShowStartSessionModal(true)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Start Attendance Session</span>
                </button>
              </div>
            )}
          </section>

          {/* Pocket ESP32 Beacon Hardware Card */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Pocket ESP32 BLE Hub</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {esp32Hub.isConnected
                    ? esp32Hub.statusText
                    : 'Connect to nearby ESP32 classroom hub'}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap shrink-0 ${
                  esp32Hub.isConnected ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {esp32Hub.isConnected ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Connected</span>
                  </>
                ) : (
                  <span>Disconnected</span>
                )}
              </span>
            </div>

            {/* Faculty-Only ESP32 Beacon Battery Charge Level — STRICTLY SHOWN ONLY WHEN CONNECTED */}
            {esp32Hub.isConnected && esp32Hub.batteryLevel !== null && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100 text-xs">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium">
                    <BatteryCharging className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span>Beacon Battery Charge</span>
                  </span>
                  <span className="font-bold text-emerald-700 tabular-nums">
                    {esp32Hub.batteryLevel}%
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full"
                    style={{ width: `${esp32Hub.batteryLevel}%` }}
                  />
                </div>
              </div>
            )}

            {/* Faculty-Only Classroom BLE Range Preset Selector (Includes <1m Sub-Meter Option) */}
            <div className="pt-1">
              <label
                htmlFor="esp32-range-preset"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Classroom BLE Range (Faculty Only)
              </label>
              <select
                id="esp32-range-preset"
                value={esp32Hub.selectedPreset}
                onChange={(e) => applyEsp32RangePreset(e.target.value as RangePresetKey)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
              >
                {Object.values(RANGE_PRESETS).map((preset) => (
                  <option key={preset.key} value={preset.key}>
                    {preset.title} — {formatRangeLabel(preset.maxMeters)} ({preset.rssiCutoffDbm}{' '}
                    dBm)
                  </option>
                ))}
              </select>
            </div>

            {bleActionMessage && !esp32Hub.isConnected && (
              <div className="space-y-2">
                <p
                  role="status"
                  className={`text-xs font-medium rounded-lg px-3 py-2 ${
                    bleActionMessage.ok
                      ? 'bg-emerald-50 text-emerald-900'
                      : 'bg-amber-50 text-amber-900'
                  }`}
                >
                  {bleActionMessage.text}
                </p>
                {bleIframeBlocked && typeof window !== 'undefined' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <span>Open in Direct Browser Tab for Device Bluetooth</span>
                  </a>
                )}
              </div>
            )}

            {esp32Hub.isConnected ? (
              <div className="space-y-3 pt-2 border-t border-slate-100 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Connected Hub</span>
                  <span className="font-semibold text-slate-900 truncate">
                    {esp32Hub.deviceName}
                  </span>
                </div>
                {esp32Hub.batteryLevel === null && (
                  <p className="text-[11px] text-slate-500">
                    Connected hub did not report GATT Battery Service (0x180F) percentage.
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => {
                    disconnectPocketEsp32();
                    setBleActionMessage(null);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <BluetoothOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Disconnect ESP32</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptAllBleDevices}
                    onChange={(e) => setAcceptAllBleDevices(e.target.checked)}
                    className="w-4 h-4 accent-blue-800 rounded cursor-pointer"
                  />
                  <span>Show all nearby Bluetooth devices (custom ESP32 names)</span>
                </label>

                <button
                  type="button"
                  disabled={isConnectingBle}
                  onClick={handleConnectBleClick}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Bluetooth className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {isConnectingBle ? 'Connecting via Bluetooth...' : 'Connect to Pocket ESP32'}
                  </span>
                </button>
              </div>
            )}
          </section>

          {/* Subject Attendance Analytics */}
          {subjects.length > 0 && <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">Subject Attendance Analytics</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Curriculum attendance distribution across enrolled students
              </p>
            </div>

            <div className="space-y-4">
              {visibleSubjects.map((sub) => {
                const stats = calculateSubjectRate(sub.code, sessions, records, students.length);
                const barColor =
                  stats.rate >= 75
                    ? 'bg-emerald-600'
                    : stats.rate >= 60
                      ? 'bg-amber-500'
                      : 'bg-red-600';
                return (
                  <div key={sub.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 truncate">
                        {sub.code} · {sub.name}
                      </span>
                      <span className="font-bold text-slate-900 tabular-nums shrink-0">
                        {stats.rate}%
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{ width: `${stats.rate}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                      <span>{stats.sessionsConducted} sessions conducted</span>
                      <span>{stats.presentCount} verified check-ins</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>}
        </div>
      </div>

      {/* Modals */}
      <SubjectFormModal
        isOpen={showAddSubjectModal}
        initialSubject={null}
        onClose={() => setShowAddSubjectModal(false)}
        onSave={(data) => createSubject(data)}
      />

      <StartSessionModal
        isOpen={showStartSessionModal}
        subjects={visibleSubjects}
        onClose={() => setShowStartSessionModal(false)}
        onStart={startClassSession}
      />

      <EditSessionModal
        isOpen={showEditSessionModal}
        session={activeSession}
        onClose={() => setShowEditSessionModal(false)}
        onUpdate={updateActiveSession}
      />

      <ClassroomManualAttendanceModal
        isOpen={showManualModal}
        session={manualSession}
        students={students}
        sessionRecords={currentSessionRecords}
        onClose={() => setShowManualModal(false)}
        onQuickMark={(student, status) => {
          const target = manualSession;
          if (target) quickMarkStudentAttendance(target, student, status);
        }}
        onSubmitWalkIn={({ student, status, remarks }) => {
          const target = manualSession;
          if (!target) return { ok: false, message: 'No session available.' };
          return manualAttendanceEntry({ session: target, student, status, remarks });
        }}
      />

      {/* Edit Academic Session & Year Modal */}
      <ModalShell
        isOpen={showAcademicModal}
        title="Edit Academic Session"
        subtitle="This applies to the faculty account. Classes and years are set separately for each subject/session."
        onClose={() => setShowAcademicModal(false)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (tempSession.trim()) {
              updateAcademicSession(tempSession);
              setShowAcademicModal(false);
            }
          }}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="dashboard-academic-session"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Academic Session *
            </label>
            <input
              id="dashboard-academic-session"
              type="text"
              value={tempSession}
              onChange={(e) => setTempSession(e.target.value)}
              placeholder="e.g. 2026-27"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowAcademicModal(false)}
              className="px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!tempSession.trim()}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 disabled:opacity-50 rounded-lg cursor-pointer"
            >
              Save Academic Session
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Faculty Account Security & Strong Password Protection Modal */}
      <ModalShell
        isOpen={showSecurityModal}
        title="Faculty Account Security & Password"
        subtitle={`Protected credentials for ${facultyEmail}`}
        onClose={() => setShowSecurityModal(false)}
      >
        <div className="space-y-5">
          {securityFeedback && (
            <div
              role="status"
              className={`p-3 rounded-lg text-xs font-medium ${
                securityFeedback.ok
                  ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                  : 'bg-red-50 text-red-700 border border-red-200'
              }`}
            >
              {securityFeedback.text}
            </div>
          )}

          {/* Change Password Form Requiring Current Password */}
          <form onSubmit={handlePasswordChangeSubmit} className="space-y-3" noValidate>
            <h3 className="text-xs font-bold text-slate-900">Change Faculty Password</h3>
            <div>
              <label
                htmlFor="fac-curr-pw"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Current Password *
              </label>
              <div className="relative">
                <input
                  id="fac-curr-pw"
                  type={showCurrPw ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    setSecurityFeedback(null);
                  }}
                  placeholder="Enter current password"
                  className="w-full pl-3.5 pr-10 py-2 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrPw((v) => !v)}
                  aria-label={showCurrPw ? 'Hide current password' : 'Show current password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  {showCurrPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="fac-new-pw"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  New Strong Password *
                </label>
                <div className="relative">
                  <input
                    id="fac-new-pw"
                    type={showNewPw ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      setSecurityFeedback(null);
                    }}
                    placeholder="New password"
                    className="w-full pl-3 pr-9 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPw((v) => !v)}
                    aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="fac-conf-pw"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Confirm New Password *
                </label>
                <div className="relative">
                  <input
                    id="fac-conf-pw"
                    type={showConfPw ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      setSecurityFeedback(null);
                    }}
                    placeholder="Confirm password"
                    className="w-full pl-3 pr-9 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfPw((v) => !v)}
                    aria-label={showConfPw ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    {showConfPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <PasswordRequirementChecklist password={newPassword} confirmation={confirmPassword} />

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Update Faculty Password</span>
            </button>
          </form>

          {/* Private Recovery Key & WebAuthn Passkey Protection */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                Multi-Factor Password Recovery Protection
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Password recovery is handled securely by Firebase email. Device passkey uses Android
                fingerprint, face, or secure device lock verification.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="email"
                aria-label="Faculty email for password reset"
                value={recoveryAuthPassword}
                onChange={(e) => setRecoveryAuthPassword(e.target.value)}
                placeholder="Your faculty email"
                className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={handlePasswordResetEmail}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Send Reset Email</span>
              </button>
            </div>

            {revealedRecoveryKey && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600">Private Faculty Recovery Key:</span>
                <span className="font-mono font-bold text-blue-900 select-all">
                  {revealedRecoveryKey}
                </span>
              </div>
            )}

            <button
              type="button"
              disabled={enrollingPasskey}
              onClick={handleEnrollFacultyPasskey}
              className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              <Fingerprint className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
              <span>
                {enrollingPasskey
                  ? 'Enrolling Device Passkey...'
                  : passkeyEnrolledState
                    ? 'Re-Enroll Device Passkey (Active)'
                    : 'Enroll Device Passkey for Password Recovery'}
              </span>
            </button>
          </div>
        </div>
      </ModalShell>
    </div>
  );
}
