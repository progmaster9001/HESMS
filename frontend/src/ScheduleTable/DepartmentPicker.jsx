import { Badge, Checkbox, ScrollArea, Text, UnstyledButton } from '@mantine/core';
import { departmentScopeIds } from './scheduleUtils';
import classes from './CreateScheduleForm.module.css';

/**
 * A checklist tree instead of a dropdown, so the hierarchy is visible at a glance rather than
 * hidden behind a click: each main department is a bold, full-width row (tagged "Whole
 * department" when it has sub-departments, since ticking it covers their staff too), with its
 * sub-departments nested underneath on a connecting rail, smaller and dimmer. Each row shows how
 * many schedulable employees it covers — a main department's count includes its sub-departments'.
 * `employees` here is already filtered to schedulable ones.
 *
 * `value` is the ids picked: [] (none), one department (a main one = the whole department), or
 * several sub-departments of one main department. Ticking a main department ticks all its
 * sub-departments; unticking one of them then leaves the others. Ticking every sub-department is
 * the whole department again, and one from another department starts over with it.
 */
export default function DepartmentPicker({ departments, employees, value, onChange, selectableIds = null }) {
  const mainDepartments = departments.filter((d) => !d.parentId);
  const subsOf = (id) => departments.filter((d) => d.parentId === id);
  const countIn = (id) => {
    const scope = departmentScopeIds(departments, id);
    return employees.filter((e) => scope.includes(e.departmentId)).length;
  };
  // `selectableIds` (a Set, or null for "everything") limits what can be picked — used for users limited
  // to certain departments; rows outside it (e.g. a parent shown only for context) are dimmed and inert.
  const selectable = (id) => !selectableIds || selectableIds.has(id);

  const toggleMain = (main) => onChange(value.length === 1 && value[0] === main.id ? [] : [main.id]);

  const toggleSub = (sub) => {
    const siblings = subsOf(sub.parentId).filter((d) => selectable(d.id)).map((d) => d.id);
    let next;
    if (value.includes(sub.parentId)) next = siblings.filter((id) => id !== sub.id);
    else if (value.includes(sub.id)) next = value.filter((id) => id !== sub.id);
    else if (value.every((id) => siblings.includes(id))) next = siblings.filter((id) => id === sub.id || value.includes(id));
    else next = [sub.id];
    const allSubs = subsOf(sub.parentId).length;
    onChange(next.length === allSubs && allSubs > 1 && selectable(sub.parentId) ? [sub.parentId] : next);
  };

  const renderRow = (department, { isSub, hasSubs, checked, indeterminate = false }) => {
    const disabled = !selectable(department.id);
    return (
      <UnstyledButton
        key={department.id}
        role="checkbox"
        aria-checked={indeterminate ? 'mixed' : checked}
        aria-disabled={disabled || undefined}
        data-disabled={disabled || undefined}
        className={isSub ? classes.deptRowSub : classes.deptRowMain}
        data-selected={checked || undefined}
        onClick={() => {
          if (disabled) return;
          if (isSub) toggleSub(department);
          else toggleMain(department);
        }}
      >
        <Checkbox.Indicator size="xs" radius="sm" checked={checked} indeterminate={indeterminate} disabled={disabled} />
        <Text size="sm" fw={isSub ? 500 : 700} c={isSub ? 'dimmed' : undefined} truncate>
          {department.name}
        </Text>
        {hasSubs && (
          <Badge variant="light" color="teal" size="xs" radius="sm" tt="none">
            Whole department
          </Badge>
        )}
        <Text size="xs" c="dimmed" ml="auto">
          {countIn(department.id)}
        </Text>
      </UnstyledButton>
    );
  };

  return (
    // Scrolls past 260px — or, beside the employee list on a wide screen, past the column's height
    // (--dept-tree-max, set in CreateScheduleForm.module.css).
    <ScrollArea.Autosize mah="var(--dept-tree-max, 260px)" mt={4} offsetScrollbars type="auto" className={classes.deptScroll}>
      <div role="group" aria-label="Department" className={classes.deptTree}>
        {mainDepartments.map((main) => {
          const subs = subsOf(main.id);
          const whole = value.includes(main.id);
          const someSubs = !whole && subs.some((sub) => value.includes(sub.id));
          return (
            <div key={main.id} className={classes.deptGroup}>
              {renderRow(main, { isSub: false, hasSubs: subs.length > 0, checked: whole, indeterminate: someSubs })}
              {subs.length > 0 && (
                <div className={classes.deptSubList}>
                  {subs.map((sub) => renderRow(sub, { isSub: true, hasSubs: false, checked: whole || value.includes(sub.id) }))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </ScrollArea.Autosize>
  );
}
