# Security

Found a way to make patchbay run something, leak a login or trust the wrong machine?
Please [report it privately](https://github.com/pyvnoaim/patchbay/security/advisories/new),
not in a public issue. The version, your system and the steps to repeat it help most.

Only the latest release gets fixes. The app updates itself, and a security fix says so in
the update message and in the [changelog](CHANGELOG.md).

What patchbay promises, and where a break is always a bug:

- No password is ever written to a file. A remote desktop password you tick Remember goes
  to the system's keychain.
- Nothing in a config file runs as written, even one a colleague shares.
- A device's web page can't reach the app around it.
- An update installs only if its signature matches the key built into the app.
