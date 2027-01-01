<p align="center">
  <img src="logo.png" width="100" height="100" alt="NeXTube logo" />
</p>

<h1 align="center">NeXTube</h1>

<p align="center">
  Watch videos, browse Shorts and listen to music on Android.<br />
  Use local profiles without signing in to Google.<br /><br />
  <strong><a href="https://nextube-project.github.io/NeXTube/">Visit the NeXTube website and download the Android APK</a></strong>
</p>

<p align="center">
  <a href="https://github.com/nextube-project/NeXTube/releases/latest"><img src="https://img.shields.io/github/v/release/nextube-project/NeXTube?label=stable&color=24834a" alt="Latest stable release" /></a>
  <a href="https://github.com/nextube-project/NeXTube/releases/tag/v1.3.2"><img src="https://img.shields.io/badge/preview-v1.3.2-e50943" alt="Preview v1.3.2" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0--only-555" alt="GPL-3.0-only license" /></a>
  <a href="https://t.me/nextubeproject"><img src="https://img.shields.io/badge/Telegram-Updates-228acb" alt="Telegram updates" /></a>
</p>

## Download

| Version | Choose this for | Android APK |
| --- | --- | --- |
| [Stable v1.0.1](https://github.com/nextube-project/NeXTube/releases/tag/v1.0.1) | The current stable release | [Download v1.0.1](https://github.com/nextube-project/NeXTube/releases/download/v1.0.1/NeXTube-v1.0.1.apk) |
| [Preview v1.3.2](https://github.com/nextube-project/NeXTube/releases/tag/v1.3.2) | Testing the new player, Music mode and profiles | [Download v1.3.2](https://github.com/nextube-project/NeXTube/releases/download/v1.3.2/NeXTube-v1.3.2.apk) |

**Known issues in the preview** — Playback may stall after seeking. Some sources require sign-in or return HTTP 403, so downloads may fail even when a video plays.

## What’s new in v1.3.2

- **Video playback** uses Media3 ExoPlayer for compatible streams, with an embedded player fallback. A temporary cache helps when you seek back.
- **Music mode** replaces the video with a dedicated player and prefers an audio stream when available. Browse music by mood or control playback from the floating mini-player.
- **Local profiles** keep history, playlists and preferences separate on the same device.
- **Navigation** hides the bottom bar as you scroll down the watch page and brings it back when you scroll up.
- **Comments and downloads** have clearer loading and error states. You can load more comments and pause or resume supported transfers.

## Install or update

The preview requires Android 7.0 (API 24) or newer. Keep Android System WebView up to date.

1. Download the APK for your chosen version above.
2. Open it on your Android device. If prompted, allow the app opening the file to install unknown apps.
3. Tap **Install** or **Update**. You can turn off the installation permission afterward.

**Upgrading from v1.0.1?** Both releases use the same signing certificate. Install the preview over the existing release.

**Using a debug build?** Android prevents an in-place update when signing keys differ. Back up any data you want to keep before uninstalling. Uninstalling clears local app data.

<details>
<summary>Verify the v1.3.2 APK</summary>

Compare the SHA-256 hash of `NeXTube-v1.3.2.apk` with the value below. On Windows, run `Get-FileHash .\NeXTube-v1.3.2.apk` in PowerShell from the download folder.

```text
04ca13dfce20f24faeb69a9b37e919b23f9dc95660ccb448ed16d26dab548aaa
```

</details>

## Screenshots

<table align="center">
  <tr>
    <td align="center"><a href="screenshots/home.webp"><img src="screenshots/home.webp" width="245" alt="Video feed with music playback controls" /></a><br /><strong>Home</strong></td>
    <td align="center"><a href="screenshots/music.webp"><img src="screenshots/music.webp" width="245" alt="Mood filters and recently played tracks" /></a><br /><strong>Music</strong></td>
    <td align="center"><a href="screenshots/subscriptions.webp"><img src="screenshots/subscriptions.webp" width="245" alt="Import subscriptions while watching a floating video" /></a><br /><strong>Subscriptions</strong></td>
  </tr>
</table>

<table align="center">
  <tr>
    <td align="center"><a href="screenshots/profile.webp"><img src="screenshots/profile.webp" width="245" alt="Switch profiles and browse your library" /></a><br /><strong>Profile</strong></td>
    <td align="center"><a href="screenshots/general-settings.png"><img src="screenshots/general-settings.png" width="245" alt="Choose which tabs appear in the navigation bar" /></a><br /><strong>Settings</strong></td>
  </tr>
</table>

<details>
<summary>View screenshots from an earlier release</summary>

<p align="center">
  <img src="screenshots/home_feed.jpg" width="23%" alt="Home Feed" />
  &nbsp;
  <img src="screenshots/shorts_player.jpg" width="23%" alt="Shorts Player" />
  &nbsp;
  <img src="screenshots/channel_view.jpg" width="23%" alt="Channel View" />
  &nbsp;
  <img src="screenshots/you_profile.jpg" width="23%" alt="Profile & Settings" />
</p>

</details>

## Build and contribute

See [BUILD.md](BUILD.md) for setup, testing and Android signing instructions. NeXTube uses React, Capacitor and Android Media3.

[Get help](SUPPORT.md) · [Report a bug or suggest a feature](https://github.com/nextube-project/NeXTube/issues/new/choose) · [Contribute](CONTRIBUTING.md) · [Code of conduct](CODE_OF_CONDUCT.md) · [Report a security issue privately](SECURITY.md)

Follow [@nextubeproject on Telegram](https://t.me/nextubeproject) for release announcements.

## License

NeXTube is licensed under the [GNU General Public License version 3 only](LICENSE) (`GPL-3.0-only`) from this change forward.

The [v1.3.2 source](https://github.com/nextube-project/NeXTube/tree/v1.3.2) remains available under MIT. The [original MIT notice](LICENSE-MIT) continues to apply to the code incorporated from that release. Third-party components retain their respective licenses.

NeXTube is an independent project and is not affiliated with or endorsed by Google or YouTube.
