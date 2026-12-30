# Privacy in Purl

Speech recognition and cleanup run on your computer. Purl does not require
an account, run analytics, or upload recordings and transcripts to a
dictation service. The app where you paste and any clipboard utilities
you run have their own data practices.

## Recording and delivery

Purl uses the microphone during a recording. A held shortcut records
until release. A recording started by clicking continues until you
finish or cancel it. Purl processes audio in memory and does not create
a recording archive. Cancelling discards the take.

**Paste at the cursor** uses the system clipboard and simulates paste.
Purl checks the original application and Accessibility element on macOS,
or the window and UI Automation runtime ID on Windows. The destination
check uses identity and role information without reading the text.
Some embedded web editors need a brief retry while their controls load.
Controls can be reused across tabs and focus can change during delivery.
Keep the same editor focused and check the result.

If Purl cannot verify a destination, it can copy the transcript for
manual paste. **Copy to the clipboard only** skips field capture for
dictation. Either way, the system clipboard may hold your text after
dictation. Avoid dictating passwords, recovery phrases or other secrets.

### Clipboard contents

For automatic paste Purl temporarily reads the previous clipboard into
memory. On macOS it attempts to preserve all items and formats, including
binary data such as images. Windows restoration is limited to plain text.
Purl checks that its temporary text is still present before restoring.
A change during delivery can interrupt the operation. Identical copies,
clipboard managers and timing differences can make restoration unreliable.
Manual copy and fallback replace the current clipboard.

Clipboard history, device sync and third-party tools may retain or
transmit values even after restoration. Clearing Purl history does not
erase copies outside Purl.

## Optional access to text

- **Learn corrections** is off by default for new profiles. Existing
  settings are preserved. Review **Settings → Learn corrections** on
  macOS. Accessibility permission for paste is separate from this preference.
- When enabled after an automatic paste, the watcher can read the contents
  of that field, including surrounding text, for up to 90 seconds. The
  recorder shows a small indicator. Watching stops early if edits settle,
  the original field loses focus or the setting is disabled. Fields marked
  secure by macOS are excluded. Apps can mislabel fields. Windows and
  clipboard-only dictation do not start this watch.
- Learned rules include the original and corrected words, nearby words and
  usage metadata. They can influence local cleanup. **Dictionary → Forget
  all** removes the rules. Switching learning off alone leaves them on disk.
- **Transforms** run separately when you use a transform shortcut. Purl
  copies the selection, sends it to the local Smart helper and attempts
  to paste the rewrite into the original field. Purl separates imported
  text from instructions in the prompt. Review generated output.

## Local storage

Purl uses the following profile directories.

| System | Folder |
|---|---|
| macOS | `~/Library/Application Support/app.purl.desktop/` |
| Windows | `%APPDATA%\app.purl.desktop\` |

The folder includes settings, dictionary, snippets, transforms, aggregate
stats, learned rules, downloaded models, a diagnostic log and up to 50
saved dictations. `history.jsonl` contains original and cleaned text.
These files have no separate app-level encryption. Protect your OS account
and backups. Diagnostics can include timing, permission state, hotkeys,
paths and errors. Review them privately.

The main window fetches the latest transcript through a command the
floating recorder cannot call. The notification that a result is ready
contains no text.

**Dictation → … → Clear history** clears the history files and the app's
cached last result, even if a failed paste left no saved entry.
Stars use timestamp and timing metadata in webview
local storage. They are pruned as entries expire and cleared with history.
They do not create additional transcript copies. Statistics are separate.

Quit Purl before removing the profile folder to remove its local files.
Uninstalling may leave the folder, webview preferences or backups behind.
File deletion does not guarantee secure erasure.

## Network activity

| Operation | Destination | Data |
|---|---|---|
| Model downloads | Hugging Face and its file hosts | Requested file and resume range |
| Update checks and downloads | GitHub Releases and its file hosts | Release manifest and, if you accept an update, the update package |
| Smart cleanup | Local `llama-server` on `127.0.0.1` | Text to process and relevant instructions or dictionary terms |

Parakeet v3 is about 671 MB. Optional Smart models are about 1.4 GB
(Standard) or 3 GB (Larger). Purl checks downloaded files against pinned
sizes and SHA-256 digests. The local helper uses a random per-run key
and a client that bypasses proxies and rejects redirects.

Purl checks for updates shortly after launch and when requested in Settings.
It verifies the updater package signature before installation. External
hosts see normal request metadata such as the IP address. The Subscription
screen is a preview with no checkout or sync connection.

See [Security](../SECURITY.md) for reporting guidance.
