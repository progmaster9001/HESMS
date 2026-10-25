import { useState } from 'react';
import { Badge, Group, Text } from '@mantine/core';
import { Dash, EmploymentBadge, LicenseCell, Stacked } from './EmployeeListParts';
import { calculateAge, formatDate, formatMobileNumber, getStatusColor, serviceLength } from './employeeUtils';

/* The Employees list's columns (EmployeeList.jsx), and which of them this browser shows. */

/**
 * The columns after Employee (always shown), in order: `sort` is the list's sort key (?sort=) when
 * the column sorts, `shown` whether it's on until the user picks, `full` whether it needs the full
 * record (roles with Employees view), `cell(employee, context)` its content.
 */
export const LIST_COLUMNS = [
  { key: 'idNo', label: 'ID', sort: 'idNo', shown: true, cell: (e) => <Text size="sm" c="dimmed">{e.idNo}</Text> },
  { key: 'sex', label: 'Sex', sort: 'sex', shown: true, cell: (e) => <Text size="sm">{e.sex || '—'}</Text> },
  {
    key: 'dateOfBirth',
    label: 'Date of birth',
    sort: 'dateOfBirth',
    shown: true,
    // The age under the date (one column for both).
    cell: (e) => {
      if (!e.dateOfBirth) return <Dash />;
      const age = calculateAge(e.dateOfBirth);
      return <Stacked top={<Text size="sm">{formatDate(e.dateOfBirth)}</Text>} bottom={age === null ? null : `${age} years old`} />;
    },
  },
  {
    key: 'position',
    label: 'Position',
    sort: 'position',
    shown: true,
    cell: (e, { positionByName }) => (
      <Group gap={6} wrap="nowrap">
        <Text size="sm" truncate>
          {e.position || '—'}
        </Text>
        {positionByName[e.position]?.suffix && (
          <Badge variant="outline" color="gray" size="xs" radius="sm" tt="none">
            {positionByName[e.position].suffix}
          </Badge>
        )}
      </Group>
    ),
  },
  {
    key: 'license',
    label: 'License No.',
    sort: 'license',
    shown: true,
    full: true,
    cell: (e, { positionByName, licenseWarningDays }) => (
      <LicenseCell employee={e} position={positionByName[e.position]} licenseWarningDays={licenseWarningDays} />
    ),
  },
  {
    key: 'department',
    label: 'Department',
    sort: 'department',
    shown: true,
    cell: (e, { departmentById }) => {
      const department = departmentById[e.departmentId];
      if (!department) return <Dash />;
      return (
        <Stacked
          top={
            <Badge variant="light" color="gray" radius="sm" tt="none">
              {department.name}
            </Badge>
          }
          bottom={department.parentId ? departmentById[department.parentId]?.name : null}
        />
      );
    },
  },
  {
    key: 'dateHired',
    label: 'Date hired',
    sort: 'dateHired',
    shown: true,
    // How long they've been with us — to the day their employment ended, for a status that ends it.
    cell: (e, { statuses }) =>
      e.dateHired ? (
        <Stacked top={<Text size="sm">{formatDate(e.dateHired)}</Text>} bottom={serviceLength(e, statuses)} />
      ) : (
        // Still being found out (it can be left blank until then).
        <Text size="xs" c="dimmed" fs="italic">
          Not set
        </Text>
      ),
  },
  { key: 'employment', label: 'Employment', sort: 'employment', shown: true, cell: (e, { statuses }) => <EmploymentBadge employee={e} statuses={statuses} /> },
  {
    key: 'status',
    label: 'Status',
    sort: 'status',
    shown: true,
    cell: (e, { statuses }) =>
      e.status ? (
        <Stacked
          top={
            <Badge variant="light" color={getStatusColor(statuses, e.status)} radius="sm" tt="none">
              {e.status}
            </Badge>
          }
          bottom={e.statusDate ? formatDate(e.statusDate) : null}
        />
      ) : (
        <Dash />
      ),
  },
  { key: 'mobileNumber', label: 'Mobile number', shown: false, full: true, cell: (e) => <Text size="sm">{formatMobileNumber(e.mobileNumber) || '—'}</Text> },
  {
    key: 'email',
    label: 'Gmail',
    shown: false,
    full: true,
    left: true,
    cell: (e) => (
      <Text size="sm" truncate title={e.email || undefined}>
        {e.email || '—'}
      </Text>
    ),
  },
  {
    key: 'address',
    label: 'Address',
    shown: true,
    full: true,
    left: true,
    cell: (e) => (
      <Text size="sm" c="dimmed" truncate title={e.address || undefined}>
        {e.address || '—'}
      </Text>
    ),
  },
];

const COLUMNS_KEY = 'hesms.employeeList.columns';

/**
 * Which columns are shown — this browser's choice (kept in localStorage), the defaults until one is
 * made. Returns [shownKeys (a Set), toggle(key), reset()].
 */
export function useListColumns() {
  const defaults = () => new Set(LIST_COLUMNS.filter((c) => c.shown).map((c) => c.key));
  const [shown, setShown] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? 'null');
      if (Array.isArray(saved)) return new Set(saved.filter((key) => LIST_COLUMNS.some((c) => c.key === key)));
    } catch {
      // Unreadable or blocked: the defaults.
    }
    return defaults();
  });
  const save = (next) => {
    setShown(next);
    try {
      localStorage.setItem(COLUMNS_KEY, JSON.stringify([...next]));
    } catch {
      // Storage blocked: the choice lasts until the page is left.
    }
  };
  const toggle = (key) => {
    const next = new Set(shown);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    save(next);
  };
  const reset = () => {
    try {
      localStorage.removeItem(COLUMNS_KEY);
    } catch {
      // Storage blocked: nothing kept anyway.
    }
    setShown(defaults());
  };
  return [shown, toggle, reset];
}

