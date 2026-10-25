import { Badge, Button, Checkbox, Group, Menu, Skeleton, Stack, Table, Text, UnstyledButton } from '@mantine/core';
import EmployeeAvatar from '../components/EmployeeAvatar';
import { STATUS_COLORS } from '../theme/status';
import { employmentLabel, getLicenseStatus, getStatusColor, nameWithMiddleInitial } from './employeeUtils';
import classes from './EmployeeManagement.module.css';

/*
 * The Employees list's parts (EmployeeList.jsx): the cells its columns use (employeeListColumns.jsx),
 * the picker for those columns, the count chips that filter it, the card a phone shows instead of a
 * row, and the placeholders while it loads.
 */

/** Regular / Probationary / Ended: stages, not warnings — category colours (docs/DESIGN_SYSTEM.md). */
const EMPLOYMENT_COLORS = { Regular: 'blue', Probationary: 'grape', Ended: 'gray' };

export const Dash = () => (
  <Text size="sm" c="dimmed">
    —
  </Text>
);

/** The license column's content: the number (or "Missing"), and a dot when it's expiring or expired. */
export function LicenseCell({ employee, position, licenseWarningDays, align = 'center' }) {
  if (!position?.requiresLicense) return <Dash />;
  const status = getLicenseStatus(employee.licenseValidUntil, licenseWarningDays);
  return (
    <Group gap={6} wrap="nowrap" justify={align}>
      {employee.licenseNumber ? (
        <Text size="sm">{employee.licenseNumber}</Text>
      ) : (
        <Badge variant="light" color={STATUS_COLORS.danger} size="xs" radius="sm" tt="none">
          Missing
        </Badge>
      )}
      {status && status.key !== 'valid' && (
        <Badge variant="dot" color={status.color} size="xs" radius="sm" tt="none">
          {status.label}
        </Badge>
      )}
    </Group>
  );
}

export function EmploymentBadge({ employee, statuses }) {
  // Regular / Probationary — or Ended, once their status ends employment (Resigned, say).
  const label = employmentLabel(employee, statuses);
  if (!label) return <Dash />;
  return (
    <Badge variant="light" color={EMPLOYMENT_COLORS[label]} size="sm" radius="sm" tt="none">
      {label}
    </Badge>
  );
}

/** A value with a quieter line under it (a date and how long ago, a status and since when). */
export const Stacked = ({ top, bottom }) => (
  <Stack gap={2} align="center">
    {top}
    {bottom && (
      <Text size="xs" c="dimmed">
        {bottom}
      </Text>
    )}
  </Stack>
);

/** "Columns": a menu of checkboxes for the optional columns (Employee is always shown). */
export function ColumnPicker({ columns, shown, onToggle, onReset, icon, className }) {
  return (
    <Menu position="bottom-end" closeOnItemClick={false} shadow="md" width={220}>
      <Menu.Target>
        <Button size="compact-sm" variant="default" leftSection={icon} className={className}>
          Columns
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>Show columns</Menu.Label>
        {columns.map((column) => (
          <Menu.Item key={column.key} onClick={() => onToggle(column.key)}>
            <Checkbox size="xs" label={column.label} checked={shown.has(column.key)} readOnly tabIndex={-1} styles={{ input: { cursor: 'pointer' }, label: { cursor: 'pointer' } }} />
          </Menu.Item>
        ))}
        <Menu.Divider />
        <Menu.Item onClick={onReset}>
          <Text size="xs" c="dimmed">
            Back to the usual columns
          </Text>
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

/**
 * The quick filters, each with how many it would show (within the search and filters): employment
 * stages and license problems. Clicking one shows just those; again, everyone. Ones with nobody are
 * left out, unless picked.
 */
const QUICK_FILTERS = [
  { group: 'employment', value: 'probationary', label: 'Probationary', color: 'grape' },
  { group: 'employment', value: 'ended', label: 'Ended', color: 'gray' },
  { group: 'license', value: 'expiring', label: 'License expiring', color: STATUS_COLORS.warning },
  { group: 'license', value: 'expired', label: 'License expired', color: STATUS_COLORS.danger },
  { group: 'license', value: 'missing', label: 'License missing', color: STATUS_COLORS.danger },
];

export function QuickFilters({ summary, picked, onPick, showLicense }) {
  if (!summary) return null;
  const chips = QUICK_FILTERS.filter((f) => (showLicense || f.group !== 'license') && (summary[f.group]?.[f.value] > 0 || picked[f.group] === f.value));
  if (chips.length === 0) return null;
  return (
    <Group gap="xs" className={classes.quickFilters} role="group" aria-label="Quick filters">
      {chips.map((f) => {
        const on = picked[f.group] === f.value;
        return (
          <Button
            key={f.value}
            size="compact-sm"
            radius="xl"
            variant={on ? 'light' : 'default'}
            color={on ? f.color : 'gray'}
            aria-pressed={on}
            onClick={() => onPick(f.group, on ? '' : f.value)}
            rightSection={
              <Badge size="xs" variant={on ? 'filled' : 'light'} color={f.color} radius="xl">
                {summary[f.group]?.[f.value] ?? 0}
              </Badge>
            }
          >
            {f.label}
          </Button>
        );
      })}
    </Group>
  );
}

/** A phone's row: the person, their position and department, then their status, employment and license. */
export function EmployeeCard({ employee, context, onOpen }) {
  const { positionByName, departmentById, statuses, licenseWarningDays } = context;
  const position = positionByName[employee.position];
  const department = departmentById[employee.departmentId];
  const license = position?.requiresLicense ? getLicenseStatus(employee.licenseValidUntil, licenseWarningDays) : null;
  const missing = position?.requiresLicense && !employee.licenseNumber;
  return (
    <UnstyledButton className={classes.employeeCard} onClick={onOpen} aria-label={`View ${employee.name || 'this employee'}`}>
      <EmployeeAvatar employee={employee} size={38} />
      <div className={classes.employeeCardMain}>
        <Text size="sm" fw={600} truncate>
          {nameWithMiddleInitial(employee) || 'Untitled'}
        </Text>
        <Text size="xs" c="dimmed" truncate>
          {[employee.position, department?.name].filter(Boolean).join(' · ') || '—'}
        </Text>
        <Group gap={6} mt={4}>
          {employee.status && (
            <Badge variant="light" color={getStatusColor(statuses, employee.status)} size="sm" radius="sm" tt="none">
              {employee.status}
            </Badge>
          )}
          {employmentLabel(employee, statuses) && <EmploymentBadge employee={employee} statuses={statuses} />}
          {missing && (
            <Badge variant="light" color={STATUS_COLORS.danger} size="sm" radius="sm" tt="none">
              License missing
            </Badge>
          )}
          {license && license.key !== 'valid' && (
            <Badge variant="dot" color={license.color} size="sm" radius="sm" tt="none">
              {license.label}
            </Badge>
          )}
        </Group>
      </div>
    </UnstyledButton>
  );
}

/** Placeholder rows while the first page loads, shaped like the real ones. */
export function SkeletonRows({ columnCount, rows = 8 }) {
  return Array.from({ length: rows }, (_, i) => (
    <Table.Tr key={i} aria-hidden>
      <Table.Td className={classes.stickyEmployee}>
        <div className={classes.employee}>
          <Skeleton circle height={32} />
          <Skeleton height={10} width="60%" radius="xl" />
        </div>
      </Table.Td>
      {Array.from({ length: columnCount }, (__, j) => (
        <Table.Td key={j}>
          <Skeleton height={10} width="70%" radius="xl" mx="auto" />
        </Table.Td>
      ))}
    </Table.Tr>
  ));
}

/** Placeholder cards while the first page loads (a phone). */
export function SkeletonCards({ count = 6 }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className={classes.employeeCard} aria-hidden>
      <Skeleton circle height={38} />
      <div className={classes.employeeCardMain}>
        <Skeleton height={10} width="55%" radius="xl" />
        <Skeleton height={8} width="75%" radius="xl" mt={8} />
        <Skeleton height={16} width="40%" radius="sm" mt={8} />
      </div>
    </div>
  ));
}
