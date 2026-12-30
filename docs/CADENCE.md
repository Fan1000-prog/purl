# Cadence interface checks

Use the [guide](GUIDE.md) for the user flow. The images below come from
Purl’s webviews in Chromium with fictional data. They do not show a live
desktop or prove that OS permissions were granted.

| First run | Dictation |
|---|---|
| ![Welcome and shortcut example](images/setup.png) | ![Search and copy recent dictations](images/dictation.png) |

## Reproduce the views

From `app/`, run `npm ci` and `npm run dev` on a trusted local machine.
Open these local paths relative to `http://localhost:1420`.

| Path | View |
|---|---|
| `/?mock=1` | Four-step setup |
| `/?mock=1&onboarded=1&data=demo&models=ready` | Sample history and writing tools |
| `/?mock=1&onboarded=1&models=ready&ax=denied` | Mac paste permission help |
| `/overlay.html?mock=1&onboarded=1&models=ready` | Floating recorder |

The mock is excluded from production builds. Use fictional data for
screenshots. Keep the dev server on loopback.

## Before shipping

1. Check a 900 × 640 window and a narrow window in light and dark mode.
   Confirm navigation, keyboard focus and long transcripts remain usable.
2. Verify the permissions disclosure, blocked microphone, interrupted
   model download and retry. In a fresh Mac profile, confirm correction
   learning starts off.
3. Search original and cleaned words. Star an entry, compare versions and
   copy the visible text. Confirm clearing history clears stars and the
   last result, including after reopening.
4. Check that the floating shortcut fits its continuous capsule, without
   a rectangular inset. Check reduced motion, finish, cancel, paste
   requested, copied and error states. Clicks outside the capsule should
   reach the underlying app.
5. On each OS use a disposable document. Change focus during processing
   and verify the second field stays untouched. Check clipboard-only
   mode, clipboard changes, unsupported fields and voice commands.
6. Verify the proposed Plus plan cannot take payments or sync data.

Run `npm test` in `app/` after installing Chromium with
`npx playwright install chromium`. On a Mac with Swift and Accessibility
permission, the following opt-in test opens a temporary editor and changes
focus between two synthetic fields. Run it from `app/src-tauri/` when
interrupting focus is safe.

```sh
cargo test --locked --lib cold_web_editor_keeps_the_same_field_only -- --ignored
```
