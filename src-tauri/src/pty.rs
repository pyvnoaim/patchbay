//! ssh on a real pseudo-terminal, streamed to xterm.js in the window. The system
//! `ssh` is spawned with the argv `patchbay.rs` builds, so the agent, `~/.ssh/config`
//! and password or host-key prompts all keep working.
//!
//! Output crosses as raw bytes on a `Channel`, the exit code last on the same one so it
//! can't overtake the output. Bytes because a UTF-8 sequence straddles reads and only
//! xterm's decoder sees both halves.
//!
//! Closing a session hangs up on the program by signal. Closing our end of the pty is not
//! enough, since the reader holds a copy of it for as long as the program runs, and
//! portable-pty's own writer must not be used on unix: dropped, it types Enter and ^D,
//! which ran whatever stood at the prompt of a tab being closed.

use portable_pty::{ChildKiller, CommandBuilder, NativePtySystem, PtySize, PtySystem};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::sync::{Arc, Condvar, Mutex};
use tauri::ipc::{Channel, InvokeResponseBody};

/// The most one message to the window carries; a backlog past it goes as several.
const BATCH: usize = 256 * 1024;
/// The least time between two messages while output keeps coming.
const GAP: std::time::Duration = std::time::Duration::from_millis(4);

/// The most output on its way to the window before the program is made to wait, as any
/// terminal makes it: the window draws slower than `yes` prints, and the difference was
/// memory. Well over what the window counts up before it answers (`ptyChannel`).
const AHEAD: usize = 4 * 1024 * 1024;

pub struct Session {
    /// To a thread of its own: a write blocks for as long as the program isn't reading,
    /// and the command that sends one runs on the window's main thread.
    input: std::sync::mpsc::Sender<Vec<u8>>,
    master: Box<dyn portable_pty::MasterPty + Send>,
    flow: Arc<Flow>,
    killer: Killer,
}

/// Empty once the program has gone: its pid may be somebody else's by then.
type Killer = Arc<Mutex<Option<Box<dyn ChildKiller + Send + Sync>>>>;

impl Drop for Session {
    fn drop(&mut self) {
        if let Some(mut k) = self.killer.lock().unwrap().take() {
            let _ = k.kill();
        }
        self.flow.close();
    }
}

/// How much output the window has been sent and not yet drawn.
#[derive(Default)]
struct Flow {
    /// Bytes undrawn, and whether the session was closed.
    state: Mutex<(usize, bool)>,
    moved: Condvar,
}

impl Flow {
    /// Wait for room, then count `n` more. False once nobody is left to draw it.
    fn send(&self, n: usize) -> bool {
        let mut s = self
            .moved
            .wait_while(self.state.lock().unwrap(), |s| s.0 >= AHEAD && !s.1)
            .unwrap();
        s.0 += n;
        !s.1
    }

    fn seen(&self, n: usize) {
        let mut s = self.state.lock().unwrap();
        s.0 = s.0.saturating_sub(n);
        self.moved.notify_all();
    }

    fn close(&self) {
        self.state.lock().unwrap().1 = true;
        self.moved.notify_all();
    }
}

/// Our own copy of the pty to write to, see the header.
#[cfg(unix)]
fn writer(master: &dyn portable_pty::MasterPty) -> Result<Box<dyn Write + Send>, String> {
    use std::os::fd::BorrowedFd;
    let fd = master.as_raw_fd().ok_or("the pty has no descriptor")?;
    // SAFETY: `master` is borrowed for the whole call and owns the descriptor.
    let own = unsafe { BorrowedFd::borrow_raw(fd) }
        .try_clone_to_owned()
        .map_err(|e| format!("could not write to the pty: {e}"))?;
    Ok(Box::new(std::fs::File::from(own)))
}

#[cfg(not(unix))]
fn writer(master: &dyn portable_pty::MasterPty) -> Result<Box<dyn Write + Send>, String> {
    master
        .take_writer()
        .map_err(|e| format!("could not write to the pty: {e}"))
}

/// Spawn `program` on a pty, pump its output to `on_data` until it closes, then hand
/// the exit code to `on_exit`. Free of Tauri so it can be tested.
///
/// Bytes, not text: a UTF-8 sequence can straddle two reads, and only xterm's decoder
/// sees both halves. Output after a quiet spell goes at once, so a keystroke's echo
/// waits for nothing; while it keeps coming it is held to one message per `GAP`,
/// because a line-buffered program is one read per line and `seq 1 300000` would
/// otherwise be 180,000 messages to the window.
pub fn spawn(
    program: &str,
    args: &[String],
    cols: u16,
    rows: u16,
    lang: Option<&str>,
    on_data: impl Fn(Vec<u8>) + Send + 'static,
    on_exit: impl FnOnce(u32) + Send + 'static,
) -> Result<Session, String> {
    let pair = NativePtySystem::default()
        .openpty(PtySize {
            rows,
            cols,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| format!("could not open a pty: {e}"))?;

    let mut cmd = CommandBuilder::new(program);
    for a in args {
        cmd.arg(a);
    }
    if let Some(dir) = dirs::home_dir() {
        cmd.cwd(dir);
    }
    // Without this ssh assumes a dumb terminal and full-screen programs misbehave.
    cmd.env("TERM", "xterm-256color");
    if let Some(lang) = lang {
        cmd.env("LANG", lang);
    }

    let mut child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| format!("could not start {program}: {e}"))?;
    // The slave fd has to go, or the reader below never sees EOF.
    drop(pair.slave);

    let mut reader = pair
        .master
        .try_clone_reader()
        .map_err(|e| format!("could not read the pty: {e}"))?;
    let mut writer = writer(&*pair.master)?;
    let killer: Killer = Arc::new(Mutex::new(Some(child.clone_killer())));
    let gone = Arc::clone(&killer);
    let flow = Arc::new(Flow::default());
    let room = Arc::clone(&flow);

    let (input, typed) = std::sync::mpsc::channel::<Vec<u8>>();
    std::thread::spawn(move || {
        for data in typed {
            if writer
                .write_all(&data)
                .and_then(|_| writer.flush())
                .is_err()
            {
                break;
            }
        }
    });

    // Bounded, or a program that is made to wait only fills this instead.
    let (tx, rx) = std::sync::mpsc::sync_channel::<Vec<u8>>(64);
    let read = std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            match reader.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    if tx.send(buf[..n].to_vec()).is_err() {
                        break;
                    }
                }
            }
        }
        // Before it is waited for, which is what frees the pid.
        gone.lock().unwrap().take();
        child.wait().map(|s| s.exit_code()).unwrap_or(1)
    });
    std::thread::spawn(move || {
        let mut due = std::time::Instant::now();
        while let Ok(mut batch) = rx.recv() {
            while batch.len() < BATCH {
                let wait = due.saturating_duration_since(std::time::Instant::now());
                match rx.recv_timeout(wait) {
                    Ok(more) => batch.extend_from_slice(&more),
                    Err(_) => break,
                }
            }
            if room.send(batch.len()) {
                on_data(batch);
            }
            due = std::time::Instant::now() + GAP;
        }
        on_exit(read.join().unwrap_or(1));
    });

    Ok(Session {
        input,
        master: pair.master,
        flow,
        killer,
    })
}

/// Owner-only: a session log holds whatever the remote box printed.
#[cfg(unix)]
fn open_log(path: &std::path::Path) -> std::io::Result<std::fs::File> {
    use std::os::unix::fs::OpenOptionsExt;
    std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .mode(0o600)
        .open(path)
}

#[cfg(not(unix))]
fn open_log(path: &std::path::Path) -> std::io::Result<std::fs::File> {
    std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
}

#[derive(Default)]
pub struct Sessions(Mutex<HashMap<u32, Session>>);

impl Sessions {
    /// Output goes down `out` as raw bytes, then the exit status as a number: one
    /// channel, so the status can't overtake the last of the output.
    /// `log` appends the same bytes to a file, when session logging is turned on, and
    /// `lang` is the program's `LANG` where this app's own won't do.
    pub fn open(
        &self,
        out: Channel<InvokeResponseBody>,
        id: u32,
        program: &str,
        args: &[String],
        cols: u16,
        rows: u16,
        log: Option<std::path::PathBuf>,
        lang: Option<String>,
    ) -> Result<(), String> {
        let exit = out.clone();
        let log_file = log.and_then(|path| {
            if let Some(dir) = path.parent() {
                let _ = std::fs::create_dir_all(dir);
            }
            open_log(&path).ok()
        });
        let log_file = log_file.map(Mutex::new);
        let session = spawn(
            program,
            args,
            cols,
            rows,
            lang.as_deref(),
            move |chunk| {
                if let Some(f) = &log_file {
                    let _ = f.lock().unwrap().write_all(&chunk);
                }
                let _ = out.send(InvokeResponseBody::Raw(chunk));
            },
            move |code| {
                let _ = exit.send(InvokeResponseBody::Json(code.to_string()));
            },
        )?;
        self.0.lock().unwrap().insert(id, session);
        Ok(())
    }

    pub fn write(&self, id: u32, data: &str) -> Result<(), String> {
        let map = self.0.lock().unwrap();
        map.get(&id)
            .and_then(|s| s.input.send(data.as_bytes().to_vec()).ok())
            .ok_or_else(|| "that session is already closed".into())
    }

    /// The window drew `bytes` more of the output.
    pub fn seen(&self, id: u32, bytes: usize) {
        if let Some(s) = self.0.lock().unwrap().get(&id) {
            s.flow.seen(bytes);
        }
    }

    pub fn resize(&self, id: u32, cols: u16, rows: u16) -> Result<(), String> {
        let map = self.0.lock().unwrap();
        let Some(s) = map.get(&id) else { return Ok(()) };
        s.master
            .resize(PtySize {
                rows,
                cols,
                pixel_width: 0,
                pixel_height: 0,
            })
            .map_err(|e| e.to_string())
    }

    /// Dropping the session hangs up on the program.
    pub fn close(&self, id: u32) {
        self.0.lock().unwrap().remove(&id);
    }
}

pub type Shared = Arc<Sessions>;

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::channel;
    use std::time::Duration;

    #[test]
    fn output_reaches_the_callback_and_the_exit_code_lands() {
        let (tx, rx) = channel();
        let (etx, erx) = channel();
        let _s = spawn(
            "echo",
            &["patchbay-pty-works".to_string()],
            80,
            24,
            None,
            move |chunk| {
                let _ = tx.send(chunk);
            },
            move |code| {
                let _ = etx.send(code);
            },
        )
        .unwrap();

        let out = rx
            .recv_timeout(Duration::from_secs(5))
            .expect("no pty output arrived");
        let out = String::from_utf8_lossy(&out);
        assert!(out.contains("patchbay-pty-works"), "got {out:?}");
        assert_eq!(erx.recv_timeout(Duration::from_secs(5)).unwrap(), 0);
    }

    #[test]
    fn input_written_to_the_pty_comes_back_out() {
        let (tx, rx) = channel();
        let s = spawn(
            "cat",
            &[],
            80,
            24,
            None,
            move |c| {
                let _ = tx.send(c);
            },
            |_| {},
        )
        .unwrap();
        let sessions = Sessions::default();
        sessions.0.lock().unwrap().insert(7, s);

        sessions.write(7, "ping\n").unwrap();
        // A pty is a stream: the echo can arrive in pieces, so gather until it is whole.
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        let mut out = String::new();
        while !out.contains("ping") && std::time::Instant::now() < deadline {
            if let Ok(chunk) = rx.recv_timeout(Duration::from_millis(200)) {
                out.push_str(&String::from_utf8_lossy(&chunk));
            }
        }
        assert!(out.contains("ping"), "cat echoed {out:?}");
    }

    #[test]
    fn multibyte_text_survives_being_split_across_reads() {
        let (tx, rx) = channel();
        let (etx, erx) = channel();
        // 3 bytes each and far past one read, so some sequence lands on a boundary.
        let _s = spawn(
            "sh",
            &[
                "-c".into(),
                "for i in $(seq 4000); do printf '€'; done".into(),
            ],
            80,
            24,
            None,
            move |c| {
                let _ = tx.send(c);
            },
            move |code| {
                let _ = etx.send(code);
            },
        )
        .unwrap();
        erx.recv_timeout(Duration::from_secs(10)).unwrap();
        let bytes: Vec<u8> = rx.try_iter().flatten().collect();
        let text = String::from_utf8(bytes).expect("a sequence was cut");
        assert_eq!(text.matches('€').count(), 4000);
    }

    #[test]
    fn a_flood_of_short_lines_goes_as_few_messages() {
        let (tx, rx) = channel();
        let (etx, erx) = channel();
        let _s = spawn(
            "seq",
            &["1".into(), "100000".into()],
            80,
            24,
            None,
            move |c: Vec<u8>| {
                let _ = tx.send(c.len());
            },
            move |code| {
                let _ = etx.send(code);
            },
        )
        .unwrap();
        erx.recv_timeout(Duration::from_secs(10)).unwrap();
        let sizes: Vec<usize> = rx.try_iter().collect();
        assert!(sizes.iter().sum::<usize>() > 500_000);
        assert!(sizes.len() < 1000, "{} messages", sizes.len());
    }

    #[cfg(unix)]
    #[test]
    fn closing_a_session_ends_it_and_types_nothing() {
        let file = std::env::temp_dir().join(format!("patchbay-close-{}", std::process::id()));
        let (tx, rx) = channel();
        let (etx, erx) = channel();
        // Raw, as ssh has it: ^D is a character and ends nothing by itself.
        let s = spawn(
            "sh",
            &[
                "-c".into(),
                format!(
                    "stty raw -echo; echo ready; exec cat > '{}'",
                    file.display()
                ),
            ],
            80,
            24,
            None,
            move |c| {
                let _ = tx.send(c);
            },
            move |code| {
                let _ = etx.send(code);
            },
        )
        .unwrap();
        rx.recv_timeout(Duration::from_secs(5)).unwrap();
        s.input.send(b"reboot".to_vec()).unwrap();
        let read = || std::fs::read(&file).unwrap_or_default();
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        while read().is_empty() && std::time::Instant::now() < deadline {
            std::thread::sleep(Duration::from_millis(10));
        }
        drop(s);
        erx.recv_timeout(Duration::from_secs(5))
            .expect("it outlived its tab");
        assert_eq!(String::from_utf8_lossy(&read()), "reboot");
        let _ = std::fs::remove_file(&file);
    }

    #[cfg(unix)]
    #[test]
    fn a_program_waits_for_a_window_that_is_behind() {
        use std::sync::atomic::{AtomicUsize, Ordering};
        let sent = Arc::new(AtomicUsize::new(0));
        let (etx, erx) = channel();
        let s = spawn(
            "yes",
            &[],
            80,
            24,
            None,
            {
                let sent = Arc::clone(&sent);
                move |c: Vec<u8>| {
                    sent.fetch_add(c.len(), Ordering::Relaxed);
                }
            },
            move |code| {
                let _ = etx.send(code);
            },
        )
        .unwrap();
        // Settled: the same count twice, a while apart.
        let settled = || {
            let mut last = usize::MAX;
            for _ in 0..100 {
                let now = sent.load(Ordering::Relaxed);
                if now == last && now >= AHEAD {
                    return now;
                }
                last = now;
                std::thread::sleep(Duration::from_millis(100));
            }
            panic!("never stopped at {last}");
        };
        let first = settled();
        assert!(first < AHEAD + 2 * BATCH, "{first} went out unseen");
        s.flow.seen(first);
        assert!(settled() > first, "it never went on");
        // Closed while it waits, it still ends.
        drop(s);
        erx.recv_timeout(Duration::from_secs(5))
            .expect("it outlived its tab");
    }

    #[test]
    fn writing_to_a_closed_session_says_so() {
        let sessions = Sessions::default();
        assert!(sessions
            .write(99, "x")
            .unwrap_err()
            .contains("already closed"));
    }
}
