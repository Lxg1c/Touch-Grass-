package dev.tempo.app;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.TextView;

import com.google.zxing.BarcodeFormat;
import com.journeyapps.barcodescanner.BarcodeView;
import com.journeyapps.barcodescanner.CameraPreview;
import com.journeyapps.barcodescanner.DefaultDecoderFactory;
import com.journeyapps.barcodescanner.ViewfinderView;

import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Private scanner. Neither the camera image nor the invitation leaves this activity. */
public final class ScanActivity extends Activity {
    static final String STATUS = "status";
    private static final int CAMERA = 1;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private BarcodeView preview;
    private boolean resumed;
    private boolean scanning;
    private boolean connecting;

    @Override protected void attachBaseContext(Context base) {
        super.attachBaseContext(AppLanguage.wrap(base));
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE
                | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setContentView(R.layout.scan);
        findViewById(R.id.cancel_scan).setOnClickListener(v -> finish());
        preview = findViewById(R.id.preview);
        preview.setDecoderFactory(new DefaultDecoderFactory(Collections.singleton(BarcodeFormat.QR_CODE)));
        ViewfinderView mask = findViewById(R.id.mask);
        mask.setCameraPreview(preview);
        mask.setMaskColor(0xa6101210);
        mask.setLaserVisibility(false);
        preview.addStateListener(new CameraPreview.StateListener() {
            @Override public void previewStarted() {}
            @Override public void previewStopped() {}
            @Override public void cameraClosed() {}
            @Override public void previewSized() { showFrame(); }
            @Override public void cameraError(Exception error) {
                if (scanning) done("camera");
            }
        });
        if (saved != null && saved.getBoolean("connecting")) {
            // Do not re-use a one-time invitation after process death.
            done("cancel");
        } else if (saved == null && checkSelfPermission(Manifest.permission.CAMERA)
                != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA);
        }
    }

    private void showFrame() {
        Rect rect = preview.getFramingRect();
        if (rect == null) return;
        float dp = getResources().getDisplayMetrics().density;
        GradientDrawable border = new GradientDrawable();
        border.setStroke(Math.round(2 * dp), getColor(R.color.grass));
        border.setCornerRadius(15 * dp);
        View frame = findViewById(R.id.outline);
        FrameLayout.LayoutParams bounds = new FrameLayout.LayoutParams(rect.width(), rect.height());
        bounds.leftMargin = rect.left;
        bounds.topMargin = rect.top;
        frame.setLayoutParams(bounds);
        frame.setBackground(border);
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] grants) {
        super.onRequestPermissionsResult(code, permissions, grants);
        if (code != CAMERA) return;
        if (grants.length == 0 || grants[0] != PackageManager.PERMISSION_GRANTED) done("camera");
        else startCamera();
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        startCamera();
    }

    private void startCamera() {
        if (!resumed || isFinishing() || connecting || scanning
                || checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return;
        try {
            scanning = true;
            preview.decodeSingle(result -> connect(result.getText()));
            preview.resume();
        } catch (RuntimeException unavailable) {
            done("camera");
        }
    }

    private void connect(String qr) {
        if (!scanning || !resumed || isFinishing()) return;
        connecting = true;
        stopCamera();
        findViewById(R.id.camera_frame).setVisibility(View.INVISIBLE);
        findViewById(R.id.connect_progress).setVisibility(View.VISIBLE);
        ((TextView) findViewById(R.id.scan_help)).setText(R.string.scan_connecting);
        worker.execute(() -> {
            long started = SystemClock.elapsedRealtimeNanos();
            WifiPairing result = WifiPairing.connect(qr, Api::exchange);
            runOnUiThread(() -> {
                if (isFinishing() || isDestroyed()) return;
                if (result.endpoint != null) {
                    new Pairing(this).save(result.endpoint);
                    UsageMonitor.get(this).receive(result.endpoint, result.state, started);
                }
                done(result.status);
            });
        });
    }

    private void done(String status) {
        if (isFinishing() || isDestroyed()) return;
        setResult(RESULT_OK, new Intent().putExtra(STATUS, status));
        finish();
    }

    private void stopCamera() {
        if (!scanning) return;
        scanning = false;
        preview.stopDecoding();
        preview.pause();
    }

    @Override protected void onPause() {
        resumed = false;
        stopCamera();
        super.onPause();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putBoolean("connecting", connecting);
    }

    @Override protected void onDestroy() {
        worker.shutdownNow();
        super.onDestroy();
    }
}
