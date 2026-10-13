import { useUnmatchedPunches } from '../hooks/useAttendance';
import layout from '../EmployeeManagement/ManagerLayout.module.css';
import AttendanceDevicesPanel from './AttendanceDevicesPanel';
import DatabaseImportCard from './DatabaseImportCard';
import RecentPunchesPanel from './RecentPunchesPanel';
import UnmatchedPunchesPanel from './UnmatchedPunchesPanel';

/**
 * Settings › Biometric devices: the fingerprint / face devices (numbers, set-up, one card each),
 * importing from the attendance software's database for punches a device no longer has, and the
 * punches whose User ID no employee has, then the log of the latest punches.
 */
export default function BiometricSettings({ canEdit }) {
  const unmatched = useUnmatchedPunches();
  return (
    <div className={layout.page}>
      <AttendanceDevicesPanel
        canEdit={canEdit}
        unmatchedCount={unmatched.data.length}
        aside={<DatabaseImportCard canEdit={canEdit} />}
      />
      <UnmatchedPunchesPanel />
      <RecentPunchesPanel />
    </div>
  );
}
