# SCRUM-31 Sprint 3 security review

Reviewed 29 November 2026. Release candidate is PR #16, branch
`feature/SCRUM-18-19-20-21-41-memberships`.

## Dependency findings

`npm audit --omit=dev --json` exits with status 1 and reports four high-severity package entries. These represent one transitive dependency chain, with two underlying advisories.

| Package entry | Introduced by | Finding |
| --- | --- | --- |
| firebase 13.1.0 | Direct application dependency | Inherits the Firestore advisory |
| @firebase/firestore 4.19.0 | firebase | Requires @grpc/grpc-js ~1.9.0 |
| @firebase/firestore-compat | firebase | Inherits the Firestore advisory |
| @grpc/grpc-js 1.9.16 | @firebase/firestore | Certificate authorization issue and server error disclosure |

The high-severity certificate issue affects applications using gRPC authentication context with unauthorized certificates. The lower-severity disclosure issue affects gRPC server method handlers. Patched releases include 1.13.6 and 1.14.5. [Certificate advisory](https://github.com/advisories/GHSA-m9gg-hp2v-232j), [server error advisory](https://github.com/advisories/GHSA-f596-whhp-79r4).

Firebase's browser export resolves to `@firebase/firestore/dist/index.esm.js`. The Vite build module graph contains no gRPC package, Node Firestore entry, TLS or HTTP/2 Node transport. Reproduce with `npm run verify:browser-bundle`. Firebase Hosting serves the static browser build, and this application starts no gRPC server. The advisory execution paths are therefore unreachable in this verified browser build.

The initial installed Node dependency was affected. Local Node emulator clients use it as a client and do not start a gRPC application server, but the package audit still fails. Firebase 13.4.0 was the latest published release checked during this review and its Firestore dependency still required `~1.9.0`. That range excludes the patched gRPC versions. No compatible upstream patch was available under that declaration. A follow-up selected a narrowly scoped override for @firebase/firestore only, pinning @grpc/grpc-js to patched 1.13.6. This stays within gRPC major version 1 and supports the configured Node runtime. It is outside Firebase's conservative ~1.9.0 declaration, so acceptance requires the full emulator, build, browser and audit checks. No Firebase downgrade or broad override was applied. The regenerated lockfile installs the patched version, and the production audit now reports zero vulnerabilities. CI now enforces the production audit.

## Rule fixes

The candidate policy previously accepted any subscription period between 28 and 31 days per month. That admitted plausible incorrect expiry dates. The updated emulator policy and production template enforce exact Gregorian calendar month addition with month-end clipping.

Purchase start dates are now checked against server time. Active renewals must start at the existing paid-through boundary. Membership updates preserve the existing coverage start for active renewals and reset it for expired purchases. This prevents direct writes from choosing arbitrary coverage periods while retaining matching payment records.

The regression suite includes incorrect calendar expiry, a future initial purchase, expired entitlement entry, leap-year January clipping, ordinary January clipping and yearly renewal from February 29.

## Production comparison and rollback

Authenticated Firebase CLI reads confirmed published ruleset `21880871-ae23-4b12-a0ba-0556bfb0a4d7`. The source SHA-256 is `d5f72875f0e072b57beec70a848d2ad30f57b8b76baf1007dc2cca5b405377b5`.

Full release metadata and rule source are backed up privately under the workspace's ignored `.deploy-tools/rules-backup-2026-11-29T08-18-48-070Z` and `.deploy-tools/rules-backup-2026-11-29T08-46-37-347Z` folders. These contain the rollback release name and source. The public repository stores only a placeholder UID.

The proposed policy retains the published staff UID and existing customer, walk-in and receipt paths. It adds membership plans, subscriptions, subscription payments, current entitlements and subscription visit records. Customer updates gain validated profile editing, and archive/check-in rules also check member visits.

The exact proposed policy, including the actual approved UID, was loaded only into local demo emulators. Test identities and Auth emulator seeds were temporarily mapped to that UID. Source test files were restored afterward. Neither the placeholder nor the synthetic emulator UID was used in the proposed production artifact. Test data stayed in the isolated demo project.

Production customer documents, attendance records and payments were never written during this review. The original rules remain published. The previous Hosting release remains at `1368e31fb92a6684535bca5fd24838acb881c610`.

## Verification

| Check | Actual result |
| --- | --- |
| Unit tests | 22 passed |
| Production build | Passed |
| Browser dependency graph | Passed; no gRPC modules |
| Exact proposed policy emulator tests | 22 passed, using the preserved production staff UID in the local demo environment |
| Synthetic membership seed | Passed |
| Signed-in Edge acceptance against exact proposed policy | Passed |
| Unauthorized browser account | Denied |
| Existing live Hosting SHA, HTTPS, bundle and SPA routing | Passed |
| Production dependency audit | Passed after scoped patched gRPC pin; zero vulnerabilities |
| Production staff session and end-to-end subscription verification | Pending |

Edge acceptance used synthetic shared-name customers and verified separate references, paid walk-in checkout, monthly purchase, yearly renewal, automatic subscription-covered entry, checkout without an extra payment, profile editing, refresh and a 390-pixel mobile dashboard. Combined attendance retained both the paid walk-in and covered visit. The payment report showed $552 total for that customer, $500 when filtered to renewal, and an explicit empty state for an unknown customer. Emulator tests cover unauthorized access, stale prices, duplicate payment IDs, simultaneous visits/checkouts and competing renewals.

The review also added an explicit empty result message to the combined payment report. Previously a zero matching total could appear without explaining that no payments matched the filters.

## Release decision

The dependency gate is resolved by the tested scoped gRPC pin. Production release is waiting for the normal staff sign-in selected by the owner. The owner declined temporary staff-token impersonation, and no such token was created. The authenticated administrative CLI connection is used only for authorized project administration.

Before release, finish normal staff sign-in and live acceptance, and review the final rules/dependency commit. Re-read the live release before publishing to detect concurrent policy changes. Publish only the exact tested production artifact with the preserved staff UID, verify staff access and walk-in compatibility, then merge and verify Hosting. Roll back to the backed-up ruleset if the coordinated release fails. Product-owner policy acceptance, teammate approval and actual sprint review remain human decisions.
