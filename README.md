# 🥙 Kebab House — Till & Stock Manager

A role-based restaurant management web app built on **Firebase Authentication**, **Cloud Firestore** and **Firebase Hosting**. Staff record sales from a tap-to-sell till, managers maintain the menu and stock levels, and admins control team access — with every permission enforced by server-side security rules rather than the browser.

Originally a single-file, browser-storage prototype, the app was migrated to a cloud database with secure multi-user login, real-time sync across devices and an audit-safe sales ledger.

![Status](https://img.shields.io/badge/status-live-brightgreen)
![Firebase](https://img.shields.io/badge/Firebase-Auth%20%7C%20Firestore%20%7C%20Hosting-FFCA28?logo=firebase&logoColor=black)
![JavaScript](https://img.shields.io/badge/JavaScript-ES%20Modules-F7DF1E?logo=javascript&logoColor=black)
![Tests](https://img.shields.io/badge/tests-14%20passing-brightgreen)

<!-- Add a screenshot: drop a PNG into a /docs folder and uncomment the line below -->
<!-- ![Kebab House till screen](docs/screenshot-till.png) -->

---

## Features

- **Secure login** — email/password sign-in with password reset. No public sign-up; accounts are provisioned by an administrator.
- **Three roles, enforced server-side** — admin, manager and staff. Firestore security rules check the signed-in user's role on every read and write, so permissions can't be bypassed by tampering with the client.
- **Tap-to-sell till** — one-tap sales with live daily takings. The database validates every sale against the current menu price, preventing price manipulation.
- **Immutable sales ledger** — sales can be voided but never edited or deleted. Voids record who voided the sale and when; staff may only void their own sales within a 10-minute window.
- **Menu & stock management** — managers edit items, prices, ingredient quantities and low-stock thresholds. Stock adjustments use Firestore transactions, so concurrent updates from multiple devices don't overwrite each other.
- **Real-time sync** — changes appear instantly on every signed-in device.
- **Sales history** — 7-day chart and day-by-day breakdown, grouped by Europe/London business day (daylight-saving aware).
- **Team management** — admins assign roles and enable/disable access from inside the app.
- **Legacy data import** — one-time migration from the original app's JSON backup, validated and written in a single transaction.

## Role permissions

| Capability | Admin | Manager | Staff |
|---|:---:|:---:|:---:|
| Sign in, view menu, stock and reports | ✅ | ✅ | ✅ |
| Record a sale | ✅ | ✅ | ✅ |
| Void a sale | Any | Any | Own, within 10 min |
| Edit menu, prices, stock and shop name | ✅ | ✅ | ❌ |
| Initialise / import shop data | ✅ | ❌ | ❌ |
| Assign roles and manage team access | ✅ | ❌ | ❌ |
| Delete sale records | ❌ | ❌ | ❌ |

## Tech stack

| Layer | Technology |
|---|---|
| Front end | Vanilla JavaScript (ES modules), HTML, CSS — no framework or build step |
| Authentication | Firebase Authentication (email/password, session persistence) |
| Database | Cloud Firestore with transactions and real-time listeners |
| Security | Firestore Security Rules (role checks, schema validation, price verification, immutability) |
| Hosting | Firebase Hosting with security headers |
| Testing | Node test runner + Firebase Emulator Suite + `@firebase/rules-unit-testing` |

## Data model

```
users/{uid}          name, role (admin | manager | staff), active
settings/shop        name  — its existence marks a successfully initialised shop
menu/{id}            name, emoji, pricePence, sort
ingredients/{id}     name, qty, unit, lowAt, sort
sales/{id}           menuId, name, pricePence, soldAt, createdAt, createdBy,
                     status (completed | voided), source, voidedBy, voidedAt
```

Money is stored as integer pence to avoid floating-point errors. The `users` collection is the single source of truth for roles; the first admin is created in the Firebase Console and can never modify their own access from the client.

## Security highlights

The security rules in [`firestore.rules`](firestore.rules) do more than gate access by role:

- **Schema validation** — every document must have exactly the expected fields with the correct types and size limits.
- **Price verification** — a sale is rejected unless its name and price match the menu item at the moment of sale.
- **Server timestamps** — `createdAt` must equal `request.time`, so clients can't backdate records.
- **Self-protection** — admins cannot change or delete their own role, preventing accidental lockout and privilege games.
- **Immutability** — sale updates may only change `status`, `voidedBy` and `voidedAt`, and only from `completed` to `voided`.
- **Default deny** — any path not explicitly matched is unreadable and unwritable.

## Testing

```bash
npm test            # model tests: money conversion, import validation, London business days, role helpers
npm run test:rules  # security rules tests against the local Firestore emulator (requires Java 17+)
```

The rules test suite covers: anonymous and disabled accounts, server-validated sale prices, staff restrictions and privilege escalation attempts, manager validation, admin self-protection, time-limited staff voids, immediate access revocation, admin-only legacy import, and concurrent stock adjustments.

## Running locally

**Prerequisites:** Node.js 22+, a Firebase project with Email/Password authentication and Firestore enabled.

```bash
npm install
npx firebase login
npx firebase use --add                       # select your Firebase project
# Copy your web app config into public/firebase-config.js
npx firebase emulators:start --only hosting  # http://localhost:5000
```

Deploy the rules and site:

```bash
npx firebase deploy --only firestore:rules,firestore:indexes,hosting
```

Full setup instructions, including creating the first admin account, are in [START-HERE.md](START-HERE.md).

## Project structure

```
kebab-firebase/
├── public/
│   ├── index.html          login screen and app shell
│   ├── app.js              UI rendering, auth flow, Firestore listeners and transactions
│   ├── model.js            pure helpers: validation, money, dates, legacy import
│   ├── defaults.js         starter menu and stock
│   ├── firebase-config.js  Firebase web config (public identifiers)
│   └── styles.css
├── tests/
│   ├── model.test.mjs      unit tests
│   └── rules.test.mjs      Firestore security rules tests
├── firestore.rules         role-based access and validation rules
├── firestore.indexes.json
├── firebase.json           hosting, rules and emulator configuration
└── START-HERE.md           step-by-step setup guide
```

## Limitations and future work

This is a single-shop sales tally and stock tracker rather than a full EPOS system. Possible next steps:

- Multi-item orders with a basket and order numbers
- Automatic stock deduction from recipes when items are sold
- Itemised reports and CSV export
- Offline queueing of sales when the connection drops
- Manager-only visibility of shop-wide totals

## Licence

MIT
