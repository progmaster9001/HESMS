import { useState } from 'react';
import { ActionIcon, Button, Group, NumberInput, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import Modal from '../components/Modal';
import { PageBody } from '../components/PageCard';
import PageHeader from '../components/PageHeader';
import { notify } from '../components/notify';
import useAsyncAction from '../hooks/useAsyncAction';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import { getErrorMessage, getSingleFieldError } from '../utils/apiErrors';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import { formatCurrency } from './employeeUtils';
import layout from './ManagerLayout.module.css';
import { Meter, StatStrip } from './ManagerParts';

/**
 * Salary classifications — named pay tiers (e.g. "Minimum Salary", "Head
 * Designation Salary") that a position is assigned to from the Positions
 * tab, rather than typing a raw amount per position. Every add, edit and
 * delete happens in its own dialog rather than inline.
 *
 * `usageCount(item)` returns how many positions currently use that
 * classification; while it's greater than 0 the delete button is disabled.
 */
export default function SalaryManager({
  classifications,
  usageCount,
  positionsOf = () => [], // the positions on a classification (shown on its card)
  unclassifiedCount = 0, // positions with no classification yet
  onAdd,
  onSave,
  onRemove,
  allowAdd = true,
  allowEdit = true,
  allowDelete = true,
}) {
  const [editing, setEditing] = useState(null); // null | { id: null } (add) | { id } (edit)
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [dailyRate, setDailyRate] = useState('');
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(null);
  // onAdd / onSave / onRemove are API calls (promises) — these track them.
  const save = useAsyncAction();
  const remove = useAsyncAction();

  const isDuplicate = (value, ignoreId) =>
    classifications.some((c) => c.id !== ignoreId && c.name.toLowerCase() === value.toLowerCase());

  const openAdd = () => {
    setEditing({ id: null });
    setName('');
    setAmount('');
    setDailyRate('');
    setError('');
  };

  const openEdit = (classification) => {
    setEditing({ id: classification.id });
    setName(classification.name);
    setAmount(classification.amount || '');
    setDailyRate(classification.dailyRate || '');
    setError('');
  };

  const closeModal = () => setEditing(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Enter a classification name.');
      return;
    }
    if (isDuplicate(trimmedName, editing.id)) {
      setError('That classification already exists.');
      return;
    }
    // Blank or invalid amounts are saved as 0 (not set).
    const money = (value) => {
      const n = typeof value === 'number' ? value : Number(value);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    const safeAmount = money(amount);
    const safeDaily = money(dailyRate);

    const failure = await save.run(() =>
      editing.id === null ? onAdd(trimmedName, safeAmount, safeDaily) : onSave(editing.id, trimmedName, safeAmount, safeDaily)
    );
    if (failure) setError(getSingleFieldError(failure, 'name'));
    else {
      setEditing(null);
      notify.success(`${`${trimmedName}`} ${editing.id === null ? 'added' : 'saved'}`);
    }
  };

  // Highest pay first, so the cards read as a pay scale.
  const ordered = [...classifications].sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0));
  const amounts = classifications.map((c) => Number(c.amount)).filter((n) => Number.isFinite(n) && n > 0);
  const highest = amounts.length ? Math.max(...amounts) : 0;
  const lowest = amounts.length ? Math.min(...amounts) : 0;
  const linked = classifications.reduce((sum, c) => sum + usageCount(c), 0);
  const stats = [
    { label: 'Classifications', value: classifications.length, note: 'pay tiers', color: 'var(--mantine-color-blue-6)' },
    { label: 'Highest', value: highest ? formatCurrency(highest) : '—', note: ordered[0]?.name ?? '', color: 'var(--mantine-color-teal-6)' },
    { label: 'Lowest', value: lowest ? formatCurrency(lowest) : '—', note: ordered.filter((c) => Number(c.amount) > 0).at(-1)?.name ?? '', color: 'var(--mantine-color-orange-6)' },
    {
      label: 'Positions on a tier',
      value: linked,
      note: unclassifiedCount ? `${unclassifiedCount} without one` : 'every position has one',
      color: 'var(--mantine-color-grape-6)',
    },
  ];

  return (
    <>
      <PageHeader
        title="Salaries"
        description={'Pay tiers a position can be assigned to, e.g. "Minimum Salary" or "Head Designation Salary" — set each one\'s amount here, then pick it for a position on the Positions page.'}
        actions={
          allowAdd && (
            <Button leftSection={<PlusIcon width={14} height={14} />} onClick={openAdd}>
              Add classification
            </Button>
          )
        }
        sticky
      />
      <PageBody className={layout.page}>

        <StatStrip stats={stats} />

        {classifications.length === 0 ? (
          <div className={layout.empty}>Nothing here yet.</div>
        ) : (
          <div className={layout.grid}>
            {ordered.map((classification) => {
              const count = usageCount(classification);
              const names = positionsOf(classification).map((p) => p.name);
              const amount = Number(classification.amount) || 0;
              return (
                <div key={classification.id} className={layout.card}>
                  <div className={layout.cardHead}>
                    <div className={layout.cardTitle}>
                      <Text fw={700} truncate>
                        {classification.name}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {count} position{count === 1 ? '' : 's'}
                      </Text>
                    </div>
                    <Group gap={2} wrap="nowrap" className={layout.cardActions}>
                      {allowEdit && (
                        <ActionIcon variant="subtle" color="gray" aria-label={`Edit ${classification.name}`} onClick={() => openEdit(classification)}>
                          ✎
                        </ActionIcon>
                      )}
                      {allowDelete && (
                        <Tooltip label={count > 0 ? 'Reassign these positions first' : `Delete ${classification.name}`} position="left" withArrow disabled={count === 0}>
                          <ActionIcon variant="subtle" color="red" disabled={count > 0} aria-label={`Delete ${classification.name}`} onClick={() => setDeleting(classification)}>
                            ✕
                          </ActionIcon>
                        </Tooltip>
                      )}
                    </Group>
                  </div>
                  <div>
                    <span className={layout.bigNumber}>{formatCurrency(classification.amount) || 'Not set'}</span>
                    <Text span size="sm" c="dimmed">
                      {' '}
                      / month
                    </Text>
                    <Text size="sm" fw={600} mt={2}>
                      {Number(classification.dailyRate) > 0 ? (
                        <>
                          {formatCurrency(classification.dailyRate)}
                          <Text span size="sm" c="dimmed" fw={400}>
                            {' '}
                            / day
                          </Text>
                        </>
                      ) : (
                        <Text span size="sm" c="dimmed" fw={400}>
                          No daily rate
                        </Text>
                      )}
                    </Text>
                  </div>
                  <Meter
                    share={highest ? amount / highest : 0}
                    color="var(--mantine-color-teal-6)"
                    label={highest ? `${Math.round((amount / highest) * 100)}% of the highest tier` : 'No amounts set'}
                  />
                  <Text size="xs" c="dimmed" lineClamp={2}>
                    {names.length ? names.join(' · ') : 'No positions on this tier yet.'}
                  </Text>
                </div>
              );
            })}
          </div>
        )}

        <Modal
          opened={editing !== null}
          onClose={closeModal}
          title={<Text fw={600}>{editing?.id === null ? 'Add classification' : 'Edit classification'}</Text>}
          centered
          radius="lg"
        >
          <form onSubmit={handleSubmit}>
            <Stack gap="sm">
              <TextInput
                label="Name"
                placeholder="e.g. Minimum Salary"
                variant="filled"
                data-autofocus
                value={name}
                error={error || undefined}
                onChange={(e) => {
                  setName(e.currentTarget.value);
                  if (error) setError('');
                }}
              />
              <NumberInput
                label="Monthly amount"
                placeholder="e.g. 15000"
                variant="filled"
                prefix="₱"
                thousandSeparator=","
                min={0}
                hideControls
                value={amount}
                onChange={setAmount}
              />
              <NumberInput
                label="Daily fixed rate"
                description="Optional — the pay per day, entered as is (not worked out from the monthly amount)."
                placeholder="e.g. 695"
                variant="filled"
                prefix="₱"
                thousandSeparator=","
                decimalScale={2}
                min={0}
                hideControls
                value={dailyRate}
                onChange={setDailyRate}
              />
            </Stack>
            <Group justify="flex-end" gap="xs" mt="md">
              <Button variant="default" onClick={closeModal}>
                Cancel
              </Button>
              <Button type="submit" loading={save.pending}>
                Save
              </Button>
            </Group>
          </form>
        </Modal>

        <ConfirmDeleteModal
          opened={deleting !== null}
          title={`Delete ${deleting?.name ?? ''}?`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const { id, name } = deleting;
            setDeleting(null);
            remove.run(() => onRemove(id)).then((failure) =>
              failure ? notify.error(`Unable to delete ${name}: ${getErrorMessage(failure)}`) : notify.success(`${name} deleted`)
            );
          }}
        />
      </PageBody>
    </>
  );
}
