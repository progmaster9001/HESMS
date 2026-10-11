const pad = (n) => String(n).padStart(2, '0');
const toDateKey = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`;
const getCurrentPeriod = (today) => ({ year: today.getFullYear(), month: today.getMonth(), period: today.getDate() <= 15 ? 1 : 2 });

/**
 * A big made-up roster for stress-testing layouts (the Home page above all): `perDepartment`
 * extra employees in EVERY department — sub-departments included — each with a shift for today,
 * plus one schedule per main department for today's period so they count as rostered.
 *
 * Development only: `npm run seed -- --stress=50` adds it on top of the sample data.
 * Nothing here is real.
 *
 *   const { employees, shifts, schedules } = buildStressData({ departments, positions, perDepartment: 50 });
 */

const FIRST_NAMES = [
  'Alma', 'Bayani', 'Cora', 'Dindo', 'Estela', 'Ferdie', 'Gina', 'Hugo', 'Imelda', 'Jun',
  'Karen', 'Lito', 'Maricel', 'Nestor', 'Olive', 'Pepito', 'Quennie', 'Rommel', 'Sheila', 'Tonyo',
  'Ursula', 'Vic', 'Wendy', 'Xyra', 'Yvonne', 'Zandro', 'Aileen', 'Bong', 'Cecil', 'Danilo',
];
const LAST_NAMES = [
  'Abad', 'Bautista', 'Castillo', 'Dizon', 'Enriquez', 'Flores', 'Garcia', 'Hernandez', 'Ignacio', 'Javier',
  'Lazaro', 'Manalo', 'Navarro', 'Ocampo', 'Padilla', 'Quiambao', 'Robles', 'Soriano', 'Tuazon', 'Urbano',
  'Valdez', 'Yambao', 'Zamora', 'Aquino', 'Bernardo', 'Cabrera', 'Dela Rosa', 'Esguerra', 'Fabian', 'Galang',
];

/** Today's shift for each employee in turn: mostly working, a few off / on leave / not assigned yet. */
const TODAY_PATTERN = ['AM', 'AM', 'PM', 'N', 'OFF', 'AM', 'PM', 'SL', '', 'N'];

const pad2 = (n) => String(n).padStart(2, '0');
const dayKey = (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;

export function buildStressData({ departments, positions, perDepartment = 50, today = new Date() }) {
  const employees = [];
  const shifts = {};
  const todayKey = toDateKey(today.getFullYear(), today.getMonth(), today.getDate());
  const byId = Object.fromEntries(departments.map((d) => [d.id, d]));

  // A department's positions — a sub-department (ICU, ER, Ward) borrows its parent's.
  const positionsFor = (department) => {
    const own = positions.filter((p) => p.departmentId === department.id);
    if (own.length > 0) return own;
    return positions.filter((p) => p.departmentId === department.parentId);
  };

  let k = 0;
  departments.forEach((department) => {
    const pool = positionsFor(department);
    for (let i = 0; i < perDepartment; i += 1, k += 1) {
      const position = pool[i % Math.max(pool.length, 1)];
      const firstName = FIRST_NAMES[k % FIRST_NAMES.length];
      const lastName = LAST_NAMES[Math.floor(k / FIRST_NAMES.length) % LAST_NAMES.length];
      const name = `${firstName} ${lastName}`;
      const id = `emp-stress-${k + 1}`;
      const licensed = Boolean(position?.requiresLicense);
      const licenseDate = new Date(today.getTime() + (((k * 53) % 500) - 180) * 24 * 60 * 60 * 1000);

      employees.push({
        id,
        idNo: String(10000 + k + 1), // clear of the sample data's 1, 2, 3…
        departmentId: department.id,
        firstName,
        middleName: '',
        lastName,
        name,
        position: position?.name ?? 'Staff',
        sex: k % 2 === 0 ? 'Female' : 'Male',
        dateOfBirth: `${1965 + ((k * 7) % 38)}-${pad2((k % 12) + 1)}-${pad2((k % 27) + 1)}`,
        address: 'Stress-test address, Cagayan de Oro City',
        dateHired: `${2015 + (k % 9)}-${pad2((k % 12) + 1)}-${pad2((k % 27) + 1)}`,
        status: 'Active',
        statusDate: `${2015 + (k % 9)}-${pad2((k % 12) + 1)}-${pad2((k % 27) + 1)}`,
        licenseNumber: licensed ? `PRC-${200000 + k}` : '',
        licenseValidUntil: licensed ? dayKey(licenseDate) : '',
        statusHistory: [],
        leaveCredits: 2,
        leaveCreditHistory: [],
      });

      const code = TODAY_PATTERN[i % TODAY_PATTERN.length];
      if (code) shifts[id] = { [todayKey]: code };
    }
  });

  // One schedule per main department for today's period, rostering its own and its sub-departments' people.
  const { year, month, period } = getCurrentPeriod(today);
  const mainOf = (departmentId) => {
    const department = byId[departmentId];
    return department?.parentId || department?.id;
  };
  const schedules = {};
  departments
    .filter((d) => !d.parentId)
    .forEach((main) => {
      const id = `stress-schedule-${main.id}`;
      schedules[id] = {
        id,
        departmentId: main.id,
        year,
        month,
        period,
        name: `${main.name} (stress test)`,
        employeeIds: employees.filter((e) => mainOf(e.departmentId) === main.id).map((e) => e.id),
        signatoryIds: [],
      };
    });

  return { employees, shifts, schedules };
}
