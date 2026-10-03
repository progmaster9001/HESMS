import { Badge, ScrollArea, Text, UnstyledButton } from '@mantine/core';
import { departmentScopeIds } from './scheduleUtils';
import classes from './CreateScheduleForm.module.css';

/**
 * A selectable tree instead of a dropdown, so the hierarchy is visible at a glance rather than
 * hidden behind a click: each main department is a bold, full-width row (tagged "Whole
 * department" when it has sub-departments, since picking it covers their staff too), with its
 * sub-departments nested underneath on a connecting rail, smaller and dimmer. Every row is one
 * radio option and shows how many schedulable employees it covers — a main department's count
 * includes its sub-departments'. `employees` here is already filtered to schedulable ones.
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
  const renderRow = (department, { isSub, hasSubs }) => (
    <UnstyledButton
      key={department.id}
      role="radio"
      aria-checked={value === department.id}
      aria-disabled={(selectableIds && !selectableIds.has(department.id)) || undefined}
      data-disabled={(selectableIds && !selectableIds.has(department.id)) || undefined}
      className={isSub ? classes.deptRowSub : classes.deptRowMain}
      data-selected={value === department.id || undefined}
      onClick={() => {
        if (selectableIds && !selectableIds.has(department.id)) return;
        onChange(department.id);
      }}
    >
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

  return (
    <ScrollArea.Autosize mah={260} mt={4} offsetScrollbars type="auto">
      <div role="radiogroup" aria-label="Department" className={classes.deptTree}>
        {mainDepartments.map((main) => {
          const subs = subsOf(main.id);
          return (
            <div key={main.id} className={classes.deptGroup}>
              {renderRow(main, { isSub: false, hasSubs: subs.length > 0 })}
              {subs.length > 0 && (
                <div className={classes.deptSubList}>{subs.map((sub) => renderRow(sub, { isSub: true, hasSubs: false }))}</div>
              )}
            </div>
          );
        })}
      </div>
    </ScrollArea.Autosize>
  );
}
