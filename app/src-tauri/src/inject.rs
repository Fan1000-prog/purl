//! Text injection at the cursor: set the clipboard, synthesize the OS paste
//! chord, then restore the previous clipboard. The keystrokes themselves are
//! `platform::TextInjector`'s job; this module owns the clipboard choreography.

use crate::platform::{Destination, TextInjector};
use std::thread::sleep;
use std::time::Duration;

#[derive(Debug, thiserror::Error)]
pub enum InjectError {
    #[error("The destination changed. Select the original app and try again.")]
    TargetChanged,
    #[error("Clipboard changed. Copy your text from Dictation.")]
    ClipboardChanged,
    #[error("clipboard error: {0}")]
    Clipboard(String),
    #[error("failed to synthesize keystroke — is Accessibility permission granted?")]
    #[cfg_attr(windows, allow(dead_code))]
    KeyEvent,
    /// The OS refused the synthesized input (e.g. Windows UIPI blocks input
    /// into an elevated window).
    #[error("{0}")]
    #[cfg_attr(not(windows), allow(dead_code))]
    Synthesis(String),
}

impl InjectError {
    /// True when `inject` failed after putting the text on the clipboard, so
    /// the user can paste it by hand. A clipboard error means it never got
    /// there.
    pub fn left_text_on_clipboard(&self) -> bool {
        // No wildcard: a new variant must decide this for itself.
        match self {
            InjectError::Clipboard(_)
            | InjectError::TargetChanged
            | InjectError::ClipboardChanged => false,
            InjectError::KeyEvent | InjectError::Synthesis(_) => true,
        }
    }
}

/// Put `text` on the clipboard only (fallback mode — no permissions needed).
pub fn copy_to_clipboard(text: &str) -> Result<(), InjectError> {
    let mut cb = arboard::Clipboard::new().map_err(|e| InjectError::Clipboard(e.to_string()))?;
    cb.set_text(text.to_string())
        .map_err(|e| InjectError::Clipboard(e.to_string()))
}

#[cfg(target_os = "macos")]
mod pasteboard;

pub enum Snapshot {
    Text(Option<String>),
    #[cfg(target_os = "macos")]
    Mac(pasteboard::Items),
}

/// The clipboard calls `inject` makes; a seam so tests needn't touch the
/// real clipboard.
trait Clipboard {
    fn snapshot(&mut self) -> Result<Snapshot, InjectError> {
        Ok(Snapshot::Text(self.get_text()))
    }
    fn clear_text(&mut self);
    fn get_text(&mut self) -> Option<String>;
    fn set_text(&mut self, text: &str) -> Result<(), InjectError>;
}

impl Clipboard for arboard::Clipboard {
    #[cfg(target_os = "macos")]
    fn snapshot(&mut self) -> Result<Snapshot, InjectError> {
        pasteboard::Items::read(&objc2_app_kit::NSPasteboard::generalPasteboard())
            .map(Snapshot::Mac)
    }
    fn clear_text(&mut self) {
        let _ = self.clear();
    }
    fn get_text(&mut self) -> Option<String> {
        arboard::Clipboard::get_text(self).ok()
    }
    fn set_text(&mut self, text: &str) -> Result<(), InjectError> {
        arboard::Clipboard::set_text(self, text.to_string())
            .map_err(|e| InjectError::Clipboard(e.to_string()))
    }
}

fn matches_target<T: PartialEq>(expected: Option<T>, current: Option<T>) -> bool {
    expected.is_some() && expected == current
}

pub fn check_target(expected: &Destination) -> Result<(), InjectError> {
    if expected.is_none() {
        return Err(InjectError::TargetChanged);
    }
    let current = crate::platform::foreground_target();
    if matches_target(expected.as_ref(), current.as_ref()) {
        Ok(())
    } else {
        Err(InjectError::TargetChanged)
    }
}

/// A new copy after the paste chord must stop any remaining commands.
/// The chord has already been sent, so a final paste still counts as sent.
#[derive(Debug, PartialEq, Eq)]
pub enum PasteOutcome {
    Sent,
    ClipboardChangedAfterSend,
}

/// Inject `text` at the cursor of the frontmost app via clipboard + the OS
/// paste chord, restoring the previous clipboard contents on macOS and text elsewhere. If the
/// paste keystroke fails, `text` is left on the clipboard so the user can
/// paste it by hand. `InjectError::Clipboard` means `text` never reached the
/// clipboard.
pub fn inject(text: &str, target: &Destination) -> Result<PasteOutcome, InjectError> {
    let mut cb = arboard::Clipboard::new().map_err(|e| InjectError::Clipboard(e.to_string()))?;
    check_target(target)?;
    inject_with(&mut cb, crate::platform::injector(), text, || {
        check_target(target)
    })
}

fn inject_with(
    cb: &mut dyn Clipboard,
    injector: &dyn TextInjector,
    text: &str,
    check: impl FnOnce() -> Result<(), InjectError>,
) -> Result<PasteOutcome, InjectError> {
    let previous = cb.snapshot()?;
    cb.set_text(text)?;
    // Give the pasteboard a beat to settle before the paste keystroke.
    sleep(Duration::from_millis(80));

    if cb.get_text().as_deref() != Some(text) {
        return Err(InjectError::ClipboardChanged);
    }
    // Accessibility lookups can block while the other app responds. A copy
    // made during that wait must cancel both paste and clipboard fallback.
    let focus = check();
    if cb.get_text().as_deref() != Some(text) {
        return Err(InjectError::ClipboardChanged);
    }
    if let Err(e) = focus {
        restore_if_unchanged(cb, &previous, text);
        return Err(e);
    }
    injector.paste()?;

    // Let the target app read the clipboard before restoring it.
    sleep(Duration::from_millis(750));
    if restore_if_unchanged(cb, &previous, text) {
        Ok(PasteOutcome::Sent)
    } else {
        Ok(PasteOutcome::ClipboardChangedAfterSend)
    }
}

fn restore_if_unchanged(cb: &mut dyn Clipboard, previous: &Snapshot, ours: &str) -> bool {
    if cb.get_text().as_deref() != Some(ours) {
        return false;
    }
    match previous {
        Snapshot::Text(Some(prev)) => cb.set_text(prev).is_ok(),
        Snapshot::Text(None) => {
            cb.clear_text();
            true
        }
        #[cfg(target_os = "macos")]
        Snapshot::Mac(items) => items.restore(&objc2_app_kit::NSPasteboard::generalPasteboard()),
    }
}

/// Sentinel written to the clipboard before the synthesized Cmd-C; if it is
/// still there afterwards, nothing was selected in the frontmost app.
const CAPTURE_SENTINEL: &str = "\u{2063}purl-capture\u{2063}";

/// Read the frontmost app's current selection by synthesizing Cmd-C.
/// Returns `(selection, previous_clipboard)`; `selection` is `None` when
/// nothing was copied. On the `None` and error paths the user's original
/// clipboard is already restored; when a selection IS returned the clipboard
/// holds that selection and the caller must restore `previous_clipboard`
/// after pasting the transformed result.
pub fn capture_selection(target: &Destination) -> Result<(Option<String>, Snapshot), InjectError> {
    let mut cb = arboard::Clipboard::new().map_err(|e| InjectError::Clipboard(e.to_string()))?;
    check_target(target)?;
    let previous = cb.snapshot()?;

    cb.set_text(CAPTURE_SENTINEL.to_string())
        .map_err(|e| InjectError::Clipboard(e.to_string()))?;
    sleep(Duration::from_millis(80));

    let focus = check_target(target);
    if cb.get_text().ok().as_deref() != Some(CAPTURE_SENTINEL) {
        return Err(InjectError::ClipboardChanged);
    }
    if let Err(e) = focus.and_then(|_| crate::platform::injector().copy()) {
        restore_if_unchanged(&mut cb, &previous, CAPTURE_SENTINEL);
        return Err(e);
    }
    // Give the frontmost app a beat to service the copy event.
    sleep(Duration::from_millis(180));

    if let Err(e) = check_target(target) {
        restore_if_unchanged(&mut cb, &previous, CAPTURE_SENTINEL);
        return Err(e);
    }
    match cb.get_text() {
        Ok(text) if text != CAPTURE_SENTINEL && !text.trim().is_empty() => {
            Ok((Some(text), previous))
        }
        _ => {
            restore_if_unchanged(&mut cb, &previous, CAPTURE_SENTINEL);
            Ok((None, previous))
        }
    }
}

/// Put `text` back on the clipboard (used to restore what the user had
/// before a transform).
pub fn restore_clipboard(previous: &Snapshot, selection: &str) {
    if let Ok(mut cb) = arboard::Clipboard::new() {
        restore_if_unchanged(&mut cb, previous, selection);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::platform::Trust;
    use crate::voice_commands::Key;

    #[test]
    fn only_the_original_external_target_is_safe() {
        assert!(matches_target(Some((7, 1)), Some((7, 1))));
        assert!(!matches_target(Some((7, 1)), Some((7, 2))));
        assert!(!matches_target(Some((7, 1)), Some((8, 1))));
        assert!(!matches_target(Some(1), Some(2)));
        assert!(!matches_target(Some(1), None));
        assert!(!matches_target::<u64>(None, None));
        assert!(!matches_target(None, Some(1)));
    }

    #[test]
    fn focus_loss_during_settle_aborts_before_paste() {
        let mut cb = FakeClipboard(Some("old".into()));
        let result = inject_with(&mut cb, &FakeInjector { paste_ok: false }, "new", || {
            Err(InjectError::TargetChanged)
        });
        assert!(matches!(result, Err(InjectError::TargetChanged)));
        assert_eq!(cb.0.as_deref(), Some("old"));
    }

    #[test]
    fn restore_preserves_new_copies_and_clears_temporary_text() {
        let mut cb = FakeClipboard(Some("user copy".into()));
        restore_if_unchanged(&mut cb, &Snapshot::Text(Some("old".into())), "ours");
        assert_eq!(cb.0.as_deref(), Some("user copy"));
        restore_if_unchanged(&mut cb, &Snapshot::Text(None), "user copy");
        assert_eq!(cb.0, None);
    }

    struct FakeClipboard(Option<String>);

    impl Clipboard for FakeClipboard {
        fn clear_text(&mut self) {
            self.0 = None;
        }
        fn get_text(&mut self) -> Option<String> {
            self.0.clone()
        }
        fn set_text(&mut self, text: &str) -> Result<(), InjectError> {
            self.0 = Some(text.to_string());
            Ok(())
        }
    }

    struct FakeInjector {
        paste_ok: bool,
    }

    impl TextInjector for FakeInjector {
        fn paste(&self) -> Result<(), InjectError> {
            if self.paste_ok {
                Ok(())
            } else {
                Err(InjectError::Synthesis("blocked".into()))
            }
        }
        fn copy(&self) -> Result<(), InjectError> {
            Ok(())
        }
        fn send_key(&self, _key: Key) -> Result<(), InjectError> {
            Ok(())
        }
        fn can_inject(&self) -> Trust {
            Trust::NotRequired
        }
    }

    #[test]
    fn copy_during_focus_lookup_cancels_paste_even_if_focus_also_changes() {
        use std::cell::RefCell;

        struct SharedClipboard<'a>(&'a RefCell<String>);

        impl Clipboard for SharedClipboard<'_> {
            fn clear_text(&mut self) {
                panic!("must preserve the concurrent copy");
            }
            fn get_text(&mut self) -> Option<String> {
                Some(self.0.borrow().clone())
            }
            fn set_text(&mut self, text: &str) -> Result<(), InjectError> {
                *self.0.borrow_mut() = text.into();
                Ok(())
            }
        }

        for changed in [false, true] {
            let value = RefCell::new(String::from("old"));
            let mut cb = SharedClipboard(&value);
            let result = inject_with(&mut cb, &FakeInjector { paste_ok: false }, "new", || {
                *value.borrow_mut() = "user copy".into();
                if changed {
                    Err(InjectError::TargetChanged)
                } else {
                    Ok(())
                }
            });
            assert!(matches!(result, Err(InjectError::ClipboardChanged)));
            assert_eq!(value.into_inner(), "user copy");
        }
    }

    #[test]
    fn successful_paste_restores_the_old_clipboard() {
        let mut cb = FakeClipboard(Some("old".into()));
        inject_with(&mut cb, &FakeInjector { paste_ok: true }, "new", || Ok(())).unwrap();
        assert_eq!(cb.0.as_deref(), Some("old"));
    }

    #[test]
    fn paste_does_not_overwrite_a_later_copy() {
        struct ChangingClipboard {
            text: String,
            reads: usize,
        }
        impl Clipboard for ChangingClipboard {
            fn clear_text(&mut self) {
                self.text.clear();
            }
            fn get_text(&mut self) -> Option<String> {
                self.reads += 1;
                // Snapshot, two checks around focus validation, then restore.
                if self.reads == 4 {
                    self.text = "later copy".into();
                }
                Some(self.text.clone())
            }
            fn set_text(&mut self, text: &str) -> Result<(), InjectError> {
                self.text = text.into();
                Ok(())
            }
        }
        let mut cb = ChangingClipboard {
            text: "old".into(),
            reads: 0,
        };
        let outcome =
            inject_with(&mut cb, &FakeInjector { paste_ok: true }, "new", || Ok(())).unwrap();
        assert_eq!(outcome, PasteOutcome::ClipboardChangedAfterSend);
        assert_eq!(cb.text, "later copy");
    }

    #[test]
    fn failed_paste_leaves_the_text_on_the_clipboard() {
        let mut cb = FakeClipboard(Some("old".into()));
        let r = inject_with(&mut cb, &FakeInjector { paste_ok: false }, "new", || Ok(()));
        assert!(matches!(r, Err(InjectError::Synthesis(_))));
        assert_eq!(cb.0.as_deref(), Some("new"));
    }

    /// A clipboard that can be read but refuses every write.
    struct ReadOnlyClipboard(Option<String>);

    impl Clipboard for ReadOnlyClipboard {
        fn clear_text(&mut self) {
            panic!("read only");
        }
        fn get_text(&mut self) -> Option<String> {
            self.0.clone()
        }
        fn set_text(&mut self, _: &str) -> Result<(), InjectError> {
            Err(InjectError::Clipboard("busy".into()))
        }
    }

    #[test]
    fn a_clipboard_error_means_the_text_never_got_there() {
        let mut cb = ReadOnlyClipboard(Some("old".into()));
        let r = inject_with(&mut cb, &FakeInjector { paste_ok: true }, "new", || Ok(()));
        assert!(matches!(r, Err(InjectError::Clipboard(_))));
        assert_eq!(cb.0.as_deref(), Some("old"));
    }

    #[test]
    fn only_a_failed_keystroke_leaves_the_text_on_the_clipboard() {
        let mut cb = FakeClipboard(Some("old".into()));
        let pasted = inject_with(&mut cb, &FakeInjector { paste_ok: false }, "new", || Ok(()));
        assert!(pasted.unwrap_err().left_text_on_clipboard());
        assert_eq!(cb.0.as_deref(), Some("new"));

        let mut cb = ReadOnlyClipboard(Some("old".into()));
        let copied = inject_with(&mut cb, &FakeInjector { paste_ok: true }, "new", || Ok(()));
        assert!(!copied.unwrap_err().left_text_on_clipboard());
        assert_eq!(cb.0.as_deref(), Some("old"));

        // macOS's keystroke failure, which the fake injector doesn't raise.
        assert!(InjectError::KeyEvent.left_text_on_clipboard());
    }
}
