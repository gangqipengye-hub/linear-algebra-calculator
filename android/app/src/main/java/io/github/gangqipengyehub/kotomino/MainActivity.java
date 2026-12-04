package io.github.gangqipengyehub.kotomino;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import androidx.webkit.WebViewAssetLoader;

public final class MainActivity extends Activity {
    private static final String HOME_PATH = "/assets/index.html";
    private static final String HOME = "https://" + WebViewAssetLoader.DEFAULT_DOMAIN + HOME_PATH;
    private static final int PICK_IMAGE = 19;
    private WebView webView;
    private ValueCallback<Uri[]> imageCallback;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        webView = new WebView(this);
        root.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        applySystemInsets(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        webView.setWebViewClient(localContentClient());
        webView.setWebChromeClient(new ImagePicker());
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::onBackPressed);
        }
        webView.loadUrl(HOME);
    }

    private void applySystemInsets(FrameLayout root) {
        if (Build.VERSION.SDK_INT < 30) return;
        getWindow().setDecorFitsSystemWindows(false);
        int appearance = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        getWindow().getInsetsController().setSystemBarsAppearance(appearance, appearance);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return WindowInsets.CONSUMED;
        });
        root.requestApplyInsets();
    }

    private WebViewClient localContentClient() {
        WebViewAssetLoader.AssetsPathHandler assets = new WebViewAssetLoader.AssetsPathHandler(this);
        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", path -> {
                    boolean gzip = path.endsWith(".gz");
                    WebResourceResponse response = assets.handle(gzip ? path + ".bin" : path);
                    if (response != null && response.getData() != null) {
                        if (gzip) response.setMimeType("application/octet-stream");
                        if (path.endsWith(".wasm")) response.setMimeType("application/wasm");
                        if (path.endsWith(".js")) {
                            response.setMimeType("text/javascript");
                            response.setEncoding("UTF-8");
                        }
                    }
                    return response;
                }).build();
        return new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                return !"https".equals(uri.getScheme()) || !WebViewAssetLoader.DEFAULT_DOMAIN.equals(uri.getAuthority())
                        || !HOME_PATH.equals(uri.getPath());
            }
        };
    }

    private final class ImagePicker extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (params.getMode() != FileChooserParams.MODE_OPEN) {
                callback.onReceiveValue(null);
                return true;
            }
            finishImageSelection(null);
            imageCallback = callback;
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("image/*");
            try {
                startActivityForResult(intent, PICK_IMAGE);
            } catch (ActivityNotFoundException error) {
                finishImageSelection(null);
                Toast.makeText(MainActivity.this, R.string.no_image_picker, Toast.LENGTH_SHORT).show();
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != PICK_IMAGE) return;
        Uri image = resultCode == RESULT_OK && data != null ? data.getData() : null;
        if (resultCode == RESULT_OK && !isImage(image)) {
            Toast.makeText(this, R.string.invalid_image, Toast.LENGTH_SHORT).show();
            image = null;
        }
        finishImageSelection(image);
    }

    private boolean isImage(Uri uri) {
        if (uri == null || !"content".equals(uri.getScheme())) return false;
        try {
            String type = getContentResolver().getType(uri);
            return type != null && type.startsWith("image/");
        } catch (SecurityException | IllegalArgumentException error) {
            return false;
        }
    }

    private void finishImageSelection(Uri image) {
        ValueCallback<Uri[]> callback = imageCallback;
        imageCallback = null;
        if (callback != null) callback.onReceiveValue(image == null ? null : new Uri[]{image});
    }

    @Override
    public void onBackPressed() {
        if (webView == null || isFinishing() || isDestroyed()) return;
        webView.evaluateJavascript("""
                (() => {
                    const dialog = document.querySelector('dialog[open]');
                    if (dialog) {
                        dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
                        return true;
                    }
                    const closeKeypad = document.querySelector('[data-close-keypad]');
                    if (closeKeypad) {
                        closeKeypad.click();
                        return true;
                    }
                    // React pages do not create WebView history entries.
                    return !window.dispatchEvent(new Event('kotomino:back', { cancelable: true }));
                })()
                """, handled -> {
            if (!isFinishing() && !isDestroyed() && !"true".equals(handled)) finish();
        });
    }

    @Override
    protected void onDestroy() {
        finishImageSelection(null);
        ((FrameLayout) webView.getParent()).removeView(webView);
        webView.destroy();
        super.onDestroy();
    }
}
