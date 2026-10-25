import { Badge, Table, Text } from '@mantine/core';
import DataState from '../components/DataState';
import { useRecentPunches } from '../hooks/useAttendance';
import layout from '../EmployeeManagement/ManagerLayout.module.css';
import classes from './BiometricSettings.module.css';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 'YYYY-MM-DD' + 'HH:mm:ss' (the device's own clock) → 'Oct 5, 7:34 AM'. */
const when = (date, time) => {
  const [, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${h % 12 || 12}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

/** How the person identified themselves, as ZKTeco devices number it. */
const METHODS = { 0: 'Password', 1: 'Fingerprint', 2: 'Card', 4: 'Card', 15: 'Face', 25: 'Palm' };

/**
 * Settings › Biometric devices, below Unmatched punches: the 20 latest punches from the devices,
 * newest first - who (or the User ID, when no employee has it), in or out, from which device and
 * how. Updates as punches arrive (live updates: 'attendance').
 */
export default function RecentPunchesPanel() {
  const punches = useRecentPunches();
  return (
    <section className={`${classes.section} ${classes.ruled}`}>
      <div className={layout.cardHead}>
        <div className={layout.cardTitle}>
          <Text fw={700}>Log</Text>
          <Text size="xs" c="dimmed">
            The 20 latest punches.
          </Text>
        </div>
      </div>
      <DataState compact state={punches} loadingLabel="Loading…" errorTitle="Unable to load the log.">
        {() =>
          punches.data.length === 0 ? (
            <Text size="sm" c="dimmed">
              No punches yet.
            </Text>
          ) : (
            <div className={classes.logScroll}>
              <Table className={classes.logTable} withRowBorders verticalSpacing={6}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>When</Table.Th>
                    <Table.Th>Employee</Table.Th>
                    <Table.Th>In / out</Table.Th>
                    <Table.Th>Method</Table.Th>
                    <Table.Th>Device</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {punches.data.map((punch) => (
                    <Table.Tr key={punch.id}>
                      <Table.Td className={classes.logWhen}>{when(punch.date, punch.time)}</Table.Td>
                      <Table.Td>
                        {punch.employee ? (
                          <>
                            {punch.employee.name}{' '}
                            <Text span size="xs" c="dimmed">
                              · {punch.employee.idNo}
                            </Text>
                          </>
                        ) : (
                          <Text span size="sm" c="orange.7">
                            User ID {punch.pin} · no employee
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Badge size="sm" variant="light" color={punch.type === 'in' ? 'green' : 'red'} radius="sm" tt="none">
                          {punch.type === 'in' ? 'In' : 'Out'}
                        </Badge>
                      </Table.Td>
                      <Table.Td>{METHODS[punch.verifyMode] ?? '—'}</Table.Td>
                      <Table.Td className={classes.logDevice} title={punch.deviceSerial}>
                        {punch.deviceName || punch.deviceSerial}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </div>
          )
        }
      </DataState>
    </section>
  );
}
