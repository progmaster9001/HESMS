import { useState } from 'react';
import { Alert, Badge, Button, Group, Radio, Select, Stack, Switch, Text, TextInput } from '@mantine/core';
import Modal from '../components/Modal';
import PageCard, { PageBody } from '../components/PageCard';
import PageHeader from '../components/PageHeader';
import DataState from '../components/DataState';
import ConfirmDeleteModal from '../EmployeeManagement/ConfirmDeleteModal';
import { HOLIDAY_TYPES, holidayType, holidaysInYear } from '../constants/holidays';
import useAsyncAction from '../hooks/useAsyncAction';
import { createHoliday, deleteHoliday, updateHoliday, useHolidays } from '../hooks/useHolidays';
import { usePermissions } from '../Layout/PermissionsContext';
import { PlusIcon } from '../ShiftCodeManager/Icons';
import { MONTHS } from '../ScheduleTable/scheduleConfig';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import layout from '../EmployeeManagement/ManagerLayout.module.css';
import { StatStrip } from '../EmployeeManagement/ManagerParts';
import classes from './Holidays.module.css';
import { STATUS_COLORS } from '../theme/status';
import { notify } from '../components/notify';

/**
 * The Holidays page: each holiday's name, date and kind (regular, special non-working, special
 * working), one year at a time — the year's numbers and the next holiday, then a card per month. They're shown on Home's holiday calendar. A
 * holiday repeats every year unless it's set to its one year (for dates that move, like Holy
 * Week), and can be switched off — then it's greyed out here and left off Home.
 * Add / edit / delete follow the "Holidays" privileges (Users › Access matrix); opening a holiday
 * without Edit shows it read-only.
 */
export default function Holidays() {
  const holidays = useHolidays();
  return (
    <DataState state={holidays} loadingLabel="Loading holidays…" errorTitle="Unable to load holidays." card>
      {() => <HolidaysView holidays={holidays.data} />}
    </DataState>
  );
}

const parseKey = (key) => new Date(`${key}T00:00:00`);
const pad = (n) => String(n).padStart(2, '0');
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function HolidaysView({ holidays }) {
  const can = usePermissions('holidays');
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [editing, setEditing] = useState(null); // null | 'new' | a holiday

  // This year and its neighbours, plus any year with a one-year holiday.
  const years = [
    ...new Set([thisYear - 1, thisYear, thisYear + 1, ...holidays.filter((h) => h.repeatsYearly === false).map((h) => Number(h.date.slice(0, 4)))]),
  ].sort();
  const inYear = holidaysInYear(holidays, year);
  // All twelve months, so the year reads at a glance (an empty month says so).
  const byMonth = MONTHS.map((label, month) => ({
    label,
    items: inYear.filter((h) => Number(h.date.slice(5, 7)) === month + 1),
  }));

  // The numbers across the top: the year's active holidays by kind, and the next one coming.
  const active = inYear.filter((h) => h.active !== false);
  const countOf = (value) => active.filter((h) => h.type === value).length;
  const today = todayKey();
  const next = holidaysInYear(holidays, thisYear, { activeOnly: true }).find((h) => h.date >= today)
    ?? holidaysInYear(holidays, thisYear + 1, { activeOnly: true })[0];
  const daysUntil = next ? Math.round((parseKey(next.date) - parseKey(today)) / 86_400_000) : null;
  const stats = [
    { label: `Holidays in ${year}`, value: active.length, note: inYear.length > active.length ? `${inYear.length - active.length} switched off` : 'all active', color: 'var(--mantine-color-teal-6)' },
    ...HOLIDAY_TYPES.map((type) => ({ label: type.short, value: countOf(type.value), note: type.label.toLowerCase(), color: `var(--mantine-color-${type.color}-6)` })),
    {
      label: 'Next holiday',
      value: next ? parseKey(next.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '—',
      note: next ? `${next.name} · ${daysUntil === 0 ? 'today' : daysUntil === 1 ? 'tomorrow' : `in ${daysUntil} days`}` : 'none coming up',
      color: 'var(--mantine-color-grape-6)',
    },
  ];

  const canOpen = can.edit || can.delete;

  return (
    <PageCard>
      <PageHeader
        title="Holidays"
        description="Regular, special non-working and special working holidays. They're shown on Home's holiday calendar."
        actions={
          <>
            <Select
              aria-label="Year"
              variant="filled"
              w={100}
              data={years.map(String)}
              value={String(year)}
              onChange={(value) => value && setYear(Number(value))}
              allowDeselect={false}
            />
            {can.add && (
              <Button leftSection={<PlusIcon width={14} height={14} />} onClick={() => setEditing('new')}>
                {/* One span, so the space before "holiday" isn't dropped by the button's flex layout. */}
                <span>
                  Add<span className={classes.longLabel}>&nbsp;holiday</span>
                </span>
              </Button>
            )}
          </>
        }
        sticky
      />

      <PageBody>
        <div className={layout.page}>
          <StatStrip stats={stats} />
          <div className={layout.columns}>
            {byMonth.map((group, month) => {
              const isCurrent = year === thisYear && month === new Date().getMonth();
              return (
                <div key={group.label} className={`${layout.card} ${classes.monthCard}`} data-current={isCurrent || undefined}>
                  <div className={classes.monthHead}>
                    <Text fw={700}>{group.label}</Text>
                    {isCurrent && (
                      <Badge size="xs" variant="filled" radius="sm">
                        This month
                      </Badge>
                    )}
                    <Text size="xs" c="dimmed" ml="auto">
                      {group.items.length === 0 ? 'None' : `${group.items.length} holiday${group.items.length === 1 ? '' : 's'}`}
                    </Text>
                  </div>
                  {group.items.length > 0 && (
                    <div>
                      {group.items.map((holiday) => {
                        const date = parseKey(holiday.date);
                        const type = holidayType(holiday.type);
                        const content = (
                          <>
                            <div className={classes.dateBox} style={{ '--type-color': `var(--mantine-color-${holiday.active === false ? 'gray' : type.color}-6)` }}>
                              <span className={classes.dateDay}>{date.getDate()}</span>
                              <span className={classes.dateWeekday}>{date.toLocaleDateString(undefined, { weekday: 'short' })}</span>
                            </div>
                            <div className={classes.name}>
                              <Text size="sm" fw={500}>
                                {holiday.name}
                              </Text>
                              <Text size="xs" c="dimmed">
                                {type.short}
                                {holiday.repeatsYearly === false ? ` · ${year} only` : ''}
                                {holiday.active === false && ' · Off'}
                              </Text>
                            </div>
                          </>
                        );
                        return canOpen ? (
                          <button
                            key={holiday.id}
                            type="button"
                            className={classes.row}
                            data-inactive={holiday.active === false || undefined}
                            onClick={() => setEditing(holiday)}
                          >
                            {content}
                          </button>
                        ) : (
                          <div key={holiday.id} className={classes.row} data-inactive={holiday.active === false || undefined}>
                            {content}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </PageBody>

      <HolidayDialog
        editing={editing}
        defaultYear={year}
        canEdit={editing === 'new' ? can.add : can.edit}
        canDelete={editing !== 'new' && can.delete}
        onClose={() => setEditing(null)}
      />
    </PageCard>
  );
}

/** Add (`editing` = 'new') or edit a holiday; Delete sits at the top right, confirmed first. */
function HolidayDialog({ editing, defaultYear, canEdit, canDelete, onClose }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const remove = useAsyncAction();
  const isNew = editing === 'new';

  const handleDelete = async () => {
    setConfirmingDelete(false);
    const failure = await remove.run(() => deleteHoliday(editing.id));
    if (!failure) {
      onClose();
      notify.success(`${editing.name} deleted`);
    }
  };

  return (
    <>
      <Modal
        opened={editing !== null}
        onClose={onClose}
        title={
          <Group justify="space-between" wrap="nowrap" gap="sm">
            <Text fw={600}>{isNew ? 'Add holiday' : canEdit ? 'Edit holiday' : 'Holiday'}</Text>
            {canDelete && (
              <Button variant="light" color="red" size="compact-sm" loading={remove.pending} onClick={() => setConfirmingDelete(true)}>
                Delete
              </Button>
            )}
          </Group>
        }
        styles={{ title: { flex: 1, marginRight: 8 } }}
        centered
        radius="lg"
      >
        {remove.error && (
          <Alert color={STATUS_COLORS.danger} variant="light" radius="md" mb="md" role="alert">
            Unable to delete: {getErrorMessage(remove.error)}
          </Alert>
        )}
        {/* Mounted only while open, so each opening starts fresh. */}
        {editing !== null && (
          <HolidayForm
            key={isNew ? 'new' : editing.id}
            holiday={isNew ? null : editing}
            defaultYear={defaultYear}
            readOnly={!canEdit}
            onClose={onClose}
          />
        )}
      </Modal>
      <ConfirmDeleteModal
        opened={confirmingDelete}
        title={`Delete ${editing && editing !== 'new' ? editing.name : 'this holiday'}?`}
        description={
          editing && editing !== 'new' && editing.repeatsYearly !== false
            ? "It repeats every year, so it goes from every year. This can't be undone — to hide it instead, switch it off."
            : undefined
        }
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={handleDelete}
      />
    </>
  );
}

function HolidayForm({ holiday, defaultYear, readOnly, onClose }) {
  const thisYear = new Date().getFullYear();
  const [name, setName] = useState(holiday?.name ?? '');
  // A new holiday starts in the year being looked at (on today's date when that's this year).
  const [date, setDate] = useState(holiday?.date ?? (defaultYear === thisYear ? todayKey() : `${defaultYear}-01-01`));
  const [type, setType] = useState(holiday?.type ?? 'regular');
  const [repeatsYearly, setRepeatsYearly] = useState(holiday?.repeatsYearly ?? true);
  const [active, setActive] = useState(holiday?.active ?? true);
  const [errors, setErrors] = useState({});
  const save = useAsyncAction();
  const fieldErrors = { ...getFieldErrors(save.error), ...errors };

  const submit = async (event) => {
    event.preventDefault();
    const found = {};
    if (!name.trim()) found.name = 'Enter the holiday’s name.';
    if (!date) found.date = 'Choose the date.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const input = { name: name.trim(), date, type, repeatsYearly, active };
    const failure = await save.run(() => (holiday ? updateHoliday(holiday.id, input) : createHoliday(input)));
    if (!failure) {
      onClose();
      notify.success(`${input.name} ${holiday ? 'saved' : 'added'}`);
    }
  };

  return (
    <form onSubmit={submit} noValidate>
      <Stack gap="md">
        {/* Read-only (no Edit privilege) disables the fields together; the buttons stay usable. */}
        <fieldset disabled={readOnly} className={classes.fieldset}>
          <TextInput
            label="Name"
            placeholder="e.g. Hospital Foundation Day"
            variant="filled"
            required
            maxLength={120}
            data-autofocus
            value={name}
            error={fieldErrors.name}
            onChange={(e) => setName(e.currentTarget.value)}
          />
          <TextInput
            label="Date"
            description={repeatsYearly ? 'Its month and day, every year.' : undefined}
            type="date"
            variant="filled"
            required
            value={date}
            error={fieldErrors.date}
            onChange={(e) => setDate(e.currentTarget.value)}
          />
          <Switch
            label="Repeats every year"
            description="Off for a holiday whose date changes from year to year (e.g. Holy Week): enter it for each year."
            checked={repeatsYearly}
            onChange={(e) => setRepeatsYearly(e.currentTarget.checked)}
          />
          <Radio.Group label="Type" required value={type} onChange={setType} error={fieldErrors.type}>
            <Stack gap={8} mt={6}>
              {HOLIDAY_TYPES.map((option) => (
                <Radio
                  key={option.value}
                  value={option.value}
                  color={option.color}
                  label={option.label}
                />
              ))}
            </Stack>
          </Radio.Group>
          <Switch
            label="Active"
            description="Off hides it from Home's calendar without deleting it."
            checked={active}
            onChange={(e) => setActive(e.currentTarget.checked)}
          />
        </fieldset>

        {save.error && Object.keys(getFieldErrors(save.error)).length === 0 && (
          <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
            {getErrorMessage(save.error)}
          </Alert>
        )}

        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            {readOnly ? 'Close' : 'Cancel'}
          </Button>
          {!readOnly && (
            <Button type="submit" loading={save.pending}>
              {holiday ? 'Save changes' : 'Add holiday'}
            </Button>
          )}
        </Group>
      </Stack>
    </form>
  );
}
