# Lektiom — ESP32 BLE Smart Attendance System

Lektiom is an Android classroom-attendance app. Faculty configure a nearby ESP32 BLE hub and start a class session; students within the allowed Bluetooth range authenticate and confirm attendance. Firebase provides secure accounts, cloud records, real-time updates, and offline synchronisation.

This is an academic prototype for Android phones and an ESP32 DevKit. It does **not** use AI, Gemini, or any external AI API.

## Features

- Firebase email/password accounts, verification and password reset.
- Separate faculty and student dashboards.
- Subjects, sessions, classroom, class/year, branch and section management.
- ESP32 BLE discovery, hub claim, session broadcast and student check-in.
- Optional local device authentication: fingerprint, face unlock, or PIN according to the phone's secure-lock setup.
- Real-time faculty attendance list, student management, filters and CSV export.
- Local offline cache and queued Firestore writes which synchronise after internet returns.
- Bluetooth/location permission guidance, hub battery display and password-strength feedback.

## Architecture

```text
Faculty Android app ── BLE configuration ──> ESP32 Lektiom Hub
                                             │
Student Android app <── BLE session signal ──┘
        │                                      │
        └──── Firebase Authentication + Cloud Firestore ──── Faculty records
```

The ESP32 manages nearby discovery and BLE range checks. Firestore stores shared records so a faculty device can receive check-ins from multiple student devices and data is available after users sign in elsewhere.

## Technology

| Area | Technology | Purpose |
| --- | --- | --- |
| Interface | React, TypeScript, Tailwind CSS | Faculty and student UI |
| Build | Vite | Builds web assets included in Android |
| Android | Capacitor, Java, Android Studio, Gradle | Native APK and integrations |
| Accounts | Firebase Authentication | Sign-in, verification, reset |
| Data | Cloud Firestore | Cloud records and offline persistence |
| BLE | Native Android Bluetooth APIs | ESP32 scan, configuration and check-in |
| Device auth | AndroidX Biometric | Secure local verification |
| Hub | Arduino C++ on ESP32 | BLE broadcast and check-in firmware |

## Hardware

- ESP32 DevKit / ESP32-WROOM
- Protected 3.7 V Li-ion cell
- TP4056 USB-C charging/protection board
- MT3608 boost converter adjusted to **5.0 V**
- Power switch, red/green/blue LEDs with resistors, ABS enclosure and insulated wiring

Full safety, wiring and upload instructions: [ESP32 hardware setup](firmware/LektiomBleHub/HARDWARE_SETUP.md). Visuals: [parts overview](firmware/LektiomBleHub/hardware-parts-overview.svg) and [wiring diagram](firmware/LektiomBleHub/wiring-diagram.svg).

> Never connect a 3.7 V battery directly to ESP32 VIN. Use the protected TP4056 output and a correctly adjusted MT3608 booster. Check polarity and 5.0 V with a multimeter before attaching the ESP32.

## Repository layout

```text
src/                                React application
android/                            Android Studio project
firmware/LektiomBleHub/             ESP32 firmware and hardware guide
firestore.rules                     Firestore security rules
LEKTIOM_FACULTY_STUDENT_GUIDE.md    User guide
PROJECT_ARCHITECTURE.md              Technical architecture
MENTOR_HANDOVER.md                  Handover notes
```

## Build the Android APK

### Requirements

1. Node.js LTS and npm.
2. Android Studio, Android SDK and compatible JDK.
3. Arduino IDE and a USB cable only when programming the ESP32.
4. A Firebase project configured for the app.

From the project root:

```bash
npm install
npm run lint
npm run build
npx cap sync android
```

Then open `android` in Android Studio, let Gradle sync complete, and select **Build → Build APK(s)**. Use **Build → Generate Signed Bundle / APK** for a release build.

`node_modules`, build output, generated Capacitor Android folders, local Firebase config and APK output are deliberately not committed. The commands above recreate generated files after cloning.

## Firebase setup and security

1. Enable **Email/Password** in Firebase Authentication.
2. Create Cloud Firestore and publish [`firestore.rules`](firestore.rules).
3. Register Android package `com.lektiom.app` in the Firebase project.
4. Download `google-services.json` from your own Firebase project and save it locally at `android/app/google-services.json`.
5. Create a local Firebase client configuration file from `.env.example` or your Firebase console details. Do not commit it.

Main collections: `users`, `subjects`, `sessions`, `records`, `students`, `academicSettings`, `managedStudents`, `liveSessions`, and `hubLocks`.

Never commit service-account JSON, admin SDK keys, passwords, private API keys, personal credentials, or `google-services.json`. Firebase client configuration must be protected by Firebase Authentication and Firestore Rules; it is not a substitute for rules.

## Upload ESP32 firmware

1. Install Arduino IDE and the ESP32 board package.
2. Open [`firmware/LektiomBleHub/LektiomBleHub.ino`](firmware/LektiomBleHub/LektiomBleHub.ino).
3. Select **Tools → Board → ESP32 Dev Module** and the correct COM port.
4. Connect via USB and select **Upload**.
5. `Hard resetting via RTS pin...` is a normal successful upload message.
6. Disconnect USB after upload and test using the battery-powered hub.

## How to use

### Faculty

1. Sign in and verify the account.
2. Add/select a subject, then connect to the nearby hub.
3. Set class/year, branch, section, room, range and whether device authentication is required.
4. Start the session and watch confirmed student check-ins arrive.
5. End the session, manage records/students, and export CSV when required.

Confirmed students receive the session class/year, branch and section. Faculty edits to managed student data synchronise when cloud connectivity is available.

### Student

1. Register, verify email and allow Bluetooth/location permissions.
2. Open the dashboard near an active hub.
3. Select the detected session and complete local device authentication if required.
4. Confirm attendance and wait for success.

Only one confirmed check-in is allowed per student per live session.

## Offline and range notes

- Firestore caches data locally and queues offline writes; queued changes sync automatically once internet returns.
- BLE scanning and device authentication work without internet, but real-time cloud updates need internet on both sides.
- Sign in once while online on every new device; do not clear app storage before queued changes sync.
- BLE RSSI is an estimate, not exact GPS distance. Phone model, walls, body position and interference affect it. Test and calibrate the range in the real classroom.

## Classroom test checklist

- Test with separate faculty and two or more student accounts.
- Start a session while the hub is powered only by its battery.
- Check rejection outside the configured range and confirmation inside it.
- Verify every successful student check-in reaches the faculty list.
- Test offline/reconnect sync and CSV export.
- Sign out/in and check subjects, students and history reload.

## More documentation

- [Faculty and Student Guide](LEKTIOM_FACULTY_STUDENT_GUIDE.md)
- [Project Architecture](PROJECT_ARCHITECTURE.md)
- [Mentor Handover](MENTOR_HANDOVER.md)
- [Final Deliverables](FINAL_DELIVERABLES.md)
- [ESP32 Hardware Setup](firmware/LektiomBleHub/HARDWARE_SETUP.md)

## Status

The app and hub prototype are ready for real classroom validation. Before a production rollout, test multiple real student phones, actual classroom range, offline/reconnect behaviour, Firestore Rules, and a signed release APK.
