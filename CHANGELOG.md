# HESMS changes

What each version changes, newest first. The setup shows the versions newer than the one installed,
on its "What's new" page, when it updates a server (`installer\build.ps1` reads this file).

For each release: raise `"version"` in `backend\package.json` and add its section here — the build
stops if the version has none. One line per change, as the people using it would describe it.

## 1.18.5 - 2026-11-17

- Added upload of a doctor's profile picture at its actual size.
- Added a full-size view of a doctor's profile picture.

## 1.18.0 - 2026-11-15

- Added a Salary section to the employee form to set an employee's own monthly salary and daily rate instead of their position's salary classification, with an optional reason.
- Added the salary change to the Review changes dialog when an employee is saved.
- Changed the employee export so the salary columns show what the employee is actually paid, and added a Salary source column.

## 1.17.0 - 2026-11-14

- Added a profile photo for doctors, uploaded from the Add/Edit doctor form with an Upload, Change and Remove photo option.
- Added the doctor's photo to the Doctors Directory table and the doctor profile, with their initials shown when there is no photo.
- Added automatic cropping of the photo to a square and resizing before it is uploaded.
- Changed doctor photos to be stored with the existing attachment files (GridFS) and saved only when the form is saved.
- Changed the file cleanup so a replaced or removed photo, and the photo of a deleted doctor, is deleted from storage.

## 1.16.4 - 2026-10-27

- Added weighted value to the Incentive and Total Work Day column.

## 1.16.3 - 2026-10-26

- Changed late count after exceeding grace period in attendance summary.
- Adjusted attendance summary to fit the new policy for usual arrivals computation.

## 1.16.2 - 2026-10-25

- The sidebar is a dark green panel (in light and dark mode alike), set apart from the page so
  it's plain where to go; the phone's menu too.
- An employee's page: the header with their name is a quiet grey instead of green.
- Schedule table: the days fill the room between the Employee column and the totals, and nothing
  sits over them any more: widening Employee, or showing the folded totals, makes the days narrower;
  folding them gives the days the room. The totals' cells are the same size and shape as the days'
  and change with them; the totals rows follow the last employee instead of staying at the bottom
  of the window. The total headings leave out the bracketed part to fit ("Phy. OFF"; the full name
  on hover). The table only scrolls sideways when the days would get narrower than 28px.
- Schedule table: while the sidebar widens or narrows, the table keeps its size and takes the new
  one when the sidebar has settled, instead of lagging through it.

- Schedule (browse): the schedules are listed by department, in the Departments page's order (a
  department's own schedules, then its sub-departments'), each department under its name on a
  shaded band.
- Schedule (browse): a schedule with days still blank is marked "Incomplete · 30 blank" (hover it
  for how many people), beside "No shifts yet" for one with none; and each says who created it
  ("by Admin User"; for schedules made before this, taken from their version history).
- Schedule (browse): the table's heading no longer matches the department bands under it.
- Schedule table: the month and "Totals" labels over the columns sit on a darker band of their own,
  apart from the dates and column names under them.

- Create schedule:
  - The half picked on the presets step carries on to *Create new schedule* (it went back to the
    half being browsed). With no presets to pick from, it opens straight on the form.
  - The form follows the order things are decided: the half and the department on the left, who's
    in it on the right, then the name and signatories below.
  - Who's in it is grouped by department (a whole department's sub-departments, then anyone from
    other departments set to be scheduled there), each heading ticking or unticking its group.
    The same in the preset editor.
  - If some of those listed already have shifts entered for that half, it says so before Create
    (creating the schedule clears them).

## 1.16.1 — 2026-10-25

- Sidebar: expanding or collapsing it no longer fades and slides the items in; they just show.

## 1.16.0 — 2026-10-25

- Sidebar: widening on hover, the labels slide in instead of popping; hovering fades the background
  in and nudges the icon; the highlight fades in on the page you pick (no sliding) and its icon
  gives a small pop; the light/dark switch's icon spins. At Animations: Full it also comes in as the app opens
  (or the phone's menu does): the logo pops, the items come down one by one, the account row rises.
- Sidebar: clicking an item (a main one or a sub-item) presses it in slightly and sends a ripple out
  from the spot clicked (Animations: Subtle and Full).

- Settings › General › Animations: Off, Subtle or Full (per browser), in place of "Disable
  animations". Full is everything; Subtle keeps only the movement that shows what changed (pages,
  tabs, a month sliding in, dialogs, notifications) without the entrances; Off is nothing but the
  loader. Whoever had "Disable animations" on gets Off. A computer set to reduce motion gets Subtle.

- Schedule (browse): the months come in one after another and the open month's highlight slides to
  the one picked; changing month or half slides the title and the list out one side and the new
  ones in from the other (from the right going forward, the left going back), the rows coming in
  one by one.

- Home comes in with some life too: the greeting slides in, the cards rise in one after another, the
  sun or moon rises into its place, the duty counts roll up from 0, the shift tiles and the
  calendar's days pop in, the attention rows slide in, and the charts grow (the donuts sweep round).
  Charts no longer replay when Home refreshes its clock or a day is hovered on an employee's page.

- An employee's page comes in with some life: the photo settles and the name and details follow,
  the sections rise in one after another (again on switching tabs), the shift gauges sweep round,
  the day-by-day bars and charts grow into place, and "Pending save" pops in. Off with
  Settings › General › Animations: Subtle or Off, or the system's reduced motion.

- A page that's loading shows its stethoscope and "Loading…" in the middle of the page (and of the
  window while signing in), instead of a line at the top.

- Employees list:
  - Count chips under the search — Probationary, Ended, License expiring, License expired, License
    missing — show how many there are; click one to see just them, again to see everyone.
  - Search also finds license numbers, Gmail and mobile numbers (typed with or without spaces or dashes).
  - *Columns* picks which columns show (Mobile number and Gmail can be added); this browser remembers it.
  - Date of birth and age are one column ("Jul 19, 1993 · 33 years old").
  - 20, 50 or 100 rows per page.
  - On a phone, a card per employee instead of the wide table, with a *Sort* picker.
  - Placeholder rows while it loads, and Probationary in a neutral colour (it isn't a warning).

## 1.15.0 — 2026-10-24

- Server Manager › Backups: *Restore...* puts a backup back (or *Restore from a file...*, one from
  elsewhere). It backs up the current data first (to `before-restore`, so a restore can be undone),
  stops and restarts HESMS itself, and puts the data back as it was if the restore fails.
- Employees list: sorting by Employment groups Probationary, then Regular, then Ended (newest hires
  first in each) — those whose employment ended were mixed in by hire date before.
- Every page now starts the same way: its name, a one-line description, and its main buttons at
  the right (Employees, Departments, Positions, Salaries, Status, Configuration, Shift Codes, Print
  Settings, Schedule, Doctors, Holidays, Users, Settings). On a phone the buttons sit under the name.
- A short message in the corner confirms a save or delete ("Ana Reyes added", "Schedule saved",
  "Print settings saved"), or says why it failed — on every page, for the person who did it.
- Every page uses the same text sizes, spacing and colours; warnings (e.g. a PRC license that
  expires soon) are the same orange everywhere.
- On Windows 7 (Chrome / Edge 109), table row tints, today's and weekends' columns in a schedule,
  status pills and a few backgrounds now show; they were missing there.
- Loading now shows a small stethoscope (its chest piece beats and the pulse runs up to the
  earpieces) instead of a spinning circle, everywhere: pages, buttons and dialogs.

## 1.14.0 — 2026-10-24

- Employees: an optional name suffix (Jr., Sr., I–V), next to Last name on the form. It's part of
  their name everywhere ("Juan Dela Cruz Jr.", printed "Dela Cruz, Juan T. Jr." surname first), and
  the Excel import (a Suffix column; "jr" or "III" is read as Jr. or III) and export have it.

## 1.13.0 — 2026-10-24

- Employees export (Excel and PDF): new columns PRC license and Valid until (after Position), and Date
  resigned (after Status) — the day their employment ended, for a status that ends it.
- Employees list: someone whose employment ended the same day they were hired shows no length of
  service under Date hired (their form says just "Ended").
- Create new schedule: "Who's in this schedule" shows how many are selected, of those free that
  half ("5 of 7 selected").
- Printed schedule: the notes at the bottom of each page sit a little higher, and the date created /
  updated at the top right a little lower.
- Create Schedule now opens on the presets you can use, for the half picked at its top: the list on
  the left, and clicking one shows on the right what its schedule would be (name, department,
  signatories, and employees in order — anyone already in another schedule that half marked as left
  out). At the bottom, "Create from preset" makes it, and "Create new schedule" opens the usual form,
  which no longer has a Preset field.
- Presets keep their employees in order: the preset editor's Order view arranges it (up / down, or
  back to the designation order), and a schedule made from the preset lists them that way.

## 1.12.0 — 2026-10-24

- Status: a new "Ends employment" setting (on for Resigned in a new install). Employees with such a
  status show as Ended in the Employees list's Employment column (and its export), and their length
  of service under Date hired counts to the date the status took effect, not today.
- Status: "Assignable with a position and department" turned off now makes the department and
  position optional, not off-limits: they can be picked when adding someone, and Transfer works.
  With no status chosen yet they're optional too, and a new employee starts with none.
- An employee's page has a Remarks field, for notes about them.
- An employee's Attendance & shifts shows their last recorded punch (date, time, clock-in or -out,
  and how), whenever it was.
- The Employees list opens on the Active employees ("All statuses" is still in the status filter).

## 1.11.1 — 2026-10-22

- Schedule (browse): the 1st Half / 2nd Half switch is one line, only as wide as it needs to be, at
  the left (on a phone without the schedule count);
  the schedule list sits right against the Browse schedules panel, with no gap between them.

## 1.11.0 — 2026-10-22

- Positions: a designation level of Level III (Advanced), between Unit Head and Level II. A new
  schedule lists them in that order.
- Create Schedule and Presets: the half, name, preset and signatories in one row across the top,
  all the same height; below it the department tree on the left and the employee list (in columns)
  on the right, each part set apart by a rule. Signatories are always shown, on one line: click it
  to choose who signs. Clearing the preset clears what it filled in (department, people,
  signatories).
- Create Schedule and Presets: the department tree fills its section, with no box around it, and a
  picked department shows only its checkmark (no green highlight).
- A flatter look: no green glow behind the pages, no gradients (sign-in, Home greeting, an
  employee's name bar, the sidebar, Employee Management's numbers) and no sheen on buttons; the green
  stays as the accent. Text is in Inter (served by the app, so it shows without internet), with
  one type scale, a 4px spacing scale and smaller corners throughout.
- Home: Birthdays, Needs attention and Leave credits exceeded have their "View all" button at the
  top right (Needs attention: beside each list's heading), in a neutral colour.
- An employee's Basic info, laid out again: the record in sections (Personal information, Contact,
  Employment, PRC license, History) with its fields across the full width, and leave credits and
  documents in a column beside it (below it on a narrower screen). The status is one line with
  Update status; Transfer, Renew and the leave credit buttons sit at their section's heading; the
  transfer, status and renewal timelines sit side by side under History. Age shows under the date of
  birth. In Add employee, the Shift codes button now opens its dialog.
- An employee's Attendance & shifts: the period's totals in one strip with a bar of how the
  scheduled days went (in place of the separate donut); the day-by-day, late/undertime and six-month
  charts beside the shift summary and arrival chart on a wide screen; the punch list full width,
  its heading pinned and scrolling sideways on a phone.
- Home, laid out by what matters most: a plain heading (the greeting, the date and the weather now —
  click it for the forecast — with Open schedules as the main button), then Duties today and This half
  on the left, and on the right Needs attention (now with Leave credits exceeded in it), Holidays and
  birthdays (one card, a tab each) and Team. One column in that order on a narrower screen. The sky
  band over Duties today is shorter, and its shift counts sit two by two on a phone.

## 1.10.1 — 2026-10-19

- Employee form: Scheduling departments. Their own department is always in it; add others to put
  them on those departments' schedules and presets too (listed there unticked, with their own
  department beside the name). It is for scheduling only: their department stays the same.
- A position belongs to one department again (positions that were given several keep the first).

## 1.9.8 — 2026-10-19

- Create Schedule, Presets and Schedule details: a signatory can be a blank name with just a position
  ("Blank name — Head Nurse"). It prints the label and the position under an empty name line, to be
  written in by hand, and can be filled in later by choosing a person in its place. Signatories are
  now one row per signature line, with its label, in the order they sign.

## 1.9.7 — 2026-10-19

- Schedule: Version history (toolbar): every save is kept — when, who and what changed ("3 shifts
  changed", "Added …", "Notes changed"). Preview shows a version's printout; Restore puts its
  employees and shifts back on the page, unsaved (Save keeps them, Undo takes them back).
- Printed schedule: "Date created: …" and "Date updated: …" (date, then time) at the top right of
  every page, in the confidentiality note's style; Print Settings › Show date created and updated
  (on to start with).

## 1.9.6 — 2026-10-18

- Schedule: Print first shows the options for that print, with a small sketch of the page:
  positions on the printout (moved here from Schedule details), "Show only total manpower row"
  (leaves out the Total Day, AM, PM and Night Shift rows; off to start with), the legend (as Print
  Settings says to start with) and the remarks & holidays box (on to start with).
- Printed schedule: the confidentiality note and the version / print time are a footer on every
  page, in the bottom margin, taking no room from the schedule (needs Chrome or Edge 131 or newer;
  older browsers print without them).
- Browse schedules: a 1st Half / 2nd Half switch at the top of the list shows one half at a time
  (each with its days and how many schedules it has); it starts on today's half in the current
  month, and Create Schedule starts on the half shown. The list sits straight on the page (no card,
  on white up to the year/month panel).
- Browse schedules (wider screens): the page fits the window and the schedules' table scrolls
  instead, its headings staying at the top.
- Employees opened from a schedule: the back arrow (and Cancel) return to that schedule.

## 1.9.5 — 2026-10-17

- The app is now named HESMS (Hospital Employee and Scheduling Management System), everywhere: the
  app, the setup (HESMS-Setup-<version>.exe), the Server Manager, the shortcuts, Windows' Apps list,
  the services (HESMS-API, HESMS-Web) and scheduled tasks. Updating moves a server from C:\HHESMS to
  C:\HESMS (settings, certificates, logs and the database connection come along; the database itself
  is untouched) and replaces the HHESMS services, tasks and shortcuts. Everyone signs in again once
  after the update; each browser's preferences carry over.
- Create Schedule and Presets: several sub-departments can be ticked (e.g. ICU and ER of Nursing);
  ticking a main department ticks all of its sub-departments, and unticking one leaves the others.
- Presets: the editor is as tall as Create Schedule's, its employee list scrolls and Back / Save
  preset stay at the bottom.
- Employees: the list's search, filters and sorting come back only when returning from an employee;
  opened from the menu, it starts cleared.
- Printed schedule: the Name column is wider (60 mm, was 42) and the Totals columns narrower (12 mm,
  was 15), their headings a little smaller so they take no more room.
- Schedule, on screen and printed: Total Day / AM / PM / Night Shift are in italics.
- Schedule and printed schedule: a holiday's day heading is boxed in its kind's color instead of
  tinted (on screen, its name still shows on hover).
- Printed schedule: above the table, on the left the legend over the schedule's name, on the right
  a "Remarks and Holidays" box on the table's top right corner (both were beside the header). They
  take no room of their own: they grow upward beside the header.
- Printed schedule: both are square-cornered outlined boxes, labeled over their top left corner in
  red italics: "Legend (Shift Code/Time Range)" lists the codes ("• D - 8AM–5PM", three columns,
  no colored tiles); "Remarks and Holidays" lists the holidays ("• 08/21/2026 - Ninoy Aquino
  Day"), then the notes. It's always there, at least 78 x 20 mm (empty with nothing to list).
- Printed schedule: at the bottom right, "v.: <version> Build Date: <date>" and "Date Time Printed:
  <time> <date>", in the confidentiality note's style; Print Settings › Show confidentiality note
  shows or hides both.

## 1.8.5 — 2026-10-16

- The sidebar's name and logo are set in the setup (its new Sidebar page), no longer in Settings;
  an update shows the current ones, to keep or change. The first update to this version brings over
  the ones set in Settings.
- Setup, new install: a Database page asks for the database's name (required); backups are named
  after it (<name>-<date>.archive.gz). An update keeps its database and doesn't ask.
- Positions: the authority level is now the designation level: Head, Unit Head, Level II (Elevated)
  or Level I (Baseline) (was a number; 1 became Head, 2 Unit Head, the rest Level I).
- Create Schedule: the employees are listed by designation level, then department, then position (as
  the Positions page lists them), then ID number — and the new schedule keeps that order.

## 1.8.0 — 2026-10-16

- Shift Codes: each time range can be for chosen departments (and their sub-departments), or all; a
  code can count toward several schedule totals.
- Schedule legend: the code's full name and only the times for the schedule's department and its
  sub-departments. Printed legend: the times, or the name for a code without times.
- Positions: an authority level (1 first); a new schedule lists its employees by it.
- Schedule: the day cells work like a spreadsheet. A click selects a cell (drag, Shift+click or
  Shift+arrows for a block, Ctrl+click to add one; the arrows move); Ctrl+C, Ctrl+X, Ctrl+V and Delete
  copy, cut, paste (also from Excel) and clear. The shift list opens on Enter, a double-click, a
  second click or typing a code (which searches it); on a phone, a tap. Selected cells are tinted
  over their shift's colors too. A shift picked from the list goes into every selected cell.
- Schedule: copied cells get a moving dashed border (teal) and cut ones an orange one, with "Copied
  / Cut N cells" by the title, until pasted or Esc. Cut cells stay until pasted, then move (one
  Undo).
- Schedule: Ctrl+Z undoes the last unsaved change (shifts, adding or removing employees, the
  order), Ctrl+Y redoes it; the toolbar's Undo button replaces Discard changes. Leaving with unsaved
  changes asks first.
- Schedule: the Employees button is gone. "Add employee" is a row under the last employee; each
  row has a remove button at its left (asks first).
- "Update names & positions" also takes the signatories' names and positions again.
- Create Schedule: a name the half already has gets the next number ("Accounting 2"), in the name
  field — the default one, or one typed in as you leave the field.
- Schedule: one "Schedule details" button (and dialog) for the name — schedules can now be renamed —,
  signatories, notes and positions on the printout, instead of three separate ones.
- Printed schedule: the month heading green and Totals black (white text), No., ID, Name and the days
  white with blue weekday names, the totals rows white, rows a little lower; "*confidential* SCHEDULE
  …" at the bottom left (Print Settings › Show confidentiality note).
- Employees: filter by several departments (a one-line button opening a checklist with search; a main
  department takes its sub-departments along); the search, filters and sorting are kept when coming back
  to the list, and Clear resets them.
- Biometric devices: shown by name — the one the device reports, or one given with Rename — instead
  of the serial number, also in the log.

## 1.7.0 — 2026-10-14

- Employee import: a row whose ID No. is already an employee's now updates them with what it says
  differently - each listed (e.g. "Status: Active → Resigned") and ticked; untick the ones to leave as
  they are. Blank cells change nothing. A status change takes effect today and, like department and
  position changes, goes in the employee's history ("Imported from Excel").

## 1.6.0 — 2026-10-13

- Settings › Biometric devices: a log of the 20 latest punches, below Unmatched punches - when, who (or
  the User ID when no employee has it), in or out, how, and from which device. It updates as punches
  arrive.

## 1.5.0 — 2026-10-13

- Employees: the License No. column sorts - missing license numbers first, then by number.
- Employee import: a required Status column (as on the Status page; it takes effect on the Date
  Hired). A status like Trainee needs no Department.

## 1.4.0 — 2026-10-13

- Employees with a licensed position (e.g. nurses) can be added, edited and imported without their
  license number and validity date; fill them in later. Positions: "Licensed position" (was "Requires
  a PRC license number").
- Home › Duties today: the sky is back to a band across the top of the card, and its dialogs are
  plain. Under each person's shift time: "Clocked in" (green), "Clocked out" (red) or "Not clocked
  in" (grey), no times, instead of a dot.
- "Period" is now "Half" everywhere: 1st Half (1–15) and 2nd Half (16–end of the month).
- Printed schedule: the signatories' text is a little larger.
- Schedule: "Clear shown shifts" asks first. What it clears stays unsaved until Save, so Discard
  changes brings it back.
- Shift Codes: "All employees" is replaced by "Departments" - pick the departments whose employees
  (sub-departments included) can all be given the code, or "Assign to all departments". Codes that
  were for all employees are now for every department.

## 1.3.0 — 2026-10-12

- Clock-in / clock-out notices appear at the top of the screen, newest first.
- Home › Duties today: each person shows their shift's time and a dot for whether they've clocked in
  (green) or not yet (grey); the latest clock-in is first, then by shift start. "View all with duty
  today" lists everyone in that order or by department, moving people as they clock in. "Not on duty"
  is now a button below, opening those on leave / off and those with no shift yet side by side.
- Settings › General › This device: "Automatic dark mode" - dark from 6 PM to 6 AM, light otherwise.
- Settings is open to everyone for this device's preferences; the shared settings (sidebar branding,
  weather, biometric devices) need "Settings: shared" in the access matrix - View to see, Edit to change.
- Employees and Doctors Directory: Import from Excel. Download the template, fill it in, choose the file:
  every row is checked first (nothing saved), then the ready ones are imported. Rows whose ID No. (or,
  for doctors, name) is already there are skipped; rows with problems are listed with why. Dates are
  month/day/year, e.g. 10/27/1979.

## 1.2.3 — 2026-10-12

- The setup, the app server and the Server Manager use the web app's logo as their icon.

## 1.2.2 — 2026-10-11

- On a phone, the menu slides in from the left instead of popping up.

## 1.2.1 — 2026-10-11

- Schedule › Browse schedules on a phone: a card per schedule (its working days, then its shift and
  day totals) instead of a table too wide for the screen.
- Schedule on a phone: the toolbar's actions wrap cleanly, with Save at the right.

## 1.2.0 — 2026-10-11

- Home › Duties today: each person's clock-in and clock-out times for their shift (late ones in orange),
  for roles given "Duties today: clock-in / clock-out times" in the access matrix.
- Home › Weather: today's weather above Duties today - now, high/low, rain chance, sunrise/sunset and
  hour by hour to tomorrow morning (Open-Meteo, free, no key; fetched by the server, kept 30 minutes).
  Location in Settings › General; "Weather" in the access matrix. Needs internet on the server.
- Home › Duties today: the whole card is a sky for the time of day (dawn, morning, noon, afternoon, dusk,
  night) with the sun or moon, and cloud and rain from the weather; its panels, text and dialogs
  follow the sky. Switching its On duty / Not on duty tabs slides the panel in.
- Schedule › Browse schedules: each period is a card; its table groups the totals under Shifts and
  Days with short headings (full names on hover), fades zeros, highlights Working days, marks
  schedules with no shifts yet, and keeps the schedule column in place while the totals scroll.
- Sidebar: the version under the logo and name.
- Create Schedule: the period stands out; less explanatory text there, in the preset dialog and on the
  schedule page (its toolbar's tooltips, the Notes and Signatories dialogs).

## 1.1.3 — 2026-10-11

- Remote access with a Tailscale name (….ts.net): its certificate now comes from the Tailscale on the
  server (renewed by a task at start-up and weekly). Before, the web server could ask Let's Encrypt
  itself, which fails for a private server (ERR_SSL_PROTOCOL_ERROR, then an hour's lock-out).

## 1.1.2 — 2026-10-11

- Logs: the app server no longer logs passing health checks (the Server Manager asks every few seconds,
  which buried everything else); failing ones still are.

## 1.1.1 — 2026-10-11

- The 1.1.0 setup carried the previous version's screens: the Doctors Directory still kept doctors in each
  browser, and new employees were still offered E-0xx IDs. 1.1.1 brings the 1.1.0 screens - the
  directory on the server (doctors a browser still holds can be moved there) and whole-number IDs.

## 1.1.0 — 2026-10-11

- Backups say why they failed; a failed backup before an update asks whether to update anyway.
- Doctors Directory: doctors and their credentials are now kept in the database, shared by every
  computer and included in the backups (before, each browser kept its own). Doctors a browser still
  holds can be moved to the server once, from the Doctors Directory.
- Doctors Directory: no sample doctors any more — it starts empty.
- Employees: ID numbers are whole numbers from 1 (the same as the biometric devices' User IDs). A new
  employee's ID is filled in with the next number; leading zeros are dropped (007 becomes 7).
- Server Manager: an Addresses tab to change the server's local address (and Tailscale's) without the setup;
  its own icon (a server), told apart from the app's; shorter messages; "Open HHESMS" always opens the
  server's address.
- Logs: MongoDB starts a new log each time it starts, and its logs older than 30 days are removed.
- Setup: shows what's new when updating; "Start HHESMS now" and "Open HHESMS in the browser" on its
  last page; the weekly backup's day and time can be chosen; the backup folders are checked.

## 1.0.0 — 2026-10-11

- First release with the setup program and the HHESMS Server Manager.
