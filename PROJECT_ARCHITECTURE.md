# Lektiom — Software, Database and Hardware Architecture

## 1. System overview

Lektiom is an Android attendance system with two authenticated roles:

- **Faculty:** configures subjects, class/year/section, ESP32 range and biometric requirement; starts/stops attendance sessions; manages the roster; views live records; downloads CSV reports.
- **Student:** signs in with their own account, detects a live ESP32 BLE session, completes biometric/device-credential verification when required, and records attendance.

```
Faculty Android app -- BLE GATT configuration --> ESP32 BLE hub
ESP32 BLE hub -- live advertisement --> Student Android app
Student Android app -- Firestore check-in --> Faculty live attendance list
Faculty/Student apps -- Firebase Auth + Cloud Firestore --> cloud data
```

## 2. Software stack

| Layer | Technologies | Purpose |
|---|---|---|
| UI/frontend | React, TypeScript, Tailwind CSS, Vite | Faculty and student dashboard screens |
| Android wrapper | Capacitor, Android Studio, Gradle, Java | APK packaging, Android permissions and native features |
| Authentication | Firebase Authentication | Email/password sign-in, email verification and password reset |
| Database | Cloud Firestore | Subjects, sessions, roster, attendance records and live check-ins |
| Offline support | Firestore persistent local cache + localStorage fallback | Stores pending app data on the phone and syncs when a network returns |
| Bluetooth | Android native BLE APIs + ESP32 BLE | Faculty configures hub; student discovers the session and checks in |
| Biometric | AndroidX Biometric | Fingerprint, face authentication, or secure device credential where supported |
| Hardware firmware | Arduino C++ for ESP32 | BLE advertising, BLE GATT configuration, check-in acknowledgement and battery reporting |

## 3. Firebase / database design

Firebase Authentication stores account credentials securely. Passwords are **not** stored in Firestore.

Cloud Firestore collections used by the app:

| Collection | Owner / purpose |
|---|---|
| `users` | Profile and role for each authenticated Firebase user |
| `subjects` | Faculty-owned subjects and their class/section configuration |
| `sessions` | Faculty-owned started/stopped class sessions |
| `records` | Faculty-owned historical attendance records |
| `students` | Faculty-owned editable roster entries |
| `managedStudents` | Faculty-managed shared academic profile for a student account |
| `academicSettings` | Faculty academic session setting |
| `liveSessions` | Active session and real-time check-in subcollection |
| `hubLocks` | Prevents two faculty accounts from claiming the same hub at one time |

The Firestore security rules are in `firestore.rules`. They enforce authenticated access and ownership for faculty data. Student live check-ins are restricted to the student's own Firebase UID, while the session-owning faculty member can read the live list.

## 4. Data flow

1. Faculty creates a subject with class/year, branch and section.
2. Faculty connects to the nearby ESP32 hub and starts a session.
3. The app writes live session settings to the ESP32 via BLE GATT.
4. ESP32 advertises the live subject/session identifier through BLE.
5. Student app scans the signal, verifies range and biometric/device credential if enabled.
6. Student check-in is stored locally if offline, then submitted to Firestore when network is available.
7. Faculty app listens to `liveSessions/{sessionCode}/checkins` and displays verified records in real time when online.
8. Faculty can download CSV attendance and roster reports through Android's file-save dialog.

## 5. ESP32 hub

Hardware source and diagram are under `firmware/LektiomBleHub/`:

- `LektiomBleHub.ino` — upload this Arduino/C++ firmware to an ESP32 DevKit.
- `wiring-diagram.svg` — complete wiring diagram.
- `HARDWARE_SETUP.md` — battery, TP4056, MT3608, LED and ESP32 connection instructions.

Functions of the ESP32 hub:

- advertises an idle READY state and active classroom session state;
- accepts faculty configuration through a BLE GATT characteristic;
- broadcasts subject/session/range/biometric/battery fields;
- exposes standard BLE Battery Service;
- accepts student check-in messages and gives a blue LED acknowledgement;
- uses red LED for low-battery indication; TP4056 board LEDs show charging/full state.

## 6. Testing status

Software flows, Firebase authentication, Firestore synchronization, Android permissions, dashboard functions, manual attendance, roster editing/deletion, CSV download and ESP32 bench testing have been implemented. The remaining activity is final multi-device testing in an actual classroom to calibrate BLE range/RSSI and validate the full workflow with multiple student phones.
