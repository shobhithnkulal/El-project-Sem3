/*
  Lektiom BLE attendance hub – ESP32 DevKit (ESP-WROOM-32)

  Arduino IDE board: "ESP32 Dev Module"
  Uses the ESP32 board package's built-in BLE library. No third-party BLE
  library is needed for the normal ESP32 DevKit.

  IMPORTANT: This program advertises the compact "SA" manufacturer packet
  that the installed Lektiom Android app scans for. Keep the UUIDs unchanged.
*/
#include <BLEDevice.h>
#include <BLEUtils.h>
#include <BLEServer.h>
#include <BLE2902.h>
#include <esp_bt.h>

// Must match src/lib/protocol.ts in the Lektiom app.
#define SERVICE_UUID              "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
#define CHAR_SESSION_UUID         "beb5483e-36e1-4688-b7f5-ea07361b26a8"
#define CHAR_CHECKIN_UUID         "cba1d466-344c-4be3-ab3f-189f80dd7518"
#define CHAR_TEACHER_CONFIG_UUID  "d7c8192a-89a1-432d-9bc7-60e0a5c4e912"
#define BATTERY_SERVICE_UUID      "0000180f-0000-1000-8000-00805f9b34fb"
#define BATTERY_LEVEL_CHAR_UUID   "00002a19-0000-1000-8000-00805f9b34fb"

// Do not use these GPIOs for LEDs: 0, 2, 12 and 15 affect ESP32 boot.
#define LED_BLUE_PIN    25  // BLE central connected
#define LED_RED_PIN     27  // low battery warning (TP4056's own LED shows charging)
#define BATTERY_ADC_PIN 34  // midpoint of 100k/100k battery divider

// This is a protocol token, not a security boundary. It must be replaced with
// authenticated native app / server control before real institutional use.
const String TEACHER_ADMIN_KEY = "SA-FACULTY-2026";

BLEServer* server = nullptr;
BLEAdvertising* advertising = nullptr;
BLECharacteristic* sessionChar = nullptr;
BLECharacteristic* checkinChar = nullptr;
BLECharacteristic* teacherConfigChar = nullptr;
BLECharacteristic* batteryChar = nullptr;

String subjectCode = "READY";
String classId = "LEKTIOM-HUB";
String sessionCode = "000000";
bool requireBiometric = false;
bool sessionActive = false;
bool bleClientConnected = false;
int maxRangeMeters = 2;
int rssiCutoffDbm = -58;
int txPowerLevel = 0;
uint8_t batteryPercent = 0;
unsigned long lastBatteryUpdate = 0;
float filteredCellVoltage = 0.0f;

uint8_t readBatteryPercent() {
  // Battery positive -> 100k -> GPIO34 -> 100k -> GND.
  // Do not connect a Li-ion battery directly to GPIO34.
  // Several samples and a slow filter prevent reconnects from displaying a
  // different percentage because of normal ESP32 ADC noise.
  uint32_t total = 0;
  for (int i = 0; i < 48; i++) { total += analogRead(BATTERY_ADC_PIN); delay(3); }
  float raw = total / 48.0f;
  float pinVoltage = (raw / 4095.0f) * 3.3f;
  float cellVoltage = pinVoltage * 2.0f;
  if (filteredCellVoltage == 0.0f) filteredCellVoltage = cellVoltage;
  else filteredCellVoltage = (filteredCellVoltage * 0.90f) + (cellVoltage * 0.10f);
  if (filteredCellVoltage >= 4.18f) return 100;
  if (filteredCellVoltage <= 3.30f) return 0;
  return (uint8_t)constrain((filteredCellVoltage - 3.30f) * 100.0f / 0.88f, 0.0f, 100.0f);
}

void applyTxPower(int level) {
  esp_power_level_t power = ESP_PWR_LVL_N12;
  if (level == 1) power = ESP_PWR_LVL_N6;
  else if (level == 2) power = ESP_PWR_LVL_P3;
  else if (level >= 3) power = ESP_PWR_LVL_P9;
  esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_ADV, power);
  esp_ble_tx_power_set(ESP_BLE_PWR_TYPE_DEFAULT, power);
}

String gattSessionText() {
  // Exact format decoded by the Lektiom browser/GATT client.
  return subjectCode + "|" + classId + "|" + sessionCode + "|" +
    (requireBiometric ? "1" : "0") + "|" + String(maxRangeMeters) + "|" +
    String(rssiCutoffDbm) + "|" + String(batteryPercent);
}

void updateAdvertisement() {
  sessionChar->setValue(gattSessionText().c_str());

  advertising->stop();
  BLEAdvertisementData advData;
  BLEAdvertisementData scanResponse;

  // Android getManufacturerSpecificData(0xFFFF) removes the first two bytes.
  // Therefore the first two bytes below are the reserved test manufacturer ID
  // FF FF and the data after them must start with ASCII "SA".
  String mfg = "";
  mfg += (char)0xFF;
  mfg += (char)0xFF;
  mfg += "SA";
  String fixedCode = sessionActive ? sessionCode : "000000";
  while (fixedCode.length() < 6) fixedCode += " ";
  fixedCode = fixedCode.substring(0, 6);
  mfg += fixedCode.c_str();
  mfg += (char)(sessionActive && requireBiometric ? 1 : 0);
  mfg += (char)(maxRangeMeters < 1 ? 0 : (uint8_t)constrain(maxRangeMeters, 1, 100));
  mfg += (char)((uint8_t)constrain(abs(rssiCutoffDbm), 35, 100));
  mfg += (char)batteryPercent;
  String safeSubject = sessionActive ? subjectCode : "READY";
  safeSubject.toUpperCase();
  safeSubject.replace("|", "");
  if (safeSubject.length() > 10) safeSubject = safeSubject.substring(0, 10);
  mfg += safeSubject.c_str();
  advData.setManufacturerData(mfg);
  scanResponse.setName(sessionActive ? "ESP32-LEKTIOM-ACTIVE" : "ESP32-LEKTIOM-READY");
  scanResponse.setCompleteServices(BLEUUID(SERVICE_UUID));
  advertising->setAdvertisementData(advData);
  advertising->setScanResponseData(scanResponse);
  advertising->start();
}

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer*) override {
    bleClientConnected = true;
    digitalWrite(LED_BLUE_PIN, HIGH);
  }
  void onDisconnect(BLEServer*) override {
    bleClientConnected = false;
    digitalWrite(LED_BLUE_PIN, LOW);
    delay(100);
    advertising->start();
  }
};

class TeacherConfigCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* characteristic) override {
    String rx = characteristic->getValue();
    if (rx == TEACHER_ADMIN_KEY + "|OFF") {
      sessionActive = false;
      updateAdvertisement();
      return;
    }
    // SA-FACULTY-2026|SUBJECT|CLASS|PIN|BIO(0/1)|POWER|RANGE|RSSI
    String prefix = TEACHER_ADMIN_KEY + "|";
    if (!rx.startsWith(prefix)) return;
    String parts[8]; int start = 0;
    for (int i = 0; i < 8; i++) {
      int end = rx.indexOf('|', start);
      parts[i] = (end < 0) ? rx.substring(start) : rx.substring(start, end);
      if (end < 0) { start = rx.length(); break; }
      start = end + 1;
    }
    // parts[0] is the key; require all remaining config fields.
    if (parts[1].isEmpty() || parts[2].isEmpty() || parts[3].isEmpty() || parts[7].isEmpty()) return;
    subjectCode = parts[1]; classId = parts[2]; sessionCode = parts[3];
    requireBiometric = parts[4] == "1";
    txPowerLevel = constrain(parts[5].toInt(), 0, 3);
    maxRangeMeters = constrain(parts[6].toInt(), 1, 100);
    rssiCutoffDbm = constrain(parts[7].toInt(), -100, -35);
    sessionActive = true;
    applyTxPower(txPowerLevel);
    updateAdvertisement();
  }
};

class CheckinCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* characteristic) override {
    // The app writes: CHECKIN|USN|Name|SessionPin|bio|RSSI|timestamp.
    // This firmware only acknowledges receipt by a short blue LED blink.
    // Authoritative attendance must be written by the authenticated app/server,
    // not trusted from a public BLE message alone.
    String rx = characteristic->getValue();
    if (rx.startsWith("CHECKIN|")) {
      digitalWrite(LED_BLUE_PIN, HIGH); delay(120);
      digitalWrite(LED_BLUE_PIN, bleClientConnected ? HIGH : LOW);
    }
  }
};

void setup() {
  Serial.begin(115200);
  pinMode(LED_BLUE_PIN, OUTPUT); pinMode(LED_RED_PIN, OUTPUT);
  digitalWrite(LED_BLUE_PIN, LOW); digitalWrite(LED_RED_PIN, LOW);
  analogReadResolution(12);
  analogSetPinAttenuation(BATTERY_ADC_PIN, ADC_11db);
  pinMode(BATTERY_ADC_PIN, INPUT);
  batteryPercent = readBatteryPercent();
  digitalWrite(LED_RED_PIN, batteryPercent <= 20 ? HIGH : LOW);

  BLEDevice::init("ESP32-LEKTIOM");
  server = BLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());

  BLEService* service = server->createService(SERVICE_UUID);
  sessionChar = service->createCharacteristic(CHAR_SESSION_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  sessionChar->addDescriptor(new BLE2902());
  teacherConfigChar = service->createCharacteristic(CHAR_TEACHER_CONFIG_UUID,
    BLECharacteristic::PROPERTY_WRITE);
  teacherConfigChar->setCallbacks(new TeacherConfigCallbacks());
  checkinChar = service->createCharacteristic(CHAR_CHECKIN_UUID, BLECharacteristic::PROPERTY_WRITE);
  checkinChar->setCallbacks(new CheckinCallbacks());
  service->start();

  BLEService* batteryService = server->createService(BATTERY_SERVICE_UUID);
  batteryChar = batteryService->createCharacteristic(BATTERY_LEVEL_CHAR_UUID,
    BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  batteryChar->addDescriptor(new BLE2902());
  batteryChar->setValue(&batteryPercent, 1);
  batteryService->start();

  applyTxPower(txPowerLevel);
  advertising = BLEDevice::getAdvertising();
  advertising->setMinInterval(0x00A0);
  advertising->setMaxInterval(0x00F0);
  advertising->setScanResponse(true);
  updateAdvertisement();
  Serial.println("Lektiom hub ready");
}

void loop() {
  if (millis() - lastBatteryUpdate >= 300000UL) {
    lastBatteryUpdate = millis();
    batteryPercent = readBatteryPercent();
    digitalWrite(LED_RED_PIN, batteryPercent <= 20 ? HIGH : LOW);
    batteryChar->setValue(&batteryPercent, 1);
    batteryChar->notify();
    updateAdvertisement();
  }
  delay(20);
}
