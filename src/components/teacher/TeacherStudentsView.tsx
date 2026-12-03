import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Download,
  Filter,
  GraduationCap,
  Layers,
  Search,
  UserCheck,
  UserPlus,
  Users,
  Edit2,
  Trash2,
} from 'lucide-react';
import { useSmartAttend } from '../../context/SmartAttendContext';
import {
  calculateStudentAttendanceStats,
  calculateStudentSubjectStats,
  exportStudentRosterSummaryCsv,
} from '../../lib/attendanceLogic';
import { EmptyStatePanel, ModalShell } from '../CommonUI';
import { downloadCsv } from '../../lib/bleHardware';
import { Student } from '../../types/attendance';
import { EnrollStudentModal } from './TeacherModals';

export function TeacherStudentsView() {
  const {
    students,
    records,
    sessions,
    subjects,
    academicSession,
    academicYear,
    enrollNewStudent,
    updateEnrolledStudent,
    deleteEnrolledStudent,
  } = useSmartAttend();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedYear, setSelectedYear] = useState<string>('ALL');
  const [selectedSection, setSelectedSection] = useState<string>('ALL');
  const [selectedSubject, setSelectedSubject] = useState<string>('ALL');
  const [eligibilityFilter, setEligibilityFilter] = useState<'ALL' | 'ELIGIBLE' | 'SHORTAGE'>('ALL');
  const [groupBySection, setGroupBySection] = useState<boolean>(true);
  const [showEnrollModal, setShowEnrollModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editName, setEditName] = useState('');
  const [editUsn, setEditUsn] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editBranch, setEditBranch] = useState('');
  const [editSection, setEditSection] = useState('');

  const editStudent = (student: (typeof students)[number]) => {
    const parts = student.className === 'Not assigned' ? [] : student.className.split(/\s+(?=[A-Za-z]{2,}$)/);
    setEditingStudent(student);
    setEditName(student.name);
    setEditUsn(student.usn);
    setEditYear(parts[0] || student.className);
    setEditBranch(parts[1] || '');
    setEditSection(student.section);
  };

  const saveStudentEdit = () => {
    if (!editingStudent) return;
    const className = [editYear.trim(), editBranch.trim()].filter(Boolean).join(' ') || 'Not assigned';
    updateEnrolledStudent({
      ...editingStudent,
      name: editName.trim() || editingStudent.name,
      usn: editUsn.trim() || editingStudent.usn,
      className,
      section: editSection.trim() || 'Not assigned',
    });
    setEditingStudent(null);
  };

  const removeStudent = (student: (typeof students)[number]) => {
    if (window.confirm(`Remove ${student.name} from this faculty roster? Their login account will remain safe.`)) {
      deleteEnrolledStudent(student);
    }
  };

  // Distinct Years and Sections
  const availableYears = useMemo(() => {
    const set = new Set<string>();
    if (academicYear) set.add(academicYear);
    students.forEach((s) => {
      if (s.className) set.add(s.className);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [academicYear, students]);

  const availableSections = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.section) set.add(s.section);
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [students]);

  // Filter and hierarchically sort students (Year -> Section -> USN)
  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return students
      .filter((st) => {
        // Year filter
        if (selectedYear !== 'ALL' && st.className !== selectedYear) return false;
        // Section filter
        if (selectedSection !== 'ALL' && st.section !== selectedSection) return false;
        // Search query
        if (
          q &&
          !st.name.toLowerCase().includes(q) &&
          !st.usn.toLowerCase().includes(q) &&
          !st.email.toLowerCase().includes(q)
        ) {
          return false;
        }

        // Subject / Eligibility filter
        if (selectedSubject !== 'ALL') {
          const subStats = calculateStudentSubjectStats(st.usn, subjects, sessions, records);
          const targetSubStat = subStats.find(
            (s) => s.subjectCode.toUpperCase() === selectedSubject.toUpperCase(),
          );
          if (eligibilityFilter === 'ELIGIBLE' && (targetSubStat?.percentage ?? 100) < 75) {
            return false;
          }
          if (eligibilityFilter === 'SHORTAGE' && (targetSubStat?.percentage ?? 100) >= 75) {
            return false;
          }
        } else if (eligibilityFilter !== 'ALL') {
          const overall = calculateStudentAttendanceStats(st.usn, records, sessions);
          if (eligibilityFilter === 'ELIGIBLE' && overall.percentage < 75) return false;
          if (eligibilityFilter === 'SHORTAGE' && overall.percentage >= 75) return false;
        }

        return true;
      })
      .sort((a, b) => {
        // Strict Year -> Section -> USN hierarchical ordering
        const classComp = (a.className || '').localeCompare(b.className || '');
        if (classComp !== 0) return classComp;
        const secComp = (a.section || '').localeCompare(b.section || '');
        if (secComp !== 0) return secComp;
        const usnComp = (a.usn || '').localeCompare(b.usn || '');
        if (usnComp !== 0) return usnComp;
        return a.name.localeCompare(b.name);
      });
  }, [
    students,
    searchQuery,
    selectedYear,
    selectedSection,
    selectedSubject,
    eligibilityFilter,
    subjects,
    sessions,
    records,
  ]);

  // Grouped by Year and Section for structured teacher analysis
  const groupedSections = useMemo(() => {
    const map = new Map<
      string,
      {
        year: string;
        section: string;
        students: typeof filteredStudents;
        totalSessions: number;
        avgAttendance: number;
        defaultersCount: number;
      }
    >();

    for (const st of filteredStudents) {
      const year = st.className || academicYear || 'General';
      const sec = st.section || 'General Section';
      const key = `${year} — ${sec}`;

      if (!map.has(key)) {
        map.set(key, {
          year,
          section: sec,
          students: [],
          totalSessions: sessions.length,
          avgAttendance: 0,
          defaultersCount: 0,
        });
      }
      map.get(key)!.students.push(st);
    }

    // Compute metrics per section group
    map.forEach((grp) => {
      let sumPct = 0;
      let defaulters = 0;
      grp.students.forEach((st) => {
        if (selectedSubject !== 'ALL') {
          const subStats = calculateStudentSubjectStats(st.usn, subjects, sessions, records);
          const target = subStats.find(
            (s) => s.subjectCode.toUpperCase() === selectedSubject.toUpperCase(),
          );
          const pct = target ? target.percentage : 100;
          sumPct += pct;
          if (pct < 75) defaulters++;
        } else {
          const overall = calculateStudentAttendanceStats(st.usn, records, sessions);
          sumPct += overall.percentage;
          if (overall.percentage < 75) defaulters++;
        }
      });
      grp.avgAttendance = grp.students.length ? Math.round(sumPct / grp.students.length) : 0;
      grp.defaultersCount = defaulters;
    });

    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredStudents, academicYear, sessions, selectedSubject, subjects, records]);

  // Overall batch statistics for quick teacher analysis
  const batchStats = useMemo(() => {
    const total = filteredStudents.length;
    let sumPct = 0;
    let defaulters = 0;

    filteredStudents.forEach((st) => {
      if (selectedSubject !== 'ALL') {
        const subStats = calculateStudentSubjectStats(st.usn, subjects, sessions, records);
        const target = subStats.find(
          (s) => s.subjectCode.toUpperCase() === selectedSubject.toUpperCase(),
        );
        const pct = target ? target.percentage : 100;
        sumPct += pct;
        if (pct < 75) defaulters++;
      } else {
        const overall = calculateStudentAttendanceStats(st.usn, records, sessions);
        sumPct += overall.percentage;
        if (overall.percentage < 75) defaulters++;
      }
    });

    return {
      total,
      avgPct: total ? Math.round(sumPct / total) : 0,
      defaulters,
      eligible: total - defaulters,
    };
  }, [filteredStudents, selectedSubject, subjects, sessions, records]);

  const handleDownloadRosterSummaryCsv = async () => {
    const csv = exportStudentRosterSummaryCsv({
      students: filteredStudents,
      subjects,
      sessions,
      records,
      academicSession,
      academicYear,
    });
    const yearLabel = selectedYear !== 'ALL' ? selectedYear.replace(/\s+/g, '_').toLowerCase() : 'all_years';
    const secLabel = selectedSection !== 'ALL' ? selectedSection.replace(/\s+/g, '_').toLowerCase() : 'all_sections';
    const subLabel = selectedSubject !== 'ALL' ? selectedSubject.toLowerCase() : 'all_subjects';
    await downloadCsv(
      `lektiom_roster_${yearLabel}_${secLabel}_${subLabel}.csv`,
      csv,
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Quick Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Student Attendance Analysis Roster
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5 tabular-nums">
            Hierarchically organized by Academic Year, Section, and Subject
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadRosterSummaryCsv}
            disabled={filteredStudents.length === 0}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer shadow-xs"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Download Section &amp; Subject CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowEnrollModal(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Enroll Student</span>
          </button>
        </div>
      </div>

      {/* Analytics KPI Ribbon for Quick Faculty Analysis */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Enrolled Students</p>
            <p className="text-xl font-bold text-slate-900 mt-0.5 tabular-nums">
              {batchStats.total}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {selectedSection === 'ALL' ? 'Across all sections' : selectedSection}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-blue-800 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Average Attendance</p>
            <p
              className={`text-xl font-bold mt-0.5 tabular-nums ${
                batchStats.avgPct >= 75
                  ? 'text-emerald-700'
                  : batchStats.avgPct >= 65
                    ? 'text-amber-700'
                    : 'text-red-700'
              }`}
            >
              {batchStats.avgPct}%
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {selectedSubject === 'ALL' ? 'All subjects aggregate' : `${selectedSubject} average`}
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Exam Eligible</p>
            <p className="text-xl font-bold text-emerald-700 mt-0.5 tabular-nums">
              {batchStats.eligible}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">&ge; 75% Attendance</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Shortage Defaulters</p>
            <p
              className={`text-xl font-bold mt-0.5 tabular-nums ${
                batchStats.defaulters > 0 ? 'text-red-700' : 'text-slate-900'
              }`}
            >
              {batchStats.defaulters}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">&lt; 75% Mandatory Cutoff</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-red-50 text-red-800 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Multi-Dimensional Filter Control Bar (Year, Section, Subject, Eligibility, Search) */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wider">
            <Filter className="w-3.5 h-3.5 text-blue-800" aria-hidden="true" />
            <span>Roster Analysis Controls</span>
          </div>
          <button
            type="button"
            onClick={() => setGroupBySection((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              groupBySection
                ? 'bg-blue-50 text-blue-900 border border-blue-200'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{groupBySection ? 'Grouped by Year & Section' : 'Flat Master Table'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Year / Class Filter */}
          <div>
            <label htmlFor="filter-year" className="block text-xs font-semibold text-slate-700 mb-1">
              Class / Academic Year:
            </label>
            <select
              id="filter-year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            >
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr === 'ALL' ? 'All Classes / Years' : yr}
                </option>
              ))}
            </select>
          </div>

          {/* Section Filter */}
          <div>
            <label htmlFor="filter-section" className="block text-xs font-semibold text-slate-700 mb-1">
              Section:
            </label>
            <select
              id="filter-section"
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            >
              {availableSections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec === 'ALL' ? 'All Sections (A & B)' : sec}
                </option>
              ))}
            </select>
          </div>

          {/* Subject Filter */}
          <div>
            <label htmlFor="filter-subject" className="block text-xs font-semibold text-slate-700 mb-1">
              Course Subject:
            </label>
            <select
              id="filter-subject"
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            >
              <option value="ALL">All Subjects (Subject-Wise Overview)</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.code}>
                  {sub.code} — {sub.name}
                </option>
              ))}
            </select>
          </div>

          {/* Eligibility Filter */}
          <div>
            <label htmlFor="filter-eligibility" className="block text-xs font-semibold text-slate-700 mb-1">
              Eligibility Status:
            </label>
            <select
              id="filter-eligibility"
              value={eligibilityFilter}
              onChange={(e) =>
                setEligibilityFilter(e.target.value as 'ALL' | 'ELIGIBLE' | 'SHORTAGE')
              }
              className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            >
              <option value="ALL">All Students</option>
              <option value="ELIGIBLE">Eligible (&ge; 75%)</option>
              <option value="SHORTAGE">Attendance Shortage (&lt; 75%)</option>
            </select>
          </div>
        </div>

        {/* Search Input Bar */}
        <div className="relative pt-1">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            id="roster-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search student by name, University Seat Number (USN), or institutional email..."
            className="w-full pl-10 pr-4 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
          />
        </div>
      </div>

      {/* Student List Display: Grouped by Year & Section or Flat Table */}
      {filteredStudents.length === 0 ? (
        <EmptyStatePanel
          title="No Students Matching Filter"
          description="Try broadening your Year, Section, Subject, or Search query filters."
          actionLabel="Reset All Filters"
          onAction={() => {
            setSelectedYear('ALL');
            setSelectedSection('ALL');
            setSelectedSubject('ALL');
            setEligibilityFilter('ALL');
            setSearchQuery('');
          }}
        />
      ) : groupBySection ? (
        <div className="space-y-6">
          {groupedSections.map(([groupKey, grp]) => (
            <section
              key={groupKey}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
            >
              {/* Section Header Card */}
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-900 font-bold text-xs flex items-center justify-center shrink-0">
                    {grp.section.replace(/Section\s*/i, '').trim() || 'S'}
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">{groupKey}</h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Sorted strictly by USN · {grp.students.length}{' '}
                      {grp.students.length === 1 ? 'student' : 'students'} enrolled
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <div className="bg-white px-3 py-1.5 rounded-lg border border-slate-200">
                    <span className="text-slate-500">Section Average: </span>
                    <strong
                      className={`tabular-nums ${
                        grp.avgAttendance >= 75
                          ? 'text-emerald-700'
                          : grp.avgAttendance >= 65
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      {grp.avgAttendance}%
                    </strong>
                  </div>
                  {grp.defaultersCount > 0 ? (
                    <div className="bg-red-50 text-red-800 px-3 py-1.5 rounded-lg border border-red-200 font-semibold tabular-nums">
                      {grp.defaultersCount} Defaulter{grp.defaultersCount > 1 ? 's' : ''}
                    </div>
                  ) : (
                    <div className="bg-emerald-50 text-emerald-800 px-3 py-1.5 rounded-lg border border-emerald-200 font-semibold">
                      100% Eligible
                    </div>
                  )}
                </div>
              </div>

              {/* Desktop Table View */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-white text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">USN</th>
                      <th className="py-3 px-4">Student Name</th>
                      <th className="py-3 px-4">Institutional Email</th>
                      <th className="py-3 px-4 text-center">Overall Attendance</th>
                      <th className="py-3 px-4">Subject-Wise Breakdown</th>
                      <th className="py-3 px-4 text-right">Eligibility</th>
                      <th className="py-3 px-4 text-right">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {grp.students.map((st) => {
                      const stats = calculateStudentAttendanceStats(st.usn, records, sessions);
                      const subStats = calculateStudentSubjectStats(
                        st.usn,
                        subjects,
                        sessions,
                        records,
                      );
                      const isEligible = stats.percentage >= 75;

                      return (
                        <tr key={st.usn} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4 font-mono text-xs font-bold text-blue-900 whitespace-nowrap">
                            {st.usn}
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                            {st.name}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-500 whitespace-nowrap">
                            {st.email}
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <span
                              className={`inline-block font-bold tabular-nums text-sm ${
                                isEligible ? 'text-emerald-700' : 'text-red-700'
                              }`}
                            >
                              {stats.percentage}%
                            </span>
                            <span className="text-[11px] font-mono text-slate-500 block">
                              {stats.attendedCount}/{stats.totalSessions} classes
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {subStats.map((ss) => {
                                const pass = ss.percentage >= 75;
                                const isFocused =
                                  selectedSubject !== 'ALL' &&
                                  ss.subjectCode.toUpperCase() === selectedSubject.toUpperCase();

                                return (
                                  <span
                                    key={ss.subjectCode}
                                    title={`${ss.subjectName}: ${ss.attendedCount} of ${ss.totalConducted} classes (${ss.percentage}%)`}
                                    className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border ${
                                      isFocused
                                        ? 'ring-2 ring-blue-700 font-bold ' +
                                          (pass
                                            ? 'bg-emerald-100 text-emerald-950 border-emerald-300'
                                            : 'bg-red-100 text-red-950 border-red-300')
                                        : pass
                                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                          : 'bg-red-50 text-red-800 border-red-200'
                                    }`}
                                  >
                                    <span className="font-mono">{ss.subjectCode}:</span>
                                    <span className="tabular-nums font-bold">
                                      {ss.percentage}%
                                    </span>
                                    <span className="text-[10px] text-slate-500">
                                      ({ss.attendedCount}/{ss.totalConducted})
                                    </span>
                                  </span>
                                );
                              })}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                                isEligible
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-red-50 text-red-800 border border-red-200'
                              }`}
                            >
                              {isEligible ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Eligible</span>
                                </>
                              ) : (
                                <>
                                  <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Shortage</span>
                                </>
                              )}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <button type="button" onClick={() => editStudent(st)} className="p-2 text-blue-800 hover:bg-blue-50 rounded-md" aria-label={`Edit ${st.name}`}><Edit2 className="w-4 h-4" /></button>
                            <button type="button" onClick={() => removeStudent(st)} className="p-2 text-red-700 hover:bg-red-50 rounded-md" aria-label={`Remove ${st.name}`}><Trash2 className="w-4 h-4" /></button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card View (< lg) */}
              <div className="lg:hidden divide-y divide-slate-200">
                {grp.students.map((st) => {
                  const stats = calculateStudentAttendanceStats(st.usn, records, sessions);
                  const subStats = calculateStudentSubjectStats(
                    st.usn,
                    subjects,
                    sessions,
                    records,
                  );
                  const isEligible = stats.percentage >= 75;

                  return (
                    <div key={st.usn} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900">{st.name}</p>
                          <p className="font-mono text-xs font-bold text-blue-900">{st.usn}</p>
                          <p className="text-xs text-slate-500">{st.email}</p>
                        </div>
                        <div className="text-right">
                          <p
                            className={`text-lg font-bold tabular-nums ${
                              isEligible ? 'text-emerald-700' : 'text-red-700'
                            }`}
                          >
                            {stats.percentage}%
                          </p>
                          <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                            {stats.attendedCount}/{stats.totalSessions} classes
                          </p>
                        </div>
                      </div>

                      {/* Subject-Wise Chips */}
                      <div className="pt-2 border-t border-slate-100">
                        <p className="text-[11px] font-semibold text-slate-500 mb-1.5">
                          Subject-Wise Attendance:
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {subStats.map((ss) => (
                            <span
                              key={ss.subjectCode}
                              className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                                ss.percentage >= 75
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-red-50 text-red-800 border-red-200'
                              }`}
                            >
                              <span className="font-mono">{ss.subjectCode}:</span>{' '}
                              <strong>{ss.percentage}%</strong> ({ss.attendedCount}/
                              {ss.totalConducted})
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => editStudent(st)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800"
                        >
                          <Edit2 className="w-3.5 h-3.5" /> Edit student
                        </button>
                        <button
                          type="button"
                          onClick={() => removeStudent(st)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        /* Flat Master Table View (Non-grouped, still strictly ordered by Year -> Section -> USN) */
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Class &amp; Section</th>
                  <th className="py-3 px-4">USN</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4 text-center">Overall Attendance</th>
                  <th className="py-3 px-4">Subject-Wise Attendance</th>
                  <th className="py-3 px-4 text-right">Eligibility</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredStudents.map((st) => {
                  const stats = calculateStudentAttendanceStats(st.usn, records, sessions);
                  const subStats = calculateStudentSubjectStats(st.usn, subjects, sessions, records);
                  const isEligible = stats.percentage >= 75;

                  return (
                    <tr key={st.usn} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 text-xs font-semibold text-slate-800 whitespace-nowrap">
                        <span className="px-2 py-1 bg-slate-100 rounded text-slate-700">
                          {st.className} · {st.section}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs font-bold text-blue-900 whitespace-nowrap">
                        {st.usn}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        {st.name}
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span
                          className={`font-bold tabular-nums text-sm ${
                            isEligible ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {stats.percentage}%
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 block">
                          {stats.attendedCount}/{stats.totalSessions} classes
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {subStats.map((ss) => (
                            <span
                              key={ss.subjectCode}
                              className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                                ss.percentage >= 75
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-red-50 text-red-800 border-red-200'
                              }`}
                            >
                              <span className="font-mono">{ss.subjectCode}:</span>{' '}
                              <strong>{ss.percentage}%</strong> ({ss.attendedCount}/
                              {ss.totalConducted})
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${
                            isEligible
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-red-50 text-red-800 border border-red-200'
                          }`}
                        >
                          {isEligible ? 'Eligible' : 'Shortage'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button type="button" onClick={() => editStudent(st)} className="p-2 text-blue-800 hover:bg-blue-50 rounded-md" aria-label={`Edit ${st.name}`}><Edit2 className="w-4 h-4" /></button>
                        <button type="button" onClick={() => removeStudent(st)} className="p-2 text-red-700 hover:bg-red-50 rounded-md" aria-label={`Remove ${st.name}`}><Trash2 className="w-4 h-4" /></button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modal for manual student enrollment */}
      <EnrollStudentModal
        isOpen={showEnrollModal}
        onClose={() => setShowEnrollModal(false)}
        onEnroll={enrollNewStudent}
      />

      <ModalShell
        isOpen={editingStudent !== null}
        title="Edit Enrolled Student"
        subtitle="Change only the fields that need correction, then save once. The sign-in email remains unchanged."
        onClose={() => setEditingStudent(null)}
      >
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            saveStudentEdit();
          }}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="text-xs font-semibold text-slate-700">
              Full name
              <input value={editName} onChange={(event) => setEditName(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              USN
              <input value={editUsn} onChange={(event) => setEditUsn(event.target.value.toUpperCase())} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Class / year
              <input value={editYear} onChange={(event) => setEditYear(event.target.value)} placeholder="Example: 3rd Year" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Branch / programme
              <input value={editBranch} onChange={(event) => setEditBranch(event.target.value)} placeholder="Example: CSE" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Section
              <input value={editSection} onChange={(event) => setEditSection(event.target.value)} placeholder="Example: Section A" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-semibold text-slate-700">
              Institutional email
              <input value={editingStudent?.email ?? ''} readOnly className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm text-slate-600" />
            </label>
          </div>
          <p className="text-xs text-slate-500">Email is read-only because it is the student’s verified Firebase sign-in identity.</p>
          <div className="flex justify-end gap-3 pt-1">
            <button type="button" onClick={() => setEditingStudent(null)} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">Cancel</button>
            <button type="submit" className="rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-900">Save Changes</button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
