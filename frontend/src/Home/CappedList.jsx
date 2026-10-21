import { useState } from 'react';
import { Button, Text, TextInput } from '@mantine/core';
import Modal from '../components/Modal';
import { useMediaQuery } from '@mantine/hooks';
import { EmptyNote } from './HomeCard';
import { HOME_LIST_LIMIT } from './homeConfig';
import classes from './Home.module.css';

/**
 * A list (of people, usually) that never takes over the page: it shows the first `limit` (10 unless given)
 * and, when there are more, a ViewAllButton in its card's (or section's) header — top right — opens
 * a dialog with the whole list (searchable). Items come in already limited to the departments the
 * signed-in user may see.
 *
 *   const [allOpen, setAllOpen] = useState(false);
 *   <HomeCard action={hasMore(items) && <ViewAllButton onClick={() => setAllOpen(true)} />}>
 *     <CappedList items={items} opened={allOpen} onClose={() => setAllOpen(false)} … />
 *
 *   items       the full list
 *   opened / onClose  the dialog, opened by the header's ViewAllButton
 *   renderItem  (item) => a keyed element; used for both the card and the dialog
 *   searchOf    (item) => the text the dialog's search matches against
 *   title       the dialog's heading (the count is added)
 *   subtitle    optional line under the heading
 *   limit       how many show in the card (default HOME_LIST_LIMIT)
 *   searchPlaceholder  the dialog's search hint (people by default)
 */
/** The header's "View all" button: neutral, compact, at the top right. `count` adds the number. */
export function ViewAllButton({ count, onClick }) {
  return (
    <Button variant="default" size="compact-xs" onClick={onClick}>
      View all{count !== undefined ? ` ${count}` : ''}
    </Button>
  );
}

export default function CappedList({
  items,
  opened,
  onClose,
  renderItem,
  searchOf,
  title,
  subtitle,
  limit = HOME_LIST_LIMIT,
  searchPlaceholder = 'Search name or position',
}) {
  const [query, setQuery] = useState('');
  const fullScreen = useMediaQuery('(max-width: 48em)');

  const needle = query.trim().toLowerCase();
  const matches = needle ? items.filter((item) => searchOf(item).toLowerCase().includes(needle)) : items;
  const close = () => {
    onClose();
    setQuery('');
  };

  return (
    <>
      <div className={classes.compactList}>{items.slice(0, limit).map(renderItem)}</div>

      <Modal
        opened={opened}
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
