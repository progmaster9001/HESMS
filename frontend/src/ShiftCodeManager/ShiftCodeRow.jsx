import { Badge, Group, Table, Text } from '@mantine/core';
import { ClockIcon } from './Icons';
import ShiftBadge from './ShiftBadge';
import { DEFAULT_SHIFT_VALUE, cx, formatRange } from './shiftCodeUtils';
import classes from './ShiftCodeManager.module.css';

/**
 * One shift. Selecting the row (a click, or Enter/Space) opens its dialog, where it's edited and
 * deleted; its assigned (main) departments are edited there too.
 */
export default function ShiftCodeRow({ shift, groupLabel, periodLabel, mainDepartments, onOpen }) {
  const times = shift.ranges.map(formatRange).join(' / ');
  const assignedAll = mainDepartments.length > 0 && mainDepartments.every((d) => shift.departments.includes(d.id));
  const assignedDepartments = mainDepartments.filter((d) => shift.departments.includes(d.id));

  return (
    <Table.Tr
      className={classes.selectableRow}
      tabIndex={0}
      aria-label={`Open ${shift.name}`}
      onClick={() => onOpen(shift.id)}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        onOpen(shift.id);
      }}
    >
      <Table.Td className={cx(classes.stickyLabel, classes.labelCell)}>
        <div className={classes.shiftName} title={shift.name}>
          {shift.name}
        </div>
        <div className={classes.shiftMeta}>
          {times ? (
            <span className={classes.time} title={times}>
              <ClockIcon width={12} height={12} />
              <span className={classes.timeText}>{times}</span>
            </span>
          ) : (
            <span className={classes.time}>No fixed hours</span>
          )}
          {groupLabel && (
            <Badge size="xs" variant="light" color="gray" radius="sm" tt="none" title={`Counts toward ${groupLabel}`}>
              {groupLabel}
            </Badge>
          )}
          {periodLabel && (
            <Badge size="xs" variant="light" color="indigo" radius="sm" tt="none" title={`${periodLabel} shift`}>
              {periodLabel}
            </Badge>
          )}
          {shift.isHoliday && (
            <Badge size="xs" variant="light" color="orange" radius="sm" tt="none" title="Holiday-related">
              Holiday
            </Badge>
          )}
          {shift.consumesLeaveCredit && (
            <Badge size="xs" variant="light" color="grape" radius="sm" tt="none" title="Consumes a leave credit">
              Leave credit
            </Badge>
          )}
        </div>
      </Table.Td>

      <Table.Td>
        <ShiftBadge code={shift.code} background={shift.background} color={shift.color} />
      </Table.Td>

      <Table.Td>
        <Text size="sm" fw={600} title="Workload weight for this shift">
          {shift.value ?? DEFAULT_SHIFT_VALUE}
        </Text>
      </Table.Td>

      <Table.Td className={classes.deptCell}>
        {assignedDepartments.length === 0 ? (
          <Text size="xs" c="dimmed">
            No departments yet
          </Text>
        ) : assignedAll ? (
          <Badge variant="light" color="teal" size="sm" radius="sm" tt="none">
            All departments
          </Badge>
        ) : (
          <Group gap={4} wrap="wrap">
            {assignedDepartments.map((department) => (
              <Badge key={department.id} variant="light" color="gray" size="sm" radius="sm" tt="none">
                {department.name}
              </Badge>
            ))}
          </Group>
        )}
      </Table.Td>
    </Table.Tr>
  );
}
