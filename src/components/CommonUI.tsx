import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bluetooth,
  CheckCircle2,
  Clock,
  Fingerprint,
  Info,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { AttendanceStatus, ChartBarData, VerificationMethod } from '../types/attendance';

export function StatusIndicator({ status }: { status: AttendanceStatus | 'ACTIVE' | 'STANDBY' }) {
  switch (status) {
    case 'PRESENT':
    case 'ACTIVE':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{status === 'ACTIVE' ? 'Live' : 'Present'}</span>
        </span>
      );
    case 'LATE':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Late</span>
        </span>
      );
    case 'ABSENT':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Absent</span>
        </span>
      );
    case 'EXCUSED':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800 whitespace-nowrap shrink-0">
          <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Excused</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Standby</span>
        </span>
      );
  }
}

export function VerificationLabel({
  method,
  isBiometricVerified,
  rssi,
}: {
  method: VerificationMethod;
  isBiometricVerified: boolean;
  rssi: number | null;
}) {
  if (isBiometricVerified) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 whitespace-nowrap shrink-0">
        <Fingerprint className="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
        <span>
          Biometric Verified{rssi !== null ? ` (${rssi} dBm)` : ''}
        </span>
      </span>
    );
  }

  if (method === 'BLUETOOTH_PROXIMITY') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-800 whitespace-nowrap shrink-0">
        <Bluetooth className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />
        <span className="tabular-nums">BLE Proximity ({rssi ?? -60} dBm)</span>
      </span>
    );
  }

  if (method === 'MANUAL_TEACHER') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
        <UserCheck className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
        <span>Faculty Roster</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
      <ShieldCheck className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
      <span>Session PIN</span>
    </span>
  );
}

export function AttendanceProgressBar({
  percentage,
  label,
}: {
  percentage: number;
  label: string;
}) {
  const clamped = Math.min(100, Math.max(0, percentage));
  const barColor =
    clamped >= 75 ? 'bg-emerald-600' : clamped >= 65 ? 'bg-amber-600' : 'bg-red-600';
  const textColor =
    clamped >= 75 ? 'text-emerald-700' : clamped >= 65 ? 'text-amber-700' : 'text-red-700';

  return (
    <div className="w-full">
      <div className="flex items-center justify-between gap-4 mb-2">
        <span className="text-sm font-medium text-slate-700">{label}</span>
        <span className={`text-base font-bold tabular-nums ${textColor}`}>{clamped}%</span>
      </div>
      <div
        className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
      >
        <div
          className={`h-full rounded-full transition-opacity duration-150 ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

export function PasswordRequirementChecklist({ password, confirmation }: { password: string; confirmation?: string }) {
  const requirements: Array<[string, boolean]> = [
    ['At least 8 characters', password.length >= 8],
    ['Uppercase letter (A–Z)', /[A-Z]/.test(password)],
    ['Lowercase letter (a–z)', /[a-z]/.test(password)],
    ['Number (0–9)', /\d/.test(password)],
    ['Special symbol (for example ! @ #)', /[^A-Za-z0-9]/.test(password)],
    ...(confirmation === undefined ? [] : [['Passwords match', password.length > 0 && password === confirmation] as [string, boolean]]),
  ];
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2.5 text-[11px]">
      {requirements.map(([label, met]) => (
        <span key={label} className={`inline-flex items-center gap-1.5 ${met ? 'text-emerald-700 font-medium' : 'text-slate-500'}`}>
          <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${met ? 'text-emerald-600' : 'text-slate-300'}`} aria-hidden="true" />
          {label}
        </span>
      ))}
    </div>
  );
}

export function ModalShell({
  isOpen,
  title,
  subtitle,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
}: {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90vh] flex flex-col bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden`}
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            <h2 id="modal-title" className="text-base sm:text-lg font-bold text-slate-900">
              {title}
            </h2>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function CampusHeroImage({
  className = '',
  alt = 'SmartAttend IoT Campus Classroom Technology',
}: {
  className?: string;
  alt?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 flex items-center justify-center ${className}`}
      >
        <Bluetooth className="w-10 h-10 text-blue-300/60" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src="/assets/smartattend/img_smart_attendance.jpg"
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}

export function WeeklyAttendanceChart({
  title,
  data,
}: {
  title: string;
  data: ChartBarData[];
}) {
  const maxVal = Math.max(5, ...data.map((d) => d.presentCount + d.lateCount));

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Present vs. late check-ins across recent class sessions
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
            <span>Present</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" />
            <span>Late</span>
          </span>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="h-36 flex items-center justify-center text-sm text-slate-500">
          No session records to chart yet.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4 items-end pt-2">
          {data.map((item) => {
            const total = item.presentCount + item.lateCount;
            const presentPct = Math.round((item.presentCount / maxVal) * 100);
            const latePct = Math.round((item.lateCount / maxVal) * 100);
            return (
              <div key={item.label} className="flex flex-col items-center gap-2">
                <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                  {total}
                </span>
                <div className="w-9 h-28 bg-slate-100 rounded-md flex flex-col justify-end overflow-hidden">
                  {latePct > 0 && (
                    <div
                      className="w-full bg-amber-500 transition-opacity duration-150"
                      style={{ height: `${latePct}%` }}
                      title={`Late: ${item.lateCount}`}
                    />
                  )}
                  {presentPct > 0 && (
                    <div
                      className="w-full bg-emerald-600 transition-opacity duration-150"
                      style={{ height: `${presentPct}%` }}
                      title={`Present: ${item.presentCount}`}
                    />
                  )}
                </div>
                <span className="text-[11px] font-medium text-slate-600 text-center truncate max-w-full">
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function EmptyStatePanel({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
      <h3 className="text-base font-bold text-slate-900">{title}</h3>
      <p className="text-sm text-slate-500 max-w-md mx-auto mt-1.5">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
