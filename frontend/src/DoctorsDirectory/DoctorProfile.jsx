import { useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Group, Loader, Stack, Tabs, Text, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import ConfirmDeleteModal from '../EmployeeManagement/ConfirmDeleteModal';
import useAsyncAction from '../hooks/useAsyncAction';
import useQuery from '../hooks/useQuery';
import { PencilIcon, PlusIcon, TrashIcon } from '../ShiftCodeManager/Icons';
import { getErrorMessage } from '../utils/apiErrors';
import {
  CREDENTIAL_TYPES,
  STATUSES,
  credentialStatus,
  daysUntil,
  formatDay,
  missingFields,
  qualificationCategoryLabel,
  statusLabel,
} from './credentialRules';
import DoctorAvatar from './doctorAvatar';
import { CredentialFormModal } from './DoctorForms';
import { affiliationOf, deleteCredential, doctorName, getDoctor, getWarningDays } from './doctorsService';
import classes from './DoctorsDirectory.module.css';
import { STATUS_COLORS } from '../theme/status';
import { notify } from '../components/notify';

/**
 * One doctor: their details, what's missing or unverified, and every credential grouped by type —
 * with Add, Edit and Remove on each (for users who may edit). `tab` opens on 'overview' or
 * 'credentials' ("Manage credentials" in the table). Basic info is edited from the table.
 *
 *   <DoctorProfileModal doctorId={…} tab="credentials" revision={…} canEdit onClose />
 */
export function DoctorProfileModal({ doctorId, tab = 'overview', revision, canEdit, onClose }) {
  return (
    <Modal opened={doctorId !== null} onClose={onClose} title={<Text fw={600}>Doctor profile</Text>} centered radius="lg" size="xl">
      {doctorId !== null && (
        <Profile key={`${doctorId}-${tab}`} doctorId={doctorId} tab={tab} revision={revision} canEdit={canEdit} />
      )}
    </Modal>
  );
}

export function StatusBadge({ status, size = 'xs' }) {
  return (
    <Badge variant="light" color={STATUSES[status]?.color ?? 'gray'} size={size} radius="sm" tt="none">
      {statusLabel(status)}
    </Badge>
  );
}

function Fact({ label, value }) {
  return (
    <div>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="sm">{value || <Text span c="dimmed" size="sm">Not provided</Text>}</Text>
    </div>
  );
}

function Profile({ doctorId, tab: initialTab, revision, canEdit }) {
  const query = useQuery(getDoctor, doctorId, { revision });
  const [tab, setTab] = useState(initialTab);
  const [editing, setEditing] = useState(null); // { type, credential | null }
  const [removing, setRemoving] = useState(null); // a credential
  const remove = useAsyncAction();

  if (query.status === 'error' && !query.hasData) {
    return (
      <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
        Unable to load this doctor: {getErrorMessage(query.error)}
      </Alert>
    );
  }
  if (!query.hasData) {
    return (
      <Group justify="center" py="xl">
        <Loader size="sm" />
      </Group>
    );
  }

  const { doctor, credentials, summary } = query.data;
  const affiliation = affiliationOf(doctor.affiliation);
  const options = { warningDays: getWarningDays() };

  return (
    <Stack gap="md">
      <Group gap="md" wrap="nowrap" align="center">
        <DoctorAvatar doctor={doctor} size={64} viewable />
        <div style={{ minWidth: 0 }}>
          <Text fw={700} size="lg">
            {doctorName(doctor)}
          </Text>
          <Group gap={6} mt={4}>
            <Text size="xs" c="dimmed">
              {doctor.id}
            </Text>
            <Badge variant="light" color={affiliation.color} size="xs" radius="sm" tt="none">
              {affiliation.label}
            </Badge>
            <StatusBadge status={summary.overall} />
          </Group>
        </div>
      </Group>

      <Tabs value={tab} onChange={(value) => value && setTab(value)}>
        <Tabs.List>
          <Tabs.Tab value="overview">Overview</Tabs.Tab>
          <Tabs.Tab value="credentials">Credentials ({credentials.length})</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="overview" pt="md">
          <Stack gap="md">
            <div className={classes.factGrid}>
              <Fact label="Specialty or department" value={doctor.specialty} />
              <Fact label="Subspecialty" value={doctor.subspecialty} />
              <Fact label="Professional title" value={doctor.title} />
              <Fact label="Email" value={doctor.email} />
              <Fact label="Phone" value={doctor.phone} />
            </div>
            <Fact label="Administrative remarks" value={doctor.remarks} />
            <div>
              <Text size="sm" fw={600} mb={6}>
                Missing or unverified
              </Text>
              {summary.issues.length === 0 ? (
                <Text size="sm" c="teal.7">
                  Every credential is on file, verified and in date.
                </Text>
              ) : (
                <Stack gap={4}>
                  {summary.issues.map((issue) => (
                    <Text key={issue} size="sm">
                      • {issue}
                    </Text>
                  ))}
                </Stack>
              )}
            </div>
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="credentials" pt="md">
          <Stack gap="md">
            {remove.error && (
              <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
                Not removed: {getErrorMessage(remove.error)}
              </Alert>
            )}
            {CREDENTIAL_TYPES.map((type) => {
              const ofType = credentials.filter((c) => c.type === type.value);
              return (
                <div key={type.value}>
                  <Group justify="space-between" mb={6}>
                    <Group gap={8}>
                      <Text size="sm" fw={600}>
                        {type.label}
                      </Text>
                      <StatusBadge status={summary.byType[type.value].status} />
                    </Group>
                    {canEdit && (
                      <Button
                        size="compact-xs"
                        variant="light"
                        leftSection={<PlusIcon width={12} height={12} />}
                        onClick={() => setEditing({ type: type.value, credential: null })}
                      >
                        Add
                      </Button>
                    )}
                  </Group>
                  {ofType.length === 0 ? (
                    <Text size="xs" c="dimmed">
                      Not provided.
                    </Text>
                  ) : (
                    <Stack gap={6}>
                      {ofType.map((credential) => (
                        <CredentialCard
                          key={credential.id}
                          credential={credential}
                          status={credentialStatus(credential, options)}
                          canEdit={canEdit}
                          onEdit={() => setEditing({ type: credential.type, credential })}
                          onRemove={() => setRemoving(credential)}
                        />
                      ))}
                    </Stack>
                  )}
                </div>
              );
            })}
          </Stack>
        </Tabs.Panel>
      </Tabs>

      <CredentialFormModal
        opened={editing !== null}
        doctorId={doctor.id}
        type={editing?.type}
        credential={editing?.credential ?? null}
        onClose={() => setEditing(null)}
        onSaved={() => setEditing(null)}
      />
      <ConfirmDeleteModal
        opened={removing !== null}
        title="Remove this credential?"
        description="It's taken off this doctor's record. This can't be undone."
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const credential = removing;
          setRemoving(null);
          remove.run(() => deleteCredential(credential.id)).then((failure) => !failure && notify.success('Credential removed'));
        }}
      />
    </Stack>
  );
}

function CredentialCard({ credential, status, canEdit, onEdit, onRemove }) {
  const days = daysUntil(credential.expirationDate);
  const missing = missingFields(credential);
  const lines = [
    credential.type === 'qualification' && qualificationCategoryLabel(credential.category),
    credential.issuingOrganization,
    credential.number && `No. ${credential.number}`,
    credential.issueDate && `Issued ${formatDay(credential.issueDate)}`,
    credential.expirationDate
      ? `Expires ${formatDay(credential.expirationDate)}${days !== null && days >= 0 ? ` (in ${days} day${days === 1 ? '' : 's'})` : ''}`
      : credential.type === 'qualification'
        ? 'No expiration date'
        : 'Expiration date not provided',
    credential.verification === 'verified' ? 'Verified' : 'Pending verification',
  ].filter(Boolean);
  return (
    <div className={classes.credentialCard}>
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
        <div style={{ minWidth: 0 }}>
          <Group gap={8}>
            <Text size="sm" fw={600}>
              {credential.designation || credential.number || 'Credential'}
            </Text>
            <StatusBadge status={status} />
          </Group>
          <Text size="xs" c="dimmed" mt={2}>
            {lines.join(' · ')}
          </Text>
          {missing.length > 0 && (
            <Text size="xs" c="yellow.8" mt={2}>
              Missing: {missing.join(', ')}
            </Text>
          )}
          {credential.remarks && (
            <Text size="xs" mt={2}>
              {credential.remarks}
            </Text>
          )}
        </div>
        {canEdit && (
          <Group gap={2} wrap="nowrap">
            <Tooltip label="Edit">
              <ActionIcon variant="subtle" color="gray" aria-label="Edit credential" onClick={onEdit}>
                <PencilIcon width={14} height={14} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Remove">
              <ActionIcon variant="subtle" color="red" aria-label="Remove credential" onClick={onRemove}>
                <TrashIcon width={14} height={14} />
              </ActionIcon>
            </Tooltip>
          </Group>
        )}
      </Group>
    </div>
  );
}
