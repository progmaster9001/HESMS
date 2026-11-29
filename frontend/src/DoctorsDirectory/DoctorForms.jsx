import { useRef, useState } from 'react';
import { Alert, Button, FileButton, Group, Select, SimpleGrid, Stack, Text, TextInput, Textarea } from '@mantine/core';
import Modal from '../components/Modal';
import ConfirmDeleteModal from '../EmployeeManagement/ConfirmDeleteModal';
import useAsyncAction from '../hooks/useAsyncAction';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import { CREDENTIAL_TYPES, QUALIFICATION_CATEGORIES, VERIFICATION } from './credentialRules';
import DoctorAvatar from './doctorAvatar';
import { PHOTO_ACCEPT, preparePhoto } from './doctorPhoto';
import { uploadDoctorPhoto } from './doctorPhotoFiles';
import { AFFILIATIONS, createCredential, createDoctor, updateCredential, updateDoctor } from './doctorsService';
import { STATUS_COLORS } from '../theme/status';
import { notify } from '../components/notify';

/**
 * The Doctors Directory's two forms, each in its own dialog like the rest of the app:
 *
 *   <DoctorFormModal opened doctor={null | doctor} specialties={[…]} onClose onSaved={(doctor) => …} />
 *   <CredentialFormModal opened doctorId credential={null | credential} type={…} onClose onSaved />
 *
 * Both save through doctorsService.js and show its field messages (the same shape as the API's).
 */

const blankDoctor = {
  lastName: '',
  firstName: '',
  middleInitial: '',
  title: 'MD',
  specialty: '',
  subspecialty: '',
  email: '',
  phone: '',
  affiliation: 'active',
  remarks: '',
  photo: null, // the stored photo { fileId, name, size, type }; null = none (doctorPhotoFiles.js)
};

export function DoctorFormModal({ opened, doctor, specialties = [], onClose, onSaved }) {
  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={600}>{doctor ? 'Edit doctor' : 'Add doctor'}</Text>} centered radius="lg" size="lg">
      {opened && <DoctorForm doctor={doctor} specialties={specialties} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function DoctorForm({ doctor, specialties, onClose, onSaved }) {
  const [draft, setDraft] = useState(() => (doctor ? Object.fromEntries(Object.keys(blankDoctor).map((k) => [k, doctor[k] ?? ''])) : blankDoctor));
  const save = useAsyncAction();
  const errors = getFieldErrors(save.error);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const field = (key) => ({ value: draft[key], error: errors[key], onChange: (e) => set({ [key]: e.currentTarget.value }) });

  // As with an employee's ID picture, `draft.photo` is the stored photo or a newly chosen File that
  // stays in the form (shown, and opened larger by clicking it) until Save — cancelling uploads nothing.
  const [photoState, setPhotoState] = useState({ busy: false, error: '' });
  const [removingPhoto, setRemovingPhoto] = useState(false);
  const uploaded = useRef(null); // { source, meta }: kept so a retry after a failed save doesn't upload twice
  const hasPhoto = Boolean(draft.photo);

  const choosePhoto = async (file) => {
    if (!file) return;
    setPhotoState({ busy: true, error: '' });
    try {
      set({ photo: await preparePhoto(file) });
      setPhotoState({ busy: false, error: '' });
    } catch (error) {
      setPhotoState({ busy: false, error: error.message });
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    let saved = null;
    const failure = await save.run(async () => {
      let photo = draft.photo || null;
      if (photo instanceof Blob) {
        if (uploaded.current?.source !== photo) uploaded.current = { source: photo, meta: await uploadDoctorPhoto(photo) };
        photo = uploaded.current.meta;
      }
      const input = { ...draft, photo };
      saved = doctor ? await updateDoctor(doctor.id, input) : await createDoctor(input);
    });
    if (!failure) onSaved?.(saved);
  };

  return (
    <>
      <form onSubmit={handleSubmit} noValidate>
        <Stack gap="md">
          <Text size="xs" c="dimmed">
            {doctor ? `Doctor ID ${doctor.id}. ` : ''}A doctor&apos;s own record — no employee record is made or needed.
          </Text>
          <Group gap="md" wrap="nowrap" align="center">
            <DoctorAvatar doctor={draft} size={72} viewable />
            <div>
              <Text size="sm" fw={500}>
                Profile photo
              </Text>
              <Text size="xs" c="dimmed">
                Optional. JPG, PNG or WebP, up to 10 MB. Click it to see it full size.
              </Text>
              <Group gap="xs" mt={6}>
                <FileButton onChange={choosePhoto} accept={PHOTO_ACCEPT}>
                  {(props) => (
                    <Button {...props} size="compact-sm" variant="light" loading={photoState.busy}>
                      {hasPhoto ? 'Change photo' : 'Upload photo'}
                    </Button>
                  )}
                </FileButton>
                {hasPhoto && (
                  <Button size="compact-sm" variant="subtle" color="gray" onClick={() => setRemovingPhoto(true)}>
                    Remove photo
                  </Button>
                )}
              </Group>
              {(photoState.error || errors.photo) && (
                <Text size="xs" c={STATUS_COLORS.danger} mt={4} role="alert">
                  {photoState.error || errors.photo}
                </Text>
              )}
            </div>
          </Group>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <TextInput label="Last name" required variant="filled" data-autofocus maxLength={80} {...field('lastName')} />
            <TextInput label="First name" required variant="filled" maxLength={80} {...field('firstName')} />
            <TextInput label="Middle initial" variant="filled" placeholder="e.g. A." maxLength={20} {...field('middleInitial')} />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <TextInput label="Professional title" variant="filled" placeholder="e.g. MD" maxLength={30} {...field('title')} />
            <Select
              label="Specialty or department"
              required
              variant="filled"
              searchable
              data={[...new Set([...specialties, draft.specialty].filter(Boolean))]}
              value={draft.specialty || null}
              onChange={(value) => set({ specialty: value ?? '' })}
              onSearchChange={(value) => value && !specialties.includes(value) && set({ specialty: value })}
              error={errors.specialty}
              nothingFoundMessage="Type a new specialty"
            />
            <TextInput label="Subspecialty" variant="filled" placeholder="If applicable" maxLength={80} {...field('subspecialty')} />
          </SimpleGrid>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            <Select
              label="Hospital affiliation"
              required
              variant="filled"
              data={AFFILIATIONS.map(({ value, label }) => ({ value, label }))}
              value={draft.affiliation}
              onChange={(value) => value && set({ affiliation: value })}
              allowDeselect={false}
              error={errors.affiliation}
            />
            <TextInput label="Email" type="email" variant="filled" placeholder="Optional" maxLength={120} {...field('email')} />
            <TextInput label="Phone" type="tel" variant="filled" placeholder="Optional" maxLength={40} {...field('phone')} />
          </SimpleGrid>
          <Textarea label="Administrative remarks" variant="filled" autosize minRows={2} maxRows={6} maxLength={1000} {...field('remarks')} />
          {save.error && Object.keys(errors).length === 0 && (
            <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
              {getErrorMessage(save.error)}
            </Alert>
          )}
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={save.pending}>
              {doctor ? 'Save changes' : 'Add doctor'}
            </Button>
          </Group>
        </Stack>
      </form>
      <ConfirmDeleteModal
        opened={removingPhoto}
        title="Remove the profile photo?"
        description="It's removed from this doctor when you save the form."
        confirmLabel="Remove"
        onCancel={() => setRemovingPhoto(false)}
        onConfirm={() => {
          set({ photo: null });
          setRemovingPhoto(false);
        }}
      />
    </>
  );
}

/* ---------- a credential ---------- */

/**
 * What each type's form asks for (labels follow the type). Fields that share a row both carry a
 * one-line description (or neither), so their inputs line up.
 */
const FORM_FIELDS = {
  qualification: { number: 'Certificate number', numberHint: 'If applicable', organization: 'Issuing organization', expiryHint: 'If applicable' },
  philhealth: { number: 'Accreditation number', organization: null, expiryHint: 'End of the accreditation' },
  prc: { number: 'License number', organization: null, expiryHint: 'Needed to track validity' },
  bls: { number: 'Certificate number', organization: 'Issuing organization', expiryHint: 'Needed to track validity' },
  acls: { number: 'Certificate number', organization: 'Issuing organization', expiryHint: 'Needed to track validity' },
};

export function CredentialFormModal({ opened, doctorId, credential, type, onClose, onSaved }) {
  const kind = credential?.type ?? type;
  const title = CREDENTIAL_TYPES.find((t) => t.value === kind)?.label ?? 'Credential';
  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={600}>{credential ? `Edit — ${title}` : `Add — ${title}`}</Text>} centered radius="lg">
      {opened && <CredentialForm doctorId={doctorId} credential={credential} type={kind} onClose={onClose} onSaved={onSaved} />}
    </Modal>
  );
}

function CredentialForm({ doctorId, credential, type, onClose, onSaved }) {
  const [draft, setDraft] = useState(() => ({
    type,
    category: credential?.category ?? (type === 'qualification' ? 'board' : ''),
    designation: credential?.designation ?? '',
    issuingOrganization: credential?.issuingOrganization ?? '',
    number: credential?.number ?? '',
    issueDate: credential?.issueDate ?? '',
    expirationDate: credential?.expirationDate ?? '',
    verification: credential?.verification ?? 'pending',
    remarks: credential?.remarks ?? '',
  }));
  const save = useAsyncAction();
  const errors = getFieldErrors(save.error);
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const field = (key) => ({ value: draft[key], error: errors[key], onChange: (e) => set({ [key]: e.currentTarget.value }) });
  const labels = FORM_FIELDS[type];

  const handleSubmit = async (event) => {
    event.preventDefault();
    const failure = await save.run(() => (credential ? updateCredential(credential.id, draft) : createCredential(doctorId, draft)));
    if (!failure) {
      notify.success(credential ? 'Credential saved' : 'Credential added');
      onSaved?.();
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Stack gap="md">
        {type === 'qualification' && (
          <div>
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
              <Select
                label="Qualification category"
                required
                variant="filled"
                data={QUALIFICATION_CATEGORIES}
                value={draft.category || null}
                onChange={(value) => value && set({ category: value })}
                allowDeselect={false}
                error={errors.category}
              />
              <TextInput
                label="Designation"
                required
                variant="filled"
                placeholder={draft.category === 'residency' ? 'e.g. Residency Training' : 'e.g. Diplomate (DPBA), Fellow (FPPS)'}
                maxLength={120}
                {...field('designation')}
              />
            </SimpleGrid>
            {draft.category === 'residency' && (
              <Text size="xs" c="dimmed" mt={6}>
                Residency is a training record, not a board certification.
              </Text>
            )}
          </div>
        )}
        <SimpleGrid cols={{ base: 1, sm: labels.organization ? 2 : 1 }} spacing="sm">
          {labels.organization && <TextInput label={labels.organization} variant="filled" maxLength={160} {...field('issuingOrganization')} />}
          <TextInput label={labels.number} placeholder={labels.numberHint} variant="filled" maxLength={60} {...field('number')} />
        </SimpleGrid>
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
          <TextInput label="Issue date" description="If available" type="date" variant="filled" {...field('issueDate')} />
          <TextInput label="Expiration date" description={labels.expiryHint} type="date" variant="filled" {...field('expirationDate')} />
        </SimpleGrid>
        <Select
          label="Verification status"
          variant="filled"
          data={VERIFICATION}
          value={draft.verification}
          onChange={(value) => value && set({ verification: value })}
          allowDeselect={false}
        />
        <Textarea label="Remarks" variant="filled" autosize minRows={1} maxRows={4} maxLength={500} {...field('remarks')} />
        <Text size="xs" c="dimmed">
          Leave out what isn&apos;t known — it shows as missing until it&apos;s filled in, and an unknown date is never counted as
          expired.
        </Text>
        {save.error && Object.keys(errors).length === 0 && (
          <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
            {getErrorMessage(save.error)}
          </Alert>
        )}
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={save.pending}>
            {credential ? 'Save changes' : 'Add credential'}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
