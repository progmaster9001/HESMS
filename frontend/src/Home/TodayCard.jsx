import { useState } from 'react';
import { SegmentedControl } from '@mantine/core';
import HomeCard from './HomeCard';
import NotOnDutyPanel from './NotOnDutyPanel';
import OnDutyPanel from './OnDutyPanel';

/**
 * Today at a glance, in one card with a button group to switch between who is on duty (the count,
 * AM / PM / Night split and the first 10 people) and who isn't (on leave or off, and rostered
 * without a shift yet). Both panels get data already limited to the departments the signed-in user
 * may see.
 */
export default function TodayCard({ rows, byPeriod, offRows, unassigned, dateLabel, departments, labelOf }) {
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
        <OnDutyPanel rows={rows} byPeriod={byPeriod} dateLabel={dateLabel} departments={departments} labelOf={labelOf} />
      ) : (
        <NotOnDutyPanel offRows={offRows} unassigned={unassigned} labelOf={labelOf} dateLabel={dateLabel} />
      )}
    </HomeCard>
  );
}
