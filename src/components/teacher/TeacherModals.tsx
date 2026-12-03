import React, { useEffect, useState } from 'react';
import {
  AttendanceRecord,
  AttendanceStatus,
  ClassSession,
  Student,
  StudentProfile,
  Subject,
} from '../../types/attendance';
import {
  formatShortDayLabel,
  validateStudentCredentials,
  validateSubjectInput,
} from '../../lib/attendanceLogic';
import { formatRangeLabel, RANGE_PRESETS } from '../../lib/protocol';
import { ModalShell } from '../CommonUI';

export function SubjectFormModal({
  isOpen,
  initialSubject,
  onClose,
  onSave,
}: {
  isOpen: boolean;
  initialSubject: Subject | null;
  onClose: () => void;
  onSave: (data: {
    code: string;
    name: string;
    className: string;
    section: string;
    scheduleTime: string;
    roomNumber: string;
    defaultSignalName: string;
    requireBiometric: boolean;
  }) => void;
}) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [className, setClassName] = useState('3rd Year CSE');
  const [section, setSection] = useState('Section A');
  const [scheduleTime, setScheduleTime] = useState('09:00 AM - 10:00 AM');
  const [roomNumber, setRoomNumber] = useState('Room 302');
  const [signalName, setSignalName] = useState('');
  const [requireBiometric, setRequireBiometric] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialSubject) {
      setCode(initialSubject.code);
      setName(initialSubject.name);
      setClassName(initialSubject.className);
      setSection(initialSubject.section);
      setScheduleTime(initialSubject.scheduleTime);
      setRoomNumber(initialSubject.roomNumber);
      setSignalName(initialSubject.defaultSignalName);
      setRequireBiometric(initialSubject.requireBiometric);
    } else {
      setCode('');
      setName('');
      setClassName('3rd Year CSE');
      setSection('Section A');
      setScheduleTime('09:00 AM - 10:00 AM');
      setRoomNumber('Room 302');
      setSignalName('');
      setRequireBiometric(true);
    }
    setError(null);
  }, [initialSubject, isOpen]);

  const handleCodeChange = (val: string) => {
    const upper = val.toUpperCase();
    setCode(upper);
    setError(null);
    if (!initialSubject && (!signalName || signalName.startsWith('ESP32-'))) {
      setSignalName(upper.trim() ? `ESP32-${upper.trim()}` : '');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validationErr = validateSubjectInput({ code, name, scheduleTime });
    if (validationErr) {
      setError(validationErr);
      return;
    }
    onSave({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      className: className.trim() || '3rd Year CSE',
      section: section.trim() || 'Section A',
      scheduleTime: scheduleTime.trim(),
      roomNumber: roomNumber.trim() || 'Room 302',
      defaultSignalName: signalName.trim() || `ESP32-${code.trim().toUpperCase()}`,
      requireBiometric,
    });
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      title={initialSubject ? 'Edit Subject & Schedule' : 'Add Subject with Schedule'}
      subtitle="Configure course code, lecture schedule, room, and ESP32 beacon identifier."
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="sub-code" className="block text-xs font-semibold text-slate-700 mb-1">
              Subject Code *
            </label>
            <input
              id="sub-code"
              type="text"
              value={code}
              onChange={(e) => handleCodeChange(e.target.value)}
              placeholder="e.g. CS404"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            />
          </div>
          <div>
            <label htmlFor="sub-room" className="block text-xs font-semibold text-slate-700 mb-1">
              Lecture Hall / Room
            </label>
            <input
              id="sub-room"
              type="text"
              value={roomNumber}
              onChange={(e) => setRoomNumber(e.target.value)}
              placeholder="e.g. Hall 302"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            />
          </div>
        </div>

        <div>
          <label htmlFor="sub-name" className="block text-xs font-semibold text-slate-700 mb-1">
            Subject Name *
          </label>
          <input
            id="sub-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            placeholder="e.g. Operating Systems"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="sub-class" className="block text-xs font-semibold text-slate-700 mb-1">
              Class / Year
            </label>
            <input
              id="sub-class"
              type="text"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="3rd Year CSE"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            />
          </div>
          <div>
            <label
              htmlFor="sub-section"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Section
            </label>
            <input
              id="sub-section"
              type="text"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              placeholder="Section A"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="sub-time" className="block text-xs font-semibold text-slate-700 mb-1">
              Lecture Time Slot *
            </label>
            <input
              id="sub-time"
              type="text"
              value={scheduleTime}
              onChange={(e) => {
                setScheduleTime(e.target.value);
                setError(null);
              }}
              placeholder="09:00 AM - 10:00 AM"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            />
          </div>
          <div>
            <label htmlFor="sub-signal" className="block text-xs font-semibold text-slate-700 mb-1">
              ESP32 Beacon Signal Name
            </label>
            <input
              id="sub-signal"
              type="text"
              value={signalName}
              onChange={(e) => setSignalName(e.target.value)}
              placeholder="ESP32-CS404"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            />
          </div>
        </div>

        <label className="flex items-center justify-between gap-4 pt-2 cursor-pointer">
          <div>
            <span className="block text-sm font-semibold text-slate-800">
              Biometric Verification Required
            </span>
            <span className="block text-xs text-slate-500">
              Require student fingerprint or passkey identity scan during check-in
            </span>
          </div>
          <input
            type="checkbox"
            checked={requireBiometric}
            onChange={(e) => setRequireBiometric(e.target.checked)}
            className="w-4 h-4 accent-blue-800 rounded cursor-pointer"
          />
        </label>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-600">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {initialSubject ? 'Update Subject' : 'Create Subject'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function StartSessionModal({
  isOpen,
  subjects,
  onClose,
  onStart,
}: {
  isOpen: boolean;
  subjects: Subject[];
  onClose: () => void;
  onStart: (params: {
    subject: Subject;
    classIdentifier: string;
    signalName: string;
    requireBiometric: boolean;
  }) => void;
}) {
  const [selectedId, setSelectedId] = useState<number>(subjects[0]?.id ?? 0);
  const [classIdentifier, setClassIdentifier] = useState('');
  const [signalName, setSignalName] = useState('');
  const [requireBiometric, setRequireBiometric] = useState(true);

  const selectedSubject = subjects.find((s) => s.id === selectedId) ?? subjects[0] ?? null;

  useEffect(() => {
    if (!selectedSubject) return;
    setSelectedId(selectedSubject.id);
    setClassIdentifier(`${selectedSubject.code}-${formatShortDayLabel(Date.now())}-LEC`);
    setSignalName(selectedSubject.defaultSignalName);
    setRequireBiometric(selectedSubject.requireBiometric);
  }, [selectedSubject?.id, isOpen]);

  return (
    <ModalShell
      isOpen={isOpen}
      title="Start Class Attendance Session"
      subtitle="Select a subject to broadcast a live BLE attendance PIN and signal."
      onClose={onClose}
    >
      {subjects.length === 0 ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Please add at least one subject first before starting a class attendance session.
          </p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-800 rounded-lg cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!selectedSubject) return;
            onStart({
              subject: selectedSubject,
              classIdentifier,
              signalName,
              requireBiometric,
            });
            onClose();
          }}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="select-session-subject"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Course Subject
            </label>
            <select
              id="select-session-subject"
              value={selectedSubject?.id ?? ''}
              onChange={(e) => setSelectedId(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            >
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.code} — {sub.name} ({sub.section})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="session-class-id"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Class / Day Identifier
              </label>
              <input
                id="session-class-id"
                type="text"
                value={classIdentifier}
                onChange={(e) => setClassIdentifier(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
              />
            </div>
            <div>
              <label
                htmlFor="session-signal-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                ESP32 Bluetooth Signal Name
              </label>
              <input
                id="session-signal-name"
                type="text"
                value={signalName}
                onChange={(e) => setSignalName(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
              />
            </div>
          </div>

          <label className="flex items-center justify-between gap-4 pt-1 cursor-pointer">
            <div>
              <span className="block text-sm font-semibold text-slate-800">
                Require Biometric Verification
              </span>
              <span className="block text-xs text-slate-500">
                Students must verify fingerprint / device passkey before check-in
              </span>
            </div>
            <input
              type="checkbox"
              checked={requireBiometric}
              onChange={(e) => setRequireBiometric(e.target.checked)}
              className="w-4 h-4 accent-blue-800 rounded cursor-pointer"
            />
          </label>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap cursor-pointer"
            >
              Broadcast &amp; Start
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}

export function EditSessionModal({
  isOpen,
  session,
  onClose,
  onUpdate,
}: {
  isOpen: boolean;
  session: ClassSession | null;
  onClose: () => void;
  onUpdate: (updated: ClassSession) => void;
}) {
  const [signalName, setSignalName] = useState(session?.signalName ?? '');
  const [requireBiometric, setRequireBiometric] = useState(session?.requireBiometric ?? false);
  const [maxRangeMeters, setMaxRangeMeters] = useState(session?.maxRangeMeters ?? 10);
  const [rssiCutoffDbm, setRssiCutoffDbm] = useState(session?.rssiCutoffDbm ?? -74);

  useEffect(() => {
    if (session) {
      setSignalName(session.signalName);
      setRequireBiometric(session.requireBiometric);
      setMaxRangeMeters(session.maxRangeMeters);
      setRssiCutoffDbm(session.rssiCutoffDbm);
    }
  }, [session, isOpen]);

  if (!session) return null;

  return (
    <ModalShell
      isOpen={isOpen}
      title="Edit Active Session Configuration"
      subtitle={`${session.subjectCode} · ${session.classIdentifier}`}
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onUpdate({
            ...session,
            signalName: signalName.trim() || session.signalName,
            requireBiometric,
            maxRangeMeters,
            rssiCutoffDbm,
          });
          onClose();
        }}
        className="space-y-4"
      >
        <div>
          <label
            htmlFor="edit-session-signal"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            ESP32 Signal Name
          </label>
          <input
            id="edit-session-signal"
            type="text"
            value={signalName}
            onChange={(e) => setSignalName(e.target.value)}
            className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
          />
        </div>

        <div>
          <label
            htmlFor="edit-session-range"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Classroom BLE Range (Faculty Only)
          </label>
          <select
            id="edit-session-range"
            value={String(maxRangeMeters)}
            onChange={(e) => {
              const meters = Number(e.target.value);
              const preset = Object.values(RANGE_PRESETS).find((p) => p.maxMeters === meters);
              setMaxRangeMeters(meters);
              if (preset) {
                setRssiCutoffDbm(preset.rssiCutoffDbm);
              }
            }}
            className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
          >
            {Object.values(RANGE_PRESETS).map((preset) => (
              <option key={preset.key} value={String(preset.maxMeters)}>
                {preset.title} — {formatRangeLabel(preset.maxMeters)} ({preset.rssiCutoffDbm} dBm)
              </option>
            ))}
          </select>
        </div>

        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <span className="block text-sm font-semibold text-slate-800">Require Biometric</span>
            <span className="block text-xs text-slate-500">
              Mandatory biometric identity confirmation
            </span>
          </div>
          <input
            type="checkbox"
            checked={requireBiometric}
            onChange={(e) => setRequireBiometric(e.target.checked)}
            className="w-4 h-4 accent-blue-800 rounded cursor-pointer"
          />
        </label>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer"
          >
            Save Changes
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ClassroomManualAttendanceModal({
  isOpen,
  session,
  students,
  sessionRecords,
  onClose,
  onQuickMark,
  onSubmitWalkIn,
}: {
  isOpen: boolean;
  session: ClassSession | null;
  students: Student[];
  sessionRecords: AttendanceRecord[];
  onClose: () => void;
  onQuickMark: (student: Student, status: AttendanceStatus) => void;
  onSubmitWalkIn: (params: {
    student: StudentProfile;
    status: AttendanceStatus;
    remarks: string | null;
  }) => { ok: boolean; message: string };
}) {
  const [tab, setTab] = useState<'ROSTER' | 'WALK_IN'>('ROSTER');
  const [usn, setUsn] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [className, setClassName] = useState('3rd Year CSE');
  const [section, setSection] = useState('Section A');
  const [status, setStatus] = useState<AttendanceStatus>('PRESENT');
  const [remarks, setRemarks] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  if (!session) return null;

  const handleWalkInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveEmail =
      email.trim() || (usn.trim() ? `${usn.trim().toLowerCase()}@college.edu` : '');
    const err = validateStudentCredentials({ usn, name, email: effectiveEmail });
    if (err) {
      setFormError(err);
      return;
    }
    const res = onSubmitWalkIn({
      student: {
        usn,
        name,
        email: effectiveEmail,
        className,
        section,
      },
      status,
      remarks: remarks.trim() || null,
    });
    if (!res.ok) {
      setFormError(res.message);
      return;
    }
    setUsn('');
    setName('');
    setEmail('');
    setRemarks('');
    setFormError(null);
    onClose();
  };

  return (
    <ModalShell
      isOpen={isOpen}
      title={`Manual Attendance: ${session.subjectCode}`}
      subtitle={`${session.classIdentifier} · ${session.subjectName}`}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Manual attendance mode"
          className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'ROSTER'}
            onClick={() => setTab('ROSTER')}
            className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'ROSTER' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Class Roster ({students.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'WALK_IN'}
            onClick={() => setTab('WALK_IN')}
            className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'WALK_IN' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Walk-In Entry
          </button>
        </div>

        {tab === 'ROSTER' ? (
          <div className="space-y-2">
            <p className="text-xs text-slate-500">
              Mark enrolled students Present, Late, or Absent for {session.subjectCode}:
            </p>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
              {students.map((st) => {
                const existing = sessionRecords.find(
                  (r) => r.studentUsn.toUpperCase() === st.usn.toUpperCase(),
                );
                return (
                  <div
                    key={st.usn}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-3.5 py-3 bg-white hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{st.name}</p>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono font-medium text-blue-800">{st.usn}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{st.className}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{st.section}</span>
                        {existing && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="font-semibold text-slate-800">
                              Marked {existing.status}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                    <div className="grid grid-cols-3 sm:flex items-center gap-1.5 w-full sm:w-auto shrink-0">
                      <button
                        type="button"
                        aria-label={`Mark ${st.name} Present`}
                        onClick={() => onQuickMark(st, 'PRESENT')}
                        className={`px-2.5 py-2 sm:py-1.5 text-xs font-bold rounded-md transition-colors text-center cursor-pointer ${
                          existing?.status === 'PRESENT'
                            ? 'bg-emerald-700 text-white'
                            : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-600 hover:text-white'
                        }`}
                      >
                        Present
                      </button>
                      <button
                        type="button"
                        aria-label={`Mark ${st.name} Late`}
                        onClick={() => onQuickMark(st, 'LATE')}
                        className={`px-2.5 py-2 sm:py-1.5 text-xs font-bold rounded-md transition-colors text-center cursor-pointer ${
                          existing?.status === 'LATE'
                            ? 'bg-amber-600 text-white'
                            : 'bg-amber-50 text-amber-800 hover:bg-amber-500 hover:text-white'
                        }`}
                      >
                        Late
                      </button>
                      <button
                        type="button"
                        aria-label={`Mark ${st.name} Absent`}
                        onClick={() => onQuickMark(st, 'ABSENT')}
                        className={`px-2.5 py-2 sm:py-1.5 text-xs font-bold rounded-md transition-colors text-center cursor-pointer ${
                          existing?.status === 'ABSENT'
                            ? 'bg-red-700 text-white'
                            : 'bg-red-50 text-red-800 hover:bg-red-600 hover:text-white'
                        }`}
                      >
                        Absent
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end pt-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleWalkInSubmit} className="space-y-3.5" noValidate>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="walkin-usn"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Student USN *
                </label>
                <input
                  id="walkin-usn"
                  type="text"
                  value={usn}
                  onChange={(e) => {
                    setUsn(e.target.value.toUpperCase());
                    setFormError(null);
                  }}
                  placeholder="ENTER USN"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="walkin-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Full Name *
                </label>
                <input
                  id="walkin-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="FULL NAME"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="walkin-email"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Student Email
              </label>
              <input
                id="walkin-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="INSTITUTIONAL EMAIL"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="walkin-class"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Class / Year
                </label>
                <input
                  id="walkin-class"
                  type="text"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label
                  htmlFor="walkin-section"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Section
                </label>
                <input
                  id="walkin-section"
                  type="text"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">Status</span>
              <div className="flex flex-wrap gap-2">
                {(['PRESENT', 'LATE', 'EXCUSED'] as AttendanceStatus[]).map((stOption) => (
                  <button
                    key={stOption}
                    type="button"
                    onClick={() => setStatus(stOption)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      status === stOption
                        ? 'bg-blue-800 text-white border-blue-800'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {stOption}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="walkin-remarks"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Remarks (Optional)
              </label>
              <input
                id="walkin-remarks"
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Lab transfer / Medical note"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-red-600">
                {formError}
              </p>
            )}

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer"
              >
                Confirm Entry
              </button>
            </div>
          </form>
        )}
      </div>
    </ModalShell>
  );
}

export function EnrollStudentModal({
  isOpen,
  onClose,
  onEnroll,
}: {
  isOpen: boolean;
  onClose: () => void;
  onEnroll: (profile: StudentProfile) => void;
}) {
  const [usn, setUsn] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [className, setClassName] = useState('3rd Year CSE');
  const [section, setSection] = useState('Section A');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setUsn('');
      setName('');
      setEmail('');
      setClassName('3rd Year CSE');
      setSection('Section A');
      setError(null);
    }
  }, [isOpen]);

  return (
    <ModalShell
      isOpen={isOpen}
      title="Enroll New Student"
      subtitle="Register a student USN and institutional email into the class roster."
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const validationError = validateStudentCredentials({ usn, name, email });
          if (validationError) {
            setError(validationError);
            return;
          }
          onEnroll({ usn, name, email, className, section });
          onClose();
        }}
        className="space-y-3.5"
        noValidate
      >
        <div>
          <label htmlFor="enroll-usn" className="block text-xs font-semibold text-slate-700 mb-1">
            Student USN *
          </label>
          <input
            id="enroll-usn"
            type="text"
            value={usn}
            onChange={(e) => {
              setUsn(e.target.value.toUpperCase());
              setError(null);
            }}
            placeholder="ENTER USN"
            className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label htmlFor="enroll-name" className="block text-xs font-semibold text-slate-700 mb-1">
            Full Name *
          </label>
          <input
            id="enroll-name"
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            placeholder="FULL NAME"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div>
          <label htmlFor="enroll-email" className="block text-xs font-semibold text-slate-700 mb-1">
            Institutional / Gmail Address *
          </label>
          <input
            id="enroll-email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(null);
            }}
            placeholder="INSTITUTIONAL EMAIL"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="enroll-class"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Class / Year
            </label>
            <input
              id="enroll-class"
              type="text"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label
              htmlFor="enroll-section"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Section
            </label>
            <input
              id="enroll-section"
              type="text"
              value={section}
              onChange={(e) => setSection(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-red-600">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg cursor-pointer"
          >
            Enroll Student
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
