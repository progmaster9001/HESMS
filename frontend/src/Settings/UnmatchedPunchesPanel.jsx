import { Badge, Text } from '@mantine/core';
import DataState from '../components/DataState';
import { useUnmatchedPunches } from '../hooks/useAttendance';
import layout from '../EmployeeManagement/ManagerLayout.module.css';
import classes from './BiometricSettings.module.css';

const SHOWN = 10; // the most recent User IDs listed

const when = (value) =>
  new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * Settings › Biometric devices: punches from User IDs that no employee has — usually a new hire
 * enrolled on the device before being added here, or an ID number entered wrong. They wait here,
 * and attach to the employee by themselves once one has that ID number (added, or corrected).
 */
export default function UnmatchedPunchesPanel() {
  const unmatched = useUnmatchedPunches();
  return (
    <section className={`${classes.section} ${classes.ruled}`}>
      <div className={layout.cardHead}>
        <div className={layout.cardTitle}>
          <Text fw={700}>
            Unmatched punches{' '}
            {unmatched.data.length > 0 && (
              <Badge size="sm" variant="light" color="orange" radius="sm" ml={4}>
                {unmatched.data.length}
              </Badge>
            )}
          </Text>
          <Text size="xs" c="dimmed">
            Punches from User IDs that no employee has. They&apos;re kept, and move to the employee by themselves
            once someone is added with that ID number or theirs is corrected (User ID 15 matches ID number 15).
            Punches from before that employee&apos;s date hired stay here.
          </Text>
        </div>
      </div>
      <DataState compact state={unmatched} loadingLabel="Loading…" errorTitle="Unable to load unmatched punches.">
        {() =>
          unmatched.data.length === 0 ? (
            <Text size="sm" c="dimmed">
              Every punch belongs to an employee.
            </Text>
          ) : (
            <>
              {unmatched.data.length > SHOWN && (
                <Text size="xs" c="dimmed">
                  The {SHOWN} most recent of {unmatched.data.length} User IDs:
                </Text>
              )}
              <div className={classes.unmatchedGrid}>
                {unmatched.data.slice(0, SHOWN).map((u) => (
                  <div key={u.pin} className={classes.unmatchedItem}>
                    <Text size="sm" fw={600}>
                      User ID{' '}
                      <Text span ff="monospace" fw={700}>
                        {u.pin}
                      </Text>
                      <Text span size="xs" c="dimmed" fw={400}>
                        {' '}
                        · {u.count} punch{u.count === 1 ? '' : 'es'}
                      </Text>
                    </Text>
                    <Text size="xs" c="dimmed">
                      {u.count === 1 ? when(u.lastAt) : `${when(u.firstAt)} – ${when(u.lastAt)}`}
                      {u.devices.length > 0 && ` · ${u.devices.join(', ')}`}
                    </Text>
                  </div>
                ))}
              </div>
            </>
          )
        }
      </DataState>
    </section>
  );
}
