package com.smartattend.app;

import com.getcapacitor.BridgeActivity;
import androidx.activity.OnBackPressedCallback;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(LektiomHardwarePlugin.class);
        super.onCreate(savedInstanceState);
        // Android 13+ routes the system Back gesture/button through this dispatcher.
        // Without this callback it bypasses onBackPressed() and closes the app.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                dispatchBackToLektiom();
            }
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        dispatchBackToLektiom();
    }

    private void dispatchBackToLektiom() {
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().evaluateJavascript(
                "window.dispatchEvent(new Event('lektiomBackButton'))", null);
            return;
        }
        finishAndRemoveTask();
    }
}
