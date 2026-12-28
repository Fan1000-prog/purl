//! macOS: CGEvent keystrokes, gated by the Accessibility permission.

use super::{TextInjector, Trust};
use crate::inject::InjectError;
use crate::voice_commands::Key;
use std::ffi::{c_char, c_void};
use std::thread::sleep;
use std::time::Duration;

#[link(name = "objc")]
extern "C" {
    fn objc_getClass(name: *const c_char) -> *const c_void;
    fn sel_registerName(name: *const c_char) -> *const c_void;
    fn objc_msgSend();
    fn objc_autoreleasePoolPush() -> *mut c_void;
    fn objc_autoreleasePoolPop(pool: *mut c_void);
}

/// Use the app receiving keys, not the owner of the topmost visible window.
/// NSWorkspace doesn't require reading the user's text or screen contents.
pub fn foreground_target() -> Option<u64> {
    // SAFETY: match the method signatures exactly (object pointers and pid_t).
    // Messaging nil returns zero for these types. The pipeline also calls this
    // from worker threads without an AppKit event loop to drain the pool.
    let pid = unsafe {
        let pool = objc_autoreleasePoolPush();
        let object: unsafe extern "C" fn(*const c_void, *const c_void) -> *const c_void =
            std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
        let integer: unsafe extern "C" fn(*const c_void, *const c_void) -> i32 =
            std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
        let workspace = object(
            objc_getClass(c"NSWorkspace".as_ptr()),
            sel_registerName(c"sharedWorkspace".as_ptr()),
        );
        let app = object(
            workspace,
            sel_registerName(c"frontmostApplication".as_ptr()),
        );
        let pid = integer(app, sel_registerName(c"processIdentifier".as_ptr()));
        objc_autoreleasePoolPop(pool);
        pid
    };
    let pid = u32::try_from(pid).ok()?;
    super::external_target(pid, u64::from(pid))
}

/// kVK_ANSI_V
const KEYCODE_V: u16 = 9;
/// kVK_ANSI_C
const KEYCODE_C: u16 = 8;

/// macOS virtual keycodes for the keys voice commands can press.
fn mac_keycode(k: Key) -> u16 {
    match k {
        Key::Left => 123,
        Key::Right => 124,
        Key::Down => 125,
        Key::Up => 126,
        Key::Return => 36,
        Key::Tab => 48,
    }
}

pub struct MacInjector;

impl TextInjector for MacInjector {
    fn paste(&self) -> Result<(), InjectError> {
        send_keystroke(KEYCODE_V, true)
    }
    fn copy(&self) -> Result<(), InjectError> {
        send_keystroke(KEYCODE_C, true)
    }
    fn send_key(&self, key: Key) -> Result<(), InjectError> {
        send_keystroke(mac_keycode(key), false)
    }
    fn can_inject(&self) -> Trust {
        trust(accessibility_trusted())
    }
    fn request_trust(&self) -> Trust {
        trust(prompt_accessibility())
    }
}

fn trust(granted: bool) -> Trust {
    if granted {
        Trust::Granted
    } else {
        Trust::Denied
    }
}

/// True when this process is trusted for Accessibility (needed for Cmd-V).
fn accessibility_trusted() -> bool {
    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn AXIsProcessTrusted() -> bool;
    }
    unsafe { AXIsProcessTrusted() }
}

/// Like `accessibility_trusted`, but shows the macOS grant dialog when not
/// trusted. The grant is tied to the exact binary, so every dev rebuild
/// silently revokes it — prompting at startup makes that visible.
fn prompt_accessibility() -> bool {
    use std::ffi::c_void;
    use std::ptr;

    #[link(name = "ApplicationServices", kind = "framework")]
    extern "C" {
        fn AXIsProcessTrustedWithOptions(options: *const c_void) -> bool;
        static kAXTrustedCheckOptionPrompt: *const c_void;
    }
    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFDictionaryCreate(
            allocator: *const c_void,
            keys: *const *const c_void,
            values: *const *const c_void,
            num_values: isize,
            key_callbacks: *const c_void,
            value_callbacks: *const c_void,
        ) -> *const c_void;
        fn CFRelease(cf: *const c_void);
        static kCFTypeDictionaryKeyCallBacks: c_void;
        static kCFTypeDictionaryValueCallBacks: c_void;
        static kCFBooleanTrue: *const c_void;
    }

    unsafe {
        let keys = [kAXTrustedCheckOptionPrompt];
        let values = [kCFBooleanTrue];
        let options = CFDictionaryCreate(
            ptr::null(),
            keys.as_ptr(),
            values.as_ptr(),
            1,
            &kCFTypeDictionaryKeyCallBacks as *const c_void,
            &kCFTypeDictionaryValueCallBacks as *const c_void,
        );
        let trusted = AXIsProcessTrustedWithOptions(options);
        if !options.is_null() {
            CFRelease(options);
        }
        trusted
    }
}

fn send_keystroke(keycode: u16, with_command: bool) -> Result<(), InjectError> {
    use core_graphics::event::{CGEvent, CGEventFlags, CGEventTapLocation};
    use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};

    let source = CGEventSource::new(CGEventSourceStateID::CombinedSessionState)
        .map_err(|_| InjectError::KeyEvent)?;
    let down = CGEvent::new_keyboard_event(source.clone(), keycode, true)
        .map_err(|_| InjectError::KeyEvent)?;
    let up =
        CGEvent::new_keyboard_event(source, keycode, false).map_err(|_| InjectError::KeyEvent)?;
    // CombinedSessionState can inherit Command from the preceding paste.
    // A plain Left must move one character, not jump to the start of the line.
    let flags = if with_command {
        CGEventFlags::CGEventFlagCommand
    } else {
        CGEventFlags::empty()
    };
    down.set_flags(flags);
    up.set_flags(flags);

    down.post(CGEventTapLocation::HID);
    sleep(Duration::from_millis(30));
    up.post(CGEventTapLocation::HID);
    Ok(())
}

#[link(name = "AVFoundation", kind = "framework")]
extern "C" {
    static AVMediaTypeAudio: *const c_void;
}

/// Ask asynchronously, before Core Audio tries to initialize the input device.
/// The status poll and the next explicit recording attempt read the decision.
/// Never start recording from the callback after the user has released the key.
pub fn request_mic_access() {
    use block2::RcBlock;
    use objc2::runtime::Bool;

    let completion = RcBlock::new(|_: Bool| {});
    // SAFETY: the class method takes an AVMediaType and a void (^)(BOOL).
    // AVFoundation copies the completion block before this call returns.
    unsafe {
        let class = objc_getClass(c"AVCaptureDevice".as_ptr());
        if class.is_null() {
            return;
        }
        let sel = sel_registerName(c"requestAccessForMediaType:completionHandler:".as_ptr());
        let send: unsafe extern "C" fn(*const c_void, *const c_void, *const c_void, *const c_void) =
            std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
        send(
            class,
            sel,
            AVMediaTypeAudio,
            RcBlock::as_ptr(&completion).cast(),
        );
    }
}

/// `[AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeAudio]` as
/// its raw `AVAuthorizationStatus` (0 notDetermined, 1 restricted, 2 denied,
/// 3 authorized). Reading it never prompts.
pub fn mic_authorization_status() -> isize {
    unsafe {
        let class = objc_getClass(c"AVCaptureDevice".as_ptr());
        if class.is_null() {
            return 0;
        }
        let sel = sel_registerName(c"authorizationStatusForMediaType:".as_ptr());
        // objc_msgSend must be called through the exact prototype of the
        // method it dispatches to.
        let send: unsafe extern "C" fn(*const c_void, *const c_void, *const c_void) -> isize =
            std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
        send(class, sel, AVMediaTypeAudio)
    }
}
