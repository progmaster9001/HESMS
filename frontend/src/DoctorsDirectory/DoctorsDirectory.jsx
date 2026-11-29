import { useState, useSyncExternalStore } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  NumberInput,
  Pagination,
  Select,
  Table,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import useAsyncAction from '../hooks/useAsyncAction';
import useQuery from '../hooks/useQuery';
import { useBrandingSettings } from '../hooks/useSettings';
import { usePermissions } from '../Layout/PermissionsContext';
import { StatStrip } from '../EmployeeManagement/ManagerParts';
import { DownloadIcon, EyeIcon, PencilIcon, PlusIcon, SearchIcon, TrashIcon, UploadIcon } from '../ShiftCodeManager/Icons';
import ImportDialog from '../components/ImportDialog';
import PageCard from '../components/PageCard';
import PageHeader from '../components/PageHeader';
import { DOCTOR_IMPORT_COLUMNS } from '../constants/imports';
import ConfirmDeleteModal from '../EmployeeManagement/ConfirmDeleteModal';
import { BadgeIcon } from '../Layout/Icons';
import { getErrorMessage } from '../utils/apiErrors';
import { CREDENTIAL_FILTERS, STATUSES, STATUS_ORDER, formatDay, qualificationCategoryLabel } from './credentialRules';
import DoctorAvatar from './doctorAvatar';
import { DoctorFormModal } from './DoctorForms';
import { DoctorProfileModal, StatusBadge } from './DoctorProfile';
import { exportDoctorsExcel, exportDoctorsPdf } from './doctorsExport';
import {
  AFFILIATIONS,
  affiliationOf,
  browserDoctors,
  deleteDoctor,
  doctorName,
  getDirectorySummary,
  getDoctorsRevision,
  listDoctors,
  listSpecialties,
  moveBrowserDoctors,
  refreshDoctors,
  setWarningDays,
  subscribeDoctors,
} from './doctorsService';
import classes from './DoctorsDirectory.module.css';
import { STATUS_COLORS } from '../theme/status';
import { notify } from '../components/notify';

const PAGE_SIZES = ['10', '20', '50', '100'];
const NO_FILTERS = { search: '', specialty: '', affiliation: '', credentialType: '', validity: '' };
const VALIDITY_OPTIONS = STATUS_ORDER.map((status) => ({ value: status, label: STATUSES[status].label }));

/**
 * Doctors Directory: hospital-affiliated doctors and their professional credentials (board
 * qualification or training, PhilHealth accreditation, PRC license, BLS, ACLS), kept apart from
 * employee records. Summary cards count doctors by their overall credential status (each doctor
 * once — see credentialRules.js); the table searches, filters, sorts and pages; both exports take
 * every doctor matching the current search and filters, across all pages.
 *
 * Data comes from doctorsService.js (the server, GET /doctors). Privileges:
 * Users › Access matrix › Doctors Directory (Add adds doctors, Edit changes them and their credentials,
 * Delete removes a doctor with their credentials).
 */
export default function DoctorsDirectory() {
  const can = usePermissions('doctors');
  const revision = useSyncExternalStore(subscribeDoctors, getDoctorsRevision);
  const branding = useBrandingSettings();

  const [filters, setFilters] = useState(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState('10');
  const [sort, setSort] = useState({ by: 'name', order: 'asc' });
  const setFilter = (patch) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const filtered = Object.values(filters).some(Boolean);

  const list = useQuery(listDoctors, { ...filters, page, limit: Number(pageSize), sortBy: sort.by, sortOrder: sort.order }, { revision });
  const summary = useQuery(getDirectorySummary, null, { revision });
  const specialties = useQuery(listSpecialties, null, { revision });

  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState(null);
  const [profile, setProfile] = useState(null); // { id, tab }
  const [deleting, setDeleting] = useState(null); // { doctor, credentials: how many }
  const removing = useAsyncAction();
  const exporting = useAsyncAction();
  const [exportingAs, setExportingAs] = useState('');

  // Doctors this browser kept before the directory moved to the server: offered to move once.
  const [local, setLocal] = useState(() => browserDoctors());
  const moving = useAsyncAction();
  const handleMove = async () => {
    const failure = await moving.run(async () => {
      const result = await moveBrowserDoctors();
      notify.success(
        `Moved ${result.doctors} doctor${result.doctors === 1 ? '' : 's'} and ${result.credentials} credential${result.credentials === 1 ? '' : 's'} to the server` +
          (result.skipped ? ` (${result.skipped} incomplete record${result.skipped === 1 ? '' : 's'} left out).` : '.')
      );
    });
    if (!failure) setLocal(null);
  };

  const total = list.data?.pagination.total ?? 0;
  const rows = list.data?.data ?? [];
  const totals = summary.data;

  const toggleSort = (by) => {
    setSort((s) => (s.by === by ? { by, order: s.order === 'asc' ? 'desc' : 'asc' } : { by, order: 'asc' }));
    setPage(1);
  };

  // Every doctor matching the search and filters (all pages), in the table's order.
  const handleExport = async (format) => {
    setExportingAs(format);
    await exporting.run(async () => {
      const all = await listDoctors({ ...filters, limit: 'all', sortBy: sort.by, sortOrder: sort.order });
      const count = all.pagination.total;
      const scope = filtered ? `Filtered results: ${count} of ${totals?.total ?? count} doctors` : `All ${count} doctors`;
      if (format === 'pdf') await exportDoctorsPdf(all.data, { hospitalName: branding.settings.appName, scope });
      else await exportDoctorsExcel(all.data);
    });
    setExportingAs('');
  };

  const stats = totals
    ? [
        { label: 'Total Affiliated Doctors', value: totals.total, note: 'in the directory', color: 'var(--mantine-color-blue-6)' },
        { label: 'Valid Credentials', value: totals.valid, note: 'doctors with every credential valid', color: 'var(--mantine-color-teal-6)' },
        { label: 'Expiring Soon', value: totals.expiringSoon, note: `doctors with one due within ${totals.warningDays} days`, color: 'var(--mantine-color-orange-6)' },
        { label: 'Expired Credentials', value: totals.expired, note: 'doctors with one expired', color: 'var(--mantine-color-red-6)' },
        {
          label: 'Incomplete Records',
          value: totals.incomplete,
          note: `doctors missing a credential or detail${totals.pending ? ` · ${totals.pending} pending verification` : ''}`,
          color: 'var(--mantine-color-yellow-6)',
        },
      ]
    : null;

  const sortHeader = (by, label) => (
    <UnstyledButton className={classes.sortButton} data-active={sort.by === by || undefined} onClick={() => toggleSort(by)}>
      {label}
      <span className={classes.sortArrow} aria-hidden>
        {sort.by === by && sort.order === 'desc' ? '▼' : '▲'}
      </span>
    </UnstyledButton>
  );
  const ariaSort = (by) => (sort.by === by ? (sort.order === 'asc' ? 'ascending' : 'descending') : undefined);

  const first = total === 0 ? 0 : (list.data.pagination.page - 1) * list.data.pagination.limit + 1;
  const last = Math.min(total, first + rows.length - 1);

  return (
    <PageCard>
      <PageHeader
        title="Doctors Directory"
        description="Manage hospital-affiliated doctors and monitor their professional credentials and certification validity."
        actions={<WarningDays days={totals?.warningDays} canEdit={can.edit} />}
      >

        {stats ? <StatStrip stats={stats} /> : summary.status === 'error' ? null : <Loader size="sm" />}
        <Text size="xs" c="dimmed" mt={-8}>
          Each doctor is counted once, by their overall credential status: the most urgent of their board qualification,
          PhilHealth, PRC, BLS and ACLS.
        </Text>

        <div className={classes.filters}>
          <TextInput
            className={classes.search}
            aria-label="Search doctors"
            placeholder="Search name, doctor ID or credential number"
            variant="filled"
            leftSection={<SearchIcon />}
            value={filters.search}
            onChange={(e) => setFilter({ search: e.currentTarget.value })}
          />
          <Select
            aria-label="Specialty"
            placeholder="All specialties"
            variant="filled"
            data={specialties.data ?? []}
            value={filters.specialty || null}
            onChange={(value) => setFilter({ specialty: value ?? '' })}
            clearable
          />
          <Select
            aria-label="Affiliation status"
            placeholder="All affiliations"
            variant="filled"
            data={AFFILIATIONS.map(({ value, label }) => ({ value, label }))}
            value={filters.affiliation || null}
            onChange={(value) => setFilter({ affiliation: value ?? '' })}
            clearable
          />
          <Select
            aria-label="Credential type"
            placeholder="Any credential"
            variant="filled"
            data={CREDENTIAL_FILTERS}
            value={filters.credentialType || null}
            onChange={(value) => setFilter({ credentialType: value ?? '' })}
            clearable
          />
          <Select
            aria-label="Credential validity"
            placeholder={filters.credentialType ? 'Any validity (that type)' : 'Any validity (overall)'}
            variant="filled"
            data={VALIDITY_OPTIONS}
            value={filters.validity || null}
            onChange={(value) => setFilter({ validity: value ?? '' })}
            clearable
          />
          <Button variant="subtle" color="gray" onClick={() => setFilter(NO_FILTERS)} disabled={!filtered}>
            Clear filters
          </Button>
        </div>

        <div className={classes.actions}>
          <Text size="sm" c="dimmed" role="status">
            {list.hasData &&
              (filtered
                ? `Export filtered results (${total} doctor${total === 1 ? '' : 's'})`
                : `Exports all ${total} doctor${total === 1 ? '' : 's'}`)}
          </Text>
          <Group gap="xs">
            <Button
              variant="default"
              leftSection={<DownloadIcon width={14} height={14} />}
              onClick={() => handleExport('pdf')}
              loading={exportingAs === 'pdf'}
              disabled={total === 0 || (exporting.pending && exportingAs !== 'pdf')}
            >
              Export to PDF
            </Button>
            <Button
              variant="default"
              leftSection={<DownloadIcon width={14} height={14} />}
              onClick={() => handleExport('xlsx')}
              loading={exportingAs === 'xlsx'}
              disabled={total === 0 || (exporting.pending && exportingAs !== 'xlsx')}
            >
              Export to Excel
            </Button>
            {can.add && (
              <Button variant="default" leftSection={<UploadIcon width={14} height={14} />} onClick={() => setImporting(true)}>
                Import
              </Button>
            )}
            {can.add && (
              <Button leftSection={<PlusIcon />} onClick={() => setAdding(true)}>
                Add doctor
              </Button>
            )}
          </Group>
        </div>

        {can.add && local && (
          <Alert color={STATUS_COLORS.warning} variant="light" radius="md" role="status">
            <Group justify="space-between" gap="sm" wrap="wrap">
              <span>
                {local.doctors.length === 1 ? '1 doctor is' : `${local.doctors.length} doctors are`} saved only in this
                browser, from before the directory moved to the server. Move them there so everyone can see them and
                they&apos;re backed up (each gets a new Doctor ID).
                {moving.error && ` Not moved: ${getErrorMessage(moving.error)}`}
              </span>
              <Button size="compact-sm" loading={moving.pending} onClick={handleMove}>
                Move to the server
              </Button>
            </Group>
          </Alert>
        )}

        {(exporting.error || removing.error) && (
          <Alert
            color={STATUS_COLORS.danger}
            variant="light"
            radius="md"
            withCloseButton
            onClose={() => {
              exporting.reset();
              removing.reset();
            }}
            role="status"
          >
            {exporting.error ? `Not exported: ${getErrorMessage(exporting.error)}` : `Not deleted: ${getErrorMessage(removing.error)}`}
          </Alert>
        )}
      </PageHeader>

      <div className={classes.scroller}>
        <Table className={classes.table} highlightOnHover verticalSpacing="sm" data-loading={list.isLoading && list.hasData ? true : undefined}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th aria-sort={ariaSort('name')}>{sortHeader('name', 'Doctor Name')}</Table.Th>
              <Table.Th aria-sort={ariaSort('specialty')}>{sortHeader('specialty', 'Specialty')}</Table.Th>
              <Table.Th>Specialty Board Qualification</Table.Th>
              <Table.Th>PhilHealth Accreditation</Table.Th>
              <Table.Th>PRC License</Table.Th>
              <Table.Th>BLS / ACLS</Table.Th>
              <Table.Th aria-sort={ariaSort('status')}>{sortHeader('status', 'Credential Status')}</Table.Th>
              <Table.Th>Actions</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {!list.hasData && list.status !== 'error' && (
              <Table.Tr>
                <Table.Td colSpan={8} className={classes.emptyCell}>
                  <Loader size="sm" />
                </Table.Td>
              </Table.Tr>
            )}
            {list.status === 'error' && !list.hasData && (
              <Table.Tr>
                <Table.Td colSpan={8} className={classes.emptyCell}>
                  <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
                    Unable to load doctors: {getErrorMessage(list.error)}
                  </Alert>
                </Table.Td>
              </Table.Tr>
            )}
            {list.hasData && rows.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={8} className={classes.emptyCell}>
                  <Text fw={600}>{filtered ? 'No doctors match' : 'No doctors yet'}</Text>
                  <Text size="sm" c="dimmed">
                    {filtered ? 'Try another search or clear the filters.' : can.add ? 'Add the first one with Add doctor.' : ''}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {rows.map(({ doctor, credentials, summary: credentialSummary }) => (
              <DoctorRow
                key={doctor.id}
                doctor={doctor}
                summary={credentialSummary}
                canEdit={can.edit}
                canDelete={can.delete}
                onView={() => setProfile({ id: doctor.id, tab: 'overview' })}
                onEdit={() => setEditingDoctor(doctor)}
                onCredentials={() => setProfile({ id: doctor.id, tab: 'credentials' })}
                onDelete={() => setDeleting({ doctor, credentials: credentials.length })}
              />
            ))}
          </Table.Tbody>
        </Table>
      </div>

      <div className={classes.footer}>
        <Text size="sm" c="dimmed">
          {total === 0 ? 'No doctors' : `Showing ${first}–${last} of ${total}${filtered ? ' matching' : ''}`}
        </Text>
        <Group gap="sm">
          <Select
            aria-label="Rows per page"
            size="xs"
            w={110}
            data={PAGE_SIZES.map((n) => ({ value: n, label: `${n} per page` }))}
            value={pageSize}
            onChange={(value) => {
              if (!value) return;
              setPageSize(value);
              setPage(1);
            }}
            allowDeselect={false}
          />
          {(list.data?.pagination.totalPages ?? 1) > 1 && (
            <Pagination size="sm" total={list.data.pagination.totalPages} value={list.data.pagination.page} onChange={setPage} />
          )}
        </Group>
      </div>

      <ImportDialog
        opened={importing}
        onClose={() => setImporting(false)}
        onImported={refreshDoctors}
        kind="doctors"
        noun={['doctor', 'doctors']}
        columns={DOCTOR_IMPORT_COLUMNS}
        detailLabel="Specialty"
      />

      <DoctorFormModal
        opened={adding || editingDoctor !== null}
        doctor={editingDoctor}
        specialties={specialties.data ?? []}
        onClose={() => {
          setAdding(false);
          setEditingDoctor(null);
        }}
        onSaved={(doctor) => {
          notify.success(editingDoctor ? `${doctorName(doctor)} saved` : `${doctorName(doctor)} added (${doctor.id}). Add their credentials from the table.`);
          setAdding(false);
          setEditingDoctor(null);
        }}
      />
      <DoctorProfileModal
        doctorId={profile?.id ?? null}
        tab={profile?.tab}
        revision={revision}
        canEdit={can.edit}
        onClose={() => setProfile(null)}
      />
      <ConfirmDeleteModal
        opened={deleting !== null}
        title={deleting ? `Delete ${doctorName(deleting.doctor)}?` : ''}
        description={
          deleting
            ? `${deleting.doctor.id} is removed from the directory${
                deleting.credentials ? ` along with the ${deleting.credentials} credential${deleting.credentials === 1 ? '' : 's'} on their record` : ''
              }. This can't be undone.`
            : ''
        }
        confirmLabel="Delete doctor"
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          const { doctor } = deleting;
          setDeleting(null);
          const failure = await removing.run(() => deleteDoctor(doctor.id));
          if (!failure) notify.success(`${doctorName(doctor)} deleted`);
        }}
      />
    </PageCard>
  );
}

/** How soon is "expiring soon" (days before the expiration date) — Edit privilege to change. */
function WarningDays({ days, canEdit }) {
  const [draft, setDraft] = useState(null);
  const save = useAsyncAction();
  if (!days) return null;
  const commit = async () => {
    if (draft === null || Number(draft) === days) return setDraft(null);
    const failure = await save.run(() => setWarningDays(draft));
    if (!failure) setDraft(null);
  };
  return (
    <Group gap={6} align="center">
      <Text size="xs" c="dimmed">
        Expiring soon = within
      </Text>
      <NumberInput
        aria-label="Expiration warning, in days"
        size="xs"
        w={76}
        min={1}
        max={365}
        allowDecimal={false}
        value={draft ?? days}
        onChange={setDraft}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        disabled={!canEdit}
        error={save.error ? true : undefined}
      />
      <Text size="xs" c="dimmed">
        days
      </Text>
    </Group>
  );
}

/** A credential's table cell: its main line, then number / validity in small text, then its status. */
function CredentialCell({ entry, main, showNumber = true }) {
  const { credential, status } = entry;
  return (
    <div className={classes.cellStack}>
      {main && <Text size="sm">{main}</Text>}
      {credential && showNumber && <span className={classes.secondary}>{credential.number ? `No. ${credential.number}` : 'No number on file'}</span>}
      {credential && (
        <span className={classes.secondary}>
          {credential.expirationDate
            ? `Valid until ${formatDay(credential.expirationDate)}`
            : credential.type === 'qualification'
              ? 'No expiration date'
              : 'Expiration not provided'}
        </span>
      )}
      <StatusBadge status={status} />
    </div>
  );
}

function DoctorRow({ doctor, summary, canEdit, canDelete, onView, onEdit, onCredentials, onDelete }) {
  const { byType } = summary;
  const affiliation = affiliationOf(doctor.affiliation);
  const qualification = byType.qualification.credential;
  return (
    <Table.Tr>
      <Table.Td>
        <Group gap="sm" wrap="nowrap" align="flex-start">
          <DoctorAvatar doctor={doctor} size={40} viewable />
          <div style={{ minWidth: 0 }}>
            <Text className={classes.doctorName} size="sm">
              {doctorName(doctor)}
            </Text>
            <span className={classes.secondary}>{doctor.id}</span>
            <Badge variant="light" color={affiliation.color} size="xs" radius="sm" tt="none" mt={4}>
              {affiliation.label}
            </Badge>
          </div>
        </Group>
      </Table.Td>
      <Table.Td>
        <Text size="sm">{doctor.specialty}</Text>
        {doctor.subspecialty && <span className={classes.secondary}>{doctor.subspecialty}</span>}
      </Table.Td>
      <Table.Td>
        <CredentialCell
          entry={byType.qualification}
          main={qualification ? qualification.designation : null}
          showNumber={Boolean(qualification?.number)}
        />
        {qualification && (
          <span className={classes.secondary}>
            {qualification.category === 'residency' ? 'Training record' : qualificationCategoryLabel(qualification.category)}
          </span>
        )}
      </Table.Td>
      <Table.Td>
        <CredentialCell entry={byType.philhealth} />
      </Table.Td>
      <Table.Td>
        <CredentialCell entry={byType.prc} />
      </Table.Td>
      <Table.Td>
        <div className={classes.cellStack}>
          <Text size="xs" fw={600}>
            BLS
          </Text>
          <CredentialCell entry={byType.bls} showNumber={false} />
          <Text size="xs" fw={600} mt={4}>
            ACLS
          </Text>
          <CredentialCell entry={byType.acls} showNumber={false} />
        </div>
      </Table.Td>
      <Table.Td>
        <StatusBadge status={summary.overall} size="sm" />
        {summary.issues.length > 0 && (
          <span className={classes.secondary} style={{ marginTop: 4 }}>
            {summary.issues.length} item{summary.issues.length === 1 ? '' : 's'} to follow up
          </span>
        )}
      </Table.Td>
      <Table.Td>
        <Group gap={2} wrap="nowrap">
          <Tooltip label="View profile">
            <ActionIcon variant="subtle" color="gray" aria-label={`View ${doctorName(doctor)}`} onClick={onView}>
              <EyeIcon width={16} height={16} />
            </ActionIcon>
          </Tooltip>
          {canEdit && (
            <Tooltip label="Edit basic information">
              <ActionIcon variant="subtle" color="gray" aria-label={`Edit ${doctorName(doctor)}`} onClick={onEdit}>
                <PencilIcon width={16} height={16} />
              </ActionIcon>
            </Tooltip>
          )}
          <Tooltip label={canEdit ? 'Manage credentials' : 'View credentials'}>
            <ActionIcon variant="subtle" color="gray" aria-label={`Credentials of ${doctorName(doctor)}`} onClick={onCredentials}>
              <BadgeIcon width={16} height={16} />
            </ActionIcon>
          </Tooltip>
          {canDelete && (
            <Tooltip label="Delete doctor">
              <ActionIcon variant="subtle" color="red" aria-label={`Delete ${doctorName(doctor)}`} onClick={onDelete}>
                <TrashIcon width={16} height={16} />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
      </Table.Td>
    </Table.Tr>
  );
}
