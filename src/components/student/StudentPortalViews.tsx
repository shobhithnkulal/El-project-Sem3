import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bluetooth,
  BookOpen,
  CheckCircle2,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  GraduationCap,
  KeyRound,
  MapPinOff,
  RefreshCw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { useSmartAttend } from '../../context/SmartAttendContext';
import {
  calculateStudentAttendanceStats,
  calculateStudentSubjectStats,
  exportAttendanceCsv,
  filterAttendanceRecords,
  formatDateYmd,
  hasStudentCheckedInForSession,
  validateStudentCredentials,
} from '../../lib/attendanceLogic';
import { formatRangeLabel, isSessionWithinRange } from '../../lib/protocol';
import {
  authenticateWithWebAuthn,
  enrollAccountSecurityPasskey,
  hasRegisteredAccountPasskey,
} from '../../lib/webauthn';
import { requestPasswordReset } from '../../lib/accountAuth';
import { downloadCsv } from '../../lib/bleHardware';
import { DiscoveredSession } from '../../types/attendance';
import {
  AttendanceProgressBar,
  EmptyStatePanel,
  ModalShell,
  PasswordRequirementChecklist,
  StatusIndicator,
  VerificationLabel,
} from '../CommonUI';

export function StudentDashboardView({
  onNavigateProfile,
  onNavigateHistory,
}: {
  onNavigateProfile: () => void;
  onNavigateHistory: () => void;
}) {
  const {
    academicSession,
    academicYear,
    studentProfile,
    records,
    sessions,
    subjects,
    activeSession,
    esp32Hub,
    discoveredSessions,
    isScanning,
    studentBleStatus,
    bleIframeBlocked,
    isBlePermissionAllowed,
    manualStudentBleScan,
    recordStudentAttendance,
  } = useSmartAttend();

  const [biometricTarget, setBiometricTarget] = useState<DiscoveredSession | null>(null);
  const [biometricScanning, setBiometricScanning] = useState(false);
  const [biometricError, setBiometricError] = useState<string | null>(null);
  const [biometricIframeBlocked, setBiometricIframeBlocked] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const directAppUrl = typeof window !== 'undefined' ? window.location.href : '/';

  const studentRecords = useMemo(() => {
    const cleanUsn = studentProfile.usn.trim().toUpperCase();
    if (!cleanUsn) return [];
    return records
      .filter((r) => r.studentUsn.toUpperCase() === cleanUsn)
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [records, studentProfile.usn]);

  const stats = useMemo(
    () => calculateStudentAttendanceStats(studentProfile.usn, records, sessions),
    [studentProfile.usn, records, sessions],
  );

  const subjectStats = useMemo(
    () => calculateStudentSubjectStats(studentProfile.usn, subjects, sessions, records),
    [studentProfile.usn, subjects, sessions, records],
  );

  const todayDateStr = useMemo(() => formatDateYmd(Date.now()), []);

  // On a student phone, the live BLE session is the faculty-configured range
  // authority. Do not show the device's old/default hub range above it.
  const activeMaxRange = discoveredSessions[0]?.maxRangeMeters ?? activeSession?.maxRangeMeters ?? esp32Hub.maxRangeMeters;
  const activeCutoffDbm = discoveredSessions[0]?.rssiCutoffDbm ?? activeSession?.rssiCutoffDbm ?? esp32Hub.rssiCutoffDbm;

  const handleManualScanClick = async () => {
    setFeedbackBanner(null);
    const res = await manualStudentBleScan();
    if (!res.ok && isBlePermissionAllowed) {
      setFeedbackBanner({ ok: false, text: res.message });
    }
  };

  const handleSessionVerifyClick = async (session: DiscoveredSession) => {
    setFeedbackBanner(null);
    if (!session.requireBiometric) {
      const res = await recordStudentAttendance({
        session,
        isBiometricVerified: false,
        verificationMethod: 'BLUETOOTH_PROXIMITY',
      });
      setFeedbackBanner({ ok: res.ok, text: res.message });
      return;
    }

    // Open real-time Biometric Verification step ONLY when biometric required is ON
    setBiometricError(null);
    setBiometricIframeBlocked(false);
    setBiometricTarget(session);
  };

  const runBiometricVerification = async (forceReEnroll = false) => {
    if (!biometricTarget) return;
    if (!studentProfile.usn.trim() || !studentProfile.name.trim()) {
      setBiometricError('Please complete your Student Credentials before verifying biometrics.');
      return;
    }

    setBiometricScanning(true);
    setBiometricError(null);
    setBiometricIframeBlocked(false);

    const authResult = await authenticateWithWebAuthn({
      usn: studentProfile.usn,
      studentName: studentProfile.name,
      sessionCode: biometricTarget.sessionCode,
      subjectCode: biometricTarget.subjectCode,
      forceReEnroll,
    });

    if (!authResult.ok) {
      setBiometricScanning(false);
      setBiometricIframeBlocked(Boolean(authResult.iframeBlocked));
      setBiometricError(
        authResult.error || 'Real-time biometric verification failed. Attendance was not recorded.',
      );
      return;
    }

    const res = await recordStudentAttendance({
      session: biometricTarget,
      isBiometricVerified: true,
      verificationMethod: 'BIOMETRIC_BLUETOOTH',
    });
    setBiometricScanning(false);
    setBiometricTarget(null);
    setFeedbackBanner({ ok: res.ok, text: res.message });
  };

  return (
    <div className="space-y-6">
      {/* Credentials Banner */}
      {!studentProfile.usn.trim() ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-amber-950">Set Up Student Credentials</h2>
              <p className="text-xs text-amber-800 mt-0.5">
                Enter your USN, Full Name, and institutional email so BLE check-ins register to your
                official ledger.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onNavigateProfile}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg whitespace-nowrap cursor-pointer"
          >
            Complete Profile
          </button>
        </div>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">{studentProfile.name}</h1>
              <span className="font-mono text-xs font-bold text-blue-800">
                {studentProfile.usn}
              </span>
            </div>
            <p className="text-xs text-slate-500 break-words">
              <span>{studentProfile.email}</span>
              <span aria-hidden="true"> · </span>
              <span>{studentProfile.className || 'Not assigned'}</span>
              <span aria-hidden="true"> · </span>
              <span>{studentProfile.section}</span>
              <span aria-hidden="true"> · </span>
              <span className="tabular-nums">Session {academicSession}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateProfile}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Edit2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Credentials &amp; Security</span>
          </button>
        </section>
      )}

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          role="status"
          className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-xs sm:text-sm ${
            feedbackBanner.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span className="font-medium min-w-0">{feedbackBanner.text}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-xs font-semibold underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Columns: Automatic Nearby BLE Proximity + Retained Manual Scan */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900">Classroom BLE Proximity</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {!isBlePermissionAllowed
                  ? 'Bluetooth permission not allowed — allow permission to connect nearby BLE'
                  : isScanning
                    ? 'Scanning for nearby classroom BLE beacons...'
                    : discoveredSessions.length > 0
                      ? 'Automatically connected to nearby classroom BLE signal'
                      : 'Listening automatically for nearby classroom BLE signals'}
              </p>
            </div>
            <div className="w-full sm:w-auto shrink-0">
              <button
                type="button"
                disabled={isScanning}
                onClick={handleManualScanClick}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{isScanning ? 'Scanning...' : 'Manual Scan'}</span>
              </button>
            </div>
          </div>

          {/* Read-Only Faculty BLE Range Policy Notice (Students cannot modify BLE range) */}
          <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
            <span>
              Classroom BLE Range:{' '}
              <strong className="text-slate-900">{formatRangeLabel(activeMaxRange)}</strong> (Cutoff:{' '}
              {activeCutoffDbm} dBm)
            </span>
            <span className="text-slate-500">Configured by Faculty</span>
          </div>

          <div>
            {!isBlePermissionAllowed ? (
              <div className="p-7 text-center space-y-3">
                <Bluetooth className="w-7 h-7 text-slate-400 mx-auto" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-800">
                    Bluetooth Permission Required
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Allow Bluetooth permission so SmartAttend can automatically detect and connect
                    to your nearby classroom BLE beacon.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleManualScanClick}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Bluetooth className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Allow Bluetooth &amp; Scan</span>
                </button>
              </div>
            ) : discoveredSessions.length === 0 ? (
              <div className="p-7 text-center space-y-3 text-sm text-slate-600">
                <Bluetooth className="w-7 h-7 text-blue-800 mx-auto" aria-hidden="true" />
                <div className="space-y-1 max-w-md mx-auto">
                  <p className="font-semibold text-slate-900">
                    Waiting for Real Nearby BLE Beacon
                  </p>
                  <p className="text-xs text-slate-500">
                    Automatic connection listens for previously authorized ESP32 classroom beacons
                    in range. To pair a classroom ESP32 beacon with your device for the first time,
                    ensure Bluetooth is ON and tap <strong>Manual Scan</strong>.
                  </p>
                </div>
                {studentBleStatus && (
                  <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 max-w-md mx-auto">
                    {studentBleStatus}
                  </p>
                )}
                {bleIframeBlocked && (
                  <div className="pt-1">
                    <a
                      href={directAppUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Open in Direct Browser Tab for Device Bluetooth</span>
                    </a>
                  </div>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {discoveredSessions.map((session) => {
                  const inRange = isSessionWithinRange(session);
                  const rangeFormatted = formatRangeLabel(session.maxRangeMeters);
                  const alreadyCheckedIn = hasStudentCheckedInForSession(
                    studentRecords,
                    studentProfile.usn,
                    session,
                    activeSession,
                    todayDateStr,
                  );

                  return (
                    <div
                      key={`${session.subjectCode}-${session.sessionCode}`}
                      className="p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-blue-900">
                              {session.subjectCode}
                            </span>
                            <h3 className="text-base font-bold text-slate-900">
                              {session.subjectCode} Class Session
                            </h3>
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            <span>Beacon: {session.signalName}</span>
                            <span aria-hidden="true"> · </span>
                            <span className="font-mono">{session.rssi} dBm</span>
                          </p>
                        </div>

                        <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                          {session.requireBiometric ? 'Biometric Required' : 'BLE Proximity'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-2 border-t border-slate-100 tabular-nums">
                        <span>
                          Signal: <strong>{session.rssi} dBm</strong> (Required cutoff:{' '}
                          {session.rssiCutoffDbm} dBm)
                        </span>
                        <span
                          className={`font-semibold ${
                            inRange ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {inRange
                            ? `In Range (${rangeFormatted})`
                            : `Out of Range (Requires ${rangeFormatted})`}
                        </span>
                      </div>

                      {alreadyCheckedIn ? (
                        <div className="w-full rounded-xl border border-emerald-200 bg-linear-to-r from-emerald-50 to-teal-50 px-4 py-3 flex items-center gap-3 shadow-xs">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white shadow-sm">
                            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-emerald-900">Attendance confirmed</p>
                            <p className="mt-0.5 text-xs text-emerald-800">
                              {session.subjectCode} check-in has been recorded for this class.
                            </p>
                          </div>
                          <span className="rounded-full border border-emerald-200 bg-white px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                            Recorded
                          </span>
                        </div>
                      ) : !inRange ? (
                        <button
                          type="button"
                          disabled
                          className="w-full py-2.5 px-4 bg-red-50 text-red-700 rounded-lg flex items-center justify-center gap-2 text-xs font-semibold cursor-not-allowed"
                        >
                          <MapPinOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>
                            Signal is below the required level — move nearer to the classroom hub
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSessionVerifyClick(session)}
                          className="w-full py-2.5 px-4 bg-blue-800 hover:bg-blue-900 text-white rounded-lg flex items-center justify-center gap-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                        >
                          {session.requireBiometric ? (
                            <>
                              <Fingerprint className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>Verify Biometrics &amp; Confirm Attendance</span>
                            </>
                          ) : (
                            <>
                              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>Confirm Presence via BLE</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right 5 Columns: Semester Attendance Score + Recent Ledger Summary */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">Semester Attendance Score</h2>
              {stats.totalSessions > 0 ? (
                <span className={`text-xs font-semibold ${stats.percentage >= 75 ? 'text-emerald-700' : 'text-red-700'}`}>
                  {stats.percentage >= 75 ? 'Eligible for Exams' : 'Attendance Shortage'}
                </span>
              ) : (
                <span className="text-xs font-semibold text-slate-500">No classes conducted yet</span>
              )}
            </div>

            {stats.totalSessions > 0 ? (
              <AttendanceProgressBar percentage={stats.percentage} label={`${stats.attendedCount} of ${stats.totalSessions} Classes Attended`} />
            ) : (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
                No attendance percentage is available until faculty starts and closes the first class session.
              </div>
            )}

            <p className="text-xs text-slate-500">
              {stats.totalSessions > 0
                ? 'Minimum 75% attendance across conducted sessions is required for semester examination eligibility.'
                : 'When class sessions begin, your verified attendance percentage will appear here.'}
            </p>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-bold text-slate-900">My Attendance Ledger</h2>
                <p className="text-xs text-slate-500 tabular-nums">
                  {studentRecords.length}{' '}
                  {studentRecords.length === 1 ? 'class verified' : 'classes verified'}
                </p>
              </div>
              <button
                type="button"
                onClick={onNavigateHistory}
                className="text-xs font-semibold text-blue-800 hover:underline whitespace-nowrap cursor-pointer"
              >
                Full Ledger
              </button>
            </div>

            {studentRecords.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                No verified attendance records logged for {studentProfile.usn || 'your USN'} yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {studentRecords.slice(0, 4).map((rec) => (
                  <div
                    key={rec.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {rec.subjectCode} — {rec.subjectName}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {rec.dateString} · {rec.timeString || 'Verified'}
                      </p>
                    </div>
                    <StatusIndicator status={rec.status} />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Course Subject-Wise Attendance Breakdown */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-900 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Course Subject-Wise Attendance Breakdown
              </h2>
              <p className="text-xs text-slate-500">
                Detailed attendance rate and examination eligibility status (75% cutoff) per course
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-slate-600 bg-slate-50 px-3 py-1.5 rounded-lg border border-slate-200 tabular-nums">
            {subjectStats.filter((s) => s.status === 'ELIGIBLE').length} of {subjectStats.length}{' '}
            Courses Eligible
          </span>
        </div>

        {subjectStats.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">No course subjects configured for your section.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {subjectStats.map((sub) => {
              const isEligible = sub.status === 'ELIGIBLE';
              const pctColor =
                sub.percentage >= 75
                  ? 'text-emerald-700'
                  : sub.percentage >= 65
                    ? 'text-amber-700'
                    : 'text-red-700';

              return (
                <div
                  key={sub.subjectCode}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50/40 space-y-3 flex flex-col justify-between hover:border-slate-300 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-blue-900 px-2 py-0.5 bg-blue-100 rounded">
                        {sub.subjectCode}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                          isEligible
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {isEligible ? (
                          <>
                            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                            <span>Eligible</span>
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            <span>Shortage</span>
                          </>
                        )}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 line-clamp-1">{sub.subjectName}</h3>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="text-slate-500 tabular-nums">
                        {sub.attendedCount} of {sub.totalConducted} classes attended
                      </span>
                      <span className={`text-base font-bold tabular-nums ${pctColor}`}>
                        {sub.percentage}%
                      </span>
                    </div>

                    <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          sub.percentage >= 75
                            ? 'bg-emerald-600'
                            : sub.percentage >= 65
                              ? 'bg-amber-500'
                              : 'bg-red-600'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, sub.percentage))}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Real-Time Hardware Biometric Identity Verification Dialog (Only triggered when requireBiometric is ON) */}
      <ModalShell
        isOpen={biometricTarget !== null}
        title="Biometric Identity Verification"
        subtitle={
          biometricTarget
            ? `Real-time hardware verification for ${biometricTarget.subjectCode} (${biometricTarget.signalName})`
            : undefined
        }
        onClose={() => {
          if (!biometricScanning) {
            setBiometricError(null);
            setBiometricIframeBlocked(false);
            setBiometricTarget(null);
          }
        }}
      >
        <div className="space-y-4">
          <div className="flex items-start gap-4 p-4 bg-amber-50/70 border border-amber-200 rounded-xl">
            <Fingerprint className="w-8 h-8 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 text-xs text-slate-700">
              <p className="text-sm font-semibold text-slate-900">
                Verify Fingerprint, Face ID, or Device Screen Lock
              </p>
              <p>
                Triggers your device&apos;s real hardware biometric prompt for{' '}
                <strong>{studentProfile.name}</strong> (
                <span className="font-mono">{studentProfile.usn}</span>) within classroom BLE range
                ({biometricTarget?.rssi} dBm) and binds unique participation to this device.
              </p>
            </div>
          </div>

          {biometricError && (
            <div className="space-y-2">
              <p role="alert" className="text-xs font-medium text-red-600">
                {biometricError}
              </p>
              {biometricIframeBlocked && (
                <a
                  href={directAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Open in Direct Browser Tab for Fingerprint / Face ID</span>
                </a>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {hasRegisteredAccountPasskey(studentProfile.usn.trim().toUpperCase()) ? (
              <button
                type="button"
                disabled={biometricScanning}
                onClick={() => void runBiometricVerification(true)}
                className="text-xs font-semibold text-blue-800 hover:underline cursor-pointer"
              >
                Re-enroll Device Biometrics
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                disabled={biometricScanning}
                onClick={() => {
                  setBiometricError(null);
                  setBiometricIframeBlocked(false);
                  setBiometricTarget(null);
                }}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={biometricScanning}
                onClick={() => void runBiometricVerification(false)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                <Fingerprint className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {biometricScanning ? 'Verifying Biometrics...' : 'Authenticate & Check In'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </ModalShell>
    </div>
  );
}

export function StudentProfileView({ onSaved }: { onSaved: () => void }) {
  const {
    academicSession,
    academicYear,
    studentProfile,
    saveStudentProfile,
    changeAuthenticatedPassword,
    revealAuthenticatedRecoveryKey,
    rotateAuthenticatedRecoveryKey,
  } = useSmartAttend();

  const [usn, setUsn] = useState(studentProfile.usn);
  const [name, setName] = useState(studentProfile.name);
  const [email, setEmail] = useState(studentProfile.email);
  const [error, setError] = useState<string | null>(null);

  // Strong Password & Recovery Security State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrPw, setShowCurrPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfPw, setShowConfPw] = useState(false);
  const [securityBanner, setSecurityBanner] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [keyVerifyPassword, setKeyVerifyPassword] = useState('');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [enrollingPasskey, setEnrollingPasskey] = useState(false);
  const [passkeyActive, setPasskeyActive] = useState(() =>
    hasRegisteredAccountPasskey(studentProfile.usn.trim().toUpperCase()),
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateStudentCredentials({ usn, name, email });
    if (err) {
      setError(err);
      return;
    }
    saveStudentProfile({
      usn,
      name,
      email,
      className: studentProfile.className || 'Not assigned',
      section: studentProfile.section || 'Not assigned',
    });
    onSaved();
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await changeAuthenticatedPassword({
      currentPassword,
      newPassword,
      confirmPassword,
    });
    if (!res.ok) {
      setSecurityBanner({ ok: false, text: res.error });
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setSecurityBanner({ ok: true, text: res.message });
  };

  const handlePasswordResetEmail = async () => {
    const res = await requestPasswordReset(keyVerifyPassword.trim() || studentProfile.email);
    setSecurityBanner(res.ok
      ? { ok: true, text: 'Password-reset email sent. Check your inbox and spam folder.' }
      : { ok: false, text: res.error });
  };

  const handleEnrollPasskey = async () => {
    const cleanUsn = studentProfile.usn.trim().toUpperCase();
    if (!cleanUsn) {
      setSecurityBanner({ ok: false, text: 'Save your USN first before enrolling a passkey.' });
      return;
    }
    setEnrollingPasskey(true);
    setSecurityBanner(null);
    const res = await enrollAccountSecurityPasskey({
      accountKey: cleanUsn,
      displayName: `${studentProfile.name} (${cleanUsn})`,
    });
    setEnrollingPasskey(false);
    if (!res.ok) {
      setSecurityBanner({
        ok: false,
        text: res.error || 'Passkey enrollment cancelled or unavailable.',
      });
      return;
    }
    setPasskeyActive(true);
    setSecurityBanner({
      ok: true,
      text: 'Device Passkey enrolled for secure multi-factor password recovery.',
    });
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
          Student Scholar Credentials &amp; Security
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          Update your identity credentials and protect your password &amp; Private Recovery Key.
          Academic session and year settings are managed exclusively by faculty.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4"
        noValidate
      >
        <h2 className="text-base font-bold text-slate-900">Identity Profile</h2>
        <div>
          <label htmlFor="profile-usn" className="block text-xs font-semibold text-slate-700 mb-1">
            University Seat Number (USN) *
          </label>
          <input
            id="profile-usn"
            type="text"
            value={usn}
            onChange={(e) => {
              setUsn(e.target.value.toUpperCase());
              setError(null);
            }}
            placeholder="USN"
            className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
          />
        </div>

        <div>
          <label htmlFor="profile-name" className="block text-xs font-semibold text-slate-700 mb-1">
            Full Name (as per college ID) *
          </label>
          <input
            id="profile-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            placeholder="FULL NAME"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
          />
        </div>

        <div>
          <label
            htmlFor="profile-email"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Gmail / Institutional Email *
          </label>
          <input
            id="profile-email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(null);
            }}
            placeholder="INSTITUTIONAL EMAIL"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
          />
        </div>

        {/* Read-only Faculty-Managed Academic Session & Year */}
        <div className="pt-2 border-t border-slate-100 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span className="font-semibold text-slate-700">Assigned Session &amp; Year</span>
            <span>Read-Only (Faculty Managed)</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="px-3.5 py-2.5 bg-slate-50 text-slate-600 rounded-lg tabular-nums">
              Academic Session: <strong className="text-slate-900">{academicSession}</strong>
            </div>
            <div className="px-3.5 py-2.5 bg-slate-50 text-slate-600 rounded-lg">
              Batch:{' '}
              <strong className="text-slate-900">
                {studentProfile.className || 'Not assigned'} · {studentProfile.section || 'Not assigned'}
              </strong>
            </div>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-600">
            {error}
          </p>
        )}

        <div className="pt-2">
          <button
            type="submit"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Save Credentials</span>
          </button>
        </div>
      </form>

      {/* Account Password & Multi-Factor Recovery Security Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Account Password &amp; Recovery Security
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Changing your password requires your current password. Password recovery from the login
            screen requires your unique Private Recovery Key or Enrolled Device Passkey so no other
            person can reset your account.
          </p>
        </div>

        {securityBanner && (
          <div
            role="status"
            className={`p-3 rounded-lg text-xs font-medium ${
              securityBanner.ok
                ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}
          >
            {securityBanner.text}
          </div>
        )}

        <form onSubmit={handlePasswordChange} className="space-y-3.5" noValidate>
          <div>
            <label
              htmlFor="stu-curr-pw"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Current Password *
            </label>
            <div className="relative">
              <input
                id="stu-curr-pw"
                type={showCurrPw ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setSecurityBanner(null);
                }}
                placeholder="Enter current password"
                className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() => setShowCurrPw((v) => !v)}
                aria-label={showCurrPw ? 'Hide current password' : 'Show current password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                {showCurrPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="stu-new-pw"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                New Strong Password *
              </label>
              <div className="relative">
                <input
                  id="stu-new-pw"
                  type={showNewPw ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setSecurityBanner(null);
                  }}
                  placeholder="8+ characters with upper, lower, number & symbol"
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((v) => !v)}
                  aria-label={showNewPw ? 'Hide new password' : 'Show new password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="stu-conf-pw"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Confirm New Password *
              </label>
              <div className="relative">
                <input
                  id="stu-conf-pw"
                  type={showConfPw ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setSecurityBanner(null);
                  }}
                  placeholder="Re-enter new password"
                  className="w-full pl-3.5 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => setShowConfPw((v) => !v)}
                  aria-label={showConfPw ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  {showConfPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <PasswordRequirementChecklist password={newPassword} confirmation={confirmPassword} />

          <button
            type="submit"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Change Password Securely</span>
          </button>
        </form>

        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              Password Recovery &amp; Device Passkey
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Password recovery is handled securely by Firebase email. Device passkey uses Android
              fingerprint, face, or secure device lock verification.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              aria-label="Student email for password reset"
              value={keyVerifyPassword}
              onChange={(e) => setKeyVerifyPassword(e.target.value)}
              placeholder="INSTITUTIONAL EMAIL"
              className="flex-1 px-3.5 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={handlePasswordResetEmail}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Send Reset Email</span>
            </button>
          </div>

          {revealedKey && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-600">Your Private Recovery Key:</span>
              <span className="font-mono font-bold text-blue-900 select-all">{revealedKey}</span>
            </div>
          )}

          <button
            type="button"
            disabled={enrollingPasskey}
            onClick={handleEnrollPasskey}
            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <Fingerprint className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
            <span>
              {enrollingPasskey
                ? 'Enrolling Device Passkey...'
                : passkeyActive
                  ? 'Re-Enroll Device Passkey (Active)'
                  : 'Enroll Device Passkey for Password Recovery'}
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}

export function StudentHistoryView() {
  const { academicSession, academicYear, studentProfile, records, sessions, subjects } =
    useSmartAttend();
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('ALL');

  const studentRecords = useMemo(() => {
    const cleanUsn = studentProfile.usn.trim().toUpperCase();
    if (!cleanUsn) return [];
    return records.filter((r) => r.studentUsn.toUpperCase() === cleanUsn);
  }, [records, studentProfile.usn]);

  const distinctDates = useMemo(() => {
    const unique = Array.from(new Set(studentRecords.map((r) => r.dateString))).sort((a, b) =>
      b.localeCompare(a),
    );
    return ['ALL', ...unique];
  }, [studentRecords]);

  const subjectStats = useMemo(
    () => calculateStudentSubjectStats(studentProfile.usn, subjects, sessions, records),
    [studentProfile.usn, subjects, sessions, records],
  );

  const filtered = useMemo(
    () => filterAttendanceRecords(studentRecords, subjectFilter, dateFilter),
    [studentRecords, subjectFilter, dateFilter],
  );

  const handleExport = async () => {
    const csv = exportAttendanceCsv(filtered, {
      academicSession,
      academicYear,
      sessions,
      subjects,
    });
    await downloadCsv(
      `lektiom_${studentProfile.usn.toLowerCase() || 'student'}_${subjectFilter.toLowerCase()}_ledger.csv`,
      csv,
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">My Attendance Ledger</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 tabular-nums">
            {filtered.length} verified classes recorded (read-only official ledger)
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={filtered.length === 0}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Download CSV</span>
        </button>
      </div>

      {/* Subject-Wise Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {subjectStats.map((sub) => {
          const isSelected = subjectFilter === sub.subjectCode;
          const isEligible = sub.status === 'ELIGIBLE';
          return (
            <button
              key={sub.subjectCode}
              type="button"
              onClick={() => setSubjectFilter(isSelected ? 'ALL' : sub.subjectCode)}
              className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                isSelected
                  ? 'border-blue-800 bg-blue-50/70 ring-2 ring-blue-700'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-blue-900 px-2 py-0.5 bg-blue-100 rounded">
                  {sub.subjectCode}
                </span>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    isEligible
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  {isEligible ? 'Eligible' : 'Shortage'}
                </span>
              </div>
              <p className="text-xs font-bold text-slate-900 mt-1 truncate">{sub.subjectName}</p>
              <div className="flex items-baseline justify-between mt-2 text-xs">
                <span className="text-slate-500 tabular-nums">
                  {sub.attendedCount} / {sub.totalConducted} classes
                </span>
                <span
                  className={`font-bold tabular-nums ${
                    isEligible ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {sub.percentage}%
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setSubjectFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              subjectFilter === 'ALL'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Subjects
          </button>
          {subjects.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => setSubjectFilter(sub.code)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                subjectFilter === sub.code
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {sub.code}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="student-date-filter" className="text-xs font-semibold text-slate-600">
            Date:
          </label>
          <select
            id="student-date-filter"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="flex-1 sm:flex-initial px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
          >
            {distinctDates.map((d) => (
              <option key={d} value={d}>
                {d === 'ALL' ? 'All Dates' : d}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyStatePanel
          title="No Attendance Records Found"
          description="You have not checked into any classes matching the selected filters yet."
        />
      ) : (
        <>
          {/* Mobile Ledger Cards (< md) */}
          <div className="md:hidden bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
            {filtered.map((rec) => (
              <div key={rec.id} className="p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      <span className="font-mono text-blue-900">{rec.subjectCode}</span> —{' '}
                      {rec.subjectName}
                    </p>
                    <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                      {rec.dateString} · {rec.timeString || 'Recorded'}
                    </p>
                  </div>
                  <StatusIndicator status={rec.status} />
                </div>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <VerificationLabel
                    method={rec.verificationMethod}
                    isBiometricVerified={rec.isBiometricVerified}
                    rssi={rec.rssi}
                  />
                  <span className="text-[11px] text-slate-400">Read-Only</span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Ledger Table (>= md) */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Course Subject</th>
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">Verification Method</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Ledger Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filtered.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4">
                        <span className="font-mono text-xs font-bold text-blue-900">
                          {rec.subjectCode}
                        </span>
                        <span className="ml-2 font-semibold text-slate-900">{rec.subjectName}</span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        {rec.dateString} · {rec.timeString || 'Recorded'}
                      </td>
                      <td className="py-3.5 px-4">
                        <VerificationLabel
                          method={rec.verificationMethod}
                          isBiometricVerified={rec.isBiometricVerified}
                          rssi={rec.rssi}
                        />
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusIndicator status={rec.status} />
                      </td>
                      <td className="py-3.5 px-4 text-right text-xs text-slate-400 whitespace-nowrap">
                        Official Read-Only
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
