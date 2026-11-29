import { useState } from 'react';
import { Alert, Button, Checkbox, Group, MultiSelect, ScrollArea, SegmentedControl, Select, SimpleGrid, Stack, Text, TextInput } from '@mantine/core';
import Modal from '../components/Modal';
import useAsyncAction from '../hooks/useAsyncAction';
import { getAllEmployees } from '../api/employees';
import { useSalaryClassifications } from '../hooks/useSalaryClassifications';
import { useShifts } from '../hooks/useSchedules';
import { useShiftCodes } from '../hooks/useShiftCodes';
import { getEmployeeShiftMap, getLeaveCreditConsumedDates } from './employeeScheduleUtils';
import { getErrorMessage } from '../utils/apiErrors';
import { SEX_OPTIONS, effectiveSalary } from './employeeUtils';
import { SERVICE_OPTIONS, exportColumns, exportExcel, exportPdf, selectForExport } from './employeeExport';
import { STATUS_COLORS } from '../theme/status';

/**
 * The Employees list's Export: each employee's basic info (ID, name and suffix, sex, birth date and age,
 * department, position, PRC license and its validity, hire date and length of service, employment,
 * status, the date employment ended (Date resigned), contact details,
 * address) as a PDF or an Excel file — optionally with their salary (classification, where it comes
 * from, monthly and daily rate: their own if one is set, otherwise their position's) and leave credits
 * (left and used). Which departments are
 * included is ticked here (all of the user's, to start with — or the one the list is filtered to),
 * then the filters: status, employment type, sex, years of service and a search.
 *
 *   <EmployeeExportDialog opened={…} onClose={…} departments={scoped} statuses={statuses}
 *                         initial={{ departmentIds, status, search }} canPickNoDepartment />
 */
export default function EmployeeExportDialog({ opened, onClose, ...props }) {
  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={600}>Export employees</Text>} centered radius="lg" size="lg">
      {opened && <ExportForm {...props} onClose={onClose} />}
    </Modal>
  );
}

function ExportForm({ departments, statuses, positions = [], initial, canPickNoDepartment, onClose }) {
  // For the optional columns: salary tiers, and everyone's shifts (leave credits used).
  const salaryClassifications = useSalaryClassifications();
  const shifts = useShifts();
  const shiftCodes = useShiftCodes();
  // The list's department filter takes its sub-departments along, as the list does.
  const picked = initial.departmentIds ?? [];
  const startingDepartments = () => {
    if (picked.length === 0) return departments.map((d) => d.id);
    return departments.filter((d) => picked.includes(d.id) || picked.includes(d.parentId)).map((d) => d.id);
  };
  const [format, setFormat] = useState('xlsx');
  const [departmentIds, setDepartmentIds] = useState(startingDepartments);
  const [noDepartment, setNoDepartment] = useState(canPickNoDepartment && picked.length === 0);
  const [statusNames, setStatusNames] = useState(initial.status && initial.status !== 'all' ? [initial.status] : []);
  const [employment, setEmployment] = useState('all');
  const [sex, setSex] = useState('all');
  const [service, setService] = useState('any');
  const [withSalary, setWithSalary] = useState(false);
  const [withLeave, setWithLeave] = useState(false);
  const extrasLoading =
    (withSalary && salaryClassifications.status !== 'success') || (withLeave && (shifts.status !== 'success' || shiftCodes.status !== 'success'));
  const [search, setSearch] = useState(initial.search ?? '');
  const [result, setResult] = useState('');
  const run = useAsyncAction();

  const chosen = new Set(departmentIds);
  const toggle = (department, checked) => {
    // A main department takes its sub-departments with it.
    const ids = [department.id, ...departments.filter((d) => d.parentId === department.id).map((d) => d.id)];
    setDepartmentIds((current) => (checked ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id))));
  };
  const allChecked = departmentIds.length === departments.length && (!canPickNoDepartment || noDepartment);
  const nothingChosen = departmentIds.length === 0 && !noDepartment;

  const handleExport = async () => {
    setResult('');
    const failure = await run.run(async () => {
      const everyone = await getAllEmployees();
      const names = new Map(departments.map((d) => [d.id, d.name]));
      const picked = selectForExport(
        everyone,
        { departmentIds, noDepartment, statuses: statusNames, employment, sex, service, search },
        departments.map((d) => d.id),
        statuses
      );
      if (picked.length === 0) {
        setResult('No employees match — nothing was exported.');
        return;
      }
      const positionOf = new Map(positions.map((p) => [p.name, p]));
      const tierOf = new Map(salaryClassifications.data.map((c) => [c.id, c]));
      const context = {
        statuses, // which end employment (Employment "Ended", service to that date)
        departmentName: (id) => names.get(id) ?? '',
        // Their own salary when they have one, otherwise their position's classification.
        salaryOf: (e) => effectiveSalary(e, tierOf.get(positionOf.get(e.position)?.salaryClassificationId)),
        leaveOf: (e) => {
          const used = getLeaveCreditConsumedDates(getEmployeeShiftMap(shifts.data, e.id), shiftCodes.data).length;
          return { used, left: (e.leaveCredits ?? 0) - used };
        },
      };
      const columns = exportColumns({ salary: withSalary, leave: withLeave });
      const included = [
        allChecked ? 'All departments' : `${departmentIds.length} department${departmentIds.length === 1 ? '' : 's'}${noDepartment ? ' (and no department)' : ''}`,
        statusNames.length ? `Status: ${statusNames.join(', ')}` : 'All statuses',
        employment !== 'all' && employment,
        sex !== 'all' && sex,
        service !== 'any' && SERVICE_OPTIONS.find((o) => o.value === service)?.label + ' of service',
        search.trim() && `Matching "${search.trim()}"`,
      ].filter(Boolean);
      const meta = {
        columns,
        title: 'Employees',
        subtitle: `${picked.length} employee${picked.length === 1 ? '' : 's'} · ${included.join(' · ')} · Exported ${new Date().toLocaleString()}`,
      };
      await (format === 'pdf' ? exportPdf(picked, context, meta) : exportExcel(picked, context, meta));
      onClose();
    });
    if (failure) setResult('');
  };

  return (
    <Stack gap="md">
      <div>
        <Text size="sm" fw={500} mb={6}>
          Format
        </Text>
        <SegmentedControl
          fullWidth
          value={format}
          onChange={setFormat}
          data={[
            { value: 'xlsx', label: 'Excel (.xlsx)' },
            { value: 'pdf', label: 'PDF' },
          ]}
        />
      </div>

      <div>
        <Group justify="space-between" mb={6}>
          <Text size="sm" fw={500}>
            Departments
          </Text>
          <Group gap={4}>
            <Button
              size="compact-xs"
              variant="subtle"
              onClick={() => {
                setDepartmentIds(departments.map((d) => d.id));
                setNoDepartment(canPickNoDepartment);
              }}
              disabled={allChecked}
            >
              Select all
            </Button>
            <Button
              size="compact-xs"
              variant="subtle"
              color="gray"
              onClick={() => {
                setDepartmentIds([]);
                setNoDepartment(false);
              }}
              disabled={nothingChosen}
            >
              Clear
            </Button>
          </Group>
        </Group>
        <ScrollArea.Autosize mah={200} type="auto">
          <Stack gap={6}>
            {departments.map((d) => (
              <Checkbox
                key={d.id}
                label={d.name}
                checked={chosen.has(d.id)}
                onChange={(e) => toggle(d, e.currentTarget.checked)}
                ml={d.parentId ? 'md' : 0}
              />
            ))}
            {canPickNoDepartment && (
              <Checkbox label="No department" checked={noDepartment} onChange={(e) => setNoDepartment(e.currentTarget.checked)} />
            )}
          </Stack>
        </ScrollArea.Autosize>
      </div>

      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
        <MultiSelect
          label="Status"
          placeholder={statusNames.length ? undefined : 'All statuses'}
          variant="filled"
          data={statuses.map((s) => s.name)}
          value={statusNames}
          onChange={setStatusNames}
          clearable
        />
        <Select
          label="Employment"
          variant="filled"
          data={[
            { value: 'all', label: 'Any employment' },
            { value: 'Regular', label: 'Regular' },
            { value: 'Probationary', label: 'Probationary' },
            { value: 'Ended', label: 'Ended' },
          ]}
          value={employment}
          onChange={(value) => value && setEmployment(value)}
          allowDeselect={false}
        />
        <Select
          label="Sex"
          variant="filled"
          data={[{ value: 'all', label: 'Male and female' }, ...SEX_OPTIONS.map((s) => ({ value: s, label: s }))]}
          value={sex}
          onChange={(value) => value && setSex(value)}
          allowDeselect={false}
        />
        <Select
          label="Years of service"
          variant="filled"
          data={SERVICE_OPTIONS}
          value={service}
          onChange={(value) => value && setService(value)}
          allowDeselect={false}
        />
        <TextInput
          label="Search"
          placeholder="Name, ID, position or address"
          variant="filled"
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
        />
      </SimpleGrid>

      <div>
        <Text size="xs" c="dimmed" mb={8}>
          Exported for each employee: ID, name and suffix, sex, date of birth and age, department, position, PRC license and its
          validity, date hired and length of service, employment, status, date resigned, mobile number, Gmail and address.
          Also include:
        </Text>
        <Group gap="lg">
          <Checkbox
            label="Salary (monthly and daily rate)"
            description="Their own salary if set, otherwise their position's classification"
            checked={withSalary}
            onChange={(e) => setWithSalary(e.currentTarget.checked)}
          />
          <Checkbox
            label="Leave credits"
            description="Left and used"
            checked={withLeave}
            onChange={(e) => setWithLeave(e.currentTarget.checked)}
          />
        </Group>
      </div>

      {(result || run.error) && (
        <Alert color={run.error ? STATUS_COLORS.danger : STATUS_COLORS.warning} variant="light" radius="md" role="status">
          {run.error ? `Not exported: ${getErrorMessage(run.error)}` : result}
        </Alert>
      )}

      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={handleExport} loading={run.pending || extrasLoading} disabled={nothingChosen}>
          Export
        </Button>
      </Group>
    </Stack>
  );
}
