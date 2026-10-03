import { useState } from 'react';
import { SegmentedControl } from '@mantine/core';
import HomeCard from '../HomeCard';
import LeavePanel from './LeavePanel';
import LicensesPanel from './LicensesPanel';
import PositionsPanel from './PositionsPanel';
import ProfilePanel from './ProfilePanel';
import StatusPanel from './StatusPanel';
import classes from '../Home.module.css';

const TABS = [
  { value: 'status', label: 'Status', hint: 'Everyone in your departments, by current status' },
  { value: 'profile', label: 'Profile', hint: 'How the team breaks down' },
  { value: 'positions', label: 'Positions', hint: 'Most common job titles in your departments' },
  { value: 'licenses', label: 'Licenses', hint: 'Licensed staff in your departments, by PRC standing' },
  { value: 'leave', label: 'Leave', hint: 'Leave credits left per employee' },
];

/**
 * Everything about who makes up the team, in one card with a button group to switch between
 * employee status, profile (tenure / age / sex / employment), top positions, PRC licenses and leave
 * credits. Each panel's data comes from homeUtils.js and is already limited to the departments the
 * signed-in user may see. This card is loaded on demand (it pulls in the charting library).
 */
export default function TeamCard({ statuses, profile, positions, licenses, leave }) {
  const [tab, setTab] = useState('status');
  const current = TABS.find((t) => t.value === tab);

  return (
    <HomeCard title="Team" subtitle={current.hint}>
      <div className={classes.tabsScroll}>
        <SegmentedControl fullWidth size="xs" value={tab} onChange={setTab} data={TABS.map(({ value, label }) => ({ value, label }))} />
      </div>
      {tab === 'status' && <StatusPanel statuses={statuses} />}
      {tab === 'profile' && <ProfilePanel data={profile} />}
      {tab === 'positions' && <PositionsPanel positions={positions} />}
      {tab === 'licenses' && <LicensesPanel breakdown={licenses} />}
      {tab === 'leave' && <LeavePanel leave={leave} />}
    </HomeCard>
  );
}
