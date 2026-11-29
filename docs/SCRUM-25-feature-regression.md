# SCRUM-25 feature regression

Verified 29 November 2026 against the Sprint 3 application and the published
Firestore policy. Production checks used the existing authorized staff session.
Input validation, destructive cases, expiry manipulation and concurrent writes
used synthetic data in the isolated demo emulators.

## Results

| Area | Verification |
| --- | --- |
| Staff access | Correct login, incorrect password, denied unapproved account, refresh, Remember me across two tabs, and logout clearing both tabs |
| Customers | Required-name validation, optional contact fields, shared names, phone/reference search, separate identity confirmation, profile editing and invalid edits |
| Walk-ins | Check-in persistence, duplicate open-visit prevention, cash/bank payment validation, checkout and one linked receipt |
| Membership plans | Monthly/yearly creation, price editing and deactivation |
| Subscriptions | Purchase, active renewal, expired coverage, exact month-end/leap-year expiry and stale-price rejection |
| Member visits | Correct-customer coverage lookup, covered check-in, checkout with no extra payment and rejection of expired coverage |
| Payments | Linked purchase/renewal receipts, correct totals and purpose filters, empty results and invalid date ranges |
| Attendance | Both walk-in and covered history, customer filtering and retained evidence |
| Archiving | Unavailable during an open visit, removal after checkout, and preserved receipts |
| Dashboard | Known empty/seeded totals, Cambodia day boundaries and no duplicate visit count |
| Security | Unauthorized reads/writes denied, forged payment/expiry writes denied, simultaneous actions and repeated payment IDs tested |
| Responsive layout | No horizontal overflow at 390 pixels for Dashboard, Customers, Plans & Subscriptions, Check-in, Open Visits, Payments and Attendance History |

The verification run passed 22 unit tests, 22 exact-policy emulator tests,
the synthetic membership seed, production build, browser dependency-boundary
check, and the expanded browser acceptance suite. The production dependency
audit reported zero vulnerabilities.

## Bug found and fixed

An isolated two-tab regression reproduced a logout issue. The original tab
returned to login, while a second remembered staff tab retained its dashboard.
The app now emits an explicit same-origin logout signal after successful
Firebase sign-out. Other open tabs sign out when they receive it.

The initial expanded test also had two setup errors: choosing the first
same-name row instead of the exact identity and treating an isolated browser
profile as a second tab. Both were corrected before the final verification.

## Repeat the browser checks

From `client`, with Chrome installed, run:

```powershell
firebase emulators:exec --project demo-smart-gym --config firebase.emulator.json --only auth,firestore "npm run test:browser"
```

For Edge, set `SMART_GYM_BROWSER_EXECUTABLE` to its executable path first.
The suite checks the loopback emulator addresses before creating any test
accounts. Its test records never enter production.

The previous release SHA `87dcf16` was reverified live, including protected
collection denial for signed-out visitors, customer search, attendance, payment
filters, inactive release-test plans and dashboard navigation. The logout fix's
release SHA is recorded in SCRUM-31 and SCRUM-25 after Hosting verification.

Settings remains a planned section. Team acceptance and real gym plan pricing
are still owned by the project team.
