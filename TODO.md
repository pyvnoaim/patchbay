# TODO

What's next, then ideas. A line leaves when it ships (into the changelog) or is decided
against (why goes in the commit).

## Now: try the shipped work in the real app

Shipped, but never tried by hand. `npm run dev`, and take a line out once it holds.

- [ ] **Updates, before the release after 0.1.99**, the first one the new updater installs.
      On Windows, with a session and a tunnel open: Restart names both, the installer runs,
      the app comes back and the tunnel's port is free. Quitting installs without starting
      the app again. On Linux: quitting asks for no password, Restart does. (Both ways were
      tried for real on a Mac.)
- [ ] **Clipboard with a real Windows desktop**: text both ways was tried against a test
      server, files were not. Two desktops open, only the one in front pastes the copy.
- [ ] **Window buttons** on macOS: red, yellow and green sit level with the arrows, and stay
      there after a resize, full screen and a theme change.
- [ ] **Bitwarden, signed in** (tried only with a stand-in extension):
  - A fill on a web tab lands, in a login form inside a frame too. A device added while the
    app runs fills without a restart, and one on `http://` that lands on https fills.
  - The key shows how many logins match, and none once the vault locks, which is within 10
    seconds of its timeout. Launch and Help open in the browser.
  - A page that moves to another address offers "Use it", and fills after. One on plain
    http outside your own network is refused.
  - Toggled off and on, an open tab's key answers again after a reload. ⌘⇧L fills with the
    keyboard in the page, and opens the vault from a shell.
  - `touch` Bitwarden.app's `safari.appex/Contents/Resources/manifest.json`, press the key:
    one "was updated" pill, and Settings shows it running.
  - At launch shells open without waiting for it, a web tab waits and then fills.
- [ ] **Closing while connecting**: a files tab closed during its sign-in leaves no `ssh`
      behind. (An RDP tab was tried.)
- [ ] **VNC tab** on a Linux desktop, Proxmox/QEMU console or KVM: typing (with Shift and
      ⌥), the remote cursor's shape, clipboard both ways (copy there, paste here, then
      copy here, click in, paste there).
- [ ] **VNC password**: a server that wants one asks. Remember works. A wrong saved one is
      asked again still ticked. A Mac with only Apple's sign-in opens in Screen Sharing.
- [ ] **RDP handoff** for 2008 R2: opens outside the window.
- [ ] **RDP sound**: a video or a system sound plays, in sync. Does it start at once or
      only after the first click in the desktop?
- [ ] **Settings**: a switch, the theme and the font size buttons take effect at once. A
      typed font size and the shared list's path save on leaving the field. Closing with ×
      saves a half-typed field. An invalid snippet keeps the sheet open, closing twice
      discards it. In Team: New, Open, Show, and emptying the path. In Config file: both
      Open buttons. The whole colour chip opens the picker.
- [ ] **The 0.1.63 shell**, in light and dark: the device page, sidebar, quick connect,
      the device form (More, Advanced, the ssh preview) and Settings at a narrow and a
      wide window.
- [ ] **Background tabs**: output in another tab lights its dot. A drop and a bell there
      raise one notice and one Dock bounce, not one per line.
- [ ] **Haptics** on a Force Touch trackpad: a device dragged onto a folder ticks. The
      sidebar edge settles on its default width with a tick.
- [ ] **Telnet**: a device with `telnet = 23`, without `telnet` installed (the curl
      fallback): login prompt, typing, echo, ^C. Once behind a jump host.
- [ ] **Serial**: a console cable at `/dev/cu.usbserial-…`, 9600 and 115200.
- [ ] **Split panes**: ⌘D beside a shell, an RDP tab and a web tab. Drag and double-click
      the divider. ⌘[ / ⌘] through panes. ⌘W one pane. "Stack the panes" and
      "Separate into tabs" from the tab's menu. A second shell of the same device.
- [ ] **VoiceOver** (⌘F5): the tree reads names and status, tabs read as tabs, icon
      buttons have names, the menu key opens a device's menu.
- [ ] **Connected for**: a device's page says "opened now, for N min" with a tab open and
      "N minutes ago" after. A colleague on a team device shows "(N min)" in the tooltip and
      On now. A colleague on 0.1.71 still shows, without minutes.
- [ ] **Licence pane**: with one vault the card says "Free for you", with a shared list "No
      licence needed yet". A fresh `npm run licence` paste is accepted and removable.
- [ ] **Local shell**: "local" in ⌘K opens a tab, in ⌘D opens beside. `brew` works in it
      (the login PATH). `exit` then ⏎ starts another. It reopens after a relaunch.
- [ ] **Device row toggle**: with a session open, clicking its row shows the page, clicking
      again goes back to the session.
- [ ] **Snippet presets**: "Add N common ones" in Settings ▸ Snippets adds them to Mine,
      they survive closing and reopening, and `restart` asks for a unit.

## Next: the team licence

`licence.rs`, Settings ▸ Licence and `npm run licence` are built. `LICENSE` promises more
than the code does yet, so `licence::ON_SALE` stays off until these are in:

- The 30 day trial.
- `people` in the signed licence, shown in Settings ▸ Licence.
- `GRACE` at 30 days, then a list that opens read only instead of closing.

## Next: IronRDP back from the fork

`src-tauri/Cargo.toml` pins `pyvnoaim/IronRDP`: IronRDP main plus two speedups sent
upstream as Devolutions/IronRDP#2216 and #2217. Once both merge, pin Devolutions' repo.
Once `ironrdp-egfx-native` and a new `ironrdp` reach crates.io (the pipeline did on
2026-10-23), go back to crates.io.

## Ideas

Rough, unranked. Most are a `ponytail:` ceiling someone hasn't hit yet.

- **Shared host keys for the bastions.** ssh applies the option to the last hop only,
  so a jump host is still asked about the old way.
- **A remembered graphics cache.** IronRDP can keep the pipeline's bitmap cache between
  sessions, so a reconnect to the same desktop paints faster.
- **More than one team vault.** Two customers on two shares. It is what spaces were,
  so not until someone has two.
