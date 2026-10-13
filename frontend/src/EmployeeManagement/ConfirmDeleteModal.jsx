import { Button, Group, Text } from '@mantine/core';
import Modal from '../components/Modal';

/**
 * A small "are you sure?" dialog for a destructive delete, shared by the
 * Departments, Positions, Salaries and Status managers. Each of those still
 * disables its own delete button (with a tooltip explaining why) while
 * something else still uses the item, so this dialog only ever opens for
 * something that's actually deletable. `confirmLabel` renames the red button
 * for other destructive confirmations (e.g. "Discard" unsaved shift edits);
 * `description={null}` leaves just the title and the buttons.
 */
export default function ConfirmDeleteModal({
  opened,
  title,
  description = "This can't be undone.",
  confirmLabel = 'Delete',
  onCancel,
  onConfirm,
}) {
  return (
    <Modal opened={opened} onClose={onCancel} title={<Text fw={600}>{title}</Text>} centered radius="lg" size="sm">
      {description && (
        <Text size="sm" c="dimmed" mb="md">
          {description}
        </Text>
      )}
      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={onCancel}>
          Cancel
        </Button>
        <Button color="red" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </Group>
    </Modal>
  );
}
