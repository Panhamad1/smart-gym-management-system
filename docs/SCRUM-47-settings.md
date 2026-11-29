# SCRUM-47 staff and gym settings

## Scope

Settings supports the signed-in employee's display name and password-reset
email, plus a shared gym name. All approved staff use the same login flow.
Walk-ins remain fixed at $2 USD. The owner confirmed this policy and the fee
editor was removed. Cash or bank payment is manually confirmed at checkout.
Existing receipts and open visits retain their current behavior.

## Verification

- 24 unit tests passed.
- 25 Firebase emulator tests passed against the exact proposed production
  policy with the existing approved staff UID substituted privately.
- Browser acceptance passed for Settings persistence and validation, reset
  requests, duplicate names, walk-ins, monthly purchases, yearly renewals,
  covered attendance, payments, customer editing, history, mobile layout,
  unauthorized access and cross-tab logout.
- Production build and browser transport dependency boundary checks passed.
- Production dependency audit found zero vulnerabilities.

Settings rules validate field names, types, name length, server timestamps
and the authenticated updater on both create and update. Signed-out and
unapproved access, unexpected fields including fee overrides, and spoofed
updaters are denied. Deletes are denied. Concurrent gym-name drafts cannot
silently overwrite a newer saved version.

Security audit result

```json
{"score":5,"summary":"Settings permissions preserve approved staff identity and validate create and update payloads.","findings":[]}
```

## Release and team review

PR https://github.com/Panhamad1/smart-gym-management-system/pull/18
Jira https://chensovanpanha.atlassian.net/browse/SCRUM-47

Production rule rollback copies are retained in the ignored .deploy-tools
folder. Publish only the exact tested policy after confirming the backed-up
release is still current. GitHub Actions deploys Hosting after merging to main.
Record the resulting live commit and production smoke-test evidence in Jira.
Team acceptance remains a separate review.
