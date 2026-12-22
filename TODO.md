# TODO

What's next, then ideas. A line leaves when it ships (into the changelog) or is decided
against (why goes in the commit).

## Now: try the shipped work in the real app

Unit-tested, never run in the window. `npm run dev` and tick these off before the next
push.

- [ ] **Updates, before the release after 0.1.99**, the first one the new updater installs.
      On Windows, with a session and a tunnel open: Restart names both, the installer runs,
      the app comes back and the tunnel's port is free. Quitting installs without starting
      the app again. On Linux: quitting asks for no password, Restart does. (Both ways were
      tried for real on a Mac.)
- [ ] **Clipboard with a real Windows desktop**: text both ways was tried against a test
      server, files were not. Two desktops open, only the one in front pastes the copy.
- [ ] **Window buttons** on macOS: red, yellow and green sit level with the arrows, and stay
      there after a resize, full screen and a theme change.
- [ ] **Settings redrawn**: Team (New, Open, Show, emptying the path), both Open buttons in
      Config file, the font size buttons, and the whole colour chip opening the picker.
- [ ] **Bitwarden, signed in** (tried only with a stand-in extension): the key on a web tab
      shows how many logins match, and none once the vault locks. Launch and Help open in
      the browser. The vault locks within 10 seconds of its timeout. A page that moves to
      another address offers "Use it", and fills after.
- [ ] **Launch with Bitwarden on**: shells open without waiting for it, a web tab waits and
      then fills. A login form inside a frame counts as filled.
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
      discards it.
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
- [ ] **Licence pane**: with one vault the card says "Free for you". With a shared list it says
      "No licence needed yet". A fresh `npm run licence` paste is accepted and removable.
- [ ] **Local shell**: "local" in ⌘K opens a tab, in ⌘D opens beside. `brew` works in it
      (the login PATH). `exit` then ⏎ starts another. It reopens after a relaunch.
- [ ] **Device row toggle**: with a session open, clicking its row shows the page, clicking
      again goes back to the session.
- [ ] **Snippet presets**: "Add N common ones" in Settings ▸ Snippets adds them to Mine,
      they survive closing and reopening, and `restart` asks for a unit.
- [ ] **Bitwarden, never run in the window since the one-controller change**: a fill on a
      web tab still lands. Add a device with a `url`, open it, fill without a restart. A
      device on `http://` that lands on https fills. Toggle it off and on in Settings:
      the open tab's key answers again after Reload the page (the tab's arrow, and its
      menu). ⌘⇧L fills with the keyboard in the page, and opens the vault from a shell.
      `touch` Bitwarden.app's `safari.appex/Contents/Resources/manifest.json`, press
      the key: one "was updated" pill, and Settings shows it running.

## Next: the paid version

Built: `licence.rs`, Settings ▸ Licence, `npm run licence`. A shared list needs a
licence, checked offline. Own devices always open. Nothing asks while
`licence::ON_SALE` is false.

The model, decided 2026-12-22: €48 per person a year, never more than €990 per company,
plus VAT. 30 days to try. An ended licence gives 30 days, then the list is read only.
`LICENSE`, the README and the site say this already. **The code doesn't yet**: it knows no
trial and no number of people, and closes the list a week after the end. `ON_SALE` stays
off until steps 1 and 2 are done.

Left, in this order:

1. Ask five teams whether they would pay this. Two yeses or the price is wrong.
2. Build what the terms promise: the 30 day trial, `people` in the signed licence and
   shown in Settings ▸ Licence, `GRACE` at 30 days, and read only instead of closed.
3. Open a Paddle store (Lemon Squeezy closes on 2027-03-31), the team licence as a yearly
   product per person. First check that it takes EU VAT IDs and bank transfer; Polar is
   the second choice. Its licence keys stay off: ours are signed by `npm run licence` and
   sent by hand while orders are few. Half price in the first year for teams already on a
   shared list.
4. Buy `patchbay.page` (free on Cloudflare on 2026-11-05) and point it at `site/`. The
   site already uses it.
5. Add the checkout link to the site and the README (the Team card's Buy button, and
   drop its "on sale soon"), and a Buy link in Settings ▸ Licence.
6. Have someone who knows licences read `LICENSE`. It is plain words, not a lawyer's.
7. Sign a real licence, paste it on a shared list with `ON_SALE` on in a dev build, and
   check the sidebar line goes. One that has ended makes the list read only after
   the 30 days.
8. The launch is 1.0.0 (`npm run bump 1.0.0`), never a reset to 0.1.0: the updater only
   moves up. Turn `ON_SALE` on in the same commit. Make `LICENSE`'s last line "Versions
   before 1.0.0", but only if nothing after 0.1.58 has shipped under Perimeter.
9. Once 1.0.0 is published, delete the 0.1.x GitHub releases (`gh release delete <tag>
   --cleanup-tag`). Not before: installed copies update through the latest release's
   `latest.json`, so 1.0.0 has to be live first. Only new downloads stop. Existing copies
   and git history stay under Perimeter.

Later, if orders aren't few: a Paddle webhook running the same signing, so the
licence arrives with the receipt.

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
