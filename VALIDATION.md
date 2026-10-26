# Validation

Checked on 24 October 2026 using a local demo Firebase project, not a live Firebase account.

- 4 model tests passed: legacy money conversion, invalid import rejection, London business dates including daylight saving, and management-role detection.
- 10 Firestore emulator security tests passed: anonymous/unassigned/disabled denial, legitimate sales, tampered price/name/date/identity denial, staff restrictions and privilege escalation, manager validation, admin account management and self-protection, immutable sale records, time-limited staff voids, access revocation, initial import restrictions, and concurrent stock adjustments.
- Interface logic was exercised with jsdom and the Authentication/Firestore emulators: sign-in, starter setup, sale creation, staff controls, live cross-client updates, voiding, menu edit, stock adjustment, team access revocation, and sign-out data clearing.
- JavaScript syntax and ZIP integrity checked.

A real browser could not launch under the execution environment's socket restrictions. Browser rendering, browser session persistence, email delivery and deployment into your Firebase project remain unverified. The interface harness uses Node's in-memory Authentication persistence and adapts JavaScript objects across jsdom/Node realms; the shipped application uses browser session persistence and the browser Firebase SDK.

The source includes reproducible model and security tests. See START-HERE.md for the commands. Your Firebase configuration, first administrator, authentication provider and deployed security rules must be set up before the app is usable with real accounts.
