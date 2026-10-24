import { APPROVER_LABEL, activeStanding, blankSignatoryPosition, scheduleSignatorySlots } from './domain.js';

/**
 * What a schedule prints, worked out once and kept on it so later changes elsewhere never rewrite a
 * schedule already made: its signature lines (`Schedule.signatories`) and each employee's row
 * (`Schedule.employeeLines`: ID, name and position).
 *
 * A schedule's signature lines as they print — { label, name, title } each, at most five: the
 * employees picked for it (labelled in order), the standing signatories switched on in Print
 * Settings, then the approver. Worked out when the schedule is created (or its Signatories are
 * saved) and kept on it (`Schedule.signatories`), so a later change to a name, a position, the
 * approver or Print Settings never rewrites a schedule already made.
 *
 * Mirrors the frontend's buildSignatories (frontend/src/ScheduleTable/scheduleUtils.js): the
 * name in Print Settings' order and letters, followed by the suffix of the position held on the
 * period's last day.
 */

/** `text` in the chosen case ('none' | 'upper' | 'title'), all of it. */
export function caseText(text = '', nameCase = 'none') {
  if (!text || nameCase === 'none') return text;
  if (nameCase === 'upper') return text.toLocaleUpperCase();
  return text.toLocaleLowerCase().replace(/(^|[\s\-'’.(])(\p{L})/gu, (_, before, letter) => before + letter.toLocaleUpperCase());
}

/** A typed-in name in the chosen case: only before the first comma (a suffix after it stays). */
export function printName(name = '', nameCase = 'none') {
  if (!name || nameCase === 'none') return name;
  const comma = name.indexOf(',');
  if (comma < 0) return caseText(name, nameCase);
  return caseText(name.slice(0, comma), nameCase) + name.slice(comma);
}

/**
 * "Juan T. Dela Cruz Jr." ('first') or "Dela Cruz Jr., Juan T." ('last'), in `nameCase` — the suffix
 * (Jr., III…) stays with the last name.
 */
export function printedName(employee, format = 'first', nameCase = 'none') {
  const first = employee?.firstName?.trim();
  const suffix = employee?.nameSuffix?.trim();
  const last = [employee?.lastName?.trim(), suffix].filter(Boolean).join(' ');
  const middle = employee?.middleName?.trim();
  const initial = middle ? `${middle[0].toUpperCase()}.` : '';
  let name;
  if (!first && !employee?.lastName?.trim()) name = employee?.name ?? '';
  else if (format === 'last' && first && last) name = `${last}, ${[first, initial].filter(Boolean).join(' ')}`;
  else name = [first, initial, last].filter(Boolean).join(' ');
  return caseText(name, nameCase);
}

/** The position an employee held on `dateKey`, from their transfer history. */
export function positionAsOf(employee, dateKey) {
  for (const entry of employee.positionHistory ?? []) {
    if (entry.date > dateKey) return entry.fromPosition || employee.position;
  }
  return employee.position;
}

/**
 * Each employee's row as it shows on the schedule (`name`, "Jose T. Uy, RN") and as it prints
 * (`printName`, in Print Settings' order and letters), with their ID number and the position they
 * held on the period's last day. `employees`: lean records, in roster order.
 */
export function buildEmployeeLines({ employees, positions, print, asOfDateKey }) {
  const suffixes = new Map(positions.map((p) => [p.name, p.suffix ?? '']));
  return employees.map((employee) => {
    const position = positionAsOf(employee, asOfDateKey) || '';
    const suffix = suffixes.get(position);
    const withSuffix = (name) => (suffix ? `${name}, ${suffix}` : name);
    return {
      employeeId: String(employee._id),
      idNo: employee.idNo ?? '',
      name: withSuffix(printedName(employee)),
      printName: withSuffix(printedName(employee, print.employeeNameFormat, print.employeeNameCase)),
      position,
    };
  });
}

function employeeLine(employee, label, asOfDateKey, suffixes, print) {
  const title = positionAsOf(employee, asOfDateKey) || employee.position || '';
  const name = printedName(employee, print.signatoryNameFormat, print.signatoryNameCase);
  const suffix = suffixes.get(title);
  return { label, name: suffix ? `${name}, ${suffix}` : name, title };
}

/**
 * `employees`: the signatories' and standing signatories' records (lean); `positions`: every
 * position (for suffixes); `print`: Print Settings; `asOfDateKey`: the period's last day.
 */
export function buildSignatoryLines({ signatoryIds = [], employees, positions, print, asOfDateKey }) {
  const byId = new Map(employees.map((e) => [String(e._id), e]));
  const suffixes = new Map(positions.map((p) => [p.name, p.suffix ?? '']));
  const standing = activeStanding(print);
  const standingIds = new Set(standing.filter((s) => !s.custom).map((s) => String(s.employeeId)));
  const labels = print.signatoryLabels ?? [];

  // People, and blank-name signatories (just a position: an empty name line to write on).
  const chosen = signatoryIds
    .map(String)
    .filter((id) => !standingIds.has(id))
    .map((id) => {
      const position = blankSignatoryPosition(id);
      return position !== null ? { blank: position } : byId.get(id);
    })
    .filter(Boolean)
    .slice(0, scheduleSignatorySlots(print))
    .map((entry, index) =>
      entry.blank !== undefined
        ? { label: labels[index] ?? '', name: '', title: entry.blank }
        : employeeLine(entry, labels[index] ?? '', asOfDateKey, suffixes, print)
    );
  const standingLines = standing
    .map((s) => {
      if (s.custom) return { label: s.label, name: printName(s.name, print.signatoryNameCase), title: s.title ?? '' };
      const employee = byId.get(String(s.employeeId));
      return employee ? employeeLine(employee, s.label, asOfDateKey, suffixes, print) : null;
    })
    .filter(Boolean);
  const approver = {
    label: APPROVER_LABEL,
    name: printName(print.approverName ?? '', print.signatoryNameCase),
    title: print.approverTitle || 'Medical Director',
  };
  return [...chosen, ...standingLines, approver];
}
