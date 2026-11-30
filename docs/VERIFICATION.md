# Verification and presentation rehearsal

## December 2 presentation

Use the Android phone for the customer and the shop PC for staff. Both can open the live PrintEase site. Use Android Chrome’s **Install on your phone** guide if you want a Home screen icon. An Android Studio connection is only needed if you choose to install the native app directly from the IDE. [Open PrintEase](https://printease-campus.consideratefennel8.chatgpt.site/)

### Before the rehearsal

- Use separate customer, Shop Staff, and PrintEase Admin accounts. Confirm the staff UID is assigned to its shop and check that the deployed Firestore rules and orders index are current. Reload PrintEase after publishing rules. [Firebase setup](FIREBASE_SETUP.md) · [Firestore rules](../firebase/firestore.rules)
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

### Rehearse with more than one shop

1. The Firebase project owner publishes the current [Firestore rules](../firebase/firestore.rules) to the default database. Check the existing orders index under **Indexes**. [Firebase setup](FIREBASE_SETUP.md)
2. Have the staff member sign in once with a separate PrintEase account. Copy that account's UID from Firebase Authentication → Users. The PrintEase administrator uses **Account → Manage printing shops → Add a printing shop** to enter the name, address, hours, and staff UID. Add a shop photo and paste a Google Maps share link if available.
3. The staff member signs in on the shop PC and checks the shop name in Queue. Review rates and accepting status. Sign in separately as the PrintEase Admin and check that both Nano and the added shop appear in **Home** and **Manage printing shops**.
4. On Android Chrome, select the added shop under **Home → Print shops**. Check the destination on the request screen and submit the sample. Send another to Nano. Verify both requests in **Orders**, then filter by shop and open each one.
5. Send a message and quote from the shop PC. Check the unread badges in Orders on Android. Approve the quote, set a pickup estimate on the PC, and verify the displayed time. Mark the request ready and confirm the customer sees the updated status.
6. Transfer a test staff account from one shop to another and verify it can access the new queue only. Remove the assignment and verify it has customer access. Keep your presentation staff account assigned for the demo.

For the desktop queue check, select a request on the shop PC and confirm its preview, paper size, pages, copies, and print mode in the right panel. Open **Print** and use **Save as PDF** for a rehearsal. Return to Queue from the full request and check the selected shop and filter. On Android, interrupt a multi-file submission, then reconnect and retry the same draft. Check that files already on the server can be reused and the order appears once.

The live website supports orders, file preview and printing, separate queues, in-order chat, pickup verification, and counter payments for added shops. The latest Firestore rules also enable service requests with design attachments, messages, quotes, pickup verification, and counter payments. The native APK uses the original Nano workspace. Background pickup alerts and automated PDF retention are available in the Nano workspace.

## Automated checks on November 29, 2026

| Area | Result |
| --- | --- |
| Android host tests | 54 passed across Kotlin models, repositories, Compose UI and Google credential configuration |
| Android builds and lint | `demoDebug`, `liveDebug` and the demo instrumentation APK built. Lint reported 0 errors and 45 warnings |
| Web and Worker | 94 tests passed. The built site served its versioned assets and install icons with the expected sizes, and protected the private document endpoint |
| Firebase rules | 26 tests passed using Firebase emulators, including shop assignment and access isolation |
| Firebase Web SDK integration | One scenario passed with private file transfer, chat, quote approval, pickup verification, payment visibility, Nano retention, and independent queues and access checks across two added shops |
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
