import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ActionIcon, Alert, Badge, Box, Button, Group, Pagination, Select, Stack, Table, Text, TextInput, UnstyledButton } from '@mantine/core';
import Modal from '../components/Modal';
import PageHeader from '../components/PageHeader';
import { useDebouncedCallback, useMediaQuery } from '@mantine/hooks';
import { motion } from 'framer-motion';
import { DEFAULT_PAGE_SIZE } from '../api/pagination';
import DataState from '../components/DataState';
import { combineResources } from '../hooks/resourceStore';
import { useDepartments } from '../hooks/useDepartments';
import { createEmployee, refreshEmployees, useEmployeeDirectory, useEmployees } from '../hooks/useEmployees';
import { usePositions } from '../hooks/usePositions';
import { useSalaryClassifications } from '../hooks/useSalaryClassifications';
import { useShiftCodes } from '../hooks/useShiftCodes';
import { usePolicySettings } from '../hooks/useSettings';
import { useStatuses } from '../hooks/useStatuses';
import { useDepartmentScope } from '../Layout/PermissionsContext';
import useListMotion from '../motion/useListMotion';
import { DownloadIcon, PlusIcon, SearchIcon, UploadIcon } from '../ShiftCodeManager/Icons';
import DepartmentFilter from './DepartmentFilter';
import EmployeeExportDialog from './EmployeeExportDialog';
import ImportDialog from '../components/ImportDialog';
import { EMPLOYEE_IMPORT_COLUMNS } from '../constants/imports';
import { getErrorMessage } from '../utils/apiErrors';
import EmployeeForm from './EmployeeForm';
import { nameWithMiddleInitial } from './employeeUtils';
import { ColumnPicker, EmployeeCard, QuickFilters, SkeletonCards, SkeletonRows } from './EmployeeListParts';
import { LIST_COLUMNS, useListColumns } from './employeeListColumns';
import classes from './EmployeeManagement.module.css';
import EmployeeAvatar from '../components/EmployeeAvatar';
import { STATUS_COLORS } from '../theme/status';
import { notify } from '../components/notify';

// motion.create(...) once per file (module scope) — wraps Mantine's own Table.Tbody/Table.Tr
// so their internal useTableContext()-driven classes/attributes stay intact, while giving
// Framer Motion the DOM ref it needs to animate.
const MotionTbody = motion.create(Table.Tbody);
const MotionTr = motion.create(Table.Tr);

/** Rows per page the list offers (?size=); the API allows up to 100. */
const PAGE_SIZES = [DEFAULT_PAGE_SIZE, 50, 100];

/**
 * The Employees list (`/employees`): searched, filtered and **paginated by the API** — only the
 * current page is ever downloaded (see hooks/useEmployees.js and the pagination contract in
 * docs/API_CONTRACT.md). Search, department, status, the quick filters, sort, page and page size all
 * live in the URL (?q=&department=&status=&employment=&license=&sort=&order=&page=&size=), so a
 * filtered page can be bookmarked, shared or restored with the browser's back button. Which columns
 * show is this browser's choice (Columns); a phone gets cards instead of the table.
 *
 * This page only ADDS employees (the modal below); clicking a row navigates to /employees/:id (see
 * EmployeeDetail.jsx), which is where editing and deleting happen.
 */
export default function EmployeeList({ can }) {
  const departments = useDepartments();
  const positions = usePositions();
  const statuses = useStatuses();

  return (
    <DataState
      state={combineResources(departments, positions, statuses)}
      loadingLabel="Loading employees…"
      errorTitle="Unable to load employees."
    >
      {() => <EmployeeListView can={can} departments={departments.data} positions={positions.data} statuses={statuses.data} />}
    </DataState>
  );
}

/** Where the list's search, filters, sort and page are kept for this browser tab. */
const LIST_STATE_KEY = 'hesms.employeeList';

/** The columns the list can be sorted by (GET /employees ?sortBy=). */
const DEFAULT_SORT = 'dateHired';
const SORT_KEYS = ['name', 'idNo', 'sex', 'dateOfBirth', 'age', 'position', 'license', 'department', 'dateHired', 'employment', 'status'];
/** A phone's "Sort by" (it has no column headers): the sortable columns, by name. */
const PHONE_SORTS = [
  { value: 'name', label: 'Name' },
  ...LIST_COLUMNS.filter((c) => c.sort).map((c) => ({ value: c.sort, label: c.label })),
];

/** A column header that sorts the list by its column: an arrow shows the column and direction in use. */
function SortableTh({ label, className, active, order, onSort }) {
  return (
    <Table.Th className={className} aria-sort={active ? (order === 'asc' ? 'ascending' : 'descending') : undefined}>
      <UnstyledButton className={classes.sortButton} data-active={active || undefined} onClick={onSort}>
        {label}
        <span className={classes.sortArrow} aria-hidden>
          {active ? (order === 'asc' ? '▲' : '▼') : '↕'}
        </span>
      </UnstyledButton>
    </Table.Th>
  );
}

function EmployeeListView({ can, departments, positions, statuses }) {
  const navigate = useNavigate();
  // When a license counts as "Expires soon" (Configuration); the default until it has loaded.
  const licenseWarningDays = usePolicySettings().data.licenseExpiryWarningDays;

  // UI state, owned by the URL — `replace: true` swaps it in place instead of pushing a history
  // entry on every keystroke. Changing any filter returns to page 1.
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get('q') ?? ''; // what's searched: trimmed, 300 ms after the last keystroke
  // The departments picked (?department=id,id): none = all of them.
  const departmentFilter = (searchParams.get('department') ?? '').split(',').filter((id) => id && id !== 'all');
  // The list opens on the Active employees; another status, or "All statuses", is kept in the address.
  const defaultStatus = statuses.some((s) => s.name === 'Active') ? 'Active' : 'all';
  const statusFilter = searchParams.get('status') ?? defaultStatus;
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const pageSize = PAGE_SIZES.includes(Number(searchParams.get('size'))) ? Number(searchParams.get('size')) : DEFAULT_PAGE_SIZE;
  // The quick filters (the count chips): an employment stage, a license problem — one of each at most.
  const quick = { employment: searchParams.get('employment') ?? '', license: searchParams.get('license') ?? '' };
  // The column the list is sorted by (?sort=age, ?order=desc): its header shows an arrow. Clicking
  // a header sorts by it, again reverses it, a third time goes back to the usual order: by Date
  // hired, the longest-serving first (anyone whose hire date isn't set yet comes last).
  const sortBy = SORT_KEYS.includes(searchParams.get('sort')) ? searchParams.get('sort') : DEFAULT_SORT;
  const sortOrder = searchParams.get('order') === 'desc' ? 'desc' : 'asc';
  const toggleSort = (key) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (sortBy !== key) {
          if (key === DEFAULT_SORT) next.delete('sort');
          else next.set('sort', key);
          next.delete('order');
        } else if (sortOrder === 'asc') {
          next.set('order', 'desc');
        } else {
          next.delete('sort');
          next.delete('order');
        }
        next.delete('page');
        return next;
      },
      { replace: true }
    );

  const setParam = (key, value, { resetPage = true } = {}) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        value && value !== 'all' ? next.set(key, String(value)) : next.delete(key);
        if (resetPage) next.delete('page');
        return next;
      },
      { replace: true }
    );
  };
  const setPage = (value) => setParam('page', value > 1 ? value : '', { resetPage: false });
  // The status filter: its default (Active) leaves the address; anything else, "all" included, is kept.
  const setStatus = (value) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === defaultStatus) next.delete('status');
        else next.set('status', value);
        next.delete('page');
        return next;
      },
      { replace: true }
    );

  // The list as it was left — search, filters, sort, page — is kept for this browser tab, so coming
  // back to it from an employee (their page's back link, which says so: `restoreList`) finds it the
  // same. Opened any other way (the menu) it starts afresh; Clear goes back to the usual list too.
  const location = useLocation();
  const query = searchParams.toString();
  useEffect(() => {
    // Only while the list is what's open: as the page animates out, it briefly sees the next
    // page's address, which isn't the list's.
    if (window.location.pathname !== '/employees') return;
    try {
      sessionStorage.setItem(LIST_STATE_KEY, query);
    } catch {
      // Storage blocked: the list just starts afresh next time.
    }
  }, [query]);
  const [restored] = useState(() => {
    if (query || !location.state?.restoreList) return null;
    try {
      return sessionStorage.getItem(LIST_STATE_KEY);
    } catch {
      return null;
    }
  });
  useEffect(() => {
    if (restored) setSearchParams(new URLSearchParams(restored), { replace: true });
    // Once, when the list opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const clearAll = () => {
    setSearchText('');
    setWritten('');
    setSearchParams(new URLSearchParams(), { replace: true });
  };

  // The search box keeps its own text while you type, so keystrokes are never dropped and the
  // cursor never jumps; the URL (and so the request) follows 300 ms after the last keystroke,
  // trimmed, so a space before the next word doesn't search again. `written` is the last value
  // this box put in the URL: any other change to it (Back/Forward, a link) is taken into the box.
  const [searchText, setSearchText] = useState(search);
  const [written, setWritten] = useState(search);
  const [seenSearch, setSeenSearch] = useState(search);
  if (search !== seenSearch) {
    setSeenSearch(search);
    if (search !== written) {
      setSearchText(search);
      setWritten(search);
    }
  }
  const writeSearch = useDebouncedCallback((text) => {
    const value = text.trim();
    setWritten(value);
    setSearchParams(
      (prev) => {
        if ((prev.get('q') ?? '') === value) return prev;
        const next = new URLSearchParams(prev);
        if (value) next.set('q', value);
        else next.delete('q');
        next.delete('page');
        return next;
      },
      { replace: true }
    );
  }, 300);

  const [adding, setAdding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);

  // A user limited to certain departments (Users page) only sees — and can only add to — those
  // departments' employees. The list is narrowed by the API (the backend must enforce it too).
  const scope = useDepartmentScope();
  const scopedDepartments = useMemo(
    () => (scope.limited ? departments.filter((d) => scope.allows(d.id)) : departments),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [departments, scope.ids]
  );

  // Server data: one page (the search is already debounced — see writeSearch above).
  const employees = useEmployees({
    page,
    limit: pageSize,
    employment: quick.employment,
    license: can.view ? quick.license : '',
    summary: can.view,
    search,
    department: departmentFilter.length ? departmentFilter.join(',') : 'all',
    status: statusFilter,
    departmentIds: scope.limited ? [...scope.ids] : undefined,
    sortBy,
    sortOrder,
  });
  const { pagination } = employees;
  const rows = employees.data;
  const firstLoad = employees.isLoading && employees.pagination.total === 0 && rows.length === 0;
  const quickPicked = Boolean(quick.employment || quick.license);
  const filtered = Boolean(searchText.trim()) || departmentFilter.length > 0 || statusFilter !== 'all' || quickPicked;
  // Clear shows once the list differs from how it opens (the Active employees, by date hired).
  const changed =
    Boolean(searchText.trim()) ||
    departmentFilter.length > 0 ||
    statusFilter !== defaultStatus ||
    quickPicked ||
    sortBy !== DEFAULT_SORT ||
    sortOrder === 'desc' ||
    page > 1;

  // The columns shown (Columns; Employee always), and what their cells need.
  const [shownColumns, toggleColumn, resetColumns] = useListColumns();
  const pickable = LIST_COLUMNS.filter((c) => !c.full || can.view);
  const columns = pickable.filter((c) => shownColumns.has(c.key));
  const phone = useMediaQuery('(max-width: 48em)');
  const listMotion = useListMotion();

  const departmentById = useMemo(() => Object.fromEntries(departments.map((d) => [d.id, d])), [departments]);
  const positionByName = useMemo(() => Object.fromEntries(positions.map((p) => [p.name, p])), [positions]);
  const cellContext = { departmentById, positionByName, statuses, licenseWarningDays };

  const statusOptions = [{ value: 'all', label: 'All statuses' }, ...statuses.map((s) => ({ value: s.name, label: s.name }))];

  const rangeStart = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1;
  const rangeEnd = Math.min(pagination.page * pagination.limit, pagination.total);

  const messageRow = (node) => (
    <Table.Tr>
      <Table.Td colSpan={columns.length + 1} className={classes.emptyCell}>
        {node}
      </Table.Td>
    </Table.Tr>
  );

  let stateRow = null;
  if (firstLoad) {
    // Placeholders shaped like the rows (cards on a phone), so nothing jumps when they arrive.
    stateRow = phone ? <SkeletonCards /> : <SkeletonRows columnCount={columns.length} />;
  } else if (employees.error) {
    stateRow = messageRow(
      <Alert color={STATUS_COLORS.danger} variant="light" radius="md" title="Unable to load employees." role="alert" maw={480} mx="auto">
        <Stack gap="xs" align="flex-start">
          <Text size="sm">{getErrorMessage(employees.error)}</Text>
          <Button size="compact-sm" variant="light" color="red" onClick={employees.reload}>
            Try again
          </Button>
        </Stack>
      </Alert>
    );
  } else if (!employees.isLoading && rows.length === 0) {
    stateRow = messageRow(
      <div className={classes.empty}>
        <SearchIcon width={22} height={22} />
        {pagination.total > 0 ? (
          <>
            <Text fw={600}>Nothing on this page</Text>
            <Button size="compact-sm" variant="light" onClick={() => setPage(1)}>
              Go to the first page
            </Button>
          </>
        ) : filtered ? (
          <>
            <Text fw={600}>No employees match</Text>
            <Text size="sm" c="dimmed">
              Try a different search, department or quick filter, or add a new employee.
            </Text>
          </>
        ) : (
          <>
            <Text fw={600}>No employees found.</Text>
            <Text size="sm" c="dimmed">
              Add the first employee to get started.
            </Text>
          </>
        )}
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Employees"
        meta={
          <Group gap="xs" align="center">
            <Badge variant="light" color="gray" size="md" radius="sm" tt="none">
              {firstLoad ? 'Loading…' : `${pagination.total} ${filtered ? 'matching' : 'employees'}`}
            </Badge>
            {/* Basic info as a PDF or Excel file, for the departments and filters picked in its dialog. */}
            <Button size="compact-sm" variant="default" leftSection={<DownloadIcon width={14} height={14} />} onClick={() => setExporting(true)}>
              Export
            </Button>
            {/* New employees from an Excel file (ImportDialog): needs Employees Add, like Add employee. */}
            {can.add && (
              <Button size="compact-sm" variant="default" leftSection={<UploadIcon width={14} height={14} />} onClick={() => setImporting(true)}>
                Import
              </Button>
            )}
          </Group>
        }
        description="Everyone who can appear in a department's schedule."
        actionsAtEnd
        sticky
        actions={
        /* One row on a wide screen; on a phone it folds into two (search + Add, then the two filters)
            — see .filters in EmployeeManagement.module.css. */
        <div className={classes.filters} data-no-add={!can.add || undefined}>
          <TextInput
            aria-label="Search employees"
            placeholder={can.view ? 'Search name, ID, license, mobile…' : 'Search name, ID, position or address'}
            variant="filled"
            leftSection={<SearchIcon />}
            value={searchText}
            onChange={(e) => {
              setSearchText(e.currentTarget.value);
              writeSearch(e.currentTarget.value);
            }}
            className={classes.searchField}
          />
          <DepartmentFilter
            departments={scopedDepartments}
            value={departmentFilter}
            onChange={(ids) => setParam('department', ids.join(','))}
            className={classes.departmentField}
          />
          <Select
            aria-label="Filter by status"
            variant="filled"
            data={statusOptions}
            value={statusFilter}
            onChange={(value) => value !== null && setStatus(value)}
            allowDeselect={false}
            className={classes.statusField}
          />
          {changed && (
            <Button variant="subtle" color="gray" onClick={clearAll} className={classes.clearButton} title="Clear the search, filters and sorting">
              Clear
            </Button>
          )}
          {can.add && (
            <Button
              leftSection={<PlusIcon />}
              onClick={() => setAdding(true)}
              disabled={scopedDepartments.length === 0}
              className={classes.addButton}
            >
              <span>
                Add<span className={classes.addLong}> employee</span>
              </span>
            </Button>
          )}
        </div>
        }
      >
        <div className={classes.headerTools}>
          <QuickFilters summary={employees.summary} picked={quick} onPick={(group, value) => setParam(group, value)} showLicense={can.view} />
          {/* Which columns show (this browser's choice); a phone shows cards instead. */}
          {!phone && <ColumnPicker columns={pickable} shown={shownColumns} onToggle={toggleColumn} onReset={resetColumns} icon={<ColumnsIcon />} className={classes.columnsButton} />}
        </div>
      </PageHeader>

      {phone ? (
        <>
          {/* No column headers to click on a phone: the sort is picked here. */}
          <div className={classes.phoneSort}>
            <Select
              aria-label="Sort by"
              size="xs"
              variant="filled"
              data={PHONE_SORTS}
              value={sortBy}
              onChange={(value) => value && value !== sortBy && toggleSort(value)}
              allowDeselect={false}
              leftSection={<Text size="xs" c="dimmed" pl={6}>Sort</Text>}
              leftSectionWidth={44}
              w={200}
            />
            <ActionIcon
              variant="default"
              aria-label={sortOrder === 'asc' ? 'Ascending — reverse it' : 'Descending — reverse it'}
              onClick={() => setParam('order', sortOrder === 'asc' ? 'desc' : '', { resetPage: true })}
            >
              <Text size="sm" aria-hidden>
                {sortOrder === 'asc' ? '↑' : '↓'}
              </Text>
            </ActionIcon>
          </div>
          <div className={classes.employeeCards} data-loading={(employees.isLoading && !firstLoad) || undefined} aria-busy={employees.isLoading}>
            {firstLoad ? (
              stateRow
            ) : stateRow ? (
              <Table>
                <Table.Tbody>{stateRow}</Table.Tbody>
              </Table>
            ) : (
              rows.map((employee) => (
                <EmployeeCard key={employee.id} employee={employee} context={cellContext} onOpen={() => navigate(`/employees/${employee.id}`)} />
              ))
            )}
          </div>
        </>
      ) : (
        <Box className={classes.scroller}>
          <Table
            className={classes.table}
            withRowBorders={false}
            data-loading={(employees.isLoading && !firstLoad) || undefined}
            aria-busy={employees.isLoading}
          >
            <Table.Thead>
              <Table.Tr>
                <SortableTh label="Employee" className={classes.stickyEmployee} active={sortBy === 'name'} order={sortOrder} onSort={() => toggleSort('name')} />
                {columns.map((column) =>
                  column.sort ? (
                    <SortableTh
                      key={column.key}
                      label={column.label}
                      // Date of birth also stands for Age (the same order, reversed) from an older address.
                      active={sortBy === column.sort || (column.sort === 'dateOfBirth' && sortBy === 'age')}
                      order={sortBy === 'age' ? (sortOrder === 'asc' ? 'desc' : 'asc') : sortOrder}
                      onSort={() => toggleSort(column.sort)}
                    />
                  ) : (
                    <Table.Th key={column.key} className={column.left ? classes.headLeft : undefined}>
                      {column.label}
                    </Table.Th>
                  )
                )}
              </Table.Tr>
            </Table.Thead>

            {stateRow ? (
              <Table.Tbody>{stateRow}</Table.Tbody>
            ) : (
              <MotionTbody key={`${pagination.page}`} variants={listMotion.container} initial="hidden" animate="visible">
                {rows.map((employee) => (
                  <EmployeeRow key={employee.id} employee={employee} columns={columns} context={cellContext} variants={listMotion.item} onOpen={() => navigate(`/employees/${employee.id}`)} />
                ))}
              </MotionTbody>
            )}
          </Table>
        </Box>
      )}

      {pagination.total > 0 && (
        <div className={classes.paginationBar}>
          <Group gap="sm" wrap="nowrap">
            <Text size="sm" c="dimmed">
              Showing {rangeStart}–{rangeEnd} of {pagination.total}
            </Text>
            <Select
              aria-label="Rows per page"
              size="xs"
              w={120}
              data={PAGE_SIZES.map((n) => ({ value: String(n), label: `${n} per page` }))}
              value={String(pageSize)}
              onChange={(value) => value && setParam('size', Number(value) === DEFAULT_PAGE_SIZE ? '' : value)}
              allowDeselect={false}
            />
          </Group>
          {pagination.totalPages > 1 && (
            <Pagination
              size="sm"
              total={pagination.totalPages}
              value={Math.min(page, pagination.totalPages)}
              onChange={setPage}
              getControlProps={(control) => ({ 'aria-label': `${control} page` })}
            />
          )}
        </div>
      )}

      <EmployeeExportDialog
        opened={exporting}
        onClose={() => setExporting(false)}
        departments={scopedDepartments}
        statuses={statuses}
        positions={positions}
        initial={{ departmentIds: departmentFilter, status: statusFilter, search }}
        canPickNoDepartment={!scope.limited}
      />

      <ImportDialog
        opened={importing}
        onClose={() => setImporting(false)}
        onImported={refreshEmployees}
        kind="employees"
        noun={['employee', 'employees']}
        columns={EMPLOYEE_IMPORT_COLUMNS}
        detailLabel="Department"
        showId
      />

      <Modal
        opened={adding}
        onClose={() => setAdding(false)}
        title={
          <Text component="span" fw={600} size="lg">
            Add employee
          </Text>
        }
        size="xl"
        radius="lg"
        padding="xl"
        centered
        overlayProps={{ backgroundOpacity: 0.35, blur: 3 }}
      >
        {adding && (
          <AddEmployee
            departments={scopedDepartments}
            positions={positions}
            statuses={statuses}
            onDone={() => setAdding(false)}
            // The new employee's page opens, so the form stays open for them.
            onCreated={(created) => {
              setAdding(false);
              navigate(`/employees/${created.id}`);
            }}
          />
        )}
      </Modal>
    </>
  );
}

/**
 * The Add form, with what only it needs: the full roster (to suggest the next free ID number and
 * flag a duplicate as you type — the API re-checks on save), salary tiers and the leave policy.
 */
function AddEmployee({ departments, positions, statuses, onDone, onCreated }) {
  const directory = useEmployeeDirectory();
  const salaryClassifications = useSalaryClassifications();
  const policy = usePolicySettings();
  const shiftCodes = useShiftCodes();

  return (
    <DataState compact state={combineResources(directory, salaryClassifications, policy, shiftCodes)} loadingLabel="Preparing the form…">
      {() => (
        <EmployeeForm
          departments={departments}
          positions={positions}
          salaryClassifications={salaryClassifications.data}
          statuses={statuses}
          baseLeaveCredits={policy.data.baseLeaveCredits}
          shifts={{}}
          shiftCodes={shiftCodes.data}
          licenseExpiryWarningDays={policy.data.licenseExpiryWarningDays}
          existingEmployees={directory.data}
          onSave={async (employee) => {
            const created = await createEmployee(employee);
            notify.success(`${created.name} added`);
            onCreated(created);
          }}
          onCancel={onDone}
        />
      )}
    </DataState>
  );
}

function EmployeeRow({ employee, columns, context, variants, onOpen }) {
  return (
    <MotionTr
      variants={variants}
      className={classes.employeeRow}
      tabIndex={0}
      role="link"
      aria-label={`View ${employee.name || 'this employee'}`}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
    >
      <Table.Td className={classes.stickyEmployee}>
        <div className={classes.employee}>
          <EmployeeAvatar employee={employee} size={32} />
          <Text size="sm" fw={600} truncate title={employee.name || undefined} className={classes.employeeName}>
            {nameWithMiddleInitial(employee) || 'Untitled'}
          </Text>
        </div>
      </Table.Td>
      {columns.map((column) => (
        <Table.Td key={column.key} className={column.left ? classes.addressCell : undefined}>
          {column.cell(employee, context)}
        </Table.Td>
      ))}
    </MotionTr>
  );
}

/** The Columns button's icon: three columns. */
function ColumnsIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16M15 4v16" />
    </svg>
  );
}
