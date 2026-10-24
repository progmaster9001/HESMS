import { useEffect, useState } from 'react';
import { ActionIcon, Alert, Anchor, Badge, Button, Checkbox, Group, ScrollArea, Stack, Table, Text, TextInput, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import ConfirmDeleteModal from '../EmployeeManagement/ConfirmDeleteModal';
import { notify } from '../components/notify';
import { getErrorMessage, getSingleFieldError } from '../utils/apiErrors';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import { ACTIONS, ACTION_LABELS, PRIVILEGE_GROUPS, can, isAdmin, setPagePrivileges, setPrivilege } from '../Layout/permissions';
import classes from './AccessMatrix.module.css';
import { STATUS_COLORS } from '../theme/status';

/**
 * Users > Access matrix: tick what each role may do on each page — View (open it), Add, Edit and
 * Delete. Nothing is pre-assigned; a role starts with nothing and is built up here. Pages are
 * grouped like the sidebar, and a cell is "—" where the action doesn't apply (e.g. you can't add a
 * Print Setting). Ticking Add/Edit/Delete also ticks View, and clearing View clears the rest — see
 * permissions.js's setPrivilege.
 *
 * Ticks are only a draft until "Save changes" is pressed (or thrown away with "Discard"); the rest of
 * the app keeps using the saved matrix meanwhile. While there are unsaved ticks, adding / renaming /
 * deleting a role is paused (those rewrite the saved matrix), and `onDirtyChange(true)` lets the
 * parent warn before leaving the tab.
 *
 * The roles themselves are managed here too: add one, rename or delete the selected one. Admin is
 * built in — always fully ticked and locked, and it can't be renamed or deleted — so someone
 * always has the access needed to open this screen. A role that still has users can't be deleted
 * (reassign them first). `canEdit` / `canAdd` / `canDelete` are the acting user's own privileges
 * for the Users page: without Edit every box and Rename is read-only, without Add there's no
 * "Add role", without Delete there's no delete button.
 *
 *   <AccessMatrix roles={roles} matrix={matrix} onChange={setMatrix} usageCount={(role) => n}
 *                 onAddRole={(name) => ...} onRenameRole={(from, to) => ...} onDeleteRole={(name) => ...} />
 */
export default function AccessMatrix({
  roles,
  matrix,
  onChange,
  usageCount = () => 0,
  onAddRole,
  onRenameRole,
  onDeleteRole,
  onDirtyChange,
  canEdit = true,
  canAdd = true,
  canDelete = true,
}) {
  const [selected, setSelected] = useState(roles.find((r) => !isAdmin(r)) ?? roles[0]);
  // A role that was just renamed or deleted can leave `selected` pointing at nothing.
  const role = roles.includes(selected) ? selected : (roles.find((r) => !isAdmin(r)) ?? roles[0]);
  const locked = isAdmin(role) || !canEdit;

  // null = nothing pending; otherwise the whole matrix as edited so far.
  const [draft, setDraft] = useState(null);
  const [justSaved, setJustSaved] = useState(false);
  const shown = draft ?? matrix;
  const dirty = draft !== null;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  // Leaving the tab unmounts this, so make sure the parent isn't left thinking it's still dirty.
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  // `onChange`, `onAddRole`, `onRenameRole` and `onDeleteRole` may return promises (API calls);
  // a rejection keeps the draft/dialog open and shows why.
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState('');

  const saveDraft = async () => {
    if (!draft) return;
    setSaving(true);
    setActionError('');
    try {
      await onChange?.(draft);
      setDraft(null);
      setJustSaved(true);
      notify.success('Access matrix saved');
    } catch (failure) {
      setActionError(`Changes not saved: ${getErrorMessage(failure)}`);
    } finally {
      setSaving(false);
    }
  };
  const discardDraft = () => setDraft(null);
  const users = usageCount(role);

  const [editing, setEditing] = useState(null); // null | { name: string | null } (null = new role)
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  const toggle = (pageKey, action, checked) => {
    setDraft(setPrivilege(shown, role, pageKey, action, checked));
    setJustSaved(false);
  };
  const toggleGroup = (pageKeys, checked) => {
    setDraft(setPagePrivileges(shown, role, pageKeys, checked));
    setJustSaved(false);
  };

  const openAdd = () => {
    setEditing({ name: null });
    setName('');
    setError('');
  };
  const openRename = () => {
    setEditing({ name: role });
    setName(role);
    setError('');
  };
  const closeEditor = () => setEditing(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a role name.');
      return;
    }
    if (roles.some((r) => r !== editing.name && r.toLowerCase() === trimmed.toLowerCase())) {
      setError('That role already exists.');
      return;
    }
    setSaving(true);
    try {
      if (editing.name === null) await onAddRole?.(trimmed);
      else if (trimmed !== editing.name) await onRenameRole?.(editing.name, trimmed);
      setSelected(trimmed);
      closeEditor();
    } catch (failure) {
      setError(getSingleFieldError(failure, 'name'));
    } finally {
      setSaving(false);
    }
  };

  const confirmDeleteRole = async () => {
    setDeleting(false);
    setActionError('');
    try {
      await onDeleteRole?.(role);
    } catch (failure) {
      setActionError(`Unable to delete ${role}: ${getErrorMessage(failure)}`);
    }
  };

  return (
    <div className={classes.root}>
      <Group gap="xs" wrap="wrap" role="tablist" aria-label="Role">
        {roles.map((r) => (
          <Button
            key={r}
            size="compact-md"
            radius="xl"
            variant={r === role ? 'filled' : 'default'}
            role="tab"
            aria-selected={r === role}
            onClick={() => setSelected(r)}
          >
            {r}
          </Button>
        ))}
        {canAdd && (
          <Button
            size="compact-md"
            radius="xl"
            variant="subtle"
            leftSection={<PlusIcon width={13} height={13} />}
            onClick={openAdd}
            disabled={dirty}
          >
            Add role
          </Button>
        )}
      </Group>

      <Group gap="xs" wrap="nowrap" align="center" className={classes.roleBar}>
        <Text size="sm" c="dimmed" className={classes.roleHint}>
          {isAdmin(role)
            ? 'Admin always has every privilege, so it can’t be changed, renamed or deleted.'
            : !canEdit
              ? 'You can view this matrix, but changing it needs Edit access to the Users page.'
              : `Tick what ${role} can do. Nothing is allowed until you tick it.`}
        </Text>
        {!isAdmin(role) && (
          <Group gap={2} wrap="nowrap">
            <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
              {users} {users === 1 ? 'user' : 'users'}
            </Badge>
            {canEdit && (
              <ActionIcon variant="subtle" color="gray" aria-label={`Rename ${role}`} onClick={openRename} disabled={dirty}>
                ✎
              </ActionIcon>
            )}
            {canDelete && (
              <Tooltip
                label={dirty ? 'Save or discard your changes first' : users > 0 ? 'Reassign these users first' : `Delete ${role}`}
                position="left"
                withArrow
              >
                <ActionIcon
                  variant="subtle"
                  color="red"
                  aria-label={`Delete ${role}`}
                  disabled={users > 0 || dirty}
                  onClick={() => setDeleting(true)}
                >
                  ✕
                </ActionIcon>
              </Tooltip>
            )}
          </Group>
        )}
      </Group>

      <Modal
        opened={editing !== null}
        onClose={closeEditor}
        title={<Text fw={600}>{editing?.name === null ? 'Add role' : 'Rename role'}</Text>}
        centered
        radius="lg"
        size="sm"
      >
        <form onSubmit={handleSubmit} noValidate>
          <Stack gap="sm">
            <TextInput
              label="Role name"
              placeholder="e.g. Charge Nurse"
              variant="filled"
              data-autofocus
              value={name}
              error={error || undefined}
              onChange={(e) => {
                setName(e.currentTarget.value);
                if (error) setError('');
              }}
            />
            {editing?.name === null && (
              <Text size="xs" c="dimmed">
                A new role starts with no privileges — tick what it can do afterwards.
              </Text>
            )}
          </Stack>
          <Group justify="flex-end" gap="xs" mt="md">
            <Button variant="default" onClick={closeEditor}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save
            </Button>
          </Group>
        </form>
      </Modal>

      <ConfirmDeleteModal
        opened={deleting}
        title={`Delete ${role}?`}
        description="Its privileges are removed too. This can't be undone."
        onCancel={() => setDeleting(false)}
        onConfirm={confirmDeleteRole}
      />

      {actionError && (
        <Alert color={STATUS_COLORS.danger} variant="light" radius="md" withCloseButton onClose={() => setActionError('')} role="alert">
          {actionError}
        </Alert>
      )}

      <ScrollArea type="auto" offsetScrollbars>
        <Table verticalSpacing="xs" className={classes.table} aria-label={`${role} privileges`}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Page</Table.Th>
              {ACTIONS.map((action) => (
                <Table.Th key={action} className={classes.cell}>
                  {ACTION_LABELS[action]}
                </Table.Th>
              ))}
            </Table.Tr>
          </Table.Thead>

          {PRIVILEGE_GROUPS.map((group) => {
            const pageKeys = group.pages.map((page) => page.key);
            const allTicked = group.pages.every((page) => page.actions.every((action) => can(shown, role, page.key, action)));
            return (
              <Table.Tbody key={group.key}>
                {/* A group with a single page (Users, Settings) has no separate heading — the page row says it. */}
                {group.pages.length > 1 && (
                  <Table.Tr className={classes.groupRow}>
                    <Table.Td colSpan={ACTIONS.length + 1}>
                      <Group justify="space-between" gap="sm" wrap="nowrap">
                        <Text size="xs" fw={700} tt="uppercase" c="dimmed">
                          {group.label}
                        </Text>
                        {!locked && (
                          <Anchor component="button" type="button" size="xs" onClick={() => toggleGroup(pageKeys, !allTicked)}>
                            {allTicked ? 'Clear all' : 'Tick all'}
                          </Anchor>
                        )}
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                )}

                {group.pages.map((page) => (
                  <Table.Tr key={page.key}>
                    <Table.Td>
                      <Text size="sm" fw={group.pages.length > 1 ? 400 : 600}>
                        {page.label}
                      </Text>
                    </Table.Td>
                    {ACTIONS.map((action) => (
                      <Table.Td key={action} className={classes.cell}>
                        {page.actions.includes(action) ? (
                          <Checkbox
                            checked={can(shown, role, page.key, action)}
                            disabled={locked}
                            onChange={(e) => toggle(page.key, action, e.currentTarget.checked)}
                            aria-label={`${role}: ${ACTION_LABELS[action]} ${page.label}`}
                          />
                        ) : (
                          <Text size="sm" c="dimmed" aria-hidden>
                            —
                          </Text>
                        )}
                      </Table.Td>
                    ))}
                  </Table.Tr>
                ))}
              </Table.Tbody>
            );
          })}
        </Table>
      </ScrollArea>

      {canEdit && (
        <Group gap="xs" wrap="wrap" justify="flex-end" className={classes.saveBar}>
          <Text size="sm" c="dimmed" className={classes.saveStatus} role="status">
            {dirty ? 'You have unsaved changes.' : justSaved ? 'Changes saved.' : ''}
          </Text>
          <Button variant="default" onClick={discardDraft} disabled={!dirty}>
            Discard
          </Button>
          <Button onClick={saveDraft} disabled={!dirty} loading={saving}>
            Save changes
          </Button>
        </Group>
      )}
    </div>
  );
}
