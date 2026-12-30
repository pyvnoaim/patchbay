//! What a web tab's page asks of its browser and wry leaves unanswered on macOS. Windows
//! and Linux have a browser's own answers to all of it.
//!
//! `alert`, `confirm` and `prompt` are the UI delegate's to show, and wry's shows none:
//! WebKit then answers for the user, so a device's "really delete?" is a No nobody saw
//! and the button looks dead. And wry downloads only what WebKit can't display, where a
//! server that says `Content-Disposition: attachment` means it whatever the type is: a
//! config backup in plain text replaced the page instead.
//!
//! Both are methods put on wry's own delegate classes at runtime, since wry has no hook
//! for either and a delegate of ours would lose the rest of what its own does.
//! ponytail: a popup the page opened has no UI delegate from wry, so its dialogs still go
//! unanswered; give it one if a device ever asks there.

use block2::{Block, RcBlock};
use objc2::rc::Retained;
use objc2::runtime::{AnyClass, AnyObject, Bool, Imp, Sel};
use objc2::{msg_send, sel, MainThreadMarker};
use objc2_app_kit::{
    NSAlert, NSAlertFirstButtonReturn, NSControlStateValueOn, NSModalResponse, NSTextField,
};
use objc2_foundation::{NSPoint, NSRect, NSSize, NSString};
use objc2_web_kit::WKWebView;
use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::OnceLock;
use std::time::{Duration, Instant};

/// Answer for this tab's page. On the main thread, with a live `WKWebView`.
pub fn hook(view: *mut std::ffi::c_void) {
    let Some(view) = (unsafe { Retained::retain(view.cast::<WKWebView>()) }) else {
        return;
    };
    // A new view can sit where a closed one did.
    ASKED.with_borrow_mut(|a| a.remove(&key(&view)));
    unsafe {
        let ui: Option<Retained<AnyObject>> = msg_send![&*view, UIDelegate];
        if let Some(ui) = ui {
            add_dialogs(ui.class());
            // WebKit looks at what a delegate can do once, as it is set.
            let _: () = msg_send![&*view, setUIDelegate: None::<&AnyObject>];
            let _: () = msg_send![&*view, setUIDelegate: &*ui];
        }
        let nav: Option<Retained<AnyObject>> = msg_send![&*view, navigationDelegate];
        if let Some(nav) = nav {
            RESPONSE.get_or_init(|| {
                nav.class()
                    .instance_method(
                        sel!(webView:decidePolicyForNavigationResponse:decisionHandler:),
                    )
                    .map(|m| m.set_implementation(std::mem::transmute::<Decide, Imp>(decide)))
            });
        }
    }
}

type Decide = extern "C-unwind" fn(&AnyObject, Sel, &WKWebView, &AnyObject, &Block<dyn Fn(isize)>);

/// wry's own answer to a response, for everything that isn't an attachment.
static RESPONSE: OnceLock<Option<Imp>> = OnceLock::new();

/// `WKNavigationResponsePolicyDownload`.
const DOWNLOAD: isize = 2;

extern "C-unwind" fn decide(
    this: &AnyObject,
    cmd: Sel,
    view: &WKWebView,
    answer: &AnyObject,
    done: &Block<dyn Fn(isize)>,
) {
    let attached = unsafe {
        let response: Retained<AnyObject> = msg_send![answer, response];
        let http: Bool = msg_send![&*response, respondsToSelector: sel!(valueForHTTPHeaderField:)];
        http.as_bool() && {
            let name = NSString::from_str("Content-Disposition");
            let how: Option<Retained<NSString>> =
                msg_send![&*response, valueForHTTPHeaderField: &*name];
            how.is_some_and(|h| is_attachment(&h.to_string()))
        }
    };
    if attached {
        return done.call((DOWNLOAD,));
    }
    if let Some(Some(wry)) = RESPONSE.get() {
        let wry = unsafe { std::mem::transmute::<Imp, Decide>(*wry) };
        wry(this, cmd, view, answer, done);
    }
}

fn is_attachment(disposition: &str) -> bool {
    let kind = disposition.split(';').next().unwrap_or_default();
    kind.trim().eq_ignore_ascii_case("attachment")
}

/// Once per class; the runtime refuses a method that is already there.
unsafe fn add_dialogs(class: &AnyClass) {
    let class = std::ptr::from_ref(class).cast_mut();
    let add = |name: Sel, imp: Imp, types: &std::ffi::CStr| {
        objc2::ffi::class_addMethod(class, name, imp, types.as_ptr());
    };
    type Alert =
        extern "C-unwind" fn(&AnyObject, Sel, &WKWebView, &NSString, &AnyObject, &Block<dyn Fn()>);
    type Confirm = extern "C-unwind" fn(
        &AnyObject,
        Sel,
        &WKWebView,
        &NSString,
        &AnyObject,
        &Block<dyn Fn(Bool)>,
    );
    type Prompt = extern "C-unwind" fn(
        &AnyObject,
        Sel,
        &WKWebView,
        &NSString,
        Option<&NSString>,
        &AnyObject,
        &Block<dyn Fn(*const NSString)>,
    );
    add(
        sel!(webView:runJavaScriptAlertPanelWithMessage:initiatedByFrame:completionHandler:),
        std::mem::transmute::<Alert, Imp>(alert),
        c"v@:@@@@?",
    );
    add(
        sel!(webView:runJavaScriptConfirmPanelWithMessage:initiatedByFrame:completionHandler:),
        std::mem::transmute::<Confirm, Imp>(confirm),
        c"v@:@@@@?",
    );
    add(
        sel!(webView:runJavaScriptTextInputPanelWithPrompt:defaultText:initiatedByFrame:completionHandler:),
        std::mem::transmute::<Prompt, Imp>(prompt),
        c"v@:@@@@@?",
    );
}

extern "C-unwind" fn alert(
    _: &AnyObject,
    _: Sel,
    view: &WKWebView,
    text: &NSString,
    frame: &AnyObject,
    done: &Block<dyn Fn()>,
) {
    let done = done.copy();
    ask(view, frame, text, Kind::Alert, move |_| done.call(()));
}

extern "C-unwind" fn confirm(
    _: &AnyObject,
    _: Sel,
    view: &WKWebView,
    text: &NSString,
    frame: &AnyObject,
    done: &Block<dyn Fn(Bool)>,
) {
    let done = done.copy();
    ask(view, frame, text, Kind::Confirm, move |yes| {
        done.call((Bool::new(yes.is_some()),))
    });
}

extern "C-unwind" fn prompt(
    _: &AnyObject,
    _: Sel,
    view: &WKWebView,
    text: &NSString,
    first: Option<&NSString>,
    frame: &AnyObject,
    done: &Block<dyn Fn(*const NSString)>,
) {
    let done = done.copy();
    let first = first.map(ToString::to_string).unwrap_or_default();
    ask(view, frame, text, Kind::Prompt(first), move |typed| {
        done.call((typed
            .as_deref()
            .map_or(std::ptr::null(), std::ptr::from_ref),))
    });
}

enum Kind {
    Alert,
    Confirm,
    Prompt(String),
}

thread_local! {
    /// When each view last asked, and whether it was told to stop.
    static ASKED: RefCell<HashMap<usize, (Instant, bool)>> = RefCell::default();
}

fn key(view: &WKWebView) -> usize {
    std::ptr::from_ref(view) as usize
}

/// A sheet on the window, answered with what was typed (empty but for a prompt) or `None`
/// for Cancel. WebKit ends the app over a question never answered, so every way out calls
/// `done`. It names the host that is asking: the words are a device's, not ours.
fn ask(
    view: &WKWebView,
    frame: &AnyObject,
    text: &NSString,
    kind: Kind,
    done: impl Fn(Option<Retained<NSString>>) + 'static,
) {
    let id = key(view);
    let now = Instant::now();
    let before = ASKED.with_borrow_mut(|a| {
        let before = a.get(&id).copied();
        a.insert(id, (now, before.is_some_and(|b| b.1)));
        before
    });
    let (Some(mtm), Some(window)) = (MainThreadMarker::new(), view.window()) else {
        return done(None);
    };
    if before.is_some_and(|b| b.1) {
        return done(None);
    }

    let host: Retained<NSString> = unsafe {
        let origin: Retained<AnyObject> = msg_send![frame, securityOrigin];
        msg_send![&*origin, host]
    };
    let sheet = NSAlert::new(mtm);
    sheet.setMessageText(&NSString::from_str(&match host.to_string() {
        h if h.is_empty() => "This page says".to_string(),
        h => format!("{h} says"),
    }));
    let said: String = text.to_string().chars().take(2000).collect();
    sheet.setInformativeText(&NSString::from_str(&said));
    sheet.addButtonWithTitle(&NSString::from_str("OK"));
    if !matches!(kind, Kind::Alert) {
        sheet.addButtonWithTitle(&NSString::from_str("Cancel"));
    }
    let field = match kind {
        Kind::Prompt(first) => {
            let f = NSTextField::textFieldWithString(&NSString::from_str(&first), mtm);
            f.setFrame(NSRect::new(
                NSPoint::new(0.0, 0.0),
                NSSize::new(230.0, 24.0),
            ));
            sheet.setAccessoryView(Some(&f));
            Some(f)
        }
        _ => None,
    };
    // A page asking in a loop holds the whole window, its own close button included.
    let again = before.is_some_and(|b| now.duration_since(b.0) < Duration::from_secs(10));
    if again {
        sheet.setShowsSuppressionButton(true);
        if let Some(b) = sheet.suppressionButton() {
            b.setTitle(&NSString::from_str("Don't let this tab ask again"));
        }
    }

    let asked = sheet.clone();
    let answered = RcBlock::new(move |pressed: NSModalResponse| {
        let stop = again
            && asked
                .suppressionButton()
                .is_some_and(|b| b.state() == NSControlStateValueOn);
        ASKED.with_borrow_mut(|a| a.insert(id, (Instant::now(), stop)));
        done((pressed == NSAlertFirstButtonReturn).then(|| {
            field
                .as_ref()
                .map_or_else(NSString::new, |f| f.stringValue())
        }));
    });
    sheet.beginSheetModalForWindow_completionHandler(&window, Some(&answered));
}

#[cfg(test)]
mod tests {
    use super::is_attachment;

    #[test]
    fn an_attachment_is_told_from_a_page() {
        assert!(is_attachment("attachment; filename=\"config.xml\""));
        assert!(is_attachment(" Attachment"));
        assert!(!is_attachment("inline; filename=\"attachment.txt\""));
        assert!(!is_attachment(""));
    }
}
