# Changing HHESMS's name, logo, icons and colours

Where each name, image and colour comes from, and what it takes to change it. Some things are set
**in the app** (Settings, Print Settings — saved in the database, no rebuild); the rest are
**files in this project** — change them, rebuild, and deliver the change as an update
([UPDATING.md](UPDATING.md)).

---

## 1. In the app — no rebuild

Changed by someone with the privilege, take effect at once for everyone, kept by updates and backups.

| What | Where | Notes |
| --- | --- | --- |
| **Sidebar logo and label** (top of the sidebar once signed in) | Settings › General › *Sidebar* | Any image; a label next to it, or none. Without a logo, a calendar mark shows. |
| **Printed schedules**: header image, title, legend, signatory labels and spacing, paper | Print Settings | The header image is usually the institution's letterhead. |

---

## 2. In the project files — rebuild and update

### 2.1 Name and logo on the sign-in page

`frontend\src\constants\brand.js`:

```js
export const APP_NAME = 'HHESMS';          // next to the logo on the sign-in page
export const LOGO_URL = '/brand/logo.svg';  // a file in frontend\public\
```

Replace **`frontend\public\brand\logo.svg`** with your logo — any square image (SVG best; PNG
works: put `logo.png` there and set `LOGO_URL = '/brand/logo.png'`).

### 2.2 Browser tab: title and icon

* **Title** — `frontend\index.html`, the `<title>` line (now `hospital-employee-scheduling-system`).
* **Icon (favicon)** — replace **`frontend\public\favicon.svg`** (square SVG). For a PNG or ICO, also
  change the `<link rel="icon" …>` line in `index.html` to its file name and type.

### 2.3 Fixed texts on the screens

| Text | File |
| --- | --- |
| "Employee and Scheduling Management System" under the sidebar label | `frontend\src\Layout\Sidebar.jsx` (and its preview in `frontend\src\Settings\Settings.jsx`) |
| The sidebar label field's example ("e.g. Hofilena Hospital") | `frontend\src\Settings\Settings.jsx` |
| Page headings and descriptions | each page's own `.jsx` file in `frontend\src\` (search the project for the text) |

### 2.4 Colours

| What | Where |
| --- | --- |
| **Main colour** (buttons, highlights, active items) | `frontend\src\App.jsx`: `primaryColor: 'teal'` — any Mantine colour name (`blue`, `indigo`, `green`, `cyan`, `violet`…) |
| **Green accents** (gradients, the sidebar tint, the Home banner) | `frontend\src\theme\tokens.css` — the `--app-green-gradient`, `--app-shell-glow` and `--app-sidebar-tint` lines (they use `--mantine-color-teal-…`; change `teal` to match the main colour) |
| **Sign-in page background** | `frontend\src\Login\Login.module.css` |
| **Logo colour** | inside your `logo.svg` |

Keep to plain colours, gradients and `rgba()` — the screens must work in Windows 7's Chrome 109,
which lacks some newer CSS (the build adds fallbacks only for `color-mix()`).

### 2.5 Fonts

* **Body text** — `frontend\src\App.jsx`, `fontFamily` (Inter, falling back to the system's font).
* **The sidebar label's heading font** (Outfit) — `frontend\index.html` loads it from Google Fonts;
  change the `<link href="https://fonts.googleapis.com/…">` line and the font name in
  `frontend\src\Layout\Sidebar.module.css`. Another web font must also be allowed by the web
  server's security rules: the `font-src` / `style-src` addresses in the Caddyfile's
  `Content-Security-Policy` (`installer\setup\Install-HHESMS.ps1` and PRODUCTION.md 3.4).

---

## 3. The setup and the Server Manager

### 3.1 Icons

Two icons:

| Icon | Used for | Your own file (`.ico`) |
| --- | --- | --- |
| The app's | the setup file, the app server's program, Windows' *Apps* list, the "open in the browser" shortcut | `installer\branding\hhesms.ico` |
| The Server Manager's | the Server Manager's window, tray, Start menu and desktop shortcuts | `installer\branding\manager.ico` |

For each, the build takes the first of:

1. **Your own `.ico`** in `installer\branding\` (create the folder). An `.ico` should hold several
   sizes — at least 16, 32, 48 and 256 pixels.
2. **The web app's logo, `frontend\public\logo.png`** — made into an icon at every size (centred,
   proportions kept, the rest see-through), so the server's icons match the browser tab's. Replace
   that file and the next build's icons follow. A square PNG of 256 pixels or more looks best.
3. **Drawn ones** (a calendar for the app, a server rack for the Server Manager), when neither is
   there — their colours and shapes are in `installer\New-AppIcon.ps1`.

Windows caches icons: after an update, a shortcut may show the old one until Windows refreshes it.

### 3.2 Names in the setup and the Server Manager

**Safe to change** — they're only shown:

| What | Where |
| --- | --- |
| The name and publisher in the setup and Windows' *Apps* list | `installer\HHESMS.iss`: `AppName`, `AppVerName`, `AppPublisher`, `UninstallDisplayName` |
| The setup file's name | `installer\HHESMS.iss`: `OutputBaseFilename` (and the line that names it at the end of `installer\build.ps1`) |
| The wizard's texts | `installer\HHESMS.iss`, the `[Code]` section (page titles and descriptions) |
| The Server Manager's title, header, messages | `installer\manager\Manager.cs` ("HHESMS Server Manager", "Open HHESMS", …) |
| The Server Manager's header colour | `installer\manager\Manager.cs`: `Palette.Brand` / `Palette.BrandDark` |

**Don't change on a system that's already installed** — updates and the uninstaller find what
they're replacing by these:

| What | Where | Why |
| --- | --- | --- |
| `AppId` | `installer\HHESMS.iss` | How a newer setup recognises the installed one. A new `AppId` installs a second, separate copy. |
| Service names `HHESMS-API`, `HHESMS-Web` | `installer\setup\Install-HHESMS.ps1`, `Uninstall-HHESMS.ps1`, `Manager.cs` | An update would make new services next to the old ones (both wanting the same ports). |
| Scheduled task and firewall rule names (`HHESMS weekly backup`, `HHESMS web (443)`…) | the same scripts | Old ones would be left behind. |
| The install folder `C:\HHESMS` | chosen in the setup's first install | Updates install where it already is; the folder's name is never shown to users. |

---

## 4. After changing anything in section 2 or 3

1. Check it in development (`npm run dev` in `frontend`) — the sign-in page, the sidebar, the
   browser tab, light and dark mode.
2. Raise the version and add a line to `CHANGELOG.md` (e.g. "New logo and colours").
3. Build the setup — **without** `-SkipFrontendBuild` (the build refuses stale screens anyway):
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File installer\build.ps1
   ```
4. Run it on the server ([UPDATING.md](UPDATING.md)). People reload the page with **Ctrl + F5** to
   get the new logo and colours.
