import { DiscoveredSession, RangePresetConfig, RangePresetKey } from '../types/attendance';

export const SERVICE_UUID_STRING = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
export const CHARACTERISTIC_SESSION_INFO_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
export const CHARACTERISTIC_CHECKIN_UUID = 'cba1d466-344c-4be3-ab3f-189f80dd7518';
export const CHARACTERISTIC_TEACHER_CONFIG_UUID = 'd7c8192a-89a1-432d-9bc7-60e0a5c4e912';
export const BATTERY_SERVICE_UUID = '0000180f-0000-1000-8000-00805f9b34fb';
export const BATTERY_LEVEL_CHAR_UUID = '00002a19-0000-1000-8000-00805f9b34fb';

export const TEACHER_ADMIN_KEY = 'SA-FACULTY-2026';
export const MANUFACTURER_ID = 0xffff;
export const MAGIC_HEADER = new Uint8Array([0x53, 0x41]); // "SA"

export const RANGE_PRESETS: Record<RangePresetKey, RangePresetConfig> = {
  [RangePresetKey.SUB_METER]: {
    key: RangePresetKey.SUB_METER,
    title: 'Touch / Desk (<1m)',
    subtitle: '~0.3 - 0.5 meters (Ultra-short desk proximity)',
    maxMeters: 0.5,
    // Strict sub-metre proximity threshold. The app does not apply the normal
    // RSSI grace margin to this preset, so a weak signal cannot check in.
    rssiCutoffDbm: -48,
    esp32PowerLevel: 3,
  },
  [RangePresetKey.WALK_BY]: {
    key: RangePresetKey.WALK_BY,
    title: 'Pocket Walk-By (Aisle)',
    subtitle: '~1.5 - 2 meters (Walk past student desks)',
    maxMeters: 2,
    rssiCutoffDbm: -58,
    esp32PowerLevel: 3,
  },
  [RangePresetKey.PODIUM]: {
    key: RangePresetKey.PODIUM,
    title: 'Podium / Desk',
    subtitle: '~2 - 3 meters (Strict proximity)',
    maxMeters: 3,
    rssiCutoffDbm: -62,
    esp32PowerLevel: 3,
  },
  [RangePresetKey.CLASSROOM]: {
    key: RangePresetKey.CLASSROOM,
    title: 'Standard Classroom',
    subtitle: '~8 - 10 meters (Normal class)',
    maxMeters: 10,
    rssiCutoffDbm: -74,
    esp32PowerLevel: 3,
  },
  [RangePresetKey.LECTURE_HALL]: {
    key: RangePresetKey.LECTURE_HALL,
    title: 'Large Lecture Hall',
    subtitle: '~15 - 18 meters (Wide gallery)',
    maxMeters: 18,
    rssiCutoffDbm: -82,
    esp32PowerLevel: 3,
  },
  [RangePresetKey.AUDITORIUM]: {
    key: RangePresetKey.AUDITORIUM,
    title: 'Auditorium',
    subtitle: '~25+ meters (Full venue)',
    maxMeters: 25,
    rssiCutoffDbm: -88,
    esp32PowerLevel: 3,
  },
};

export function formatRangeLabel(maxMeters: number): string {
  return maxMeters < 1 ? `<1m (≤${maxMeters}m)` : `≤${maxMeters}m`;
}

export function isSessionWithinRange(
  session: Pick<DiscoveredSession, 'rssi' | 'rssiCutoffDbm'> & { maxRangeMeters?: number },
): boolean {
  // Phone position, pockets, bodies and ESP32 antennas naturally vary RSSI by
  // several dB. Keep a small calibrated margin to avoid false out-of-range
  // results at the edge; the displayed cutoff remains the faculty setting.
  const RSSI_REAL_WORLD_MARGIN_DB = (session.maxRangeMeters ?? 10) < 1 ? 0 : 3;
  return session.rssi >= session.rssiCutoffDbm - RSSI_REAL_WORLD_MARGIN_DB;
}

export function estimateDistanceMeters(rssi: number): number {
  const measuredPower = -59.0;
  const n = 2.2;
  const exponent = (measuredPower - rssi) / (10.0 * n);
  const raw = Math.pow(10.0, exponent);
  return Math.min(50.0, Math.max(0.1, raw));
}

export function buildTeacherConfigPayload(params: {
  subjectCode: string;
  classId: string;
  sessionCode: string;
  requireBio: boolean;
  rangeMeters: number;
  rssiCutoff: number;
  powerLevel: number;
}): string {
  const { subjectCode, classId, sessionCode, requireBio, rangeMeters, rssiCutoff, powerLevel } = params;
  return `${TEACHER_ADMIN_KEY}|${subjectCode}|${classId}|${sessionCode}|${requireBio ? '1' : '0'}|${powerLevel}|${rangeMeters}|${rssiCutoff}`;
}

export function buildStudentCheckinPayload(params: {
  usn: string;
  studentName: string;
  sessionCode: string;
  rssi: number;
  biometricVerified: boolean;
  timestamp?: number;
}): Uint8Array {
  const ts = params.timestamp ?? Date.now();
  const payload = `CHECKIN|${params.usn.trim().toUpperCase()}|${params.studentName.trim()}|${params.sessionCode.trim()}|${params.biometricVerified ? '1' : '0'}|${Math.round(params.rssi)}|${ts}`;
  return new TextEncoder().encode(payload);
}

export function encodeBeaconPayload(params: {
  sessionCode: string;
  requireBiometric: boolean;
  subjectCode: string;
  maxRangeMeters?: number;
  rssiCutoff?: number;
  batteryPercent?: number;
}): Uint8Array {
  const {
    sessionCode,
    requireBiometric,
    subjectCode,
    maxRangeMeters = 10,
    rssiCutoff = -75,
    batteryPercent = 85,
  } = params;

  const encoder = new TextEncoder();
  const codePadded = encoder.encode(sessionCode.padEnd(6, ' ').slice(0, 6));
  const bioFlag = requireBiometric ? 0x01 : 0x00;
  // Use byte value 0 to encode sub-meter (<1m / 0.5m) range while preserving 1..100m integer compatibility
  const rangeByte =
    maxRangeMeters < 1 ? 0 : Math.min(100, Math.max(1, Math.round(maxRangeMeters)));
  const rssiByte = Math.min(100, Math.max(35, Math.abs(Math.round(rssiCutoff))));
  const battByte = Math.min(100, Math.max(0, Math.round(batteryPercent)));
  const subjectBytes = encoder.encode(subjectCode.slice(0, 10));

  const output = new Uint8Array(12 + subjectBytes.length);
  output[0] = MAGIC_HEADER[0];
  output[1] = MAGIC_HEADER[1];
  output.set(codePadded, 2);
  output[8] = bioFlag;
  output[9] = rangeByte;
  output[10] = rssiByte;
  output[11] = battByte;
  output.set(subjectBytes, 12);
  return output;
}

export function decodeBeaconPayload(
  data: Uint8Array,
  deviceName: string | null,
  deviceAddress: string,
  rssi: number,
  now: number = Date.now(),
): DiscoveredSession | null {
  if (data.length < 9) return null;
  if (data[0] !== MAGIC_HEADER[0] || data[1] !== MAGIC_HEADER[1]) return null;

  const decoder = new TextDecoder('ascii');
  const sessionCode = decoder.decode(data.slice(2, 8)).trim();
  const requireBiometric = data[8] === 0x01;
  const rawRange = data.length > 9 ? data[9] : 10;
  const maxRangeMeters = rawRange === 0 ? 0.5 : rawRange;
  const rssiCutoffDbm = data.length > 10 ? -data[10] : -75;
  const batteryPercentage = data.length > 11 ? Math.min(100, Math.max(0, data[11])) : null;
  const subjectCode = data.length > 12 ? decoder.decode(data.slice(12)).trim() : 'UNKNOWN';
  const signalName = deviceName || `ESP32-POCKET-${subjectCode}`;

  return {
    signalName,
    subjectCode,
    sessionCode,
    classIdentifier: `${subjectCode}-CLASS`,
    requireBiometric,
    rssi,
    deviceAddress,
    maxRangeMeters,
    rssiCutoffDbm,
    batteryPercentage,
    isHardwareEsp32: true,
    discoveredTimestamp: now,
  };
}

/**
 * Decodes GATT CHARACTERISTIC_SESSION_INFO_UUID bytes in either:
 * 1) Binary SmartAttend packet ("SA" magic header + binary fields), OR
 * 2) Pipe-delimited ESP32 GATT string: "CS401|CS401-LAB-A|492817|1|0.5|-48|85"
 */
export function decodeGattSessionPayload(
  data: Uint8Array,
  deviceName: string | null,
  deviceAddress: string,
  rssi: number,
  now: number = Date.now(),
): DiscoveredSession | null {
  const binaryDecoded = decodeBeaconPayload(data, deviceName, deviceAddress, rssi, now);
  if (binaryDecoded) {
    return binaryDecoded;
  }

  const rawText = new TextDecoder('utf-8').decode(data).trim();
  if (!rawText || !rawText.includes('|')) {
    return null;
  }

  const parts = rawText.split('|').map((p) => p.trim());
  if (parts.length < 4 || !parts[0] || !parts[2]) {
    return null;
  }

  const subjectCode = parts[0].toUpperCase();
  const classIdentifier = parts[1] || `${subjectCode}-CLASS`;
  const sessionCode = parts[2];
  const requireBiometric = parts[3] === '1' || parts[3].toLowerCase() === 'true';
  const parsedRange = parts.length > 4 ? Number(parts[4]) : 10;
  const maxRangeMeters =
    Number.isFinite(parsedRange) && parsedRange > 0 ? parsedRange : parsedRange === 0 ? 0.5 : 10;
  const parsedCutoff = parts.length > 5 ? Number(parts[5]) : -74;
  const rssiCutoffDbm = Number.isFinite(parsedCutoff) && parsedCutoff < 0 ? parsedCutoff : -74;
  const parsedBatt = parts.length > 6 ? Number(parts[6]) : NaN;
  const batteryPercentage =
    Number.isFinite(parsedBatt) && parsedBatt >= 0 && parsedBatt <= 100
      ? Math.round(parsedBatt)
      : null;

  return {
    signalName: deviceName || `ESP32-${subjectCode}`,
    subjectCode,
    sessionCode,
    classIdentifier,
    requireBiometric,
    rssi,
    deviceAddress,
    maxRangeMeters,
    rssiCutoffDbm,
    batteryPercentage,
    isHardwareEsp32: true,
    discoveredTimestamp: now,
  };
}

export const ESP32_ARDUINO_SKETCH = `/*
 * SmartAttend - Rechargeable Pocket ESP32 Hardware Hub (Walk-By Aisle Edition)
 * Hardware:
 * - ESP32 Board (NodeMCU ESP32, ESP32-C3, or LilyGO T-Display)
 * - 3.7V 800-1200mAh LiPo Battery
 * - TP4056 USB-C Charger Module with Protection (or on-board JST charger)
 * - Power Slide Switch (SPDT)
 * - 100k + 100k Resistor Voltage Divider connected to GPIO 34 (ADC1_CH6)
 */
#include <BLEDevice.h>
#include <BLEUtils.h>
#include <BLEServer.h>
#include <BLE2902.h>
#include <esp_bt.h>

#define SERVICE_UUID              "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
#define CHAR_SESSION_UUID         "beb5483e-36e1-4688-b7f5-ea07361b26a8"
#define CHAR_CHECKIN_UUID         "cba1d466-344c-4be3-ab3f-189f80dd7518"
#define CHAR_TEACHER_CONFIG_UUID  "d7c8192a-89a1-432d-9bc7-60e0a5c4e912"
#define BATTERY_SERVICE_UUID      "0000180f-0000-1000-8000-00805f9b34fb"
#define BATTERY_LEVEL_CHAR_UUID   "00002a19-0000-1000-8000-00805f9b34fb"
#define BATTERY_ADC_PIN           34

const String TEACHER_ADMIN_KEY = "SA-FACULTY-2026";

String subjectCode    = "CS401";
String classId        = "CS401-LAB-A";
String sessionCode    = "492817";
bool   requireBio     = true;
int    maxRangeMeters = 2;
int    rssiCutoffDbm  = -58;
int    powerLevel     = 0;

BLEServer* pServer = NULL;
BLECharacteristic* pSessionChar = NULL;
BLECharacteristic* pTeacherConfigChar = NULL;
BLECharacteristic* pCheckinChar = NULL;
BLECharacteristic* pBatteryChar = NULL;

unsigned long lastBatteryCheckTime = 0;
uint8_t currentBatteryPercent = 85;

uint8_t readBatteryPercentage() {
    int raw = analogRead(BATTERY_ADC_PIN);
    float pinVoltage = (raw / 4095.0) * 3.3;
    float batteryVoltage = pinVoltage * 2.0 * 1.05;
    if (batteryVoltage >= 4.18) return 100;
    if (batteryVoltage <= 3.30) return 0;
    float percent = (batteryVoltage - 3.30) / (4.20 - 3.30) * 100.0;
    return (uint8_t)constrain(percent, 0.0, 100.0);
}

void applyHardwareTxPower(int pwr) {
    esp_power_level_type_t espPwr;
    switch (pwr) {
        case 0: espPwr = ESP_PWR_LVL_N12; break;
        case 1: espPwr = ESP_PWR_LVL_N6;  break;
        case 2: espPwr = ESP_PWR_LVL_P3;  break;
        case 3: espPwr = ESP_PWR_LVL_P9;  break;
        default: espPwr = ESP_PWR_LVL_N12; break;
    }
    esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_ADV, espPwr);
    esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_DEFAULT, espPwr);
}

void updateAdvertisingPayload() {
    BLEAdvertising *pAdvertising = BLEDevice::getAdvertising();
    pAdvertising->stop();
    String sessionPayload = subjectCode + "|" + classId + "|" + sessionCode + "|" +
                            (requireBio ? "1" : "0") + "|" + String(maxRangeMeters) + "|" +
                            String(rssiCutoffDbm) + "|" + String(currentBatteryPercent);
    pSessionChar->setValue(sessionPayload.c_str());
    pAdvertising->start();
}

class TeacherConfigCallbacks: public BLECharacteristicCallbacks {
    void onWrite(BLECharacteristic *pCharacteristic) {
        String rx = pCharacteristic->getValue().c_str();
        int firstDelim = rx.indexOf('|');
        if (firstDelim < 0 || rx.substring(0, firstDelim) != TEACHER_ADMIN_KEY) return;

        int p1 = rx.indexOf('|', firstDelim + 1);
        int p2 = rx.indexOf('|', p1 + 1);
        int p3 = rx.indexOf('|', p2 + 1);
        int p4 = rx.indexOf('|', p3 + 1);
        int p5 = rx.indexOf('|', p4 + 1);
        int p6 = rx.indexOf('|', p5 + 1);

        subjectCode    = rx.substring(firstDelim + 1, p1);
        classId        = rx.substring(p1 + 1, p2);
        sessionCode    = rx.substring(p2 + 1, p3);
        requireBio     = (rx.substring(p3 + 1, p4) == "1");
        powerLevel     = rx.substring(p4 + 1, p5).toInt();
        maxRangeMeters = rx.substring(p5 + 1, p6).toInt();
        rssiCutoffDbm  = rx.substring(p6 + 1).toInt();

        applyHardwareTxPower(powerLevel);
        updateAdvertisingPayload();
    }
};

void setup() {
    Serial.begin(115200);
    pinMode(BATTERY_ADC_PIN, INPUT);
    currentBatteryPercent = readBatteryPercentage();

    BLEDevice::init("ESP32-SmartAttend-POCKET");
    pServer = BLEDevice::createServer();

    BLEService *pService = pServer->createService(SERVICE_UUID);
    pSessionChar = pService->createCharacteristic(CHAR_SESSION_UUID, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
    pSessionChar->addDescriptor(new BLE2902());
    pTeacherConfigChar = pService->createCharacteristic(CHAR_TEACHER_CONFIG_UUID, BLECharacteristic::PROPERTY_WRITE);
    pTeacherConfigChar->setCallbacks(new TeacherConfigCallbacks());
    pCheckinChar = pService->createCharacteristic(CHAR_CHECKIN_UUID, BLECharacteristic::PROPERTY_WRITE);
    pService->start();

    BLEService *pBatteryService = pServer->createService(BATTERY_SERVICE_UUID);
    pBatteryChar = pBatteryService->createCharacteristic(BATTERY_LEVEL_CHAR_UUID, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
    pBatteryChar->addDescriptor(new BLE2902());
    pBatteryChar->setValue(&currentBatteryPercent, 1);
    pBatteryService->start();

    applyHardwareTxPower(powerLevel);
    BLEAdvertising *pAdvertising = BLEDevice::getAdvertising();
    pAdvertising->addServiceUUID(SERVICE_UUID);
    pAdvertising->addServiceUUID(BATTERY_SERVICE_UUID);
    pAdvertising->setMinInterval(0x00A0);
    pAdvertising->setMaxInterval(0x00F0);
    pAdvertising->setScanResponse(true);
    pAdvertising->start();
    updateAdvertisingPayload();
}

void loop() {
    if (millis() - lastBatteryCheckTime > 30000) {
        lastBatteryCheckTime = millis();
        currentBatteryPercent = readBatteryPercentage();
        if (pBatteryChar != NULL) {
            pBatteryChar->setValue(&currentBatteryPercent, 1);
            pBatteryChar->notify();
        }
    }
    delay(1000);
}`;
