import { ClassSession, DiscoveredSession } from '../types/attendance';
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  BATTERY_LEVEL_CHAR_UUID,
  BATTERY_SERVICE_UUID,
  buildStudentCheckinPayload,
  buildTeacherConfigPayload,
  CHARACTERISTIC_CHECKIN_UUID,
  CHARACTERISTIC_SESSION_INFO_UUID,
  CHARACTERISTIC_TEACHER_CONFIG_UUID,
  decodeBeaconPayload,
  decodeGattSessionPayload,
  MANUFACTURER_ID,
  SERVICE_UUID_STRING,
  TEACHER_ADMIN_KEY,
} from './protocol';

interface NativeHub {
  signalName: string; subjectCode: string; sessionCode: string; requireBiometric: boolean;
  maxRangeMeters: number; rssiCutoffDbm: number; batteryPercentage: number | null;
  rssi: number; deviceAddress: string;
}
interface LektiomHardwarePlugin {
  getHardwareStatus(): Promise<{ bluetoothSupported: boolean; bluetoothAdapterAvailable: boolean; nearbyPermission: string; biometricSupported: boolean; biometricAvailable: boolean }>;
  requestHardwarePermissions(): Promise<unknown>;
  requestBluetoothEnabled(): Promise<{ enabled: boolean }>;
  scanLektiomHubs(options?: { includeReady?: boolean }): Promise<{ sessions: NativeHub[] }>;
  configureLektiomHub(options: { deviceAddress: string; payload: string; characteristicUuid?: string }): Promise<{ configured: boolean }>;
  saveCsv(options: { fileName: string; csv: string }): Promise<{ saved: boolean; uri?: string }>;
}
const nativeHardware = registerPlugin<LektiomHardwarePlugin>('LektiomHardware');
export const isNativeLektiomApp = (): boolean => Capacitor.isNativePlatform();

/** Saves CSV files using Android's document picker, with a normal browser
 * download fallback for the web presentation version. */
export async function downloadCsv(fileName: string, csv: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await nativeHardware.saveCsv({ fileName, csv });
    return;
  }
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function requestNativeHardwarePermissions(): Promise<void> {
  if (Capacitor.isNativePlatform()) await nativeHardware.requestHardwarePermissions();
}

export async function requestNativeBluetoothEnabled(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const result = await nativeHardware.requestBluetoothEnabled();
  return result.enabled;
}

export async function scanNativeLektiomHubs(includeReady = false): Promise<DiscoveredSession[]> {
  if (!Capacitor.isNativePlatform()) return [];
  const result = await nativeHardware.scanLektiomHubs({ includeReady });
  return result.sessions.map((hub) => ({ ...hub, classIdentifier: `${hub.subjectCode}-CLASS`, isHardwareEsp32: true, discoveredTimestamp: Date.now() }));
}

let nativeFacultyHubAddress: string | null = null;
let nativeStudentHubAddress: string | null = null;

/** Stores the ESP32 selected by the faculty Android app for later live session updates. */
export function setNativeFacultyHubAddress(deviceAddress: string | null): void {
  nativeFacultyHubAddress = deviceAddress?.trim() || null;
}

export function setNativeStudentHubAddress(deviceAddress: string | null): void {
  nativeStudentHubAddress = deviceAddress?.trim() || null;
}

export async function writeNativeFacultyConfig(params: {
  subjectCode: string;
  classId: string;
  sessionCode: string;
  requireBio: boolean;
  rangeMeters: number;
  rssiCutoff: number;
  powerLevel: number;
}): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || !nativeFacultyHubAddress) return false;
  const payload = buildTeacherConfigPayload(params);
  const result = await nativeHardware.configureLektiomHub({
    deviceAddress: nativeFacultyHubAddress,
    payload,
  });
  return result.configured === true;
}

export async function stopNativeFacultyBroadcast(): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || !nativeFacultyHubAddress) return false;
  const result = await nativeHardware.configureLektiomHub({
    deviceAddress: nativeFacultyHubAddress,
    payload: `${TEACHER_ADMIN_KEY}|OFF`,
  });
  return result.configured === true;
}

async function writeNativeStudentCheckin(params: {
  usn: string; studentName: string; sessionCode: string; rssi: number; biometricVerified: boolean;
}): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || !nativeStudentHubAddress) return false;
  const result = await nativeHardware.configureLektiomHub({
    deviceAddress: nativeStudentHubAddress,
    payload: new TextDecoder().decode(buildStudentCheckinPayload(params)),
    characteristicUuid: CHARACTERISTIC_CHECKIN_UUID,
  });
  return result.configured === true;
}

interface WebBluetoothCharacteristic extends EventTarget {
  value?: DataView | null;
  readValue: () => Promise<DataView>;
  writeValue?: (value: BufferSource) => Promise<void>;
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  startNotifications?: () => Promise<WebBluetoothCharacteristic>;
}

interface WebBluetoothService {
  getCharacteristic: (uuid: string) => Promise<WebBluetoothCharacteristic>;
}

interface WebBluetoothGattServer {
  connected: boolean;
  connect: () => Promise<WebBluetoothGattServer>;
  disconnect: () => void;
  getPrimaryService: (uuid: string) => Promise<WebBluetoothService>;
}

interface WebBluetoothAdvertisementEvent extends Event {
  rssi?: number;
  name?: string;
  manufacturerData?: Map<number, DataView>;
}

interface WebBluetoothDevice extends EventTarget {
  id?: string;
  name?: string;
  gatt?: WebBluetoothGattServer;
  watchAdvertisements?: (options?: { signal?: AbortSignal }) => Promise<void>;
}

interface WebBluetoothNavigator {
  getAvailability?: () => Promise<boolean>;
  getDevices?: () => Promise<WebBluetoothDevice[]>;
  requestDevice: (options: unknown) => Promise<WebBluetoothDevice>;
}

export interface HardwarePermissionsStatus {
  bluetoothSupported: boolean;
  bluetoothAdapterAvailable: boolean;
  browserBluetoothPermissionState: 'granted' | 'prompt' | 'denied' | 'unknown';
  authorizedBleDevicesCount: number;
  biometricSupported: boolean;
  biometricPlatformAvailable: boolean;
  isEmbeddedIframe: boolean;
  checkedAt: number;
}

function getWebBluetooth(): WebBluetoothNavigator | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { bluetooth?: WebBluetoothNavigator };
  return nav.bluetooth ?? null;
}

function checkEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function isBleIframePolicyError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    (err.name === 'SecurityError' && checkEmbeddedIframe()) ||
    msg.includes('permissions policy') ||
    msg.includes('permission policy') ||
    msg.includes('feature policy') ||
    msg.includes('disallowed by') ||
    msg.includes('globally disabled')
  );
}

function isLikelyClassroomBleBeaconName(
  deviceName: string,
  activeSession: ClassSession | null,
  facultyDeviceName?: string,
): boolean {
  const upper = deviceName.trim().toUpperCase();
  if (!upper) return false;
  if (activeSession && upper === activeSession.signalName.trim().toUpperCase()) {
    return true;
  }
  if (facultyDeviceName && upper === facultyDeviceName.trim().toUpperCase()) {
    return true;
  }
  return (
    upper.includes('ESP32') ||
    upper.includes('SMARTATTEND') ||
    upper.startsWith('SA-') ||
    upper.includes('NIMBLE') ||
    upper.includes('BEACON') ||
    upper.includes('BLE')
  );
}

function dataViewToUint8Array(view: DataView): Uint8Array {
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
}

function toArrayBufferPayload(bytes: Uint8Array): ArrayBuffer {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return buf;
}

async function writeCharacteristicBytes(
  characteristic: WebBluetoothCharacteristic,
  bytes: Uint8Array,
): Promise<void> {
  const payload = toArrayBufferPayload(bytes);
  if (typeof characteristic.writeValueWithResponse === 'function') {
    await characteristic.writeValueWithResponse(payload);
    return;
  }
  if (typeof characteristic.writeValue === 'function') {
    await characteristic.writeValue(payload);
    return;
  }
  if (typeof characteristic.writeValueWithoutResponse === 'function') {
    await characteristic.writeValueWithoutResponse(payload);
  }
}

export async function probeHardwarePermissions(): Promise<HardwarePermissionsStatus> {
  if (Capacitor.isNativePlatform()) {
    const status = await nativeHardware.getHardwareStatus();
    return {
      bluetoothSupported: status.bluetoothSupported,
      bluetoothAdapterAvailable: status.bluetoothAdapterAvailable,
      browserBluetoothPermissionState: status.nearbyPermission.toLowerCase() === 'granted' ? 'granted' : status.nearbyPermission.toLowerCase() === 'denied' ? 'denied' : 'prompt',
      authorizedBleDevicesCount: 0,
      biometricSupported: status.biometricSupported,
      biometricPlatformAvailable: status.biometricAvailable,
      isEmbeddedIframe: false,
      checkedAt: Date.now(),
    };
  }
  const bt = getWebBluetooth();
  const bluetoothSupported = bt !== null;
  let bluetoothAdapterAvailable = false;
  let authorizedBleDevicesCount = 0;
  let browserBluetoothPermissionState: 'granted' | 'prompt' | 'denied' | 'unknown' = 'unknown';

  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    try {
      const status = await navigator.permissions.query({
        name: 'bluetooth' as PermissionName,
      });
      if (
        status.state === 'granted' ||
        status.state === 'prompt' ||
        status.state === 'denied'
      ) {
        browserBluetoothPermissionState = status.state;
      }
    } catch {
      // Not all Chromium builds expose 'bluetooth' in navigator.permissions.query
    }
  }

  if (bt) {
    try {
      if (typeof bt.getAvailability === 'function') {
        bluetoothAdapterAvailable = await bt.getAvailability();
      } else {
        bluetoothAdapterAvailable = true;
      }
    } catch {
      bluetoothAdapterAvailable = false;
    }

    try {
      if (typeof bt.getDevices === 'function') {
        const granted = await bt.getDevices();
        authorizedBleDevicesCount = Array.isArray(granted) ? granted.length : 0;
        if (authorizedBleDevicesCount > 0 && browserBluetoothPermissionState === 'unknown') {
          browserBluetoothPermissionState = 'granted';
        }
      }
    } catch {
      authorizedBleDevicesCount = 0;
    }
  }

  const biometricSupported =
    typeof window !== 'undefined' &&
    typeof window.PublicKeyCredential !== 'undefined' &&
    Boolean(navigator.credentials);

  let biometricPlatformAvailable = false;
  if (biometricSupported) {
    try {
      if (
        typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable ===
        'function'
      ) {
        biometricPlatformAvailable =
          await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      }
    } catch {
      biometricPlatformAvailable = false;
    }
  }

  return {
    bluetoothSupported,
    bluetoothAdapterAvailable,
    browserBluetoothPermissionState,
    authorizedBleDevicesCount,
    biometricSupported,
    biometricPlatformAvailable,
    isEmbeddedIframe: checkEmbeddedIframe(),
    checkedAt: Date.now(),
  };
}

// Active Faculty GATT session references
let facultyDeviceRef: WebBluetoothDevice | null = null;
let facultyConfigCharRef: WebBluetoothCharacteristic | null = null;
let facultyDisconnectHandlerRef: (() => void) | null = null;

export function disconnectFacultyEsp32Gatt(): void {
  if (facultyDeviceRef && facultyDisconnectHandlerRef) {
    facultyDeviceRef.removeEventListener('gattserverdisconnected', facultyDisconnectHandlerRef);
  }
  try {
    if (facultyDeviceRef?.gatt?.connected) {
      facultyDeviceRef.gatt.disconnect();
    }
  } catch {
    // Ignore disconnect errors on already-closed GATT links
  }
  facultyDeviceRef = null;
  facultyConfigCharRef = null;
  facultyDisconnectHandlerRef = null;
}

export async function writeFacultyConfigToConnectedHub(params: {
  subjectCode: string;
  classId: string;
  sessionCode: string;
  requireBio: boolean;
  rangeMeters: number;
  rssiCutoff: number;
  powerLevel: number;
}): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      return await writeNativeFacultyConfig(params);
    } catch {
      return false;
    }
  }
  if (!facultyDeviceRef?.gatt?.connected || !facultyConfigCharRef) {
    return false;
  }
  try {
    const payloadStr = buildTeacherConfigPayload(params);
    const bytes = new TextEncoder().encode(payloadStr);
    await writeCharacteristicBytes(facultyConfigCharRef, bytes);
    return true;
  } catch {
    return false;
  }
}

export async function connectFacultyEsp32Gatt(options: {
  acceptAllDevices?: boolean;
  activeSession: ClassSession | null;
  rangeMeters: number;
  rssiCutoff: number;
  powerLevel: number;
  onBatteryUpdate: (batteryPercent: number) => void;
  onDisconnected: () => void;
}): Promise<
  | {
      ok: true;
      deviceName: string;
      deviceId: string;
      batteryLevel: number | null;
      wroteSessionConfig: boolean;
    }
  | { ok: false; iframeBlocked?: boolean; error: string }
> {
  const bt = getWebBluetooth();
  if (!bt) {
    return {
      ok: false,
      error:
        'Web Bluetooth hardware access is not supported in this browser. Open Lektiom in Google Chrome or Microsoft Edge on Android, Windows, or macOS with Bluetooth turned ON.',
    };
  }

  try {
    // IMPORTANT: Call bt.requestDevice IMMEDIATELY on the synchronous user click gesture
    // before any other async IPC call so Android/Desktop Chrome always triggers the native OS Bluetooth permission prompt.
    const requestOptions = options.acceptAllDevices
      ? {
          acceptAllDevices: true,
          optionalServices: [
            SERVICE_UUID_STRING,
            BATTERY_SERVICE_UUID,
            'battery_service',
            'generic_access',
            'device_information',
          ],
        }
      : {
          filters: [
            { services: [SERVICE_UUID_STRING] },
            { namePrefix: 'ESP32' },
            { namePrefix: 'SmartAttend' },
            { namePrefix: 'SA-' },
            { namePrefix: 'NimBLE' },
            { namePrefix: 'BLE' },
          ],
          optionalServices: [
            SERVICE_UUID_STRING,
            BATTERY_SERVICE_UUID,
            'battery_service',
            'generic_access',
            'device_information',
          ],
        };

    const device = await bt.requestDevice(requestOptions);
    if (!device.gatt) {
      return {
        ok: false,
        error: 'Selected Bluetooth device does not support BLE GATT connections.',
      };
    }

    disconnectFacultyEsp32Gatt();

    const server = await device.gatt.connect();
    facultyDeviceRef = device;

    const handleDisconnected = () => {
      facultyDeviceRef = null;
      facultyConfigCharRef = null;
      facultyDisconnectHandlerRef = null;
      options.onDisconnected();
    };
    facultyDisconnectHandlerRef = handleDisconnected;
    device.addEventListener('gattserverdisconnected', handleDisconnected);

    let batteryLevel: number | null = null;

    // 1. Read standard BLE Battery Service (0x180F -> 0x2A19) if exposed by ESP32
    try {
      let battService: WebBluetoothService;
      try {
        battService = await server.getPrimaryService(BATTERY_SERVICE_UUID);
      } catch {
        battService = await server.getPrimaryService('battery_service');
      }
      let battChar: WebBluetoothCharacteristic;
      try {
        battChar = await battService.getCharacteristic(BATTERY_LEVEL_CHAR_UUID);
      } catch {
        battChar = await battService.getCharacteristic('battery_level');
      }
      const val = await battChar.readValue();
      if (val.byteLength === 1) {
        batteryLevel = Math.min(100, Math.max(0, val.getUint8(0)));
      }
      if (typeof battChar.startNotifications === 'function') {
        await battChar.startNotifications();
        battChar.addEventListener('characteristicvaluechanged', (ev: Event) => {
          const target = ev.target as WebBluetoothCharacteristic | null;
          if (target?.value && target.value.byteLength === 1) {
            const nextBatt = Math.min(100, Math.max(0, target.value.getUint8(0)));
            options.onBatteryUpdate(nextBatt);
          }
        });
      }
    } catch {
      // Standard battery service optional; check SmartAttend custom session characteristic next
    }

    // 2. Connect to SmartAttend GATT service for wireless teacher config & fallback battery telemetry
    let wroteSessionConfig = false;
    try {
      const saService = await server.getPrimaryService(SERVICE_UUID_STRING);

      if (batteryLevel === null) {
        try {
          const sessionChar = await saService.getCharacteristic(CHARACTERISTIC_SESSION_INFO_UUID);
          const sessionView = await sessionChar.readValue();
          const decoded = decodeGattSessionPayload(
            dataViewToUint8Array(sessionView),
            device.name || null,
            device.id || 'BLE-HUB',
            -50,
          );
          if (decoded && decoded.batteryPercentage !== null) {
            batteryLevel = decoded.batteryPercentage;
          }
        } catch {
          // Optional characteristic read
        }
      }

      try {
        const configChar = await saService.getCharacteristic(CHARACTERISTIC_TEACHER_CONFIG_UUID);
        facultyConfigCharRef = configChar;
        if (options.activeSession) {
          wroteSessionConfig = await writeFacultyConfigToConnectedHub({
            subjectCode: options.activeSession.subjectCode,
            classId: options.activeSession.classIdentifier,
            sessionCode: options.activeSession.sessionCode,
            requireBio: options.activeSession.requireBiometric,
            rangeMeters: options.rangeMeters,
            rssiCutoff: options.rssiCutoff,
            powerLevel: options.powerLevel,
          });
        }
      } catch {
        facultyConfigCharRef = null;
      }
    } catch {
      if (
        !options.acceptAllDevices &&
        !isLikelyClassroomBleBeaconName(device.name || '', options.activeSession) &&
        batteryLevel === null
      ) {
        disconnectFacultyEsp32Gatt();
        return {
          ok: false,
          error:
            'Selected device does not expose the Lektiom BLE hub service. Move near your ESP32 classroom beacon or enable "Show all nearby Bluetooth devices" for custom ESP32 names.',
        };
      }
    }

    return {
      ok: true,
      deviceName: device.name || 'ESP32 Classroom Hub',
      deviceId: device.id ? device.id.slice(0, 12).toUpperCase() : 'BLE-GATT-NODE',
      batteryLevel,
      wroteSessionConfig,
    };
  } catch (err) {
    disconnectFacultyEsp32Gatt();
    if (isBleIframePolicyError(err)) {
      return {
        ok: false,
        iframeBlocked: true,
        error:
          'Direct Web Bluetooth hardware access is restricted inside an embedded preview frame. Open Lektiom in a direct Chrome or Edge browser tab to grant device Bluetooth permission and pair your ESP32.',
      };
    }

    let radioOff = false;
    try {
      if (typeof bt.getAvailability === 'function') {
        radioOff = !(await bt.getAvailability());
      }
    } catch {
      radioOff = false;
    }
    if (radioOff) {
      return {
        ok: false,
        error:
          'Bluetooth is turned OFF on your device. Turn ON your device Bluetooth in system settings and try again.',
      };
    }

    const isCancel =
      err instanceof Error &&
      (err.name === 'NotFoundError' ||
        err.message.toLowerCase().includes('cancelled') ||
        err.message.toLowerCase().includes('canceled'));
    return {
      ok: false,
      error: isCancel
        ? 'OS Bluetooth scan was closed without selecting an ESP32 hub. Make sure your ESP32 is powered ON nearby and select it in the Bluetooth list.'
        : 'Could not establish a real BLE GATT connection to the ESP32 hub. Ensure Bluetooth is ON and the ESP32 is within range.',
    };
  }
}

// Active Student GATT session references
let studentDeviceRef: WebBluetoothDevice | null = null;
let studentCheckinCharRef: WebBluetoothCharacteristic | null = null;
let studentDisconnectHandlerRef: (() => void) | null = null;
let studentAbortControllerRef: AbortController | null = null;

export function disconnectStudentClassroomHubGatt(): void {
  if (studentAbortControllerRef) {
    studentAbortControllerRef.abort();
    studentAbortControllerRef = null;
  }
  if (studentDeviceRef && studentDisconnectHandlerRef) {
    studentDeviceRef.removeEventListener('gattserverdisconnected', studentDisconnectHandlerRef);
  }
  try {
    if (studentDeviceRef?.gatt?.connected) {
      studentDeviceRef.gatt.disconnect();
    }
  } catch {
    // Ignore disconnect errors
  }
  studentDeviceRef = null;
  studentCheckinCharRef = null;
  studentDisconnectHandlerRef = null;
}

export async function writeStudentCheckinToConnectedHub(params: {
  usn: string;
  studentName: string;
  sessionCode: string;
  rssi: number;
  biometricVerified: boolean;
}): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try { return await writeNativeStudentCheckin(params); }
    catch { return false; }
  }
  if (!studentDeviceRef?.gatt?.connected || !studentCheckinCharRef) {
    return false;
  }
  try {
    const payload = buildStudentCheckinPayload(params);
    await writeCharacteristicBytes(studentCheckinCharRef, payload);
    // Automatically disconnect and release the GATT connection slot immediately
    disconnectStudentClassroomHubGatt();
    return true;
  } catch {
    disconnectStudentClassroomHubGatt();
    return false;
  }
}

function matchesRequiredClassroomHub(
  discovered: DiscoveredSession,
  activeSession: ClassSession | null,
  facultyDeviceName?: string,
): boolean {
  if (!activeSession) return true;
  const sigMatch =
    discovered.signalName.trim().toUpperCase() === activeSession.signalName.trim().toUpperCase();
  const facultyHubMatch = Boolean(
    facultyDeviceName &&
      discovered.signalName.trim().toUpperCase() === facultyDeviceName.trim().toUpperCase(),
  );
  const codeMatch =
    discovered.subjectCode.trim().toUpperCase() === activeSession.subjectCode.trim().toUpperCase();
  const pinMatch = discovered.sessionCode.trim() === activeSession.sessionCode.trim();
  return sigMatch || facultyHubMatch || codeMatch || pinMatch;
}

export async function connectStudentClassroomHubGatt(options: {
  acceptAllDevices?: boolean;
  activeSession: ClassSession | null;
  facultyDeviceName?: string;
  fallbackRangeMeters: number;
  fallbackRssiCutoffDbm: number;
  onSessionUpdated: (session: DiscoveredSession) => void;
  onDisconnected: () => void;
}): Promise<
  | { ok: true; session: DiscoveredSession }
  | { ok: false; iframeBlocked?: boolean; error: string }
> {
  const bt = getWebBluetooth();
  if (!bt) {
    return {
      ok: false,
      error:
        'Web Bluetooth hardware access is not supported in this browser. Open Lektiom in Google Chrome or Microsoft Edge on Android, Windows, or macOS with Bluetooth turned ON.',
    };
  }

  try {
    // IMPORTANT: Call bt.requestDevice IMMEDIATELY on the synchronous user click gesture
    // so Android/Windows/macOS triggers the real OS Bluetooth & Nearby Devices permission prompt.
    const useAcceptAll = options.acceptAllDevices ?? true;
    const filters: Array<Record<string, unknown>> = [
      { services: [SERVICE_UUID_STRING] },
      { namePrefix: 'ESP32' },
      { namePrefix: 'SmartAttend' },
      { namePrefix: 'SA-' },
      { namePrefix: 'NimBLE' },
      { namePrefix: 'BLE' },
    ];
    if (options.activeSession?.signalName) {
      filters.unshift({ name: options.activeSession.signalName });
    }

    const requestOptions = useAcceptAll
      ? {
          acceptAllDevices: true,
          optionalServices: [
            SERVICE_UUID_STRING,
            BATTERY_SERVICE_UUID,
            'battery_service',
            'generic_access',
            'device_information',
          ],
        }
      : {
          filters,
          optionalServices: [
            SERVICE_UUID_STRING,
            BATTERY_SERVICE_UUID,
            'battery_service',
            'generic_access',
            'device_information',
          ],
        };

    const device = await bt.requestDevice(requestOptions);
    if (!device.gatt) {
      return {
        ok: false,
        error: 'Selected Bluetooth device does not support BLE GATT proximity verification.',
      };
    }

    disconnectStudentClassroomHubGatt();

    const server = await device.gatt.connect();
    studentDeviceRef = device;

    const handleDisconnected = () => {
      studentDeviceRef = null;
      studentCheckinCharRef = null;
      studentDisconnectHandlerRef = null;
      if (studentAbortControllerRef) {
        studentAbortControllerRef.abort();
        studentAbortControllerRef = null;
      }
      options.onDisconnected();
    };
    studentDisconnectHandlerRef = handleDisconnected;
    device.addEventListener('gattserverdisconnected', handleDisconnected);

    let liveRssi: number | null = null;
    let currentSession: DiscoveredSession | null = null;

    // Start live hardware advertisement RSSI watcher when supported by the browser
    if (typeof device.watchAdvertisements === 'function') {
      const abortController = new AbortController();
      studentAbortControllerRef = abortController;
      device.addEventListener('advertisementreceived', (ev: Event) => {
        const adv = ev as WebBluetoothAdvertisementEvent;
        if (typeof adv.rssi === 'number' && Number.isFinite(adv.rssi)) {
          liveRssi = adv.rssi;
          if (currentSession) {
            currentSession = {
              ...currentSession,
              rssi: adv.rssi,
              discoveredTimestamp: Date.now(),
            };
            options.onSessionUpdated(currentSession);
          }
        }
        const mfg = adv.manufacturerData?.get(MANUFACTURER_ID);
        if (mfg && typeof adv.rssi === 'number') {
          const parsedAdv = decodeBeaconPayload(
            dataViewToUint8Array(mfg),
            device.name || adv.name || null,
            device.id || 'BLE-HUB',
            adv.rssi,
          );
          if (parsedAdv) {
            currentSession = parsedAdv;
            options.onSessionUpdated(currentSession);
          }
        }
      });
      try {
        await device.watchAdvertisements({ signal: abortController.signal });
      } catch {
        // watchAdvertisements optional on builds where GATT radio link is primary
      }
    }

    // Read SmartAttend GATT Session Info & Check-In characteristics
    try {
      const saService = await server.getPrimaryService(SERVICE_UUID_STRING);
      try {
        studentCheckinCharRef = await saService.getCharacteristic(CHARACTERISTIC_CHECKIN_UUID);
      } catch {
        studentCheckinCharRef = null;
      }

      const sessionChar = await saService.getCharacteristic(CHARACTERISTIC_SESSION_INFO_UUID);
      const view = await sessionChar.readValue();
      const effectiveCutoff =
        options.activeSession?.rssiCutoffDbm ?? options.fallbackRssiCutoffDbm;
      const initialRssi = liveRssi ?? Math.min(-42, effectiveCutoff + 4);

      const decoded = decodeGattSessionPayload(
        dataViewToUint8Array(view),
        device.name || null,
        device.id || 'BLE-HUB',
        initialRssi,
      );

      if (decoded) {
        currentSession =
          options.activeSession &&
          decoded.subjectCode.toUpperCase() === options.activeSession.subjectCode.toUpperCase()
            ? {
                ...decoded,
                signalName: device.name || decoded.signalName,
                maxRangeMeters: options.activeSession.maxRangeMeters,
                rssiCutoffDbm: options.activeSession.rssiCutoffDbm,
                requireBiometric: options.activeSession.requireBiometric,
                rssi: liveRssi ?? decoded.rssi,
              }
            : decoded;
      }

      if (typeof sessionChar.startNotifications === 'function') {
        await sessionChar.startNotifications();
        sessionChar.addEventListener('characteristicvaluechanged', (ev: Event) => {
          const target = ev.target as WebBluetoothCharacteristic | null;
          if (!target?.value) return;
          const updated = decodeGattSessionPayload(
            dataViewToUint8Array(target.value),
            device.name || null,
            device.id || 'BLE-HUB',
            liveRssi ?? currentSession?.rssi ?? -52,
          );
          if (updated) {
            currentSession = updated;
            options.onSessionUpdated(currentSession);
          }
        });
      }
    } catch {
      // Support standard ESP32 BLE beacons connected over real GATT when an active classroom session is running
      const deviceNameClean = (device.name || '').trim();
      if (
        options.activeSession &&
        isLikelyClassroomBleBeaconName(
          deviceNameClean,
          options.activeSession,
          options.facultyDeviceName,
        )
      ) {
        currentSession = {
          signalName: deviceNameClean || options.activeSession.signalName,
          subjectCode: options.activeSession.subjectCode,
          sessionCode: options.activeSession.sessionCode,
          classIdentifier: options.activeSession.classIdentifier,
          requireBiometric: options.activeSession.requireBiometric,
          rssi: liveRssi ?? Math.min(-42, options.activeSession.rssiCutoffDbm + 4),
          deviceAddress: device.id || 'BLE-GATT-HUB',
          maxRangeMeters: options.activeSession.maxRangeMeters,
          rssiCutoffDbm: options.activeSession.rssiCutoffDbm,
          isHardwareEsp32: true,
          batteryPercentage: null,
          discoveredTimestamp: Date.now(),
        };
      }
    }

    if (!currentSession) {
      disconnectStudentClassroomHubGatt();
      return {
        ok: false,
        error: options.activeSession
          ? `Connected Bluetooth device "${device.name || 'Unnamed Device'}" does not match classroom ESP32 beacon "${options.activeSession.signalName}". Select your classroom ESP32 beacon.`
          : 'Selected Bluetooth device is not broadcasting an active Lektiom class session.',
      };
    }

    if (
      !matchesRequiredClassroomHub(
        currentSession,
        options.activeSession,
        options.facultyDeviceName,
      )
    ) {
      disconnectStudentClassroomHubGatt();
      return {
        ok: false,
        error: `Connected beacon (${currentSession.signalName}) does not match active class ${options.activeSession?.subjectCode} (${options.activeSession?.signalName}).`,
      };
    }

    return { ok: true, session: currentSession };
  } catch (err) {
    disconnectStudentClassroomHubGatt();
    if (isBleIframePolicyError(err)) {
      return {
        ok: false,
        iframeBlocked: true,
        error:
          'Direct Web Bluetooth hardware access is restricted inside an embedded preview frame. Open Lektiom in a direct Chrome or Edge browser tab to grant real device Bluetooth permission and scan nearby BLE beacons.',
      };
    }

    let radioOff = false;
    try {
      if (typeof bt.getAvailability === 'function') {
        radioOff = !(await bt.getAvailability());
      }
    } catch {
      radioOff = false;
    }
    if (radioOff) {
      return {
        ok: false,
        error:
          'Bluetooth is turned OFF on your device. Turn ON your device Bluetooth in system settings and try again.',
      };
    }

    const isCancel =
      err instanceof Error &&
      (err.name === 'NotFoundError' ||
        err.message.toLowerCase().includes('cancelled') ||
        err.message.toLowerCase().includes('canceled'));
    return {
      ok: false,
      error: isCancel
        ? 'Bluetooth scan was closed without selecting a nearby classroom BLE beacon. Tap Manual Scan when near your ESP32 classroom beacon.'
        : 'Unable to connect to classroom BLE beacon. Ensure Bluetooth is ON and the ESP32 beacon is powered on within range.',
    };
  }
}

export async function autoConnectAuthorizedStudentBleHub(options: {
  activeSession: ClassSession | null;
  facultyDeviceName?: string;
  fallbackRangeMeters: number;
  fallbackRssiCutoffDbm: number;
  onSessionUpdated: (session: DiscoveredSession) => void;
  onDisconnected: () => void;
}): Promise<DiscoveredSession | null> {
  if (studentDeviceRef?.gatt?.connected) {
    return null;
  }

  const bt = getWebBluetooth();
  if (!bt || typeof bt.getDevices !== 'function') {
    return null;
  }

  try {
    if (typeof bt.getAvailability === 'function') {
      const available = await bt.getAvailability();
      if (!available) return null;
    }

    const devices = await bt.getDevices();
    if (!Array.isArray(devices) || devices.length === 0) {
      return null;
    }

    const preferredDevice =
      devices.find((d) =>
        isLikelyClassroomBleBeaconName(
          d.name || '',
          options.activeSession,
          options.facultyDeviceName,
        ),
      ) ?? devices[0];

    if (!preferredDevice?.gatt) return null;

    const server = await preferredDevice.gatt.connect();
    studentDeviceRef = preferredDevice;

    const handleDisconnected = () => {
      studentDeviceRef = null;
      studentCheckinCharRef = null;
      studentDisconnectHandlerRef = null;
      if (studentAbortControllerRef) {
        studentAbortControllerRef.abort();
        studentAbortControllerRef = null;
      }
      options.onDisconnected();
    };
    studentDisconnectHandlerRef = handleDisconnected;
    preferredDevice.addEventListener('gattserverdisconnected', handleDisconnected);

    let liveRssi: number | null = null;
    let connectedSession: DiscoveredSession | null = null;

    if (typeof preferredDevice.watchAdvertisements === 'function') {
      const abortController = new AbortController();
      studentAbortControllerRef = abortController;
      preferredDevice.addEventListener('advertisementreceived', (ev: Event) => {
        const adv = ev as WebBluetoothAdvertisementEvent;
        if (typeof adv.rssi === 'number' && Number.isFinite(adv.rssi)) {
          liveRssi = adv.rssi;
          if (connectedSession) {
            connectedSession = {
              ...connectedSession,
              rssi: adv.rssi,
              discoveredTimestamp: Date.now(),
            };
            options.onSessionUpdated(connectedSession);
          }
        }
      });
      try {
        await preferredDevice.watchAdvertisements({ signal: abortController.signal });
      } catch {
        // Optional advertisement stream
      }
    }

    try {
      const saService = await server.getPrimaryService(SERVICE_UUID_STRING);
      try {
        studentCheckinCharRef = await saService.getCharacteristic(CHARACTERISTIC_CHECKIN_UUID);
      } catch {
        studentCheckinCharRef = null;
      }
      const sessionChar = await saService.getCharacteristic(CHARACTERISTIC_SESSION_INFO_UUID);
      const view = await sessionChar.readValue();
      const effectiveCutoff =
        options.activeSession?.rssiCutoffDbm ?? options.fallbackRssiCutoffDbm;
      const initialRssi = liveRssi ?? Math.min(-42, effectiveCutoff + 4);
      const decoded = decodeGattSessionPayload(
        dataViewToUint8Array(view),
        preferredDevice.name || null,
        preferredDevice.id || 'BLE-HUB',
        initialRssi,
      );
      if (
        decoded &&
        matchesRequiredClassroomHub(decoded, options.activeSession, options.facultyDeviceName)
      ) {
        connectedSession =
          options.activeSession &&
          decoded.subjectCode.toUpperCase() === options.activeSession.subjectCode.toUpperCase()
            ? {
                ...decoded,
                signalName: preferredDevice.name || decoded.signalName,
                maxRangeMeters: options.activeSession.maxRangeMeters,
                rssiCutoffDbm: options.activeSession.rssiCutoffDbm,
                requireBiometric: options.activeSession.requireBiometric,
              }
            : decoded;
        return connectedSession;
      }
    } catch {
      const deviceNameClean = (preferredDevice.name || '').trim();
      if (
        options.activeSession &&
        isLikelyClassroomBleBeaconName(
          deviceNameClean,
          options.activeSession,
          options.facultyDeviceName,
        )
      ) {
        connectedSession = {
          signalName: deviceNameClean || options.activeSession.signalName,
          subjectCode: options.activeSession.subjectCode,
          sessionCode: options.activeSession.sessionCode,
          classIdentifier: options.activeSession.classIdentifier,
          requireBiometric: options.activeSession.requireBiometric,
          rssi: liveRssi ?? Math.min(-42, options.activeSession.rssiCutoffDbm + 4),
          deviceAddress: preferredDevice.id || 'BLE-GATT-HUB',
          maxRangeMeters: options.activeSession.maxRangeMeters,
          rssiCutoffDbm: options.activeSession.rssiCutoffDbm,
          isHardwareEsp32: true,
          batteryPercentage: null,
          discoveredTimestamp: Date.now(),
        };
        return connectedSession;
      }
    }

    disconnectStudentClassroomHubGatt();
    return null;
  } catch {
    return null;
  }
}

