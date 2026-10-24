import { useMemo, useState } from 'react';
import { Alert, Button, Group, Text } from '@mantine/core';
import Modal from '../components/Modal';
import PageCard from '../components/PageCard';
import DataState from '../components/DataState';
import ConfirmDeleteModal from '../EmployeeManagement/ConfirmDeleteModal';
import { combineResources } from '../hooks/resourceStore';
import { useDepartments } from '../hooks/useDepartments';
import { createShiftCode, deleteShiftCode, updateShiftCode, useShiftCodes } from '../hooks/useShiftCodes';
import { usePermissions } from '../Layout/PermissionsContext';
import { getErrorMessage } from '../utils/apiErrors';
import ShiftCodeForm from './ShiftCodeForm';
import ShiftCodeTable from './ShiftCodeTable';
import ShiftCodeToolbar from './ShiftCodeToolbar';
import { formatRange } from './shiftCodeUtils';
import { STATUS_COLORS } from '../theme/status';
import { notify } from '../components/notify';

/**
 * Create and manage shift codes: name, time ranges, code, font color, background,
 * and whether it counts toward a Total column. Which employees can be given a shift is set on each
 * employee's form (their Shifts button), not here.
 *
 * Shift codes come from the data layer (src/hooks/); every save/delete goes
 * through the API and the list refreshes from it.
 *
 *   <ShiftCodeManager groups={COUNT_GROUPS} />
 *
 * groups (optional): [{ value, label }] - the "Counts toward" choices shown in the form
 */
export default function ShiftCodeManager({ groups = [] }) {
  const shiftCodes = useShiftCodes();
  // For each code's Departments (who all get it), in the form and the list.
  const departments = useDepartments();
  // Shift Codes privileges (Users > Access matrix): each control only exists if it's allowed.
  const can = usePermissions('shiftCodes');

  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // null | 'new' | shift id
  // Delete sits in the open shift's dialog header, confirmed first; a failure shows in the dialog.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const shifts = shiftCodes.data;
  const visibleShifts = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return shifts;
    return shifts.filter((shift) => {
      const haystack = [shift.name, shift.code, ...shift.ranges.map(formatRange)].join(' ').toLowerCase();
      return haystack.includes(query);
    });
  }, [shifts, search]);

  const editingShift = editing && editing !== 'new' ? shifts.find((s) => s.id === editing) ?? null : null;
  const close = () => {
    setEditing(null);
    setDeleteError('');
  };
  const canDelete = editing !== null && editing !== 'new' && can.delete;

  // Rejections propagate to ShiftCodeForm, which shows them on the form.
  const handleSave = async (shift) => {
    if (editing === 'new') await createShiftCode(shift);
    else await updateShiftCode(editing, shift);
    notify.success(`${shift.name} ${editing === 'new' ? 'added' : 'saved'}`);
    close();
  };

  const handleDelete = async () => {
    setConfirmingDelete(false);
    setDeleteError('');
    setDeleting(true);
    try {
      await deleteShiftCode(editing);
      close();
      notify.success('Shift deleted');
    } catch (error) {
      setDeleteError(getErrorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <DataState
      state={combineResources(shiftCodes, departments)}
      loadingLabel="Loading shift codes…"
      errorTitle="Unable to load shift codes."
      card
    >
      {() => (
        <>
          <PageCard>
            <ShiftCodeToolbar
              search={search}
              onSearchChange={setSearch}
              shown={visibleShifts.length}
              total={shifts.length}
              onAdd={can.add ? () => setEditing('new') : undefined}
            />

            <ShiftCodeTable
              shifts={visibleShifts}
              groups={groups}
              departments={departments.data}
              onOpen={setEditing}
            />
          </PageCard>

          <Modal
            opened={editing !== null}
            onClose={close}
            title={
              <Group justify="space-between" wrap="nowrap" gap="sm">
                <Text component="span" fw={600} size="lg">
                  {editing === 'new' ? 'Add shift' : can.edit ? 'Edit shift' : 'Shift'}
                </Text>
                {canDelete && (
                  <Button variant="light" color="red" size="compact-sm" loading={deleting} onClick={() => setConfirmingDelete(true)}>
                    Delete
                  </Button>
                )}
              </Group>
            }
            // The title fills the header, so Delete sits at its right, just before the close button.
            styles={{ title: { flex: 1, marginRight: 8 } }}
            size="lg"
            radius="lg"
            padding="xl"
            centered
            overlayProps={{ backgroundOpacity: 0.35, blur: 3 }}
          >
            {deleteError && (
              <Alert color={STATUS_COLORS.danger} variant="light" radius="md" mb="md" withCloseButton onClose={() => setDeleteError('')}>
                Unable to delete: {deleteError}
              </Alert>
            )}
            {editing !== null && (
              <ShiftCodeForm
                key={editing}
                shift={editingShift}
                groups={groups}
                departments={departments.data}
                existingShifts={shifts}
                readOnly={editing !== 'new' && !can.edit}
                onSave={handleSave}
                onCancel={close}
              />
            )}
          </Modal>

          <ConfirmDeleteModal
            opened={confirmingDelete}
            title={`Delete ${editingShift?.name || 'this shift'}?`}
            description="It will be removed from every department. This can't be undone."
            confirmLabel="Delete shift"
            onCancel={() => setConfirmingDelete(false)}
            onConfirm={handleDelete}
          />
        </>
      )}
    </DataState>
  );
}
