import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  LogIn,
  UserCheck,
} from 'lucide-react';
import { useSmartAttend } from '../context/SmartAttendContext';
import {
  validateEmailFormat,
  validateRoleSelected,
} from '../lib/attendanceLogic';
import { requestPasswordReset } from '../lib/accountAuth';
import { CampusHeroImage, ModalShell, PasswordRequirementChecklist } from './CommonUI';

export function RoleSelectionView() {
  const {
    facultyEmail,
    studentProfile,
    students,
    loginTeacher,
    firstTimeLoginTeacher,
    loginStudent,
    firstTimeLoginStudent,
  } = useSmartAttend();

  // Role must be explicitly selected before proceeding (defaults to null)
  const [selectedRole, setSelectedRole] = useState<'TEACHER' | 'STUDENT' | null>(() => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('role')?.toUpperCase();
      if (param === 'TEACHER') return 'TEACHER';
      if (param === 'STUDENT') return 'STUDENT';
    }
    return null;
  });
  const [roleError, setRoleError] = useState<string | null>(null);
  const [authMode, setAuthMode] = useState<'LOGIN' | 'FIRST_TIME'>('LOGIN');

  // Teacher Login Form State
  const [teacherEmail, setTeacherEmail] = useState(facultyEmail || '');
  const [teacherPin, setTeacherPin] = useState('');
  const [showTeacherPassword, setShowTeacherPassword] = useState(false);
  const [teacherError, setTeacherError] = useState<string | null>(null);

  // Teacher First-Time Setup State
  const [teacherNewPassword, setTeacherNewPassword] = useState('');
  const [teacherConfirmPassword, setTeacherConfirmPassword] = useState('');
  const [showTeacherNewPassword, setShowTeacherNewPassword] = useState(false);
  const [showTeacherConfirmPassword, setShowTeacherConfirmPassword] = useState(false);

  // Student Login Form State (Identity credentials + password; Session & Year are Faculty-managed)
  const [studentUsn, setStudentUsn] = useState(studentProfile.usn || '');
  const [studentName, setStudentName] = useState(studentProfile.name || '');
  const [studentGmail, setStudentGmail] = useState(
    studentProfile.email || '',
  );
  const [studentPassword, setStudentPassword] = useState('');
  const [showStudentPassword, setShowStudentPassword] = useState(false);
  const [studentError, setStudentError] = useState<string | null>(null);

  // Student First-Time Setup State
  const [studentNewPassword, setStudentNewPassword] = useState('');
  const [studentConfirmPassword, setStudentConfirmPassword] = useState('');
  const [showStudentNewPassword, setShowStudentNewPassword] = useState(false);
  const [showStudentConfirmPassword, setShowStudentConfirmPassword] = useState(false);

  // Auto-fill student details from college roster when USN is entered
  const handleStudentUsnChange = (val: string) => {
    const upper = val.toUpperCase();
    setStudentUsn(upper);
    setStudentError(null);
    const matched = students.find((s) => s.usn.toUpperCase() === upper);
    if (matched) {
      setStudentName(matched.name);
      setStudentGmail(matched.email);
    }
  };

  // Success banner after account setup or a Firebase email request.
  const [recoverySuccessBanner, setRecoverySuccessBanner] = useState<string | null>(null);

  // Firebase email password recovery modal state.
  const [showRecoveryModal, setShowRecoveryModal] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  const openRecoveryModal = (roleToRecover: 'TEACHER' | 'STUDENT') => {
    setRecoveryEmail(
      roleToRecover === 'TEACHER'
        ? teacherEmail || facultyEmail || ''
        : studentGmail || studentProfile.email || '',
    );
    setRecoveryError(null);
    setShowRecoveryModal(true);
  };

  const handleTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoverySuccessBanner(null);

    // Validate role is selected before proceeding
    const roleErr = validateRoleSelected(selectedRole);
    if (roleErr) {
      setRoleError(roleErr);
      return;
    }
    setRoleError(null);

    // Validate email format
    const emailErr = validateEmailFormat(teacherEmail);
    if (emailErr) {
      setTeacherError(emailErr);
      return;
    }

    const res = await loginTeacher(teacherEmail, teacherPin);
    if (!res.ok) {
      setTeacherError(res.error);
      return;
    }
    setTeacherError(null);
  };

  const handleTeacherFirstTimeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoverySuccessBanner(null);

    // Validate role is selected before proceeding
    const roleErr = validateRoleSelected(selectedRole);
    if (roleErr) {
      setRoleError(roleErr);
      return;
    }
    setRoleError(null);

    // Validate email format
    const emailErr = validateEmailFormat(teacherEmail);
    if (emailErr) {
      setTeacherError(emailErr);
      return;
    }

    const res = await firstTimeLoginTeacher({
      email: teacherEmail,
      newPassword: teacherNewPassword,
      confirmPassword: teacherConfirmPassword,
    });
    if (!res.ok) {
      setTeacherError(res.error);
      return;
    }
    setTeacherError(null);
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoverySuccessBanner(null);

    // Validate role is selected before proceeding
    const roleErr = validateRoleSelected(selectedRole);
    if (roleErr) {
      setRoleError(roleErr);
      return;
    }
    setRoleError(null);

    // Validate email format
    const emailErr = validateEmailFormat(studentGmail);
    if (emailErr) {
      setStudentError(emailErr);
      return;
    }

    const res = await loginStudent({
      usn: studentUsn,
      name: studentName,
      email: studentGmail,
      password: studentPassword,
    });
    if (!res.ok) {
      setStudentError(res.error);
      return;
    }
    setStudentError(null);
  };

  const handleStudentFirstTimeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoverySuccessBanner(null);

    // Validate role is selected before proceeding
    const roleErr = validateRoleSelected(selectedRole);
    if (roleErr) {
      setRoleError(roleErr);
      return;
    }
    setRoleError(null);

    // Validate email format
    const emailErr = validateEmailFormat(studentGmail);
    if (emailErr) {
      setStudentError(emailErr);
      return;
    }

    const res = await firstTimeLoginStudent({
      usn: studentUsn,
      name: studentName,
      email: studentGmail,
      newPassword: studentNewPassword,
      confirmPassword: studentConfirmPassword,
    });
    if (!res.ok) {
      setStudentError(res.error);
      return;
    }
    setStudentError(null);
  };

  const handlePasswordResetEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);
    const res = await requestPasswordReset(recoveryEmail);
    if (!res.ok) {
      setRecoveryError(res.error);
      return;
    }
    setRecoverySuccessBanner('Password reset link sent. Open it in your RVCE email inbox, choose a new password, then return here to sign in.');
    setShowRecoveryModal(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Clean Minimal Top Bar (Zero editable session/year controls or permission boxes on login page) */}
      <header className="w-full bg-white border-b border-slate-200">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-4 px-4 py-3.5">
          <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            SmartAttend
          </span>
          <span className="text-xs font-medium text-slate-500 whitespace-nowrap">
            Campus Portal
          </span>
        </div>
      </header>

      <main className="flex-1 flex flex-col justify-center px-4 py-6 sm:py-10">
        <div className="w-full max-w-lg mx-auto space-y-5">
          {/* Clean Campus Visual Image (Zero text or overlays inside image) */}
          <div className="w-full h-40 sm:h-48 rounded-2xl overflow-hidden border border-slate-200 bg-slate-900">
            <CampusHeroImage className="w-full h-full object-cover" />
          </div>

          {recoverySuccessBanner && (
            <div
              role="status"
              className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5 text-xs font-medium text-emerald-900"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{recoverySuccessBanner}</span>
            </div>
          )}

          {/* Academic Portal Sign-In Card */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-7">
            <div className="mb-5">
              <h1 className="text-xl font-bold text-slate-900">Academic Portal Sign In</h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Sign in with your faculty or student credentials to continue.
              </p>
            </div>

            {/* Role Selection Header and Status */}
            <div className="mb-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-700">
                  Select Campus Role *
                </span>
                {selectedRole ? (
                  <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    selectedRole === 'TEACHER' ? 'bg-blue-100 text-blue-900' : 'bg-amber-100 text-amber-950'
                  }`}>
                    <CheckCircle2 className="w-3 h-3" />
                    <span>{selectedRole === 'TEACHER' ? 'Faculty Selected' : 'Student Selected'}</span>
                  </span>
                ) : (
                  <span className="text-[11px] font-semibold text-red-600">
                    Role required to proceed
                  </span>
                )}
              </div>

              {/* Role Segmented Buttons */}
              <div
                role="radiogroup"
                aria-label="Select campus role"
                className="grid grid-cols-2 gap-2 p-1.5 bg-slate-100 rounded-xl"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedRole === 'TEACHER'}
                  onClick={() => {
                    setSelectedRole('TEACHER');
                    setRoleError(null);
                    setTeacherError(null);
                    setStudentError(null);
                  }}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                    selectedRole === 'TEACHER'
                      ? 'bg-white text-blue-900 shadow-sm ring-1 ring-blue-800/30'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  }`}
                >
                  <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Teacher</span>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedRole === 'STUDENT'}
                  onClick={() => {
                    setSelectedRole('STUDENT');
                    setRoleError(null);
                    setTeacherError(null);
                    setStudentError(null);
                  }}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs sm:text-sm font-semibold rounded-lg transition-all cursor-pointer ${
                    selectedRole === 'STUDENT'
                      ? 'bg-white text-amber-800 shadow-sm ring-1 ring-amber-600/30'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                  }`}
                >
                  <GraduationCap className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Student</span>
                </button>
              </div>

              {roleError && (
                <div role="alert" className="mt-2.5 p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs font-semibold text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{roleError}</span>
                </div>
              )}
            </div>

            {selectedRole === null ? (
              <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl text-center space-y-3">
                <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-800 mx-auto flex items-center justify-center">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-800">
                    Select Your Role to Continue
                  </h3>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Please select whether you are a <strong>Teacher</strong> or a <strong>Student</strong> before proceeding to sign in.
                  </p>
                </div>
                <div className="flex justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRole('TEACHER');
                      setRoleError(null);
                    }}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors cursor-pointer"
                  >
                    Proceed as Teacher
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRole('STUDENT');
                      setRoleError(null);
                    }}
                    className="px-4 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors cursor-pointer"
                  >
                    Proceed as Student
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Sign In vs First-Time Sign In Toggle */}
                <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100/90 rounded-xl mb-5 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('LOGIN');
                      setTeacherError(null);
                      setStudentError(null);
                    }}
                    className={`py-2 px-2 text-center rounded-lg transition-colors cursor-pointer ${
                      authMode === 'LOGIN'
                        ? 'bg-white text-slate-900 shadow-xs font-bold'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('FIRST_TIME');
                      setTeacherError(null);
                      setStudentError(null);
                    }}
                    className={`py-2 px-2 text-center rounded-lg transition-colors cursor-pointer ${
                      authMode === 'FIRST_TIME'
                        ? selectedRole === 'TEACHER'
                          ? 'bg-blue-800 text-white shadow-xs font-bold'
                          : 'bg-amber-500 text-slate-950 shadow-xs font-bold'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    First Time Sign In (No Password)
                  </button>
                </div>

            {selectedRole === 'TEACHER' ? (
              authMode === 'LOGIN' ? (
                /* Faculty Returning Sign In */
                <form onSubmit={handleTeacherSubmit} className="space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="teacher-email"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Faculty RVCE Email or Approved Demo Email
                    </label>
                    <input
                      id="teacher-email"
                      type="email"
                      value={teacherEmail}
                      onChange={(e) => {
                        setTeacherEmail(e.target.value);
                        setTeacherError(null);
                      }}
                      placeholder="name@rvce.edu.in"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800 focus:border-blue-800"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="teacher-pin"
                        className="text-xs font-semibold text-slate-700"
                      >
                        Security PIN / Password
                      </label>
                      <button
                        type="button"
                        onClick={() => openRecoveryModal('TEACHER')}
                        className="text-xs font-semibold text-blue-800 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="teacher-pin"
                        type={showTeacherPassword ? 'text' : 'password'}
                        value={teacherPin}
                        onChange={(e) => {
                          setTeacherPin(e.target.value);
                          setTeacherError(null);
                        }}
                        placeholder="Enter faculty password"
                        className="w-full pl-3.5 pr-11 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800 focus:border-blue-800"
                      />
                      <button
                        type="button"
                        onClick={() => setShowTeacherPassword((v) => !v)}
                        aria-label={showTeacherPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded-md cursor-pointer"
                      >
                        {showTeacherPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {teacherError && (
                    <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 space-y-1">
                      <p className="font-semibold">{teacherError}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('FIRST_TIME');
                          setTeacherError(null);
                        }}
                        className="text-blue-800 font-bold underline cursor-pointer"
                      >
                        First time signing in? Click here to set up your password
                      </button>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Log In as Teacher / Faculty</span>
                  </button>

                  <div className="pt-2 text-center border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('FIRST_TIME');
                        setTeacherError(null);
                      }}
                      className="text-xs font-semibold text-blue-800 hover:underline cursor-pointer"
                    >
                      First time signing in? You don&apos;t have a password yet — click here to set it up
                    </button>
                  </div>
                </form>
              ) : (
                /* Faculty First-Time Sign In */
                <form onSubmit={handleTeacherFirstTimeSubmit} className="space-y-4" noValidate>
                  <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl text-xs text-slate-700 space-y-1">
                    <div className="font-bold text-blue-900 flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                      <span>First Time Faculty Sign In</span>
                    </div>
                    <p>
                      Use your faculty RVCE email in the format name@rvce.edu.in, or an approved demo faculty email, and create your password below to activate your account.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="teacher-firsttime-email"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Faculty RVCE Email or Approved Demo Email *
                    </label>
                    <input
                      id="teacher-firsttime-email"
                      type="email"
                      value={teacherEmail}
                      onChange={(e) => {
                        setTeacherEmail(e.target.value);
                        setTeacherError(null);
                      }}
                      placeholder="name@rvce.edu.in"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800 focus:border-blue-800"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="teacher-create-pw"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Create Strong Password *
                    </label>
                    <div className="relative">
                      <input
                        id="teacher-create-pw"
                        type={showTeacherNewPassword ? 'text' : 'password'}
                        value={teacherNewPassword}
                        onChange={(e) => {
                          setTeacherNewPassword(e.target.value);
                          setTeacherError(null);
                        }}
                        placeholder="Choose your password"
                        className="w-full pl-3.5 pr-11 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800 focus:border-blue-800"
                      />
                      <button
                        type="button"
                        onClick={() => setShowTeacherNewPassword((v) => !v)}
                        aria-label={showTeacherNewPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded-md cursor-pointer"
                      >
                        {showTeacherNewPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <PasswordRequirementChecklist password={teacherNewPassword} confirmation={teacherConfirmPassword} />

                  <div>
                    <label
                      htmlFor="teacher-confirm-pw"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Confirm Password *
                    </label>
                    <div className="relative">
                      <input
                        id="teacher-confirm-pw"
                        type={showTeacherConfirmPassword ? 'text' : 'password'}
                        value={teacherConfirmPassword}
                        onChange={(e) => {
                          setTeacherConfirmPassword(e.target.value);
                          setTeacherError(null);
                        }}
                        placeholder="Re-enter password to confirm"
                        className="w-full pl-3.5 pr-11 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800 focus:border-blue-800"
                      />
                      <button
                        type="button"
                        onClick={() => setShowTeacherConfirmPassword((v) => !v)}
                        aria-label={showTeacherConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded-md cursor-pointer"
                      >
                        {showTeacherConfirmPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {teacherError && (
                    <p role="alert" className="text-xs font-medium text-red-600">
                      {teacherError}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Create Password &amp; Send Verification Email</span>
                  </button>

                  <div className="pt-2 text-center border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('LOGIN');
                        setTeacherError(null);
                      }}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                    >
                      Already have a password? Sign in here
                    </button>
                  </div>
                </form>
              )
            ) : (
              authMode === 'LOGIN' ? (
                /* Student Returning Sign In */
                <form onSubmit={handleStudentSubmit} className="space-y-3.5" noValidate>
                  <div>
                    <label
                      htmlFor="student-usn"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      University Seat Number (USN)
                    </label>
                    <input
                      id="student-usn"
                      type="text"
                      value={studentUsn}
                      onChange={(e) => handleStudentUsnChange(e.target.value)}
                      placeholder="USN"
                      className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-amber-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="student-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Full Name (as per college ID)
                    </label>
                    <input
                      id="student-name"
                      type="text"
                      value={studentName}
                      onChange={(e) => {
                        setStudentName(e.target.value);
                        setStudentError(null);
                      }}
                      placeholder="FULL NAME"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-amber-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="student-gmail"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Student RVCE Email
                    </label>
                    <input
                      id="student-gmail"
                      type="email"
                      value={studentGmail}
                      onChange={(e) => {
                        setStudentGmail(e.target.value);
                        setStudentError(null);
                      }}
                      placeholder="INSTITUTIONAL EMAIL"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-amber-600"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label
                        htmlFor="student-password"
                        className="text-xs font-semibold text-slate-700"
                      >
                        Student Password
                      </label>
                      <button
                        type="button"
                        onClick={() => openRecoveryModal('STUDENT')}
                        className="text-xs font-semibold text-amber-800 hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="student-password"
                        type={showStudentPassword ? 'text' : 'password'}
                        value={studentPassword}
                        onChange={(e) => {
                          setStudentPassword(e.target.value);
                          setStudentError(null);
                        }}
                        placeholder="Enter student password"
                        className="w-full pl-3.5 pr-11 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-amber-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowStudentPassword((v) => !v)}
                        aria-label={showStudentPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded-md cursor-pointer"
                      >
                        {showStudentPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {studentError && (
                    <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 space-y-1">
                      <p className="font-semibold">{studentError}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthMode('FIRST_TIME');
                          setStudentError(null);
                        }}
                        className="text-amber-900 font-bold underline cursor-pointer"
                      >
                        First time signing in? Click here to set up your password
                      </button>
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Log In as Student</span>
                  </button>

                  <div className="pt-2 text-center border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('FIRST_TIME');
                        setStudentError(null);
                      }}
                      className="text-xs font-semibold text-amber-800 hover:underline cursor-pointer"
                    >
                      First time signing in? You don&apos;t have a password yet — click here to set it up
                    </button>
                  </div>
                </form>
              ) : (
                /* Student First-Time Sign In */
                <form onSubmit={handleStudentFirstTimeSubmit} className="space-y-3.5" noValidate>
                  <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl text-xs text-slate-700 space-y-1">
                    <div className="font-bold text-amber-950 flex items-center gap-1.5">
                      <KeyRound className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                      <span>First Time Student Sign In</span>
                    </div>
                    <p>
                      As a student signing in for the first time, you don&apos;t have a password yet. Enter your details and create your password below to activate your account.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="student-firsttime-usn"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      University Seat Number (USN) *
                    </label>
                    <input
                      id="student-firsttime-usn"
                      type="text"
                      value={studentUsn}
                      onChange={(e) => handleStudentUsnChange(e.target.value)}
                      placeholder="USN"
                      className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-amber-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="student-firsttime-name"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Full Name (as per college ID) *
                    </label>
                    <input
                      id="student-firsttime-name"
                      type="text"
                      value={studentName}
                      onChange={(e) => {
                        setStudentName(e.target.value);
                        setStudentError(null);
                      }}
                      placeholder="FULL NAME"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-amber-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="student-firsttime-gmail"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Student RVCE Email *
                    </label>
                    <input
                      id="student-firsttime-gmail"
                      type="email"
                      value={studentGmail}
                      onChange={(e) => {
                        setStudentGmail(e.target.value);
                        setStudentError(null);
                      }}
                      placeholder="INSTITUTIONAL EMAIL"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-amber-600"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="student-create-pw"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Create Strong Password *
                    </label>
                    <div className="relative">
                      <input
                        id="student-create-pw"
                        type={showStudentNewPassword ? 'text' : 'password'}
                        value={studentNewPassword}
                        onChange={(e) => {
                          setStudentNewPassword(e.target.value);
                          setStudentError(null);
                        }}
                        placeholder="Choose your student password"
                        className="w-full pl-3.5 pr-11 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-amber-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowStudentNewPassword((v) => !v)}
                        aria-label={showStudentNewPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded-md cursor-pointer"
                      >
                        {showStudentNewPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <PasswordRequirementChecklist password={studentNewPassword} confirmation={studentConfirmPassword} />

                  <div>
                    <label
                      htmlFor="student-confirm-pw"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Confirm Password *
                    </label>
                    <div className="relative">
                      <input
                        id="student-confirm-pw"
                        type={showStudentConfirmPassword ? 'text' : 'password'}
                        value={studentConfirmPassword}
                        onChange={(e) => {
                          setStudentConfirmPassword(e.target.value);
                          setStudentError(null);
                        }}
                        placeholder="Re-enter password to confirm"
                        className="w-full pl-3.5 pr-11 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-600 focus:border-amber-600"
                      />
                      <button
                        type="button"
                        onClick={() => setShowStudentConfirmPassword((v) => !v)}
                        aria-label={showStudentConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded-md cursor-pointer"
                      >
                        {showStudentConfirmPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {studentError && (
                    <p role="alert" className="text-xs font-medium text-red-600">
                      {studentError}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Create Password &amp; Send Verification Email</span>
                  </button>

                  <div className="pt-2 text-center border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('LOGIN');
                        setStudentError(null);
                      }}
                      className="text-xs font-semibold text-slate-600 hover:text-slate-900 hover:underline cursor-pointer"
                    >
                      Already have a password? Sign in here
                    </button>
                  </div>
                </form>
              )
            )}
              </>
            )}
          </section>
        </div>
      </main>

      <ModalShell
        isOpen={showRecoveryModal}
        title="Reset your password"
        subtitle="We will send a secure password-reset link to your official RVCE email. No recovery passkey is used."
        onClose={() => setShowRecoveryModal(false)}
      >
        <form onSubmit={handlePasswordResetEmail} className="space-y-4" noValidate>
          <div>
            <label htmlFor="recovery-email" className="block text-xs font-semibold text-slate-700 mb-1">
              Official RVCE email
            </label>
            <input
              id="recovery-email"
              type="email"
              value={recoveryEmail}
              onChange={(e) => { setRecoveryEmail(e.target.value); setRecoveryError(null); }}
              placeholder="name@rvce.edu.in"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
            />
          </div>
          <p className="text-[11px] leading-relaxed text-slate-500">
            The link works only for the account that owns this inbox. Lektiom never reads your email or knows the password you set through Firebase.
          </p>
          {recoveryError && <p role="alert" className="text-xs font-medium text-red-600">{recoveryError}</p>}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button type="button" onClick={() => setShowRecoveryModal(false)} className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap cursor-pointer">
              <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Send Reset Link</span>
            </button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
