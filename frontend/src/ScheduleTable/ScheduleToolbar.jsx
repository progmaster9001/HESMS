import { ActionIcon, Badge, Button, Divider, Indicator, Text, Title, Tooltip } from '@mantine/core';
import { formatRange } from '../ShiftCodeManager/shiftCodeUtils';
import {
  ArrowLeftIcon,
  BriefcaseIcon,
  EraserIcon,
  NoteIcon,
  PrinterIcon,
  RefreshIcon,
  SignatureIcon,
  TrashIcon,
  UndoIcon,
  UsersIcon,
} from '../ShiftCodeManager/Icons';
import classes from './ScheduleTable.module.css';

const LOCKED = 'This month is locked';

/**
 * An icon-only action with its name in a tooltip (and as its accessible name). Disabled ones still
 * show their tooltip — saying why, when `reason` is given — so they're marked disabled rather than
 * made unclickable (Mantine's `disabled` would swallow the hover).
 */
function IconAction({ label, reason, icon, onClick, disabled = false, color = 'gray', active, dot = false }) {
  const button = (
    <ActionIcon
      variant={active ? 'light' : 'default'}
      color={active ? undefined : color}
      size="lg"
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      aria-disabled={disabled || undefined}
      data-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className={classes.iconAction}
    >
      {icon}
    </ActionIcon>
  );
  return (
    <Tooltip
      label={disabled && reason ? reason : label}
      multiline
      maw={320}
      withArrow
      openDelay={150}
      styles={{ tooltip: { whiteSpace: 'pre-line' } }}
    >
      {dot ? (
        <Indicator size={8} offset={4} color="teal" withBorder>
          {button}
        </Indicator>
      ) : (
        button
      )}
    </Tooltip>
  );
}

/**
 * The schedule page's toolbar, in two rows. The first: Back, the schedule's name and details at the
 * left, its actions at the right — the occasional ones as icons (named in their tooltips), then
 * Print, Delete, Discard changes and, last, Save. The second: the legend of the shift codes it uses.
 * Department, year, month and period are fixed once you land here (set by the schedule browser).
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
  notes = '',
  onEditEmployees,
  onEditSignatories,
  onEditNotes,
  showPositions = true,
  onShowPositionsChange,
  onRefreshRows,
  legend = [],
  ref,
}) {
  const off = !isConfigured || locked; // nothing to change, or a locked month
  const reason = locked ? LOCKED : undefined;

  return (
    <div ref={ref} className={classes.toolbar}>
      <div className={classes.toolbarMain}>
        <div className={classes.heading}>
          {onBack && (
            <Tooltip label="Back to schedules" withArrow openDelay={150}>
              <ActionIcon variant="default" size="lg" aria-label="Back to schedules" onClick={onBack}>
                <ArrowLeftIcon />
              </ActionIcon>
            </Tooltip>
          )}
          <div className={classes.headingText}>
            <div className={classes.titleRow}>
              <Title order={2} className={classes.title}>
                {scheduleName || department?.name || 'No department selected'}
              </Title>
              {isConfigured && (
                <Badge variant="light" color="gray" size="md" radius="sm" tt="none" className={classes.titleBadge}>
                  {employeeCount} {employeeCount === 1 ? 'employee' : 'employees'}
                </Badge>
              )}
              {isDirty && (
                <Badge variant="light" color="orange" size="md" radius="sm" tt="none" role="status" className={classes.titleBadge}>
                  Pending save
                </Badge>
              )}
            </div>
            <Text size="sm" c="dimmed" className={classes.subtitle}>
              {scheduleName && department ? `${department.name} · ` : ''}
              {rangeLabel}
            </Text>
          </div>
        </div>

        <div className={classes.actions}>
          {canEdit && (
            <div className={classes.actionGroup}>
              <IconAction label="Clear shown shifts" reason={reason} icon={<EraserIcon />} onClick={onClearShifts} disabled={off} />
              {/* Who's on it: a change waits for Save, like the shifts. */}
              {onEditEmployees && (
                <IconAction label="Employees — add or take off" reason={reason} icon={<UsersIcon />} onClick={onEditEmployees} disabled={off} />
              )}
              {/* Signatories and notes are part of the printout; like the shifts, a locked month can't change them. */}
              {onEditSignatories && (
                <IconAction label="Signatories — who signs the printout" reason={reason} icon={<SignatureIcon />} onClick={onEditSignatories} disabled={off} />
              )}
              {onEditNotes && (
                <IconAction
                  label={notes ? `Notes (printed at the top right) — click to edit:\n${notes}` : 'Add notes (printed at the top right)'}
                  reason={notes ? `${LOCKED}. Notes:\n${notes}` : reason}
                  icon={<NoteIcon />}
                  onClick={onEditNotes}
                  disabled={off}
                  dot={Boolean(notes)}
                />
              )}
              {/* Admins only: take every row's ID, name and position again (waits for Save). */}
              {onRefreshRows && (
                <IconAction
                  label="Update names & positions from the employees' records"
                  reason={reason}
                  icon={<RefreshIcon />}
                  onClick={onRefreshRows}
                  disabled={off}
                />
              )}
            </div>
          )}
          {/* This schedule's own choice of printing each employee's position (Print Settings' is the default). */}
          {onShowPositionsChange && (
            <IconAction
              label={showPositions ? 'Positions on the printout: shown (click to hide)' : 'Positions on the printout: hidden (click to show)'}
              reason={reason}
              icon={<BriefcaseIcon />}
              onClick={() => onShowPositionsChange(!showPositions)}
              disabled={!canEdit || off}
              active={showPositions}
            />
          )}
          <IconAction
            label="Print"
            reason={isConfigured && !isSaved ? 'Save this schedule before printing' : undefined}
            icon={<PrinterIcon />}
            onClick={onPrint}
            disabled={!isConfigured || !isSaved}
          />

          {(canDelete || canEdit) && <Divider orientation="vertical" className={classes.actionDivider} />}

          {/* Delete and Discard changes sit to the left of Save, the right-most button on the page. */}
          {canDelete && (
            <IconAction label="Delete this schedule" reason={reason} icon={<TrashIcon />} color="red" onClick={onDelete} disabled={off} />
          )}
          {canEdit && (
            <IconAction
              label="Discard changes — back to the last saved shifts"
              reason={locked ? LOCKED : 'No unsaved changes to discard'}
              icon={<UndoIcon />}
              onClick={onDiscard}
              disabled={off || !isDirty || isSaving}
            />
          )}
          {canEdit && (
            <Button
              onClick={onSave}
              loading={isSaving}
              disabled={!isConfigured || isSaved || locked}
              title={locked ? LOCKED : undefined}
            >
              Save
            </Button>
          )}
        </div>
      </div>

      {/* The shift codes this schedule uses, with their times: one row, scrolling sideways if long. */}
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
