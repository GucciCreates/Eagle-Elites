package com.eagleselitepk.app;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewTreeObserver;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        bridge.getWebView().setWebChromeClient(new PhotoChooser(bridge));
        // It flashes over the opening when the page loads.
        bridge.getWebView().setVerticalScrollBarEnabled(false);
        handOverOpening();
    }

    /**
     * The phone shows a still eagle while the app starts, and the page begins with the same one
     * (mobile/src/opening.ts). The phone's picture leaves only when the page's is drawn under it,
     * and the page is told, so nobody sees one turn into the other.
     */
    private void handOverOpening() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            getSplashScreen().setOnExitAnimationListener((picture) ->
                whenPageIsDrawn(() -> {
                    picture.remove();
                    bridge.triggerWindowJSEvent("phonePictureGone");
                })
            );
            return;
        }
        // Before Android 12 the picture is the window's background, and the page simply covers it.
        View content = findViewById(android.R.id.content);
        content
            .getViewTreeObserver()
            .addOnDrawListener(
                new ViewTreeObserver.OnDrawListener() {
                    private boolean told = false;

                    @Override
                    public void onDraw() {
                        if (told) return;
                        told = true;
                        content.post(() -> content.getViewTreeObserver().removeOnDrawListener(this));
                        whenPageIsDrawn(() -> bridge.triggerWindowJSEvent("phonePictureGone"));
                    }
                }
            );
    }

    private void whenPageIsDrawn(Runnable then) {
        WebView page = bridge.getWebView();
        page.postVisualStateCallback(
            0,
            new WebView.VisualStateCallback() {
                @Override
                public void onComplete(long requestId) {
                    // It is ready to draw now, so it is on the screen two frames later.
                    page.postOnAnimation(() -> page.postOnAnimation(then));
                }
            }
        );
    }
}
