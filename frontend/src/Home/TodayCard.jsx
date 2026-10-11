import { useState } from 'react';
import { SegmentedControl } from '@mantine/core';
import HomeCard from './HomeCard';
import NotOnDutyPanel from './NotOnDutyPanel';
import OnDutyPanel from './OnDutyPanel';

/**
 * Today at a glance, in one card with a button group to switch between who is on duty (who is
 * within their shift's time right now, today's AM / Day / PM / Night split, and everyone with duty
 * today one click away) and who isn't (on leave or off, and rostered
 * without a shift yet). Both panels get data already limited to the departments the signed-in user
 * may see.
 */
export default function TodayCard({ rows, nowRows, now, byPeriod, offRows, unassigned, dateLabel, departments, labelOf, clockOf }) {
  const [tab, setTab] = useState('duty');

  return (
    <HomeCard title="Today" subtitle={dateLabel}>
      <SegmentedControl
        fullWidth
        size="xs"
        value={tab}
        onChange={setTab}
        data={[
          { value: 'duty', label: `On duty · ${rows.length}` },
          { value: 'off', label: `Not on duty · ${offRows.length + unassigned.length}` },
        ]}
      />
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
    </HomeCard>
  );
}
