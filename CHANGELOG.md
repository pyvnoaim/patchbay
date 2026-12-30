# Changelog

What changed for someone about to install, in plain sentences, newest first.
`npm run bump` stamps `## Unreleased` with version and date. The release, the app's
update pill and the site all read it from here. A bullet starting `Security:` makes the
pill say so.

## 0.1.102 - 2026-12-30

- Security: carries the security fixes of 0.1.101, out the same day, for anyone who skipped it.
- Back and forward sit at the top of the sidebar, closer together, and the tabs get the room they took.
- The device list reaches closer to the buttons under it, and its scrollbar no longer fades out at the ends.

## 0.1.101 - 2026-12-30

- Security: a device page's "Really delete?" in a web tab is asked again. It counted as Yes before, without being shown.
- Security: a remote desktop now has to prove its certificate is its own. A copied one passed the check before, which could have given away your password.
- Security: closing a terminal tab no longer presses Enter. Text left at the prompt used to run.
- Security: "Edit here" always opens a text editor. A `.command` or `.exe` from a server could have run instead.
- Security: "Trust it" on a web page trusts the certificate you were shown, and nothing that answers in its place.
- Remote desktop answers sooner and plays video smoother. In the background it takes far less work, and is up to date the moment you go back.
- A remote desktop with one saved sign-in opens without asking. Right-click the device and pick "Sign in as…" for another account.
- A refused remote desktop sign-in says why in plain words and asks again. One that is off or slow no longer asks for your password.
- Remote desktops without network level authentication, such as xrdp, sign in with the password you typed instead of asking again.
- Remote desktop knows your keyboard layout on Mac and Windows, so z, y and the symbols are where you expect them. The < > | key types, and Caps Lock matches yours.
- Ctrl+Alt+Del has a button, and a drag let go of outside the window ends.
- Files: big folders open, names with umlauts work, folders can be dropped to upload, and links to folders open.
- A download never replaces or deletes a file of the same name in your Downloads.
- "Edit here" keeps files with the same name apart, and a save that failed is sent again on the next one.
- Shared list: two people saving at the same moment no longer lose one of the changes. The second is told to try again.
- Renaming a jump host takes the devices behind it along, and one that is still needed can't be deleted.
- A server that was reinstalled: the team's host key for it can be replaced from the app, with both keys shown.
- On a Mac, web tabs save downloads to your Downloads folder.
- A closed terminal tab always ends its connection, a big paste no longer freezes the window, and endless output no longer eats memory.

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
