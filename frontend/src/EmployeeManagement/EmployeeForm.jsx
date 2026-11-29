import { useEffect, useMemo, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Avatar,
  Badge,
  Button,
  Chip,
  Divider,
  FileButton,
  Group,
  Input,
  MultiSelect,
  NumberInput,
  Paper,
  Progress,
  SimpleGrid,
  Stack,
  Select,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import Modal from '../components/Modal';
import { ArrowDownIcon, ArrowRightIcon, CheckCircleIcon, ClockIcon, PaperclipIcon, PlusIcon, SwapIcon, XIcon } from '../ShiftCodeManager/Icons';
import { employeeHasShiftCode } from '../ShiftCodeManager/shiftCodeUtils';
import AddDocumentModal from './AddDocumentModal';
import AttachmentField from './AttachmentField';
import ConfirmDeleteModal from './ConfirmDeleteModal';
import CustomAttachmentRow from './CustomAttachmentRow';
import DocumentViewerModal from './DocumentViewerModal';
import EmployeeShiftsDialog from './EmployeeShiftsDialog';
import { getEmployeeShiftMap, getLeaveCreditConsumedDates } from './employeeScheduleUtils';
import { useObjectUrl } from './useObjectUrl';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import {
  COMPLIANCE_DOCS,
  NAME_SUFFIXES,
  SEX_OPTIONS,
  buildFullName,
  buildLeaveCreditEntry,
  buildLicenseRenewalEntry,
  buildPositionChangeEntry,
  buildStatusChangeEntry,
  calculateAge,
  createAttachmentId,
  departmentDisplayName,
  departmentIdByName,
  departmentSelectData,
  employmentType,
  employmentEnd,
  serviceLength,
  formatDate,
  formatMobileNumber,
  formatLeaveCredits,
  getLicenseStatus,
  getStatusColor,
  hasErrors,
  isPositionRequired,
  lengthOfService,
  LICENSE_RENEWAL_YEARS,
  licenseDueText,
  newEmployeeDraft,
  normalizeMobileNumber,
  positionsForDepartment,
  salaryLabel,
  salaryOverrideOf,
  salaryText,
  effectiveSalary,
  normalizeIdNo,
  suggestIdNo,
  suggestRenewalValidUntil,
  validateEmployee,
  validateLicenseRenewal,
} from './employeeUtils';
import { STATUS_COLORS } from '../theme/status';
import classes from './EmployeeForm.module.css';

/**
 * Add / edit form. Keeps its own draft and only calls onSave with a validated
 * employee, so cancelling never changes the real data.
 *
 * Department, Position and Status are sourced from the lists managed in their own tabs — add
 * one there first if it's missing. Suffix and age are never entered directly: suffix follows
 * whichever position is picked, and age is worked out from the date of birth each time it's
 * shown.
 *
 * For an existing employee, Department/Position and Status are shown read-only and changed only
 * through their own "Transfer" / "Update status" dialogs, not an inline dropdown — both log a
 * dated entry to a timeline (below), so changing either is always a deliberate, confirmed action
 * rather than something that could happen by an accidental dropdown click. A brand-new employee
 * has no timeline yet, so the Add form picks Department, Position and Status directly instead.
 *
 * The Position list is filtered to whichever Department is currently
 * chosen — each position belongs to exactly one department (set from the
 * Positions tab), so picking a different department can leave the current
 * position invalid; when that happens it's cleared automatically. A position
 * assigned to a main department also stays available to its sub-departments
 * (e.g. a "Nursing" position can still be picked for "ICU").
 *
 * Department and Position are only required (and only assignable) when the chosen Status is
 * configured as assignable in the Status tab — a status like "Trainee" turns that off, since
 * they aren't placed anywhere yet; switching to a non-assignable status clears both fields.
 *
 * There's no separate "Date hired" field — it's redundant with the effective date already
 * entered for a new employee's very first status, so a new employee's hire date is set to that
 * same date automatically at save time (see handleSubmit). Employment type (Probationary under
 * 6 months, Regular after) is derived from that hire date.
 *
 * The shift summary, leave credits and compliance documents only apply once an employee
 * actually exists — there's nothing yet to show for a brand-new one — so they're shown only when
 * editing, not in the Add form.
 *
 * Leave credits: the "Consumed" list is never entered by hand — it's every date the schedule
 * has them on a shift code flagged `consumesLeaveCredit`, derived live from `shifts`/`shiftCodes`
 * (see employeeScheduleUtils.js), so it can't drift from what's actually scheduled. Only the
 * "Added" list is manually editable, and any entry there — new this session or from before —
 * can be deleted. The Transfer and Status timelines can each undo their most recent entry the
 * same way, restoring the field(s) it changed and dropping the entry.
 */
export default function EmployeeForm({
  employee,
  departments,
  positions,
  salaryClassifications = [],
  statuses,
  baseLeaveCredits = 2,
  shifts,
  shiftCodes,
  licenseExpiryWarningDays,
  existingEmployees,
  readOnly = false,
  onSave,
  onCancel,
  onDirtyChange,
  // Its sections rise in as it appears (off when a save reloads it, see EmployeeDetail).
  entrance = true,
}) {
  // What the form started from, so it can tell when there are edits not saved yet.
  const [startingDraft] = useState(() =>
    employee
      ? { ...newEmployeeDraft(employee.departmentId), ...employee, statusRemarks: '', transferRemarks: '' }
      : { ...newEmployeeDraft(), idNo: suggestIdNo(existingEmployees) }
  );
  const [draft, setDraft] = useState(startingDraft);
  // An existing employee with edits not saved yet: "Pending save" here and in the page's header
  // (`onDirtyChange`). The form starts over from the saved record after each save (EmployeeDetail).
  const dirty = Boolean(employee) && !readOnly && JSON.stringify(draft) !== JSON.stringify(startingDraft);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  const [errors, setErrors] = useState({});
  // A save the server rejected for a reason not tied to one field (network, server error).
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  // Shown before saving an edit to an existing employee — see the "Review changes" dialog below.
  const [reviewOpen, setReviewOpen] = useState(false);
  const [pendingSave, setPendingSave] = useState(null);
  // The undo currently waiting on a "are you sure?" — { title, description, run } — or null.
  const [undoTarget, setUndoTarget] = useState(null);
  const [adjAmount, setAdjAmount] = useState('');
  const [adjDescription, setAdjDescription] = useState('');
  const [adjError, setAdjError] = useState('');
  // Consumed dates (derived) and the hand-entered Added list both live behind a "History" button
  // rather than sitting inline — same reasoning as the Transfer/Update status dialogs: a compact
  // card by default, with the fuller record only a click away. "Add" gets its own small dialog
  // instead of an always-visible form.
  const [leaveHistoryOpen, setLeaveHistoryOpen] = useState(false);
  const [addLeaveOpen, setAddLeaveOpen] = useState(false);

  const openAddLeaveCredit = () => {
    setAdjAmount('');
    setAdjDescription('');
    setAdjError('');
    setAddLeaveOpen(true);
  };

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));
  const setComplianceDoc = (key, file) => setDraft((d) => ({ ...d, complianceDocs: { ...d.complianceDocs, [key]: file } }));
  const idPictureUrl = useObjectUrl(draft.idPicture);
  // Clicking the ID picture opens it larger; Remove asks first.
  const [viewingIdPicture, setViewingIdPicture] = useState(false);
  const [removingIdPicture, setRemovingIdPicture] = useState(false);
  // The saved picture, for the before/after in the Review changes dialog.
  const savedIdPictureUrl = useObjectUrl(employee?.idPicture ?? null);

  // Additional documents: added through a dialog (a required name, which also names the file and
  // can't be changed afterwards), and removed only after a confirmation.
  const [addingDocument, setAddingDocument] = useState(false);
  // The Shifts button (beside the ID number): which shift codes they can be given in a schedule.
  const [editingShifts, setEditingShifts] = useState(false);
  const [removingDocument, setRemovingDocument] = useState(null); // the attachment, while confirming
  const addOtherAttachment = ({ label, file }) => {
    setDraft((d) => ({ ...d, otherAttachments: [...d.otherAttachments, { id: createAttachmentId(), label, file }] }));
    setAddingDocument(false);
  };
  const setOtherAttachmentFile = (id, file) =>
    setDraft((d) => ({ ...d, otherAttachments: d.otherAttachments.map((a) => (a.id === id ? { ...a, file } : a)) }));
  const removeOtherAttachment = (id) =>
    setDraft((d) => ({ ...d, otherAttachments: d.otherAttachments.filter((a) => a.id !== id) }));

  const addLeaveCreditEntry = () => {
    const amount = Number(adjAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setAdjError('Enter an amount greater than 0.');
      return;
    }
    if (!adjDescription.trim()) {
      setAdjError('Enter a description explaining the addition.');
      return;
    }

    const entry = buildLeaveCreditEntry(amount, adjDescription.trim(), new Date().toISOString().slice(0, 10));
    setDraft((d) => ({ ...d, leaveCredits: d.leaveCredits + amount, leaveCreditHistory: [...d.leaveCreditHistory, entry] }));
    setAdjAmount('');
    setAdjDescription('');
    setAdjError('');
    setAddLeaveOpen(false);
  };

  // Any added credit can be removed, whenever it was granted — reverses its amount from the balance.
  const removeLeaveCreditEntry = (id) =>
    setDraft((d) => {
      const entry = d.leaveCreditHistory.find((e) => e.id === id);
      if (!entry) return d;
      return {
        ...d,
        leaveCredits: d.leaveCredits - entry.delta,
        leaveCreditHistory: d.leaveCreditHistory.filter((e) => e.id !== id),
      };
    });

  // Department/Position: an existing employee's own history matters (it's a "transfer", logged
  // to the timeline below), so a change goes through this dialog's own Confirm step instead of an
  // inline dropdown — the read-only display keeps showing the saved value right up until then.
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferDeptId, setTransferDeptId] = useState('');
  const [transferPosition, setTransferPosition] = useState('');
  const [transferRemarks, setTransferRemarks] = useState('');

  const openTransfer = () => {
    setTransferDeptId(draft.departmentId);
    setTransferPosition(draft.position);
    setTransferRemarks(draft.transferRemarks ?? '');
    setTransferOpen(true);
  };

  const transferPositionOptions = useMemo(
    () => positionsForDepartment(positions, transferDeptId, departments),
    [positions, transferDeptId, departments]
  );

  const changeTransferDepartment = (value) => {
    const nextDeptId = value ?? '';
    const positionStillValid = positionsForDepartment(positions, nextDeptId, departments).some((p) => p.name === transferPosition);
    setTransferDeptId(nextDeptId);
    if (!positionStillValid) setTransferPosition('');
  };

  const confirmTransfer = () => {
    set({
      departmentId: transferDeptId,
      position: transferPosition,
      // Why: logged with the transfer on the Transfer timeline.
      transferRemarks,
      // Remembered only when it's an actual change — a schedule already generated under their
      // old department keeps showing (and stays editable) there afterward.
      ...(transferDeptId !== draft.departmentId ? { previousDepartmentId: draft.departmentId } : {}),
    });
    setTransferOpen(false);
  };

  // Status: same reasoning as the transfer dialog above — logged to a timeline, so it goes
  // through a deliberate "Update status" dialog rather than a dropdown that could change by an
  // accidental click.
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [statusPick, setStatusPick] = useState('');
  const [statusDatePick, setStatusDatePick] = useState('');
  const [statusRemarksPick, setStatusRemarksPick] = useState('');

  const openStatusUpdate = () => {
    setStatusPick(draft.status);
    setStatusDatePick(new Date().toISOString().slice(0, 10));
    setStatusRemarksPick('');
    setStatusModalOpen(true);
  };

  const confirmStatusUpdate = () => {
    set({
      status: statusPick,
      statusDate: statusDatePick,
      statusRemarks: statusRemarksPick,
      // When the status being left took effect, logged with the change so undoing it can restore it.
      statusFromDate: draft.statusFromDate ?? draft.statusDate ?? '',
    });
    setStatusModalOpen(false);
  };

  const selectedPosition = useMemo(() => positions.find((p) => p.name === draft.position), [positions, draft.position]);
  const positionOptions = useMemo(
    () => positionsForDepartment(positions, draft.departmentId, departments),
    [positions, draft.departmentId, departments]
  );
  const salaryClassification = useMemo(
    () => salaryClassifications.find((c) => c.id === selectedPosition?.salaryClassificationId),
    [salaryClassifications, selectedPosition]
  );
  // Their pay: the position's salary classification, unless they have a salary of their own.
  const salary = effectiveSalary(draft, salaryClassification);
  // Turning the override on starts from what the classification pays, so it's an adjustment, not a blank.
  const toggleSalaryOverride = (on) =>
    set({
      salaryOverride: on ? { amount: salaryClassification?.amount || '', dailyRate: salaryClassification?.dailyRate || '', reason: '' } : null,
    });
  const setSalaryOverride = (patch) => set({ salaryOverride: { ...draft.salaryOverride, ...patch } });
  const age = useMemo(() => calculateAge(draft.dateOfBirth), [draft.dateOfBirth]);
  const empType = useMemo(() => employmentType(draft.dateHired), [draft.dateHired]);
  const licenseStatus = useMemo(
    () => getLicenseStatus(draft.licenseValidUntil, licenseExpiryWarningDays),
    [draft.licenseValidUntil, licenseExpiryWarningDays]
  );
  const isResigned = Boolean(employee) && draft.status === 'Resigned';
  // Configured per status in the Status tab — off for e.g. a "Trainee" who isn't placed anywhere
  // yet (and with no status chosen), Department and Position are optional instead of required.
  const positionRequired = isPositionRequired(statuses, draft.status);
  // A status that ends employment (Resigned, say): their length of service stops at its date.
  const ended = employmentEnd(draft, statuses);
  const departmentName = (id) => {
    const department = departments.find((d) => d.id === id);
    return department ? departmentDisplayName(department) : '';
  };
  const trimmedName = buildFullName(draft.firstName, draft.middleName, draft.lastName, draft.nameSuffix);

  // What's "changed" compares against the last thing actually logged (or, absent any history,
  // the saved employee) rather than always the saved employee — otherwise, reverting a change
  // via the timeline below and then saving would immediately re-log the same change again,
  // since the draft would still differ from the original saved value.
  //
  // "Absent any history" has to mean the employee never had any logged history at all, not just
  // that `draft`'s copy is currently empty — reverting the *only* entry empties `draft`'s copy
  // while `employee` (the saved prop) still has it, and `employee.position`/`.status` there is
  // the POST-change value that revert just undid. Falling back to that would make the very same
  // bug it's meant to prevent: it'd look like a fresh change away from a state the employee was
  // never actually saved with, and log a new entry undoing the revert on save. The correct
  // fallback once history's been fully reverted is what it looked like before that first entry
  // was ever logged — its own `from…` field.
  const lastPositionEntry = draft.positionHistory?.[draft.positionHistory.length - 1];
  const lastStatusEntry = draft.statusHistory?.[draft.statusHistory.length - 1];
  const effectivePosition = lastPositionEntry
    ? lastPositionEntry.toPosition
    : (employee?.positionHistory?.[0]?.fromPosition ?? employee?.position);
  const effectiveDepartmentName = lastPositionEntry
    ? lastPositionEntry.toDepartment
    : (employee?.positionHistory?.[0]?.fromDepartment ?? departmentName(employee?.departmentId));
  const effectiveStatus = lastStatusEntry
    ? lastStatusEntry.toStatus
    : (employee?.statusHistory?.[0]?.fromStatus ?? employee?.status);
  const statusChanged = Boolean(employee) && draft.status !== effectiveStatus;
  // The status's effective date follows Date hired while the status is the first one, untouched: always
  // when adding; when editing, until a status change is logged or made here, or its date is set
  // apart in Update status.
  const dateFollowsHire =
    !employee ||
    (!draft.statusHistory?.length &&
      draft.status === employee.status &&
      [employee.statusDate ?? '', draft.dateHired ?? ''].includes(draft.statusDate ?? ''));
  const positionChanged = Boolean(employee) && draft.position !== effectivePosition;
  const departmentChanged = Boolean(employee) && departmentName(draft.departmentId) !== effectiveDepartmentName;

  const handleDepartmentChange = (value) => {
    // Cleared (allowed while a department is optional): no department, so no position either.
    if (value === null) {
      set({ departmentId: '', position: '' });
      return;
    }
    const positionStillValid = positionsForDepartment(positions, value, departments).some((p) => p.name === draft.position);
    set({
      departmentId: value,
      // Remembered only for an existing employee actually being transferred — a schedule
      // already generated under their old department keeps showing (and stays editable)
      // there; picking a department while first creating someone isn't a "transfer".
      ...(employee && value !== draft.departmentId ? { previousDepartmentId: draft.departmentId } : {}),
      ...(positionStillValid ? {} : { position: '' }),
    });
  };

  // Undoes the most recent logged position/department change — restores the fields it recorded
  // and drops the entry. Department is looked up back to an id by its logged display name (a
  // best-effort match; falls back to leaving the department as-is if it's since been renamed).
  const revertLastPositionChange = () => {
    const history = draft.positionHistory ?? [];
    const last = history[history.length - 1];
    if (!last) return;
    const revertedDepartmentId = departmentIdByName(departments, last.fromDepartment) ?? draft.departmentId;
    set({
      position: last.fromPosition,
      departmentId: revertedDepartmentId,
      previousDepartmentId: revertedDepartmentId !== draft.departmentId ? draft.departmentId : draft.previousDepartmentId,
      positionHistory: history.slice(0, -1),
    });
  };

  // When the status before the latest logged change took effect: logged with the change
  // (fromDate); for a change logged before that was kept, the change before it, or — the first
  // status — the hire date (a new employee's hire date is their first status's effective date).
  const statusDateBeforeLastChange = () => {
    const history = draft.statusHistory ?? [];
    const last = history.at(-1);
    if (!last) return draft.statusDate;
    if (last.fromDate !== undefined) return last.fromDate;
    return history.length > 1 ? history.at(-2).date : draft.dateHired;
  };

  // Undoes the most recent logged status change: back to the status before it, effective from
  // when that one took effect.
  const revertLastStatusChange = () => {
    const history = draft.statusHistory ?? [];
    const last = history[history.length - 1];
    if (!last) return;
    set({
      status: last.fromStatus,
      statusDate: statusDateBeforeLastChange() ?? '',
      statusFromDate: undefined,
      statusHistory: history.slice(0, -1),
    });
  };

  // PRC license renewal: a small dialog (like Add leave credit) that, on confirm, moves the license's
  // "valid until" forward and logs the renewal to the timeline under the license fields. Like every
  // other edit here it's only part of the draft until the form itself is saved.
  const [renewOpen, setRenewOpen] = useState(false);
  const [renewal, setRenewal] = useState({ renewedOn: '', newValidUntil: '', remarks: '' });
  const [renewalErrors, setRenewalErrors] = useState({});

  const openRenewal = () => {
    setRenewal({
      renewedOn: new Date().toISOString().slice(0, 10),
      newValidUntil: suggestRenewalValidUntil(draft.licenseValidUntil),
      remarks: '',
    });
    setRenewalErrors({});
    setRenewOpen(true);
  };

  const confirmRenewal = () => {
    const found = validateLicenseRenewal({ ...renewal, currentValidUntil: draft.licenseValidUntil });
    setRenewalErrors(found);
    if (Object.keys(found).length > 0) return;
    const entry = buildLicenseRenewalEntry({
      renewedOn: renewal.renewedOn,
      fromValidUntil: draft.licenseValidUntil,
      toValidUntil: renewal.newValidUntil,
      licenseNumber: draft.licenseNumber.trim(),
      remarks: renewal.remarks,
    });
    setDraft((d) => ({ ...d, licenseValidUntil: renewal.newValidUntil, licenseHistory: [...(d.licenseHistory ?? []), entry] }));
    setRenewOpen(false);
  };

  // Undoes the most recent renewal — puts "valid until" back to what it was and drops the entry.
  const revertLastRenewal = () => {
    const history = draft.licenseHistory ?? [];
    const last = history[history.length - 1];
    if (!last) return;
    set({ licenseValidUntil: last.fromValidUntil, licenseHistory: history.slice(0, -1) });
  };

  // Every undo on this form — the latest transfer, the latest status change, the latest PRC
  // renewal, a leave credit added by hand — asks first, in one shared dialog. Nothing is saved by
  // undoing (it only changes the draft), but it drops a timeline entry that's fiddly to recreate.
  const askUndo = (title, description, run) => setUndoTarget({ title, description, run });
  const confirmUndo = () => {
    undoTarget?.run();
    setUndoTarget(null);
  };

  const askUndoTransfer = () => {
    const last = (draft.positionHistory ?? []).at(-1);
    if (!last) return;
    const from = [last.fromDepartment, last.fromPosition].filter(Boolean).join(' / ') || 'their previous post';
    askUndo('Undo this transfer?', `They go back to ${from}, and the transfer is removed from the timeline.`, revertLastPositionChange);
  };

  const askUndoStatus = () => {
    const last = (draft.statusHistory ?? []).at(-1);
    if (!last) return;
    const since = formatDate(statusDateBeforeLastChange());
    askUndo(
      'Undo this status change?',
      `Their status goes back to "${last.fromStatus || 'None'}"${since ? ` (effective ${since})` : ''}, and the change is removed from the timeline.`,
      revertLastStatusChange
    );
  };

  const askUndoRenewal = () => {
    const last = (draft.licenseHistory ?? []).at(-1);
    if (!last) return;
    askUndo(
      'Undo this renewal?',
      `The license's valid-until date goes back to ${formatDate(last.fromValidUntil)}, and the renewal is removed from the timeline.`,
      revertLastRenewal
    );
  };

  const askUndoLeaveCredit = (entry) =>
    askUndo(
      'Remove this leave credit?',
      `The +${formatLeaveCredits(entry.delta)} (${entry.description || 'no description'}) is taken off their balance and removed from the history.`,
      () => removeLeaveCreditEntry(entry.id)
    );

  // Consumption is derived live from the schedule (never stored) — see getLeaveCreditConsumedDates.
  const consumedDates = useMemo(
    () => (employee ? getLeaveCreditConsumedDates(getEmployeeShiftMap(shifts, employee.id), shiftCodes) : []),
    [employee, shifts, shiftCodes]
  );
  const remainingLeaveCredits = draft.leaveCredits - consumedDates.length;

  const compliancePercent = useMemo(() => {
    const done = COMPLIANCE_DOCS.filter((doc) => draft.complianceDocs[doc.key]).length;
    return Math.round((done / COMPLIANCE_DOCS.length) * 100);
  }, [draft.complianceDocs]);
  const complianceDone = Math.round((compliancePercent / 100) * COMPLIANCE_DOCS.length);
  // Every document is optional, so an incomplete set is neutral, not a warning; a full one is a success.
  const complianceColor = compliancePercent === 100 ? STATUS_COLORS.success : STATUS_COLORS.neutral;

  // The final object handleSubmit would send to onSave — built once so both the "Review changes"
  // dialog (for an existing employee) and the actual save use the exact same computation, rather
  // than risking the two drifting apart.
  const buildSavePayload = () => {
    const firstName = draft.firstName.trim();
    const middleName = draft.middleName.trim();
    const lastName = draft.lastName.trim();
    const nameSuffix = draft.nameSuffix ?? '';
    const name = buildFullName(firstName, middleName, lastName, nameSuffix);

    const { statusRemarks, statusFromDate, transferRemarks: transferWhy, ...rest } = draft;
    const statusHistory = statusChanged
      ? [
          ...(rest.statusHistory ?? []),
          buildStatusChangeEntry(name, effectiveStatus, draft.status, statusRemarks, draft.statusDate, statusFromDate ?? ''),
        ]
      : (rest.statusHistory ?? []);
    const positionHistory = (positionChanged || departmentChanged)
      ? [
          ...(rest.positionHistory ?? []),
          buildPositionChangeEntry(
            name,
            effectivePosition,
            draft.position,
            effectiveDepartmentName,
            departmentName(draft.departmentId),
            new Date().toISOString().slice(0, 10),
            transferWhy ?? ''
          ),
        ]
      : (rest.positionHistory ?? []);
    const otherAttachments = draft.otherAttachments.filter((a) => a.file || a.label.trim());

    return {
      ...rest,
      firstName,
      middleName,
      lastName,
      nameSuffix,
      name,
      idNo: normalizeIdNo(draft.idNo),
      address: draft.address.trim(),
      email: (draft.email ?? '').trim().toLowerCase(),
      mobileNumber: draft.mobileNumber?.trim() ? normalizeMobileNumber(draft.mobileNumber) ?? draft.mobileNumber.trim() : '',
      // A first status (none changed yet) took effect on the hire date — blank until that's found
      // out. When adding there's no effective date to fill in: it's always the hire date.
      statusDate: !draft.status ? '' : !employee ? draft.dateHired : draft.statusDate || (!statusHistory.length ? draft.dateHired : ''),
      statusHistory,
      positionHistory,
      otherAttachments,
      salaryOverride: salaryOverrideOf(draft.salaryOverride),
    };
  };

  // Shown in the "Review changes" dialog before an edit to an existing employee is actually
  // saved — only the changes with a real downstream effect (logged to a timeline, or a document
  // attached/removed), not a field-by-field diff of everything on the form. Never shown for a
  // brand-new employee: there's nothing yet to compare against.
  //
  // Deliberately compared straight against `employee` (the currently-saved record), not against
  // `effectivePosition`/`effectiveStatus` above — those exist purely to stop a revert from
  // re-logging the very change it just undid, which is a different question from "does this save
  // actually change the saved record". Reverting a transfer/status back to (or past) what's
  // already saved is still a real change worth reviewing, even on the rare occasion it happens to
  // log nothing new to the timeline.
  const complianceAttachedBefore = employee ? COMPLIANCE_DOCS.filter((d) => employee.complianceDocs?.[d.key]).length : 0;
  const otherAttachmentsBefore = employee?.otherAttachments?.length ?? 0;
  const otherAttachmentsNow = draft.otherAttachments.filter((a) => a.file || a.label.trim()).length;
  const savedIdPicture = employee?.idPicture ?? null;
  // A File is a picture picked this edit; otherwise it's the stored one (or none), compared by id.
  const idPictureChanged =
    Boolean(employee) && (draft.idPicture instanceof Blob || (draft.idPicture?.fileId ?? null) !== (savedIdPicture?.fileId ?? null));
  const nameChanged = Boolean(employee) && trimmedName !== employee.name;
  const idChanged = Boolean(employee) && draft.idNo.trim() !== employee.idNo;
  const sexChanged = Boolean(employee) && (draft.sex || '') !== (employee.sex || '');
  const dateOfBirthChanged = Boolean(employee) && (draft.dateOfBirth || '') !== (employee.dateOfBirth || '');
  const dateHiredChanged = Boolean(employee) && (draft.dateHired || '') !== (employee.dateHired || '');
  const addressChanged = Boolean(employee) && draft.address.trim() !== (employee.address || '').trim();
  const remarksChanged = Boolean(employee) && (draft.remarks ?? '').trim() !== (employee.remarks || '').trim();
  const emailNow = (draft.email ?? '').trim().toLowerCase();
  const emailChanged = Boolean(employee) && emailNow !== (employee.email || '');
  const mobileNow = draft.mobileNumber?.trim() ? normalizeMobileNumber(draft.mobileNumber) ?? draft.mobileNumber.trim() : '';
  const mobileChanged = Boolean(employee) && mobileNow !== (employee.mobileNumber || '');
  const rawDepartmentChanged = Boolean(employee) && departmentName(draft.departmentId) !== departmentName(employee.departmentId);
  const rawPositionChanged = Boolean(employee) && draft.position !== employee.position;
  const rawStatusChanged = Boolean(employee) && draft.status !== employee.status;

  // Diffed by entry id (not just length) so a revert/delete shows up too — slicing by count would
  // miss it entirely whenever the list gets shorter instead of longer.
  const originalLeaveIds = new Set((employee?.leaveCreditHistory ?? []).map((e) => e.id));
  const draftLeaveIds = new Set(draft.leaveCreditHistory.map((e) => e.id));
  const leaveEntriesAdded = draft.leaveCreditHistory.filter((e) => !originalLeaveIds.has(e.id));
  const leaveEntriesRemoved = (employee?.leaveCreditHistory ?? []).filter((e) => !draftLeaveIds.has(e.id));

  const originalRenewalIds = new Set((employee?.licenseHistory ?? []).map((e) => e.id));
  const draftRenewalIds = new Set((draft.licenseHistory ?? []).map((e) => e.id));
  const renewalsAdded = (draft.licenseHistory ?? []).filter((e) => !originalRenewalIds.has(e.id));
  const renewalsRemoved = (employee?.licenseHistory ?? []).filter((e) => !draftRenewalIds.has(e.id));

  const codeOf = (id) => shiftCodes.find((s) => s.id === id)?.code ?? '?';
  const shiftsBefore = new Set(employee?.shiftCodeIds ?? []);
  const shiftsNow = new Set(draft.shiftCodeIds ?? []);
  const shiftsAdded = [...shiftsNow].filter((id) => !shiftsBefore.has(id)).map(codeOf);
  const shiftsRemoved = [...shiftsBefore].filter((id) => !shiftsNow.has(id)).map(codeOf);
  // Codes they keep whose ticked times changed.
  const timesOf = (ranges, id) =>
    (ranges ?? [])
      .filter((r) => r.shiftCodeId === id)
      .map((r) => r.rangeId)
      .sort()
      .join('|');
  const timesChanged = [...shiftsNow]
    .filter((id) => shiftsBefore.has(id) && timesOf(employee?.shiftRanges, id) !== timesOf(draft.shiftRanges, id))
    .map(codeOf);
  const shiftsChange = [
    shiftsAdded.length > 0 && `Added ${shiftsAdded.join(', ')}`,
    shiftsRemoved.length > 0 && `Removed ${shiftsRemoved.join(', ')}`,
    timesChanged.length > 0 && `Times for ${timesChanged.join(', ')}`,
  ]
    .filter(Boolean)
    .join(' · ');

  // Other departments to schedule them in, added or taken off.
  const schedulingWas = (employee?.scheduleDepartmentIds ?? []).filter((id) => id !== draft.departmentId);
  const schedulingNow = (draft.scheduleDepartmentIds ?? []).filter((id) => id !== draft.departmentId);
  const schedulingChange = [
    schedulingNow.some((id) => !schedulingWas.includes(id)) && `Added ${schedulingNow.filter((id) => !schedulingWas.includes(id)).map(departmentName).join(', ')}`,
    schedulingWas.some((id) => !schedulingNow.includes(id)) && `Removed ${schedulingWas.filter((id) => !schedulingNow.includes(id)).map(departmentName).join(', ')}`,
  ]
    .filter(Boolean)
    .join(' · ');

  // Pay: only a change to their own salary counts (the position's classification changes through Transfer).
  const savedOverride = employee ? salaryOverrideOf(employee.salaryOverride) : null;
  const draftOverride = salaryOverrideOf(draft.salaryOverride);
  const salaryOverrideChanged = Boolean(employee) && JSON.stringify(savedOverride) !== JSON.stringify(draftOverride);
  const classificationOf = (positionName) =>
    salaryClassifications.find((c) => c.id === positions.find((p) => p.name === positionName)?.salaryClassificationId);

  const changeSummary = !employee
    ? []
    : [
        idPictureChanged && {
          label: 'Profile picture',
          detail: !draft.idPicture ? 'Removed' : savedIdPicture ? 'Replaced' : 'Added',
          pictures: { before: savedIdPictureUrl, after: draft.idPicture ? idPictureUrl : null },
        },
        nameChanged && { label: 'Name', detail: `${employee.name || 'None'} → ${trimmedName || 'None'}` },
        idChanged && { label: 'ID number', detail: `${employee.idNo || 'None'} → ${draft.idNo.trim() || 'None'}` },
        sexChanged && { label: 'Sex', detail: `${employee.sex || 'None'} → ${draft.sex || 'None'}` },
        dateOfBirthChanged && {
          label: 'Date of birth',
          detail: `${formatDate(employee.dateOfBirth) || 'None'} → ${formatDate(draft.dateOfBirth) || 'None'}`,
        },
        dateHiredChanged && {
          label: 'Date hired',
          detail: `${formatDate(employee.dateHired) || 'None'} → ${formatDate(draft.dateHired) || 'None'}`,
        },
        addressChanged && { label: 'Address', detail: `${employee.address || 'None'} → ${draft.address.trim() || 'None'}` },
        remarksChanged && { label: 'Remarks', detail: (draft.remarks ?? '').trim() ? 'Changed' : 'Removed' },
        emailChanged && { label: 'Gmail', detail: `${employee.email || 'None'} → ${emailNow || 'None'}` },
        mobileChanged && {
          label: 'Mobile number',
          detail: `${formatMobileNumber(employee.mobileNumber) || 'None'} → ${formatMobileNumber(mobileNow) || 'None'}`,
        },
        (rawPositionChanged || rawDepartmentChanged) && {
          label: 'Transfer',
          detail: `${departmentName(employee.departmentId) || 'None'} / ${employee.position || 'None'} → ${departmentName(draft.departmentId) || 'None'} / ${draft.position || 'None'}${(draft.transferRemarks ?? '').trim() ? ` — "${draft.transferRemarks.trim()}"` : ''}`,
        },
        rawStatusChanged && {
          label: 'Employment status',
          detail: `${employee.status || 'None'} → ${draft.status || 'None'}${draft.statusRemarks.trim() ? ` — "${draft.statusRemarks.trim()}"` : ''}`,
        },
        salaryOverrideChanged && {
          label: 'Salary',
          detail: draftOverride
            ? `${salaryText(effectiveSalary(employee, classificationOf(employee.position)))} → ${salaryText(draftOverride)}${draftOverride.reason ? ` — "${draftOverride.reason}"` : ''}`
            : `Custom salary removed — back to ${salaryText(effectiveSalary({}, salaryClassification))}`,
        },
        (leaveEntriesAdded.length > 0 || leaveEntriesRemoved.length > 0) && {
          label: 'Leave credits',
          detail: [
            leaveEntriesAdded.length > 0 &&
              `+${formatLeaveCredits(leaveEntriesAdded.reduce((sum, e) => sum + e.delta, 0))} added (${leaveEntriesAdded.length} ${leaveEntriesAdded.length === 1 ? 'entry' : 'entries'})`,
            leaveEntriesRemoved.length > 0 &&
              `${formatLeaveCredits(leaveEntriesRemoved.reduce((sum, e) => sum + e.delta, 0))} removed (${leaveEntriesRemoved.length} ${leaveEntriesRemoved.length === 1 ? 'entry' : 'entries'})`,
          ]
            .filter(Boolean)
            .join(' · '),
        },
        (renewalsAdded.length > 0 || renewalsRemoved.length > 0) && {
          label: 'PRC license',
          detail: [
            renewalsAdded.length > 0 &&
              `Renewed ${renewalsAdded.length === 1 ? 'once' : `${renewalsAdded.length} times`} — valid until ${formatDate(renewalsAdded[renewalsAdded.length - 1].toValidUntil)}`,
            renewalsRemoved.length > 0 &&
              `${renewalsRemoved.length} ${renewalsRemoved.length === 1 ? 'renewal' : 'renewals'} reverted`,
          ]
            .filter(Boolean)
            .join(' · '),
        },
        shiftsChange && { label: 'Shifts', detail: shiftsChange },
        schedulingChange && { label: 'Scheduling departments', detail: schedulingChange },
        complianceDone !== complianceAttachedBefore && {
          label: 'Compliance documents',
          detail: `${complianceAttachedBefore}/${COMPLIANCE_DOCS.length} → ${complianceDone}/${COMPLIANCE_DOCS.length} attached`,
        },
        otherAttachmentsNow !== otherAttachmentsBefore && {
          label: 'Additional documents',
          detail: `${otherAttachmentsBefore} → ${otherAttachmentsNow}`,
        },
      ].filter(Boolean);

  // `onSave` is an API call: it resolves once saved (the parent then closes/navigates away) or
  // rejects with an ApiError. The checks in validateEmployee are instant feedback only — the
  // server validates again, and any field messages it returns (e.g. an ID number someone else
  // took meanwhile) land on the same inputs; anything else shows above the buttons.
  const submit = async (payload) => {
    setSaving(true);
    setFormError('');
    try {
      await onSave(payload);
      setSaving(false); // the form stays open after saving
    } catch (error) {
      setSaving(false);
      const fields = getFieldErrors(error);
      setErrors(fields);
      if (Object.keys(fields).length === 0) setFormError(getErrorMessage(error));
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const found = validateEmployee(draft, existingEmployees, positions, statuses);
    setErrors(found);
    setFormError('');
    if (hasErrors(found)) return;

    const payload = buildSavePayload();
    // A brand-new employee has nothing to compare against, so it saves right away — the review
    // dialog is only useful once there's a "before" to show alongside the "after".
    if (!employee) {
      submit(payload);
      return;
    }
    setPendingSave(payload);
    setReviewOpen(true);
  };

  const confirmSave = () => {
    if (pendingSave) submit(pendingSave);
    setReviewOpen(false);
    setPendingSave(null);
  };

  // The departments they can be scheduled in: their own first (always), then the others added.
  const schedulingIds = [
    ...(draft.departmentId ? [draft.departmentId] : []),
    ...(draft.scheduleDepartmentIds ?? []).filter((id) => id !== draft.departmentId),
  ];

  // Department: read-only for an existing employee (changed through Transfer), picked for a new one.
  const renderDepartmentField = (extra) =>
    employee ? (
      <TextInput
        label="Department"
        variant="filled"
        value={departmentName(draft.departmentId) || '—'}
        description={departmentNote}
        inputWrapperOrder={NOTE_BELOW}
        error={errors.departmentId}
        disabled
        classNames={{ input: classes.lockedInput }}
        {...extra}
      />
    ) : (
      <Select
        label="Department"
        placeholder="Choose a department"
        variant="filled"
        data={departmentSelectData(departments)}
        value={draft.departmentId || null}
        error={errors.departmentId}
        onChange={handleDepartmentChange}
        clearable={!positionRequired}
        allowDeselect={!positionRequired}
        disabled={departments.length === 0}
        description={departmentNote}
        inputWrapperOrder={NOTE_BELOW}
        {...extra}
      />
    );

  // The parts of History that have something to show (see the History section).
  const showLicense = Boolean(selectedPosition?.requiresLicense);
  const hasHistory =
    (draft.positionHistory?.length ?? 0) > 0 ||
    (draft.statusHistory?.length ?? 0) > 0 ||
    (showLicense && (draft.licenseHistory?.length ?? 0) > 0);
  const shiftCodeCount = shiftCodes.filter((s) => employeeHasShiftCode(draft, s, departments)).length;
  // Under Department / Position: that they're optional for this status (or until one is chosen), or
  // the position's suffix and salary.
  const departmentNote = positionRequired ? undefined : draft.status ? `Optional for the "${draft.status}" status.` : 'Optional until a status is set.';
  const positionNote = selectedPosition
    ? `Suffix: ${selectedPosition.suffix || 'none'} · ${draft.salaryOverride ? 'Custom salary' : salaryClassification ? salaryLabel(salaryClassification) : 'Salary not set'}`
    : !employee && draft.departmentId && positionOptions.length === 0
      ? 'Add one in the Positions tab first.'
      : undefined;
  // A field's note goes under its box, so the boxes in a row stay level.
  const NOTE_BELOW = ['label', 'input', 'description', 'error'];

  return (
    <form onSubmit={handleSubmit} noValidate>
      {/* `readOnly` (no Edit privilege on this page) locks every field at once, the same way the
          Resigned lock (`isResigned`) does for its own subset: everything but the status, the
          date hired and the status history. */}
      <fieldset disabled={readOnly} className={classes.unstyledFieldset}>
      <Stack gap="lg">
        {isResigned && (
          <Alert color={STATUS_COLORS.neutral} variant="light" radius="md">
            This employee is marked Resigned — their details are locked. Change the status below to unlock the rest of
            the form.
          </Alert>
        )}

        {/* The record (left) and, for an existing employee, their leave credits and documents
            (a side column on a wide screen, below on a narrower one) — see EmployeeForm.module.css. */}
        <div className={classes.layout} data-entrance={entrance || undefined}>
        <div className={classes.profile} data-aside={employee ? true : undefined}>
          <div className={classes.main}>
            <FormSection title="Personal information">
              <fieldset disabled={isResigned} className={classes.unstyledFieldset}>
              <div className={classes.personal}>
                <div className={classes.idPicture}>
                  {/* A div, not a button, so it still opens while the fieldset is disabled (a resigned employee). */}
                  {idPictureUrl ? (
                    <div
                      role="button"
                      tabIndex={0}
                      aria-label="View ID picture"
                      className={classes.idPictureButton}
                      onClick={() => setViewingIdPicture(true)}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' && event.key !== ' ') return;
                        event.preventDefault();
                        setViewingIdPicture(true);
                      }}
                    >
                      <Avatar src={idPictureUrl} size={80} radius="md" variant="light" />
                    </div>
                  ) : (
                    <Avatar src={null} size={80} radius="md" variant="light" aria-label="No ID picture" />
                  )}
                  <div className={classes.idPictureText}>
                    <Text size="xs" c="dimmed">
                      ID picture (optional)
                    </Text>
                    <Group gap={6} wrap="nowrap">
                      <FileButton onChange={(file) => set({ idPicture: file })} accept="image/*">
                        {(props) => (
                          <Button {...props} variant="default" size="compact-xs" leftSection={<PaperclipIcon width={13} height={13} />}>
                            {draft.idPicture ? 'Replace' : 'Upload'}
                          </Button>
                        )}
                      </FileButton>
                      {draft.idPicture && (
                        <Button variant="subtle" color="red" size="compact-xs" onClick={() => setRemovingIdPicture(true)}>
                          Remove
                        </Button>
                      )}
                    </Group>
                  </div>
                </div>

                <div className={classes.fieldGrid}>
                  <TextInput
                    label="First name"
                    placeholder="e.g. Ana"
                    variant="filled"
                    data-autofocus
                    value={draft.firstName}
                    error={errors.firstName}
                    onChange={(e) => set({ firstName: e.currentTarget.value })}
                  />
                  <TextInput
                    label="Middle name"
                    placeholder="Optional"
                    variant="filled"
                    value={draft.middleName}
                    onChange={(e) => set({ middleName: e.currentTarget.value })}
                  />
                  <TextInput
                    label="Last name"
                    placeholder="e.g. Reyes"
                    variant="filled"
                    value={draft.lastName}
                    error={errors.lastName}
                    onChange={(e) => set({ lastName: e.currentTarget.value })}
                  />
                  <Select
                    label="Suffix"
                    placeholder="Optional"
                    variant="filled"
                    data={NAME_SUFFIXES}
                    value={draft.nameSuffix || null}
                    onChange={(value) => set({ nameSuffix: value ?? '' })}
                    clearable
                  />
                  <Select
                    label="Sex"
                    placeholder="Choose"
                    variant="filled"
                    data={SEX_OPTIONS}
                    value={draft.sex || null}
                    onChange={(value) => set({ sex: value ?? '' })}
                    clearable
                  />
                  {/* Age is worked out from the date of birth, so it's shown under it rather than as a field. */}
                  <TextInput
                    label="Date of birth"
                    type="date"
                    variant="filled"
                    description={age === null ? undefined : `${age} years old`}
                    inputWrapperOrder={NOTE_BELOW}
                    value={draft.dateOfBirth}
                    error={errors.dateOfBirth}
                    onChange={(e) => set({ dateOfBirth: e.currentTarget.value })}
                  />
                  <TextInput
                    label="ID number"
                    placeholder="e.g. 15"
                    inputMode="numeric"
                    variant="filled"
                    value={draft.idNo}
                    error={errors.idNo}
                    // A whole number from 1: only digits are taken.
                    onChange={(e) => set({ idNo: e.currentTarget.value.replace(/\D/g, '') })}
                  />
                </div>
              </div>
              </fieldset>
            </FormSection>

            <FormSection title="Contact">
              <fieldset disabled={isResigned} className={classes.unstyledFieldset}>
              <div className={classes.fieldGrid}>
                <TextInput
                  label="Mobile number"
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  placeholder="e.g. 0917 123 4567"
                  variant="filled"
                  value={draft.mobileNumber ? formatMobileNumber(draft.mobileNumber) : ''}
                  error={errors.mobileNumber}
                  onChange={(e) => set({ mobileNumber: e.currentTarget.value })}
                  className={classes.contactField}
                />
                <TextInput
                  label="Gmail"
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  placeholder="e.g. juan.delacruz@gmail.com"
                  variant="filled"
                  value={draft.email ?? ''}
                  error={errors.email}
                  onChange={(e) => set({ email: e.currentTarget.value })}
                  className={classes.contactField}
                />
                <Textarea
                  label="Address"
                  placeholder="Street, city, province"
                  variant="filled"
                  autosize
                  minRows={1}
                  maxRows={3}
                  value={draft.address}
                  onChange={(e) => set({ address: e.currentTarget.value })}
                  className={classes.contactField}
                />
              </div>
              </fieldset>
            </FormSection>

            <FormSection
              title="Employment"
              actions={
                employee && (
                  <Button
                    variant="default"
                    size="xs"
                    leftSection={<SwapIcon width={13} height={13} />}
                    onClick={openTransfer}
                    disabled={isResigned}
                  >
                    Transfer
                  </Button>
                )
              }
            >
              {employee ? (
                <div className={classes.statusRow}>
                  <Text size="sm" c="dimmed">
                    Status
                  </Text>
                  {draft.status ? (
                    <Badge variant="light" color={getStatusColor(statuses, draft.status)} size="md" radius="sm" tt="none">
                      {draft.status}
                    </Badge>
                  ) : (
                    <Text size="sm" fw={500}>
                      None
                    </Text>
                  )}
                  {draft.statusDate && (
                    <Text size="sm" c="dimmed">
                      Effective {formatDate(draft.statusDate)}
                    </Text>
                  )}
                  <Button variant="default" size="xs" onClick={openStatusUpdate} className={classes.statusButton}>
                    Update status
                  </Button>
                </div>
              ) : (
                // Chips rather than a dropdown: on a phone this sits low in a long form, right above the
                // pinned Save bar, where a dropdown has no room to open. Tapping the picked status again
                // clears it.
                <Input.Wrapper label="Status">
                  <Group gap={8} mt={4}>
                    {statuses.map((s) => (
                      <Chip
                        key={s.id ?? s.name}
                        checked={draft.status === s.name}
                        color={getStatusColor(statuses, s.name)}
                        variant="light"
                        size="sm"
                        onChange={() => {
                          const nextStatus = draft.status === s.name ? '' : s.name;
                          // Whatever department and position were picked stay: they're optional, not
                          // forbidden, for a status that doesn't need them.
                          set({ status: nextStatus });
                        }}
                      >
                        {s.name}
                      </Chip>
                    ))}
                  </Group>
                  {statuses.length === 0 && (
                    <Text size="xs" c="dimmed" mt={4}>
                      No statuses yet. Add one in the Status tab first.
                    </Text>
                  )}
                </Input.Wrapper>
              )}

              <div className={classes.fieldGrid}>
                <fieldset disabled={isResigned} className={classes.unstyledFieldset}>
                  {renderDepartmentField()}
                  {employee ? (
                    <TextInput
                      label="Position"
                      variant="filled"
                      value={draft.position || '—'}
                      description={positionNote}
                      inputWrapperOrder={NOTE_BELOW}
                      disabled
                      classNames={{ input: classes.lockedInput }}
                    />
                  ) : (
                    <Select
                      label="Position"
                      placeholder={positionOptions.length ? 'Choose a position' : 'No positions for this department yet'}
                      variant="filled"
                      data={positionOptions.map((p) => ({ value: p.name, label: p.suffix ? `${p.name} (${p.suffix})` : p.name }))}
                      value={draft.position || null}
                      onChange={(value) => set({ position: value ?? '' })}
                      disabled={positionOptions.length === 0}
                      description={positionNote}
                      inputWrapperOrder={NOTE_BELOW}
                      searchable
                      clearable
                    />
                  )}
                </fieldset>

                {/* Can stay blank until it's found out: it then shows "Not set" in the list, and neither
                    Probationary nor Regular. Not locked while Resigned, like the status. */}
                <TextInput
                  label="Date hired"
                  type="date"
                  variant="filled"
                  description={
                    employee
                      ? draft.dateHired
                        ? ended
                          ? serviceLength(draft, statuses)
                            ? `Ended · ${serviceLength(draft, statuses)} of service`
                            : 'Ended'
                          : `${empType ?? ''}${empType ? ' · ' : ''}${lengthOfService(draft.dateHired)}`
                        : "Not set yet — enter it once it's known"
                      : "Their status takes effect on this date too. Leave blank if it isn't known yet."
                  }
                  inputWrapperOrder={NOTE_BELOW}
                  value={draft.dateHired ?? ''}
                  error={errors.dateHired ?? (dateFollowsHire ? errors.statusDate : undefined)}
                  onChange={(e) => {
                    const dateHired = e.currentTarget.value;
                    set({ dateHired, ...(dateFollowsHire ? { statusDate: dateHired } : {}) });
                  }}
                />

                <fieldset disabled={isResigned} className={classes.unstyledFieldset}>
                  {/* For scheduling only: the departments whose schedules (and presets) they can be put
                      on — always their own (it can't be taken off), and any others added here. */}
                  <MultiSelect
                    label="Scheduling departments"
                    description="Always their own; add others whose schedules they can be put on."
                    inputWrapperOrder={NOTE_BELOW}
                    placeholder={schedulingIds.length === 0 ? 'Choose departments' : undefined}
                    variant="filled"
                    data={departmentSelectData(departments)}
                    value={schedulingIds}
                    onChange={(value) => set({ scheduleDepartmentIds: value.filter((id) => id !== draft.departmentId) })}
                    error={errors.scheduleDepartmentIds}
                    searchable
                    hidePickedOptions
                    className={classes.wideField}
                  />
                  <Input.Wrapper
                    label="Shift codes"
                    description="The codes they can be given in a schedule."
                    inputWrapperOrder={NOTE_BELOW}
                  >
                    <Button
                      variant="default"
                      fullWidth
                      justify="space-between"
                      rightSection={
                        <Text span size="xs" c="dimmed">
                          Edit
                        </Text>
                      }
                      onClick={() => setEditingShifts(true)}
                    >
                      {shiftCodeCount} {shiftCodeCount === 1 ? 'code' : 'codes'}
                    </Button>
                  </Input.Wrapper>
                </fieldset>
              </div>
            </FormSection>

            <FormSection
              title="Salary"
              badge={
                draft.salaryOverride && (
                  <Badge variant="light" color={STATUS_COLORS.neutral} size="sm" radius="sm" tt="none">
                    Custom
                  </Badge>
                )
              }
            >
              <fieldset disabled={isResigned} className={classes.unstyledFieldset}>
                <Stack gap="sm">
                  <div>
                    <Text size="sm" fw={500}>
                      {salaryText(salary)}
                    </Text>
                    <Text size="xs" c="dimmed">
                      {draft.salaryOverride
                        ? salaryClassification
                          ? `Their own salary. Their position's classification pays ${salaryLabel(salaryClassification)}.`
                          : 'Their own salary. Their position has no salary classification.'
                        : salaryClassification
                          ? `From their position's classification, ${salaryClassification.name}.`
                          : selectedPosition
                            ? 'Their position has no salary classification.'
                            : 'No position yet, so no salary classification.'}
                    </Text>
                  </div>
                  <Switch
                    label="Set a salary for this employee"
                    description="Replaces their position's classification for this employee only."
                    checked={Boolean(draft.salaryOverride)}
                    onChange={(e) => toggleSalaryOverride(e.currentTarget.checked)}
                  />
                  {draft.salaryOverride && (
                    <>
                      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
                        <NumberInput
                          label="Monthly salary"
                          placeholder="e.g. 20000"
                          variant="filled"
                          prefix="₱"
                          thousandSeparator=","
                          decimalScale={2}
                          min={0}
                          hideControls
                          value={draft.salaryOverride.amount ?? ''}
                          onChange={(value) => setSalaryOverride({ amount: value })}
                          error={Boolean(errors.salaryOverride)}
                        />
                        <NumberInput
                          label="Daily rate"
                          description="Optional, entered as is."
                          placeholder="e.g. 900"
                          variant="filled"
                          prefix="₱"
                          thousandSeparator=","
                          decimalScale={2}
                          min={0}
                          hideControls
                          value={draft.salaryOverride.dailyRate ?? ''}
                          onChange={(value) => setSalaryOverride({ dailyRate: value })}
                          error={Boolean(errors.salaryOverride)}
                        />
                      </SimpleGrid>
                      {errors.salaryOverride && (
                        <Text size="xs" c={STATUS_COLORS.danger} role="alert">
                          {errors.salaryOverride}
                        </Text>
                      )}
                      <TextInput
                        label="Reason"
                        placeholder="Optional, e.g. negotiated rate"
                        variant="filled"
                        maxLength={200}
                        value={draft.salaryOverride.reason ?? ''}
                        onChange={(e) => setSalaryOverride({ reason: e.currentTarget.value })}
                      />
                    </>
                  )}
                </Stack>
              </fieldset>
            </FormSection>

            {showLicense && (
              <FormSection
                title="PRC license"
                badge={
                  licenseStatus && (
                    <Badge variant="light" color={licenseStatus.color} size="sm" radius="sm" tt="none">
                      {licenseStatus.label}
                    </Badge>
                  )
                }
                actions={
                  // Renewing is for a license that's already on record, so only when editing someone.
                  employee && (
                    <Button
                      variant="default"
                      size="xs"
                      leftSection={<SwapIcon width={13} height={13} />}
                      onClick={openRenewal}
                      disabled={isResigned || !draft.licenseNumber.trim()}
                      title={draft.licenseNumber.trim() ? 'Record a renewal of this license' : 'Add the license number first'}
                    >
                      Renew
                    </Button>
                  )
                }
              >
                <fieldset disabled={isResigned} className={classes.unstyledFieldset}>
                <div className={classes.fieldGrid}>
                  <TextInput
                    label="License number"
                    placeholder="e.g. 0123456"
                    variant="filled"
                    value={draft.licenseNumber}
                    error={errors.licenseNumber}
                    onChange={(e) => set({ licenseNumber: e.currentTarget.value })}
                  />
                  <TextInput
                    label="Valid until"
                    type="date"
                    variant="filled"
                    description={
                      draft.licenseValidUntil
                        ? `Next renewal ${licenseDueText(draft.licenseValidUntil)} · ${formatDate(draft.licenseValidUntil)}`
                        : undefined
                    }
                    inputWrapperOrder={NOTE_BELOW}
                    value={draft.licenseValidUntil}
                    error={errors.licenseValidUntil}
                    onChange={(e) => set({ licenseValidUntil: e.currentTarget.value })}
                  />
                </div>
                </fieldset>
              </FormSection>
            )}

            <FormSection title="Remarks">
              <Textarea
                aria-label="Remarks"
                placeholder="Notes about this employee — anything worth knowing that has no field of its own"
                variant="filled"
                autosize
                minRows={2}
                maxRows={8}
                maxLength={2000}
                value={draft.remarks ?? ''}
                error={errors.remarks}
                onChange={(e) => set({ remarks: e.currentTarget.value })}
              />
            </FormSection>

            {hasHistory && (
              <FormSection title="History">
                <div className={classes.historyGrid}>
                  {draft.positionHistory?.length > 0 && (
                    <fieldset disabled={isResigned} className={classes.unstyledFieldset}>
                    <HistoryBlock title="Transfers" count={draft.positionHistory.length}>
                  <div className={classes.timeline}>
                    {[...draft.positionHistory]
                      .reverse()
                      .map((entry, index) => {
                        const positionRowChanged = entry.fromPosition !== entry.toPosition;
                        const departmentRowChanged =
                          Boolean(entry.fromDepartment || entry.toDepartment) && entry.fromDepartment !== entry.toDepartment;

                        return (
                          <div
                            key={entry.id}
                            className={`${classes.timelineItem} ${index === 0 ? classes.current : ''}`}
                            style={{ '--dot-color': 'var(--mantine-color-indigo-6)' }}
                          >
                            <span className={classes.timelineDot} />
                            <Group gap={8} justify="space-between" wrap="wrap" align="flex-start">
                              <Stack gap={4}>
                                {positionRowChanged && (
                                  <Group gap={6} wrap="wrap" align="center">
                                    {entry.fromPosition && (
                                      <>
                                        <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
                                          {entry.fromPosition}
                                        </Badge>
                                        <Text size="xs" c="dimmed">
                                          →
                                        </Text>
                                      </>
                                    )}
                                    <Badge variant="light" color="indigo" size="sm" radius="sm" tt="none">
                                      {entry.toPosition || 'none'}
                                    </Badge>
                                  </Group>
                                )}
                                {departmentRowChanged && (
                                  <Group gap={6} wrap="wrap" align="center">
                                    {entry.fromDepartment && (
                                      <>
                                        <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
                                          {entry.fromDepartment}
                                        </Badge>
                                        <Text size="xs" c="dimmed">
                                          →
                                        </Text>
                                      </>
                                    )}
                                    <Badge variant="light" color="teal" size="sm" radius="sm" tt="none">
                                      {entry.toDepartment || 'none'}
                                    </Badge>
                                  </Group>
                                )}
                                {index === 0 && (
                                  <Badge variant="dot" color="indigo" size="sm" radius="sm" tt="none" style={{ width: 'fit-content' }}>
                                    Current
                                  </Badge>
                                )}
                              </Stack>
                              <Group gap={4} wrap="nowrap">
                                <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                                  {formatDate(entry.date)}
                                </Text>
                                {index === 0 && (
                                  <ActionIcon
                                    variant="subtle"
                                    color="red"
                                    size="sm"
                                    aria-label="Revert this position/department change"
                                    title="Revert this change"
                                    onClick={askUndoTransfer}
                                  >
                                    <XIcon width={12} height={12} />
                                  </ActionIcon>
                                )}
                              </Group>
                            </Group>
                            {entry.remarks && (
                              <Text size="xs" c="dimmed" mt={4}>
                                {entry.remarks}
                              </Text>
                            )}
                          </div>
                        );
                      })}
                  </div>
                    </HistoryBlock>
                    </fieldset>
                  )}

                  {draft.statusHistory?.length > 0 && (
                    <HistoryBlock title="Status changes" count={draft.statusHistory.length}>
                  <div className={classes.timeline}>
                    {[...draft.statusHistory]
                      .reverse()
                      .map((entry, index) => {
                        const color = getStatusColor(statuses, entry.toStatus);
                        return (
                          <div
                            key={entry.id}
                            className={`${classes.timelineItem} ${index === 0 ? classes.current : ''}`}
                            style={{ '--dot-color': `var(--mantine-color-${color}-6)` }}
                          >
                            <span className={classes.timelineDot} />
                            <Group gap={8} justify="space-between" wrap="wrap" align="flex-start">
                              <Group gap={6} wrap="wrap" align="center">
                                {entry.fromStatus && (
                                  <>
                                    <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
                                      {entry.fromStatus}
                                    </Badge>
                                    <Text size="xs" c="dimmed">
                                      →
                                    </Text>
                                  </>
                                )}
                                <Badge variant="light" color={color} size="sm" radius="sm" tt="none">
                                  {entry.toStatus || 'none'}
                                </Badge>
                                {index === 0 && (
                                  <Badge variant="dot" color={color} size="sm" radius="sm" tt="none">
                                    Current
                                  </Badge>
                                )}
                              </Group>
                              <Group gap={4} wrap="nowrap">
                                <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                                  {formatDate(entry.date)}
                                </Text>
                                {index === 0 && (
                                  <ActionIcon
                                    variant="subtle"
                                    color="red"
                                    size="sm"
                                    aria-label="Revert this status change"
                                    title="Revert this change"
                                    onClick={askUndoStatus}
                                  >
                                    <XIcon width={12} height={12} />
                                  </ActionIcon>
                                )}
                              </Group>
                            </Group>
                            {entry.remarks && (
                              <Text size="xs" c="dimmed" mt={4}>
                                {entry.remarks}
                              </Text>
                            )}
                          </div>
                        );
                      })}
                  </div>
                    </HistoryBlock>
                  )}

                  {showLicense && (draft.licenseHistory?.length ?? 0) > 0 && (
                    <fieldset disabled={isResigned} className={classes.unstyledFieldset}>
                    <HistoryBlock title="License renewals" count={draft.licenseHistory.length}>
                  <div className={classes.timeline}>
                    {[...draft.licenseHistory].reverse().map((entry, index) => (
                      <div
                        key={entry.id}
                        className={`${classes.timelineItem} ${index === 0 ? classes.current : ''}`}
                        style={{ '--dot-color': 'var(--mantine-color-teal-6)' }}
                      >
                        <span className={classes.timelineDot} />
                        <Group gap={8} justify="space-between" wrap="wrap" align="flex-start">
                          <Group gap={6} wrap="wrap" align="center">
                            <Badge variant="light" color="teal" size="sm" radius="sm" tt="none">
                              Renewed
                            </Badge>
                            <Text size="xs">
                              {entry.fromValidUntil ? formatDate(entry.fromValidUntil) : 'No prior expiry'}
                            </Text>
                            <Text size="xs" c="dimmed">
                              →
                            </Text>
                            <Text size="xs" fw={600}>
                              {formatDate(entry.toValidUntil)}
                            </Text>
                            {index === 0 && (
                              <Badge variant="dot" color="teal" size="sm" radius="sm" tt="none">
                                Current
                              </Badge>
                            )}
                          </Group>
                          <Group gap={4} wrap="nowrap">
                            <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                              {formatDate(entry.date)}
                            </Text>
                            {index === 0 && (
                              <ActionIcon
                                variant="subtle"
                                color="red"
                                size="sm"
                                aria-label="Revert this renewal"
                                title="Revert this renewal"
                                onClick={askUndoRenewal}
                              >
                                <XIcon width={12} height={12} />
                              </ActionIcon>
                            )}
                          </Group>
                        </Group>
                        {entry.remarks && (
                          <Text size="xs" c="dimmed" mt={4}>
                            {entry.remarks}
                          </Text>
                        )}
                      </div>
                    ))}
                  </div>
                    </HistoryBlock>
                    </fieldset>
                  )}
                </div>
              </FormSection>
            )}
          </div>

          {employee && (
            <aside className={classes.aside}>
              <FormSection
                title="Leave credits"
                actions={
                  <>
                    <Button variant="default" size="xs" onClick={() => setLeaveHistoryOpen(true)} disabled={isResigned}>
                      History
                    </Button>
                    <Button variant="default" size="xs" onClick={openAddLeaveCredit} disabled={isResigned}>
                      Add
                    </Button>
                  </>
                }
              >
                <div className={classes.leaveBalance}>
                  <Text className={classes.leaveNumber} c={remainingLeaveCredits > 0 ? undefined : 'dimmed'}>
                    {formatLeaveCredits(remainingLeaveCredits)}
                  </Text>
                  <Text size="sm" c="dimmed">
                    remaining
                  </Text>
                  {empType && (
                    <Badge variant="light" color={empType === 'Regular' ? 'blue' : 'orange'} size="sm" radius="sm" tt="none">
                      {empType}
                    </Badge>
                  )}
                </div>
                <Text size="xs" c="dimmed">
                  Regular employees accrue {formatLeaveCredits(baseLeaveCredits)} a year (set from the Status tab). A
                  credit is deducted automatically whenever a leave-consuming shift is scheduled (set from the Shift Codes
                  tab).
                </Text>
              </FormSection>

              <FormSection
                title="Compliance documents"
                badge={
                  <Badge
                    variant="light"
                    color={complianceColor}
                    size="sm"
                    radius="sm"
                    tt="none"
                    leftSection={compliancePercent === 100 ? <CheckCircleIcon width={12} height={12} /> : null}
                  >
                    {complianceDone}/{COMPLIANCE_DOCS.length} attached
                  </Badge>
                }
              >
                <fieldset disabled={isResigned} className={classes.unstyledFieldset}>
                <Stack gap={6}>
                  <Progress value={compliancePercent} color={complianceColor} size="sm" radius="xl" className={classes.fillIn} />
                  <Text size="xs" c="dimmed">
                    {compliancePercent === 100
                      ? 'All set — every document on the checklist is on file.'
                      : "All optional — attach what's on hand now, add the rest later."}
                  </Text>
                </Stack>

                {/* One column in the side column, several once it sits below the record at full width
                    (see .complianceGrid). */}
                <div className={classes.complianceGrid}>
                  {COMPLIANCE_DOCS.map((doc) => (
                    <div key={doc.key} className={classes.complianceField}>
                      <AttachmentField
                        label={doc.label}
                        value={draft.complianceDocs[doc.key]}
                        onChange={(file) => setComplianceDoc(doc.key, file)}
                      />
                    </div>
                  ))}
                </div>

                <Stack gap={8}>
                  <Divider label="Additional documents" labelPosition="left" />
                  <Text size="xs" c="dimmed">
                    Anything else worth keeping on file. Each one is named when it's added.
                  </Text>
                  {draft.otherAttachments.map((attachment) => (
                    <CustomAttachmentRow
                      key={attachment.id}
                      label={attachment.label}
                      file={attachment.file}
                      onFileChange={(file) => setOtherAttachmentFile(attachment.id, file)}
                      onRemove={() => setRemovingDocument(attachment)}
                    />
                  ))}
                  <Button
                    variant="default"
                    size="compact-sm"
                    leftSection={<PlusIcon width={14} height={14} />}
                    onClick={() => setAddingDocument(true)}
                    className={classes.addDocument}
                  >
                    Add document
                  </Button>
                </Stack>
                </fieldset>
              </FormSection>
            </aside>
          )}
        </div>
        </div>

        <DocumentViewerModal
          file={draft.idPicture}
          title="ID picture"
          opened={viewingIdPicture}
          onClose={() => setViewingIdPicture(false)}
        />
        <ConfirmDeleteModal
          opened={removingIdPicture}
          title="Remove the ID picture?"
          description="It's removed from this employee when you save the form."
          confirmLabel="Remove"
          onCancel={() => setRemovingIdPicture(false)}
          onConfirm={() => {
            set({ idPicture: null });
            setRemovingIdPicture(false);
          }}
        />

        <Modal
          opened={transferOpen}
          onClose={() => setTransferOpen(false)}
          title={
            <Group gap={8} align="center">
              <SwapIcon width={16} height={16} />
              <Text fw={600}>Transfer employee</Text>
            </Group>
          }
          centered
          radius="lg"
        >
          <Stack gap="lg">
            <Stack gap="xs">
              <Stack gap={8}>
                <Text size="xs" fw={700} c="dimmed" tt="uppercase">
                  Current
                </Text>
                <Paper radius="md" p="md" className={classes.comparePanel}>
                  <Stack gap={10}>
                    <div>
                      <Text size="xs" c="dimmed">
                        Department
                      </Text>
                      <Text size="sm" fw={600}>
                        {departmentName(draft.departmentId) || 'None'}
                      </Text>
                    </div>
                    <div>
                      <Text size="xs" c="dimmed">
                        Position
                      </Text>
                      <Text size="sm" fw={600}>
                        {draft.position || 'None'}
                      </Text>
                    </div>
                  </Stack>
                </Paper>
              </Stack>

              <div className={classes.compareArrow}>
                <ArrowDownIcon width={16} height={16} />
              </div>

              <Stack gap={8}>
                <Text size="xs" fw={700} c="teal" tt="uppercase">
                  New
                </Text>
                <Paper radius="md" p="md" className={classes.compareNewPanel}>
                  <Stack gap={8}>
                    <Select
                      label="Department"
                      placeholder="Choose a department"
                      variant="filled"
                      data={departmentSelectData(departments)}
                      value={transferDeptId || null}
                      onChange={changeTransferDepartment}
                      clearable={!positionRequired}
                      allowDeselect={!positionRequired}
                      disabled={departments.length === 0}
                    />
                    <Select
                      label="Position"
                      placeholder={transferPositionOptions.length ? 'Choose a position' : 'No positions for this department yet'}
                      variant="filled"
                      data={transferPositionOptions.map((p) => ({ value: p.name, label: p.suffix ? `${p.name} (${p.suffix})` : p.name }))}
                      value={transferPosition || null}
                      onChange={(value) => setTransferPosition(value ?? '')}
                      disabled={transferPositionOptions.length === 0}
                      searchable
                      clearable
                    />
                  </Stack>
                </Paper>
              </Stack>
            </Stack>

            {(transferDeptId !== draft.departmentId || transferPosition !== draft.position) && (
              <Textarea
                label="Remarks (optional)"
                description="Why is this employee being transferred? Shown on the Transfer timeline."
                placeholder="e.g. Covering the ICU while it's short-staffed"
                variant="filled"
                autosize
                minRows={2}
                maxLength={500}
                value={transferRemarks}
                onChange={(e) => setTransferRemarks(e.currentTarget.value)}
              />
            )}

            <Group justify="flex-end" gap="xs">
              <Button variant="default" onClick={() => setTransferOpen(false)}>
                Cancel
              </Button>
              <Button onClick={confirmTransfer} disabled={positionRequired && !transferDeptId}>
                Confirm transfer
              </Button>
            </Group>
          </Stack>
        </Modal>

        <Modal
          opened={statusModalOpen}
          onClose={() => setStatusModalOpen(false)}
          title={
            <Group gap={8} align="center">
              <ClockIcon width={16} height={16} />
              <Text fw={600}>Update status</Text>
            </Group>
          }
          centered
          radius="lg"
        >
          <Stack gap="lg">
            <Stack gap="xs">
              <Stack gap={8}>
                <Text size="xs" fw={700} c="dimmed" tt="uppercase">
                  Current
                </Text>
                <Paper radius="md" p="md" className={classes.comparePanel} style={{ display: 'flex', alignItems: 'center' }}>
                  <Badge variant="light" color={getStatusColor(statuses, draft.status)} size="lg" radius="sm" tt="none">
                    {draft.status || 'None'}
                  </Badge>
                </Paper>
              </Stack>

              <div className={classes.compareArrow}>
                <ArrowDownIcon width={16} height={16} />
              </div>

              <Stack gap={8}>
                <Text size="xs" fw={700} c="teal" tt="uppercase">
                  New
                </Text>
                <Paper radius="md" p="md" className={classes.compareNewPanel}>
                  <Stack gap={8}>
                    <Select
                      label="Status"
                      placeholder={statuses.length ? 'Choose a status' : 'No statuses yet'}
                      variant="filled"
                      data={statuses.map((s) => s.name)}
                      value={statusPick || null}
                      onChange={(value) => setStatusPick(value ?? '')}
                      clearable
                    />
                    <TextInput
                      label="Effective date"
                      type="date"
                      variant="filled"
                      description="When this status took effect"
                      value={statusDatePick}
                      onChange={(e) => setStatusDatePick(e.currentTarget.value)}
                    />
                  </Stack>
                </Paper>
              </Stack>
            </Stack>

            {statusPick !== draft.status && (
              <Textarea
                label="Remarks (optional)"
                description={`Why is the status changing from ${draft.status || 'none'} to ${statusPick || 'none'}?`}
                placeholder="e.g. Approved maternity leave starting next week"
                variant="filled"
                autosize
                minRows={2}
                value={statusRemarksPick}
                onChange={(e) => setStatusRemarksPick(e.currentTarget.value)}
              />
            )}

            <Group justify="flex-end" gap="xs">
              <Button variant="default" onClick={() => setStatusModalOpen(false)}>
                Cancel
              </Button>
              <Button onClick={confirmStatusUpdate} disabled={!statusDatePick}>
                Confirm
              </Button>
            </Group>
          </Stack>
        </Modal>

        <Modal
          opened={leaveHistoryOpen}
          onClose={() => setLeaveHistoryOpen(false)}
          title={<Text fw={600}>Leave credit history</Text>}
          centered
          radius="lg"
        >
          <Stack gap="md">
            <Stack gap={6}>
              <Text size="xs" fw={600} c="dimmed">
                Consumed ({consumedDates.length})
              </Text>
              {consumedDates.length === 0 ? (
                <Text size="xs" c="dimmed">
                  None yet — scheduling a leave-consuming shift for them will list it here.
                </Text>
              ) : (
                <div className={classes.consumedList}>
                  {consumedDates.map((entry) => (
                    <div key={entry.date} className={classes.consumedRow}>
                      <span className={classes.consumedDot} />
                      <Text size="sm" fw={600} className={classes.consumedDate}>
                        {formatDate(entry.date)}
                      </Text>
                      <Text size="sm" c="dimmed" flex={1} truncate>
                        {entry.name}
                      </Text>
                      <Badge variant="light" color="gray" size="sm" radius="sm" tt="none">
                        {entry.code}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </Stack>

            <Divider label="Added" labelPosition="left" />

            {draft.leaveCreditHistory.length === 0 ? (
              <Text size="xs" c="dimmed">
                Nothing added by hand yet.
              </Text>
            ) : (
              <div className={classes.timeline}>
                {[...draft.leaveCreditHistory]
                  .reverse()
                  .map((entry) => (
                    <div
                      key={entry.id}
                      className={classes.timelineItem}
                      style={{ '--dot-color': 'var(--mantine-color-teal-6)' }}
                    >
                      <span className={classes.timelineDot} />
                      <Group justify="space-between" wrap="wrap" align="flex-start">
                        <Group gap={6} wrap="wrap" align="center">
                          <Badge variant="light" color="teal" size="sm" radius="sm" tt="none">
                            +{formatLeaveCredits(entry.delta)}
                          </Badge>
                          <Text size="sm">{entry.description}</Text>
                          <ActionIcon
                            variant="subtle"
                            color="red"
                            size="sm"
                            aria-label="Delete this added credit"
                            onClick={() => askUndoLeaveCredit(entry)}
                          >
                            <XIcon width={12} height={12} />
                          </ActionIcon>
                        </Group>
                        <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>
                          {formatDate(entry.date)}
                        </Text>
                      </Group>
                    </div>
                  ))}
              </div>
            )}

            <Group justify="flex-end">
              <Button variant="default" onClick={() => setLeaveHistoryOpen(false)}>
                Close
              </Button>
            </Group>
          </Stack>
        </Modal>

        <Modal
          opened={addLeaveOpen}
          onClose={() => setAddLeaveOpen(false)}
          title={<Text fw={600}>Add leave credit</Text>}
          centered
          radius="lg"
        >
          <Stack gap="md">
            <Group align="flex-end" gap="xs" wrap="wrap">
              <NumberInput
                label="Amount"
                variant="filled"
                min={0.5}
                step={0.5}
                decimalScale={1}
                w={100}
                value={adjAmount}
                onChange={setAdjAmount}
              />
              <TextInput
                label="Description"
                placeholder="e.g. Converted overtime to leave"
                variant="filled"
                value={adjDescription}
                onChange={(e) => setAdjDescription(e.currentTarget.value)}
                flex={1} miw={200}
              />
            </Group>
            {adjError && (
              <Text size="xs" c="red" mt={-8}>
                {adjError}
              </Text>
            )}
            <Group justify="flex-end" gap="xs">
              <Button variant="default" onClick={() => setAddLeaveOpen(false)}>
                Cancel
              </Button>
              <Button onClick={addLeaveCreditEntry}>Add</Button>
            </Group>
          </Stack>
        </Modal>

        <Modal
          opened={renewOpen}
          onClose={() => setRenewOpen(false)}
          title={<Text fw={600}>Renew PRC license</Text>}
          centered
          radius="lg"
        >
          <Stack gap="md">
            <Text size="sm" c="dimmed">
              Currently valid until {draft.licenseValidUntil ? formatDate(draft.licenseValidUntil) : 'no date on record'}.
              Renewals are usually for {LICENSE_RENEWAL_YEARS} years.
            </Text>
            <Group align="flex-start" grow>
              <TextInput
                label="Renewed on"
                type="date"
                variant="filled"
                value={renewal.renewedOn}
                error={renewalErrors.renewedOn}
                onChange={(e) => {
                  // Read before the updater runs — currentTarget is null by the time React calls it.
                  const { value } = e.currentTarget;
                  setRenewal((r) => ({ ...r, renewedOn: value }));
                }}
              />
              <TextInput
                label="New valid until"
                type="date"
                variant="filled"
                value={renewal.newValidUntil}
                error={renewalErrors.newValidUntil}
                onChange={(e) => {
                  // Read before the updater runs — currentTarget is null by the time React calls it.
                  const { value } = e.currentTarget;
                  setRenewal((r) => ({ ...r, newValidUntil: value }));
                }}
              />
            </Group>
            <TextInput
              label="Remarks (optional)"
              placeholder="e.g. Renewed online, receipt no. 12345"
              variant="filled"
              value={renewal.remarks}
              onChange={(e) => {
                  // Read before the updater runs — currentTarget is null by the time React calls it.
                  const { value } = e.currentTarget;
                  setRenewal((r) => ({ ...r, remarks: value }));
                }}
            />
            <Group justify="flex-end" gap="xs">
              <Button variant="default" onClick={() => setRenewOpen(false)}>
                Cancel
              </Button>
              <Button onClick={confirmRenewal}>Renew license</Button>
            </Group>
          </Stack>
        </Modal>

        <Modal
          opened={reviewOpen}
          onClose={() => setReviewOpen(false)}
          title={<Text fw={600}>Review changes</Text>}
          centered
          radius="lg"
        >
          <Stack gap="md">
            {changeSummary.length === 0 ? (
              <Text size="sm" c="dimmed">
                No changes that affect scheduling, history or documents — saving the latest details.
              </Text>
            ) : (
              <Stack gap="sm">
                {changeSummary.map((change) => (
                  <div key={change.label}>
                    <Text size="xs" fw={700} c="dimmed" tt="uppercase">
                      {change.label}
                    </Text>
                    <Text size="sm">{change.detail}</Text>
                    {change.pictures && (
                      <Group gap="sm" mt={6} wrap="nowrap">
                        <Avatar src={change.pictures.before} size={56} radius="md" variant="light" alt="Before">
                          <Text size="xs" c="dimmed">None</Text>
                        </Avatar>
                        <ArrowRightIcon width={16} height={16} />
                        <Avatar src={change.pictures.after} size={56} radius="md" variant="light" alt="After">
                          <Text size="xs" c="dimmed">None</Text>
                        </Avatar>
                      </Group>
                    )}
                  </div>
                ))}
              </Stack>
            )}

            <Group justify="flex-end" gap="xs">
              <Button variant="default" onClick={() => setReviewOpen(false)}>
                Cancel
              </Button>
              <Button onClick={confirmSave}>Confirm</Button>
            </Group>
          </Stack>
        </Modal>

        {/* zIndex above the Leave credit history dialog, which an undo can be opened from. */}
        <Modal
          opened={undoTarget !== null}
          onClose={() => setUndoTarget(null)}
          title={<Text fw={600}>{undoTarget?.title}</Text>}
          centered
          radius="lg"
          size="sm"
          zIndex={400}
        >
          <Text size="sm" c="dimmed">
            {undoTarget?.description}
          </Text>
          <Text size="xs" c="dimmed" mt="xs" mb="md">
            Nothing is saved until you save the form.
          </Text>
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setUndoTarget(null)}>
              Cancel
            </Button>
            <Button color="red" onClick={confirmUndo}>
              Undo
            </Button>
          </Group>
        </Modal>

        <EmployeeShiftsDialog
          opened={editingShifts}
          shiftCodes={shiftCodes}
          departmentId={draft.departmentId}
          departments={departments}
          value={{ shiftCodeIds: draft.shiftCodeIds, shiftRanges: draft.shiftRanges }}
          onApply={({ shiftCodeIds, shiftRanges }) => set({ shiftCodeIds, shiftRanges })}
          onClose={() => setEditingShifts(false)}
        />
        {employee && (
          <>
            <AddDocumentModal
              opened={addingDocument}
              existingNames={draft.otherAttachments.map((a) => a.label)}
              onAdd={addOtherAttachment}
              onClose={() => setAddingDocument(false)}
            />
            <ConfirmDeleteModal
              opened={removingDocument !== null}
              title={`Delete ${removingDocument?.label.trim() || 'this document'}?`}
              description="It's removed from this employee when you save the form."
              onCancel={() => setRemovingDocument(null)}
              onConfirm={() => {
                removeOtherAttachment(removingDocument.id);
                setRemovingDocument(null);
              }}
            />
          </>
        )}

        {formError && (
          <Alert color={STATUS_COLORS.danger} variant="light" radius="md" role="alert">
            {formError}
          </Alert>
        )}

        {/* Field errors can sit anywhere in this long form — say so next to the button. */}
        {hasErrors(errors) && !formError && (
          <Text size="sm" c="red" ta="right" role="alert">
            Please fix the highlighted fields.
          </Text>
        )}

        {!readOnly && (
          <Group justify="space-between" wrap="nowrap" gap="sm" mt="xs" preventGrowOverflow={false} className={classes.actions}>
            {/* A save's outcome is a notification (notify); here, only what's still unsaved. */}
            <Text size="sm" c={STATUS_COLORS.warning} fw={600} role="status" className={classes.actionsNotice}>
              {dirty && 'Pending save'}
            </Text>
            <Group gap="sm" wrap="nowrap" preventGrowOverflow={false} className={classes.actionsButtons}>
              <Button variant="default" onClick={onCancel}>
                Cancel
              </Button>
              <Button type="submit" loading={saving}>
                {employee ? 'Save changes' : 'Add employee'}
              </Button>
            </Group>
          </Group>
        )}
      </Stack>
      </fieldset>
    </form>
  );
}

/**
 * One section of the form: a heading (with an optional `badge` beside it and `actions` at the right),
 * then its fields. Sections are set apart by a rule above each one (EmployeeForm.module.css), not
 * boxed in cards.
 */
function FormSection({ title, badge, actions, children }) {
  return (
    <section className={classes.section}>
      <div className={classes.sectionHead}>
        <Group gap={8} wrap="nowrap" className={classes.sectionTitle}>
          <Title order={3} size="h5">
            {title}
          </Title>
          {badge}
        </Group>
        {actions && (
          <Group gap="xs" wrap="nowrap" className={classes.sectionActions}>
            {actions}
          </Group>
        )}
      </div>
      {children}
    </section>
  );
}

/** One timeline in the History section: a small heading with its count, then the entries. */
function HistoryBlock({ title, count, children }) {
  return (
    <div className={classes.historyBlock}>
      <Group gap={6} align="center" mb={6}>
        <ClockIcon width={14} height={14} />
        <Text size="sm" fw={600}>
          {title}
        </Text>
        <Badge variant="light" color="gray" size="xs" radius="sm" tt="none">
          {count}
        </Badge>
      </Group>
      {children}
    </div>
  );
}
