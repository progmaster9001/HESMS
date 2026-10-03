import { ActionIcon, Badge, Group, Table, Text } from '@mantine/core';
import ConfirmDeleteButton from './ConfirmDeleteButton';
import { ClockIcon, PencilIcon } from './Icons';
import ShiftBadge from './ShiftBadge';
import { DEFAULT_SHIFT_VALUE, cx, formatRange } from './shiftCodeUtils';
import classes from './ShiftCodeManager.module.css';

/** One shift. Its assigned (main) departments are edited from the Edit dialog, not this row. */
export default function ShiftCodeRow({ shift, groupLabel, periodLabel, mainDepartments, onEdit, onDelete }) {
  const times = shift.ranges.map(formatRange).join(' / ');
  const assignedAll = mainDepartments.length > 0 && mainDepartments.every((d) => shift.departments.includes(d.id));
  const assignedDepartments = mainDepartments.filter((d) => shift.departments.includes(d.id));

  return (
    <Table.Tr>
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

      <Table.Td>
        <Group gap={2} wrap="nowrap" justify="center">
          {/* No `onEdit` / `onDelete` means the user isn't allowed to — the control isn't shown. */}
          {onEdit && (
            <ActionIcon variant="subtle" color="gray" aria-label={`Edit ${shift.name}`} onClick={() => onEdit(shift.id)}>
              <PencilIcon />
            </ActionIcon>
          )}
          {onDelete && <ConfirmDeleteButton label={shift.name} onConfirm={() => onDelete(shift.id)} />}
        </Group>
      </Table.Td>
    </Table.Tr>
  );
}
