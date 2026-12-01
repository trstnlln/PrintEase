# Connect PrintEase to Firebase

PrintEase uses Firebase Authentication and Cloud Firestore for accounts, shop settings and orders. New PDF uploads use the private document service on the PrintEase website, backed by Sites managed object storage. You do not need to enable Firebase Storage or upgrade to Blaze for this setup. The hosted document service must be deployed before these clients can submit PDFs.

Use the existing project **printease-ce44e**. Do not create another project or a second database to fix an existing-database message.

## 1. Register Android

In Project settings → General, register Android package **com.printease.printease** and download `google-services.json`. Put the file next to `app/build.gradle.kts`:

```
PrintEase/
  app/
    build.gradle.kts
    google-services.json
    src/
  build.gradle.kts
  settings.gradle.kts
```

The JSON is ignored by Git. This repository already configures the Google Services plugin and Firebase SDK dependencies; do not paste duplicate Gradle snippets. A service-account key is a different file and must never be included in the app, website or repository.

For Google sign-in, follow [Google setup](GOOGLE_SIGN_IN.md) to add your local liveDebug SHA-1 and SHA-256 fingerprints, then download the updated JSON.

## 2. Enable Authentication

Open Authentication → Sign-in method:

1. Enable **Email/Password**, turn on its first switch and Save. The email-link switch is not required.
2. Enable **Google**, select a project support email and Save.
3. Under Authentication → Settings → Authorized domains, add `printease-ce44e.web.app`. Add the Sites hostname too if customers also sign in from that address. Enter only hostnames.

A Gmail address can be used with either method. A Google account uses Continue with Google; the email form uses a PrintEase password.

## 3. Open or create the default Firestore database

Open Firestore Database. If `(default)` is listed, open it. If Firebase says **Database already exists**, close the creation dialog, refresh and select the existing `(default)` database. Do not choose another database ID.

If no database exists, create the **Standard** edition database in Production mode, ID `(default)`. Choose the region carefully, preferably one near your users; it cannot simply be changed later. This application does not need Enterprise edition.

If the existing database is still inaccessible, check Google Cloud → APIs & Services → Enabled APIs for **Cloud Firestore API** in this same project. An existing database and a disabled API are different conditions.

## 4. Publish rules and indexes

From the Kotlin repository root, with Node.js installed:

```sh
npm ci
npx firebase login
npx firebase deploy --only firestore:rules,firestore:indexes --project printease-ce44e
```

Alternatively, open the existing database → Rules, replace the editor with the full contents of [`firebase/firestore.rules`](../firebase/firestore.rules), and click Publish. Use the current `kotlin-native` version. Do not use blanket `allow read, write: if true` rules.

The current rules enable **Account → Manage printing shops** in the live website for PrintEase administrators. Assign staff using the UID of their existing Authentication account. Create that account by signing in to PrintEase first. The assignment created by the app grants access to that shop’s queue. Use `admins/<uid>` only for the PrintEase administrator role.

PrintEase admins can add shops, edit their details and delete them from the active list. Shop staff can edit their assigned shop using **Account → Your shop details → Edit details**. Deleting a shop pauses new requests and keeps previous orders available under **Past shops**. Publish the current rules to enable deletion and restrict shop access for staff.

After publishing the current rules, open **Account → Manage printing shops** as a PrintEase admin to register Nano as `shops/nano`. Open **Manage staff** on a shop's card and choose **Add staff**. Enter the staff member's Firebase UID and optional name. Repeat for each staff member. Each account gets its own `shopStaff/<uid>` assignment and opens the assigned shop's queue.

Use **Transfer** to move a staff account to another active shop or **Remove access** to revoke its assignment. Firestore changes the assignment in one transaction and applies the new permissions immediately. Signed-in staff switch workspaces when the app receives the updated assignment. Orders stay in the shops where customers submitted them. Previous orders at deleted shops remain accessible to their customers.

PrintEase Admins manage shop profiles, services, and staff assignments in **Manage printing shops**. Assigned Shop Staff handle their own shop’s queue, files, and conversations. Use the same assignment process for Nano and Gigaprint.

Shop Staff can open **Account → Your shop details → Manage staff** to add colleagues or remove their shop access. The new staff member signs in first and shares their **PrintEase Account ID** from Account. Transfers between shops require a PrintEase Admin.

The order lists need two composite indexes with collection scope on `orders`:

| Use | Fields |
| --- | --- |
| Customer orders | `ownerId` ascending, `createdAt` descending |
| Staff History | `status` ascending, `createdAt` descending |

Deploy `firestore:indexes` to create both indexes from the repository. Wait for **Enabled** under Firestore → Indexes before testing. The indexes cover both Nano’s root collection and the `orders` subcollections of added shops. Publishing in the Rules tab updates rules only.

If you still use an existing Firebase Storage bucket for legacy PDFs, publish `firebase/storage.rules` to that bucket during the release. Those rules check staff assignments in Firestore. New uploads use the private file Worker.

The web **Orders** page reads the signed-in customer's orders across shops. Firestore stores recent message activity under each shop and each user's acknowledgment in a private `threadReads` subcollection. Customers see new messages, pending quotes, and ready-for-pickup updates in Orders. Background pickup alerts are available for Nano Print Alangilan.

After publishing the current rules, assigned staff at Gigaprint and other listed shops see **Needs reply**, **Needs quote**, **Ready for pickup**, and **Service requests** in their queue. Customers choose the shop before creating a service request. The quote, attachments, messages, pickup code, and payment record stay with that shop.

Use **Queue → Shop details & rates → Shop services** to publish the services customers can request online. Leave a price blank for a shop quote. A starting price helps customers plan. The shop still sends a quote for approval. Firestore saves updates to the custom catalog and shop profile in one transaction. The **Paper availability** and **Pickup schedule** settings control the stock and pickup information on the shop card.

Rules enforce student ownership, quote validation, document path/hash binding, immutable submitted details, allowed status transitions and atomic queue numbers. Clients cannot grant themselves an administrator role. The current rules also enable administrator pickup estimates and contact settings, private per-user web push subscriptions and administrator delivery receipts. They also enforce quoted-price approval, same-order corrections, requested add-ons and the eligibility check for completed PDF cleanup. Republish them when updating to the pickup experience version.

## 5. Create a PrintEase Admin

Sign in with the PrintEase Admin account once, then copy its UID from Authentication → Users. Assign ordinary shop staff with **Manage staff** as described above.

In Firestore → Data, create collection `admins`, document ID equal to that UID, and field **enabled** of type **boolean**, value **true**. Only a trusted project owner in the Firebase console can create this grant; the app cannot write it. Sign out and back in, or use Refresh account & orders.

The existing custom-claim method in `tools/set-admin.cjs` is still supported for owners who already administer claims. No private service-account file is needed for the console method.

## 6. Deploy the PDF service and run live

The website's build produces a Worker at `web-app/dist/server/index.js`. Its Sites hosting manifest declares the private `BUCKET` binding. Deploy the complete web build through Sites; see [web setup](../web-app/README.md). Confirm `/api/status` returns `"ready": true` after deployment. The status endpoint does not expose files.

Then sync Gradle in Android Studio, select **liveDebug** in Build Variants and Run. The website and native app use the same Firebase accounts and Nano Print orders. Use the web app for Gigaprint and other added shops. New private files have keys `hosted/<uid>/<sha256>.pdf`; Firestore stores the key, hash, options and order status, not the PDF itself.

The separate **demoDebug** build never writes live orders. Demo mode works without Firebase setup.

## Troubleshooting

- **Account creation says provider disabled:** enable Email/Password in this exact project and Save.
- **Database already exists:** open the existing `(default)` database.
- **Orders cannot sync:** check database/API availability, current rules and the composite index.
- **Storage is not ready:** the hosted Worker or BUCKET binding has not been deployed. Enabling Firebase Storage is not the fix for these new clients.
- **No matching client found:** download Android JSON for `com.printease.printease`; the demo package has a separate `.demo` suffix.
- **No shop queue:** check `shopStaff/<uid>.shopId` for the staff account, then refresh. PrintEase Admins open **Manage printing shops**.
- **iPhone file cannot be read:** download the PDF from iCloud to Files first, then select it again. Valid files must be unencrypted PDFs, at most 15 MB and 1,000 pages.

Page selections support up to five separate ranges, or all pages. Both clients reject larger selections before submission; the rule tests cover the same limit.
