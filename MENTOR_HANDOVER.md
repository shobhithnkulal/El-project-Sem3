# Lektiom — Mentor Handover

## Deliverables included

- Final Android APK: `APK/Lektiom-v1.0.4-Assignment-Range-Fix.apk`
- ESP32 BLE hub program: `ESP32/LektiomBleHub.ino`
- Hardware wiring circuit and parts illustration: `Hardware/`
- Firebase Cloud Firestore security rules: `Firebase/firestore.rules`
- System architecture, database collections and data flow: `PROJECT_ARCHITECTURE.md`

## Faculty workflow

1. Authenticated faculty creates a subject with class/year and section.
2. Faculty connects to the ESP32 hub and starts a BLE attendance session.
3. The session is saved as an active Firestore `liveSessions` document.
4. Faculty dashboard receives student check-ins in real time and can download CSV reports.

## Student workflow

1. Authenticated student detects the nearby ESP32 BLE broadcast.
2. The app verifies RSSI against the range configured by faculty.
3. The student completes biometric/device-credential verification when enabled.
4. A successful check-in is written to the shared live session.
5. After successful confirmation, the student receives the class/year and section assigned by faculty. Later faculty edits remain the shared source of truth.

## Technologies used

- React, TypeScript, Tailwind CSS and Vite for the interface.
- Capacitor, Java, Android Studio and Gradle for the Android APK.
- Firebase Authentication for verified email/password accounts.
- Cloud Firestore for secure cloud data, real-time listeners and offline queued writes.
- Android Bluetooth Low Energy APIs and ESP32 BLE GATT/advertising.
- AndroidX Biometric for phone fingerprint, permitted face authentication, or secure device credential.
- Arduino C++ and Arduino IDE for ESP32 firmware.

## Final testing remaining

Perform a multi-phone classroom trial to tune the RSSI cutoff for the physical room. BLE RSSI is a proximity measurement and varies with phone model, orientation, bodies and walls; the strict `<1 m` preset uses the configured -48 dBm cutoff with no extra software margin.
