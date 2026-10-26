# Kebab House — Firebase setup

This is your original till and stock app, converted to Firebase Authentication and Cloud Firestore. The original visual design, menu editor, stock warnings and sales chart are retained. It needs your own Firebase project before real login and saving will work.

## 1. Create the Firebase project

1. Open https://console.firebase.google.com/ and create a project (or choose a dedicated existing project for this shop).
2. In Project settings → General → Your apps, add a Web app using the `</>` icon. You do not need Analytics.
3. Copy the web app's `firebaseConfig` values.
4. Open `public/firebase-config.js` in a text editor. Replace the four `PASTE_...` values with your app's `apiKey`, `authDomain`, `projectId` and `appId`. Keep the quotes and commas. Leave `useEmulators = false`.

The Firebase web API key is a public project identifier used by Firebase's SDK. This project does not use an AI API, Cloud Functions or a service-account key. Do not put an admin/private key in the browser.

## 2. Enable login

In Firebase Console → Authentication → Get started → Sign-in method, enable **Email/Password** and save.

In Authentication → Users, choose **Add user**. Create your own account with your email and a strong password. Copy its **UID** (not its email address).

Passwords live in Firebase Authentication, never in Firestore or this project's files.

## 3. Create Firestore and the first admin

1. Open Firestore Database → Create database. Choose **Standard edition**, the default database `(default)`, and **production mode**. Choose an appropriate location for your shop, for example London if offered. The location is a long-term choice.
2. Open the **Rules** tab. Replace the contents with the complete `firestore.rules` file in this folder and click **Publish**. Do not use test mode or an allow-everyone rule.
3. In the **Data** tab, create a collection called `users`.
4. Set the document ID to your exact Authentication UID from step 2.
5. Add these fields with the correct types:

| Field | Type | Example value |
|---|---|---|
| `name` | string | `Dogan` |
| `role` | string | `admin` |
| `active` | boolean | `true` |

Only the project owner creates the first admin in the Console. There is no “first person to register becomes admin” flow and no role selector on the login screen.

## 4. Run and deploy

The HTML is the front end. Firestore is the database; you do **not** upload HTML into the database's Data tab.

1. Install Node.js 22 LTS from https://nodejs.org/ if needed.
2. Extract this ZIP. In the extracted `kebab-firebase` folder, open a terminal (on Windows, right-click inside the folder → Open in Terminal).
3. Run these commands one at a time:

```powershell
npm install
npx firebase login
npx firebase use --add
```

Choose the Firebase project you created. An alias of `default` is fine. The CLI stores your choice in `.firebaserc`.

Preview on your computer:

```powershell
npx firebase emulators:start --only hosting
```

Open the local URL printed by the CLI (normally http://localhost:5000). With `useEmulators = false`, this preview uses your **real Firebase Authentication and Firestore**. Sign in with the account you created.

If Firebase reports an unauthorised domain, add `localhost` under Authentication → Settings → Authorised domains. Newly created projects may not include localhost automatically.

Deploy the rules and website:

```powershell
npx firebase deploy --only firestore:rules,firestore:indexes,hosting
```

The CLI prints the `https://YOUR_PROJECT_ID.web.app` address. Open it on a computer or phone. The login page is public; shop records require an enabled account and the correct role.

## 5. Initialise the shop

On your first admin login, choose ONE option:

- **Load starter menu & stock:** uses the example menu and ingredient quantities from your original HTML.
- **Import backup:** uses a JSON backup exported from the original app, including its saved sales. Do this BEFORE loading starter data.

This is deliberately a one-time operation so it cannot overwrite a running shop. The app file you uploaded contains the starter data, not the browser's saved records. Your old browser data cannot be recovered from the HTML alone.

### Export the original app's browser data

If you have been using the original app and want those records:

1. Open the original app at its original URL or file path, in the same browser/profile you used before.
2. Press F12 → Console. Run this code, which only reads that app's local saved data and downloads it:

```javascript
(() => {
  const raw = localStorage.getItem('kebab-shop-data-v1');
  if (!raw) { alert('No saved data found in this browser at this address.'); return; }
  JSON.parse(raw);
  const url = URL.createObjectURL(new Blob([raw], {type: 'application/json'}));
  const a = document.createElement('a');
  a.href = url; a.download = 'kebab-backup.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
})();
```

3. Select the downloaded `kebab-backup.json` in the new app's import box and click Import backup.

The importer validates the records and saves the initial shop in one transaction. It supports up to **400 combined menu, stock and sales records**, with a 2 MB file limit. Larger backups need a separate migration. An import failure does not partially import the records. Imported sales keep their original dates; only the last 90 days appear in the app.

## 6. Add staff and managers

1. In Firebase Console → Authentication → Users → Add user, create each person's email/password account. Share their initial credentials privately, or have them use Forgot password to choose their own password.
2. Copy that account's UID.
3. Sign in to the app as an admin, open **Team**, paste the UID, enter a display name, select a role, keep access Enabled, and click Save access.

The Team screen assigns permissions to an existing Authentication account. It does not create passwords or Authentication accounts. To remove access, set the person's access to Disabled and save. For complete account disablement, also disable them in Firebase Authentication.

| Capability | Admin | Manager | Staff |
|---|---|---|---|
| Sign in and read menu, stock and sales reports | Yes | Yes | Yes |
| Record a sale | Yes | Yes | Yes |
| Undo/void a sale | Any sale via authorised API; latest eligible sale in UI | Same | Own till sale within 10 minutes; latest eligible sale in UI |
| Edit menu, prices, stock and shop name | Yes | Yes | No |
| Initialise/import the shop | Yes | No | No |
| Assign roles or disable shop access | Yes | No | No |
| Change their own admin role/access | Console only | No | No |
| Delete sale records from the app | No | No | No |

Staff can see shop-wide sales totals and history. If you want reports restricted to managers, that requires a different query/rules design. Each shop should use its own project for this single-shop version.

## How it works

- `users/{uid}`: trusted profile with `name`, `role`, `active`.
- `settings/shop`: the shop's name; its existence marks successful initialisation.
- `menu/{id}`: name, emoji, integer `pricePence`, sort order.
- `ingredients/{id}`: name, quantity, unit, warning threshold, sort order.
- `sales/{id}`: one document per sale, price and name at time of sale, server timestamps, creator UID, source and status. Voids retain the record and record who voided it and when.

Money is saved as integer pence. Stock adjustments use transactions. Sales are checked against the current menu price by the database rules. Transactions require a connection; the UI only reports a successful save after Firebase confirms it. The app does not silently store sales offline.

Data updates appear across signed-in devices. Open edit forms are preserved while updates arrive; the next save is intentional replacement of that item's editable fields. Quantity plus/minus buttons are transaction-safe. Avoid simultaneously editing the same whole stock form on multiple devices.

Sessions use browser session persistence and a Sign out button. The app uses memory-only Firestore caching. Reload daily for a refreshed 90-day sales query; dates are grouped by Europe/London. The history chart shows 7 days and up to 14 recent days with sales. Older records are retained in Firestore.

Sales count individual menu-item taps, as in your original app. This is not a payment processor, card terminal, multi-item order system or accounting package. Ingredients are adjusted manually; there are no recipes or automatic stock deductions when an item is sold.

Firebase's no-cost quotas can be suitable for a small prototype. Usage still counts, including reads from live listeners and role checks. This app does not require an AI service or Cloud Functions. Check Firebase's current plan limits before putting a busy shop on it.

## Files

- `public/`: front end to host, including the configuration you must edit.
- `firestore.rules`: database-enforced access permissions and validation.
- `firebase.json`: Hosting, rules and emulator configuration.
- `firestore.indexes.json`: index configuration (no composite index needed).
- `tests/`: migration/date tests and security rule tests.
- `package.json` / `package-lock.json`: pinned local test/deployment tools; not uploaded by Hosting.

## Tests

```powershell
npm test
npm run test:rules
```

The security tests use a local Firestore emulator with a `demo-` project ID, never your real shop. A Java runtime is required for the emulator (Java 17 works with the pinned CLI). They test denied anonymous/inactive access, role escalation, price tampering, staff restrictions, admin controls, sale voiding, migration and concurrent stock updates.

For fully local development, set `useEmulators = true` in the config, use `projectId: 'demo-kebab-house'` and a non-placeholder dummy API key/app ID, and run:

```powershell
npx firebase emulators:start --project demo-kebab-house
```

Create local test accounts and profile documents through the Emulator UI. Change back to your real config and `useEmulators = false` before deployment.

Official references:
- https://firebase.google.com/docs/web/setup
- https://firebase.google.com/docs/auth/web/password-auth
- https://firebase.google.com/docs/firestore/solutions/role-based-access
- https://firebase.google.com/docs/firestore/manage-data/transactions
- https://firebase.google.com/docs/hosting/quickstart
