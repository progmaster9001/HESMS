# Updating HHESMS

Everything about delivering a new version to a server that already runs HHESMS (installed with the
setup program, `HHESMS-Setup-<version>.exe`). First-time installation is in
[PRODUCTION.md › Part 0](PRODUCTION.md#part-0-the-setup-program-the-easy-way).

In short: **make the change → raise the version → write its notes → build the setup → test it →
run it on the server.** The setup backs up the database first, swaps in the new files, keeps the
settings and the data, and starts everything again.

---

## 1. On the development PC

### 1.1 Make and test the change

Work in the project folder as usual (`npm run dev`, the tests in `backend` with `npm test`, the
practice database). Never change files on the server itself — an update replaces them.

Two rules that keep updates safe:

* **New settings need a default.** An update keeps the server's `backend\.env` as it is. A new
  setting must work when it's missing — give it a default in `backend\src\config\env.js` — or the
  setup must add it (`installer\setup\Install-HHESMS.ps1`, the `database` step). Otherwise the app
  server may not start after the update.
* **Changes to stored data go into a migration** (`backend\src\migrations\index.js`). The server's
  data is converted when the new version first starts. A migration must check whether it's still
  needed, so running it twice does nothing.

### 1.2 Raise the version

In `backend\package.json` (and `frontend\package.json`, kept the same), e.g. `"version": "1.2.0"`:

| Change | Raise | Example |
| --- | --- | --- |
| Fixes only | the last number | 1.1.3 → 1.1.4 |
| New features | the middle number | 1.1.3 → 1.2.0 |
| A big change people must prepare for | the first number | 1.1.3 → 2.0.0 |

The version is what the setup, Windows' *Apps* list and the Server Manager show, and how the setup
knows which release notes to show. Every release needs a new one — never reuse a version that has
been installed somewhere.

### 1.3 Write the release notes

Add a section to the top of **`CHANGELOG.md`**:

```markdown
## 1.2.0 — 2026-11-02

- Schedules: …
- Employees: …
```

One line per change, written for the people who use HHESMS (what they'll notice), not for
developers. Changes made before a release is decided on can be gathered under `## Unreleased` at
the top; when releasing, rename that heading to the version and date (the build ignores an
`Unreleased` section). The build **stops** if the version has no section. When the setup updates a server, it
shows a **What's new** page with every version newer than the one installed.

### 1.4 Commit and build the setup

Commit the changes, then in the project folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File installer\build.ps1
```

It builds the screens, gathers the backend with its production packages, adds Node.js and Caddy
(from `installer\downloads\`, checked against `installer\versions.psd1`), compiles the service host
and the Server Manager, and writes **`installer\out\HHESMS-Setup-<version>.exe`** (about 40 MB).

* Needs Inno Setup 6 and internet (for npm packages; Node.js and Caddy only on their first download).
* `-SkipFrontendBuild` reuses the last built screens — the build refuses if any of their source
  changed since, so a setup can't carry old screens.
* `-Offline` isn't needed for updates (it adds MongoDB's installers, for a first install without
  internet).

### 1.5 Test it before the real server

Run the new setup over an **older** version on a test PC or virtual machine (one that went through
the same updates as the server), then check what changed and the basics: sign in, open a schedule,
the Server Manager's Overview all green, *Back up now* works.

### 1.6 Keep every setup you release

Copy each `HHESMS-Setup-<version>.exe` somewhere safe (a `releases` folder, a shared drive). It's
the way back if an update goes wrong (section 4).

---

## 2. On the server

### 2.1 Copy the setup over

USB, a shared folder, or over Tailscale (e.g. Remote Desktop). Only the `.exe` is needed — MongoDB
is already installed.

### 2.2 Run it

**While HHESMS is running** — nothing needs stopping first. Run it as an administrator. It's
unavailable for a minute or two, so pick a quiet time; people's sign-ins survive (sessions are kept
in the database).

What the setup does, in order:

1. **What's new** — the changes since the installed version. No other questions: the address,
   backup settings and the rest come from `C:\HHESMS\hhesms.ini`.
2. **Backs up the database** (the installed version's backup, to the usual backups folder). If that
   fails, it asks *"Update without a backup?"* — answer **No** unless you know why it failed and
   have another recent backup (Server Manager › *Backups*).
3. Stops the app server and the web server, and closes the Server Manager if it's open.
4. Replaces the app, Node.js, Caddy, the service host and the Server Manager. **Kept:**
   `backend\.env`, `config\`, the certificate, `hhesms.ini`, the logs and all the data.
5. Runs its steps again (the progress bar names each): MongoDB bug-fix update within 8.0 if the
   setup carries a newer one, the database settings, the services, the firewall, the scheduled
   tasks. Each is safe to repeat.
6. Last page: **Start HHESMS now** (ticked), **Open the HHESMS Server Manager**, **Open HHESMS in
   the browser**. On start-up the app server converts stored data for the new version by itself.

If a step fails, the setup says which, and `C:\HHESMS\logs\install.log` (Server Manager › *Logs* ›
*Setup*) says why. Fix that and run the same setup again — it picks up where it stopped.

### 2.3 Without anyone clicking through it

Over Remote Desktop or from a script:

```powershell
HHESMS-Setup-1.2.0.exe /VERYSILENT /SUPPRESSMSGBOXES
```

The same steps with no windows; it always starts HHESMS again, and stops (changing nothing) if the
backup before it fails. Check the result afterwards in the Server Manager (*Logs* › *Setup*).

### 2.4 After the update

* **Server Manager › Overview**: all three services *Running*, *App: answering, database
  connected*, and the new version under *This server*.
* **Browsers**: people reload the page once (**Ctrl + F5** if something looks old) to get the new
  screens.
* **Logs › Setup**: no `FAILED` lines; notes the setup left (e.g. the network being Public) are on
  its last page too.

---

## 3. Versions of what HHESMS runs on

Pinned in **`installer\versions.psd1`** — the exact version, download address and checksum of each.

| | Update by | Notes |
| --- | --- | --- |
| **Node.js**, **Caddy** | changing their entries, then a new HHESMS release | They're bundled; the build downloads and checks them. Use the publisher's checksum list (named in the file). |
| **MongoDB** bug fixes (8.0.x) | changing the `MongoDB` entry, then a new release | The setup applies a newer 8.0.x when it updates the server. |
| **MongoDB Database Tools** (backups) | changing the `MongoTools` entry | Installed by the setup when the server has an older one. |
| **MongoDB** major version (8.0 → 9.0) | **by hand**, deliberately — PRODUCTION.md 1.7 | One major version at a time, with a backup first. The setup never changes major versions. HHESMS works with MongoDB 4.4 to 9.0. |

After changing `versions.psd1`, build and test the setup before using it on the server.

---

## 4. If an update goes wrong

1. **Run the previous version's setup** (the one you kept, section 1.6). It reinstalls the previous
   app over the new one, keeping the settings and data.
2. **If the new version had already changed stored data** (it started and ran its migrations),
   also restore the backup the update made just before — Server Manager › *Backups* lists it by
   date; restoring is in [PRODUCTION.md › 1.6](PRODUCTION.md#16-backups--dont-skip-this). Restoring
   replaces everything in the database with that backup, so anything entered since is lost.

---

## 5. Things that come up

| What you see | What to do |
| --- | --- |
| *"The backup before updating failed"* | Server Manager › *Backups* › *Back up now* shows mongodump's error (also `backup-last-run.txt` in the backups folder). Fix that first if you can; *Update without a backup?* only with another recent backup. |
| A setup step failed | The message names the step; `logs\install.log` says why. Run the same setup again after fixing it. |
| The build says `frontend\dist is older than its source` | Build without `-SkipFrontendBuild`. |
| The build says `CHANGELOG.md has no section for …` | Add the version's section (1.3). |
| The new screens don't show | Reload with **Ctrl + F5**. If still old, the setup may carry old screens — rebuild without `-SkipFrontendBuild`. |
| The app server doesn't start after an update | Server Manager › *Logs* › *App server*: a missing setting (1.1) or a failed migration. Fix it in a new release, or go back (section 4). |
| The server's address changed | Not an update: Server Manager › *Addresses* › *This server* › *Apply*. |

---

## 6. Checklist

**Development PC**

- [ ] Change made and tested; backend tests pass (`npm test` in `backend`)
- [ ] New settings have a default; data changes are migrations
- [ ] Version raised in `backend\package.json` and `frontend\package.json`
- [ ] `CHANGELOG.md` has the version's section
- [ ] Committed; `installer\build.ps1` run; setup tested over an older version
- [ ] `HHESMS-Setup-<version>.exe` kept with the other releases

**Server**

- [ ] Quiet time chosen
- [ ] Setup run; *What's new* checked; the backup before it succeeded
- [ ] Server Manager: services running, app answering, new version shown
- [ ] People told to reload the page
