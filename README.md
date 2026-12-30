<p align="center">
  <img src="app/src-tauri/icons/source/purl-icon-macos.png" width="96" height="96" alt="Purl app icon">
</p>

<h1 align="center">Purl</h1>

<p align="center"><em>Speak softly. Send it clean.</em></p>

<p align="center">
  <a href="https://github.com/Fan1000-prog/purl/actions/workflows/ci.yml"><img src="https://github.com/Fan1000-prog/purl/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-3F6B4B" alt="MIT licence"></a>
</p>

Purl is a free, open-source dictation app for Apple Silicon Macs and Windows
x64. Click in a text field, hold **⌘⇧Space** on Mac or **Ctrl+Shift+Space**
on Windows, speak and release. Speech recognition and cleanup run on your
computer. You can also choose to copy the result and paste it yourself.

![Purl’s Dictation screen with a recording shortcut and two sample entries](docs/images/dictation.png)

The **Cadence** redesign brings setup, dictation and writing tools into one
window. Search your last 50 dictations, star entries, compare the original
with the cleaned text, or open **Insights** to see your week. The compact
recorder stays near the bottom of the screen while you work in another app.

<p align="center">
  <img src="docs/images/setup.png" width="49%" alt="Purl setup showing how to dictate a line break">
  <img src="docs/images/transcript.png" width="49%" alt="A sample transcript in dark mode with Copy, Star and Show original controls">
</p>

[First run and shortcuts](docs/GUIDE.md) · [What stays on your device](docs/PRIVACY.md) · [Security](SECURITY.md)

## Install

This page describes the source tree. Check [GitHub Releases](https://github.com/Fan1000-prog/purl/releases)
for published builds and their release notes. If there is no release with
these changes, build from the reviewed source below. There is no Intel Mac
build. Windows testing covers automated checks, with hands-on dictation
on real hardware still outstanding.

The release process uses a self-signed Mac certificate and an unsigned
Windows installer. Neither establishes a verified publisher with the OS.
Check the source and release information before opening a download. If you
cannot verify it or your security software flags it, stop.

### Build from source

Install Git, Node.js 22 or 24, stable Rust and the
[Tauri desktop prerequisites](https://v2.tauri.app/start/prerequisites/)
for your platform. From the repository root, run these commands in a
POSIX shell or PowerShell. Use the checked-out revision you reviewed.

```sh
cd app
npm ci
npm run tauri build -- --no-bundle -- --locked
```

This builds the executable under `app/src-tauri/target/release/` without
release keys. For a **local macOS app bundle** including the Smart cleanup
helper, use this command from `app/` instead of the last line.

```sh
npm run tauri build -- --bundles app --config '{"bundle":{"createUpdaterArtifacts":false,"macOS":{"signingIdentity":"-"}}}' -- --locked
```

The result is `src-tauri/target/release/bundle/macos/Purl.app`. Move the app
to Applications before granting permissions. A local ad-hoc build can
require new Accessibility approval after rebuilding. See the
[permission guide](docs/GUIDE.md#paste-or-copy).

Builds fetch dependencies and a [pinned llama.cpp archive](scripts/fetch-llama.mjs).
The Windows release uses a [verified ONNX Runtime](.github/actions/onnxruntime-windows/action.yml)
and packages the helper and DLLs with the app. A bare executable alone
may lack those resources.

## Quick guide

<p align="center">
  <img src="docs/images/shortcut.png" width="420" alt="Floating recorder showing the hold-to-dictate shortcut on Mac">
</p>

| Do this | To |
|---|---|
| Hold **⌘⇧Space** (Mac) or **Ctrl+Shift+Space** (Windows), talk, let go | Dictate into the focused editor. Keep it focused until processing finishes. |
| Say "new line", "new paragraph" or "press enter" on its own | Move the cursor instead of typing the words |
| Pick **Off**, **Fast** or **Smart** in Settings → Cleanup | Choose how much tidying happens |
| Add names to **Dictionary** | Spell names and jargon your way |
| Add a **Snippet** like "my email address" | Say the trigger, get the full text |
| Select text, press **Alt+1** (Polish) or **Alt+2** (Prompt Engineer) | Rewrite it with a **Transform** (needs Smart) |

Cleanup modes:

- **Off** pastes exactly what was heard.
- **Fast** (the default) removes "um" and "uh" and fixes the casing of your
  dictionary words. It takes no time and needs no extra download.
- **Smart** (opt-in) also drops false starts and fixes misheard words and
  small grammar slips, with a small AI model that runs on your computer
  (Qwen3.5 2B, about 1.4 GB download). If it's slow or gives something odd
  back, Purl pastes the Fast result instead.

**Paste requested** means Purl sent input. Check the destination before
trying again. **Copied** means you can paste manually with ⌘V or Ctrl+V.
If the clipboard changes during delivery, look in **Dictation** for the
latest result. [More about delivery and recovery](docs/GUIDE.md#paste-or-copy).

**Subscription** previews a possible Plus plan. Local dictation and writing
tools are free. There is no purchase, account or sync service in this build.

## Privacy

Purl processes audio in memory. It saves original and cleaned transcripts
as local text files. Other software, including a clipboard manager or the
app where you paste, may keep its own copy. Avoid dictating secrets.
Purl contacts Hugging Face for models and GitHub for update checks and
downloads. No dictation service receives your audio or text.

On macOS, **Learn corrections** is off for new profiles. Existing settings
are preserved. When enabled, Purl can read the field it pasted into for up
to 90 seconds after pasting. Check **Settings → Learn corrections** to
review your choice. See [Privacy](docs/PRIVACY.md) for details and deletion
instructions.

## Benchmark

Measured on an **Apple M1 Pro** (10 cores, 16 GB, macOS 26.4.1) on
2026-10-12, Purl commit `4627208`. The machine was busy during the run
(load average 18 to 26), so the speed numbers are on the slow side. Windows:
not measured yet.

**Accuracy** (word error rate, lower is better):

| Test set | Parakeet v3 (Purl) | whisper.cpp base.en (old engine) |
|---|---|---|
| LibriSpeech test-clean, 100 clips, 15 min | 3.2% <!-- update after the TDT fix --> | 2.9% |
| 10 dictation clips, synthetic (read by macOS `say`) | 0.8% | 1.6% |

The dictation clips are synthetic: a computer voice read them, so they're
cleaner than real speech. Treat them as a check that everyday office words
come out right, not as a real-world number.

**Speed** (real-time factor: processing time ÷ audio length, lower is
better; 0.04 means a 10-second clip takes about 0.4 seconds):

| Engine | LibriSpeech, mean | LibriSpeech, p95 | Model load (cold) |
|---|---|---|---|
| Parakeet v3, int8, CPU (Purl) | 0.041 | 0.052 | 1101 ms |
| whisper.cpp base.en, Metal GPU | 0.026 | 0.046 | 81 ms |
| whisper.cpp base.en, CPU only | 0.350 | 0.659 | 68 ms |

**Cleanup time** (on the 10 dictation transcripts):

| Mode | Mean | p95 | Notes |
|---|---|---|---|
| Fast | 0.0031 ms | 0.0037 ms | 10 calls |
| Smart (Qwen3.5 2B) | 910 ms | 983 ms | 30 calls after one warm-up, 0 fell back to Fast; first server start 19.1 s |

Raw results: [`bench/results/2026-10-12-apple-m1-pro.json`](bench/results/2026-10-12-apple-m1-pro.json).
To run it yourself, see [`bench/README.md`](bench/README.md).

## Case study

Purl grew out of an in-house dictation tool for office staff: Mac only,
installed from Terminal with Homebrew and a separate AI app. Purl keeps what
worked, drops the setup, adds Windows and a newer speech model. Read the
whole story in [docs/CASE-STUDY.md](docs/CASE-STUDY.md).

## Credits and licences

| What | By | Licence |
|---|---|---|
| Parakeet v3 speech model (`parakeet-tdt-0.6b-v3`) | NVIDIA | CC-BY-4.0 |
| transcribe-rs | | MIT |
| ONNX Runtime | Microsoft | MIT |
| llama.cpp (`llama-server`) | | MIT |
| Qwen3.5 (Smart cleanup) | Alibaba Cloud | Apache-2.0 |
| Newsreader, Inter, Instrument Serif, Geist and Geist Mono fonts | | SIL Open Font License 1.1 |
| LibriSpeech (benchmark only) | | CC-BY-4.0 |
| whisper.cpp (benchmark baseline only, not in the app) | | MIT |

Inspired by [Handy](https://github.com/cjpais/Handy) and
[OpenWhispr](https://github.com/OpenWhispr/openwhispr).

## Contributing

See [AGENTS.md](AGENTS.md) for tests and project conventions, the
[Cadence checklist](docs/CADENCE.md) for interface checks, and
[Releasing](docs/RELEASING.md) for packaging. Please read
[SECURITY.md](SECURITY.md) before reporting a sensitive issue.

## Licence

MIT. See [LICENSE](LICENSE).
