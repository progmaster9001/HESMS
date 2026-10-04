import { ADMIN_ROLE, DEFAULT_POLICY } from '../lib/domain.js';
import { sampleSalaryClassifications, sampleShiftCodes, sampleStatuses } from './sampleData.js';

/**
 * SIMULATED HOSPITAL for `npm run simulate` (development only — nothing here is real).
 * ---------------------------------------------------------------------------------------
 * Builds a production-sized data set as plain objects with seed KEYS for ids (like
 * sampleData.js): 13 departments, ~45 positions, `employees` staff with realistic histories
 * (hires, resignations, maternity leaves, trainees, transfers, promotions, PRC renewals, leave
 * credits) and `months` months of half-month schedules filled with rotating shifts, holidays,
 * sick leave, absences and day-off requests — plus the next period, already planned.
 *
 * Random but reproducible: the same `seed` (and day) always gives the same hospital.
 *
 *   const data = buildSimulationData({ employees: 250, months: 6, seed: 1 });
 */

/* ------------------------------------------------------------------ */
/* Randomness and dates                                                */
/* ------------------------------------------------------------------ */

/** A small seeded PRNG (mulberry32): rng() → [0, 1). */
function createRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 24 * 60 * 60 * 1000;
const pad2 = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseKey = (key) => new Date(`${key}T00:00:00`);
const addDays = (d, days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
const addMonths = (d, months) => new Date(d.getFullYear(), d.getMonth() + months, d.getDate());
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);

/* ------------------------------------------------------------------ */
/* Organisation                                                        */
/* ------------------------------------------------------------------ */

// `kind` picks the shift pattern; `weight` is the share of the headcount.
const DEPARTMENTS = [
  { id: 'accounting', name: 'Accounting', parentId: '', kind: 'office', weight: 4 },
  { id: 'offices', name: 'Offices', parentId: '', kind: 'office', weight: 6 },
  { id: 'nursing', name: 'Nursing', parentId: '', kind: 'office', weight: 3 },
  { id: 'nursing-icu', name: 'ICU', parentId: 'nursing', kind: 'nursing', weight: 10 },
  { id: 'nursing-er', name: 'ER', parentId: 'nursing', kind: 'nursing', weight: 12 },
  { id: 'nursing-ward', name: 'Ward', parentId: 'nursing', kind: 'nursing', weight: 20 },
  { id: 'dietary', name: 'Dietary', parentId: '', kind: 'dietary', weight: 7 },
  { id: 'drivers', name: 'Drivers-with OC', parentId: '', kind: 'drivers', weight: 4 },
  { id: 'laboratory', name: 'Laboratory', parentId: '', kind: 'roundTheClock', weight: 8 },
  { id: 'pharmacy', name: 'Pharmacy', parentId: '', kind: 'roundTheClock', weight: 6 },
  { id: 'radiology', name: 'Radiology', parentId: '', kind: 'roundTheClock', weight: 5 },
  { id: 'housekeeping', name: 'Housekeeping', parentId: '', kind: 'roundTheClock', weight: 10 },
  { id: 'maintenance', name: 'Maintenance', parentId: '', kind: 'office', weight: 5 },
];
const SAMPLE_MAIN_DEPARTMENTS = ['accounting', 'offices', 'nursing', 'dietary', 'drivers', 'laboratory'];
const NEW_MAIN_DEPARTMENTS = ['pharmacy', 'radiology', 'housekeeping', 'maintenance'];

// Each department's head (one person, can sign schedules) and its staff positions by weight.
// Nursing's sub-departments share the "nursing-unit" plan (positions belong to Nursing itself).
const STAFFING = {
  accounting: { head: 'Accounting Supervisor', staff: [['Accountant', 3], ['Senior Accountant', 1], ['AP Specialist', 2], ['AR Specialist', 2], ['Payroll Officer', 2]] },
  offices: { head: 'Office Manager', staff: [['HR Officer', 2], ['Admin Assistant', 3], ['Records Clerk', 2], ['Billing Clerk', 2], ['Admitting Clerk', 2]] },
  nursing: { head: 'Chief Nurse', staff: [['Nurse Supervisor', 1]] },
  'nursing-unit': { head: 'Head Nurse', staff: [['Staff Nurse', 7], ['Nurse Aide', 3]] },
  dietary: { head: 'Dietitian', staff: [['Cook', 3], ['Kitchen Aide', 3], ['Food Server', 3]] },
  drivers: { head: 'Transport Supervisor', staff: [['Driver', 4], ['Ambulance Driver', 3], ['Dispatcher', 1]] },
  laboratory: { head: 'Lab Supervisor', staff: [['Medical Technologist', 5], ['Lab Aide', 2], ['Phlebotomist', 2]] },
  pharmacy: { head: 'Chief Pharmacist', staff: [['Pharmacist', 3], ['Pharmacy Assistant', 3]] },
  radiology: { head: 'Chief Radiologic Technologist', staff: [['Radiologic Technologist', 3], ['X-ray Aide', 1]] },
  housekeeping: { head: 'Housekeeping Supervisor', staff: [['Housekeeper', 5], ['Laundry Aide', 2]] },
  maintenance: { head: 'Maintenance Supervisor', staff: [['Electrician', 1], ['Plumber', 1], ['Maintenance Aide', 3]] },
};
const staffingFor = (department) => STAFFING[department.parentId === 'nursing' ? 'nursing-unit' : department.id];

// suffix / PRC license / salary tier per position (tiers from sampleSalaryClassifications).
const POSITION_INFO = {
  'Accounting Supervisor': { salary: 'salclass-4' },
  Accountant: { salary: 'salclass-2' },
  'Senior Accountant': { salary: 'salclass-3' },
  'AP Specialist': { salary: 'salclass-2' },
  'AR Specialist': { salary: 'salclass-2' },
  'Payroll Officer': { salary: 'salclass-2' },
  'Office Manager': { salary: 'salclass-4' },
  'HR Officer': { salary: 'salclass-2' },
  'Admin Assistant': { salary: 'salclass-1' },
  'Records Clerk': { salary: 'salclass-1' },
  'Billing Clerk': { salary: 'salclass-1' },
  'Admitting Clerk': { salary: 'salclass-1' },
  'Chief Nurse': { suffix: 'RN', license: true, salary: 'salclass-4' },
  'Nurse Supervisor': { suffix: 'RN', license: true, salary: 'salclass-3', canSign: true },
  'Head Nurse': { suffix: 'RN', license: true, salary: 'salclass-4' },
  'Staff Nurse': { suffix: 'RN', license: true, salary: 'salclass-2' },
  'Nurse Aide': { salary: 'salclass-1' },
  Dietitian: { suffix: 'RND', license: true, salary: 'salclass-3' },
  Cook: { salary: 'salclass-1' },
  'Kitchen Aide': { salary: 'salclass-1' },
  'Food Server': { salary: 'salclass-1' },
  'Transport Supervisor': { salary: 'salclass-3' },
  Driver: { salary: 'salclass-1' },
  'Ambulance Driver': { salary: 'salclass-2' },
  Dispatcher: { salary: 'salclass-1' },
  'Lab Supervisor': { suffix: 'RMT', license: true, salary: 'salclass-4' },
  'Medical Technologist': { suffix: 'RMT', license: true, salary: 'salclass-2' },
  'Lab Aide': { salary: 'salclass-1' },
  Phlebotomist: { salary: 'salclass-2' },
  'Chief Pharmacist': { suffix: 'RPh', license: true, salary: 'salclass-4' },
  Pharmacist: { suffix: 'RPh', license: true, salary: 'salclass-2' },
  'Pharmacy Assistant': { salary: 'salclass-1' },
  'Chief Radiologic Technologist': { suffix: 'RRT', license: true, salary: 'salclass-4' },
  'Radiologic Technologist': { suffix: 'RRT', license: true, salary: 'salclass-2' },
  'X-ray Aide': { salary: 'salclass-1' },
  'Housekeeping Supervisor': { salary: 'salclass-3' },
  Housekeeper: { salary: 'salclass-1' },
  'Laundry Aide': { salary: 'salclass-1' },
  'Maintenance Supervisor': { salary: 'salclass-3' },
  Electrician: { salary: 'salclass-2' },
  Plumber: { salary: 'salclass-2' },
  'Maintenance Aide': { salary: 'salclass-1' },
};

// Mostly-female / mostly-male workforces, else an even split.
const FEMALE_SHARE = { nursing: 0.8, 'nursing-icu': 0.8, 'nursing-er': 0.75, 'nursing-ward': 0.8, drivers: 0.08, maintenance: 0.05, housekeeping: 0.6 };

const FEMALE_NAMES = [
  'Maria', 'Ana', 'Kristine', 'Jasmine', 'Angelica', 'Mary Grace', 'Rowena', 'Lorna', 'Marites', 'Cristina',
  'Joy', 'Rhea', 'Sheila', 'Lovely', 'April', 'Jennifer', 'Michelle', 'Catherine', 'Princess', 'Hazel',
  'Divina', 'Erlinda', 'Leonora', 'Charmaine', 'Bea', 'Camille', 'Patricia', 'Janelle', 'Trixie', 'Rosalie',
  'Glaiza', 'Kimberly', 'Diane', 'Arlene', 'Melody', 'Nikka', 'Aileen', 'Venus', 'Gemma', 'Shiela',
];
const MALE_NAMES = [
  'Jose', 'Juan', 'Mark', 'John Paul', 'Rommel', 'Romeo', 'Arnel', 'Jerome', 'Christian', 'Rodel',
  'Noel', 'Ramil', 'Dennis', 'Jayson', 'Kevin', 'Ryan', 'Michael', 'Paolo', 'Renato', 'Ernesto',
  'Danilo', 'Rogelio', 'Joel', 'Marvin', 'Jericho', 'Nestor', 'Alvin', 'Bryan', 'Carlo', 'Francis',
  'Gilbert', 'Harold', 'Ian', 'Joshua', 'Leo', 'Ronald', 'Vincent', 'Edgar', 'Benjie', 'Raffy',
];
const SURNAMES = [
  'Dela Cruz', 'Garcia', 'Reyes', 'Ramos', 'Mendoza', 'Santos', 'Flores', 'Gonzales', 'Bautista', 'Villanueva',
  'Fernandez', 'Cruz', 'De Guzman', 'Lopez', 'Perez', 'Castillo', 'Francisco', 'Rivera', 'Aquino', 'Castro',
  'Sanchez', 'Torres', 'De Leon', 'Domingo', 'Martinez', 'Rodriguez', 'Santiago', 'Soriano', 'Delos Santos', 'Diaz',
  'Hernandez', 'Tolentino', 'Valdez', 'Ramirez', 'Morales', 'Mercado', 'Tan', 'Aguilar', 'Navarro', 'Manalo',
  'Gomez', 'Dizon', 'Del Rosario', 'Javier', 'Corpuz', 'Gutierrez', 'Salazar', 'Pascual', 'Lim', 'Abad',
  'Pacana', 'Neri', 'Chaves', 'Roa', 'Emano', 'Velez', 'Ilogon', 'Abellanosa', 'Baculio', 'Jamisola',
  'Cabahug', 'Tagailo', 'Maagad', 'Labis', 'Gaane', 'Acenas', 'Salvana', 'Yap', 'Uy', 'Ong',
];
const BARANGAYS = [
  'Carmen', 'Kauswagan', 'Bulua', 'Lapasan', 'Gusa', 'Macasandig', 'Nazareth', 'Consolacion', 'Puntod', 'Bugo',
  'Agusan', 'Puerto', 'Balulang', 'Camaman-an', 'Iponan', 'Patag', 'Canitoan', 'Cugman', 'Tablon', 'Lumbia',
];

const BASE_LEAVE_CREDITS = DEFAULT_POLICY.baseLeaveCredits;

/* ------------------------------------------------------------------ */
/* Philippine holidays                                                 */
/* ------------------------------------------------------------------ */

/** Easter Sunday (anonymous Gregorian computus). */
function easter(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month, day);
}

/** { 'YYYY-MM-DD': 'regular' | 'special' } for a year. */
function holidaysOf(year) {
  const holidays = {};
  const set = (date, kind) => {
    holidays[dateKey(date)] = kind;
  };
  [[0, 1], [3, 9], [4, 1], [5, 12], [10, 30], [11, 25], [11, 30]].forEach(([m, d]) => set(new Date(year, m, d), 'regular'));
  const sunday = easter(year);
  set(addDays(sunday, -3), 'regular'); // Maundy Thursday
  set(addDays(sunday, -2), 'regular'); // Good Friday
  set(addDays(sunday, -1), 'special'); // Black Saturday
  const lastMondayOfAugust = new Date(year, 8, 0);
  while (lastMondayOfAugust.getDay() !== 1) lastMondayOfAugust.setDate(lastMondayOfAugust.getDate() - 1);
  set(lastMondayOfAugust, 'regular'); // National Heroes Day
  [[7, 21], [10, 1], [10, 2], [11, 8], [11, 24], [11, 31]].forEach(([m, d]) => set(new Date(year, m, d), 'special'));
  return holidays;
}

/* ------------------------------------------------------------------ */
/* The generator                                                       */
/* ------------------------------------------------------------------ */

export function buildSimulationData({ employees: total = 250, months = 6, seed = 1, today = new Date() } = {}) {
  const rng = createRng(seed);
  const between = (min, max) => min + rng() * (max - min);
  const int = (min, max) => Math.floor(between(min, max + 1));
  const chance = (p) => rng() < p;
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const pickWeighted = (entries) => {
    const sum = entries.reduce((s, [, w]) => s + w, 0);
    let r = rng() * sum;
    for (const [value, w] of entries) {
      r -= w;
      if (r < 0) return value;
    }
    return entries[entries.length - 1][0];
  };
  const dateWithin = (from, to) => addDays(from, int(0, Math.max(0, daysBetween(from, to))));

  today = startOfDay(today);
  const todayKey = dateKey(today);
  const departmentById = Object.fromEntries(DEPARTMENTS.map((d) => [d.id, d]));
  const mainDepartments = DEPARTMENTS.filter((d) => !d.parentId);

  // The periods simulated: from the first half of the month `months - 1` back, through the period
  // after today's (already planned).
  const windowStart = new Date(today.getFullYear(), today.getMonth() - (months - 1), 1);
  const periods = [];
  for (let cursor = windowStart; ; ) {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const lastDay = new Date(year, month + 1, 0).getDate();
    for (const period of [1, 2]) {
      const from = new Date(year, month, period === 1 ? 1 : 16);
      const to = new Date(year, month, period === 1 ? 15 : lastDay);
      periods.push({ year, month, period, from, to });
    }
    cursor = new Date(year, month + 1, 1);
    const current = periods.findIndex((p) => p.from <= today && today <= p.to);
    if (current !== -1 && periods.length >= current + 2) {
      periods.length = current + 2;
      break;
    }
  }
  const windowEnd = periods[periods.length - 1].to;
  const holidays = {};
  for (let y = windowStart.getFullYear(); y <= windowEnd.getFullYear(); y += 1) Object.assign(holidays, holidaysOf(y));

  /* ---------- reference data ---------- */

  const departments = DEPARTMENTS.map(({ id, name, parentId }) => ({ id, name, parentId }));

  const positionNames = [...new Set(Object.values(STAFFING).flatMap((plan) => [plan.head, ...plan.staff.map(([name]) => name)]))];
  const positionDepartment = {};
  Object.entries(STAFFING).forEach(([key, plan]) => {
    const departmentId = key === 'nursing-unit' ? 'nursing' : key;
    [plan.head, ...plan.staff.map(([name]) => name)].forEach((name) => {
      positionDepartment[name] = departmentId;
    });
  });
  const heads = new Set(Object.values(STAFFING).map((plan) => plan.head));
  const positions = positionNames.map((name, i) => ({
    id: `sim-pos-${i + 1}`,
    name,
    suffix: POSITION_INFO[name]?.suffix ?? '',
    requiresLicense: Boolean(POSITION_INFO[name]?.license),
    canSign: heads.has(name) || Boolean(POSITION_INFO[name]?.canSign),
    departmentId: positionDepartment[name],
    salaryClassificationId: POSITION_INFO[name]?.salary ?? '',
  }));
  const positionByName = Object.fromEntries(positions.map((p) => [p.name, p]));

  // The sample shift codes; codes that serve most departments also serve the ones added here.
  const shiftCodes = sampleShiftCodes.map((code) => ({
    ...code,
    ranges: code.ranges.map((r) => ({ ...r })),
    departments:
      code.departments.length >= 3 || code.code === '12H' ? [...code.departments, ...NEW_MAIN_DEPARTMENTS] : [...code.departments],
  }));
  const codeInfo = Object.fromEntries(shiftCodes.map((c) => [c.code, c]));
  const consumesCredit = (code) => Boolean(codeInfo[code]?.consumesLeaveCredit);
  const isWorking = (code) => (codeInfo[code]?.value ?? 0) > 0;

  /* ---------- employees ---------- */

  // Headcount per department: ~2% trainees (no department yet), the rest by weight (largest
  // remainder), at least a head and two staff each.
  const traineeCount = Math.max(1, Math.round(total * 0.02));
  const placed = total - traineeCount;
  const weightSum = DEPARTMENTS.reduce((s, d) => s + d.weight, 0);
  const raw = DEPARTMENTS.map((d) => ({ id: d.id, exact: (placed * d.weight) / weightSum }));
  raw.forEach((r) => {
    r.count = Math.max(3, Math.floor(r.exact));
  });
  let remaining = placed - raw.reduce((s, r) => s + r.count, 0);
  [...raw].sort((a, b) => (b.exact % 1) - (a.exact % 1)).forEach((r) => {
    if (remaining > 0) {
      r.count += 1;
      remaining -= 1;
    }
  });
  const headcount = Object.fromEntries(raw.map((r) => [r.id, r.count]));

  const usedNames = new Set();
  const newName = (female) => {
    for (let attempt = 0; ; attempt += 1) {
      const firstName = pick(female ? FEMALE_NAMES : MALE_NAMES);
      const middleName = pick(SURNAMES);
      const lastName = pick(SURNAMES);
      const name = `${firstName} ${middleName} ${lastName}`;
      if (lastName !== middleName && (!usedNames.has(name) || attempt > 50)) {
        usedNames.add(name);
        return { firstName, middleName, lastName, name };
      }
    }
  };

  const employees = [];
  const lifecycle = {}; // per employee: dates the schedule needs (hire, resignation, leave, transfer)
  let employeeNo = 0;

  const createEmployee = ({ departmentId, position, isHead, trainee = false }) => {
    employeeNo += 1;
    const id = `sim-emp-${employeeNo}`;
    const female = chance(FEMALE_SHARE[departmentId] ?? 0.5);
    const person = newName(female);

    // Tenure: heads are long-serving; staff span new hires to veterans; trainees started lately.
    const tenureDays = trainee
      ? int(5, 80)
      : isHead
        ? int(8 * 365, 20 * 365)
        : pickWeighted([[int(5, 180), 10], [int(181, 730), 20], [int(731, 8 * 365), 40], [int(8 * 365 + 1, 18 * 365), 30]]);
    const hired = addDays(today, -tenureDays);
    const minAgeAtHire = isHead ? 26 : 21;
    const age = Math.max(int(isHead ? 38 : 22, isHead ? 58 : 55), Math.ceil(tenureDays / 365) + minAgeAtHire);
    const dateOfBirth = addDays(new Date(today.getFullYear() - age, 0, 1), -int(0, 364));

    const life = { hired, resigned: null, maternity: null, transfer: null };
    let status = trainee ? 'Trainee' : 'Active';
    let statusDate = dateKey(hired);
    const statusHistory = [];
    const log = (date, fromStatus, toStatus, remarks) =>
      statusHistory.push({
        id: `sim-hist-${employeeNo}-${statusHistory.length + 1}`,
        date: dateKey(date),
        fromStatus,
        toStatus,
        remarks,
        message: `${person.name} status changed to ${toStatus}`,
      });

    if (!trainee) {
      // Some recent hires started as trainees.
      if (tenureDays < 730 && tenureDays > 120 && chance(0.25)) {
        const regularised = addDays(hired, int(60, 90));
        log(regularised, 'Trainee', 'Active', 'Completed training.');
        statusDate = dateKey(regularised);
      }
      const canResign = !isHead && tenureDays > 200;
      if (canResign && chance(0.07)) {
        // Resigned some time in the last ~18 months (at least three months after being hired).
        const from = new Date(Math.max(addMonths(today, -18), addDays(hired, 90)));
        const resigned = dateWithin(from, addDays(today, -3));
        life.resigned = resigned;
        status = 'Resigned';
        statusDate = dateKey(resigned);
        log(resigned, 'Active', 'Resigned', pick(['Voluntary resignation.', 'Moved abroad.', 'Personal reasons.', 'Accepted another offer.', 'Retired.']));
      } else if (female && !isHead && tenureDays > 365 && age < 42) {
        // 105-day maternity leave: some are on it now, some came back during the window.
        const roll = rng();
        if (roll < 0.06) {
          const start = addDays(today, -int(5, 90));
          life.maternity = { from: start, to: addDays(start, 104) };
          status = 'Maternity Leave';
          statusDate = dateKey(start);
          log(start, 'Active', 'Maternity Leave', '105-day maternity leave.');
        } else if (roll < 0.1) {
          const start = dateWithin(windowStart, addDays(today, -110));
          if (start > hired) {
            const back = addDays(start, 105);
            life.maternity = { from: start, to: addDays(start, 104) };
            statusDate = dateKey(back);
            log(start, 'Active', 'Maternity Leave', '105-day maternity leave.');
            log(back, 'Maternity Leave', 'Active', 'Returned from maternity leave.');
          }
        }
      }
    }

    // Transfers between nursing units and promotions to head, logged like the form does.
    const positionHistory = [];
    const department = departmentById[departmentId];
    if (!trainee && department?.parentId === 'nursing' && !isHead && tenureDays > 400 && chance(0.15)) {
      const others = DEPARTMENTS.filter((d) => d.parentId === 'nursing' && d.id !== departmentId);
      const from = pick(others);
      const when = dateWithin(addDays(hired, 180), addDays(today, -10));
      life.transfer = { on: when, fromDepartmentId: from.id };
      positionHistory.push({
        id: `sim-poshist-${employeeNo}-1`,
        date: dateKey(when),
        fromPosition: position,
        toPosition: position,
        fromDepartment: from.name,
        toDepartment: department.name,
        message: `${person.name} moved to ${department.name}`,
      });
    }
    if (!trainee && isHead) {
      const plan = staffingFor(department);
      const before = plan.staff[0][0];
      const promoted = dateWithin(addDays(hired, 3 * 365), addDays(today, -365));
      if (promoted > hired) {
        positionHistory.push({
          id: `sim-poshist-${employeeNo}-1`,
          date: dateKey(promoted),
          fromPosition: before,
          toPosition: position,
          fromDepartment: department.name,
          toDepartment: department.name,
          message: `${person.name} position changed to ${position}`,
        });
      }
    }

    // PRC license: 3-year validity, most valid, some expiring soon, a few lapsed; renewals logged.
    let licenseNumber = '';
    let licenseValidUntil = '';
    const licenseHistory = [];
    if (!trainee && positionByName[position]?.requiresLicense) {
      licenseNumber = String(int(100000, 1999999)).padStart(7, '0');
      const offset = pickWeighted([[int(-90, -1), 8], [int(0, 60), 12], [int(61, 1095), 80]]);
      const validUntil = addDays(today, offset);
      licenseValidUntil = dateKey(validUntil);
      let current = validUntil;
      for (let n = 0; n < 2; n += 1) {
        const previous = addMonths(current, -36);
        const renewedOn = addDays(previous, -int(0, 30));
        if (renewedOn < hired || renewedOn > today) break;
        licenseHistory.unshift({
          id: `sim-lic-${employeeNo}-${n + 1}`,
          date: dateKey(renewedOn),
          fromValidUntil: dateKey(previous),
          toValidUntil: dateKey(current),
          licenseNumber,
          remarks: 'Renewed PRC license.',
        });
        current = previous;
      }
    }

    // Leave credits: the base on regularisation (six months in), then the base each January;
    // unused credits don't carry over past two years, so only recent grants are on file.
    const leaveCreditHistory = [];
    const regular = addMonths(hired, 6);
    const since = addMonths(today, -24);
    if (!trainee && regular <= today) {
      if (regular >= since) {
        leaveCreditHistory.push({ id: `sim-leave-${employeeNo}-reg`, date: dateKey(regular), delta: BASE_LEAVE_CREDITS, description: 'Annual accrual upon regularization.' });
      }
      for (let y = Math.max(regular.getFullYear() + 1, since.getFullYear()); y <= today.getFullYear(); y += 1) {
        const jan = new Date(y, 0, 1);
        if (jan >= since && jan > regular && (!life.resigned || jan < life.resigned)) {
          leaveCreditHistory.push({ id: `sim-leave-${employeeNo}-${y}`, date: dateKey(jan), delta: BASE_LEAVE_CREDITS, description: `Annual leave credits for ${y}.` });
        }
      }
    }
    const leaveCredits = leaveCreditHistory.reduce((s, e) => s + e.delta, 0);

    lifecycle[id] = { ...life, leaveCredits, used: 0, kind: department?.kind, isHead, departmentId, offset: int(0, 20), twelveHour: chance(0.25) };

    employees.push({
      id,
      idNo: `E-${String(employeeNo).padStart(4, '0')}`,
      departmentId: trainee ? '' : departmentId,
      previousDepartmentId: life.transfer && life.transfer.on >= windowStart ? life.transfer.fromDepartmentId : '',
      firstName: person.firstName,
      middleName: person.middleName,
      lastName: person.lastName,
      name: person.name,
      position: trainee ? '' : position,
      sex: female ? 'Female' : 'Male',
      dateOfBirth: dateKey(dateOfBirth),
      address: `${int(1, 300)} ${pick(['Purok 1', 'Purok 3', 'Zone 2', 'Zone 5', 'Upper', 'Lower', 'Phase 2'])}, ${pick(BARANGAYS)}, Cagayan de Oro City`,
      // Most staff have a Gmail and a mobile number on file; some don't.
      email: chance(0.75) ? `${`${person.firstName}.${person.lastName}`.toLowerCase().replace(/[^a-z.]/g, '')}${int(1, 99)}@gmail.com` : '',
      mobileNumber: chance(0.85) ? `09${pick(['17', '18', '19', '20', '27', '28', '38', '39', '47', '50', '55', '61', '66', '77', '85', '91', '95', '98'])}${String(int(0, 9999999)).padStart(7, '0')}` : '',
      dateHired: dateKey(hired),
      status,
      statusDate,
      licenseNumber,
      licenseValidUntil,
      leaveCredits,
      statusHistory,
      positionHistory,
      licenseHistory,
      leaveCreditHistory,
    });
  };

  DEPARTMENTS.forEach((department) => {
    const plan = staffingFor(department);
    createEmployee({ departmentId: department.id, position: plan.head, isHead: true });
    for (let i = 1; i < headcount[department.id]; i += 1) {
      createEmployee({ departmentId: department.id, position: pickWeighted(plan.staff), isHead: false });
    }
  });
  for (let i = 0; i < traineeCount; i += 1) createEmployee({ departmentId: '', position: '', isHead: false, trainee: true });

  /* ---------- schedules and shifts ---------- */

  const departmentOn = (employee, date) => {
    const { transfer } = lifecycle[employee.id];
    return transfer && date < transfer.on ? transfer.fromDepartmentId : employee.departmentId;
  };
  const scheduledOn = (employee, date) => {
    const life = lifecycle[employee.id];
    if (!employee.departmentId || date < life.hired) return false;
    if (life.resigned && date >= life.resigned) return false;
    const traineeUntil = employee.statusHistory.find((h) => h.fromStatus === 'Trainee')?.date;
    return !(traineeUntil && dateKey(date) < traineeUntil);
  };

  /** The planned code for a working pattern, before holidays and personal events. */
  const plannedCode = (life, date) => {
    const weekday = date.getDay(); // 0 = Sunday
    const dayNo = daysBetween(new Date(2000, 0, 3), date); // 2000-01-03 was a Monday
    const week = Math.floor(dayNo / 7);
    const offDay = life.offset % 7;
    const off = weekday === offDay || weekday === (offDay + 1) % 7;

    if (life.isHead || life.kind === 'office') return weekday === 0 || weekday === 6 ? 'OFF' : 'D';
    if (life.kind === 'drivers') return ['D-OC', 'D-OC', '12-OC', 'OC', 'OFF-OC', 'D-OC', 'OFF'][(dayNo + life.offset) % 7];
    if (life.kind === 'nursing' && life.twelveHour) {
      return ['C-12M', 'C-12M', 'OFF', 'C-12N', 'C-12N', 'OFF', 'OFF'][(dayNo + life.offset) % 7];
    }
    if (off) return 'OFF';
    const rotation = life.kind === 'dietary' ? ['AM', 'BR', 'PM'] : ['AM', 'PM', 'N'];
    const code = rotation[(week + life.offset) % 3];
    if (life.kind === 'roundTheClock' && life.departmentId === 'laboratory' && code === 'PM' && (dayNo + life.offset) % 3 === 0) return 'MPM';
    return code;
  };

  const shifts = [];
  const schedules = [];
  const presets = [];

  periods.forEach(({ year, month, period, from, to }) => {
    const future = from > today;
    // An employee is on one schedule per period (the API's rule): their department's, as of the
    // period's start — someone transferred mid-period finishes it where they started.
    const homeOf = (e) => {
      for (let d = from; d <= to; d = addDays(d, 1)) if (scheduledOn(e, d)) return departmentOn(e, from);
      return null;
    };
    const homes = new Map(employees.map((e) => [e.id, homeOf(e)]));

    DEPARTMENTS.forEach((department) => {
      const roster = employees.filter((e) => homes.get(e.id) === department.id);
      if (roster.length === 0) return;

      // At most two signatories, from the department itself, in a position that can sign.
      const signatories = roster.filter((e) => positionByName[e.position]?.canSign && !lifecycle[e.id].resigned).slice(0, 2);
      schedules.push({
        id: `sim-schedule-${year}-${month}-${period}-${department.id}`,
        departmentId: department.id,
        year,
        month,
        period,
        name: department.name,
        employeeIds: roster.map((e) => e.id),
        signatoryIds: signatories.map((e) => e.id),
      });

      roster.forEach((employee) => {
        const life = lifecycle[employee.id];
        for (let d = from; d <= to; d = addDays(d, 1)) {
          if (!scheduledOn(employee, d)) continue;
          const key = dateKey(d);
          let code = plannedCode(life, d);

          if (life.maternity && d >= life.maternity.from && d <= life.maternity.to) {
            code = 'ML';
          } else if (holidays[key] && isWorking(code)) {
            const regular = holidays[key] === 'regular';
            if (life.isHead) code = 'HO-H';
            else if (life.kind === 'office') code = regular ? 'HO' : 'SHO';
            else code = regular ? 'HO-D' : 'SHO-D';
          } else if (isWorking(code)) {
            // Personal events: the past has sickness and absences; the future only planned leave.
            const left = life.leaveCredits - life.used;
            const past = d <= today && !future;
            const event = pickWeighted([
              [null, 1000],
              ['SL', past && left > 0 ? 14 : 0],
              ['IL', left > 0 ? 5 : 0],
              ['AB', past ? 4 : 0],
              ['RO', 9],
              ['TS', 3],
              ['UL', past ? 2 : 0],
              ['HD', life.kind === 'office' ? 5 : 0],
            ]);
            if (event) code = event;
          }

          if (consumesCredit(code)) life.used += 1;
          shifts.push({ employeeId: employee.id, date: key, code });
        }
      });
    });
  });

  // A saved roster per department: who's on it today.
  DEPARTMENTS.forEach((department) => {
    const members = employees.filter((e) => e.departmentId === department.id && scheduledOn(e, today));
    if (members.length === 0) return;
    presets.push({
      id: `sim-preset-${department.id}`,
      name: `${department.name} — full roster`,
      departmentId: department.id,
      employeeIds: members.map((e) => e.id),
      signatoryIds: members.filter((e) => positionByName[e.position]?.canSign).slice(0, 2).map((e) => e.id),
    });
  });

  /* ---------- accounts ---------- */

  const all = (actions) => Object.fromEntries(actions.map((a) => [a, true]));
  const roles = [
    {
      name: 'Human Resource',
      privileges: {
        employees: all(['view', 'add', 'edit', 'delete']),
        departments: all(['view', 'add', 'edit']),
        positions: all(['view', 'add', 'edit']),
        salaries: all(['view', 'add', 'edit']),
        status: all(['view', 'add', 'edit']),
        employeesConfig: all(['view', 'edit']),
        schedule: all(['view']),
        print: all(['view']),
        shiftCodes: all(['view']),
      },
    },
    {
      name: 'Scheduler',
      privileges: {
        schedule: all(['view', 'add', 'edit', 'delete']),
        print: all(['view']),
        shiftCodes: all(['view']),
        employees: all(['view']),
      },
    },
    { name: 'User', privileges: {} },
  ];
  // Demo-only credentials (documented in README.md, never printed): the sample accounts, plus a
  // scheduler limited to Nursing to show department scope.
  const users = [
    { id: 'sim-user-1', name: 'Admin User', email: 'admin@sim.hhesms.local', username: 'admin', password: 'admin123', role: ADMIN_ROLE, scope: { limited: false, departmentIds: [] } },
    { id: 'sim-user-2', name: 'HR Officer', email: 'hr@sim.hhesms.local', username: 'hr', password: 'hr12345', role: 'Human Resource', scope: { limited: false, departmentIds: [] } },
    { id: 'sim-user-3', name: 'Nursing Scheduler', email: 'scheduler@sim.hhesms.local', username: 'scheduler', password: 'nursing2026', role: 'Scheduler', scope: { limited: true, departmentIds: ['nursing'] } },
    { id: 'sim-user-4', name: 'Regular User', email: 'user@sim.hhesms.local', username: 'user', password: 'user1234', role: 'User', scope: { limited: false, departmentIds: [] } },
  ];

  return {
    departments,
    salaryClassifications: sampleSalaryClassifications.map((c) => ({ ...c })),
    positions,
    statuses: sampleStatuses.map((s) => ({ ...s })),
    shiftCodes,
    employees,
    schedules,
    shifts,
    presets,
    roles,
    users,
    window: { from: dateKey(periods[0].from), to: dateKey(windowEnd), today: todayKey },
  };
}
