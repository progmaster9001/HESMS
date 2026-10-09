import { buildScheduleView, printedName, suffixOf, withSuffix } from '../ScheduleTable/scheduleUtils';
import { APPROVER_LABEL, MAX_SIGNATORIES, signatoryLabel } from '../ScheduleTable/printUtilsProperties';

/**
 * A made-up schedule for Print Settings' Test print: random names, positions, shifts, holidays,
 * notes and signatories — new ones every time — printed with the settings as they are in the form
 * (saved or not), always under an example logo and signed by made-up people. Nothing is saved.
 */

/** A placeholder letterhead: a red cross and a made-up hospital's name. */
export const EXAMPLE_LOGO = `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="780" height="120" viewBox="0 0 780 120">
  <circle cx="60" cy="60" r="52" fill="#fff" stroke="#c92a2a" stroke-width="6"/>
  <rect x="48" y="26" width="24" height="68" rx="3" fill="#c92a2a"/>
  <rect x="26" y="48" width="68" height="24" rx="3" fill="#c92a2a"/>
  <text x="132" y="58" font-family="Georgia, 'Times New Roman', serif" font-size="38" font-weight="700" fill="#1a1a1a">Sample General Hospital</text>
  <text x="134" y="90" font-family="Arial, sans-serif" font-size="18" fill="#555">123 Example Street, Sample City · (012) 345 6789 · Example only</text>
</svg>`)}`;

const FIRST = ['Maria', 'Jose', 'Ana', 'Juan', 'Rosa', 'Mark', 'Grace', 'Paolo', 'Liza', 'Ramon', 'Joy', 'Carlo', 'Bea', 'Noel', 'Faith', 'Miguel', 'Hazel', 'Dennis', 'Kristine', 'Rey'];
const MIDDLE = ['Santos', 'Reyes', 'Cruz', 'Bautista', 'Garcia', 'Mendoza', 'Torres', 'Flores', 'Ramos', 'Villanueva', 'Aquino', 'Castillo'];
const LAST = ['dela Cruz', 'Navarro', 'Gonzales', 'Lim', 'Tan', 'Mercado', 'Pascual', 'Soriano', 'Domingo', 'Valdez', 'Salazar', 'Ocampo', 'Rivera', 'De Guzman', 'Morales', 'Aguilar'];
const DEPARTMENTS = ['Nursing — Ward 3', 'Emergency Room', 'Intensive Care Unit', 'Pharmacy', 'Laboratory', 'Radiology'];
const GROUPS = ['Day Group A', 'Morning Team', 'Night Group B', 'Weekend Rotation', 'Station 2 Staff'];
const HOLIDAYS = ['Founding Anniversary', 'Feast Day', 'Special Holiday', 'National Heroes Day', 'Local Charter Day'];
const HOLIDAY_TYPES = ['regular', 'specialNonWorking', 'specialWorking'];
const NOTES = [
  'Holiday duty is paid double. Swap requests go through the head nurse.',
  'Wear complete uniform and ID at all times.\nReport sick leaves before the shift starts.',
  'Trainees follow their preceptor’s schedule.',
  'Overtime needs the department head’s approval in advance.',
];
const FALLBACK_POSITIONS = [
  { name: 'Staff Nurse', suffix: 'RN' },
  { name: 'Nursing Attendant', suffix: '' },
  { name: 'Head Nurse', suffix: 'RN' },
  { name: 'Medical Technologist', suffix: 'RMT' },
];
// Used only when no shift codes are set up yet.
const FALLBACK_CODES = [
  { id: 'test-D', code: 'D', name: 'Day shift', background: '#f4a46a', color: '#000000', group: 'present', period: 'day', ranges: [{ id: 'r', start: '08:00', end: '17:00' }] },
  { id: 'test-N', code: 'N', name: 'Night shift', background: '#4c6ef5', color: '#ffffff', group: 'present', period: 'night', ranges: [{ id: 'r', start: '22:00', end: '06:00' }] },
  { id: 'test-OFF', code: 'OFF', name: 'Day off', background: '#ffffff', color: '#e03131', group: 'phyOff', period: '', ranges: [] },
];

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (low, high) => low + Math.floor(Math.random() * (high - low + 1));

function fakePerson(n, positions) {
  const position = pick(positions);
  return {
    id: `test-${n}`,
    idNo: `E-${String(between(1000, 9999))}`,
    firstName: pick(FIRST),
    middleName: pick(MIDDLE),
    lastName: pick(LAST),
    position: position.name,
    positionHistory: [],
  };
}

/** What the Test print dialog sets, to start with. */
export const TEST_PRINT_DEFAULTS = { employees: 12, signatories: 3, holidays: true, notes: true, legend: true, positions: true };
export const MAX_TEST_EMPLOYEES = 40;

/**
 * Everything SchedulePrint needs for a test page: { schedule, settings, signatories, positions,
 * notes, showPositions, holidays }. `settings`: the form's settings; `shiftCodes`, `positions`: the
 * real ones (for codes and suffixes). `options` (the Test print dialog): how many `employees` and
 * `signatories` (1–5, the last being the approver), and whether `holidays`, `notes`, the `legend`
 * and each employee's `positions` are printed.
 */
export function buildTestPrint({ settings, shiftCodes = [], positions = [], options = TEST_PRINT_DEFAULTS }) {
  const employeeCount = Math.min(MAX_TEST_EMPLOYEES, Math.max(1, Math.round(options.employees) || 1));
  const signatoryCount = Math.min(MAX_SIGNATORIES, Math.max(1, Math.round(options.signatories) || 1));
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const period = now.getDate() <= 15 ? 1 : 2;

  const roles = positions.length ? positions : FALLBACK_POSITIONS;
  const codes = shiftCodes.length ? shiftCodes : FALLBACK_CODES;
  // Two or three working shifts for the whole schedule (as a real one would use), plus days off and leave.
  const working = codes
    .filter((c) => c.ranges?.length && !c.consumesLeaveCredit)
    .sort(() => Math.random() - 0.5)
    .slice(0, between(2, 3));
  const off = codes.find((c) => c.code.toUpperCase() === 'OFF') ?? codes.find((c) => !c.ranges?.length && !c.consumesLeaveCredit);
  const leave = codes.filter((c) => c.consumesLeaveCredit).slice(0, 1);

  const employees = Array.from({ length: employeeCount }, (_, n) => ({ ...fakePerson(n, roles), shiftCodeIds: codes.map((c) => c.id) }));
  const record = { departmentId: 'test-department', year, month, period, name: pick(GROUPS), employeeIds: employees.map((e) => e.id) };
  const departments = [{ id: 'test-department', name: pick(DEPARTMENTS) }];

  // Each person mostly on one shift, weekends usually off, the odd leave day.
  const blank = buildScheduleView({ schedule: record, departments, employees, shiftCodes: codes, shifts: {} });
  const shifts = Object.fromEntries(
    employees.map((e) => {
      const usual = pick(working.length ? working : codes);
      return [
        e.id,
        Object.fromEntries(
          blank.days.map((day) => {
            const roll = Math.random();
            let code = usual;
            if (day.isWeekend && off && roll < 0.7) code = off;
            else if (leave.length && roll < 0.04) code = pick(leave);
            else if (working.length > 1 && roll < 0.15) code = pick(working);
            return [day.key, code.code];
          })
        ),
      ];
    })
  );
  const schedule = { ...buildScheduleView({ schedule: record, departments, employees, shiftCodes: codes, shifts }), name: record.name, employeeLines: [] };

  // One or two holidays somewhere in the period.
  const holidays = Array.from({ length: options.holidays ? between(1, 2) : 0 }, (_, i) => ({
    id: `test-holiday-${i}`,
    name: pick(HOLIDAYS),
    date: pick(schedule.days).key,
    type: pick(HOLIDAY_TYPES),
    repeatsYearly: false,
    active: true,
  }));

  // Signatories: made-up people, labelled like the lines picked per schedule; the last one approves.
  const signatories = Array.from({ length: signatoryCount }, (_, i) => {
    const person = fakePerson(100 + i, roles);
    const name = printedName(person, settings.signatoryNameFormat, settings.signatoryNameCase);
    const approver = i === signatoryCount - 1;
    return {
      id: `test-signer-${i}`,
      label: approver ? APPROVER_LABEL : signatoryLabel(settings, i),
      name: withSuffix(name, suffixOf(roles, person.position)),
      title: person.position,
    };
  });

  return {
    schedule,
    // The example letterhead, never the real one; what's shown follows the dialog.
    settings: { ...settings, headerImage: EXAMPLE_LOGO, showLegend: options.legend, showHolidays: options.holidays },
    signatories,
    positions: roles,
    notes: options.notes ? pick(NOTES) : '',
    showPositions: options.positions,
    holidays,
  };
}
