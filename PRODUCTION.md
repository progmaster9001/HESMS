# Running HHESMS for real use (one Windows PC on a private network)

This guide sets HHESMS up on **one Windows PC** (the "server PC") inside the hospital's own network,
with no cloud. Everyone else — other PCs, phones, tablets — opens the app in a browser, by the
server PC's address. The biometric devices send punches to the same PC.

Three programs run on the server PC, each as a Windows **service** (started by Windows itself — see
[Part 4](#part-4-making-everything-start-by-itself)):

| Program | What it does | Address |
| --- | --- | --- |
| **MongoDB** | The database: every record, document and picture | `127.0.0.1:27017` — this PC only |
| **HHESMS API** (the `backend` folder) | The app's server: sign-in, rules, data | `127.0.0.1:5000`, and `:5000/iclock` for the devices |
| **Caddy** (web server) | Sends the app's screens, passes data requests to the API, encrypts (HTTPS) | `https://<server PC's IP>` — what everyone opens |

```
 phones / PCs ──https──▶ Caddy :443 ──┬─ screens (frontend\dist)
                                      └─ /api ──▶ HHESMS API :5000 ──▶ MongoDB :27017
 biometric devices ──http──────────────────────▶ HHESMS API :5000/iclock
```

Throughout, replace:

* `192.168.1.200` with the server PC's IP address (`ipconfig` → the IPv4 address of its Wi-Fi or
  Ethernet adapter), and
* `C:\HHESMS` with where the project is. **Keep it out of a user's Desktop or Documents** — a
  server's files belong in a plain folder like `C:\HHESMS`, where the services can always reach them
  and nobody tidies them away.

Commands marked **(Administrator)** need PowerShell opened with *Run as administrator*.

To also reach it from outside the hospital, privately, add [Part 5](#part-5-reaching-it-from-outside-the-hospital-tailscale)
(Tailscale) once the rest works.

---

## Part 0: The setup program (the easy way)

**`HHESMS-Setup-<version>.exe`** does Parts 1–4 by itself: it installs MongoDB and sets its
passwords, copies the app with its own Node.js and Caddy, writes `backend\.env` and the Caddyfile,
makes the three services, opens the firewall, schedules the weekly backup and creates the first
Admin account. The rest of this guide is what it does, step by step — for understanding it, fixing
something by hand, or setting up without it.

### 0.1 Making the setup (on the development PC)

Once: install **Inno Setup 6** (free, jrsoftware.org/isinfo.php). Then, in the project folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File installer\build.ps1
```

It builds the screens, gathers the backend with its production packages, downloads Node.js and
Caddy (checked against the checksums in `installer\versions.psd1`), compiles the service host and
the Server Manager, and writes `installer\out\HHESMS-Setup-<version>.exe` (about 100 MB). The
version is `backend\package.json`'s `"version"` — raise it for every release.

Nothing is installed on the development PC: Node.js and Caddy are only downloaded (kept in
`installer\downloads\` for the next build) and packed into the setup. On the server, the setup puts
them in `C:\HHESMS\runtime` — private copies only HHESMS's services use, not added to PATH, so they
don't clash with any other Node.js there; updates replace them and uninstalling removes them.
MongoDB is the exception: the setup installs it as a normal Windows program, since it holds the data.

MongoDB itself (about 780 MB) is downloaded **during setup** on the server. For a server without
internet, build with `-Offline`: `installer\out\HHESMS-<version>-offline\` then holds the setup and
both MongoDB installers — copy the whole folder over and run the setup from it. Either way, the
setup only accepts MongoDB installers that match the checksums in `versions.psd1` and carry
MongoDB's valid signature.

### 0.2 Installing (on the server PC)

The server PC needs Windows 10/11 (or Server 2016+), a processor with AVX (most from 2011 on —
the setup checks), and a fixed address in the router (3.7). Run the setup as an administrator. As
it isn't signed with a paid certificate, Windows may say *"Windows protected your PC"*: *More info →
Run anyway*.

The wizard asks for:

1. **The server's address** (filled in for you), optionally a **Tailscale** address or name (Part 5),
   and optionally the **biometric devices' addresses** — then only they may send punches (3.6).
2. **The first Admin account**: username, name, password.
3. **Where backups go**, an optional second copy (another drive or PC), and whether to back up
   automatically once a week — on which **day and time** (1.6). Pick a time the server is usually
   on, such as a weekday lunchtime: if it's off then, the backup runs as soon as it's next started.
   (To change it later, set `BackupDay=` and `BackupTime=` — e.g. `Friday` and `12:00` — in
   `C:\HHESMS\hhesms.ini` and run the installed version's setup again.)

It then works through its steps with a progress bar. If one fails, it says which and why (also in
`C:\HHESMS\logs\install.log`); fix that and run the setup again — every step is safe to repeat.

When it's done, the last page offers (each can be unticked):

* **Start HHESMS now** — otherwise it starts by itself the next time Windows starts (or from the
  Server Manager);
* **Open the HHESMS Server Manager**;
* **Open HHESMS in the browser** — only if it's started.

Then:

* HHESMS is at `https://<address>`; sign in with the Admin account.
* Install `C:\HHESMS\certificate\HHESMS-certificate.crt` on the other devices once (3.5). The server
  PC already trusts it.
* **Keep private copies** of `C:\HHESMS\backend\.env` and `C:\HHESMS\config\database-admin.txt`
  (the database passwords), then delete `database-admin.txt`. Only Administrators can open
  `C:\HHESMS`.

What goes where:

| Folder in `C:\HHESMS` | |
| --- | --- |
| `backend`, `frontend\dist` | the app (`backend\.env`: its settings) |
| `runtime` | Node.js, Caddy and `HHESMS.ServiceHost.exe` (runs them as services, like NSSM in Part 4) |
| `config` | the Caddyfile and the two services' settings |
| `logs` | `api.log`, `web.log`, `install.log` |
| `certificate` | the certificate for other devices |
| `manager` | **HHESMS Server Manager** |

### 0.3 HHESMS Server Manager

In the Start menu (and on the desktop): a window for the server, without the command line.

* **Overview** — whether MongoDB, the app server and the web server are running and the app
  answers; *Start*, *Stop*, *Restart* each, or *Restart everything*; *Open HHESMS*; the
  certificate file for devices; the version, addresses, free disk space and the last backup.
* **Logs** — the app server's, web server's, setup's and backups' logs, following new lines. They
  look after themselves: the app and web servers' logs start a new file past 10 MB and keep the
  last 5; MongoDB starts a new log each time it starts, and a cleanup task (at every Windows start,
  and weekly) removes its logs older than 30 days and trims the setup's log past 5 MB.
* **Backups** — the backups with their sizes, the last backup's result, and *Back up now*.
* **Addresses** — any time, no setup needed:
  * *This server*: its local network address (*Use this PC's address* fills it in). If the server's
    IP changes, set the new one here and *Apply*: the web server and its certificate, the app's
    allowed addresses (`CLIENT_URL`), the firewall and the browser shortcut follow, and the app and
    web servers restart. (Editing `hhesms.ini` or the Caddyfile by hand doesn't do all of that.)
  * *Remote access (Tailscale)* — optional, Part 5: whether Tailscale is connected on this PC, and
    turning remote access on, changing its address, or off.

Closing the window keeps it in the tray (by the clock), where it warns if a service stops;
right-click → *Exit* to quit. With the setup's *Start the Server Manager when an administrator
signs in* ticked, it's there after every sign-in.

### 0.4 Updating

**Everything about updates, step by step, with a checklist: [UPDATING.md](UPDATING.md).** Changing the
name, logo, icons or colours: [BRANDING.md](BRANDING.md). In short:

A new version is delivered as a new setup, run over the installed one. HHESMS is unavailable for a
minute or two while it updates, so do it outside busy hours.

**1. On the development PC**

* Make and test the changes as usual.
* Raise the version in `backend\package.json` (e.g. `"version": "1.1.0"`) — it's what the setup,
  Windows' *Apps* list and the Server Manager show.
* Add the version's section to **`CHANGELOG.md`** (`## 1.1.0 — <date>`, one line per change). The
  build stops without it; the update setup shows it on a **What's new** page — every version newer
  than the one installed.
* Commit, then build the setup (0.1). `-Offline` isn't needed for updates: MongoDB is already there.
* Ideally run it over an older install on a test PC or virtual machine first.
* **Keep every setup you release** (a `releases` folder, say): it's the way back (below).

**2. Copy `HHESMS-Setup-1.1.0.exe` to the server** — USB, a shared folder, or over Tailscale (e.g.
Remote Desktop).

**3. Run it on the server** — while HHESMS is running; there's nothing to stop first (it asks to
close the Server Manager if it's open). It recognises the existing install and asks nothing (it reads
the address and backup settings from `C:\HHESMS\hhesms.ini`), then:

1. **backs up the database** — and stops, changing nothing, if that fails;
2. stops the app server and the web server;
3. replaces the app, Node.js and Caddy — keeping `backend\.env`, the certificate, the settings and
   all the data;
4. starts everything again (*Start HHESMS now* on its last page, ticked; a silent update always
   does). On starting, the app server brings the data up to date with the new version by itself
   (`backend\src\migrations` — each change runs once and is safe to repeat).

MongoDB gets bug-fix updates within 8.0 (8.0.x) the same way; moving to a new major version is a
separate step (1.7).

**4. People just reload the page.** They stay signed in (sessions are kept in the database), and
live updates reconnect by themselves.

**Without anyone clicking through it** (over Remote Desktop, or from a script):

```powershell
HHESMS-Setup-1.1.0.exe /VERYSILENT /SUPPRESSMSGBOXES
```

Same backup, same steps, no windows; check the result afterwards in the Server Manager's *Logs* tab
(*Setup*) or `C:\HHESMS\logs\install.log`.

**If an update goes wrong:** run the previous version's setup. If the new version had already
changed stored data (a migration), also restore the backup made just before the update — the
Server Manager's *Backups* tab lists it by date; restoring is in 1.6.

**For whoever changes the code:**

* The update keeps the server's `backend\.env`. A new setting must work without being in it (a
  default in `backend\src\config\env.js`), or be added by `installer\setup\Install-HHESMS.ps1` —
  otherwise the app server may not start after the update.
* Anything that reshapes stored data goes into `backend\src\migrations`, so the server's existing
  data is converted when the new version starts.

### 0.5 Uninstalling

*Settings → Apps → HHESMS → Uninstall* removes the services, firewall rules, scheduled tasks and
the program files. **MongoDB with all the data, the backups, `backend\.env` and `config\` are kept**
(the setup can be run again over them). Uninstall MongoDB separately only if the data is no longer
wanted.

---

## Part 1: MongoDB (the database)

### 1.1 Stop the development database

If `npm run db:dev` is running, stop it (Ctrl+C in its window). It uses the same port (27017) as the
real MongoDB, which can't start while it runs.

> **Keeping the data you already have?** While `npm run db:dev` is still running, install the
> Database Tools (1.2, item 3) and export it first:
>
> ```powershell
> mongodump --uri="mongodb://127.0.0.1:27017/hhesms" --out=C:\hhesms-export
> ```
>
> Then stop `db:dev`; 1.5 loads it into the real database.

### 1.2 Install

Download and install these three (all free, from mongodb.com):

1. **MongoDB Community Server** — mongodb.com/try/download/community → version 8.0, Windows x64,
   package `msi`. In the installer:
   * **Complete** setup;
   * leave **"Install MongoD as a Service"** ticked, *Run service as Network Service user*;
   * keep the default data folder (`C:\Program Files\MongoDB\Server\8.0\data\`);
   * *Install MongoDB Compass* is optional — a visual browser for the database.
2. **MongoDB Shell (mongosh)** — mongodb.com/try/download/shell, the Windows `msi`. A command line for
   the few setup commands below.
3. **MongoDB Database Tools** — mongodb.com/try/download/database-tools, the Windows `msi`. Gives you
   `mongodump` and `mongorestore`, for backups.

MongoDB now runs as the Windows service **MongoDB**: it starts when the PC starts, with no window.

### 1.3 Check it

In a new PowerShell window:

```powershell
mongosh
```

At the `test>` prompt, `db.runCommand({ ping: 1 })` should answer `{ ok: 1 }`. Then `exit`.

### 1.4 Turn on passwords

Out of the box MongoDB accepts connections without a password (only from this PC, but still).

1. Create two accounts — one for you to administer it, one the app uses (only its own database).
   Run `mongosh`, then:

   ```js
   use admin
   db.createUser({ user: "dbadmin", pwd: passwordPrompt(), roles: ["root"] })

   use hhesms
   db.createUser({ user: "hhesms", pwd: passwordPrompt(), roles: [{ role: "readWrite", db: "hhesms" }] })
   exit
   ```

   Each `passwordPrompt()` asks for a password. Write both down somewhere safe. Use long passwords of
   letters and numbers — symbols such as `@ : / ? #` would need encoding in the address below.

2. Switch the checks on. Open Notepad **as Administrator**, open
   `C:\Program Files\MongoDB\Server\8.0\bin\mongod.cfg` and add at the end:

   ```yaml
   security:
     authorization: enabled
   ```

   Leave the `net:` → `bindIp: 127.0.0.1` lines as they are: MongoDB only accepts connections from
   this PC.

3. Restart it **(Administrator)**:

   ```powershell
   Restart-Service MongoDB
   ```

The app's connection address is now:

```
mongodb://hhesms:YOUR_PASSWORD@127.0.0.1:27017/hhesms?authSource=hhesms
```

### 1.5 Bringing in existing data (optional)

If you exported in 1.1:

```powershell
mongorestore --uri="mongodb://hhesms:YOUR_PASSWORD@127.0.0.1:27017/?authSource=hhesms" --nsInclude="hhesms.*" C:\hhesms-export
```

Skip this for a clean start — Part 2 creates the first account instead.

### 1.6 Backups — don't skip this

The database holds every record *and* every uploaded document and picture.
`backend\scripts\backup-database.ps1` makes a **full backup** of it, one compressed file such as
`D:\HHESMS-backups\hhesms-2026-10-11_0200.archive.gz`, and then deletes the old ones so that only the
newest **4** are kept (a month of weekly backups). It reads the database address and password from
`backend\.env`, so there's nothing to fill in.

* **Nothing old is deleted unless the new backup worked**, so a failed week never removes good copies.
* **Each run adds a line to `backup.log`** in the backups folder: the date, the backup's size, how
  many old ones were removed, or what went wrong.
* **Size:** about the total of every uploaded document and picture, plus a few MB of records
  (attendance punches add roughly 10 MB a year). Keep about 5× that free: 4 backups, plus the
  next one while it's being made.

**Try it once by hand (Administrator):**

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File C:\HHESMS\backend\scripts\backup-database.ps1
```

It prints `OK  hhesms-….archive.gz  12.3 MB  (removed 0 old)`. Options, added to the end of that line:

| Option | Default | What it does |
| --- | --- | --- |
| `-BackupDir "E:\Backups"` | `D:\HHESMS-backups` | Where the backups go |
| `-CopyDir "\\OTHER-PC\HHESMS-backups"` | none | Also copies each backup there (another drive or PC), keeping 4 there too |
| `-Keep 4` | `4` | How many backups to keep |

No `D:` drive? Give a `-BackupDir` (e.g. `-BackupDir "C:\HHESMS-backups"`). Better still, use a
`-BackupDir` on a **different disk** from the database, and preferably a `-CopyDir` too: a backup
on the same disk doesn't survive that disk failing.

**Every week, automatically (Administrator)**: every Sunday at 2:00 AM (change `/D SUN /ST 02:00` to
a day and time the server is usually on; the second line makes a backup the PC was off for run at
its next start):

```powershell
schtasks /Create /TN "HHESMS weekly backup" /SC WEEKLY /D SUN /ST 02:00 /RU SYSTEM /RL HIGHEST /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -File C:\HHESMS\backend\scripts\backup-database.ps1"
$task = Get-ScheduledTask "HHESMS weekly backup"; $task.Settings.StartWhenAvailable = $true; Set-ScheduledTask -InputObject $task
```

* Add your options at the end of the `/TR "…"` text, inside its quotes.
* A `-CopyDir` on **another PC** (`\\OTHER-PC\…`) can't be reached by `SYSTEM`. For that, use
  `/RU YOUR-WINDOWS-USER /RP` instead of `/RU SYSTEM` (it asks for that account's password), with
  an account that can write to the shared folder.
* The server PC has to be on at that time. To check on it: Task Scheduler › *HHESMS weekly backup*
  › *Last Run Result* `0x0` means it worked, `0x1` that it failed (`backup.log` says why). To run it
  now: `schtasks /Run /TN "HHESMS weekly backup"`.

**Restoring** a backup replaces everything in the database with what's in it (`--drop`). Stop the
API first (`C:\nssm\nssm.exe stop HHESMS-API`, 4.6), then:

```powershell
mongorestore --uri="mongodb://hhesms:YOUR_PASSWORD@127.0.0.1:27017/?authSource=hhesms" --gzip --archive="D:\HHESMS-backups\hhesms-2026-10-11_0200.archive.gz" --nsInclude="hhesms.*" --drop
```

and start it again (`C:\nssm\nssm.exe start HHESMS-API`). Practising this once, before it's needed, is worth it.

(Installed with the setup program: the HHESMS Server Manager's *Backups* tab makes one on demand, and
the services are stopped and started from its *Overview* — the app server is *HHESMS-API* either way.)

### 1.7 Moving to a new major version of MongoDB

Bug-fix updates within a version (8.0.x → 8.0.y) are routine: the setup program applies them (0.4),
or install the newer 8.0 `.msi` over the old one. A **major** version (8.0 → 9.0) changes how the
data is stored, so it's done deliberately, one major version at a time (never skipping one), when
the current one's support is ending (MongoDB's lifecycle page lists the dates):

1. Back up (1.6) and keep that backup until the new version has run well for a while.
2. Stop the app server (*HHESMS-API*), install the next major version's `.msi` (MongoDB's release
   notes for it list anything to do first), and start everything again.
3. Check HHESMS works. Then, in `mongosh` as `dbadmin`, finish the upgrade — after this, going back
   needs the backup:

   ```js
   db.adminCommand({ setFeatureCompatibilityVersion: "9.0", confirm: true })
   ```

4. Update `installer\versions.psd1` to that version, so the next setup build doesn't try to
   install the old one.

HHESMS works with MongoDB 4.4 to 9.0 (its database driver's range); test the app on a spare PC
before upgrading the real server.

---

## Part 2: The HHESMS API (the backend)

In `C:\HHESMS\backend`:

1. Install it (the development-only packages are left out):

   ```powershell
   npm install --omit=dev
   ```

2. Create a new secret for signing people in — copy what it prints:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

3. Edit `backend\.env` (Notepad):

   ```ini
   NODE_ENV=production
   PORT=5000
   MONGODB_URI=mongodb://hhesms:YOUR_PASSWORD@127.0.0.1:27017/hhesms?authSource=hhesms
   SESSION_SECRET=<what step 2 printed>
   CLIENT_URL=https://192.168.1.200
   TRUST_PROXY=1
   ```

   `CLIENT_URL` is the address people will open (Part 3). `TRUST_PROXY=1` tells the API that Caddy
   sits in front of it.

4. Create the first admin account — unless you restored existing data in 1.5. It asks for the
   password:

   ```powershell
   npm run create-admin -- --username=yourname --name="Your Name"
   ```

   Never run `npm run seed` or `npm run simulate` here: they're for development, and refuse to run in
   production anyway.

5. Try it:

   ```powershell
   npm start
   ```

   It should print *API listening on …*. Stop it with Ctrl+C — Part 4 makes it run by itself.

---

## Part 3: Caddy (the web server in front)

### 3.1 Why a web server

The app is two pieces:

* **the API** (Part 2) — answers data requests under `/api`;
* **the screens** — `npm run build` in `frontend` turns them into plain files in `frontend\dist`
  (HTML, JavaScript, CSS). Plain files don't do anything by themselves: something has to hand them to
  the browser. In development the Vite dev server does it; for real use, a web server does.

The web server, at one address (`https://192.168.1.200`):

1. hands the screens (`frontend\dist`) to the browser;
2. passes every request under `/api` on to the API (port 5000);
3. answers addresses like `/employees/123` with the app's main page, so reloading and links work;
4. provides **HTTPS** (an encrypted connection).

**Why HTTPS matters:** in production the API only hands out the sign-in cookie over HTTPS, so
passwords and sign-ins can't be read by anyone else on the network (anyone on the same Wi-Fi could
otherwise). Over plain `http://`, signing in doesn't stick.

**Why Caddy:** a private network has no domain name, so a normal public certificate isn't
available. Caddy is a single program that makes its own certificate for the server PC's IP address,
with a short settings file. Each device then trusts Caddy's certificate once (3.5).

### 3.2 Install

Download Caddy from caddyserver.com/download (Windows amd64) and save it as `C:\caddy\caddy.exe`.

Caddy keeps its certificate in a data folder. Use one fixed folder, `C:\caddy\data` — otherwise it
depends on which Windows account runs Caddy, and the service (Part 4) would make a different
certificate from the one you tested with. Every Caddy command below sets it first.

### 3.3 Build the screens

In `C:\HHESMS\frontend`:

```powershell
npm install
npm run build
```

### 3.4 The settings file

Create `C:\caddy\Caddyfile` (Notepad — *Save as type: All files*, so it doesn't become `.txt`):

```
https://192.168.1.200 {
    tls internal

    request_body {
        max_size 600MB
    }

    handle /api/* {
        reverse_proxy 127.0.0.1:5000 {
            flush_interval -1
        }
    }

    handle {
        root * C:\HHESMS\frontend\dist
        encode gzip
        header {
            Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
            X-Content-Type-Options nosniff
            X-Frame-Options DENY
            Referrer-Policy same-origin
            Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
            -Server
        }
        try_files {path} /index.html
        file_server
    }
}
```

* `tls internal` — Caddy makes its own certificate for this IP address;
* `max_size 600MB` — room for the attendance-database import (up to 512 MB);
* `flush_interval -1` — live updates (clock-in snackbars, changes from other devices) stream through
  instead of being held back;
* `try_files … /index.html` — job 3 in 3.1.
* `header` — security rules for the browser: the pages may only run HHESMS's own scripts (so text
  typed into a record can never run as code), can't be shown inside another site (no click
  tricks), and don't pass their addresses to other sites. Only on the pages: the API sets its own,
  which is why they're inside this `handle`.

Try it **(Administrator)**, with the API running (`npm start` in `backend`, or its service):

```powershell
cd C:\caddy
$env:XDG_DATA_HOME = "C:\caddy\data"
.\caddy.exe run
```

On the server PC, open `https://192.168.1.200` — the sign-in page. (A certificate warning is expected
until 3.5.) Stop Caddy with Ctrl+C.

### 3.5 Trusting the certificate (once per device)

* **The server PC** **(Administrator)**:

  ```powershell
  $env:XDG_DATA_HOME = "C:\caddy\data"
  C:\caddy\caddy.exe trust
  ```

* **Every other device** needs Caddy's certificate file,
  `C:\caddy\data\caddy\pki\authorities\local\root.crt` — copy it over (USB, shared folder, email):
  * **Windows PC** — double-click `root.crt` → *Install Certificate* → *Local Machine* → *Place all
    certificates in the following store* → **Trusted Root Certification Authorities**.
  * **Android** — *Settings → Security → More security settings → Encryption & credentials → Install
    a certificate → CA certificate* (menu names vary a little by phone).
  * **iPhone / iPad** — open the file (AirDrop or email) → *Settings → Profile Downloaded → Install*,
    then *Settings → General → About → Certificate Trust Settings* → switch it on.

Without this the app still opens, but behind a security warning.

### 3.6 Firewall **(Administrator)**

```powershell
New-NetFirewallRule -DisplayName "HHESMS web (443)" -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow -Profile Private
New-NetFirewallRule -DisplayName "HHESMS devices (5000)" -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow -Profile Private
```

Port 5000 is for the biometric devices, which keep sending straight to `http://192.168.1.200:5000`
(Settings › Biometric devices shows what to enter on a device). From the network, the API only
answers the devices there: the app itself (`/api`) is only reached through Caddy, over https. In
Windows' network settings, the network should be set to **Private**.

**Tighter (recommended):** let only the devices' addresses reach port 5000, so nobody else on the
network can pretend to be one. Give each device a fixed address in the router (as in 3.7), then
replace the second rule with one listing them:

```powershell
Remove-NetFirewallRule -DisplayName "HHESMS devices (5000)"
New-NetFirewallRule -DisplayName "HHESMS devices (5000)" -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow -Profile Private -RemoteAddress 192.168.1.50,192.168.1.51
```

(A device added later needs its address added: run both lines again with the longer list.)

### 3.7 A fixed address

In the router, add a **DHCP reservation** (sometimes "static lease") for the server PC, so its IP
never changes. Otherwise, after a restart it may get another one — and the bookmarks, the certificate
and the devices all point at the old address.

---

## Part 4: Making everything start by itself

### 4.1 What a service is, and why

Right now the API and Caddy only run while their PowerShell windows stay open: close a window, log
out, or restart the PC, and the app is gone. A **Windows service** is a program that Windows itself
starts and looks after:

* it starts when the PC **boots** — before anyone logs in;
* it runs with **no window**, so nobody closes it by accident;
* Windows **restarts it** if it crashes;
* you can see, start and stop it in the **Services** window (`services.msc`).

MongoDB's installer already made itself a service (Part 1). The API and Caddy are ordinary programs,
so a small tool turns them into services: **NSSM** (the "Non-Sucking Service Manager"). You tell it
*which program to run, from which folder, with which settings*, and it registers that with Windows
as a service.

### 4.2 Get NSSM

Download it from nssm.cc (the latest release zip), and copy `win64\nssm.exe` to `C:\nssm\nssm.exe`.

Find where Node.js is installed (you'll need the path):

```powershell
(Get-Command node).Source
```

Usually `C:\Program Files\nodejs\node.exe`.

### 4.3 The API as a service **(Administrator)**

```powershell
mkdir C:\HHESMS\backend\logs
C:\nssm\nssm.exe install HHESMS-API "C:\Program Files\nodejs\node.exe" "src\server.js"
C:\nssm\nssm.exe set HHESMS-API AppDirectory "C:\HHESMS\backend"
C:\nssm\nssm.exe set HHESMS-API DisplayName "HHESMS API"
C:\nssm\nssm.exe set HHESMS-API AppStdout "C:\HHESMS\backend\logs\api.log"
C:\nssm\nssm.exe set HHESMS-API AppStderr "C:\HHESMS\backend\logs\api.log"
C:\nssm\nssm.exe set HHESMS-API AppRotateFiles 1
C:\nssm\nssm.exe set HHESMS-API AppRotateBytes 10485760
C:\nssm\nssm.exe set HHESMS-API AppRotateOnline 1
C:\nssm\nssm.exe set HHESMS-API DependOnService MongoDB
C:\nssm\nssm.exe start HHESMS-API
```

Line by line:

| Line | Means |
| --- | --- |
| `mkdir …\logs` | a folder for what the API prints |
| `install HHESMS-API "…node.exe" "src\server.js"` | a new service named *HHESMS-API* that runs `node src\server.js` — exactly what `npm start` does |
| `AppDirectory` | run it from the `backend` folder, so it finds its files — it reads `backend\.env` by itself |
| `DisplayName` | the name shown in the Services window |
| `AppStdout` / `AppStderr` | write everything it prints (normally shown in its window) into `logs\api.log` |
| `AppRotateFiles` / `AppRotateBytes` / `AppRotateOnline` | start a new log file once it passes 10 MB, even while running, so it can't fill the disk |
| `DependOnService MongoDB` | at boot, start it only after MongoDB is running |
| `start` | start it now |

### 4.4 Caddy as a service **(Administrator)**

```powershell
C:\nssm\nssm.exe install HHESMS-Web "C:\caddy\caddy.exe" "run --config C:\caddy\Caddyfile"
C:\nssm\nssm.exe set HHESMS-Web AppDirectory "C:\caddy"
C:\nssm\nssm.exe set HHESMS-Web DisplayName "HHESMS Web (Caddy)"
C:\nssm\nssm.exe set HHESMS-Web AppEnvironmentExtra "XDG_DATA_HOME=C:\caddy\data"
C:\nssm\nssm.exe set HHESMS-Web AppStdout "C:\caddy\caddy.log"
C:\nssm\nssm.exe set HHESMS-Web AppStderr "C:\caddy\caddy.log"
C:\nssm\nssm.exe set HHESMS-Web AppRotateFiles 1
C:\nssm\nssm.exe set HHESMS-Web AppRotateBytes 10485760
C:\nssm\nssm.exe set HHESMS-Web AppRotateOnline 1
C:\nssm\nssm.exe set HHESMS-Web DependOnService HHESMS-API
C:\nssm\nssm.exe start HHESMS-Web
```

The same pattern; `AppEnvironmentExtra` gives it the fixed data folder from 3.2 (so it uses the same
certificate the devices trust), and it starts after the API.

### 4.5 Check it worked

1. Open **Services** (`Win + R` → `services.msc`): *MongoDB*, *HHESMS API* and *HHESMS Web (Caddy)*
   should all say **Running**, startup type **Automatic**.
2. Open `https://192.168.1.200` from a phone.
3. **Restart the server PC**, don't log in, and open it from the phone again. If it loads, everything
   starts by itself.

### 4.6 Day to day

| To… | Run **(Administrator)** |
| --- | --- |
| see whether it's running | `Get-Service MongoDB, HHESMS-API, HHESMS-Web` |
| restart the API (e.g. after an update) | `C:\nssm\nssm.exe restart HHESMS-API` |
| stop / start it | `C:\nssm\nssm.exe stop HHESMS-API` / `… start HHESMS-API` |
| see what went wrong | open `C:\HHESMS\backend\logs\api.log` (Caddy: `C:\caddy\caddy.log`) |
| change a setting in `backend\.env` | edit it, then restart the API |
| change the Caddyfile | edit it, then `C:\nssm\nssm.exe restart HHESMS-Web` |
| remove a service | `C:\nssm\nssm.exe remove HHESMS-API confirm` |

### 4.7 Updating HHESMS

(Installed with the setup program? Update with the new version's setup instead — 0.4.)

1. Back up the database (1.6).
2. Bring in the new code (`git pull`, or copy the files over).
3. `npm install --omit=dev` in `backend`; `npm install` and `npm run build` in `frontend`.
4. `C:\nssm\nssm.exe restart HHESMS-API`.

The screens update as soon as `npm run build` finishes (Caddy serves the new files); people just
reload the page.

### 4.8 Backend commands on the server

With `NODE_ENV=production` in `backend\.env`, the commands that would put made-up data in the real
database refuse to run, and the development tools aren't installed (`--omit=dev`):

| Command (in `backend`) | In production |
| --- | --- |
| `npm start` | Works — but it's what the *HHESMS API* service already runs. Don't start a second copy (port 5000 is taken); restart the service instead (4.6) |
| `npm run create-admin -- --username=… --name="…"` | Works: adds an Admin account (asks for the password) |
| `npm run create-admin -- --username=… --reset-password` | Works: sets a new password for an account — the way back in if every admin is locked out (also reactivates it) |
| `npm run set-password -- --username=…` | Works: gives any account a new password (typed twice, hidden) and signs it out on every device. Add `--allow-weak` to skip the password rules |
| `npm run seed`, `seed -- --reset`, `db:empty` | Refused (they'd replace or wipe real data) |
| `npm run simulate`, `dev:sim` | Refused (development only) |
| `npm run punch`, `add-punch` | Refused (test punches would land in real attendance) |
| `npm run dev` | Don't: it's `npm start` that restarts on every file change, for development |
| `npm run db:dev`, `npm test` | Not available: they need the development tools, which aren't installed |

Backups and restores: 1.6 (`scripts\backup-database.ps1`, and MongoDB's own `mongorestore`).

---

## Part 5: Reaching it from outside the hospital (Tailscale)

Optional. Everything above works inside the hospital's network only. **Tailscale** adds a private
network on top of the internet: the server PC and the devices you add to it (an admin's laptop at
home, a supervisor's phone on mobile data) reach each other by private addresses, from anywhere,
with **nothing opened to the internet** and no router changes. Everyone else still can't reach the
app.

```
 at the hospital:  phones / PCs ──https──▶ Caddy :443 (https://192.168.1.200)
 anywhere else:    phones / PCs ──Tailscale──▶ Caddy :443 (Tailscale address)
 biometric devices ──http, hospital network only──▶ HHESMS API :5000/iclock
```

What doesn't change: the biometric devices can't run Tailscale and keep sending to
`192.168.1.200:5000` on the hospital network — **don't** open port 5000 to Tailscale. Windows 7 PCs
can't run Tailscale either (it needs Windows 10 or later); they keep using the hospital address.

### 5.1 Tailscale on the server PC

1. Make a Tailscale account (tailscale.com — free for a small team), install Tailscale for Windows
   on the server PC and sign in.
2. In the Tailscale icon by the clock › **Preferences**, switch on **Run unattended**, so it stays
   connected while nobody is logged in (after a restart, too).
3. In the admin console (login.tailscale.com) › **Machines**: on the server PC's row, **…** ›
   **Disable key expiry** — otherwise it drops off every few months until someone signs in again.
   While there, **rename** it to something clear, e.g. `hhesms-server`.
4. Note its two addresses (they don't change):
   * its Tailscale IP, `100.x.y.z` (below: `100.101.102.103`);
   * its name, `hhesms-server.<your-tailnet>.ts.net` (admin console › **DNS** shows the tailnet name).

Install Tailscale on each device that should reach the app from outside, signed in to the same
tailnet (or invite people: admin console › **Users**).

### 5.2 Choose an address

**A — the Tailscale IP, with Caddy's own certificate (simplest).** Devices use
`https://100.101.102.103` and need Caddy's certificate installed once (3.5), as at the hospital.

**B — the Tailscale name, with a real certificate (recommended).** Devices use
`https://hhesms-server.<your-tailnet>.ts.net`, with no certificate to install and no warning,
because Tailscale provides a real one. In the admin console › **DNS**, turn on **MagicDNS** and
**HTTPS Certificates** first. (Such certificates are listed in public certificate logs, so the
tailnet's name becomes publicly visible — the app itself stays private.)

### With the setup program (Part 0): 5.3–5.6 are done for you

Remote access is optional, and can be turned on (or off) whenever it's wanted. Do 5.1 and 5.2
first — Tailscale installed and connected on the server, so its network adapter exists. Then:

* **Any time, on an installed server:** HHESMS Server Manager → **Addresses** → *Remote access*. It shows whether
  Tailscale is connected on this PC; *Use its IP* or *Use its name* fills in the address you chose
  (A: the `100.x.y.z` IP, B: the `….ts.net` name), then **Apply**. It adds the address to the
  Caddyfile, to `CLIENT_URL` in `backend\.env` and to the firewall (port 443 on the Tailscale adapter
  only) and restarts the app and web servers — about half a minute, no setup file needed. If
  something fails, it puts the previous setting back. *Turn off* removes it the same way.
* **Or while installing:** enter it on the setup wizard's *Server address* page, under *Tailscale
  address or name*.

(Without the Server Manager: set `TailscaleAddress=` in `C:\HHESMS\hhesms.ini` and run the installed
version's setup again — the same result, with a backup and every step redone.)

Then check from a phone with Wi-Fi off (5.6). With B, the certificate comes from the Tailscale on
the server (`tailscale cert`, kept in `C:\HHESMS\caddy-data\tailscale-certs`) and the task *HHESMS
Tailscale certificate* renews it at every start and weekly; if Tailscale can't issue it, *Apply*
says why (usually MagicDNS or HTTPS Certificates is off in the admin console) and changes nothing.
Only one Tailscale address is used at a time: with the name set, the `100.x.y.z` IP no longer
answers. The rest of Part 5 (5.3–5.6) is the same done by hand, for a server set up without the
setup program; 5.7 applies either way.

### 5.3 The Caddyfile

**A:** add the Tailscale IP to the site's first line; the rest stays as in 3.4:

```
https://192.168.1.200, https://100.101.102.103 {
    tls internal
    ...
```

**B:** a second site for the name. To keep one copy of the settings, move them into a snippet that
both sites import — the whole `C:\caddy\Caddyfile` becomes:

```
(hhesms) {
    request_body {
        max_size 600MB
    }

    handle /api/* {
        reverse_proxy 127.0.0.1:5000 {
            flush_interval -1
        }
    }

    handle {
        root * C:\HHESMS\frontend\dist
        encode gzip
        header {
            Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
            X-Content-Type-Options nosniff
            X-Frame-Options DENY
            Referrer-Policy same-origin
            Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()"
            -Server
        }
        try_files {path} /index.html
        file_server
    }
}

https://192.168.1.200 {
    tls internal
    import hhesms
}

https://hhesms-server.<your-tailnet>.ts.net {
    import hhesms
}
```

No `tls` line on the second site: for a `*.ts.net` name, Caddy is meant to ask the Tailscale running
on this PC for the certificate by itself. If it can't, it tries Let's Encrypt directly instead —
which can't reach a private server, fails, and after 5 failures locks that name out for an hour
(`caddy.log`: `rateLimited`). So it's more dependable to make the files with Tailscale
**(Administrator)**:

```powershell
cd C:\caddy
tailscale cert hhesms-server.<your-tailnet>.ts.net
```

and add `tls C:\caddy\hhesms-server.<your-tailnet>.ts.net.crt C:\caddy\hhesms-server.<your-tailnet>.ts.net.key`
inside that site. These last about 90 days: run the same command again before then (a monthly
Task Scheduler task running it, then `C:\nssm\nssm.exe restart HHESMS-Web`, does it for you).

### 5.4 `backend\.env`

Add the new address to `CLIENT_URL`, comma-separated after the hospital one:

```
CLIENT_URL=https://192.168.1.200,https://100.101.102.103
```

(B: `https://hhesms-server.<your-tailnet>.ts.net` instead of the IP.)

### 5.5 Firewall **(Administrator)**

The rules in 3.6 cover the hospital network (Private); Tailscale's network adapter may not count as
one. Allow port 443 on the Tailscale adapter only:

```powershell
New-NetFirewallRule -DisplayName "HHESMS web (Tailscale)" -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow -InterfaceAlias Tailscale
```

### 5.6 Apply and check

1. `C:\nssm\nssm.exe restart HHESMS-API` (it reads `.env` again) and
   `C:\nssm\nssm.exe restart HHESMS-Web` (the Caddyfile).
2. On a phone with Tailscale on and **Wi-Fi off** (mobile data), open the new address and sign in.

### 5.7 Keeping it private

* **Don't use Tailscale Funnel** — it would put the app on the public internet.
* Only add devices and people who should use the app. To go further, the admin console › **Access
  controls** can limit them to the server's port 443.
* Removing someone's access: admin console › **Machines** (their device) or **Users**.

---

## When something goes wrong

| Symptom | Look at |
| --- | --- |
| The page doesn't open from a phone | Is *HHESMS Web* running? Firewall rule for 443 (3.6)? Same network? Right IP (3.7)? |
| "Your connection is not private" | The device doesn't trust Caddy's certificate yet (3.5) |
| Page opens, but "Unable to reach the server" | *HHESMS API* stopped — read `backend\logs\api.log` |
| Signing in doesn't stick | Opened over `http://` instead of `https://`, or `CLIENT_URL` doesn't match the address used |
| API log says it can't reach MongoDB | Is the *MongoDB* service running? Password in `MONGODB_URI` right (1.4)? |
| Devices don't send punches | Firewall rule for 5000 (3.6); the device's server address is `192.168.1.200`, port `5000` |
| Doesn't open over Tailscale | Tailscale on and connected on both (the icon by the clock / the app)? *Run unattended* on (5.1)? Firewall rule for Tailscale (5.5)? |
| Opens over Tailscale, but signing in doesn't stick | The Tailscale address isn't in `CLIENT_URL` (5.4), or the API wasn't restarted |
| The `.ts.net` name gives a certificate error | MagicDNS and HTTPS Certificates on (5.2)? `caddy.log` — fall back to `tailscale cert` (5.3) |
