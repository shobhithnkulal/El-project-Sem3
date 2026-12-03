export enum UserRole {
  ROLE_SELECT = 'ROLE_SELECT',
  TEACHER = 'TEACHER',
  STUDENT = 'STUDENT',
}

export enum RangePresetKey {
  SUB_METER = 'SUB_METER',
  WALK_BY = 'WALK_BY',
  PODIUM = 'PODIUM',
  CLASSROOM = 'CLASSROOM',
  LECTURE_HALL = 'LECTURE_HALL',
  AUDITORIUM = 'AUDITORIUM',
}

export type BluetoothPermissionChoice = 'UNSET' | 'ALL_TIME' | 'ONLY_THIS_TIME' | 'DENIED';

export type AttendanceStatus = 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED';

export type VerificationMethod =
  | 'BIOMETRIC_BLUETOOTH'
  | 'BLUETOOTH_PROXIMITY'
  | 'MANUAL_TEACHER'
  | 'SESSION_CODE';

export interface Subject {
  id: number;
  code: string;
  name: string;
  className: string;
  section: string;
  scheduleTime: string;
  roomNumber: string;
  defaultSignalName: string;
  requireBiometric: boolean;
  isSignalBroadcasting: boolean;
  createdAt: number;
}

export interface ClassSession {
  id: number;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  classIdentifier: string;
  // Faculty-selected academic details travel with the live session. They are
  // authoritative for the student profile after a valid BLE check-in.
  className?: string;
  section?: string;
  signalName: string;
  sessionCode: string;
  beaconUuid: string;
  requireBiometric: boolean;
  maxRangeMeters: number;
  rssiCutoffDbm: number;
  isActive: boolean;
  startTime: number;
  endTime: number | null;
  dateString: string;
}

export interface Student {
  usn: string;
  name: string;
  email: string;
  className: string;
  section: string;
  registeredAt: number;
}

export interface AttendanceRecord {
  id: number;
  sessionId: number;
  // The BLE/Firestore session code is shared by every phone. Numeric session
  // IDs are local UI IDs and can differ after a device cache is restored.
  sessionCode?: string;
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  className: string;
  section: string;
  studentUsn: string;
  studentName: string;
  studentEmail: string;
  timestamp: number;
  dateString: string;
  timeString: string;
  status: AttendanceStatus;
  verificationMethod: VerificationMethod;
  isBiometricVerified: boolean;
  rssi: number | null;
  remarks: string | null;
}

export interface StudentProfile {
  usn: string;
  name: string;
  email: string;
  className: string;
  section: string;
}

export interface RangePresetConfig {
  key: RangePresetKey;
  title: string;
  subtitle: string;
  maxMeters: number;
  rssiCutoffDbm: number;
  esp32PowerLevel: number;
}

export interface DiscoveredSession {
  signalName: string;
  subjectCode: string;
  sessionCode: string;
  classIdentifier: string;
  requireBiometric: boolean;
  rssi: number;
  deviceAddress: string;
  maxRangeMeters: number;
  rssiCutoffDbm: number;
  isHardwareEsp32: boolean;
  batteryPercentage: number | null;
  discoveredTimestamp: number;
}

export interface ChartBarData {
  label: string;
  presentCount: number;
  lateCount: number;
  absentCount: number;
}

export interface Esp32HubState {
  isConnected: boolean;
  statusText: string;
  deviceName: string;
  deviceModel: string;
  deviceId: string;
  batteryLevel: number | null;
  maxRangeMeters: number;
  rssiCutoffDbm: number;
  txPowerLevel: number;
  selectedPreset: RangePresetKey;
}
