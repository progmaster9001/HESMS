import { useState } from 'react';
import { ActionIcon, Button, Group, Popover, Text } from '@mantine/core';
import { TrashIcon } from './Icons';

/** Delete icon that asks for confirmation in a small popover before calling onConfirm. */
export default function ConfirmDeleteButton({ label, onConfirm }) {
  const [opened, setOpened] = useState(false);

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" withArrow shadow="md" radius="md">
      <Popover.Target>
        <ActionIcon
          variant="subtle"
          color="gray"
          aria-label={`Delete ${label}`}
          onClick={() => setOpened((o) => !o)}
        >
          <TrashIcon />
        </ActionIcon>
      </Popover.Target>
      <Popover.Dropdown>
        <Text size="sm" fw={500}>
          Delete “{label}”?
        </Text>
        <Text size="xs" c="dimmed" mb="sm">
          It will be removed from every department.
        </Text>
        <Group gap="xs" justify="flex-end">
          <Button size="compact-sm" variant="default" onClick={() => setOpened(false)}>
            Keep
          </Button>
          <Button
            size="compact-sm"
            color="red"
            onClick={() => {
              setOpened(false);
              onConfirm();
            }}
          >
            Delete shift
          </Button>
        </Group>
      </Popover.Dropdown>
    </Popover>
  );
}
