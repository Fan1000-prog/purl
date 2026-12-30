# Purl guide

How to set up Purl and get the most out of it. To install it first, see the
[README](../README.md#install). If macOS or Windows blocks the first open,
see [First open](RELEASING.md#first-open-macos-and-windows).

## First run

<img src="images/setup.png" width="720" alt="Welcome screen showing how a spoken new line turns into a line break">

Setup has four steps. You can leave and come back with **Settings → Run
setup again**.

1. **Welcome.**
2. **Permissions.**
   - **Microphone**, so Purl can hear you.
   - **Accessibility** (macOS only), so Purl can paste for you. Learning from
     field contents is a separate, optional setting. See
     [Learn corrections](#learn-corrections-macos).
   - On Windows, if the microphone is blocked, turn it on in Windows
     **Settings → Privacy & security → Microphone**.
3. **Speech model.** Purl downloads Parakeet v3 (about 670 MB) once. After
   that, speech-to-text works offline.
4. **Try it.** Dictate into the box to check everything works.

After setup, Purl offers Smart cleanup. You can say no and turn it on later.

## Dictate

1. Click where you want the text: an email, a chat box, a document.
2. **Hold** the hotkey and talk:
   - macOS: **⌘⇧Space** (Command + Shift + Space)
   - Windows: **Ctrl+Shift+Space**
3. **Let go.** Purl turns your speech into text, cleans it up and pastes it
   at your cursor.

<img src="images/shortcut.png" width="420" alt="The floating recorder shows Hold and the current shortcut">

The floating recorder uses one continuous background. A short tap under
300 ms discards the take. Click the recorder to start hands-free, then
choose **Finish** to transcribe or **Cancel** to discard the recording.
You can also use the tray menu or **Record** in **Dictation**. Starting
inside Purl may give you a result to copy because Purl's own window is
excluded from automatic paste.

The first dictation after Purl starts can take a few seconds while the
speech model loads. Purl unloads the model after 15 minutes of no use, to
free memory, and loads it again when you next talk.

**Change the hotkey:** Settings → Hotkey. If the new hotkey is already taken,
Purl says so and keeps the old one.

## Voice commands

Say a command **on its own** (as its own sentence, or after a comma) and
Purl acts on it instead of typing it. "The numbers go down" is typed as
words; "Go down." moves the cursor.

| Say | Does |
|---|---|
| "new line", "next line" | Starts a new line |
| "new paragraph" | Leaves a blank line |
| "press enter" | Presses Enter |
| "press tab" | Presses Tab |
| "go up" / "go down" / "go left" / "go right" | Moves the cursor |

"move …" and "cursor …" work the same as "go …". Turn voice commands off in
Settings → Voice commands. A real Enter key can send a chat message. Turn commands off when you need to review text before sending.

## Cleanup

Settings → Cleanup has three modes.

| Mode | What it does | Download |
|---|---|---|
| **Off** | Pastes exactly what Purl heard. | None |
| **Fast** (default) | Removes "um", "uh" and similar, and fixes the casing of your dictionary words. Instant. | None |
| **Smart** | Also drops false starts and fixes misheard words and small grammar slips, using a small AI model on your computer. | Qwen3.5 2B, about 1.4 GB |

Smart has a larger option, Qwen3.5 4B (about 3 GB). It's slower.

Smart has a time limit: 6 seconds for the 2B model, 10 for the 4B. If it
runs out of time, or its answer looks wrong (empty, far too long or too
short), Purl pastes the Fast result instead. Check the result before sending it.

Smart runs a helper program, `llama-server`. It starts when Purl opens with
Smart on, and when you begin talking, and stops after 5 minutes without use. The first start takes a while
(19.1 s on the benchmark machine; see the
[README benchmark](../README.md#benchmark)), so your first Smart dictation
may come back as Fast.

## Format

Settings → Format shapes the text for where it's going.

- **As spoken:** no change.
- **Email:** greeting on its own line, the body in short paragraphs, and the
  sign-off at the end.
- **Coding:** for prompts and technical notes. Start a sentence with
  "bullet point" or "next bullet" to make a list item. With Smart, it also
  keeps technical casing (camelCase, file names), puts code words in
  `backticks`, and opens or closes a code block when you say "code block".

## Paste or copy

Settings → **When text is ready**:

- **Paste at the cursor** (default).
- **Copy to the clipboard only.** You paste it yourself.

Purl checks the original field before sending input. If focus changes,
a field cannot be identified, or Accessibility is unavailable, Purl normally
copies the result. A changed clipboard or an interrupted sequence can stop
delivery. Check what is already in the editor before pasting again.

- **Paste requested** means the OS received a paste request. The editor
  can still reject it.
- **Copied** means you can paste manually with **⌘V** or **Ctrl+V**.
- If neither worked, open **Dictation**, look for the latest result or
  **Latest unsaved text**, and choose **Copy** before quitting. A failed
  delivery may leave the result only in memory.

### When an editor will not accept a paste

On macOS, open **System Settings → Privacy & Security → Accessibility**.
Check the copy you actually run. If Purl still reports missing access
after a rebuild, remove the stale entry with **−**, then use **+** to add
the trusted copy in **Applications**. Clipboard-only dictation works
without granting Accessibility.

For a web editor such as the Codex composer, click inside the field
before holding the shortcut and keep the same tab focused until Purl
finishes. Purl briefly retries when macOS initially exposes only the page.
Some editors expose no distinct field or reuse one between tabs. Try a
disposable text document first and use clipboard-only mode when needed.

## Dictionary

Add names, product words and jargon so Purl spells them your way. Use
**Written as** for short forms, like "pr" written as "PR".

The dictionary starts with one word, **Purl**, because the speech model
tends to hear it as "pearl".

- **Fast** fixes the casing of dictionary words.
- **Smart** also uses the list as a hint for words it might mishear.

## Snippets

A snippet swaps a phrase you say for longer text. Add a trigger like "my
email address" and the full address. Say the trigger while dictating and
Purl types the full text instead. Snippets are plain text matching; no AI.

## Transforms

Select text in any app and press a transform's hotkey. Purl rewrites the
selection in place, on your computer.

| Transform | Hotkey | Does |
|---|---|---|
| Polish | **Alt+1** (Option+1 on Mac) | Fixes grammar, spelling and punctuation. Keeps your words and tone. |
| Prompt Engineer | **Alt+2** (Option+2 on Mac) | Turns rough notes into a clear prompt for an AI assistant. |

You can edit them, change their hotkeys, or add your own. **Reset to
defaults** brings the built-ins back.

Transforms need Smart cleanup turned on. If a transform fails, your
selected text is left as it was.

## Learn corrections (macOS)

Turn on **Settings → Learn corrections** if you want Purl to learn from edits after a paste. New profiles start with this option off. Upgrades preserve the saved choice.

While enabled, Purl reads the pasted field for up to 90 seconds. It stops
early when edits settle, the original field loses focus or you turn the
option off. Purl skips fields marked as secure. Clipboard-only dictation
does not start a watch.

**Dictionary → Learned from your fixes** lists what Purl has learned;
**Forget all** clears it.

Windows doesn't have this yet.

## Dictation, Starred and Insights

<img src="images/transcript.png" width="720" alt="A sample transcript in dark mode with Copy, Star and Show original controls">

- **Dictation** keeps up to 50 entries. Use **⌘F** or **Ctrl+F** to
  search both versions. Quick copy in the list copies the cleaned text.
  Open an entry and choose **Show original** to see the raw transcript.
  **Copy** in this view copies the version on screen.
- Star an entry to find it in **Starred**. Stars do not extend retention.
- **Dictation options (…) → Clear history** asks for confirmation. It
  clears saved transcripts, their stars and the last unsaved result,
  even if the first paste failed. Word totals, learned
  corrections and copies in other apps are separate.
- **Insights** shows today’s words, lifetime words, words per minute,
  dictation count and the past seven days.
- **Subscription** shows the free plan and a proposed Plus plan. Changing
  the billing period only previews a price. It cannot charge you or sync data.

## Updates

Purl checks for updates a few seconds after it starts. When one is ready, it
asks you. Click **Update** to install and restart, or **Later** to be asked
again next time. You can also check from Settings → Updates.

## Where Purl keeps your data

Everything stays on your computer, in Purl's app-data folder:

- macOS: `~/Library/Application Support/app.purl.desktop/`
- Windows: `%APPDATA%\app.purl.desktop\`

That folder holds your settings, dictionary, snippets, transforms, learned
fixes, history, stats, a diagnostic log (`purl.log`) and the downloaded
models (in `models/`). Purl doesn't save your audio. Uninstalling the app
leaves this folder; delete it yourself to remove everything.

## Troubleshooting

| Problem | Try |
|---|---|
| Nothing is pasted (macOS) | [Check the active copy and the focused field](#when-an-editor-will-not-accept-a-paste). Look in Dictation for the result. |
| Purl can't hear you | Check the microphone permission (macOS System Settings, or Windows Settings → Privacy & security → Microphone). |
| "Still processing the previous dictation" | Wait a moment. Purl handles one dictation at a time. |
| Smart never seems to run | Check Settings → Cleanup is on Smart and the model finished downloading. The first Smart dictation after a pause may fall back to Fast while the model starts. |
| A model download failed | Click Retry. Downloads resume where they stopped. |

Still stuck? [Open an issue](https://github.com/Fan1000-prog/purl/issues).
Use invented examples. Keep logs, transcripts, screenshots with personal content and settings files out of public issues.
