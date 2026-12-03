import React, { useMemo, useState } from 'react';
import { Download, Search, Trash2, UserPlus } from 'lucide-react';
import { useSmartAttend } from '../../context/SmartAttendContext';
import { exportAttendanceCsv, filterAttendanceRecords } from '../../lib/attendanceLogic';
import { downloadCsv } from '../../lib/bleHardware';
import { EmptyStatePanel, StatusIndicator, VerificationLabel } from '../CommonUI';
import { ClassroomManualAttendanceModal } from './TeacherModals';

export function TeacherHistoryView() {
  const {
    academicSession,
    academicYear,
    records,
    subjects,
    sessions,
    activeSession,
    students,
    deleteAttendanceRecord,
    quickMarkStudentAttendance,
    manualAttendanceEntry,
    showNotification,
  } = useSmartAttend();

  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('ALL');
  const [sectionFilter, setSectionFilter] = useState<string>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showManualModal, setShowManualModal] = useState(false);

  const availableDates = useMemo(() => {
    const distinct = Array.from(new Set(records.map((r) => r.dateString))).sort((a, b) =>
      b.localeCompare(a),
    );
    return ['ALL', ...distinct];
  }, [records]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    if (academicYear) set.add(academicYear);
    records.forEach((r) => {
      if (r.className) set.add(r.className);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [academicYear, records]);

  const availableSections = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.section) set.add(r.section);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [records]);

  const filteredRecords = useMemo(
    () =>
      filterAttendanceRecords(
        records,
        subjectFilter,
        dateFilter,
        searchQuery,
        sectionFilter,
        yearFilter,
      ),
    [records, subjectFilter, dateFilter, searchQuery, sectionFilter, yearFilter],
  );

  // Never attach a new manual record to the first historical session.  That
  // could be a session for a subject the faculty member has already deleted.
  const targetSession = useMemo(
    () =>
      activeSession && subjects.some((subject) => subject.id === activeSession.subjectId)
        ? activeSession
        : null,
    [activeSession, subjects],
  );

  const openManualAttendance = () => {
    if (!targetSession) {
      showNotification(
        subjects.length === 0
          ? 'First add a subject before adding an attendance record.'
          : 'Start a session for a saved subject before adding an attendance record.',
      );
      return;
    }
    setShowManualModal(true);
  };

  const handleDownloadCsv = async () => {
    const csv = exportAttendanceCsv(filteredRecords, {
      academicSession,
      academicYear,
      sessions,
      subjects,
    });
    const yLabel = yearFilter !== 'ALL' ? yearFilter.replace(/\s+/g, '_').toLowerCase() : 'all_years';
    const sLabel = sectionFilter !== 'ALL' ? sectionFilter.replace(/\s+/g, '_').toLowerCase() : 'all_sections';
    await downloadCsv(
      `lektiom_attendance_${academicSession}_${yLabel}_${sLabel}_${subjectFilter.toLowerCase()}.csv`,
      csv,
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">Class Attendance Records</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 tabular-nums">
            {filteredRecords.length} verified records matching current filters
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={filteredRecords.length === 0}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Download CSV</span>
          </button>

          <button
            type="button"
            onClick={openManualAttendance}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Add Record</span>
          </button>
        </div>
      </div>

      {/* Filter Bar with Year, Section, Subject, Date, and Search */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label
              htmlFor="history-year-filter"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Academic Year / Class:
            </label>
            <select
              id="history-year-filter"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr === 'ALL' ? 'All Classes / Years' : yr}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="history-section-filter"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Section:
            </label>
            <select
              id="history-section-filter"
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            >
              {availableSections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec === 'ALL' ? 'All Sections' : sec}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="history-subject-filter"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Course Subject:
            </label>
            <select
              id="history-subject-filter"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            >
              <option value="ALL">All Subjects</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.code}>
                  {sub.code} — {sub.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="history-date-filter"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Session Date:
            </label>
            <select
              id="history-date-filter"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            >
              {availableDates.map((d) => (
                <option key={d} value={d}>
                  {d === 'ALL' ? 'All Dates' : d}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="history-search" className="sr-only">
            Search Student or USN
          </label>
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              id="history-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by student name, USN, email, class, or section..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            />
          </div>
        </div>
      </div>

      {/* High-Density Attendance Table */}
      {filteredRecords.length === 0 ? (
        <EmptyStatePanel
          title="No Attendance Records Found"
          description="Records appear here when students check in via BLE & biometric verification or via faculty manual roll-call."
          actionLabel={targetSession ? 'Add Manual Record' : undefined}
          onAction={targetSession ? () => setShowManualModal(true) : undefined}
        />
      ) : (
        <>
          {/* Mobile Card List (< md) */}
          <div className="md:hidden bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
            {filteredRecords.map((rec) => (
              <div key={rec.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">{rec.studentName}</p>
                    <p className="text-xs text-slate-500 break-all">
                      <span className="font-mono font-semibold text-blue-800">{rec.studentUsn}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{rec.studentEmail}</span>
                    </p>
                  </div>
                  <StatusIndicator status={rec.status} />
                </div>

                <p className="text-xs text-slate-600">
                  <span className="font-mono font-semibold text-slate-900">{rec.subjectCode}</span>
                  <span> — {rec.subjectName}</span>
                  <span aria-hidden="true"> · </span>
                  <span>
                    {rec.className} ({rec.section})
                  </span>
                </p>

                <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-xs text-slate-500 tabular-nums">
                      {rec.dateString} · {rec.timeString || 'Logged'}
                    </p>
                    <VerificationLabel
                      method={rec.verificationMethod}
                      isBiometricVerified={rec.isBiometricVerified}
                      rssi={rec.rssi}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteAttendanceRecord(rec.id)}
                    aria-label={`Delete attendance record for ${rec.studentName}`}
                    className="p-2 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Student &amp; USN</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-4">Class &amp; Section</th>
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Verification</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{rec.studentName}</div>
                      <div className="text-xs text-slate-500">
                        <span className="font-mono font-semibold text-blue-800">
                          {rec.studentUsn}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span>{rec.studentEmail}</span>
                      </div>
                      {rec.remarks && (
                        <div className="text-[11px] text-amber-700 mt-0.5">
                          Remarks: {rec.remarks}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-xs font-bold text-slate-900">
                        {rec.subjectCode}
                      </div>
                      <div className="text-xs text-slate-500">{rec.subjectName}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {rec.className} · {rec.section}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      <div>{rec.dateString}</div>
                      <div className="text-slate-400">{rec.timeString || 'Logged'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <VerificationLabel
                        method={rec.verificationMethod}
                        isBiometricVerified={rec.isBiometricVerified}
                        rssi={rec.rssi}
                      />
                    </td>
                    <td className="py-3 px-4">
                      <StatusIndicator status={rec.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => deleteAttendanceRecord(rec.id)}
                        aria-label={`Delete attendance record for ${rec.studentName}`}
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </>
      )}

      <ClassroomManualAttendanceModal
        isOpen={showManualModal}
        session={targetSession}
        students={students}
        sessionRecords={
          targetSession ? records.filter((r) => r.sessionId === targetSession.id) : []
        }
        onClose={() => setShowManualModal(false)}
        onQuickMark={(student, status) => {
          if (targetSession) quickMarkStudentAttendance(targetSession, student, status);
        }}
        onSubmitWalkIn={({ student, status, remarks }) => {
          if (!targetSession) return { ok: false, message: 'No session available.' };
          return manualAttendanceEntry({ session: targetSession, student, status, remarks });
        }}
      />
    </div>
  );
}
