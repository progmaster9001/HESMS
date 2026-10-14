import { Box, Table, Text } from '@mantine/core';
import { SHIFT_PERIODS } from '../ScheduleTable/scheduleConfig';
import { SearchIcon } from './Icons';
import ShiftCodeRow from './ShiftCodeRow';
import { cx } from './shiftCodeUtils';
import classes from './ShiftCodeManager.module.css';
import { shiftGroups } from './shiftCodeUtils';

const periodLabels = Object.fromEntries(SHIFT_PERIODS.map((p) => [p.value, p.label]));

export default function ShiftCodeTable({ shifts, groups, departments = [], onOpen }) {
  const groupLabels = Object.fromEntries(groups.map((g) => [g.value, g.label]));

  return (
    <Box className={classes.scroller}>
      <Table
        className={classes.table}
        withRowBorders={false}
        style={{ minWidth: 'calc(var(--label-w) + var(--code-w) + var(--value-w))' }}
      >
        <colgroup>
          <col style={{ width: 'var(--label-w)' }} />
          <col style={{ width: 'var(--code-w)' }} />
          <col style={{ width: 'var(--value-w)' }} />
        </colgroup>

        <Table.Thead>
          <Table.Tr>
            <Table.Th className={cx(classes.stickyLabel, classes.headLabel)}>Shift</Table.Th>
            <Table.Th>Code</Table.Th>
            <Table.Th title="Workload weight for this shift">Value</Table.Th>
          </Table.Tr>
        </Table.Thead>

        <Table.Tbody>
          {shifts.length === 0 && (
            <Table.Tr>
              <Table.Td colSpan={3} className={classes.emptyCell}>
                <div className={classes.empty}>
                  <SearchIcon width={22} height={22} />
                  <Text fw={600}>No shifts match</Text>
                  <Text size="sm" c="dimmed">
                    Try a different search, or add a new shift.
                  </Text>
                </div>
              </Table.Td>
            </Table.Tr>
          )}

          {shifts.map((shift) => (
            <ShiftCodeRow
              key={shift.id}
              shift={shift}
              groupLabels={shiftGroups(shift).map((group) => groupLabels[group]).filter(Boolean)}
              periodLabel={periodLabels[shift.period]}
              departments={departments}
              onOpen={onOpen}
            />
          ))}
        </Table.Tbody>
      </Table>
    </Box>
  );
}
