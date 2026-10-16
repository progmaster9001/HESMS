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
 * Print, Delete, Undo (Ctrl+Z) and, last, Save. The second: the legend of the shift codes it uses.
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
  clipboard = null,
  locked,
  canEdit = true,
  canDelete = true,
  onClearShifts,
  canUndo = false,
  onUndo,
  onSave,
  onDelete,
  onPrint,
  onBack,
  notes = '',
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
              {/* Cells copied or cut (Ctrl+C / Ctrl+X), waiting for Ctrl+V. */}
              {clipboard && (
                <Tooltip label={clipboard.mode === 'cut' ? 'Ctrl+V moves them · Esc cancels' : 'Ctrl+V pastes them · Esc cancels'} withArrow openDelay={150}>
                  <Badge variant="light" color={clipboard.mode === 'cut' ? 'orange' : 'teal'} size="md" radius="sm" tt="none" role="status" className={classes.titleBadge}>
                    {clipboard.mode === 'cut' ? 'Cut' : 'Copied'} {clipboard.count} {clipboard.count === 1 ? 'cell' : 'cells'}
                  </Badge>
                </Tooltip>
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
              {/* Signatories and notes are part of the printout; like the shifts, a locked month can't change them. */}
              {onEditSignatories && (
                <IconAction label="Signatories" reason={reason} icon={<SignatureIcon />} onClick={onEditSignatories} disabled={off} />
              )}
              {onEditNotes && (
                <IconAction
                  label={notes ? `Notes:\n${notes}` : 'Notes'}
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
                  label="Update names & positions"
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
              label={showPositions ? 'Positions on printout: shown' : 'Positions on printout: hidden'}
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

          {/* Delete and Undo sit to the left of Save, the right-most button on the page. */}
          {canDelete && (
            <IconAction label="Delete schedule" reason={reason} icon={<TrashIcon />} color="red" onClick={onDelete} disabled={off} />
          )}
          {canEdit && (
            <IconAction
              label="Undo (Ctrl+Z)"
              reason={locked ? LOCKED : 'Nothing to undo'}
              icon={<UndoIcon />}
              onClick={onUndo}
              disabled={off || !canUndo || isSaving}
            />
          )}
          {canEdit && (
            <Button
              className={classes.saveAction}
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
