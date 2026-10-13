import { useState } from 'react';
import { Button, Checkbox, Group, ScrollArea, Stack, Text, TextInput } from '@mantine/core';
import Modal from '../components/Modal';
import ShiftBadge from '../ShiftCodeManager/ShiftBadge';
import { formatRange, shiftCodeDepartment } from '../ShiftCodeManager/shiftCodeUtils';
import classes from './EmployeeForm.module.css';

/**
 * Which shift codes this employee can be given in a schedule — their row there offers only these —
 * and, for codes with several time ranges, which of those times they work (one or more; attendance
 * is checked against them). A checklist of every shift code (searchable, with Select all / Clear);
 * "Done" hands both lists back to the employee form (`onApply`), which saves them with the employee.
 * Codes for their department (Shift Codes' "Departments"; `departmentId` is the one on the form
 * now, a main department covering its sub-departments) are ticked and locked: everyone there has them,
 * with all their times. Whatever this employee had stored for one is kept as it was, so it comes
 * back if the code stops being for their department.
 *
 *   <EmployeeShiftsDialog opened={…} shiftCodes={allCodes} departmentId={draft.departmentId} departments={departments}
 *     value={{ shiftCodeIds: draft.shiftCodeIds, shiftRanges: draft.shiftRanges }}
 *     onApply={({ shiftCodeIds, shiftRanges }) => …} onClose={…} />
 */
export default function EmployeeShiftsDialog({ opened, shiftCodes, departmentId, departments = [], value, onApply, onClose }) {
  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={600}>Shifts</Text>} centered radius="lg" size="lg">
      {/* Mounted only while open, so each opening starts from the form's current lists. */}
      {opened && (
        <ShiftsChecklist shiftCodes={shiftCodes} departmentId={departmentId} departments={departments} value={value} onApply={onApply} onClose={onClose} />
      )}
    </Modal>
  );
}

const rangeKey = (shiftCodeId, rangeId) => `${shiftCodeId}|${rangeId}`;
const allRangeKeys = (shift) => shift.ranges.map((r) => rangeKey(shift.id, r.id));

function ShiftsChecklist({ shiftCodes, departmentId, departments, value, onApply, onClose }) {
  // The department a code is for that covers this employee, if any: such a code is theirs already.
  const forDepartment = (shift) => shiftCodeDepartment(shift, departmentId, departments);
  const [picked, setPicked] = useState(() => new Set(value?.shiftCodeIds ?? []));
  // Ticked times, as "codeId|rangeId". A ticked code with times always has at least one ticked
  // (a code it was given before it had times, or the times it had were all removed: all of them).
  const [pickedRanges, setPickedRanges] = useState(() => {
    const keys = new Set((value?.shiftRanges ?? []).map((r) => rangeKey(r.shiftCodeId, r.rangeId)));
    for (const shift of shiftCodes) {
      if (picked.has(shift.id) && !allRangeKeys(shift).some((k) => keys.has(k))) allRangeKeys(shift).forEach((k) => keys.add(k));
    }
    return keys;
  });
  const [query, setQuery] = useState('');

  const needle = query.trim().toLowerCase();
  const shown = needle
    ? shiftCodes.filter((s) => `${s.code} ${s.name} ${s.ranges.map(formatRange).join(' ')}`.toLowerCase().includes(needle))
    : shiftCodes;

  // Codes and their times move together: a code goes on with all its times, off with none. Codes
  // for their department aren't picked here.
  const setCodes = (all, on) => {
    const shifts = all.filter((s) => !forDepartment(s));
    setPicked((current) => {
      const next = new Set(current);
      shifts.forEach((s) => (on ? next.add(s.id) : next.delete(s.id)));
      return next;
    });
    setPickedRanges((current) => {
      const next = new Set(current);
      shifts.forEach((s) => allRangeKeys(s).forEach((k) => (on ? next.add(k) : next.delete(k))));
      return next;
    });
  };
  // One time: ticking it ticks its code; unticking the last one unticks the code.
  const toggleRange = (shift, rangeId) => {
    const key = rangeKey(shift.id, rangeId);
    const next = new Set(pickedRanges);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setPickedRanges(next);
    const anyLeft = allRangeKeys(shift).some((k) => next.has(k));
    setPicked((current) => {
      const codes = new Set(current);
      if (anyLeft) codes.add(shift.id);
      else codes.delete(shift.id);
      return codes;
    });
  };

  const apply = () => {
    // In the shift codes' own order, and only codes and times that still exist.
    const codes = shiftCodes.filter((s) => picked.has(s.id));
    onApply({
      shiftCodeIds: codes.map((s) => s.id),
      shiftRanges: codes.flatMap((s) =>
        s.ranges.filter((r) => pickedRanges.has(rangeKey(s.id, r.id))).map((r) => ({ shiftCodeId: s.id, rangeId: r.id }))
      ),
    });
    onClose();
  };

  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        The shift codes this employee can be given in a schedule. Their row there offers only these. For a code with
        several times, tick the ones they work.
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
        <Button variant="subtle" size="compact-sm" onClick={() => setCodes(shown, true)}>
          Select all
        </Button>
        <Button variant="subtle" color="gray" size="compact-sm" onClick={() => setCodes(shown, false)}>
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
              const department = forDepartment(shift);
              const forAll = Boolean(department);
              const severalTimes = !forAll && shift.ranges.length > 1;
              const times = severalTimes ? '' : shift.ranges.map(formatRange).join(' / ');
              return (
                <div key={shift.id} className={classes.shiftOption}>
                  <label className={classes.shiftOptionHead}>
                    <Checkbox
                      checked={forAll || picked.has(shift.id)}
                      disabled={forAll}
                      onChange={() => setCodes([shift], !picked.has(shift.id))}
                      aria-label={`${shift.code} – ${shift.name}`}
                    />
                    <ShiftBadge code={shift.code} background={shift.background} color={shift.color} />
                    <span className={classes.shiftOptionText}>
                      <span className={classes.shiftOptionName}>{shift.name}</span>
                      {(times || forAll) && (
                        <span className={classes.shiftOptionTime}>{[times, forAll && `For ${department.name || 'their department'}`].filter(Boolean).join(' · ')}</span>
                      )}
                    </span>
                  </label>
                  {severalTimes && (
                    <div className={classes.shiftRangeList}>
                      {shift.ranges.map((range) => (
                        <Checkbox
                          key={range.id}
                          size="xs"
                          label={formatRange(range)}
                          checked={pickedRanges.has(rangeKey(shift.id, range.id))}
                          onChange={() => toggleRange(shift, range.id)}
                          aria-label={`${shift.code} ${formatRange(range)}`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </ScrollArea.Autosize>

      <Group justify="space-between" gap="xs">
        <Text size="xs" c="dimmed">
          {shiftCodes.filter((s) => forDepartment(s) || picked.has(s.id)).length} of {shiftCodes.length} selected
        </Text>
        <Group gap="xs">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={apply}>Done</Button>
        </Group>
      </Group>
    </Stack>
  );
}
