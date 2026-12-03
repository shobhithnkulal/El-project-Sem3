# Lektiom ESP32 BLE Hub: build and upload guide

## 1. Parts

Already available:

- ESP32 DevKit (ESP-WROOM-32)
- 3.7 V 18650 Li-ion cell
- TP4056 USB-C charger/protection board
- MT3608 adjustable boost converter
- on/off rocker switch
- 5 mm red, green and blue LEDs
- three 220-330 ohm LED resistors
- ABS project box and hookup wire

Buy or confirm before wiring:

- two **100 kΩ** resistors for the battery-voltage divider (needed only for the red low-battery warning)
- an 18650 holder or a cell with welded nickel tabs; never solder directly to a bare cell
- multimeter

## 2. Set the MT3608 first

1. Connect the battery to the TP4056 `B+` and `B-` terminals.
2. Connect TP4056 `OUT+` to MT3608 `IN+` and TP4056 `OUT-` to MT3608 `IN-` temporarily.
3. Power the circuit through the battery and use a multimeter on MT3608 `OUT+` and `OUT-`.
4. Turn the tiny blue adjustment screw until the reading is **exactly 5.0 V**.
5. Disconnect power before connecting the ESP32.

Never connect the MT3608 output to the ESP32 `3V3` pin. The output goes only to `VIN` / `5V` and `GND`.

## 3. Permanent power wiring

| From | To |
|---|---|
| 18650 `+` | TP4056 `B+` |
| 18650 `-` | TP4056 `B-` |
| TP4056 `OUT+` | rocker-switch input |
| rocker-switch output | MT3608 `IN+` |
| TP4056 `OUT-` | MT3608 `IN-` |
| MT3608 `OUT+` (5.0 V) | ESP32 `VIN` / `5V` |
| MT3608 `OUT-` | ESP32 `GND` |

If the switch has three terminals, use a multimeter continuity test and use the two terminals that are connected only in the ON position. Leave the third terminal unconnected.

Keep the switch OFF while charging. A basic TP4056 charger does not provide safe load sharing while the ESP32 is running.

## 4. LED wiring

For each LED, the **long leg is + (anode)**. The shorter leg and the flat side are **- (cathode)**. Every LED needs its own resistor.

| LED | Connection | Meaning |
|---|---|---|
| Green | TP4056 `IN+` → **1 kΩ** → green long leg; green short leg → TP4056 `IN-` | USB cable / charging power connected. It is not a full-charge sensor. Use TP4056’s onboard indicator for true charging/full state. |
| Blue | ESP32 GPIO 25 → **330 Ω** → blue long leg; blue short leg → ESP32 GND | A phone has connected to the BLE hub. |
| Red | ESP32 GPIO 27 → **330 Ω** → red long leg; red short leg → ESP32 GND | Battery at or below about 20%. |

Battery meter divider for the red LED:

`Battery + → 100 kΩ → ESP32 GPIO 34 → 100 kΩ → GND`

This divider reduces the 4.2 V battery voltage to a safe level. Do **not** connect battery positive directly to GPIO 34.

## 5. Upload the firmware

1. Install [Arduino IDE](https://www.arduino.cc/en/software).
2. Open **File → Preferences**. Add this URL under **Additional Boards Manager URLs**:
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json`
3. Open **Tools → Board → Boards Manager**, search `esp32`, and install **esp32 by Espressif Systems**.
4. Connect the ESP32 to the laptop with a data USB cable.
5. Select **Tools → Board → esp32 → ESP32 Dev Module**.
6. Select the correct **Tools → Port** (usually `COM...`).
7. Open `LektiomBleHub.ino` from this same folder.
8. Click **Verify**, then **Upload**. If upload waits at `Connecting...`, hold the ESP32 `BOOT` button, release it when writing begins.
9. Open **Tools → Serial Monitor**, set it to `115200 baud`; it should display `Lektiom hub ready`.

## 6. First hardware test

1. Disconnect the USB programming cable.
2. Turn the rocker switch ON. The ESP32 should boot.
3. The green LED lights only when a USB cable is plugged into the TP4056.
4. Open Lektiom on the faculty phone, allow **Nearby devices**, turn Bluetooth on, and use **Connect nearby BLE hub**. The hub advertises as `ESP32-LEKTIOM-READY`.
5. The blue LED turns on while a phone is connected over BLE.

## 7. Important current-app test scope

This firmware is matched to Lektiom's advertised BLE packet and UUIDs, so the installed Android app can discover the hub. The current Android native code scans the packet but does not yet write the faculty session configuration over native Android GATT. Therefore, a full teacher-starts-session → ESP32 broadcasts live session → separate student checks in flow still requires that final Android GATT integration and real-device testing. Do not use this prototype as an official attendance system until that is completed.
