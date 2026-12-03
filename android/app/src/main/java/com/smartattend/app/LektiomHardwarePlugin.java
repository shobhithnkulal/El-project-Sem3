package com.smartattend.app;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.BluetoothManager;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.app.Activity;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.nio.charset.StandardCharsets;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** Native Android gateway for BLE radio permission, ESP32 advertisement scanning and biometrics. */
@CapacitorPlugin(
        name = "LektiomHardware",
        permissions = {
                @Permission(alias = "nearbyDevices", strings = {Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT}),
                @Permission(alias = "location", strings = {Manifest.permission.ACCESS_FINE_LOCATION})
        }
)
public class LektiomHardwarePlugin extends Plugin {
    private static final long SCAN_DURATION_MS = 9000L;
    private static final int DEVICE_AUTH = BiometricManager.Authenticators.BIOMETRIC_STRONG | BiometricManager.Authenticators.DEVICE_CREDENTIAL;
    private final Handler handler = new Handler();
    private BluetoothLeScanner scanner;
    private ScanCallback scanCallback;
    private PluginCall pendingScanCall;
    private final Map<String, JSObject> sessions = new HashMap<>();
    private final Map<String, Integer> smoothedRssi = new HashMap<>();
    private boolean includeReadyHubs = false;
    private static final UUID LEKTIOM_SERVICE_UUID = UUID.fromString("4fafc201-1fb5-459e-8fcc-c5c9c331914b");
    private static final UUID TEACHER_CONFIG_UUID = UUID.fromString("d7c8192a-89a1-432d-9bc7-60e0a5c4e912");

    /** Called only after the user confirms exit in the web interface. */
    @PluginMethod
    public void exitApp(PluginCall call) {
        getActivity().finishAndRemoveTask();
        call.resolve();
    }

    /** Save an attendance CSV through Android's system file picker. This avoids
     * WebView blob downloads silently failing on Android devices. */
    @PluginMethod
    public void saveCsv(PluginCall call) {
        String fileName = call.getString("fileName", "lektiom_attendance.csv");
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("text/csv");
        intent.putExtra(Intent.EXTRA_TITLE, fileName.endsWith(".csv") ? fileName : fileName + ".csv");
        startActivityForResult(call, intent, "saveCsvResult");
    }

    @ActivityCallback
    private void saveCsvResult(PluginCall call, ActivityResult result) {
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("CSV save cancelled.");
            return;
        }
        String csv = call.getString("csv", "");
        Uri uri = result.getData().getData();
        try (OutputStream output = getContext().getContentResolver().openOutputStream(uri)) {
            if (output == null) throw new IllegalStateException("Unable to open selected file.");
            output.write(csv.getBytes(StandardCharsets.UTF_8));
            output.flush();
            JSObject response = new JSObject();
            response.put("saved", true);
            response.put("uri", uri.toString());
            call.resolve(response);
        } catch (Exception error) {
            call.reject("Unable to save CSV: " + error.getMessage());
        }
    }

    @PluginMethod
    public void getHardwareStatus(PluginCall call) {
        BluetoothAdapter adapter = adapter();
        BiometricManager biometric = BiometricManager.from(getContext());
        int biometricStatus = biometric.canAuthenticate(DEVICE_AUTH);
        JSObject result = new JSObject();
        result.put("bluetoothSupported", adapter != null);
        result.put("bluetoothAdapterAvailable", adapter != null && adapter.isEnabled());
        result.put("nearbyPermission", getPermissionState("nearbyDevices").toString());
        result.put("locationPermission", getPermissionState("location").toString());
        result.put("biometricSupported", biometricStatus != BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE);
        result.put("biometricAvailable", biometricStatus == BiometricManager.BIOMETRIC_SUCCESS);
        call.resolve(result);
    }

    @PluginMethod
    public void requestHardwarePermissions(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            requestPermissionForAlias("nearbyDevices", call, "permissionsResult");
        } else {
            requestPermissionForAlias("location", call, "permissionsResult");
        }
    }

    /** Shows Android's own Bluetooth-on confirmation. Apps cannot enable the radio silently. */
    @PluginMethod
    public void requestBluetoothEnabled(PluginCall call) {
        BluetoothAdapter adapter = adapter();
        if (adapter == null) { call.reject("Bluetooth is not supported on this phone."); return; }
        if (adapter.isEnabled()) { JSObject result = new JSObject(); result.put("enabled", true); call.resolve(result); return; }
        Intent request = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
        startActivityForResult(call, request, "bluetoothEnableResult");
    }

    @ActivityCallback
    private void bluetoothEnableResult(PluginCall call, ActivityResult result) {
        JSObject response = new JSObject();
        BluetoothAdapter adapter = adapter();
        response.put("enabled", adapter != null && adapter.isEnabled());
        call.resolve(response);
    }

    @PermissionCallback
    private void permissionsResult(PluginCall call) {
        getHardwareStatus(call);
    }

    @PluginMethod
    public void scanLektiomHubs(PluginCall call) {
        if (!hasScanPermission()) {
            call.reject("Bluetooth permission is required. Allow Nearby devices and try again.");
            return;
        }
        BluetoothAdapter adapter = adapter();
        if (adapter == null || !adapter.isEnabled()) {
            call.reject("Bluetooth is turned off. Turn it on in Android settings and try again.");
            return;
        }
        scanner = adapter.getBluetoothLeScanner();
        if (scanner == null) {
            call.reject("Bluetooth LE scanning is not available on this phone.");
            return;
        }
        stopScanInternal();
        // Faculty may discover an idle READY hub in order to configure it.
        // Student scans receive live sessions only; READY/000000 is not a class.
        includeReadyHubs = call.getBoolean("includeReady", false);
        sessions.clear();
        smoothedRssi.clear();
        pendingScanCall = call;
        scanCallback = new ScanCallback() {
            @Override public void onScanResult(int callbackType, ScanResult result) { addResult(result); }
            @Override public void onBatchScanResults(java.util.List<ScanResult> results) {
                for (ScanResult result : results) addResult(result);
            }
            @Override public void onScanFailed(int errorCode) { finishScan("Bluetooth scan failed (" + errorCode + ")"); }
        };
        ScanSettings scanSettings = new ScanSettings.Builder()
            .setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY)
            .build();
        scanner.startScan(null, scanSettings, scanCallback);
        handler.postDelayed(() -> finishScan(null), SCAN_DURATION_MS);
    }

    /** Opens a short real Android BLE GATT connection and sends the faculty's live session to the hub. */
    @PluginMethod
    public void configureLektiomHub(PluginCall call) {
        if (!hasScanPermission()) { call.reject("Bluetooth permission is required. Allow Nearby devices and try again."); return; }
        BluetoothAdapter adapter = adapter();
        if (adapter == null || !adapter.isEnabled()) { call.reject("Bluetooth is turned off. Turn it on and try again."); return; }
        String address = call.getString("deviceAddress", "").trim();
        String payload = call.getString("payload", "");
        String characteristicValue = call.getString("characteristicUuid", TEACHER_CONFIG_UUID.toString());
        if (address.isEmpty() || payload.isEmpty()) { call.reject("ESP32 address or session details are missing."); return; }
        final UUID characteristicUuid;
        try { characteristicUuid = UUID.fromString(characteristicValue); }
        catch (IllegalArgumentException error) { call.reject("Invalid ESP32 characteristic setting."); return; }
        final BluetoothDevice device;
        try { device = adapter.getRemoteDevice(address); }
        catch (IllegalArgumentException error) { call.reject("The selected ESP32 address is invalid."); return; }

        final BluetoothGatt[] holder = new BluetoothGatt[1];
        final boolean[] finished = new boolean[] { false };
        Runnable timeout = () -> {
            if (finished[0]) return;
            finished[0] = true;
            if (holder[0] != null) holder[0].close();
            call.reject("ESP32 connection timed out. Move the faculty phone close to the hub and try again.");
        };
        handler.postDelayed(timeout, 12000L);
        BluetoothGattCallback callback = new BluetoothGattCallback() {
            private void fail(String message) {
                if (finished[0]) return;
                finished[0] = true;
                handler.removeCallbacks(timeout);
                if (holder[0] != null) holder[0].close();
                call.reject(message);
            }
            private void succeed() {
                if (finished[0]) return;
                finished[0] = true;
                handler.removeCallbacks(timeout);
                if (holder[0] != null) holder[0].close();
                JSObject result = new JSObject(); result.put("configured", true); call.resolve(result);
            }
            @Override public void onConnectionStateChange(BluetoothGatt gatt, int status, int newState) {
                if (status != BluetoothGatt.GATT_SUCCESS) { fail("ESP32 connection failed (" + status + ")."); return; }
                if (newState == BluetoothProfile.STATE_CONNECTED) {
                    if (!gatt.discoverServices()) fail("Unable to read ESP32 BLE services.");
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED && !finished[0]) {
                    fail("ESP32 disconnected before receiving the session.");
                }
            }
            @Override public void onServicesDiscovered(BluetoothGatt gatt, int status) {
                if (status != BluetoothGatt.GATT_SUCCESS) { fail("Unable to read ESP32 BLE services."); return; }
                BluetoothGattService service = gatt.getService(LEKTIOM_SERVICE_UUID);
                BluetoothGattCharacteristic characteristic = service == null ? null : service.getCharacteristic(characteristicUuid);
                if (characteristic == null) { fail("This device is not a compatible Lektiom ESP32 hub."); return; }
                characteristic.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
                characteristic.setValue(payload.getBytes(StandardCharsets.UTF_8));
                if (!gatt.writeCharacteristic(characteristic)) fail("Unable to send the session to ESP32.");
            }
            @Override public void onCharacteristicWrite(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic, int status) {
                if (characteristicUuid.equals(characteristic.getUuid()) && status == BluetoothGatt.GATT_SUCCESS) succeed();
                else if (characteristicUuid.equals(characteristic.getUuid())) fail("ESP32 rejected the update.");
            }
        };
        holder[0] = device.connectGatt(getContext(), false, callback, BluetoothDevice.TRANSPORT_LE);
    }

    @PluginMethod
    public void verifyBiometric(PluginCall call) {
        // A Capacitor plugin call can arrive off the UI thread. Opening Android's
        // biometric dialog there can terminate the app on some Android 15 phones.
        getActivity().runOnUiThread(() -> showBiometricPrompt(call));
    }

    private void showBiometricPrompt(PluginCall call) {
        try {
            BiometricManager manager = BiometricManager.from(getContext());
            int capability = manager.canAuthenticate(DEVICE_AUTH);
            if (capability != BiometricManager.BIOMETRIC_SUCCESS) {
                String message = capability == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE
                        ? "This phone has no supported biometric hardware or device screen lock. Attendance cannot use biometric verification on this device."
                        : "No fingerprint, face unlock, or secure screen lock is set up. Add one in Android Settings > Security, then try again.";
                call.reject(message);
                return;
            }
            if (!(getActivity() instanceof FragmentActivity) || getActivity().isFinishing()) {
                call.reject("The app is not ready to show the biometric prompt. Reopen Lektiom and try again.");
                return;
            }
            BiometricPrompt prompt = new BiometricPrompt((FragmentActivity) getActivity(), ContextCompat.getMainExecutor(getContext()),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        JSObject response = new JSObject(); response.put("verified", true); call.resolve(response);
                    }
                    @Override public void onAuthenticationError(int code, @NonNull CharSequence message) { call.reject(message.toString()); }
                    @Override public void onAuthenticationFailed() { /* Let the Android prompt allow another attempt. */ }
                });
            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle("Verify attendance")
                .setSubtitle("Use fingerprint, face unlock, or your device PIN/pattern/password")
                .setAllowedAuthenticators(DEVICE_AUTH)
                .build();
            prompt.authenticate(info);
        } catch (Exception error) {
            call.reject("Unable to open Android biometric verification: " + error.getMessage());
        }
    }

    private BluetoothAdapter adapter() {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return manager == null ? null : manager.getAdapter();
    }

    private boolean hasScanPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) return getPermissionState("nearbyDevices") == PermissionState.GRANTED;
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void addResult(ScanResult result) {
        byte[] data = result.getScanRecord() == null ? null : result.getScanRecord().getManufacturerSpecificData(0xFFFF);
        if (data == null || data.length < 12 || data[0] != 0x53 || data[1] != 0x41) return;
        String sessionCode = new String(data, 2, 6, StandardCharsets.US_ASCII).trim();
        String subject = data.length > 12 ? new String(data, 12, data.length - 12, StandardCharsets.US_ASCII).trim() : "UNKNOWN";
        if (!includeReadyHubs && ("000000".equals(sessionCode) || "READY".equalsIgnoreCase(subject))) return;
        JSObject item = new JSObject();
        item.put("signalName", result.getDevice().getName() == null ? "ESP32-LEKTIOM" : result.getDevice().getName());
        item.put("subjectCode", subject); item.put("sessionCode", sessionCode);
        item.put("requireBiometric", data[8] == 1); item.put("maxRangeMeters", data[9] == 0 ? 0.5 : (data[9] & 0xff));
        item.put("rssiCutoffDbm", -(data[10] & 0xff)); item.put("batteryPercentage", data[11] & 0xff);
        String address = result.getDevice().getAddress();
        int sample = result.getRssi();
        Integer previous = smoothedRssi.get(address);
        int stableRssi = previous == null ? sample : Math.round((previous * 0.70f) + (sample * 0.30f));
        smoothedRssi.put(address, stableRssi);
        item.put("rssi", stableRssi); item.put("deviceAddress", address);
        sessions.put(result.getDevice().getAddress(), item);
        notifyListeners("hubDiscovered", item);
    }

    private void finishScan(String error) {
        PluginCall call = pendingScanCall; stopScanInternal();
        if (call == null) return;
        pendingScanCall = null;
        if (error != null) { call.reject(error); return; }
        JSArray data = new JSArray(); for (JSObject item : sessions.values()) data.put(item);
        JSObject response = new JSObject(); response.put("sessions", data); call.resolve(response);
    }

    private void stopScanInternal() {
        handler.removeCallbacksAndMessages(null);
        if (scanner != null && scanCallback != null) try { scanner.stopScan(scanCallback); } catch (Exception ignored) { }
        scanCallback = null;
    }
}
