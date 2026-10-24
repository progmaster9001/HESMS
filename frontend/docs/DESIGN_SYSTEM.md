# HESMS design system

How the app looks, and where each decision lives. The look is a flat, restrained enterprise style:
neutral surfaces, one green accent, no gradients, glows or decorative shapes, soft shadows only on
things that float.

Sources of truth, and nothing else:

| What | Where |
| --- | --- |
| Type, spacing, corners, shadows, component defaults | `src/theme/theme.js` (Mantine theme) |
| Colour roles, page chrome, the 4px step | `src/theme/tokens.css` |
| Status meanings in JS (`color` props) | `src/theme/status.js` |
| Font files | `@fontsource-variable/inter`, imported in `src/App.jsx` |

CSS modules use the variables these generate. A raw number or colour in a CSS module needs a reason
(see Exceptions).

## Browsers

Windows 7 machines run at most Chrome / Edge 109 (and Firefox 115 ESR); the build targets those
(`vite.config.js`). So:

- No `color-mix()` in new CSS. (Old CSS still has some; `postcss/colorMixFallback.cjs` gives Chrome
  109 a plain colour instead, usually a stronger one than the real mix.) Use a palette variable or one
  of Mantine's `--mantine-color-<name>-light` rgba variants.
- `light-dark()` is fine in a declaration (`postcss-preset-mantine` turns it into per-scheme rules),
  but not inside a custom property; define those per scheme instead, as tokens.css does.
- No CSS nesting, `:has()` only where its absence is harmless.

## Typography

Inter (variable, self-hosted), falling back to the system UI font.

| Use | Size | Mantine |
| --- | --- | --- |
| Dense labels only (the schedule grid, sort arrows, a phone's mini calendar) | 11px | `--app-font-size-2xs` |
| Supporting text, metadata, table captions | 12px | `size="xs"` / `--mantine-font-size-xs` |
| Body, form labels and controls, navigation, table cells | 14px | `size="sm"` / `--mantine-font-size-sm` |
| Emphasised body | 16px | `size="md"` |
| Subsection heading | 18px | `<Title order={4}>` |
| Section heading | 20px | `<Title order={3}>` |
| Page title (in a page's toolbar) | 24px | `<Title order={2}>` |
| Standalone page title (sign-in) | 28px | `<Title order={1}>` |

- Weights: 400 body, 500 labels and navigation, 600 headings and emphasis, 700 key numbers only.
- Line height 1.45–1.55 for text (the theme's `lineHeights`); headings 1.25–1.4.
- No letter-spacing, except uppercase micro-labels (+0.04em).
- Numbers in tables use tabular figures (set globally on `.mantine-Table-table`); use
  `font-variant-numeric: tabular-nums` for other aligned numbers.
- Never size or colour alone to carry meaning.

## Spacing

A 4px grid. Mantine's scale plus one smaller step:

| Token | Size | Typical use |
| --- | --- | --- |
| `--app-space-2xs` | 4px | icon to text, chip padding |
| `xs` | 8px | compact gaps, button groups |
| `sm` | 12px | gaps inside a card, between related fields |
| `md` | 16px | standard gap, card padding, form field rows |
| `lg` | 24px | between sections, page padding |
| `xl` | 32px | major separation |

Page chrome (page padding, toolbar gaps) uses tokens.css' `--app-page-*` / `--app-form-content-*`.

## Corners and elevation

- Radius: `md` (6px) for controls, cards and table containers — the default; `lg` (8px) for dialogs,
  popovers and large panels; `sm` (4px) for badges and small chips; `50%` for avatars and dots.
- Cards are flat: a 1px `--app-border` on `--app-surface`, no shadow.
- Shadows (`--mantine-shadow-*`) only on what floats above the page: menus, popovers, dialogs, toasts.

## Colour roles

Use the role, not a palette colour, in CSS modules:

| Role | Token |
| --- | --- |
| Page canvas | `--app-shell-bg` |
| Card, dialog, sidebar | `--app-surface` |
| Quieter area in a card (table head, well) | `--app-surface-subtle` |
| Hovered row or item | `--app-hover` (a data table's row: `--app-hover-accent`) |
| Selected item | `--app-selected` |
| Borders, dividers | `--app-border` (between table rows: `--app-border-subtle`) |
| A wash over a surface (weekends, today, a total) | `--app-tint-neutral` / `--app-tint-accent` |
| Text and rings on the green | `--app-on-brand` / `--app-on-brand-muted` / `--app-on-brand-ring` |
| Chart series | `--viz-*` (one palette, light and dark, in tokens.css) |
| Text / secondary text | `--app-text` / `--app-text-muted` |
| Primary actions, the open nav item, key accents | Mantine primary (`teal`): `--mantine-primary-color-filled` |

Green is the accent, not a background: primary buttons, the active nav item, focus rings, the Home
greeting and an employee's name bar. Everything else is neutral.

### Status

One colour per meaning across every module, always with a word or icon:

| Meaning | JS (`STATUS_COLORS`) | CSS |
| --- | --- | --- |
| Success, active, done | `teal` | `--app-success` / `--app-success-bg` |
| Warning, expiring, needs attention | `orange` | `--app-warning` / `--app-warning-bg` |
| Error, expired, destructive | `red` | `--app-danger` / `--app-danger-bg` |
| Information | `blue` | `--app-info` / `--app-info-bg` |
| Neutral, inactive, other | `gray` | `--app-neutral` / `--app-neutral-bg` |

Badges use `variant="light"` with these colours. Indigo and grape are reserved for shift periods
and other categories that are not a status. A count pill in a category's colour (a status, a
tally) takes `pillVars(color)` from `src/theme/status.js`.

No `color-mix()` anywhere: Windows 7's Chrome / Edge 109 don't have it (the colour just goes
missing). For a wash over a surface that must stay opaque, layer a tint on it:
`background-image: linear-gradient(var(--app-tint-accent), var(--app-tint-accent))`.

## Components

Mantine first. Variants are few and purposeful:

- Buttons: `filled` (the one primary action of a view), `default` (secondary), `subtle` / `light`
  (tertiary, toolbars), `color="red"` (destructive, usually after a confirm).
- Controls: `size="sm"` (36px) standard; `size="xs"` only in dense toolbars and table cells.
- Inputs in dialogs and forms: `variant="filled"`.
- Dialogs: `src/components/Modal.jsx` (closes on Back), `radius="lg"`, `padding="xl"`, centered.
- Pages: `src/components/PageCard.jsx` (the card, flattened on a phone; `PageBody` for padded
  content) with `src/components/PageHeader.jsx` at its top — every page starts the same way: its
  `title`, a one-line `description`, `meta` beside the title (a count badge), `actions` at the right
  (the page's main buttons, or its search and filters with `actionsAtEnd`), `tabs` (FolderTabs) on the
  bottom line, `sticky` to stay in view. `plain` is for a page that isn't a card (Schedule's list).
  The exceptions: Home (its greeting), an employee's own page and the schedule editor (their own
  headers, with a Back button).
- Outcomes: `notify.success()` / `notify.error()` (`src/components/notify.js`) for a save or delete
  whose result isn't otherwise visible (a dialog that closed, a row that went away). A problem to fix
  in a form stays in the form, by its field.
- Content panels: `src/components/Panel.jsx` — a flat bordered surface with a heading (`title`,
  `subtitle`, `icon`, `aside` for a count badge or buttons). Home's cards (`HomeCard`) and an employee's
  Attendance & shifts tab are built from it; use it for any new card-like block.
- Forms laid out in sections (an employee's Basic info): headings and rules, not nested cards; fields
  on a 1–3 column grid sized by the form's own width (container queries).
- Loading: Mantine's `<Loader>` (and a Button's `loading`, LoadingOverlay) — the theme makes its
  default the stethoscope (`src/components/StethoscopeLoader.jsx`), so use those, never a spinner
  of your own. It keeps animating with "Disable animations" on, so a wait still looks like one.

## Exceptions (raw values on purpose)

- The printed schedule and its previews (`PrintSheet`, `PrintPage`, `PrintPreview`, the print
  dialog's sketch): millimetres and points, black on white, for paper.
- A shift code's own colours (`ShiftBadge`, schedule cells): chosen per code by the user.
- The weather card's sky and sun: an illustration.
- The schedule table is drawn light in either colour scheme, like the printout (its own colours in
  `ScheduleTable.module.css` `.scroller`).
- The sign-in page and the Home greeting are green in either colour scheme.

## Migration status

Done: the theme and tokens (this file); the glow, gradients and button sheen removed (shell,
sidebar, Home, an employee's page, Employee Management's numbers, sign-in).

Also done: an employee's Basic info and Attendance & shifts tabs, and Home (both on `Panel`).

Also done: every list and settings page on `PageCard` + `PageHeader` (Employees, Departments,
Positions, Salaries, Status, Configuration, Shift Codes, Print Settings, Schedule's list, Doctors,
Holidays, Users, Settings); Settings and Users (with FolderTabs) on the roles and scales.

Also done: Employee Management, Schedules, Shift Codes, Home, Holidays and the Doctors directory —
their CSS modules on the scales and roles (no raw colours, sizes or `color-mix()` outside the
exceptions), alerts and status badges on `STATUS_COLORS`, saves and deletes on `notify` (an
employee's form no longer has its own "✓ Changes saved" line), simple inline styles as Mantine
style props. Checked in light and dark mode, desktop and phone.

Also done: the sign-in page, the shell (sidebar, app bar) and the clock-in snackbars. Every CSS
module is now on the tokens; only the exceptions above keep raw values.
