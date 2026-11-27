# PokeIdle Client

A Windows desktop app that runs four [pokeidle.io](https://pokeidle.io/) accounts side by side,
each in its own fully isolated browser session.

> Unofficial fan project. Not affiliated with or endorsed by pokeidle.io.

![Four accounts in a 2×2 grid, with the account sidebar on the left](assets/screenshot.png)

**It does not play for you.** There is no automation: the app never clicks, hunts, buys or takes
any other action in the game on your behalf. You play each account yourself, exactly as in a
browser; the app just makes managing several accounts a little easier.

## Features

- Four accounts in one window, each with its own cookies and storage: logging into one never
  affects the others.
- Layouts: focus one account (Ctrl+1–4), any two side by side, or a 2×2 grid (Ctrl+G).
- A toolbar per account: back, forward, reload, zoom, and set / copy / clear cookies.
- A sidebar per account with live game info (gold, supplies, XP and HP, warnings) and hunt
  suggestions based on type matchups.
- A stats overview (Ctrl+S): one card per account with XP and gold per hour, time to the next
  level, kills, catch rate, supply use and how long supplies last, plus a list of the Pokémon
  each account caught (power, IVs, quality and nota, with the best ones highlighted).
  Statistics are kept across restarts until you reset them.

![The stats overview: one card per account with XP, gold, battle, catching and supply statistics](assets/stats.png)

![The stats overview's Caught tab: each account's catches, newest first, with ball, chance, IVs and quality](assets/caught.png)

## Download

Get `PokeIdleClient-<version>-portable.exe` from the
[latest release](https://github.com/fsantos98/PokeIdleClient/releases/latest). It is a portable
app: no installation, just run it. The first launch takes a few seconds while it unpacks.

### Windows SmartScreen

The app is not code-signed yet, so Windows may show "Windows protected your PC". Click
**More info → Run anyway**, but only after verifying the download as described below.

## Verify your download

Every release is built by GitHub Actions from the code in this repository. Nothing is built or
uploaded by hand.

1. **Checksum:** in PowerShell, run

   ```powershell
   Get-FileHash .\PokeIdleClient-<version>-portable.exe -Algorithm SHA256
   ```

   The hash must match the one in the release notes and in `SHA256SUMS.txt`.

2. **Build provenance:** with the [GitHub CLI](https://cli.github.com/), run

   ```powershell
   gh attestation verify .\PokeIdleClient-<version>-portable.exe --repo fsantos98/PokeIdleClient
   ```

   This proves the file was produced by this repository's release workflow, from the tagged
   commit.

## Privacy and security

- **No servers of mine.** The app only talks to `pokeidle.io`. There is no telemetry, analytics,
  account system or auto-update.
- **Your logins stay on your PC.** The app never stores or sends your passwords. Each account
  keeps the game's own session cookies in its own isolated folder.
- **Read-only game data.** The sidebar reads the game's WebSocket traffic to show stats. It
  never sends anything to the game on your behalf.
- **Hardened Electron.** The game pages run sandboxed, with context isolation and without Node.js
  access.

### Where data is stored

Everything lives in `%APPDATA%\pokeidle-client`: each account's session, the last 500 lines
of each account's game traffic in `socket-logs\`, and each account's statistics and catches in
`stats\`. Delete that folder to remove all data and log
every account out.

## Build from source

Requires Node.js 22+ and pnpm 10.

```sh
pnpm install
pnpm check   # format, lint, typecheck, tests
pnpm start   # run the app
pnpm dist    # build the portable .exe into release/
```

## Contributing

This repository is published from a private development repository on each release, so pull
requests can't be merged here directly. Bug reports and ideas are very welcome as
[issues](https://github.com/fsantos98/PokeIdleClient/issues).

## Licence

[MIT](LICENSE)
