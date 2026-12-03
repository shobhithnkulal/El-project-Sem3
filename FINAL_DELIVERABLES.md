# Lektiom Final Deliverables

This folder set contains only the final components used by Lektiom:

- `APK/` — installable Android APK for demonstrations and testing.
- `src/` and the root web build files — React/TypeScript application frontend.
- `android/` — Capacitor and native Android Java/Gradle project, including BLE,
  biometric, permissions and CSV-save integration.
- `firestore.rules` and Firebase configuration files — Firebase Authentication
  and Cloud Firestore configuration.
- `firmware/LektiomBleHub/` — final ESP32 BLE hub firmware, circuit diagram and
  hardware setup instructions.
- `PROJECT_ARCHITECTURE.md` — system architecture, database design and data flow.

No legacy APKs, generated Gradle caches, `node_modules`, AI service files,
unused API-key templates, or duplicated Android web-build assets are included.

## Rebuilding the APK

The APK included in this package is ready to install. To rebuild it later,
install Node.js and Android Studio, run `npm install`, then run `npm run build`
followed by `npx cap sync android`. Open the `android` folder in Android Studio
and build the APK. The generated Android web assets are intentionally omitted
because the Capacitor sync step generates them from `src/`.
