import classes from './LoginShowcase.module.css';

/**
 * The sign-in page's right-hand panel: a green showcase with a headline and a few made-up glimpses
 * of the app — the shift assignment table, the employee list and a day's head count. Decoration
 * only (hidden from screen readers, never interactive); it gives way to the form on narrow screens.
 * The names and numbers below are samples, not anyone's data.
 */

const DAYS = [
  { day: 1, weekday: 'Thu' },
  { day: 2, weekday: 'Fri' },
  { day: 3, weekday: 'Sat', weekend: true },
  { day: 4, weekday: 'Sun', weekend: true },
  { day: 5, weekday: 'Mon' },
  { day: 6, weekday: 'Tue' },
  { day: 7, weekday: 'Wed' },
];

// Each code's chip tone (see LoginShowcase.module.css).
const ROSTER = [
  { initials: 'AD', tone: 'teal', name: 'Ana Dizon', position: 'Staff Nurse', codes: ['D', 'D', 'OFF', 'OFF', 'N', 'N', 'D'] },
  { initials: 'BC', tone: 'indigo', name: 'Ben Cruz', position: 'Staff Nurse', codes: ['N', 'N', 'D', 'OFF', 'OFF', 'D', 'D'] },
  { initials: 'CR', tone: 'grape', name: 'Carla Reyes', position: 'Nursing Aide', codes: ['E', 'E', 'D', 'D', 'OFF', 'OFF', 'N'] },
  { initials: 'DF', tone: 'orange', name: 'Dan Flores', position: 'Head Nurse', codes: ['D', 'D', 'OFF', 'OFF', 'D', 'D', 'D'] },
  { initials: 'ER', tone: 'cyan', name: 'Ella Ramos', position: 'Staff Nurse', codes: ['OFF', 'D', 'N', 'N', 'E', 'E', 'OFF'] },
];

const EMPLOYEES = [
  { initials: 'RS', tone: 'blue', name: 'Rico Santos', position: 'Medical Technologist', status: 'Active' },
  { initials: 'JL', tone: 'pink', name: 'Joy Lim', position: 'Pharmacist', status: 'On leave' },
  { initials: 'MV', tone: 'lime', name: 'Mark Villanueva', position: 'Radiologic Technologist', status: 'Active' },
];

const WEEK = [34, 38, 31, 40, 36, 44, 42]; // on duty, the last seven days

export default function LoginShowcase() {
  const onDuty = DAYS.map((_, i) => ROSTER.filter((row) => row.codes[i] !== 'OFF').length);
  const peak = Math.max(...WEEK);

  return (
    <aside className={classes.panel} aria-hidden="true">
      <div className={classes.copy}>
        <h2 className={classes.headline}>Effortlessly manage your staff and their schedules.</h2>
        <p className={classes.lead}>Sign in to keep employees, shift assignments and printed schedules in one place.</p>
      </div>

      <div className={classes.stage}>
        {/* The shift assignment table, as on the Schedule page. */}
        <div className={classes.window}>
          <div className={classes.windowHead}>
            <div>
              <div className={classes.cardTitle}>Employee shift assignment</div>
              <div className={classes.cardSub}>Nursing · October 1–15</div>
            </div>
          </div>

          <div className={classes.grid}>
            <div className={classes.headCell} data-name>
              Employee
            </div>
            {DAYS.map((d) => (
              <div key={d.day} className={classes.headCell} data-weekend={d.weekend || undefined}>
                <span>{d.weekday}</span>
                <strong>{d.day}</strong>
              </div>
            ))}

            {ROSTER.map((row) => (
              <div key={row.name} className={classes.gridRow}>
                <div className={classes.person}>
                  <span className={classes.avatar} data-tone={row.tone}>
                    {row.initials}
                  </span>
                  <span className={classes.personText}>
                    <span className={classes.personName}>{row.name}</span>
                    <span className={classes.personSub}>{row.position}</span>
                  </span>
                </div>
                {row.codes.map((code, i) => (
                  <div key={i} className={classes.codeCell} data-weekend={DAYS[i].weekend || undefined}>
                    <span className={classes.code} data-code={code}>
                      {code}
                    </span>
                  </div>
                ))}
              </div>
            ))}

            <div className={classes.footCell} data-name>
              On duty
            </div>
            {onDuty.map((count, i) => (
              <div key={i} className={classes.footCell}>
                {count}
              </div>
            ))}
          </div>
        </div>

        {/* A day's head count, floating over the top right corner. */}
        <div className={`${classes.floating} ${classes.stat}`}>
          <div className={classes.cardSub}>On duty today</div>
          <div className={classes.statValue}>42</div>
          <div className={classes.bars}>
            {WEEK.map((value, i) => (
              <span key={i} style={{ height: `${(value / peak) * 100}%` }} data-today={i === WEEK.length - 1 || undefined} />
            ))}
          </div>
          <div className={classes.trend}>▲ 6 from last week</div>
        </div>

        {/* The employee list, floating over the bottom right corner. */}
        <div className={`${classes.floating} ${classes.employees}`}>
          <div className={classes.windowHead}>
            <div>
              <div className={classes.cardTitle}>Employee management</div>
              <div className={classes.cardSub}>248 employees · 12 departments</div>
            </div>
          </div>
          {EMPLOYEES.map((employee) => (
            <div key={employee.name} className={classes.employee}>
              <span className={classes.avatar} data-tone={employee.tone}>
                {employee.initials}
              </span>
              <span className={classes.personText}>
                <span className={classes.personName}>{employee.name}</span>
                <span className={classes.personSub}>{employee.position}</span>
              </span>
              <span className={classes.status} data-away={employee.status !== 'Active' || undefined}>
                {employee.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
