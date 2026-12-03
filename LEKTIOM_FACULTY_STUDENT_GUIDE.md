# Lektiom — Faculty and Student User Guide

Lektiom is a Bluetooth Low Energy (BLE) attendance application. A faculty phone starts a class session using the ESP32 hub. Student phones detect that nearby live session and confirm attendance.

## Before starting

1. Install the same latest Lektiom APK on the faculty and student phones.
2. Turn on Bluetooth on all phones.
3. Turn on the ESP32 hub and keep it charged.
4. The faculty phone needs internet when starting the session so Firebase can publish the live session. Student attendance saved offline will sync automatically once that student phone reconnects to internet.
5. Allow the Android **Nearby devices / Bluetooth** permission when Lektiom requests it.

## Faculty dashboard guide

### 1. Create or sign in to Faculty account

- Select **Faculty** on the login screen.
- Use an approved Faculty email account and a strong password.
- Verify the email link received in the inbox before first sign-in.
- Faculty login cannot be used with the student email format.

### 2. Add a subject

Open **Subjects & Signals** and select **Add Subject**. Enter:

- Subject code and name
- Class/year
- Branch and section, where requested
- Schedule and room
- Whether biometric verification is required

These academic details are used when a student successfully confirms attendance.

### 3. Connect the ESP32 hub

1. Turn on the hub.
2. In the Faculty dashboard, select **Connect to Pocket ESP32**.
3. Allow Bluetooth if Android asks.
4. Select the nearby `ESP32-LEKTIOM` device.
5. The dashboard shows hub connection state and battery level.

Only one faculty account can reserve a physical hub at a time. Use **Disconnect ESP32** or stop the session when finished. If a phone closes unexpectedly, the temporary hub reservation expires after about two minutes.

### 4. Start attendance session

1. Select the saved subject.
2. Select **Turn ON Signal** or **Start Attendance Session**.
3. Select the faculty range policy:
   - **Touch / Desk (<1 m):** strict close-range mode
   - **Walk-By / Podium / Classroom:** wider BLE proximity modes
4. Confirm whether biometric verification is required.

The faculty app sends the subject, session code, range policy, class/year and section to the ESP32. The ESP32 starts advertising the active BLE session.

### 5. Monitor attendance

The **Confirmed Attendance Roster** displays students as they successfully check in. It includes name, USN, email, class/year, section, time, verification method and BLE signal strength.

Faculty can also:

- Edit or delete enrolled students.
- Take manual attendance when required.
- View attendance history.
- Filter records by subject, date, class/year or section.
- Download clean CSV attendance and roster reports.
- Update student class/year/section. This updates the student’s shared profile when cloud synchronization is available.

### 6. End session

Select **Turn OFF Signal** / **Stop Attendance Session**. The ESP32 stops advertising the live class session and releases the faculty hub reservation.

## Student dashboard guide

### 1. Create or sign in to Student account

- Select **Student** on the login screen.
- Use the institution student email format requested by the app.
- Enter USN, full name and institutional email in **Credentials & Security**.
- Verify the email link before first sign-in.

### 2. Detect the classroom session

1. Turn on Bluetooth.
2. Allow Lektiom access to Nearby devices.
3. Open the Student dashboard near the active ESP32 hub.
4. Tap **Manual Scan** if the active classroom signal does not appear automatically.

The screen displays the live subject code, BLE signal level, faculty-configured range, and whether biometric verification is required.

### 3. Confirm attendance

- Move into the required BLE proximity range.
- Select the attendance confirmation button.
- If biometric is enabled, complete Android’s secure verification prompt.
- If biometric is not enabled, proximity verification is sufficient.

After **Attendance confirmed** appears:

- The attendance record is stored.
- The student’s class/year and section are assigned from the faculty’s live session.
- The faculty dashboard receives the record in real time when both devices have internet.
- The same session cannot be marked twice by the same student.

## Biometric and privacy

Lektiom does not collect fingerprints, face templates, PINs, patterns or passwords.

Android performs the verification locally. Depending on the phone settings, it may use fingerprint, permitted face authentication, or the secure device PIN/pattern/password. Lektiom only receives a success or failure result.

## Offline behavior

- BLE scanning and local attendance confirmation can work without internet.
- Firestore queues cloud writes while offline.
- When the phone gets internet again, pending attendance records synchronize automatically.
- For the best live faculty list, keep the faculty phone online during the class.
- Do not clear app data or uninstall the app until offline records have synchronized.

## Range notes

BLE uses radio signal strength (RSSI), not GPS. The actual signal changes with phone model, orientation, pockets, people, furniture and walls.

- The faculty-selected RSSI cutoff is the attendance rule.
- The `<1 m` mode uses the strict `-48 dBm` cutoff with no extra software margin.
- For a real classroom, test the selected range in the actual room and adjust the faculty preset if needed.

## ESP32 hub LED meaning

- **Red LED:** low battery warning.
- **Blue LED:** BLE connection or short attendance/check-in acknowledgement.
- **TP4056 charger LEDs:** charging/full-charge status on the charging module.

## Common fixes

| Problem | What to do |
|---|---|
| No active BLE signal | Ensure the faculty started a new session, ESP32 is switched on, and Bluetooth is enabled. Tap Manual Scan. |
| Student is out of range | Move closer to the hub. Faculty can choose a suitable range preset for the classroom. |
| Hub is reserved by another faculty | Ask the first faculty to disconnect or wait about two minutes after an unexpected app closure. |
| Attendance confirmed but faculty list is slow | Keep both phones online and use the same latest APK. Wait briefly for Firestore real-time synchronization. |
| Class/year or section says Not assigned | Complete a successful attendance confirmation during a live faculty session. Faculty can later edit the student profile. |
| Bluetooth permission problem | Android Settings → Apps → Lektiom → Permissions → allow Nearby devices/Bluetooth, then reopen the app. |
| Email login fails | Verify the account email first, then sign in using the correct Faculty or Student role. |

## Important operating rule

One ESP32 hub serves one active faculty attendance session at a time. Students may all detect the broadcast, but BLE check-in connections are brief and handled one at a time. Faculty should leave the session open for a few minutes so all students can complete their confirmation.
