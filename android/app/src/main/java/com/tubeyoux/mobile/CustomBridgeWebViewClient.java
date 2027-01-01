package com.tubeyoux.mobile;

import android.net.Uri;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;
import javax.net.ssl.HttpsURLConnection;

public class CustomBridgeWebViewClient extends BridgeWebViewClient {

    private static final String TAG = "TubeYouX";
    private static final String DESKTOP_UA = 
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

    private static final String CLEAN_FILTER_CSS = 
        ".ytp-paid-content-overlay,\n" +
        ".ytp-paid-content-overlay-link,\n" +
        ".ytp-paid-content-badge,\n" +
        ".ytp-paid-content,\n" +
        ".ytm-paid-content-overlay-renderer,\n" +
        ".ytmPaidContentOverlayLink,\n" +
        ".YtmPaidContentOverlayHost,\n" +
        "a[href*=\"p=ppp\"],\n" +
        "a[href*=\"support.google.com/youtube?p=ppp\"],\n" +
        "[class*=\"paid-content\"],\n" +
        "[class*=\"paid_content\"],\n" +
        "[class*=\"PaidContent\"],\n" +
        "[class*=\"paidContent\"],\n" +
        ".ytp-watermark,\n" +
        ".ytp-youtube-button,\n" +
        "a.ytp-watermark,\n" +
        "a.ytp-youtube-button,\n" +
        ".ytp-chrome-top,\n" +
        ".ytp-chrome-bottom,\n" +
        ".ytp-title,\n" +
        ".ytp-title-text,\n" +
        ".ytp-title-channel,\n" +
        ".ytp-title-channel-logo,\n" +
        ".ytp-title-link,\n" +
        ".ytp-shorts-title-channel,\n" +
        ".ytp-show-cards-title,\n" +
        ".ytp-share-button,\n" +
        ".ytp-copylink-button,\n" +
        ".ytp-impression-link,\n" +
        "a.ytp-impression-link,\n" +
        "a[href*=\"youtube.com/watch\"],\n" +
        "a[aria-label*=\"YouTube\"],\n" +
        "a[title*=\"YouTube\"],\n" +
        ".ytp-pause-overlay,\n" +
        ".ytp-pause-overlay-backdrop,\n" +
        ".ytp-pause-overlay-container,\n" +
        ".ytp-ce-element,\n" +
        ".ytp-cards-teaser,\n" +
        ".ytp-cards-button,\n" +
        ".ytp-autonav-endscreen,\n" +
        ".ytp-endscreen-content,\n" +
        ".ytp-large-play-button,\n" +
        ".ytp-large-play-button-bg,\n" +
        ".ytp-play-button,\n" +
        ".ytp-button,\n" +
        ".ytp-mobile-controls,\n" +
        ".ytp-touch-controls,\n" +
        ".ytp-mobile-action-buttons,\n" +
        ".ytp-mobile-action-buttons-play,\n" +
        ".ytp-mobile-action-buttons-pause,\n" +
        ".ytp-mobile-a11y-hidden-seek-button,\n" +
        ".ytp-mobile-a11y-hidden-seek-button-rewind,\n" +
        ".ytp-mobile-a11y-hidden-seek-button-forward,\n" +
        "button[aria-label*=\"Rewind\"],\n" +
        "button[aria-label*=\"forward\"],\n" +
        "button[aria-label*=\"Fast forward\"],\n" +
        ".ytp-prev-button,\n" +
        ".ytp-next-button,\n" +
        ".ytp-previous,\n" +
        ".ytp-next,\n" +
        "button[aria-label*=\"Previous\" i],\n" +
        "button[aria-label*=\"Next\" i],\n" +
        "button[aria-label*=\"Pause\" i],\n" +
        "button[aria-label*=\"Play\" i],\n" +
        "button[aria-label*=\"pause\" i],\n" +
        "button[aria-label*=\"play\" i],\n" +
        ".ytp-bezel,\n" +
        ".ytp-bezel-icon,\n" +
        ".ytp-bezel-text,\n" +
        ".ytp-bezel-text-wrapper,\n" +
        ".ytp-bezel-animating,\n" +
        "[class*=\"mobile-action-buttons\"],\n" +
        "[class*=\"ytp-bezel\"],\n" +
        "[class*=\"bezel\"],\n" +
        ".ytp-seek-overlay,\n" +
        ".ytp-cairo-refresh-signature-moments,\n" +
        ".ytp-cairo-refresh,\n" +
        ".ytp-gradient-top,\n" +
        ".ytp-gradient-bottom,\n" +
        ".ytp-contextmenu,\n" +
        ".ytp-double-tap-seek-overlay,\n" +
        ".ytp-double-tap-seek-animation,\n" +
        ".ytp-chrome-controls {\n" +
        "  display: none !important;\n" +
        "  opacity: 0 !important;\n" +
        "  visibility: hidden !important;\n" +
        "  pointer-events: none !important;\n" +
        "  width: 0 !important;\n" +
        "  height: 0 !important;\n" +
        "  max-height: 0 !important;\n" +
        "  overflow: hidden !important;\n" +
        "}\n";

    public CustomBridgeWebViewClient(Bridge bridge) {
        super(bridge);
    }

    /**
     * Strictly verifies that the URL is an authentic, encrypted HTTPS YouTube embed or player asset URL.
     */
    private boolean isTrustedYouTubeEmbedUrl(Uri uri) {
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) {
            return false;
        }
        String host = uri.getHost();
        if (host == null) {
            return false;
        }
        host = host.toLowerCase();
        boolean validHost = host.equals("youtube.com") || host.equals("www.youtube.com") ||
                            host.equals("youtube-nocookie.com") || host.equals("www.youtube-nocookie.com");
        String path = uri.getPath();
        return validHost && path != null && path.startsWith("/embed/");
    }

    private boolean isYouTubePlayerCssUrl(Uri uri) {
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())) {
            return false;
        }
        String host = uri.getHost();
        if (host == null) {
            return false;
        }
        host = host.toLowerCase();
        boolean validHost = host.equals("youtube.com") || host.equals("www.youtube.com") ||
                            host.equals("youtube-nocookie.com") || host.equals("www.youtube-nocookie.com");
        String path = uri.getPath();
        return validHost && path != null && path.contains("www-player.css");
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        if (request != null && request.getUrl() != null) {
            Uri reqUri = request.getUrl();

            // 1. Intercept www-player.css to append our clean filter stylesheet directly
            if (isYouTubePlayerCssUrl(reqUri) && "GET".equalsIgnoreCase(request.getMethod())) {
                HttpsURLConnection conn = null;
                try {
                    conn = (HttpsURLConnection) new URL(reqUri.toString()).openConnection();
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(8000);
                    conn.setReadTimeout(8000);
                    conn.setRequestProperty("Accept-Encoding", "identity");
                    conn.setRequestProperty("User-Agent", DESKTOP_UA);

                    if (conn.getResponseCode() == HttpURLConnection.HTTP_OK) {
                        InputStream in = conn.getInputStream();
                        if ("gzip".equalsIgnoreCase(conn.getContentEncoding())) {
                            in = new GZIPInputStream(in);
                        }
                        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                        byte[] data = new byte[8192];
                        int nRead;
                        while ((nRead = in.read(data, 0, data.length)) != -1) {
                            buffer.write(data, 0, nRead);
                        }
                        buffer.flush();
                        in.close();

                        String css = new String(buffer.toByteArray(), StandardCharsets.UTF_8);
                        css = css + "\n" + CLEAN_FILTER_CSS;
                        byte[] modifiedBytes = css.getBytes(StandardCharsets.UTF_8);

                        Map<String, String> responseHeaders = new HashMap<>();
                        responseHeaders.put("Content-Type", "text/css; charset=UTF-8");
                        responseHeaders.put("Access-Control-Allow-Origin", "*");

                        return new WebResourceResponse(
                            "text/css",
                            "UTF-8",
                            200,
                            "OK",
                            responseHeaders,
                            new ByteArrayInputStream(modifiedBytes)
                        );
                    }
                } catch (Exception e) {
                    Log.w(TAG, "Error intercepting www-player.css: " + e.getMessage());
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }

            // 2. Intercept strictly verified, encrypted HTTPS YouTube embed requests
            if (isTrustedYouTubeEmbedUrl(reqUri) && "GET".equalsIgnoreCase(request.getMethod())) {
                HttpsURLConnection conn = null;
                try {
                    String url = reqUri.toString();
                    Log.i(TAG, "Intercepting verified YouTube embed: " + url);
                    conn = (HttpsURLConnection) new URL(url).openConnection();
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(8000);
                    conn.setReadTimeout(8000);
                    conn.setInstanceFollowRedirects(false);

                    // Pass request headers, but ALWAYS enforce desktop user agent
                    Map<String, String> headers = request.getRequestHeaders();
                    if (headers != null) {
                        for (Map.Entry<String, String> entry : headers.entrySet()) {
                            if (!"Accept-Encoding".equalsIgnoreCase(entry.getKey()) && !"User-Agent".equalsIgnoreCase(entry.getKey())) {
                                conn.setRequestProperty(entry.getKey(), entry.getValue());
                            }
                        }
                    }
                    conn.setRequestProperty("Accept-Encoding", "identity");
                    conn.setRequestProperty("User-Agent", DESKTOP_UA);

                    int responseCode = conn.getResponseCode();

                    // Safely handle redirects
                    if (responseCode == HttpURLConnection.HTTP_MOVED_PERM || 
                        responseCode == HttpURLConnection.HTTP_MOVED_TEMP || 
                        responseCode == HttpURLConnection.HTTP_SEE_OTHER) {
                        String newUrl = conn.getHeaderField("Location");
                        conn.disconnect();

                        if (newUrl != null && isTrustedYouTubeEmbedUrl(Uri.parse(newUrl))) {
                            conn = (HttpsURLConnection) new URL(newUrl).openConnection();
                            conn.setRequestMethod("GET");
                            conn.setConnectTimeout(8000);
                            conn.setReadTimeout(8000);
                            conn.setRequestProperty("Accept-Encoding", "identity");
                            conn.setRequestProperty("User-Agent", DESKTOP_UA);
                            responseCode = conn.getResponseCode();
                        } else {
                            Log.w(TAG, "Blocked untrusted redirect destination: " + newUrl);
                            return super.shouldInterceptRequest(view, request);
                        }
                    }

                    if (responseCode == HttpURLConnection.HTTP_OK) {
                        InputStream in = conn.getInputStream();
                        if ("gzip".equalsIgnoreCase(conn.getContentEncoding())) {
                            in = new GZIPInputStream(in);
                        }

                        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                        byte[] data = new byte[8192];
                        int nRead;
                        int totalRead = 0;
                        while ((nRead = in.read(data, 0, data.length)) != -1) {
                            buffer.write(data, 0, nRead);
                            totalRead += nRead;
                            if (totalRead > 4 * 1024 * 1024) { // 4MB safety limit against DoS
                                break;
                            }
                        }
                        buffer.flush();
                        in.close();

                        String html = new String(buffer.toByteArray(), StandardCharsets.UTF_8);

                        // Extract style & script nonces from YouTube's response to bypass CSP seamlessly
                        String styleNonce = "";
                        String scriptNonce = "";
                        Matcher styleNonceMatcher = Pattern.compile("<style[^>]*nonce=[\"']([^\"']+)[\"']").matcher(html);
                        if (styleNonceMatcher.find()) {
                            styleNonce = styleNonceMatcher.group(1);
                        }
                        Matcher scriptNonceMatcher = Pattern.compile("<script[^>]*nonce=[\"']([^\"']+)[\"']").matcher(html);
                        if (scriptNonceMatcher.find()) {
                            scriptNonce = scriptNonceMatcher.group(1);
                        }

                        String injectedStyle = "\n<style id=\"anti-sponsor-filter\"" + 
                            (styleNonce.isEmpty() ? "" : " nonce=\"" + styleNonce + "\"") + ">\n" +
                            CLEAN_FILTER_CSS +
                            "</style>\n";

                        String injectedScript = "\n<script" + 
                            (scriptNonce.isEmpty() ? "" : " nonce=\"" + scriptNonce + "\"") + ">\n" +
                            "(function(){\n" +
                            "  /* TubeYouX Background Play & Screen-Off Audio Engine */\n" +
                            "  try {\n" +
                            "    Object.defineProperty(document, 'hidden', { get: function() { return false; } });\n" +
                            "    Object.defineProperty(document, 'visibilityState', { get: function() { return 'visible'; } });\n" +
                            "    window.addEventListener('visibilitychange', function(e) { e.stopImmediatePropagation(); }, true);\n" +
                            "  } catch(err) {}\n" +
                            "\n" +
                            "  var userRequestedPause = false;\n" +
                            "  window.addEventListener('message', function(ev){\n" +
                            "    try {\n" +
                            "      var d = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;\n" +
                            "      if (d && d.event === 'command') {\n" +
                            "        if (d.func === 'pauseVideo') { userRequestedPause = true; }\n" +
                            "        else if (d.func === 'playVideo') { userRequestedPause = false; }\n" +
                            "      }\n" +
                            "    } catch(err){}\n" +
                            "  });\n" +
                            "\n" +
                            "  function attachLockScreenGuard(){\n" +
                            "    var v = document.querySelector('video');\n" +
                            "    if (!v || v.__bgLockAttached) return;\n" +
                            "    v.__bgLockAttached = true;\n" +
                            "    v.addEventListener('pause', function(){\n" +
                            "      if (!userRequestedPause && !v.ended) {\n" +
                            "        setTimeout(function(){\n" +
                            "          if (!userRequestedPause && v.paused && !v.ended) {\n" +
                            "            v.play().catch(function(){});\n" +
                            "          }\n" +
                            "        }, 80);\n" +
                            "      }\n" +
                            "    });\n" +
                            "  }\n" +
                            "  attachLockScreenGuard();\n" +
                            "  setInterval(attachLockScreenGuard, 800);\n" +
                            "\n" +
                            "  var sel = '.ytp-chrome-top, .ytp-chrome-bottom, .ytp-chrome-controls, .ytp-watermark, .ytp-youtube-button, .ytp-pause-overlay, .ytp-large-play-button, .ytp-play-button, .ytp-button, .ytp-prev-button, .ytp-next-button, .ytp-previous, .ytp-next, button[aria-label*=\"Previous\" i], button[aria-label*=\"Next\" i], button[aria-label*=\"Pause\" i], button[aria-label*=\"Play\" i], .ytp-mobile-action-buttons, .ytp-mobile-action-buttons-play, .ytp-mobile-action-buttons-pause, .ytp-mobile-controls, .ytp-title, .ytp-share-button, a[href*=\"youtube.com/watch\"], .ytp-bezel, .ytp-bezel-animating, [class*=\"ytp-bezel\"], [class*=\"bezel\"], [class*=\"mobile-action-buttons\"], .ytp-seek-overlay, .ytp-double-tap-seek-overlay';\n" +
                            "  function purge(){\n" +
                            "    try {\n" +
                            "      var els = document.querySelectorAll(sel);\n" +
                            "      for(var i=0; i<els.length; i++){\n" +
                            "        els[i].style.setProperty('display','none','important');\n" +
                            "        els[i].style.setProperty('opacity','0','important');\n" +
                            "        els[i].style.setProperty('visibility','hidden','important');\n" +
                            "        els[i].style.setProperty('pointer-events','none','important');\n" +
                            "        if (els[i].classList && (els[i].classList.contains('ytp-bezel') || els[i].classList.contains('ytp-prev-button') || els[i].classList.contains('ytp-next-button'))) {\n" +
                            "          if (els[i].parentNode) { els[i].parentNode.removeChild(els[i]); }\n" +
                            "        }\n" +
                            "      }\n" +
                            "    }catch(e){}\n" +
                            "  }\n" +
                            "  purge();\n" +
                            "  if(window.MutationObserver){\n" +
                            "    var obs = new MutationObserver(purge);\n" +
                            "    obs.observe(document.documentElement||document.body, {childList:true, subtree:true});\n" +
                            "  }\n" +
                            "  setInterval(purge, 150);\n" +
                            "\n" +
                            "  /* TubeYouX High-Speed Playback Engine (supports up to 8x-16x) */\n" +
                            "  var targetSpeed = null;\n" +
                            "  var speedEnforcing = false;\n" +
                            "  function enforceSpeed(force) {\n" +
                            "    if (!targetSpeed || targetSpeed <= 0) return;\n" +
                            "    try {\n" +
                            "      var v = document.querySelector('video');\n" +
                            "      if (v) {\n" +
                            "        if (force || Math.abs(v.playbackRate - targetSpeed) > 0.02) {\n" +
                            "          speedEnforcing = true;\n" +
                            "          v.playbackRate = targetSpeed;\n" +
                            "          v.defaultPlaybackRate = targetSpeed;\n" +
                            "          speedEnforcing = false;\n" +
                            "        }\n" +
                            "      }\n" +
                            "    } catch(err) { speedEnforcing = false; }\n" +
                            "  }\n" +
                            "  window.addEventListener('message', function(e) {\n" +
                            "    try {\n" +
                            "      var d = e.data;\n" +
                            "      if (typeof d === 'string') {\n" +
                            "        try { d = JSON.parse(d); } catch(err) { return; }\n" +
                            "      }\n" +
                            "      if (!d) return;\n" +
                            "      var rate = null;\n" +
                            "      if (d.type === 'tubeYouX_set_speed' && d.speed) {\n" +
                            "        rate = parseFloat(d.speed);\n" +
                            "      } else if (d.event === 'command' && d.func === 'setPlaybackRate' && d.args && d.args.length > 0) {\n" +
                            "        rate = parseFloat(d.args[0]);\n" +
                            "      }\n" +
                            "      if (rate && !isNaN(rate) && rate > 0) {\n" +
                            "        targetSpeed = rate;\n" +
                            "        enforceSpeed(true);\n" +
                            "      }\n" +
                            "    } catch(err) {}\n" +
                            "  }, false);\n" +
                            "  document.addEventListener('ratechange', function() {\n" +
                            "    if (speedEnforcing) return;\n" +
                            "    if (targetSpeed && targetSpeed > 0) {\n" +
                            "      enforceSpeed(false);\n" +
                            "    }\n" +
                            "  }, true);\n" +
                            "  document.addEventListener('playing', function() {\n" +
                            "    if (targetSpeed && targetSpeed > 0) enforceSpeed(true);\n" +
                            "  }, true);\n" +
                            "  setInterval(function() {\n" +
                            "    if (targetSpeed && targetSpeed > 0) enforceSpeed(false);\n" +
                            "  }, 250);\n" +
                            "  function expandRates() {\n" +
                            "    try {\n" +
                            "      var mp = document.getElementById('movie_player') || document.querySelector('.html5-video-player');\n" +
                            "      if (mp && typeof mp.getAvailablePlaybackRates === 'function') {\n" +
                            "        mp.getAvailablePlaybackRates = function() { return [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8]; };\n" +
                            "      }\n" +
                            "    } catch(err) {}\n" +
                            "  }\n" +
                            "  expandRates();\n" +
                            "  setInterval(expandRates, 1000);\n" +
                            "\n" +
                            "  /* High-Precision Real-Time Playback Progress Reporter */\n" +
                            "  var embeddedVideoId = '';\n" +
                            "  try {\n" +
                            "    var match = window.location.pathname.match(/\\/embed\\/([a-zA-Z0-9_-]+)/);\n" +
                            "    if (match && match[1]) embeddedVideoId = match[1];\n" +
                            "  } catch(e) {}\n" +
                            "  function postMediaStatus(v, evtName) {\n" +
                            "    if (!v) return;\n" +
                            "    try {\n" +
                            "      if (window.parent && window.parent !== window) {\n" +
                            "        window.parent.postMessage({\n" +
                            "          type: 'tubeYouX_timeupdate',\n" +
                            "          videoId: embeddedVideoId,\n" +
                            "          event: evtName,\n" +
                            "          currentTime: v.currentTime,\n" +
                            "          duration: v.duration,\n" +
                            "          paused: v.paused,\n" +
                            "          playbackRate: v.playbackRate,\n" +
                            "          frames: v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality().totalVideoFrames : v.webkitDecodedFrameCount,\n" +
                            "          videoWidth: v.videoWidth,\n" +
                            "          readyState: v.readyState\n" +
                            "        }, '*');\n" +
                            "      }\n" +
                            "    } catch(err) {}\n" +
                            "  }\n" +
                            "  document.addEventListener('timeupdate', function(e) {\n" +
                            "    var v = e.target;\n" +
                            "    if (v && v.tagName === 'VIDEO') {\n" +
                            "      postMediaStatus(v, 'timeupdate');\n" +
                            "    }\n" +
                            "  }, true);\n" +
                            "  document.addEventListener('playing', function(e) {\n" +
                            "    var v = e.target;\n" +
                            "    if (v && v.tagName === 'VIDEO') {\n" +
                            "      postMediaStatus(v, 'playing');\n" +
                            "    }\n" +
                            "    if (targetSpeed && targetSpeed > 0) enforceSpeed(true);\n" +
                            "  }, true);\n" +
                            "  document.addEventListener('pause', function(e) {\n" +
                            "    var v = e.target;\n" +
                            "    if (v && v.tagName === 'VIDEO') {\n" +
                            "      postMediaStatus(v, 'pause');\n" +
                            "    }\n" +
                            "  }, true);\n" +
                            "  document.addEventListener('waiting', function(e) {\n" +
                            "    var v = e.target;\n" +
                            "    if (v && v.tagName === 'VIDEO') {\n" +
                            "      postMediaStatus(v, 'waiting');\n" +
                            "    }\n" +
                            "  }, true);\n" +
                            "  document.addEventListener('seeked', function(e) {\n" +
                            "    var v = e.target;\n" +
                            "    if (v && v.tagName === 'VIDEO') {\n" +
                            "      postMediaStatus(v, 'seeked');\n" +
                            "    }\n" +
                            "  }, true);\n" +
                            "})();\n" +
                            "</script>\n";

                        String payload = injectedStyle + injectedScript;

                        if (html.contains("</body>")) {
                            html = html.replace("</body>", payload + "</body>");
                        } else if (html.contains("</html>")) {
                            html = html.replace("</html>", payload + "</html>");
                        } else {
                            html = html + payload;
                        }

                        byte[] modifiedBytes = html.getBytes(StandardCharsets.UTF_8);
                        Log.i(TAG, "Successfully injected filter payload (" + modifiedBytes.length + " bytes)");

                        Map<String, String> responseHeaders = new HashMap<>();
                        responseHeaders.put("Content-Type", "text/html; charset=UTF-8");
                        responseHeaders.put("Access-Control-Allow-Origin", "*");

                        return new WebResourceResponse(
                            "text/html",
                            "UTF-8",
                            200,
                            "OK",
                            responseHeaders,
                            new ByteArrayInputStream(modifiedBytes)
                        );
                    } else {
                        Log.w(TAG, "YouTube embed fetch returned status: " + responseCode);
                    }
                } catch (Exception e) {
                    Log.e(TAG, "Error intercepting YouTube embed: " + e.getMessage(), e);
                } finally {
                    if (conn != null) {
                        conn.disconnect();
                    }
                }
            }
        }

        return super.shouldInterceptRequest(view, request);
    }
}
