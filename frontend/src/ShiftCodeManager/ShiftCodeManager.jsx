import { useMemo, useState } from 'react';
import { Alert, Paper, Text } from '@mantine/core';
import Modal from '../components/Modal';
import DataState from '../components/DataState';
import { combineResources } from '../hooks/resourceStore';
import { useDepartments } from '../hooks/useDepartments';
import { createShiftCode, deleteShiftCode, updateShiftCode, useShiftCodes } from '../hooks/useShiftCodes';
import { usePermissions } from '../Layout/PermissionsContext';
import { getErrorMessage } from '../utils/apiErrors';
import ShiftCodeForm from './ShiftCodeForm';
import ShiftCodeTable from './ShiftCodeTable';
import ShiftCodeToolbar from './ShiftCodeToolbar';
import { formatRange } from './shiftCodeUtils';
import classes from './ShiftCodeManager.module.css';

/**
 * Create and manage shift codes: name, time ranges, code, font color, background,
 * and which main departments each shift is assigned to — a shift assigned to a main
 * department is automatically available to its sub-departments too, so only main
 * departments are offered here.
 *
 * Shift codes and departments come from the data layer (src/hooks/); every save/delete goes
 * through the API and the list refreshes from it.
 *
 *   <ShiftCodeManager groups={COUNT_GROUPS} />
 *
 * groups (optional): [{ value, label }] - the "Counts toward" choices shown in the form
 */
export default function ShiftCodeManager({ groups = [] }) {
  const shiftCodes = useShiftCodes();
  const departments = useDepartments();
  // Shift Codes privileges (Users > Access matrix): each control only exists if it's allowed.
  const can = usePermissions('shiftCodes');

  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null); // null | 'new' | shift id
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
  const close = () => setEditing(null);

  // Rejections propagate to ShiftCodeForm, which shows them on the form.
  const handleSave = async (shift) => {
    if (editing === 'new') await createShiftCode(shift);
    else await updateShiftCode(editing, shift);
    close();
  };

  const handleDelete = async (id) => {
    setDeleteError('');
    try {
      await deleteShiftCode(id);
    } catch (error) {
      setDeleteError(getErrorMessage(error));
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
          <Paper withBorder radius="lg" shadow="xs" className={classes.card}>
            <ShiftCodeToolbar
              search={search}
              onSearchChange={setSearch}
              shown={visibleShifts.length}
              total={shifts.length}
              onAdd={can.add ? () => setEditing('new') : undefined}
            />

            {deleteError && (
              <Alert color="red" variant="light" radius={0} withCloseButton onClose={() => setDeleteError('')}>
                Unable to delete: {deleteError}
              </Alert>
            )}

            <ShiftCodeTable
              shifts={visibleShifts}
              departments={departments.data}
              groups={groups}
              onEdit={can.edit ? setEditing : undefined}
              onDelete={can.delete ? handleDelete : undefined}
            />
          </Paper>

          <Modal
            opened={editing !== null}
            onClose={close}
            title={
              <Text component="span" fw={600} size="lg">
                {editing === 'new' ? 'Add shift' : 'Edit shift'}
              </Text>
            }
            size="lg"
            radius="lg"
            padding="xl"
            centered
            overlayProps={{ backgroundOpacity: 0.35, blur: 3 }}
          >
            {editing !== null && (
              <ShiftCodeForm
                key={editing}
                shift={editingShift}
                departments={departments.data}
                groups={groups}
                existingShifts={shifts}
                onSave={handleSave}
                onCancel={close}
              />
            )}
          </Modal>
        </>
      )}
    </DataState>
  );
}
