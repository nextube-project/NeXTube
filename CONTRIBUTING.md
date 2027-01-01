# Contributing to NeXTube

Reproducing a playback issue, checking accessibility or correcting a build instruction all help. Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Before starting

[Search issues](https://github.com/nextube-project/NeXTube/issues) for related work. For a large change, describe the problem and proposed behavior first. Use [private reporting](SECURITY.md) for vulnerabilities.

## Make and test a change

Fork the repository, create a branch from `main` and keep the change focused. See [BUILD.md](BUILD.md) for Android prerequisites. From the repository root with Node 24, run these commands for code changes.

```sh
npm ci
npm test
npm run lint
npm run build
```

For Android changes, run `npm run android:sync`, then run `gradlew.bat :app:assembleDebug` from the android directory on Windows. On macOS or Linux use `./gradlew :app:assembleDebug`.

- For fixes, add a regression test when feasible. Describe how to reproduce the original behavior.
- For playback changes, try seeking, pausing, resuming and switching to the mini-player on a device or emulator. Record which you used.
- For UI changes, check small screens and large text. Crop notifications and hide personal details in screenshots.
- For documentation, preview the Markdown and check links.

## Open a pull request

Explain the user-visible result, link relevant issues and list checks run or skipped. Review the diff for unrelated changes, credentials, keystores, APKs and local configuration. Credit third-party work and include applicable notices. See the [project license](LICENSE) and [original MIT notice](LICENSE-MIT).
