# PrintEase Web

An iPhone-friendly web companion to the Kotlin Android app. Both clients use Firebase project **printease-ce44e** and share accounts and Nano Print orders. The web app also supports Gigaprint and other added shops. New PDFs use a private hosted document service backed by Sites managed R2 storage; Firebase Storage billing is not required.

Website: https://printease-ce44e.web.app

The Site is currently public. Visitors can reach the sign-in page, then must sign in to access their PrintEase orders and PDFs.

## Use on iPhone

1. Open the website in Safari.
2. Choose Continue with Google, or create/sign in to an email/password account.
3. Optionally choose Share → Add to Home Screen.
4. Select a PDF from Files, review print options and send the request. If the file is stored only in iCloud and fails to read, download it in Files first.

Explore the demo first is a separate local experience. Demo files and orders do not reach the shop or sync with Android.

## Firebase setup

Follow [Firebase setup](../docs/FIREBASE_SETUP.md). Enable the intended sign-in providers, open the existing `(default)` Firestore database, and publish the current rules and composite indexes. Do not create a second database when Firebase says one already exists.

Add `printease-ce44e.web.app` under Authentication → Settings → Authorized domains. The public web config lives in `src/config.mjs`; it is not a service-account secret. Keep Google enabled, add Android fingerprints for native Google login, and test the real account chooser on your device. Safari may need permission for the sign-in pop-up.

PrintEase Admin accounts use a console-created `admins/<uid>` document with boolean `enabled: true` or a trusted `admin: true` custom claim. They manage shops and staff. Customers can access their own requests, and assigned Shop Staff can access their shop’s requests.

## Private PDFs without Firebase Storage billing

`worker/index.mjs` implements the document API on the same Site:

| Endpoint | Purpose |
| --- | --- |
| GET `/api/status` | Public readiness and size limit |
| PUT `/api/uploads/<sha256>` | Upload up to 15 MB to the authenticated user's namespace |
| GET `/api/uploads/<sha256>` | Read the signed-in user's own upload |
| GET `/api/documents/<order-id>` | Read a saved order's PDF as its owner or assigned Shop Staff |

Each private request carries a Firebase ID token. The Worker verifies the original token through Firebase before using its UID/claims, then checks order ownership and shop staff assignment through Firestore. Decoding a token alone never grants access. PDFs have immutable, content-addressed keys under `hosted/<uid>/<sha256>.pdf`. There are no public bearer download links and no API deletion endpoint that could race an uncertain order write.

The backend checks body size, PDF signature and SHA-256. Page counting and full PDF parsing run in the clients; the shop still reviews the document and final price.

New orders include `documentStore: "hosted"` and `fileHash`. Older Firebase Storage orders remain readable through the legacy SDK if their original bucket is available. Firebase Storage/CORS setup is unnecessary for new hosted PDFs.

The signed-in shop web app checks for expired completed and cancelled attachments when retention is enabled in Shop Settings. It also checks for abandoned uploads. An interrupted upload stays private and reusable within the grace period. Follow [the retention procedure](../docs/SHOP_OPERATIONS.md#pdf-retention) for timing and configuration.

## Build and deploy

```sh
npm ci
npm test
npm run build
node scripts/verify-build.mjs
```

The build combines the styles in `src/styles/` and adds asset versions to `src/index.html` for the generated page. The build outputs public assets plus the self-contained Worker at `dist/server/index.js`. `.openai/hosting.json` declares the managed R2 binding named `BUCKET`; the runtime provisions it during Sites deployment. Publish the complete `dist/` and hosting manifest through the existing Sites project. A GitHub push alone does not update the live website.

### Firebase Hosting

Deploy the web frontend to `printease-ce44e.web.app`. The Firebase build uses the existing private file Worker for PDFs, shop photos and alerts, including existing files. For this release, publish the matching Worker and [Firestore rules and indexes](../docs/FIREBASE_SETUP.md#4-publish-rules-and-indexes) before updating Hosting. Wait for the staff History index to finish building. Firebase Hosting serves the public assets. The separate Worker verifies Firebase ID tokens for private requests.

From the repository root, with a Firebase project account that can deploy Hosting:

```sh
npm ci
npm ci --prefix web-app
npx firebase login
npm run deploy:hosting
```

Confirm `printease-ce44e.web.app` is in Firebase Authentication → Settings → Authorized domains. Open the new address and sign in. Test a sample PDF submission, staff preview, and shop photo. Drafts, browser sessions, Home screen icons, and device alert permissions are stored per website address. Open the old address to finish any drafts saved there, then sign in and enable alerts at the new address.

After deployment, confirm `/api/status` on the file service returns `"ready": true`, then verify sign-in, PDF upload, order creation and private download with a real account.

PDF.js, its worker and their license are bundled locally. The service worker caches only public application assets; `/api/` requests and private document bytes are never cached. Local per-account drafts use IndexedDB with a memory fallback when Safari cannot save them.

## Verification

The GitHub workflow runs Android unit/UI host tests, lint and builds; web unit/DOM tests, actual PDF parser tests, Worker authorization/storage tests, production build checks, cloud-function tests and a real Firebase Web SDK integration against Auth/Firestore/Storage emulators.

The integration uses the actual hosted Worker with an in-memory R2 test binding and Firebase emulators. It checks stable request retries, private file access, customer and assigned staff access, queue updates, console administrator grants and same-account refresh without a transient sign-out. It does not contact the production project.

Mobile browser tests cover scrolling and pull to refresh. Physical iPhone Safari and the real Google account chooser still need device testing.

## Product limits

The default shop display name is **Nano Print Alangilan**, near BSU Alangilan. The owner provided Neptune St., Golden Country Homes, Alangilan, Batangas City and hours 6:00 AM–10:00 PM; opening days and actual prices remain unconfirmed. Details, pickup hours, rates and accepting-orders status are editable by the administrator. Selected pages determine the printed-side charge; duplex reduces sheets, not charged sides. Each order keeps its submitted quote.

Live actions require internet over Wi-Fi or cellular data. Bluetooth is not used. Payment and pickup happen at the physical shop. There is no online payment or direct printer integration. Opt-in web push supports compatible browsers, including iPhone Home Screen apps on iOS 16.4 or later. Android uses periodic WorkManager checks, which may be delayed by the OS; optional FCM functions are separate. The dashboard starts with the 500 newest print orders per shop. Staff use **History** for closed requests. Customers use **Find older orders**. Both views can search by full request ID or Philippine dates. Use **Load older messages** to browse the chat history.

Local draft files can be cleared by Safari storage pressure or website-data removal. Sign-out clears the current draft. Demo data remains separate from live accounts.

Page selections support up to five separate ranges, or all pages. Both clients reject larger selections before submission; the rule tests cover the same limit.

## Pickup experience and background alerts

Assigned Shop Staff set a pickup estimate on a Pending, Accepted or Printing request. Students see the estimate separately from the queue number. The estimate is editable and never changes the saved quote. After publishing the current Firestore rules, staff enter the private eight-character code from the customer’s ready print or service request. Firestore verifies the pickup code. The same transaction records the amount received from the customer and marks the request Completed.

Students can use **Print this again** on a closed order with an available PDF. It downloads and validates a new draft, preserves the original, and requires a fresh review at current rates. It never automatically submits a repeat request.

Web pickup alerts use standard encrypted Web Push through the existing Site Worker. Configure `PUSH_VAPID_PUBLIC_KEY` and secret `PUSH_VAPID_PRIVATE_KEY` in Sites runtime variables, then deploy a version to apply them. Never put the private key in source or a client bundle. Publish the matching Firestore rules for per-user `pushSubscriptions` and administrator `pushDeliveries`. The service verifies Firebase tokens and shop grants, permits only known push-provider hosts, and records accepted deliveries per order/device. A failed alert does not undo the Ready status; staff can retry **Send pickup alert**.

On iPhone, install via Safari → Share → Add to Home Screen, open the installed app, then choose **Account → Enable pickup alerts**. Notification permission is requested only after this tap. Test delivery using the Account button. Sign-out/opt-out removes the local account marker; the service worker checks that marker before displaying a generic alert. No PDF name or collection code is included in push messages. Delivery can be delayed or unavailable; Orders remains the source of status updates. A crash between provider acceptance and receipt persistence can cause a retry to deliver again; the notification tag groups the same request.

The production alert keys are configured on the existing Site. New pickup estimates, contact fields and subscriptions require the updated Firestore rules; those cannot be published by this workspace without the owner's Firebase access.
