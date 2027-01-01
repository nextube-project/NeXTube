package com.tubeyoux.mobile;

import android.content.Context;
import android.util.AttributeSet;
import android.view.View;
import com.getcapacitor.CapacitorWebView;

/**
 * Custom WebView that prevents Chromium from suspending HTML5 media when
 * the device screen is locked or window visibility transitions to GONE.
 */
public class KeepAliveWebView extends CapacitorWebView {

    public KeepAliveWebView(Context context, AttributeSet attrs) {
        super(context, attrs);
    }

    @Override
    protected void onWindowVisibilityChanged(int visibility) {
        if (MainActivity.isBackgroundAudioActive()) {
            // Feed View.VISIBLE to Chromium's internal media pipeline so it never suspends playback
            super.onWindowVisibilityChanged(View.VISIBLE);
        } else {
            super.onWindowVisibilityChanged(visibility);
        }
    }

    @Override
    public void dispatchWindowVisibilityChanged(int visibility) {
        if (MainActivity.isBackgroundAudioActive()) {
            super.dispatchWindowVisibilityChanged(View.VISIBLE);
        } else {
            super.dispatchWindowVisibilityChanged(visibility);
        }
    }
}

