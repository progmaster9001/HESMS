import { useState } from 'react';
import { Button, Text, TextInput } from '@mantine/core';
import Modal from '../components/Modal';
import { useMediaQuery } from '@mantine/hooks';
import { EmptyNote } from './HomeCard';
import { HOME_LIST_LIMIT } from './homeConfig';
import { useSkyDialogProps } from './weather/skyContext';
import classes from './Home.module.css';

/**
 * A list (of people, usually) that never takes over the page: it shows the first `limit` (10 unless given)
 * and, when there are more,
 * a "View all" button that opens a dialog with the whole list (searchable; in Duties today, wearing its
 * sky - weather/skyContext.js). Items come in already
 * limited to the departments the signed-in user may see.
 *
 *   items       the full list
 *   renderItem  (item) => a keyed element; used for both the card and the dialog
 *   searchOf    (item) => the text the dialog's search matches against
 *   title       the dialog's heading (the count is added)
 *   subtitle    optional line under the heading
 *   limit       how many show in the card (default HOME_LIST_LIMIT)
 *   searchPlaceholder  the dialog's search hint (people by default)
 */
export default function CappedList({
  items,
  renderItem,
  searchOf,
  title,
  subtitle,
  limit = HOME_LIST_LIMIT,
  searchPlaceholder = 'Search name or position',
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const fullScreen = useMediaQuery('(max-width: 48em)');
  // Opened from Duties today: the dialog wears its sky.
  const skyDialog = useSkyDialogProps();

  const needle = query.trim().toLowerCase();
  const matches = needle ? items.filter((item) => searchOf(item).toLowerCase().includes(needle)) : items;
  const close = () => {
    setOpen(false);
    setQuery('');
  };

  return (
    <>
      <div className={classes.compactList}>{items.slice(0, limit).map(renderItem)}</div>

      {items.length > limit && (
        <Button variant="light" size="compact-sm" fullWidth onClick={() => setOpen(true)}>
          View all {items.length}
        </Button>
      )}

      <Modal
        {...skyDialog}
        opened={open}
        onClose={close}
        title={
          <div>
            <Text fw={700}>
              {title} · {items.length}
            </Text>
            {subtitle && (
              <Text size="xs" c="dimmed">
                {subtitle}
              </Text>
            )}
          </div>
        }
        size="lg"
        radius="lg"
        centered
        fullScreen={fullScreen}
        overlayProps={{ backgroundOpacity: 0.35, blur: 3 }}
      >
        <TextInput
          aria-label={`Search ${title}`}
          placeholder={searchPlaceholder}
          variant="filled"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          mb="sm"
        />
        <div className={classes.dialogList}>
          {matches.length === 0 ? <EmptyNote>Nothing matches that search.</EmptyNote> : matches.map(renderItem)}
        </div>
      </Modal>
    </>
  );
}
