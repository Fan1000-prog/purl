// What Purl tells people about reading the field it pasted into.
//
// The window must match the correction watch in src-tauri/src/lib.rs:
// WATCH_MAX_POLLS (150) × WATCH_POLL (600 ms) = up to 90 s, ending sooner
// once edits settle (WATCH_SETTLED_POLLS × WATCH_POLL = 12 s quiet). Change
// them together. Every place the app states the window is built from here
// (setup, Settings → Learn corrections, the what's-new card), so index.html
// holds no copy. Understating what is read would be a consent defect.

const UP_TO = "up to 90 seconds";
const SOONER = "(less once you stop editing)";

export const FIELD_READING_WINDOW = `for ${UP_TO} after pasting ${SOONER}`;

/** Settings → Learn corrections help text. */
export const LEARN_CORRECTIONS_HELP =
  `When enabled, Purl reads the pasted field ${FIELD_READING_WINDOW}. ` +
  "Corrections and nearby words stay on this Mac. Purl skips fields marked as passwords.";

export const WHATS_NEW_LEARNING = {
  lead: "Learn corrections is optional.",
  body:
    ` When enabled, Purl reads the pasted field ${FIELD_READING_WINDOW} to notice your edits. ` +
    "Review your choice in Settings → Learn corrections.",
};

export const FIELD_READING_DISCLOSURE =
  `If you enable Learn corrections in Settings, Purl can read that text field ${FIELD_READING_WINDOW}. ` +
  "Purl skips fields marked as passwords.";
