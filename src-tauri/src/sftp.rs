//! Files, by handing them to `/usr/bin/sftp`: stateless batch runs that share one ssh
//! connection through multiplexing, so only the first one authenticates.
//!
//! The session is shared through `ControlMaster` because a fresh handshake per
//! directory listing makes browsing feel broken. `sftp` takes `-P` for the port where
//! ssh takes `-p`, and its batch language is line-based - so a path with a newline or a
//! quote in it is refused, the same way a `.rdp` refuses one. The writes (`edit`) are
//! one batch line each behind a verb matched exactly; there is no recursive remove, so
//! a folder with anything in it is refused rather than emptied. "Edit here" is a
//! download, the text editor and one `notify` watcher over the copies' folders
//! (`Edits` in `commands/files.rs`) - the far end knows nothing about a file being
//! open, so a save is the only signal there is. The *folder* is watched, not the file:
//! editors save by rename, and a watch on the file follows the old inode into the bin.
//! The mtime is still compared, because one save is several events.

use crate::patchbay;
use serde::Serialize;
use std::io::Write as _;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;

/// For listings only. A transfer takes as long as the file is big, so it relies on
/// ssh's keepalive from `mux` instead.
const TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Serialize, PartialEq)]
pub struct Entry {
    pub name: String,
    pub dir: bool,
    /// A symlink's own line doesn't say what it leads to; only following it does.
    pub link: bool,
    pub size: u64,
    /// As the server printed it; reformatting another locale's date gets it wrong.
    pub modified: String,
}

/// One control socket per jack. A stale one is harmless: ssh only reuses a socket a
/// live master still answers on. The name is hashed to a fixed length: a socket path
/// caps at 104 bytes on macOS, `$TMPDIR` there is already ~50, and ssh adds 17 more
/// while it sets the socket up - a long device name made every session exit 255.
pub fn control_path(name: &str) -> PathBuf {
    use std::hash::{Hash, Hasher};
    let mut h = std::hash::DefaultHasher::new();
    name.hash(&mut h);
    private_dir().join(format!("pb-{}-{:016x}", std::process::id(), h.finish()))
}

/// `$XDG_RUNTIME_DIR` first: Linux's temp dir is the shared `/tmp`, where another user
/// could put a socket at a predictable name before ours and have ssh talk to it, or own
/// the folder a server's file is edited in. Elsewhere the temp dir is the user's own.
/// ponytail: a Linux without systemd may not set it and gets `/tmp`; a 0700 folder of our
/// own there if someone shares such a machine.
fn private_dir() -> PathBuf {
    std::env::var_os("XDG_RUNTIME_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
}

/// Called on exit: a master with `ControlPersist` has no parent to hang up on and would
/// hold its connection, and any forward on it, for another minute. Every socket this
/// process made carries its pid, so the folder is the list.
#[cfg(not(windows))]
pub fn close_all() {
    let dir = control_path("");
    let mine = format!("pb-{}-", std::process::id());
    let Some(entries) = dir.parent().and_then(|d| std::fs::read_dir(d).ok()) else {
        return;
    };
    let asked: Vec<_> = entries
        .filter_map(|e| e.ok())
        .filter(|e| e.file_name().to_string_lossy().starts_with(&mine))
        .filter_map(|e| {
            // The host is never dialled: `-O` only talks to the socket.
            Command::new("ssh")
                .args(["-O", "exit", "-o"])
                .arg(format!("ControlPath={}", e.path().display()))
                .arg("patchbay")
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .ok()
        })
        .collect();
    for mut child in asked {
        let _ = child.wait();
    }
}

#[cfg(windows)]
pub fn close_all() {}

/// A jack's name as one path segment; it comes from a file someone else may have written.
fn safe_name(name: &str) -> String {
    name.chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect()
}

/// Where a file opened for editing lives. One folder per remote path: two `site.conf` on
/// one device shared a copy once, and a save of the first went up over the second. Per
/// run too, so a copy whose last save never arrived is not replaced after a restart.
pub fn edit_dir(name: &str, remote: &str) -> PathBuf {
    use std::hash::{Hash, Hasher};
    let mut h = std::hash::DefaultHasher::new();
    (std::process::id(), name, remote).hash(&mut h);
    private_dir()
        .join("patchbay-edit")
        .join(format!("{}-{:016x}", safe_name(name), h.finish()))
}

/// ssh's argv as sftp wants it: the port is `-P` not `-p`, every option must come before
/// the destination (so `-b -` goes in here, not appended), and forwards are dropped
/// because re-binding a port a live session holds only produces an error.
fn sftp_args(ssh: Vec<String>, socket: &Path) -> Vec<String> {
    let mut out: Vec<String> = Vec::with_capacity(ssh.len() + 8);
    let mut it = ssh.into_iter();
    while let Some(a) = it.next() {
        match a.as_str() {
            "-p" => {
                out.push("-P".into());
                out.extend(it.next());
            }
            f if patchbay::FORWARD_FLAGS.contains(&f) => {
                it.next();
            }
            _ => out.push(a),
        }
    }
    let dest = out.pop();
    // The batch is on stdin and stops at the first failure.
    let batch = ["-b".to_string(), "-".into()];
    mux(socket)
        .into_iter()
        .chain(batch)
        .chain(out)
        .chain(dest)
        .collect()
}

/// The options that share one ssh connection. `pty.rs` puts the same ones on a terminal
/// session, so a shell authenticates and the file browser rides it. Win32-OpenSSH has
/// no multiplexing, so only the keepalives go on Windows.
/// `ControlPersist` is what lets the file browser outlive the shell it rode in on, and
/// `close_all` is what stops it outliving the window.
pub fn mux(socket: &Path) -> Vec<String> {
    let _ = socket;
    let mut opts = vec![
        // How a transfer notices a dead host: a minute of silence, not a wall clock.
        "-o".to_string(),
        "ServerAliveInterval=15".into(),
        "-o".into(),
        "ServerAliveCountMax=4".into(),
    ];
    #[cfg(not(windows))]
    opts.extend([
        "-o".to_string(),
        "ControlMaster=auto".into(),
        "-o".into(),
        format!("ControlPath={}", socket.display()),
        "-o".into(),
        "ControlPersist=60".into(),
    ]);
    opts
}

/// A local path for the batch line. `\` is sftp's escape character inside quotes, so
/// a Windows path is rewritten with `/`, which Windows accepts.
fn local_arg(p: &Path) -> Result<String, String> {
    let text = p
        .to_str()
        .ok_or("that path isn't text sftp can be given")?
        .replace('\\', "/");
    safe_path(&text)?;
    Ok(text)
}

fn args_for(name: &str) -> Result<Vec<String>, String> {
    let jacks = crate::commands::load_jacks()?;
    let resolved = patchbay::resolve(name, &jacks)?;
    let ssh = patchbay::ssh_args(&resolved, &jacks)?;
    Ok(sftp_args(ssh, &control_path(&resolved)))
}

/// The child's stdout and stderr, read while it runs: a pipe holds 64 KB, and a folder of
/// a thousand files filled it and left sftp waiting for a reader that waited for it.
fn collect(
    mut child: std::process::Child,
    name: &str,
    deadline: Option<Duration>,
) -> Result<std::process::Output, String> {
    use std::io::Read;
    fn drain(from: Option<impl Read + Send + 'static>) -> std::thread::JoinHandle<Vec<u8>> {
        std::thread::spawn(move || {
            let mut all = Vec::new();
            if let Some(mut f) = from {
                let _ = f.read_to_end(&mut all);
            }
            all
        })
    }
    let (out, err) = (drain(child.stdout.take()), drain(child.stderr.take()));
    let started = std::time::Instant::now();
    let status = loop {
        match child.try_wait().map_err(|e| e.to_string())? {
            Some(status) => break status,
            None if deadline.is_some_and(|d| started.elapsed() >= d) => {
                let _ = child.kill();
                let _ = child.wait();
                let secs = deadline.unwrap_or_default().as_secs();
                return Err(format!("{name} stopped answering after {secs}s"));
            }
            None => std::thread::sleep(Duration::from_millis(30)),
        }
    };
    Ok(std::process::Output {
        status,
        stdout: out.join().unwrap_or_default(),
        stderr: err.join().unwrap_or_default(),
    })
}

/// ssh turning the sign-in down names the methods it tried in brackets. A bare
/// "Permission denied" is the far end's answer about one file.
fn signed_out(err: &str) -> bool {
    err.contains("Permission denied (")
}

/// Run a batch of sftp commands and return stdout and stderr. A transfer passes no deadline and
/// leans on ssh's keepalive, or a large download would be killed halfway.
fn batch(name: &str, script: &str, deadline: Option<Duration>) -> Result<(String, String), String> {
    let mut cmd = Command::new("sftp");
    // Outside UTF-8 sftp prints `größe` as `gr\303\266...`, a name nothing can be asked for
    // by, and an app opened from Finder has no locale at all.
    #[cfg(not(windows))]
    cmd.env_remove("LC_ALL").env(
        "LC_CTYPE",
        match cfg!(target_os = "macos") {
            true => "UTF-8",
            false => "C.UTF-8",
        },
    );
    let mut child = cmd
        .args(args_for(name)?)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("could not run sftp: {e}"))?;

    child
        .stdin
        .take()
        .ok_or("sftp took no input")?
        .write_all(script.as_bytes())
        .map_err(|e| e.to_string())?;

    let out = collect(child, name, deadline)?;
    let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
    if out.status.success() {
        return Ok((String::from_utf8_lossy(&out.stdout).into_owned(), err));
    }
    if err.is_empty() {
        return Err(format!("sftp failed ({})", out.status));
    }
    // A batch has no terminal to type a password into; a terminal session to the same
    // device leaves behind a connection this can share, except on Windows.
    if !signed_out(&err) {
        return Err(err);
    }
    #[cfg(not(windows))]
    let hint =
        format!("connect a terminal to {name} first, and the file browser will use that session");
    #[cfg(windows)]
    let hint = format!("{name} wants a password, and sftp has no terminal to ask in - this one needs a key or your agent");
    Err(format!("{err}\n\nno key would do - {hint}"))
}

/// One `ls -l` line into an entry. The format is the server's, so anything unreadable
/// is skipped rather than guessed at.
pub fn parse_line(line: &str) -> Option<Entry> {
    let f: Vec<&str> = line.split_whitespace().collect();
    // mode links owner group size month day time name: nine fields at least.
    if f.len() < 9 || f[0].len() < 10 {
        return None;
    }
    // The name is everything from the ninth field on. Walked to, not searched for:
    // `line.find` would hit the owner column for a file called `root`.
    let mut rest = line.trim_start();
    for _ in 0..8 {
        rest = rest.split_once(char::is_whitespace)?.1.trim_start();
    }
    // A symlink prints as `name -> target`.
    let name = match f[0].starts_with('l') {
        true => rest.split(" -> ").next()?.trim_end(),
        false => rest.trim_end(),
    }
    .to_string();
    // The far end wrote this and every caller appends it to a directory, so a slash
    // or `..` would walk out of that directory, and out of ~/Downloads on the way back.
    if name.is_empty() || name == "." || name == ".." || name.contains('/') {
        return None;
    }
    Some(Entry {
        dir: f[0].starts_with('d'),
        link: f[0].starts_with('l'),
        size: f[4].parse().unwrap_or(0),
        modified: format!("{} {} {}", f[5], f[6], f[7]),
        name,
    })
}

/// A path fit for a batch line, local or remote. The batch language is line-based and
/// quotes with `"`, so a newline or quote would start another command. Refused, not
/// escaped, like a newline in a `.rdp`.
fn safe_path(path: &str) -> Result<&str, String> {
    match path.contains(['\n', '\r', '"', '\\', '\0']) {
        true => Err(format!(
            "\"{path}\" has a character sftp can't be given safely"
        )),
        false => Ok(path),
    }
}

/// The path comes from the server's `pwd`, not from appending to the one sent: only
/// the server can resolve `..` and symlinks.
#[derive(Debug, Serialize, PartialEq)]
pub struct Listing {
    pub path: String,
    pub entries: Vec<Entry>,
    /// The far end wouldn't let it be read. sftp calls that a success and lists nothing.
    pub denied: bool,
}

pub fn ls(name: &str, path: &str) -> Result<Listing, String> {
    let dir = safe_path(path)?;
    let (out, err) = batch(name, &format!("cd \"{dir}\"\npwd\nls -la\n"), Some(TIMEOUT))?;
    Ok(Listing {
        denied: err.contains("Permission denied"),
        ..parse_listing(&out, dir)
    })
}

fn parse_listing(out: &str, asked_for: &str) -> Listing {
    let path = out
        .lines()
        .find_map(|l| l.trim().strip_prefix("Remote working directory: "))
        .map_or_else(|| asked_for.to_string(), |p| p.trim().to_string());
    Listing {
        path,
        entries: out.lines().filter_map(parse_line).collect(),
        denied: false,
    }
}

/// Whether a shared connection is already up. The control socket exists only once ssh
/// has authenticated, so this asks nothing of the far end.
pub fn ready(name: &str) -> Result<bool, String> {
    let jacks = crate::commands::load_jacks()?;
    let resolved = patchbay::resolve(name, &jacks)?;
    Ok(control_path(&resolved).exists())
}

pub fn downloads() -> PathBuf {
    dirs::download_dir().unwrap_or_else(|| dirs::home_dir().unwrap_or_default().join("Downloads"))
}

/// Names a running download has taken but may not have created yet.
static TAKEN: Mutex<Vec<PathBuf>> = Mutex::new(Vec::new());

/// `leaf` in `into`, or `leaf (1)` when something is there already. Held in `TAKEN` until
/// the caller lets it go.
fn free_name(into: &Path, leaf: &str) -> PathBuf {
    let mut taken = TAKEN.lock().unwrap();
    // `.bashrc` is all name.
    let (stem, ext) = match leaf.rfind('.') {
        Some(at) if at > 0 => leaf.split_at(at),
        _ => (leaf, ""),
    };
    let free = std::iter::once(leaf.to_string())
        .chain((1..).map(|n| format!("{stem} ({n}){ext}")))
        .map(|n| into.join(n))
        // Not `exists()`, which calls a link to nowhere free.
        .find(|p| std::fs::symlink_metadata(p).is_err() && !taken.contains(p))
        .unwrap_or_else(|| into.join(leaf));
    taken.push(free.clone());
    free
}

/// Download a file, or a folder with `recurse` (sftp's own `get -r`), under a name nothing
/// has yet: what is already there is never written to, and never what a failure removes.
pub fn get(name: &str, remote: &str, into: &Path, recurse: bool) -> Result<PathBuf, String> {
    let from = safe_path(remote)?;
    let leaf = from
        .rsplit('/')
        .next()
        .filter(|s| !s.is_empty())
        .ok_or("no file name in that path")?;
    // This decides what gets created, and on failure removed, inside the download
    // folder. `..` would be its parent, and on Windows `C:x` is another drive.
    if leaf == "." || leaf == ".." || (cfg!(windows) && leaf.contains(':')) {
        return Err(format!("\"{remote}\" doesn't name a file"));
    }
    std::fs::create_dir_all(into).map_err(|e| format!("{}: {e}", into.display()))?;
    // Before a name is taken, so nothing below can leave without giving it back.
    local_arg(&into.join(leaf))?;
    let to = free_name(into, leaf);
    let dest = to.display().to_string().replace('\\', "/");
    // A failed transfer leaves a partial file that looks like a download that worked.
    let flag = if recurse { " -r" } else { "" };
    let got = batch(name, &format!("get{flag} \"{from}\" \"{dest}\"\n"), None).inspect_err(|_| {
        let _ = match recurse {
            true => std::fs::remove_dir_all(&to),
            false => std::fs::remove_file(&to),
        };
    });
    TAKEN.lock().unwrap().retain(|p| *p != to);
    got.map(|_| to)
}

/// Make, rename or remove, one batch line each. Any other verb is refused, not sent.
pub fn edit(name: &str, op: &str, path: &str, to: &str) -> Result<(), String> {
    let p = safe_path(path)?;
    let line = match op {
        "mkdir" => format!("mkdir \"{p}\"\n"),
        "rm" => format!("rm \"{p}\"\n"),
        "rmdir" => format!("rmdir \"{p}\"\n"),
        "rename" => format!("rename \"{p}\" \"{}\"\n", safe_path(to)?),
        _ => return Err(format!("no file operation named \"{op}\"")),
    };
    match batch(name, &line, Some(TIMEOUT)) {
        // sftp has no recursive remove; a non-empty folder answers with the bare word
        // "Failure".
        Err(e) if op == "rmdir" && e.contains("Failure") => Err(format!(
            "\"{p}\" isn't empty, and sftp only removes an empty folder"
        )),
        other => other.map(|_| ()),
    }
}

pub fn put(name: &str, local: &Path, remote_dir: &str) -> Result<(), String> {
    let dir = safe_path(remote_dir)?;
    let from = local_arg(local)?;
    let leaf = local
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or("that file has no usable name")?;
    safe_path(leaf)?;
    // A folder goes to the one it lands in: given its own name there, sftp would nest it
    // inside a folder already called that.
    let line = match local.is_dir() {
        true => format!("put -r \"{from}\" \"{dir}/\"\n"),
        false => format!("put \"{from}\" \"{dir}/{leaf}\"\n"),
    };
    batch(name, &line, None)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_long_device_name_still_fits_a_socket_path() {
        let long = control_path(&"SRV-Kerio (Ubuntu) ".repeat(20));
        let short = control_path("a");
        assert_eq!(long.as_os_str().len(), short.as_os_str().len());
        assert_ne!(long, short);
    }

    #[test]
    fn a_listing_line_becomes_an_entry_and_junk_is_skipped() {
        let dir =
            parse_line("drwxr-xr-x    5 root     root         4096 Jan 14 09:31 etc").unwrap();
        assert!(dir.dir);
        assert_eq!(dir.name, "etc");

        let file =
            parse_line("-rw-r--r--    1 deploy   deploy      12345 Mar  2 2024 notes.txt").unwrap();
        assert!(!file.dir);
        assert_eq!(file.size, 12345);
        assert_eq!(file.name, "notes.txt");

        // Names contain spaces, and a listing carries lines that aren't entries.
        assert_eq!(
            parse_line("-rw-r--r--  1 a b 7 Jan  1 00:00 two words.conf")
                .unwrap()
                .name,
            "two words.conf"
        );
        assert!(
            parse_line("drwxr-xr-x 2 a b 4096 Jan  1 00:00 .").is_none(),
            "\".\" is not a file"
        );
        // A file named after its owner must not take the name from the owner column.
        assert_eq!(
            parse_line("-rw-r--r-- 1 root root 7 Jan  1 00:00 root")
                .unwrap()
                .name,
            "root"
        );
        // A symlink's target is not part of its name.
        assert_eq!(
            parse_line("lrwxrwxrwx 1 a b 11 Jan  1 00:00 latest -> /var/log/x")
                .unwrap()
                .name,
            "latest"
        );
        // macOS's sftp-server prints "?" for the link count and pads its columns.
        let real =
            parse_line("-rw-r--r--    ? alice staff       98768 Sep  1 13:30 #76 report.pdf")
                .unwrap();
        assert_eq!(real.name, "#76 report.pdf");
        assert_eq!(real.size, 98768);
        assert!(parse_line("sftp> cd /etc").is_none());
        assert!(parse_line("").is_none());
    }

    /// A hostile name would walk out of the directory, and a failed download would then
    /// remove what it thinks it created there.
    #[test]
    fn a_listing_name_is_a_name_and_never_a_path() {
        for hostile in [
            "-rw-r--r-- 1 a b 7 Jan  1 00:00 ../../.ssh/authorized_keys",
            "-rw-r--r-- 1 a b 7 Jan  1 00:00 sub/..",
            "drwxr-xr-x 2 a b 4096 Jan  1 00:00 ..",
        ] {
            assert!(
                parse_line(hostile).is_none(),
                "{hostile:?} was taken as a file name"
            );
        }
        assert!(
            get("nowhere", "/tmp/..", Path::new("/tmp"), true).is_err(),
            "\"..\" is a folder, not a file"
        );
    }

    #[test]
    fn a_listing_says_where_it_actually_is() {
        let out = "sftp> cd \"./Desktop/..\"\n\
                   Remote working directory: /Users/me\n\
                   drwxr-xr-x 5 me staff 160 Jan 14 09:31 Downloads\n";
        let l = parse_listing(out, "./Desktop/..");
        assert_eq!(l.path, "/Users/me");
        assert_eq!(l.entries.len(), 1, "the pwd line is not a file");
        assert_eq!(l.entries[0].name, "Downloads");

        // A server that doesn't echo pwd falls back to the path asked for.
        assert_eq!(parse_listing("", "/var/log").path, "/var/log");
    }

    /// sftp stops reading options at the destination.
    #[test]
    fn every_option_lands_before_the_destination() {
        let ssh = [
            "-J",
            "bastion",
            "-p",
            "2222",
            "-L",
            "8080:localhost:80",
            "-D",
            "1080",
            "me@nas",
        ];
        let a = sftp_args(
            ssh.iter().map(|s| s.to_string()).collect(),
            Path::new("/tmp/sock"),
        );

        assert_eq!(a.last().unwrap(), "me@nas", "the destination comes last");
        assert!(
            a.windows(2).any(|w| w == ["-P", "2222"]),
            "sftp spells the port -P: {a:?}"
        );
        assert!(!a
            .iter()
            .any(|x| x == "-p" || x == "-L" || x == "8080:localhost:80"));
        assert!(
            !a.iter().any(|x| x == "-D" || x == "1080"),
            "every kind of forward goes: {a:?}"
        );
        assert!(
            a.windows(2).any(|w| w == ["-J", "bastion"]),
            "the jump chain survives"
        );
        assert!(
            a.windows(2).any(|w| w == ["-b", "-"]),
            "the batch flag is here, not appended"
        );
        assert!(
            a.windows(2).any(|w| w == ["-o", "ServerAliveInterval=15"]),
            "a dead host is noticed"
        );
    }

    #[test]
    fn a_path_that_could_smuggle_a_command_is_refused() {
        for bad in [
            "/tmp/x\nrm -rf /",
            "/tmp/\"; get /etc/shadow",
            "/tmp/a\\b",
            "/tmp/a\rb",
        ] {
            assert!(safe_path(bad).is_err(), "{bad:?} should be refused");
        }
        assert!(safe_path("/var/log/syslog").is_ok());
        assert!(safe_path("/home/me/two words.txt").is_ok());

        // A Windows path is rewritten rather than refused.
        assert_eq!(
            local_arg(Path::new(r"C:\Users\me\notes.txt")).unwrap(),
            "C:/Users/me/notes.txt"
        );

        let dropped = std::env::temp_dir().join("a\"\nget /etc/shadow");
        assert!(
            put("nowhere", &dropped, "/tmp").is_err(),
            "a local name can smuggle too"
        );

        assert!(edit("nowhere", "rename", "/tmp/a", "/tmp/b\nrm /etc/passwd").is_err());
        assert!(edit("nowhere", "mkdir", "/tmp/x\"; rm -rf /", "").is_err());
        assert!(edit("nowhere", "chmod 777", "/tmp/a", "").is_err());
    }

    #[test]
    fn a_download_takes_a_name_nothing_has() {
        let d = std::env::temp_dir().join(format!("pb-free-{}", std::process::id()));
        std::fs::create_dir_all(d.join("project")).unwrap();
        std::fs::write(d.join("a.log"), "mine").unwrap();
        assert_eq!(free_name(&d, "project"), d.join("project (1)"));
        assert_eq!(free_name(&d, "a.log"), d.join("a (1).log"));
        // The one above hasn't been written yet, and is still not free.
        assert_eq!(free_name(&d, "a.log"), d.join("a (2).log"));
        assert_eq!(free_name(&d, ".bashrc"), d.join(".bashrc"));
        assert_eq!(free_name(&d, ".bashrc"), d.join(".bashrc (1)"));
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn each_remote_path_has_its_own_copy() {
        let a = edit_dir("web", "/etc/nginx/site.conf");
        assert_ne!(a, edit_dir("web", "/etc/apache/site.conf"));
        assert_ne!(edit_dir("web.1", "/x"), edit_dir("web-1", "/x"));
        assert_eq!(a, edit_dir("web", "/etc/nginx/site.conf"));
    }

    #[test]
    fn only_a_refused_sign_in_asks_for_one() {
        assert!(signed_out(
            "me@web: Permission denied (publickey,password)."
        ));
        assert!(!signed_out("dest open \"/etc/hosts\": Permission denied"));
    }

    #[cfg(not(windows))]
    #[test]
    fn more_output_than_a_pipe_holds_still_ends() {
        let child = Command::new("sh")
            .args(["-c", "head -c 300000 /dev/zero"])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        let out = collect(child, "web", Some(Duration::from_secs(10))).unwrap();
        assert_eq!(out.stdout.len(), 300_000);
    }
}
