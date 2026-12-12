package com.harshgoenka.bhoolbhulaiya;

import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.JavascriptInterface;
import androidx.annotation.NonNull;
import androidx.webkit.WebViewAssetLoader;
import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;

// Full-screen landscape WebView that runs the game from the app's own assets (works offline).
public class MainActivity extends Activity {
    private WebView web;
    // Rewarded ad unit. This is Google's TEST unit: replace it with your own rewarded unit ID from AdMob before publishing.
    private static final String REWARDED_ID = "ca-app-pub-3940256099942544/5224354917";
    private RewardedAd rewarded;
    private boolean loading = false, earned = false;

    private void loadRewarded() {
        if (loading || rewarded != null) return;
        loading = true;
        RewardedAd.load(this, REWARDED_ID, new AdRequest.Builder().build(), new RewardedAdLoadCallback() {
            @Override public void onAdLoaded(@NonNull RewardedAd ad) { rewarded = ad; loading = false; }
            @Override public void onAdFailedToLoad(@NonNull LoadAdError e) { rewarded = null; loading = false; }
        });
    }
    private void sendResult(boolean ok) { web.post(() -> web.evaluateJavascript("window.bbAdResult && window.bbAdResult(" + ok + ")", null)); }

    // the game calls window.BBAds.isReady() / show() / load()
    public class Ads {
        @JavascriptInterface public boolean isReady() { return rewarded != null; }
        @JavascriptInterface public void load() { runOnUiThread(MainActivity.this::loadRewarded); }
        @JavascriptInterface public void show() {
            runOnUiThread(() -> {
                if (rewarded == null) { sendResult(false); loadRewarded(); return; }
                earned = false;
                rewarded.setFullScreenContentCallback(new FullScreenContentCallback() {
                    @Override public void onAdDismissedFullScreenContent() { rewarded = null; sendResult(earned); loadRewarded(); hideBars(); }
                    @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError e) { rewarded = null; sendResult(false); loadRewarded(); }
                });
                rewarded.show(MainActivity.this, item -> earned = true);
            });
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        web.setBackgroundColor(0xFF0E0B0A);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return loader.shouldInterceptRequest(request.getUrl());
            }
        });
        web.addJavascriptInterface(new Ads(), "BBAds");
        setContentView(web);
        hideBars();
        MobileAds.initialize(this, status -> loadRewarded());
        web.loadUrl("https://appassets.androidplatform.net/assets/www/index.html");
    }

    private void hideBars() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideBars();
    }

    // Android back button: let the game close a popup / pause / go home first
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.bbBack && window.bbBack()) ? 'yes' : 'no'", value -> {
            if (value == null || !value.contains("yes")) MainActivity.super.onBackPressed();
        });
    }

    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); hideBars(); }
}
