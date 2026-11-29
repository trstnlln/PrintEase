# Verification and presentation rehearsal

## December 2 presentation

Use the Android phone for the customer and the shop PC for staff. Both can open the live PrintEase site. Use Android Chrome’s **Install on your phone** guide if you want a Home screen icon. An Android Studio connection is only needed if you choose to install the native app directly from the IDE. [Open PrintEase](https://printease-campus.consideratefennel8.chatgpt.site/)

### Before the rehearsal

- Use separate customer and staff accounts. In Firebase, confirm that the staff UID has an administrator grant in the default Firestore database. Check the deployed Firestore rules against the repository, and confirm the orders index has finished building. Sign in again after updating roles or rules. [Firebase setup](FIREBASE_SETUP.md) · [Firestore rules](../firebase/firestore.rules)
- If the presentation requires the native APK for the live customer side, build and install `liveDebug` with the project's Android `google-services.json` and the signing fingerprints of the machine building it. Test Google sign-in on that phone. [Google sign-in setup](GOOGLE_SIGN_IN.md)
- Save a small two-page sample PDF on the phone. Use a document with visible page numbers and no personal information. Confirm both devices have internet and the PC can open its print dialog with the intended printer or **Save as PDF**.

### Rehearse one order

1. On the Android phone, sign in as the customer. Upload the sample PDF, choose the paper size and pages, preview the file, and submit. Record the request ID once it appears in **Orders**.
2. On the PC, sign in as staff and find the same request ID. Send a short message. Reply from Android and confirm both devices show both messages.
3. On the PC, preview the uploaded file, confirm the page selection, and accept the request. Mark it **Printing**, open **Print** from the preview, and check the resulting print pages. Save a PDF for rehearsal if a printer is unavailable. Mark the file printed and set the order to **Ready for Pickup**.
4. On Android, open the same order and find **Your pickup code** above the order details. On the PC, enter a wrong eight-character code and check that the order stays ready. Enter the correct code and check that both devices show the completed order. Use an actual received amount when recording a live payment. Practice sample amounts in demo mode.
5. If a submission loses connectivity, check **Orders** and retry the same draft after reconnecting. Confirm the original request ID appears only once.

### Offline backup on Android

Install **PrintEase Demo** ahead of time. Use **Continue as customer**, submit the sample PDF, then switch to the shop workspace in **Account** to handle the same request. Switch back to customer to show its status or pickup code. This demo stores orders on the phone. The web demo stores orders in its own browser. For the offline run, present the whole flow on that one Android phone.

Build the demo in Android Studio with the `demoDebug` variant or run `./gradlew :app:assembleDemoDebug`. The APK is at `app/build/outputs/apk/demo/debug/app-demo-debug.apk` and in the **android-reports-and-demo** workflow artifact. [GitHub Actions](https://github.com/trstnlln/PrintEase/actions/workflows/verify.yml)

## Automated checks on November 29, 2026

| Area | Result |
| --- | --- |
| Android host tests | 54 passed across Kotlin models, repositories, Compose UI and Google credential configuration |
| Android builds and lint | `demoDebug`, `liveDebug` and the demo instrumentation APK built. Lint reported 0 errors and 45 warnings |
| Web and Worker | 93 tests passed. The built site served its versioned assets and install icons with the expected sizes, and protected the private document endpoint |
| Firebase rules | 25 tests passed using Firebase emulators |
| Firebase Web SDK integration | One scenario passed with private PDF upload and download, customer/staff chat, queue transitions, quote approval, wrong and correct pickup codes, payment visibility and retention |
| Optional Firebase Functions | 3 tests passed, including SDK registration of the handlers |

The integration run used emulator accounts and an in-memory object store. The hosted status endpoint reported that file storage was ready with a 15 MB limit. Live Google sign-in, deployment of Firestore rules, Android file picker and PDF rendering on a physical phone, and printing on the shop PC remain rehearsal checks. The local `liveDebug` build used the setup screen because the project's configuration file was absent. Android device tests were compiled. Browser layout and device-level alerts still need checks on the presentation devices.

## Run the checks

From the repository root:

```sh
./gradlew :app:testDemoDebugUnitTest :app:lintDemoDebug :app:assembleDemoDebug :app:assembleLiveDebug :app:assembleDemoDebugAndroidTest
npm test --prefix web-app
npm run build --prefix web-app
npm test --prefix functions
npx firebase emulators:exec --only auth,firestore,storage --project demo-printease 'node --test firebase/rules.test.cjs && node --test web-app/tests/cloud.integration.mjs'
```

With a phone or emulator attached, run `./gradlew :app:connectedDemoDebugAndroidTest` to exercise native PDF import and rendering. The Android 8+ phone, Chrome, sign-in accounts and printer used for the presentation are the final acceptance environment.
