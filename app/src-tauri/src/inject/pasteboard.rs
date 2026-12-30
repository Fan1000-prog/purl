//! Materialize each type before clearing the board. Items from the original
//! board can be lazy providers and cannot themselves be written back.
use super::InjectError;
use objc2::{rc::Retained, runtime::ProtocolObject};
use objc2_app_kit::{NSPasteboard, NSPasteboardItem, NSPasteboardWriting};
use objc2_foundation::NSArray;

pub struct Items(Retained<NSArray<ProtocolObject<dyn NSPasteboardWriting>>>);

impl Items {
    pub fn read(board: &NSPasteboard) -> Result<Self, InjectError> {
        let generation = board.changeCount();
        let unavailable = || InjectError::Clipboard("Couldn't preserve clipboard contents".into());
        let items = board.pasteboardItems().ok_or_else(unavailable)?;
        let mut copies = Vec::with_capacity(items.len());
        for item in items.iter() {
            let copy = NSPasteboardItem::new();
            for kind in item.types().iter() {
                let data = item.dataForType(&kind).ok_or_else(unavailable)?;
                if !copy.setData_forType(&data, &kind) {
                    return Err(unavailable());
                }
            }
            copies.push(ProtocolObject::from_retained(copy));
        }
        if generation != board.changeCount() {
            return Err(InjectError::ClipboardChanged);
        }
        Ok(Self(NSArray::from_retained_slice(&copies)))
    }

    pub fn restore(&self, board: &NSPasteboard) -> bool {
        board.clearContents();
        self.0.is_empty() || board.writeObjects(&self.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use objc2_foundation::{NSData, NSString};

    #[test]
    fn preserves_item_order_and_binary_formats_without_touching_general_clipboard() {
        let board = NSPasteboard::pasteboardWithUniqueName();
        board.clearContents();
        let empty = Items::read(&board).unwrap();
        let text = NSString::from_str("public.utf8-plain-text");
        let kind = NSString::from_str("app.purl.binary");
        let first = NSPasteboardItem::new();
        let second = NSPasteboardItem::new();
        let bytes = NSData::with_bytes(&[0, 255, 3]);
        assert!(first.setData_forType(&NSData::with_bytes(b"original"), &text));
        assert!(first.setData_forType(&bytes, &kind));
        assert!(second.setData_forType(&bytes, &kind));
        assert!(board.writeObjects(&NSArray::from_retained_slice(&[
            ProtocolObject::from_retained(first),
            ProtocolObject::from_retained(second)
        ])));
        let saved = Items::read(&board).unwrap();
        board.clearContents();
        assert!(board.setData_forType(Some(&NSData::with_bytes(b"temporary")), &text));
        assert!(saved.restore(&board));
        let restored = board.pasteboardItems().unwrap();
        assert_eq!(restored.len(), 2);
        assert_eq!(
            restored.objectAtIndex(0).dataForType(&text).unwrap(),
            NSData::with_bytes(b"original")
        );
        for item in restored.iter() {
            assert_eq!(item.dataForType(&kind).unwrap(), bytes);
        }
        assert!(empty.restore(&board));
        assert!(board.pasteboardItems().unwrap().is_empty());
    }
}
