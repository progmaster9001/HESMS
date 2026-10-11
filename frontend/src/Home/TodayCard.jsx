import { useState } from 'react';
import { SegmentedControl } from '@mantine/core';
import NotOnDutyPanel from './NotOnDutyPanel';
import OnDutyPanel from './OnDutyPanel';
import SkyCard from './weather/SkyCard';
import classes from './Home.module.css';

/**
 * Today at a glance, in one card with a button group to switch between who is on duty (who is
 * within their shift's time right now, today's AM / Day / PM / Night split, and everyone with duty
 * today one click away) and who isn't (on leave or off, and rostered
 * without a shift yet). Both panels get data already limited to the departments the signed-in user
 * may see.
 *
 * The whole card is a sky for the time of day - dawn, morning, noon, afternoon, dusk, night - with
 * the weather's cloud and rain when `weather` (Home's, may be null) has it; see weather/SkyCard.jsx.
 */
export default function TodayCard({ rows, nowRows, now, byPeriod, offRows, unassigned, dateLabel, departments, labelOf, clockOf, weather }) {
  const [tab, setTab] = useState('duty');
  const [switched, setSwitched] = useState(false);
  const switchTo = (next) => {
    setTab(next);
    setSwitched(true);
  };

  return (
    <SkyCard now={now} weather={weather} count={nowRows.length} total={rows.length} dateLabel={dateLabel}>
      <div className={`${classes.skyBody} ${classes.skyInk}`}>
        <SegmentedControl
          fullWidth
          size="xs"
          value={tab}
          onChange={switchTo}
          classNames={{ root: classes.skySegments, indicator: classes.skySegmentIndicator, label: classes.skySegmentLabel }}
          data={[
            { value: 'duty', label: `On duty · ${rows.length}` },
            { value: 'off', label: `Not on duty · ${offRows.length + unassigned.length}` },
          ]}
        />
        {/* Keyed by tab, so switching replays its slide-in - from the side of the tab chosen. Not
            on first showing (`switched`), where the card shouldn't move. */}
        <div key={tab} className={classes.tabPanel} data-from={switched ? (tab === 'off' ? 'right' : 'left') : undefined}>
          {tab === 'duty' ? (
            <OnDutyPanel
              rows={rows}
              nowRows={nowRows}
              now={now}
              byPeriod={byPeriod}
              dateLabel={dateLabel}
              departments={departments}
              labelOf={labelOf}
              clockOf={clockOf}
            />
          ) : (
            <NotOnDutyPanel offRows={offRows} unassigned={unassigned} labelOf={labelOf} dateLabel={dateLabel} />
          )}
        </div>
      </div>
    </SkyCard>
  );
}
