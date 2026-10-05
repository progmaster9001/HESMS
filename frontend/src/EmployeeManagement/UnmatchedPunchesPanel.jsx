import { Badge, Group, Paper, Stack, Text } from '@mantine/core';
import DataState from '../components/DataState';
import { useUnmatchedPunches } from '../hooks/useAttendance';
import classes from './EmployeeManagement.module.css';

const SHOWN = 10; // the most recent User IDs listed

const when = (value) =>
  new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * Configuration: fingerprint punches from User IDs that no employee has — usually a new hire
 * enrolled on the device before being added here, or an ID number entered wrong. They wait here,
 * and attach to the employee by themselves once one has that ID number (added, or corrected).
 */
export default function UnmatchedPunchesPanel() {
  const unmatched = useUnmatchedPunches();
  return (
    <Paper withBorder radius="md" p="md" maw={460} className={classes.configPanel}>
      <Stack gap={4}>
        <Group gap={8}>
          <Text size="sm" fw={600}>
            Unmatched punches
          </Text>
          {unmatched.data.length > 0 && (
            <Badge size="sm" variant="light" color="orange" radius="sm">
              {unmatched.data.length}
            </Badge>
          )}
        </Group>
        <Text size="xs" c="dimmed">
          Punches from fingerprint User IDs that no employee has. They&apos;re kept, and move to the employee by
          themselves once someone is added with that ID number or theirs is corrected (User ID 15 matches E-015 or
          15). Punches from before that employee&apos;s date hired stay here.
        </Text>
        <DataState state={unmatched} loadingLabel="Loading…" errorTitle="Unable to load unmatched punches.">
          {() =>
            unmatched.data.length === 0 ? (
              <Text size="sm" c="dimmed" py="sm">
                Every punch belongs to an employee.
              </Text>
            ) : (
              <div className={classes.deviceList}>
                {unmatched.data.length > SHOWN && (
                  <Text size="xs" c="dimmed" pt={4}>
                    The {SHOWN} most recent of {unmatched.data.length} User IDs:
                  </Text>
                )}
                {unmatched.data.slice(0, SHOWN).map((u) => (
                  <div key={u.pin} className={classes.deviceRow}>
                    <div className={classes.deviceInfo}>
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
                  </div>
                ))}
              </div>
            )
          }
        </DataState>
      </Stack>
    </Paper>
  );
}
