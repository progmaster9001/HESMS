import { useState } from 'react';
import { Button, Checkbox, Group, ScrollArea, Stack, Text, TextInput } from '@mantine/core';
import Modal from '../components/Modal';
import ShiftBadge from '../ShiftCodeManager/ShiftBadge';
import { formatRange } from '../ShiftCodeManager/shiftCodeUtils';
import classes from './EmployeeForm.module.css';

/**
 * Which shift codes this employee can be given in a schedule — their row there offers only these.
 * A checklist of every shift code (searchable, with Select all / Clear); "Done" hands the ticked ids
 * back to the employee form (`onApply`), which saves them with the rest of the employee.
 *
 *   <EmployeeShiftsDialog opened={…} shiftCodes={allCodes} value={draft.shiftCodeIds} onApply={…} onClose={…} />
 */
export default function EmployeeShiftsDialog({ opened, shiftCodes, value, onApply, onClose }) {
  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={600}>Shifts</Text>} centered radius="lg" size="lg">
      {/* Mounted only while open, so each opening starts from the form's current list. */}
      {opened && <ShiftsChecklist shiftCodes={shiftCodes} value={value} onApply={onApply} onClose={onClose} />}
    </Modal>
  );
}

function ShiftsChecklist({ shiftCodes, value, onApply, onClose }) {
  const [picked, setPicked] = useState(() => new Set(value ?? []));
  const [query, setQuery] = useState('');

  const needle = query.trim().toLowerCase();
  const shown = needle
    ? shiftCodes.filter((s) => `${s.code} ${s.name} ${s.ranges.map(formatRange).join(' ')}`.toLowerCase().includes(needle))
    : shiftCodes;

  const toggle = (id) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const setAll = (on) =>
    setPicked((current) => {
      const next = new Set(current);
      shown.forEach((s) => (on ? next.add(s.id) : next.delete(s.id)));
      return next;
    });

  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        The shift codes this employee can be given in a schedule. Their row there offers only these.
      </Text>
      <Group gap="xs" wrap="nowrap">
        <TextInput
          aria-label="Search shift codes"
          placeholder="Search code, name or time"
          variant="filled"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          style={{ flex: 1 }}
        />
        <Button variant="subtle" size="compact-sm" onClick={() => setAll(true)}>
          Select all
        </Button>
        <Button variant="subtle" color="gray" size="compact-sm" onClick={() => setAll(false)}>
          Clear
        </Button>
      </Group>

      <ScrollArea.Autosize mah="55dvh" type="auto" offsetScrollbars>
        {shown.length === 0 ? (
          <Text size="sm" c="dimmed" py="md" ta="center">
            {shiftCodes.length === 0 ? 'No shift codes yet. Add them on the Shift Codes page.' : 'No shift codes match.'}
          </Text>
        ) : (
          <div className={classes.shiftChecklist}>
            {shown.map((shift) => {
              const times = shift.ranges.map(formatRange).join(' / ');
              return (
                <label key={shift.id} className={classes.shiftOption}>
                  <Checkbox checked={picked.has(shift.id)} onChange={() => toggle(shift.id)} aria-label={`${shift.code} – ${shift.name}`} />
                  <ShiftBadge code={shift.code} background={shift.background} color={shift.color} />
                  <span className={classes.shiftOptionText}>
                    <span className={classes.shiftOptionName}>{shift.name}</span>
                    {times && <span className={classes.shiftOptionTime}>{times}</span>}
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </ScrollArea.Autosize>

      <Group justify="space-between" gap="xs">
        <Text size="xs" c="dimmed">
          {picked.size} of {shiftCodes.length} selected
        </Text>
        <Group gap="xs">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              // In the shift codes' own order, and only codes that still exist.
              onApply(shiftCodes.filter((s) => picked.has(s.id)).map((s) => s.id));
              onClose();
            }}
          >
            Done
          </Button>
        </Group>
      </Group>
    </Stack>
  );
}
