# Changelog

What changed for someone about to install, in plain sentences, newest first.
`npm run bump` stamps `## Unreleased` with version and date. The release, the app's
update pill and the site all read it from here. A bullet starting `Security:` makes the
pill say so.

## Unreleased

- Everything opens in a tab: shells, remote desktop, VNC, telnet, serial consoles, web pages and files, side by side or split.
- It runs your own ssh, with your agent, keys and ssh config. Jump hosts and port forwards work, and tunnels stay open.
- Your list is one text file you can read, edit and keep in git. Folders nest, and a device can sit in several.
- Share a list with your team on a drive you already have. Your own devices stay yours, you see who is connected where, and a new server is checked against the key a colleague trusted.
- The list holds no passwords. A remote desktop password you choose to remember goes to your system's keychain. On a Mac, your installed Bitwarden fills the logins on web pages.
- ⌘K or Ctrl+Shift+K finds any device, the map shows what sits behind which jump host, and Find the break names the hop that stopped answering.
- Snippets put your usual lines at the prompt and never press Enter. Broadcast types into many shells at once.
- Import from Royal TS or your ssh config, and tick what comes along. Passwords stay behind.
- Updates are checked daily, verified, and installed when you quit or click Restart. On Linux only Restart installs.
- On a Mac, one line in Terminal installs it, signature checked, with no blocked first open.
- Free for one person, on every machine you use. A shared list stays free until the team licence goes on sale.

## 0.1.100 - 2026-12-22

- Device icons keep their real colours in dark mode. Debian and others had turned pale pink.
- Settings redrawn: Updates and Bitwarden say how they stand at a glance, and every page shares one look.
- The sidebar no longer bounces past the end of the list.

## 0.1.99 - 2026-12-22

- Security: only the remote desktop in front is offered what you copy. Every open RDP session could read it before, in the background too.
- Closing a tab while it is still connecting ends the connection. A remote desktop used to stay logged in, unseen, until you quit.
- With Bitwarden on, patchbay no longer keeps a processor core busy all the time, and shells open at launch without waiting for it.
- Updates are checked daily, download by themselves and install when you quit, or when you click Restart. On Linux only Restart installs. Settings ▸ Updates turns it off.
- On Windows, installing an update no longer closes your sessions without asking, or leaves tunnels running.
- The Bitwarden key on a web tab shows how many logins you have saved for the page. When the page moved to an address that isn't in your list, the key offers to use that one.
- Bitwarden's own links open in your browser, its window opens when it asks for it, and a fill inside a frame counts as filled.
- A password copied in Bitwarden is marked so that clipboard apps keep it out of their history.
- The window stays quick with a list of a thousand devices or more.
- A team list on a network share loads faster, and a colleague saving at the same moment is no longer overwritten.
- Settings: Licence, Team, Config file and Appearance redrawn, and your own config file opens from there too.
- Easier to read: quiet text and dark brand icons in dark mode, and the icons of Synology, QNAP and NETGEAR devices.
- Small fixes to the layout: edges line up, floating bars share one shape, and the sidebar's scrollbar no longer covers the rows.
- The team licence will be €48 per person a year, never more than €990 per company, instead of €249 flat. A shared list stays free until it goes on sale.

## 0.1.0 to 0.1.98 - 2026-09-11 to 2026-12-16

The short version. Each release's own notes are in this file's git history.

- **December.** Tabs keep their names and scroll when there are too many to fit. A device opened only by its web address shows whether it answers.
- **November.** A shell on this machine, snippets for a single device, and Back and Forward. Folder pages lead with their devices, and Bitwarden fills from the keyboard.
- **Late October.** A new look. VNC, telnet and serial consoles in tabs, split view, sound and smoother video in remote desktop, and screen reader support. Free for one person from 0.1.61 on, and Windows is back.
- **Early October.** Mine and Team, who is connected, shared host keys, snippets, Find the break, and Install my key.
- **September.** The first release: shells, remote desktop, web pages and files in tabs, folders, search, the map, broadcast, the shared list and the import from Royal TS. Then copy and paste of files, remembered passwords, and folders that lend their settings.
