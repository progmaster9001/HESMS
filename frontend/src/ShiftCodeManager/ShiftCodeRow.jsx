import { Badge, Table, Text } from '@mantine/core';
import { ClockIcon } from './Icons';
import ShiftBadge from './ShiftBadge';
import { DEFAULT_SHIFT_VALUE, cx, formatRange } from './shiftCodeUtils';
import classes from './ShiftCodeManager.module.css';

/**
 * One shift. Selecting the row (a click, or Enter/Space) opens its dialog, where it's edited and
 * deleted. Which employees can be given it is set on each employee's form (their Shifts button).
 */
export default function ShiftCodeRow({ shift, groupLabels = [], periodLabel, departments = [], onOpen }) {
  // The departments it's for (everyone there can be given it): named when one or two, else counted.
  const forDepartments = (shift.departmentIds ?? []).map((id) => departments.find((d) => d.id === id)?.name).filter(Boolean);

  // Each time, with the departments it's for when it isn't for all.
  const departmentName = (id) => departments.find((d) => d.id === id)?.name;
  const times = shift.ranges
    .map((range) => {
      const names = (range.departmentIds ?? []).map(departmentName).filter(Boolean);
      return names.length ? `${formatRange(range)} (${names.join(', ')})` : formatRange(range);
    })
    .join(' / ');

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
          {groupLabels.map((groupLabel) => (
            <Badge key={groupLabel} size="xs" variant="light" color="gray" radius="sm" tt="none" title={`Counts toward ${groupLabel}`}>
              {groupLabel}
            </Badge>
          ))}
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
          {forDepartments.length > 0 && (
            <Badge size="xs" variant="light" color="teal" radius="sm" tt="none" title={`For everyone in ${forDepartments.join(', ')}`}>
              {forDepartments.length <= 2 ? forDepartments.join(', ') : `${forDepartments.length} departments`}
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
    </Table.Tr>
  );
}
