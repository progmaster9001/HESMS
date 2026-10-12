import OnDutyPanel from './OnDutyPanel';
import SkyCard from './weather/SkyCard';
import classes from './Home.module.css';

/**
 * Today at a glance: who is on duty (who is within their shift's time right now, whether they've
 * clocked in, today's AM / Day / PM / Night split, and everyone with duty today one click away),
 * with "Not on duty" - on leave or off, and rostered without a shift yet - a button below. All of
 * it is already limited to the departments the signed-in user may see.
 *
 * The whole card is a sky for the time of day - dawn, morning, noon, afternoon, dusk, night - with
 * the weather's cloud and rain when `weather` (Home's, may be null) has it; see weather/SkyCard.jsx.
 */
export default function TodayCard({ rows, nowRows, now, byPeriod, offRows, unassigned, dateLabel, departments, labelOf, clockOf, weather }) {
  return (
    <SkyCard now={now} weather={weather} count={nowRows.length} total={rows.length} dateLabel={dateLabel}>
      <div className={`${classes.skyBody} ${classes.skyInk}`}>
        <OnDutyPanel
          rows={rows}
          nowRows={nowRows}
          now={now}
          byPeriod={byPeriod}
          dateLabel={dateLabel}
          departments={departments}
          labelOf={labelOf}
          clockOf={clockOf}
          offRows={offRows}
          unassigned={unassigned}
        />
      </div>
    </SkyCard>
  );
}
