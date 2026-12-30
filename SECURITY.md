# Security

## Reporting a concern

Keep personal data, exploit details, credentials and signing material out
of public issues, pull requests and screenshots. If **Security → Report a
vulnerability** is available, use it to contact the maintainers privately.
Otherwise, open a [minimal issue](https://github.com/Fan1000-prog/purl/issues/new)
asking for a private reporting channel. Include only the affected version
and platform until one is available.

For ordinary bugs, reproduce with invented phrases in an empty document.
Remove usernames, app names, local paths and sensitive text before sharing
any diagnostic excerpt. Never upload the entire app-data folder.

## Using Purl

- Build a revision you trust or use a verified release from this repository.
  Check [release signing and first-open guidance](docs/RELEASING.md#first-open-macos-and-windows).
  A local build does not require any private release keys.
- Grant the microphone only for dictation. Mac Accessibility permits powerful
  actions in other apps. Choose clipboard-only dictation if you do not
  want to grant it. Review **Learn corrections** on existing installations.
- Treat history and the OS clipboard as sensitive. Voice commands can
  press Enter or Tab. Disable them when an unintended submission would
  matter. Review the [privacy guide](docs/PRIVACY.md).

## Before a release

Check the exact candidate commit and both lockfiles. Review changed
permissions, download origins, model checksums, the bundled native helper,
Tauri capabilities and release workflows. Confirm the release branch
contains no local credentials, data, logs or private keys. Tauri's
[updater public key](https://v2.tauri.app/plugin/updater/) belongs in
`tauri.conf.json`. Its signing key belongs in protected release storage.

Run the following from the repository root with Gitleaks and cargo-audit
installed. Keep the reports local. Investigate every finding, including
maintenance warnings. A clean scan does not cover all native binaries,
app behavior or future advisories.

```sh
gitleaks git --redact=100 .
cd app
npm ci
npm audit
cd src-tauri
cargo audit
cargo test --locked
```

Use the [Cadence checklist](docs/CADENCE.md) and the
[release procedure](docs/RELEASING.md) for desktop verification.
