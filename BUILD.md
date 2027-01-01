# NeXTube 1.3.2 for Android

Build 15 is a prerelease. See the release notes for known limitations.

## Build on Windows

Use Node 24, JDK 21 and Android Studio with SDK Platform 36. Set JAVA_HOME and ANDROID_HOME or configure the SDK in Android Studio. The first build needs network access to the dependency registries.

Double-click **Build-Debug.cmd**. It installs locked dependencies, runs tests, bundles the app, syncs Capacitor and calls Gradle. The output is android/app/build/outputs/apk/debug/app-debug.apk. Use a spare device or emulator. A debug signature will not update a release installation. Uninstalling an existing app can erase local data.

For other systems run the following from this folder.

```sh
npm ci
npm test
npm run android:sync
cd android
./gradlew :app:assembleDebug
```

## Changes to check on a device

- Switch categories quickly on a slow network. Confirm only the newest category loads. Refresh with the network off and check that existing videos remain visible.
- Subscribe to a channel and visit Subscriptions. The bell shows up to 30 matched videos found in Home and Subscriptions, including older videos. Tap a result to play it, mark all read and restart. These are local feed discoveries. There is no background push service. The existing subscriptions fetcher queries up to eight channels per batch.
- Switch videos and Shorts repeatedly. Check pause, seek, volume, brightness, fullscreen, background playback and PiP. Use a current Android System WebView. Native controls require main-frame WebMessage support. The embedded sign-in flow is unchanged.
- Try Check for Updates offline. An unreachable release service should show an error. GitHub Releases is the primary source. Metadata in version.json is a fallback.
- Before distribution, test upgrades on a spare device using the correct release certificate. Both supplied 1.0.0 and 1.0.1 APKs had versionCode 1. The version and androidBuild now come from package.json. Increment both for future releases and keep the lockfile in sync.

## Release signing

The source contains no release keystore. Without signing settings, Gradle produces an unsigned release. For a signed build provide NEXTUBE_STORE_FILE (absolute path outside the project), NEXTUBE_STORE_PASSWORD, NEXTUBE_KEY_ALIAS and NEXTUBE_KEY_PASSWORD through your private build environment. Run the same sync steps and use :app:assembleRelease. Never commit the values. Review who could access the original signing archive before using the key again. Changing the signing identity can prevent upgrades.

## Distributing builds after v1.3.2

Include [GPLv3](LICENSE), the [original MIT notice](LICENSE-MIT) and applicable third-party notices. For each APK, provide the matching complete corresponding source, including build scripts, alongside the download. Keep release keystores and passwords private.
