# SCRUM-47 staff and gym settings

## Verified implementation

- Staff Settings navigation and responsive account/gym forms.
- Own display-name validation and Firebase Auth persistence.
- Password-reset email requests addressed to the signed-in account.
- Shared Firestore gym name and USD walk-in fee, with draft preservation,
  conflict detection, loading, failure and confirmation states.
- Staff-only settings access with input and audit-field validation.

24 unit tests and 25 Firebase emulator tests passed. Browser acceptance verified
name changes, password-reset request confirmation, gym settings after refresh,
and the existing gym workflows including mobile layout and cross-tab logout.

## Pending pricing decision and release

The project owner has been asked whether a changed walk-in fee should apply
only to new check-ins or also to unpaid open visits.

The settings fee is persisted, but its integration into check-in, checkout and
receipt validation is awaiting that decision. The production walk-in fee is
still $2 USD. This branch is a draft and has not been deployed.

After that decision, complete the fee integration and legacy-visit regression
tests, test the exact production policy with the existing staff UID, publish
the verified rules, and release Hosting. Existing production rule backups are
stored in the ignored workspace deployment tools.
