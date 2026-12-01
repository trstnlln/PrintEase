# PrintEase · Native Android

Printing near campus, with less waiting. **Kotlin + Jetpack Compose + Firebase**, developed in Android Studio. Students submit PDFs and follow their orders; shop staff review documents, assign daily queue numbers and update progress.

<p>
  <img src="docs/screenshots/student.png" width="280" alt="PrintEase student dashboard" />
  <img src="docs/screenshots/admin.png" width="280" alt="PrintEase administrator print queue" />
</p>

Screenshots captured from the native Compose app using the Android host test renderer.

## Google sign-in and app logo

Students can use **Continue with Google** to choose their Gmail/Google account without creating a separate PrintEase password. Set up the Google provider, local signing fingerprints and updated configuration using **[Google sign-in setup](docs/GOOGLE_SIGN_IN.md)**. Email/password remains an alternative; Google sign-in is available only in the live variant.

[Preview the Google sign-in screen](docs/screenshots/google-sign-in.png).

The [PrintEase logo](docs/branding/printease-logo.png) is included as a transparent PNG and used in the app header and adaptive launcher icon.

## Use on Android or iPhone

Open **[PrintEase Web](https://printease-ce44e.web.app)** in Chrome on Android or Safari on iPhone. Tap **Install on your phone** for Home screen instructions. Sign in to see your live orders. The website and native Android app share live accounts, orders, and service requests through Firebase. In the Android app, choose Nano Print Alangilan, Gigaprint Alangilan Batangas, or another available shop before submitting a print request. Each demo keeps its own local orders.

For the presentation, see the [Android phone and shop PC rehearsal](docs/VERIFICATION.md#december-2-presentation). For Firebase authorized domains and private file storage, see [Web setup and checks](web-app/README.md).

## Download the Android APK

Download the [PrintEase 2.4.0 APK](https://raw.githubusercontent.com/trstnlln/PrintEase/v2.4.0/downloads/PrintEase-2.4.0.apk). Find compatibility and signing details in [GitHub Releases](https://github.com/trstnlln/PrintEase/releases). It is a debug-signed build for testing with the project's Firebase account. Google sign-in requires the APK signing fingerprint to be registered for the Android app in Firebase. Follow the [Google sign-in setup](docs/GOOGLE_SIGN_IN.md) to register it.

## Open and run

The **`main`** and **`kotlin-native`** branches contain the Kotlin app for this release. In an existing clone:

```sh
git fetch origin
git switch kotlin-native
```

Open the repository root (the folder with `settings.gradle.kts`) in Android Studio. This is a **native Android project**: no Flutter or Dart SDK is needed. Use Android Studio's embedded JDK 17 or 21, install SDK Platform 35 when prompted, and let Gradle sync.

In **Build → Select Build Variant** (or the Build Variants panel), choose **`demoDebug`**, start an Android emulator or connect an Android 8+ phone, and click Run. The demo works immediately, with no Firebase account, billing or configuration file.

- Customer: choose **Continue as customer**.
- Shop staff: choose **Explore the shop workspace**.
- Switch roles in Account to manage the same demo requests.
- Demo orders and role persist on the device. App data removal/uninstallation resets them.
- Sample orders include previewable PDFs. Upload your own PDF for the full submission flow.

Terminal builds:

```sh
# macOS/Linux
./gradlew :app:assembleDemoDebug
# Windows PowerShell
.\gradlew.bat :app:assembleDemoDebug
```

APK output: `app/build/outputs/apk/demo/debug/app-demo-debug.apk`.

## Connect a real Firebase project

See **[Firebase setup](docs/FIREBASE_SETUP.md)** for the step-by-step console instructions, including the `google-services.json` file you download from Firebase.

Quick version:

1. Register an Android app in your Firebase project with package **`com.printease.printease`**.
2. Save its downloaded configuration as **`app/google-services.json`**. This file is ignored by Git. Do not place it in the repository root or the legacy Flutter folder.
3. Enable Google Authentication (and optionally Email/Password), open/create the default Firestore database in production mode, and deploy the website's private PDF service. New PDFs use Sites managed storage without Firebase Storage billing.
4. Publish the matching Firebase rules and indexes. The app enforces customer ownership, assigned shop access, valid pricing, allowed status transitions, immutable documents, and unique queue numbers.
5. Sync Gradle and select **`liveDebug`**. The demo and live apps have different application IDs, so they can coexist on a device.
6. Sign in with Google or register student accounts in the live app. Use a PrintEase Admin account to set up shops and assign staff. Give the staff account its own shop assignment so it can open and process requests.

A missing Firebase configuration produces a setup screen, not a crash or a silent switch to demo. Firebase SDKs are already included; do not paste duplicate Gradle plugins or dependencies from the console.

## What changed from the Flutter prototype

- Native Kotlin application code and Material 3 Compose UI, with light/dark themes, clear text hierarchy, accessible controls, responsive content widths and edge-to-edge insets.
- Student overview, searchable order history, useful empty states, status filters, admin queue and account/price guide.
- System PDF picker; bounded local copy; actual PDF validation/page counting with Android PDF APIs; in-app paged preview and optional external viewer. No broad storage permission needed.
- Saved print drafts survive configuration changes and Android state restoration, including selected PDF, paper, copies, color and duplex options.
- Explicit review step before submission; a fixed action area keeps the submit button reachable; invalid copy counts cannot be submitted.
- Retriable upload progress with a stable request ID. An uncertain write is checked on retry, avoiding duplicate orders and avoiding deletion of documents belonging to successful orders.
- Demo persistence and real sample PDF previews. Explicit demo and live build variants.
- Auth restoration, Google sign-in via Credential Manager, student registration, password reset and admin roles obtained from trusted Firebase custom claims or console-created administrator grants.
- Daily Philippine-time queue counters assigned atomically on acceptance. Server rules prevent number reuse and bind each counter write to the accepted order.
- Rejection reasons, student cancellation while pending, and protected status transitions. Both the client transaction and Firebase rules check the current state.
- Connection/cached-data notices, readable errors, bounded network waits and disabled destructive actions during saves.
- Firebase order schema remains compatible with the original prototype. Deploy updated rules before using cancellation or queue assignment in the new app.

The original Flutter source is preserved in `legacy/flutter/` as a reference. The root project is now the native Android app. The legacy frontend will need corresponding changes before it can use the new counter rules; use the Kotlin live app after deploying the updated rules.

## Structure

```
app/                         Kotlin Android application
  src/main/java/com/printease/app/
    PrintEase.kt             App shell, navigation and screen state
    AuthScreen.kt            Sign-in, registration and password reset
    AccountScreen.kt         Profile, shop information and print guide
    OrderDashboard.kt        Customer overview, shop queue and order cards
    PrintRequestScreen.kt    File selection and print options
    PrintOrderScreen.kt      Order details and print checklist
    PdfPreview.kt            Scrollable PDF preview
    services/                Service request screens, quotes and message threads
    shop/                    Shop card, settings screen and pickup alerts controls
    draft/                   Local print draft and attachment persistence
    SharedUi.kt              Reusable Compose components
    PrintViewModel.kt        Session-aware UI state and workflow actions
    ShopRepository.kt        Shared repository contract
    DemoRepository.kt        Local demo data and persistence
    FirebaseRepository.kt    Live accounts, orders and hosted file transfer
    Documents.kt             PDF import, validation and rendering
  src/test/                  Model, repository/PDF and Compose tests
  src/androidTest/           On-device PDF and picker tests
web-app/
  src/                       Web app, shop dashboard and PDF preview dialog
  worker/                    Backend API for files, alerts and cleanup
  tests/                     Web, Worker and integration tests
  dist/                      Web assets used to build the deployment
firebase/                    Firestore and Storage rules, indexes and emulator tests
functions/                   Optional Firebase Cloud Functions
tools/set-admin.cjs          Trusted admin provisioning helper
docs/                        Setup and verification notes
legacy/flutter/              Preserved original Flutter app
```

## Validation

```sh
./gradlew :app:testDemoDebugUnitTest :app:lintDemoDebug :app:assembleDemoDebug
npm ci
npm run test:rules
```

Host tests use Robolectric (Android 34 for Compose and Android 35 for repositories); the first run downloads its Android runtime. Compose tests cover starting a print, search empty states, rejection validation, disabled empty submission and the dark account screen. Screenshots are written under `app/build/screenshots/`. Firebase emulator tests cover private access, spoofing/price tampering, workflow, PDF ownership/type/size, stable-ID retry lookup, cancellation, duplicate queue rejection and simultaneous acceptance.

Android's native PDF engine is not implemented by Robolectric. The separate tests in `app/src/androidTest` validate real PDF page counts, rendering and system-picker import on a connected phone/emulator:

```sh
./gradlew :app:connectedDemoDebugAndroidTest
```

Those device tests require a running Android device; compiling their test APK is not the same as executing them.

## Pricing and limits

Sample rates (not yet confirmed by the shop): A4/Letter = PHP 2 B&W or PHP 10 color per printed side; Legal adds PHP 1 per side. Administrators can change whole-peso rates in Account → Manage shop details & rates. Each order keeps its saved rate snapshot. The estimate is `selected pages × copies × saved rate`; duplex saves sheets (`ceil(selected pages/2) × copies`) without reducing printed-side charges.

Staff verify the document and page count before acceptance. Firestore rules validate the pricing formula using the page count entered by the client. Staff send jobs through the print dialog. Confirming collection with the pickup code records the amount received at the shop counter. Status updates sync through Firestore. Android pickup reminders use opt-in periodic WorkManager checks, and the web app supports encrypted Web Push on compatible browsers, including iPhone Home Screen apps. Optional FCM functions are deployed separately.

The live dashboard loads the 500 newest print orders per shop. Staff open **History** for recent closed requests and can load 25 at a time. Customers can use **Find older orders**. Both views can search by full request ID or Philippine dates. **Load older messages** opens earlier messages in a conversation. Each PDF, JPG, or PNG can be up to 15 MB. Live uploads require internet, and a retry reuses files the server already received. The signed-in shop web app checks for expired attachments and abandoned uploads as described in [shop operations](docs/SHOP_OPERATIONS.md#pdf-retention).

Do not use debug builds as a production release. Configure your own release signing key and run the two-device Wi-Fi/cellular checks in `docs/VERIFICATION.md` before a real deployment. This migration does not promise that every possible bug has been eliminated.

## Shop experience update (2.1)

Printing happens at a shop **near campus**. The default display name is **Nano Print Alangilan**; the owner provided Neptune St., Golden Country Homes, Alangilan, Batangas City and hours 6:00 AM–10:00 PM (days unspecified). Administrators can edit pickup details, whole-peso print rates, request availability and optional completed-PDF retention. Requests support selected page ranges and keep a price snapshot even after rates change. Pickup alerts are opt-in; see the current setup and timing limits below.

See [Shop operations and activation](docs/SHOP_OPERATIONS.md) for the setup steps and shared Android/web behavior. Automatic PDF cleanup is off by default.

## Upload repair 2.2

The current source fixes iPhone picker focus resets, Safari autofill submission, hidden form failures and local-draft storage failures. New private PDFs use the hosted Worker instead of an unprovisioned Firebase Storage bucket. Follow [Firebase setup](docs/FIREBASE_SETUP.md) and [web deployment](web-app/README.md); a GitHub commit is separate from publishing the live Site. See [repair status](docs/WEB_REPAIR_STATUS.md) for deployment limits.

## Pickup experience 2.3

Android and web show the Google account photo, name and email after Google sign-in, with safe initials if the photo is unavailable. Coherent light/dark colors and larger text improve readability. The shop details include the verified map pin, owner-provided address, hours and email; the Facebook URL is editable and left blank until provided. Prices remain clearly marked as sample estimates until staff confirms them.

Staff can set pickup estimates and retry a web pickup alert after a delivery failure. Once the current Firestore rules are published, customers open a ready print or service request to see a private eight-character pickup code. Firestore verifies the code when staff mark it collected. Staff can then record the amount received at the counter. Customers can also prepare a new draft from a closed print order and review current rates before submission.

See [shop operations](docs/SHOP_OPERATIONS.md#verified-pickup-and-pay-at-the-counter) for pickup and payment steps and [web setup](web-app/README.md) for alert configuration.
