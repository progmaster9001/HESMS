import { Anchor, Badge, Button, Group, Switch, Text, Title } from '@mantine/core';
import { formatRange } from '../ShiftCodeManager/shiftCodeUtils';
import classes from './ScheduleTable.module.css';

const PrinterIcon = (props) => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
       strokeLinecap="round" strokeLinejoin="round" aria-hidden {...props}>
    <path d="M6 9V2h12v7" />
    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
    <path d="M6 14h12v8H6z" />
  </svg>
);

/**
 * Department, year, month and period are all fixed once you land here (set by the schedule
 * browser) — there's nothing to pick in this toolbar anymore, just the current schedule's
 * name/range plus its actions.
 */
export default function ScheduleToolbar({
  department,
  scheduleName,
  rangeLabel,
  employeeCount,
  isConfigured,
  isSaved,
  isSaving = false,
  isDirty = false,
  locked,
  canEdit = true,
  canDelete = true,
  onClearShifts,
  onDiscard,
  onSave,
  onDelete,
  onPrint,
  onBack,
  hasNotes = false,
  onEditEmployees,
  onEditSignatories,
  onEditNotes,
  showPositions = true,
  onShowPositionsChange,
  onRefreshRows,
  legend = [],
  ref,
}) {
  return (
    <div ref={ref} className={classes.toolbar}>
      <div className={classes.toolbarTop}>
        {onBack && (
          <Anchor component="button" type="button" size="sm" c="dimmed" onClick={onBack} className={classes.backLink}>
            ← Back<span className={classes.longLabel}> to schedules</span>
          </Anchor>
        )}

        {/* Delete and Discard changes sit to the left of Save, and Save is the right-most button on the
            page. On a phone the labels shorten (see .longLabel) so the row fits the screen; if it
            still doesn't, it wraps rather than widening the page (which makes phones zoom out). */}
        <Group gap="sm" className={classes.mainActions}>
          {canDelete && (
            <Button
              variant="outline"
              color="red"
              onClick={onDelete}
              disabled={!isConfigured || locked}
              title={locked ? 'This month is locked' : undefined}
            >
              Delete
            </Button>
          )}
          {canEdit && (
            <Button
              variant="default"
              onClick={onDiscard}
              disabled={!isConfigured || !isDirty || isSaving || locked}
              title={
                locked ? 'This month is locked' : !isDirty ? 'No unsaved changes to discard' : 'Revert to the last saved shifts'
              }
            >
              <span>
                Discard<span className={classes.longLabel}> changes</span>
              </span>
            </Button>
          )}
          {canEdit && (
            <Button
              onClick={onSave}
              loading={isSaving}
              disabled={!isConfigured || isSaved || locked}
              title={locked ? 'This month is locked' : undefined}
            >
              Save
            </Button>
          )}
        </Group>
      </div>

      <div className={classes.toolbarBottom}>
        <div>
          <Group gap="sm" align="center">
            <Title order={2} className={classes.title}>
              {scheduleName || department?.name || 'No department selected'}
            </Title>
            {isConfigured && (
              <Badge variant="light" color="gray" size="md" radius="sm" tt="none">
                {employeeCount} {employeeCount === 1 ? 'employee' : 'employees'}
              </Badge>
            )}
            {isDirty && (
              <Badge variant="light" color="orange" size="md" radius="sm" tt="none" role="status">
                Pending save
              </Badge>
            )}
          </Group>
          <Text size="sm" c="dimmed" mt={2}>
            {scheduleName && department ? `${department.name} · ` : ''}
            {rangeLabel}
          </Text>
        </div>

        <Group gap="sm" align="center">
          {canEdit && (
            <Button
              variant="subtle"
              color="gray"
              onClick={onClearShifts}
              disabled={!isConfigured || locked}
              title={locked ? 'This month is locked' : undefined}
            >
              Clear shown shifts
            </Button>
          )}
          {/* Who's on it: a change waits for Save, like the shifts. */}
          {canEdit && onEditEmployees && (
            <Button
              variant="default"
              onClick={onEditEmployees}
              disabled={!isConfigured || locked}
              title={locked ? 'This month is locked' : 'Add or take off employees'}
            >
              Employees
            </Button>
          )}
          {/* Signatories and notes are part of the printout; like the shifts, a locked month can't change them. */}
          {canEdit && onEditSignatories && (
            <Button
              variant="default"
              onClick={onEditSignatories}
              disabled={!isConfigured || locked}
              title={locked ? 'This month is locked' : 'Who signs the printed schedule'}
            >
              Signatories
            </Button>
          )}
          {canEdit && onEditNotes && (
            <Button
              variant="default"
              onClick={onEditNotes}
              disabled={!isConfigured || locked}
              title={locked ? 'This month is locked' : 'Notes printed under the schedule'}
            >
              {hasNotes ? 'Edit notes' : 'Add notes'}
            </Button>
          )}
          {/* Admins only: take every row's ID, name and position again (waits for Save). */}
          {onRefreshRows && (
            <Button
              variant="default"
              onClick={onRefreshRows}
              disabled={!isConfigured || locked}
              title={locked ? 'This month is locked' : "Take every employee's ID, name and position again from their records"}
            >
              Update names &amp; positions
            </Button>
          )}
          {/* This schedule's own choice of printing each employee's position (Print Settings' is the default). */}
          {onShowPositionsChange && (
            <Switch
              label="Positions on printout"
              checked={showPositions}
              disabled={!canEdit || !isConfigured || locked}
              onChange={(e) => onShowPositionsChange(e.currentTarget.checked)}
            />
          )}
          <Button
            variant="default"
            leftSection={<PrinterIcon />}
            onClick={onPrint}
            disabled={!isConfigured || !isSaved}
            title={isConfigured && !isSaved ? 'Save this schedule before printing' : undefined}
          >
            Print
          </Button>
        </Group>
      </div>

      {/* The shift codes this schedule uses, with their times. */}
      {legend.length > 0 && (
        <div className={classes.legend} aria-label="Shift codes used">
          {legend.map((shift) => (
            <span key={shift.code} className={classes.legendItem}>
              <span className={classes.legendCode} style={{ backgroundColor: shift.background, color: shift.color }}>
                {shift.code}
              </span>
              <span className={classes.legendText}>
                {shift.name}
                {shift.ranges?.length > 0 && <span className={classes.legendTime}> · {shift.ranges.map(formatRange).join(' / ')}</span>}
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
