import { Checkbox, Paper, ScrollArea, Stack, Text } from '@mantine/core';

/**
 * Tick the departments a user is limited to, laid out as the hierarchy: each main department with
 * its sub-departments indented underneath. Ticking a main department covers all of its
 * sub-departments (they show as ticked and can't be changed separately); to limit someone to just
 * part of a department, tick its sub-departments one by one instead. `value` is the array of ticked
 * department ids.
 *
 *   <DepartmentChecklist departments={departments} value={ids} onChange={setIds} error={message} />
 */
export default function DepartmentChecklist({ departments, value, onChange, error }) {
  const mainDepartments = departments.filter((d) => !d.parentId);
  const subsOf = (id) => departments.filter((d) => d.parentId === id);

  const toggle = (department, checked) => {
    if (!checked) {
      onChange(value.filter((id) => id !== department.id));
      return;
    }
    // A main department covers its subs, so any separately-ticked sub is now redundant.
    const subIds = subsOf(department.id).map((s) => s.id);
    onChange([...value.filter((id) => !subIds.includes(id)), department.id]);
  };

  if (departments.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        There are no departments yet.
      </Text>
    );
  }

  return (
    <div>
      <Paper withBorder radius="md" p="xs">
        <ScrollArea.Autosize mah={220} type="auto" offsetScrollbars>
          <Stack gap={6} role="group" aria-label="Departments">
            {mainDepartments.map((main) => {
              const subs = subsOf(main.id);
              const mainChecked = value.includes(main.id);
              return (
                <div key={main.id}>
                  <Checkbox
                    checked={mainChecked}
                    onChange={(e) => toggle(main, e.currentTarget.checked)}
                    label={
                      <>
                        <b>{main.name}</b>
                        {subs.length > 0 && (
                          <Text component="span" size="xs" c="dimmed">
                            {' '}
                            · includes its sub-departments
                          </Text>
                        )}
                      </>
                    }
                  />
                  {subs.length > 0 && (
                    <Stack gap={4} mt={4} ml={26}>
                      {subs.map((sub) => (
                        <Checkbox
                          key={sub.id}
                          size="sm"
                          label={sub.name}
                          checked={mainChecked || value.includes(sub.id)}
                          disabled={mainChecked}
                          onChange={(e) => toggle(sub, e.currentTarget.checked)}
                        />
                      ))}
                    </Stack>
                  )}
                </div>
              );
            })}
          </Stack>
        </ScrollArea.Autosize>
      </Paper>
      {error && (
        <Text size="xs" c="red" mt={4}>
          {error}
        </Text>
      )}
    </div>
  );
}
