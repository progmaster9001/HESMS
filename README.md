# HHESMS — Hospital Employee Scheduling & Management System

A web app for managing hospital staff and their half-month shift schedules: employees and their
documents, departments, positions, shift codes, schedules with printing, users and permissions.

```text
frontend/   React + Vite app (what people use in the browser)
backend/    Express (Node.js) API + MongoDB (where the data lives)
```

This guide covers **setting the project up on another PC**, **running it**, the **development and
testing helpers** (dummy data, tests), and **building it for production**. For more depth:

* [`backend/README.md`](backend/README.md): every setting, command and API endpoint.
* [`backend/docs/DESIGN.md`](backend/docs/DESIGN.md): how the backend and its data are designed.
* [`frontend/docs/ARCHITECTURE.md`](frontend/docs/ARCHITECTURE.md): how the frontend is organised.
* [`frontend/docs/API_CONTRACT.md`](frontend/docs/API_CONTRACT.md): the API both sides follow.

---

## 1. Setting up on another PC

### What you need

* **Node.js 20.12 or newer** (developed on 24), from <https://nodejs.org>. Check with `node -v`.
* **Git**, if you'll copy the project with it.
* MongoDB is **not** needed for development: the project runs its own (see step 4).

### Steps

1. **Copy the project.** Either clone it with Git, or copy the `HHESMS` folder. When copying by hand,
   leave out every `node_modules` folder (it's rebuilt in step 2). Leave out `backend/.mongo-data`
   too, unless you want to bring the data along (see "Moving the data" below).

2. **Install the packages**, once in each folder:

   ```bash
   cd backend
   npm install
   cd ../frontend
   npm install
   ```

   The backend's install also downloads a MongoDB server for development (once, so it takes a while).

3. **Create the backend settings.** In `backend`, copy `.env.example` to `.env`, then open `.env` and
   set `SESSION_SECRET` to a long random value. Generate one with:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

   The other defaults work for development as they are. `.env` holds secrets: it's never committed to
   Git, so each PC has its own.

4. **Start it** (see section 2), then **load some data** (see section 3) or create the first admin.

### Moving the data

All data, uploaded documents and pictures included, lives in the database: during development, the
folder `backend/.mongo-data`. To bring it to another PC, **stop the database first** (close the
`npm run db:dev` window), then copy that folder into the other PC's `backend` folder.

---

## 2. Running it (development)

Three programs run at the same time, each in its own terminal, started in this order:

| # | What | Folder | Command | Address |
| --- | --- | --- | --- | --- |
| 1 | Database | `backend` | `npm run db:dev` | `127.0.0.1:27017` |
| 2 | API | `backend` | `npm run dev` | <http://localhost:5000/api> |
| 3 | App | `frontend` | `npm run dev` | <http://localhost:5173> |

Open <http://localhost:5173> and sign in. Saving a file updates the app (and restarts the API) by
itself. Stop each one with **Ctrl + C**; the data is kept.

**From a phone** on the same Wi-Fi, open `http://<this PC's IP>:5173` (find the IP with `ipconfig`).
On Windows this needs the Wi-Fi network set to **Private** and port 5173 allowed through the
firewall. Run once, in PowerShell **as Administrator**:

```powershell
New-NetFirewallRule -DisplayName "HHESMS dev (port 5173)" -Direction Inbound -Protocol TCP -LocalPort 5173 -Action Allow -Profile Private -RemoteAddress LocalSubnet
```

**Running it from anywhere (Tailscale).** [Tailscale](https://tailscale.com) gives each of your devices a
private address that reaches the others from any network, with nothing opened to the internet.

1. Install Tailscale on this PC and on the phone or laptop, signed in to the same account. In the
   Tailscale app, note this PC's address (`100.x.y.z`) and its name (e.g. `devpc`).
2. Start the app as usual, then on the other device open `http://100.x.y.z:5173`. Nothing else is
   needed: the dev server already listens on every network and passes `/api` on to the API, and
   signing in works over plain `http` in development.
3. **By name:** `http://devpc.<your-tailnet>.ts.net:5173` works too (`vite.config.js` allows any
   `*.ts.net` name). For the short name (`http://devpc:5173`), add it to
   `frontend/.env.development.local` — `DEV_ALLOWED_HOSTS=devpc` — and restart `npm run dev`.
4. **Over HTTPS (optional):** in the Tailscale admin console › DNS, turn on **MagicDNS** and
   **HTTPS Certificates**; then run `tailscale serve --bg 5173` and open
   `https://devpc.<your-tailnet>.ts.net`. `tailscale serve reset` turns it off.

If Windows asks whether to let `node.exe` through the firewall, allow it. Running the real server
over Tailscale: [`PRODUCTION.md` › Part 5](PRODUCTION.md#part-5-reaching-it-from-outside-the-hospital-tailscale).

**Common problems**

* *"Port already in use" (EADDRINUSE)*: that part is already running somewhere. Close the other copy.
* *The API exits saying it can't reach MongoDB*: start the database (step 1) first.
* *The app loads but every page shows an error*: the API (step 2) isn't running.
* *A code change doesn't show up*: save the file again, or restart the frontend (`npm run dev`).

---

## 3. Dummy data and other development helpers

All of these run in the **`backend`** folder.

### Sample data (small)

```bash
npm run seed
```

Loads a small sample hospital (about 30 employees, plus this year's and next year's usual Philippine
holidays) into an **empty** database. It refuses to touch a
database that already has data, and always refuses when `NODE_ENV=production`.

```bash
npm run seed -- --reset        # ⚠ WIPES ALL DATA, then loads the sample (development only)
npm run seed -- --stress=50    # sample + 50 extra employees per department, for layout testing
```

### Simulated hospital (production-sized)

```bash
npm run simulate
```

Builds a realistic hospital in a **separate database** (`hhesms_sim`), never your normal one: 13
departments, 250 employees with histories (hires, resignations, maternity leaves, transfers, PRC
renewals, leave credits, contact details), schedules from 5 months back to the end of this month
(May to October when run in October) with rotating shifts, holidays and leave, and fingerprint
clock-ins and clock-outs for every worked shift in those months (for the employee page's Attendance &
shifts tab). Each run replaces only the simulation database.

```bash
npm run simulate -- --employees=400 --months=12   # bigger / longer (30–3000 employees, 1–24 months back)
npm run simulate -- --ahead=2                     # also 2 months after this one (0–12, default 0)
npm run simulate -- --seed=7                      # a different, but repeatable, hospital
npm run dev:sim                                   # run the API on the simulation instead of npm run dev
```

With `npm run dev:sim` the sidebar reads **HHESMS SIMULATION**, so you always know which database
you're using. Go back to your real data with `npm run dev`.

### Dummy sign-in accounts

> **Development only.** These exist only in a database filled by `seed` or `simulate`, and their
> passwords are published here. Never load sample data into a real (production) database.

| Username | Password | Role | Sample data | Simulation |
| --- | --- | --- | :---: | :---: |
| `admin` | `admin123` | Admin (everything) | ✓ | ✓ |
| `hr` | `hr12345` | Human Resource | ✓ | ✓ |
| `user` | `user1234` | User (no privileges until given some) | ✓ | ✓ |
| `scheduler` | `nursing2026` | Scheduler, limited to Nursing and its units | | ✓ |

In the sample data, Human Resource and User start with no privileges. Tick them in
**Users › Access matrix**. In the simulation, Human Resource and Scheduler come with sensible ones.

### Other commands

| Command (in `backend`) | What it does |
| --- | --- |
| `npm test` | Runs the API tests against a throwaway in-memory database (your data isn't touched) |
| `npm run create-admin -- --username=jdoe --name="Juan Dela Cruz"` | Creates an Admin (asks for the password); also adds the statuses the app needs |
| `npm run create-admin -- --username=jdoe --reset-password` | Sets a new password for an account, e.g. a locked-out admin (also reactivates it) |
| `npm run set-password -- --username=jdoe` | Gives any account a new password and signs it out everywhere; `--allow-weak` skips the password rules |
| `npm run add-punch -- E-0003 "2026-09-15 07:55" "2026-09-15 16:05"` | Test only: writes punches for an employee (ID number or User ID) straight into the **simulation** database, at any date, e.g. last month. `npm run punch` can't do that: a connected device only sends live scans. Reload the employee's page to see it |
| `npm run punch -- 2` | Pretends to be a biometric device and sends a fingerprint punch for User ID 2 (employee E-002) right now (`--face` for a face scan). Several at once: `npm run punch -- 2 35`; one after another: `npm run punch -- 2:in 2:out 35 --every 5` (seconds apart; `:in`/`:out` is the device key for that punch, `--out` for all). `--at 14:00` (or `--at "2026-10-04 14:00:00"`) for another time; only punches from the last 15 minutes show a snackbar. `--port` only if the API runs on another port (`npm run dev` and `npm run dev:sim` both use 5000). The first time, **Connect** to **TEST-DEVICE** in Settings › Biometric devices and run it again; a punch `--at` a time before you connected isn't taken in (like a real device's backlog). Use it against the simulation (`npm run dev:sim`); punches are stored like real ones |

| Command (in `frontend`) | What it does |
| --- | --- |
| `npm run lint` | Checks the code for problems |
| `npm run build` | Builds the production version (see section 4) |

To **look inside the database**, install [MongoDB Compass](https://www.mongodb.com/try/download/compass)
and connect to `mongodb://127.0.0.1:27017` while `npm run db:dev` is running. Treat `hhesms` (real
data) as look-only. Experiment in `hhesms_sim` instead.

---

## 4. Building and running for production

> **Setting it up on one Windows PC in the hospital's own network (no cloud)?** Follow
> [PRODUCTION.md](PRODUCTION.md): MongoDB, the API, the Caddy web server with HTTPS, and making them all
> start by themselves, step by step. This section is the general overview.
>
> **Quickest:** `installer\build.ps1` makes `HHESMS-Setup-<version>.exe`, which does all of that on the
> server in one go and adds the HHESMS Server Manager (PRODUCTION.md Part 0).

Development mode (`npm run dev`) is for working on the app, not for real users. For production:

### 4.1 A real MongoDB

`npm run db:dev` is development only. Use a proper MongoDB 6+: **MongoDB Community Server** installed
as a service on the server, or **MongoDB Atlas** (hosted). Back it up regularly: `backend\scripts\backup-database.ps1`
makes a weekly full backup and keeps the last 4 (PRODUCTION.md 1.6). It holds every record *and* every uploaded
document and picture.

### 4.2 The backend

On the server, in `backend`:

1. `npm install --omit=dev` (skips the development-only packages).
2. Create `backend/.env` with production values:

   ```ini
   NODE_ENV=production
   PORT=5000
   MONGODB_URI=mongodb://127.0.0.1:27017/hhesms   # or your Atlas connection string
   SESSION_SECRET=<a NEW long random value — never the development one>
   CLIENT_URL=https://hhesms.yourhospital.ph      # the address people will open
   TRUST_PROXY=1                                  # when behind a web server / reverse proxy
   ```

3. Create the first admin. The database starts empty; **don't** use `seed` or `simulate` here:

   ```bash
   npm run create-admin -- --username=jdoe --name="Juan Dela Cruz" --email=jdoe@hospital.ph
   ```

   Then sign in and set up departments, positions, shift codes and users from the app.

4. Start it with `npm start`, and keep it running across restarts and reboots with a process manager:
   for example [pm2](https://pm2.keymetrics.io/), or a Windows service via
   [NSSM](https://nssm.cc/).

In production the API refuses the example `SESSION_SECRET`, blocks `seed`, and sends the sign-in
cookie **over HTTPS only**, so the site must be served over HTTPS (4.4).

### 4.3 The frontend

In `frontend`:

```bash
npm run build
```

This produces `frontend/dist`: plain static files (bundled, minified, ready to cache). Nothing runs
by itself; a web server serves them (4.4). Settings are fixed **at build time**: by default the app
calls `/api` on its own address, which is what the setup below expects. Rebuild after every update.

### 4.4 A web server in front (HTTPS)

One web server (nginx, Caddy, IIS…) at the site's address does three jobs:

1. serves the files in `frontend/dist`;
2. forwards every request under `/api` to the backend (`http://127.0.0.1:5000`);
3. answers any other address (e.g. `/employees/123`) with `index.html`, so links and reloads work
   (the app handles those pages in the browser).

It also provides **HTTPS**. An nginx example:

```nginx
server {
    listen 443 ssl;
    server_name hhesms.yourhospital.ph;
    ssl_certificate     /path/to/fullchain.pem;
    ssl_certificate_key /path/to/privkey.pem;

    client_max_body_size 12m;            # employee documents upload up to 10 MB

    root /path/to/HHESMS/frontend/dist;

    location /api/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;             # live updates (Server-Sent Events) stream through
        proxy_read_timeout 1h;
    }

    location / {
        try_files $uri /index.html;
    }
}
```

**Fingerprint devices** send punches over plain HTTP to `/iclock` on the backend's port (5000). Point
them straight at the hosting PC (`http://<its IP>:5000`), which needs Windows Firewall to allow
inbound connections to that port from the devices' network; or, to send them through the web server,
add a plain-HTTP (port 80) `location /iclock/ { proxy_pass http://127.0.0.1:5000; }` and use the
web server's address on the device.

### 4.5 Updating a running installation

Changing the name, logo, icons or colours: **[BRANDING.md](BRANDING.md)**.


The full guide, with a checklist: **[UPDATING.md](UPDATING.md)**.

**Installed with the setup program** (PRODUCTION.md Part 0) — the usual way:

1. On the development PC: make and test the changes, raise `"version"` in `backend/package.json`
   (e.g. `1.1.0`), add its section to `CHANGELOG.md` (the update setup shows it on a "What's new"
   page), commit, and build the setup: `powershell -NoProfile -ExecutionPolicy Bypass -File installer\build.ps1`.
   Keep every setup you release — it's the way back.
2. Copy `installer\out\HHESMS-Setup-1.1.0.exe` to the server (USB, a shared folder, or over Tailscale).
3. Run it there. It asks nothing (the install's settings are in `C:\HHESMS\hhesms.ini`): it **backs up
   the database first** (and changes nothing if that fails), stops the services, replaces the app,
   Node.js and Caddy — keeping `backend\.env`, the certificate and the data — and starts everything
   again. The app server converts stored data for the new version by itself on starting
   (`backend/src/migrations`). Unattended: `HHESMS-Setup-1.1.0.exe /VERYSILENT /SUPPRESSMSGBOXES`.
4. People reload the page; they stay signed in. HHESMS is unavailable for a minute or two, so pick a
   quiet time.

Going back: run the previous version's setup, and if the new version had changed stored data, restore
the backup it made just before updating. When changing the code, keep in mind that updates keep the
server's `.env` (a new setting needs a default in `src/config/env.js`) and that data changes belong in
`src/migrations`. Details: [PRODUCTION.md › 0.4](PRODUCTION.md#04-updating).

**Installed by hand** (without the setup program):

1. Back up the database.
2. Bring in the new code (`git pull`, or copy the files over).
3. `npm install` in both folders.
4. `npm run build` in `frontend`.
5. Restart the backend (e.g. `pm2 restart hhesms`).
