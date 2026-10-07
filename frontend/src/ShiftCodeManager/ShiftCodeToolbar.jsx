import { Badge, Button, Group, TextInput } from '@mantine/core';
import { PlusIcon, SearchIcon } from './Icons';
import classes from './ShiftCodeManager.module.css';

/** `onAdd` is omitted when the user can't add shifts — the button then isn't shown. */
export default function ShiftCodeToolbar({ search, onSearchChange, shown, total, onAdd }) {
  const countLabel = shown === total ? `${total} shifts` : `${shown} of ${total} shifts`;

  return (
    <div className={classes.toolbar}>
      <div>
        <Badge variant="light" color="gray" size="md" radius="sm" tt="none">
          {countLabel}
        </Badge>
      </div>

      <Group gap="sm" align="flex-end" justify="flex-end" wrap="nowrap" className={classes.toolbarAction}>
        <TextInput
          aria-label="Search shifts"
          placeholder="Search name, code or time"
          variant="filled"
          leftSection={<SearchIcon />}
          value={search}
          onChange={(e) => onSearchChange(e.currentTarget.value)}
          className={classes.searchField}
        />
        {onAdd && (
          <Button leftSection={<PlusIcon />} onClick={onAdd}>
            Add shift
          </Button>
        )}
      </Group>
    </div>
  );
}
