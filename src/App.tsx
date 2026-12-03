/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import {
  Bluetooth,
  BookOpen,
  ClipboardList,
  CloudUpload,
  LayoutDashboard,
  LogOut,
  Menu,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { SmartAttendProvider, useSmartAttend } from './context/SmartAttendContext';
import { UserRole } from './types/attendance';
import { ModalShell } from './components/CommonUI';
import { RoleSelectionView } from './components/RoleSelectionView';
import { TeacherDashboardView } from './components/teacher/TeacherDashboardView';
import { TeacherSubjectsView } from './components/teacher/TeacherSubjectsView';
import { TeacherHistoryView } from './components/teacher/TeacherHistoryView';
import { TeacherStudentsView } from './components/teacher/TeacherStudentsView';
import {
  StudentDashboardView,
  StudentHistoryView,
  StudentProfileView,
} from './components/student/StudentPortalViews';

type TeacherRoute = 'DASHBOARD' | 'SUBJECTS' | 'HISTORY' | 'STUDENTS';
type StudentRoute = 'DASHBOARD' | 'PROFILE' | 'HISTORY';

const nativeAppControls = registerPlugin<{ exitApp: () => Promise<void> }>('LektiomHardware');

function SmartAttendWorkspace() {
  const {
    role,
    academicSession,
    studentProfile,
    esp32Hub,
    isBlePermissionModalOpen,
    setBlePermissionChoice,
    logout,
    syncCloudState,
    isSyncing,
    notification,
    clearNotification,
  } = useSmartAttend();

  const [teacherRoute, setTeacherRoute] = useState<TeacherRoute>('DASHBOARD');
  const [studentRoute, setStudentRoute] = useState<StudentRoute>('DASHBOARD');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    setMobileMenuOpen(false);
    if (role === UserRole.TEACHER) {
      setTeacherRoute('DASHBOARD');
    } else if (role === UserRole.STUDENT) {
      setStudentRoute('DASHBOARD');
    }
  }, [role]);

  const isTeacher = role === UserRole.TEACHER;

  // This hook must be mounted on both the login screen and dashboards. Keeping
  // it below the role-select return changed the hook order after login and
  // caused React to render a blank screen.
  useEffect(() => {
    const onNativeBack = () => {
      if (role === UserRole.ROLE_SELECT) {
        if (window.confirm('Do you want to exit Lektiom?')) {
          void nativeAppControls.exitApp();
        }
        return;
      }
      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
        return;
      }
      if (isTeacher && teacherRoute !== 'DASHBOARD') {
        setTeacherRoute('DASHBOARD');
        return;
      }
      if (!isTeacher && studentRoute !== 'DASHBOARD') {
        setStudentRoute('DASHBOARD');
        return;
      }
      if (window.confirm('Do you want to exit Lektiom?')) {
        void nativeAppControls.exitApp();
      }
    };

    window.addEventListener('lektiomBackButton', onNativeBack);
    return () => window.removeEventListener('lektiomBackButton', onNativeBack);
  }, [isTeacher, mobileMenuOpen, role, studentRoute, teacherRoute]);

  if (role === UserRole.ROLE_SELECT) {
    return (
      <div className="min-h-screen bg-slate-50">
        {notification && (
          <div className="max-w-lg mx-auto px-4 pt-3">
            <ToastBanner message={notification} onDismiss={clearNotification} />
          </div>
        )}
        <RoleSelectionView />
      </div>
    );
  }

  const navItems = isTeacher
    ? [
        { id: 'DASHBOARD', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'SUBJECTS', label: 'Subjects & Signals', icon: BookOpen },
        { id: 'HISTORY', label: 'Attendance Records', icon: ClipboardList },
        { id: 'STUDENTS', label: 'Enrolled Students', icon: Users },
      ]
    : [
        { id: 'DASHBOARD', label: 'Proximity Check-In', icon: LayoutDashboard },
        { id: 'HISTORY', label: 'Attendance Ledger', icon: ClipboardList },
        { id: 'PROFILE', label: 'Scholar Credentials', icon: UserCircle },
      ];

  const activeNavId = isTeacher ? teacherRoute : studentRoute;

  const handleSelectNav = (id: string) => {
    if (isTeacher) {
      setTeacherRoute(id as TeacherRoute);
    } else {
      setStudentRoute(id as StudentRoute);
    }
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Header Bar — Compact & Non-Overlapping on Mobile */}
      <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200">
        <div className="h-full max-w-[1440px] mx-auto px-3.5 sm:px-6 flex items-center justify-between gap-3 sm:gap-8">
          {/* Zone 1: Menu Toggle + Single-line Brand Wordmark */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => handleSelectNav('DASHBOARD')}
              className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
            >
              SmartAttend
            </button>
          </div>

          {/* Zone 2: Contextual Breadcrumb on Desktop + Tablet Nav Links */}
          <div className="hidden lg:flex items-center gap-2 text-sm text-slate-500">
            <button
              type="button"
              onClick={() => handleSelectNav('DASHBOARD')}
              className="hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
            >
              {isTeacher ? 'Faculty Workspace' : 'Student Portal'}
            </button>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-slate-900 whitespace-nowrap">
              {navItems.find((n) => n.id === activeNavId)?.label}
            </span>
          </div>

          <nav
            aria-label="Tablet workspace navigation"
            className="hidden md:flex lg:hidden items-center gap-4 text-sm font-medium text-slate-600"
          >
            {navItems.map((item) => {
              const isActive = activeNavId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    isActive
                      ? 'text-blue-900 font-semibold border-blue-800'
                      : 'text-slate-600 hover:text-slate-900 border-transparent'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Faculty-Only ESP32 Beacon Battery Visualization (Strictly When Connected) + Logout */}
          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
            {isTeacher &&
              teacherRoute === 'DASHBOARD' &&
              esp32Hub.isConnected &&
              esp32Hub.batteryLevel !== null && (
                <Esp32BeaconBatteryIndicator
                  batteryPercent={esp32Hub.batteryLevel}
                  signalName={esp32Hub.deviceName}
                />
              )}

            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 space-y-2">
          <div className="pb-2 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>{isTeacher ? 'Faculty Portal' : 'Student Portal (Read-Only Session)'}</span>
            <span className="font-semibold text-slate-700 tabular-nums">
              {isTeacher ? academicSession : `${academicSession} · ${studentProfile.className}`}
            </span>
          </div>
          <div className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeNavId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectNav(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg cursor-pointer ${
                    isActive ? 'bg-blue-50 text-blue-900 font-semibold' : 'text-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              syncCloudState();
              setMobileMenuOpen(false);
            }}
            disabled={isSyncing}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <CloudUpload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{isSyncing ? 'Syncing Ledger...' : 'Sync Ledger State'}</span>
          </button>
        </div>
      )}

      {/* Workspace Body: Left Sidebar on Desktop + Mobile-Friendly Main Viewport */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto flex min-w-0">
        <aside className="hidden lg:flex lg:w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-white p-5">
          <div className="space-y-6">
            <div className="pb-4 border-b border-slate-100">
              <p className="text-xs font-medium text-slate-400">
                {isTeacher ? 'Faculty Portal' : 'Student Scholar Portal'}
              </p>
              <p className="text-sm font-bold text-slate-900 mt-0.5 truncate">
                {isTeacher
                  ? `Session ${academicSession}`
                  : studentProfile.name || 'Unconfigured Profile'}
              </p>
              {!isTeacher && (
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  {`${studentProfile.usn || 'No USN'} · Session ${academicSession}`}
                </p>
              )}
            </div>

            <nav aria-label="Sidebar navigation" className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeNavId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-blue-50 text-blue-900 font-semibold'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 border-t border-slate-100 space-y-2">
            <button
              type="button"
              onClick={syncCloudState}
              disabled={isSyncing}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{isSyncing ? 'Syncing Ledger...' : 'Sync Ledger State'}</span>
            </button>
          </div>
        </aside>

        <main className="flex-1 min-w-0 p-3.5 sm:p-6 lg:p-8 space-y-4">
          {notification && (
            <ToastBanner message={notification} onDismiss={clearNotification} />
          )}
          {isTeacher ? (
            <>
              {teacherRoute === 'DASHBOARD' && (
                <TeacherDashboardView
                  onNavigateSubjects={() => setTeacherRoute('SUBJECTS')}
                  onNavigateHistory={() => setTeacherRoute('HISTORY')}
                  onNavigateStudents={() => setTeacherRoute('STUDENTS')}
                />
              )}
              {teacherRoute === 'SUBJECTS' && <TeacherSubjectsView />}
              {teacherRoute === 'HISTORY' && <TeacherHistoryView />}
              {teacherRoute === 'STUDENTS' && <TeacherStudentsView />}
            </>
          ) : (
            <>
              {studentRoute === 'DASHBOARD' && (
                <StudentDashboardView
                  onNavigateProfile={() => setStudentRoute('PROFILE')}
                  onNavigateHistory={() => setStudentRoute('HISTORY')}
                />
              )}
              {studentRoute === 'PROFILE' && (
                <StudentProfileView onSaved={() => setStudentRoute('DASHBOARD')} />
              )}
              {studentRoute === 'HISTORY' && <StudentHistoryView />}
            </>
          )}
        </main>
      </div>

      {/* Post-Login Bluetooth Permission Popup (Only shown after login when not yet allowed, or when attempting to scan/connect while denied) */}
      <ModalShell
        isOpen={isBlePermissionModalOpen}
        title="Allow Bluetooth Permission"
        subtitle="SmartAttend needs Bluetooth access to detect and connect to nearby classroom BLE signals."
        onClose={() => setBlePermissionChoice('DENIED')}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3.5 p-3.5 bg-blue-50/70 border border-blue-100 rounded-xl text-xs text-slate-700">
            <Bluetooth className="w-6 h-6 text-blue-800 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              Allow SmartAttend to request real Bluetooth &amp; Nearby Devices access from your
              device{' '}
              {isTeacher
                ? 'so you can pair and sync your physical Pocket ESP32 hub.'
                : 'so your device automatically connects to authorized ESP32 classroom beacons in range.'}
            </p>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setBlePermissionChoice('ALL_TIME')}
              className="w-full py-3 px-4 text-xs sm:text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-xl transition-colors text-center cursor-pointer"
            >
              Allow all the time (when opened)
            </button>

            <button
              type="button"
              onClick={() => setBlePermissionChoice('ONLY_THIS_TIME')}
              className="w-full py-3 px-4 text-xs sm:text-sm font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-xl transition-colors text-center cursor-pointer"
            >
              Only this time
            </button>

            <button
              type="button"
              onClick={() => setBlePermissionChoice('DENIED')}
              className="w-full py-2.5 px-4 text-xs sm:text-sm font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors text-center cursor-pointer"
            >
              Deny
            </button>
          </div>
        </div>
      </ModalShell>
    </div>
  );
}

function Esp32BeaconBatteryIndicator({
  batteryPercent,
  signalName,
}: {
  batteryPercent: number | null;
  signalName: string | null;
}) {
  const clamped =
    batteryPercent !== null ? Math.min(100, Math.max(0, Math.round(batteryPercent))) : null;
  const fillWidth = clamped !== null ? Math.max(1.5, (clamped / 100) * 16) : 0;

  const toneClass =
    clamped === null
      ? 'text-slate-400'
      : clamped >= 50
        ? 'text-emerald-600'
        : clamped >= 20
          ? 'text-amber-600'
          : 'text-red-600';

  const label =
    clamped !== null
      ? `Connected ESP32 beacon${signalName ? ` (${signalName})` : ''} battery: ${clamped}%`
      : 'ESP32 beacon offline';

  return (
    <div
      role="img"
      aria-label={label}
      title={label}
      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap shrink-0"
    >
      <svg
        viewBox="0 0 24 14"
        className={`w-6 h-3.5 shrink-0 ${toneClass}`}
        aria-hidden="true"
      >
        <rect
          x="1"
          y="2"
          width="19"
          height="10"
          rx="2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        />
        <path d="M21.5 5v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        {clamped !== null && (
          <rect x="2.5" y="3.5" width={fillWidth} height="7" rx="1" fill="currentColor" />
        )}
      </svg>
      <span className="hidden sm:inline text-slate-500 font-medium">ESP32</span>
      <span className={clamped !== null ? 'text-slate-900' : 'text-slate-400'}>
        {clamped !== null ? `${clamped}%` : 'Offline'}
      </span>
    </div>
  );
}

function ToastBanner({ message, onDismiss }: { message: string; onDismiss: () => void }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full bg-slate-900 text-white px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-xs font-medium"
    >
      <span className="min-w-0 break-words">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export default function App() {
  return (
    <SmartAttendProvider>
      <SmartAttendWorkspace />
    </SmartAttendProvider>
  );
}
