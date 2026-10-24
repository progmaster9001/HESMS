import { Badge, Button, TextInput } from '@mantine/core';
import PageHeader from '../components/PageHeader';
import { PlusIcon, SearchIcon } from './Icons';
import classes from './ShiftCodeManager.module.css';

/** The Shift Codes page's header. `onAdd` is omitted when the user can't add shifts — the button then isn't shown. */
export default function ShiftCodeToolbar({ search, onSearchChange, shown, total, onAdd }) {
  const countLabel = shown === total ? `${total} shifts` : `${shown} of ${total} shifts`;

  return (
    <PageHeader
      title="Shift Codes"
      meta={
        <Badge variant="light" color="gray" size="md" radius="sm" tt="none">
          {countLabel}
        </Badge>
      }
      description="The shifts a schedule is filled with, and their codes and hours."
      actionsAtEnd
      sticky
      actions={
        <div className={classes.toolbarAction}>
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
        </div>
      }
    />
  );
}
