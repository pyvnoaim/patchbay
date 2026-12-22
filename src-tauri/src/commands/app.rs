//! The app itself: version, self-update, quitting, and `patchbay://` links.
//!
//! The release notes are the changelog section, and nothing retypes them.
//! `CHANGELOG.md` → release body → `latest.json` notes → the pill's "What's new", and
//! separately the site's `#changelog`, which fetches the releases API on scroll. The
//! notes are *not* covered by the update signature (that covers the archive), so the
//! window escapes them like any other outside text and Rust cuts them at 4000
//! characters - `String::truncate` is bytes and panics mid-codepoint.
//!
//! The update check is ours, not the plugin's JS API, so it needs no capability and the
//! window only ever sees a version string. It runs after the first paint and once a day
//! after that, because this app is left open for weeks. `update_fetch` downloads, which
//! is also where the signature is checked, and *holds* the bundle; nothing on disk
//! changes yet. It goes in at one of two moments:
//!
//! - `quit`, silently, when the swap needs nobody's password (`swaps_quietly`).
//! - `update_restart`, the pill's button, after the window has named what would close.
//!
//! Never at the end of a download. On Windows installing *is* exiting: the plugin starts
//! the installer and calls `process::exit`, which skips `RunEvent::Exit`, so `shut` is
//! also its `on_before_exit` hook or every `ssh -N -L` outlives us and keeps its port.
//! That is why download and install are two steps on every platform.
//!
//! `auto_update` off in `[settings]` turns the quiet download into an Install button.
//! `check_updates` off leaves only the checks someone asks for: "Check for Updates…" in
//! the macOS menu (which only emits `menu:check-update`) and Settings ▸ Updates.
//!
//! The offer is `#uptoast`, a pill rather than a sheet: an update is news, not a
//! question. It is the one floating thing that is *not* in `OVERLAYS()` - putting it
//! there would make `modalOpen()` true and give a one-button pill the keyboard.
//! `update:progress` is a whole percent at a time and the button is the bar; no percent
//! yet means the pulse, which is also the answer for a server with no content-length.
//!
//! A release is urgent when a changelog bullet starts with `Security:`. It changes how
//! loudly the pill speaks and nothing else, since the notes aren't signed.
//!
//! The disk image ejects itself, from `eject_install_image()` at startup: nothing in
//! macOS ejects it when the drag finishes, and the app that came out of it is the only
//! thing that knows it is there. Never when running *from* the image, which is someone
//! trying it before installing.
//!
//! `patchbay://` links come through `tauri-plugin-deep-link`, from Rust only. The
//! scheme is declared once in `tauri.conf.json` and the bundler registers it per
//! platform; on Windows and Linux a link is the argv of a *second* process, which
//! `tauri-plugin-single-instance` (with its `deep-link` feature) hands to the running
//! one. No capability is needed because the window never calls the plugin -
//! `deliver_link` resolves the name and emits `open:link`. macOS has no runtime
//! registration, so testing a link there means a built bundle, never `tauri dev`.

use super::{blocking, load_jacks};
use crate::rdp;
use serde::Serialize;
use tauri::Manager;

#[tauri::command]
pub fn app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

/// One bounce of the Dock icon (a flash of the taskbar button off macOS) while the window is
/// in the background: a session there has something to say. Ours rather than the window
/// API's, so it needs no capability. Nothing happens while patchbay is in front.
#[tauri::command]
pub fn attention(app: tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.request_user_attention(Some(tauri::UserAttentionType::Informational));
    }
}

/// A tick on a Force Touch trackpad, the one macOS gives a guide a dragged thing snaps to:
/// the window asks for it when a drag lines up with something it would land on. A sync
/// command, so it runs on the main thread AppKit wants. Nothing off macOS, and nothing on
/// a Mac without that trackpad: the system decides, and a missed tick is not an error.
#[tauri::command]
pub fn haptic() {
    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::{
            NSHapticFeedbackManager, NSHapticFeedbackPattern, NSHapticFeedbackPerformanceTime,
            NSHapticFeedbackPerformer,
        };
        NSHapticFeedbackManager::defaultPerformer().performFeedbackPattern_performanceTime(
            NSHapticFeedbackPattern::Alignment,
            NSHapticFeedbackPerformanceTime::Now,
        );
    }
}

/// The close button is held by Rust and answered by the window, because only the
/// window knows which tabs are still live. This is the answer. An update already
/// downloaded goes in on the way out; one that fails is offered again next launch.
#[tauri::command]
pub async fn quit(app: tauri::AppHandle) {
    if swaps_quietly() {
        let held = app.state::<Held>().0.lock().unwrap().take();
        if let Some((update, bytes)) = held {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.hide();
            }
            let _ = blocking(move || {
                update
                    .restart_after_install(false)
                    .install(bytes)
                    .map_err(|e| e.to_string())
            })
            .await;
        }
    }
    app.exit(0);
}

/// Everything that would outlive the process.
pub fn shut(app: &tauri::AppHandle) {
    app.state::<rdp::SharedTunnels>().close_all();
    crate::sftp::close_all();
    crate::presence::clear();
}

/// An update downloaded and verified, waiting for a quit or a restart.
/// ponytail: held in memory, some 15 MB, because a file would have to be verified again
/// before it is run. A temp file and a second check if that ever weighs.
#[derive(Default)]
pub struct Held(std::sync::Mutex<Option<(tauri_plugin_updater::Update, Vec<u8>)>>);

/// Whether quitting can put the update in without asking anyone. A .deb wants an
/// administrator's password, and so does an app someone else put in /Applications: a
/// password prompt out of an app that was just closed is one nobody should answer.
fn swaps_quietly() -> bool {
    if cfg!(debug_assertions) || cfg!(target_os = "linux") {
        return false;
    }
    #[cfg(target_os = "macos")]
    {
        // …/patchbay.app/Contents/MacOS/patchbay-app
        let Ok(exe) = std::env::current_exe() else {
            return false;
        };
        let Some(bundle) = exe.ancestors().nth(3) else {
            return false;
        };
        let writable = |p: &std::path::Path| {
            std::process::Command::new("/bin/test")
                .arg("-w")
                .arg(p)
                .status()
                .is_ok_and(|s| s.success())
        };
        writable(bundle) && bundle.parent().is_some_and(writable)
    }
    #[cfg(not(target_os = "macos"))]
    true
}

/// What the update pill offers.
#[derive(Serialize)]
pub struct Offer {
    version: String,
    /// The changelog section for that version. Not covered by the update signature,
    /// so the window escapes it like any outside text.
    notes: Option<String>,
    urgent: bool,
}

/// ponytail: the newest version's notes only, so a security fix two releases back goes
/// unsaid to someone who skipped both. Carry it in latest.json if that happens.
fn urgent(notes: &str) -> bool {
    notes
        .lines()
        .any(|l| l.trim_start().starts_with("- Security:"))
}

async fn newer(app: &tauri::AppHandle) -> Result<Option<tauri_plugin_updater::Update>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let h = app.clone();
    app.updater_builder()
        // Replaces the plugin's own hook, so its cleanup is repeated here.
        .on_before_exit(move || {
            shut(&h);
            h.cleanup_before_exit();
        })
        .build()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())
}

/// The version waiting on the update endpoint, or `None` when this is the latest.
#[tauri::command]
pub async fn update_check(app: tauri::AppHandle) -> Result<Option<Offer>, String> {
    Ok(newer(&app).await?.map(|u| Offer {
        version: u.version,
        urgent: u.body.as_deref().is_some_and(urgent),
        // Characters, not bytes: `String::truncate` panics mid-codepoint.
        notes: u.body.map(|b| b.chars().take(4000).collect()),
    }))
}

/// Download the update, check it against the public key in `tauri.conf.json` and hold it.
/// Answers whether quitting will install it. Progress is emitted one whole percent at a
/// time; a server with no content-length sends none.
#[tauri::command]
pub async fn update_fetch(app: tauri::AppHandle) -> Result<bool, String> {
    use tauri::Emitter;
    let update = newer(&app)
        .await?
        .ok_or("that update is no longer offered")?;
    let feed = app.clone();
    let (mut got, mut last) = (0u64, 0u8);
    let bytes = update
        .download(
            move |chunk, total| {
                got += chunk as u64;
                let Some(total) = total.filter(|t| *t > 0) else {
                    return;
                };
                let pct = (got * 100 / total).min(100) as u8;
                if pct != last {
                    last = pct;
                    let _ = feed.emit("update:progress", pct);
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    *app.state::<Held>().0.lock().unwrap() = Some((update, bytes));
    Ok(swaps_quietly())
}

/// Install what is held and start again. Takes every live session with it, so the window
/// asks first. A failed install keeps the update, to be tried again.
#[tauri::command]
pub async fn update_restart(app: tauri::AppHandle) -> Result<(), String> {
    let (update, bytes) = app
        .state::<Held>()
        .0
        .lock()
        .unwrap()
        .clone()
        .ok_or("no update has been downloaded")?;
    // Off the main thread: macOS may ask for a password, and that prompt runs there.
    blocking(move || update.install(bytes).map_err(|e| e.to_string())).await?;
    app.request_restart();
    Ok(())
}

/// A link that arrived before the window was listening. macOS launches the app to
/// deliver one, so on a cold start the first link lands while `boot.js` is still
/// loading, and `take_link` is how the window asks for it once it is.
#[derive(Default)]
pub struct PendingLink(std::sync::Mutex<Option<String>>);

#[tauri::command]
pub fn take_link(pending: tauri::State<'_, PendingLink>) -> Option<String> {
    pending.0.lock().unwrap().take()
}

/// Act on a `patchbay://` link: hold it for `take_link` and emit it for a window that
/// is already up. A link carries a device *name*, matched against the config exactly,
/// never an address; a name that isn't here is refused rather than guessed at.
pub fn deliver_link(handle: &tauri::AppHandle, urls: &[tauri::Url]) {
    use tauri::Emitter;
    let Some(name) = urls.iter().find_map(|u| link_target(u.as_str())) else {
        return;
    };
    *handle.state::<PendingLink>().0.lock().unwrap() = Some(name.clone());
    let _ = handle.emit("open:link", name);
}

/// The exact name, never `resolve`'s substring match: a link in an alert is acted on
/// unread, and `patchbay://db` quietly opening `db-prod` is the wrong box.
fn link_target(url: &str) -> Option<String> {
    let name = link_name(url)?;
    load_jacks().ok()?.contains_key(&name).then_some(name)
}

/// The name a link carries: the first path segment, and only if it can't be shaped
/// like `user@host:22`.
fn link_name(url: &str) -> Option<String> {
    let rest = url.strip_prefix("patchbay://")?.trim_end_matches('/');
    let name = percent_decode(rest.split(['/', '?', '#']).next()?);
    let ok = !name.is_empty()
        && !name.contains(['@', ':', ' ', '\\', '/'])
        && !name.chars().any(char::is_control);
    ok.then_some(name)
}

/// Bytes first, one decode at the end: `%C3%A9` is one letter, not two.
fn percent_decode(s: &str) -> String {
    let mut out: Vec<u8> = Vec::with_capacity(s.len());
    let mut it = s.bytes().enumerate();
    while let Some((i, b)) = it.next() {
        if b == b'%' && s.len() > i + 2 {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                it.next();
                it.next();
                continue;
            }
        }
        out.push(b);
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Eject the disk image the app was dragged out of. Nothing in macOS does it when the
/// drag finishes. Never while running *from* the image: that is someone trying the app
/// before installing it. `spawn`, not `status`: a volume Finder still has open simply
/// stays mounted, and that is not a startup's problem to report.
#[cfg(target_os = "macos")]
pub fn eject_install_image() {
    let volume = std::path::Path::new("/Volumes/patchbay");
    let ours = volume.join("patchbay.app").is_dir();
    let running_from_it = std::env::current_exe()
        .map(|p| p.starts_with(volume))
        .unwrap_or(true);
    if ours && !running_from_it {
        let _ = std::process::Command::new("/usr/bin/hdiutil")
            .args(["detach", "/Volumes/patchbay", "-quiet"])
            .spawn();
    }
}

#[cfg(test)]
mod tests {
    use super::{link_name, urgent};

    #[test]
    fn only_a_security_bullet_makes_an_update_urgent() {
        assert!(urgent(
            "- Faster.\n- Security: a link could pass an option to ssh."
        ));
        assert!(!urgent(
            "- Security keys work in more places.\n- Not Security: this."
        ));
    }

    /// A link is the one way into the app a web page can reach, so it may carry a
    /// device name and nothing that could dial a stranger's box.
    #[test]
    fn a_link_carries_a_device_name_and_never_a_login() {
        assert_eq!(link_name("patchbay://web-01").as_deref(), Some("web-01"));
        assert_eq!(link_name("patchbay://web-01/").as_deref(), Some("web-01"));
        assert_eq!(
            link_name("patchbay://db/etc/passwd?x=1").as_deref(),
            Some("db")
        );
        assert_eq!(link_name("patchbay://a%2Db").as_deref(), Some("a-b"));
        assert_eq!(link_name("patchbay://caf%C3%A9").as_deref(), Some("café"));
        assert_eq!(
            link_name("patchbay://web.example").as_deref(),
            Some("web.example")
        );

        for bad in [
            "patchbay://root@evil.example",
            "patchbay://10.0.0.1:22",
            "patchbay://",
            "patchbay://a b",
            "https://evil.example",
            "file:///etc/passwd",
        ] {
            assert_eq!(link_name(bad), None, "{bad:?} should carry no name");
        }
    }
}
