# 01 — Show the running habit timer as an Android notification

Status: claimed

## What to build

While a `time` habit timer runs, the APK shows an ongoing notification with a native chronometer
that matches the in-app clock. Web is unchanged.

## Acceptance

- [ ] Play shows the notification, counting from the period's accumulated time.
- [ ] Pausing or switching habits removes or replaces it.
- [ ] Reaching the goal removes it; the existing alarm still sounds.
- [ ] Tapping it opens the app.
- [ ] An older APK without the plugin keeps the timer and alarm working.

## Comments

Implemented on `feat/timer-notification`. Unit tests and `android:check` pass. Not yet verified on a
device, so the checkboxes stay open. `habits-dialog.test.tsx` failed once and passed on rerun.
