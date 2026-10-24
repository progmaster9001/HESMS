import { usePermissions } from '../Layout/PermissionsContext';
import { useEffect, useRef, useState } from 'react';
import DataState from '../components/DataState';
import useAsyncAction from '../hooks/useAsyncAction';
import { useEmployeeDirectory } from '../hooks/useEmployees';
import { usePositions } from '../hooks/usePositions';
import { useShiftCodes } from '../hooks/useShiftCodes';
import SchedulePrint from '../ScheduleTable/SchedulePrint';
import { PrinterIcon } from '../ShiftCodeManager/Icons';
import { MAX_TEST_EMPLOYEES, TEST_PRINT_DEFAULTS, buildTestPrint } from './testPrint';
import Modal from '../components/Modal';
import PageCard from '../components/PageCard';
import PageHeader from '../components/PageHeader';
import { savePrintSettings, usePrintSettings } from '../hooks/useSettings';
import { isSignatoryEligible, printedName, standingSignatoryLines } from '../ScheduleTable/scheduleUtils';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  FileButton,
  Group,
  NumberInput,
  Select,
  SegmentedControl,
  SimpleGrid,
  Slider,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core';
import { PrintHeader, PrintSignatories } from './PrintPage';
import {
  DEFAULT_PRINT_SETTINGS,
  APPROVER_LABEL,
  MAX_IMAGE_BYTES,
  MAX_SIGNATORIES,
  PAGE_MARGIN_MM,
  PAPER_SIZES,
  SIGNATORY_LABELS,
  fileToDataUrl,
  previewSignatories,
  getPaper,
  scheduleSignatorySlots,
  signatoryLabel,
  NAME_CASES,
  NAME_FORMATS,
} from '../ScheduleTable/printUtilsProperties';
import classes from './PrintSettings.module.css';
import { STATUS_COLORS } from '../theme/status';
import { notify } from '../components/notify';

const paperOptions = Object.entries(PAPER_SIZES).map(([value, paper]) => ({ value, label: paper.label }));

function Section({ title, description, children }) {
  return (
    <div>
      <Text size="sm" fw={600}>
        {title}
      </Text>
      {description && (
        <Text size="xs" c="dimmed">
          {description}
        </Text>
      )}
      <div className={classes.sectionBody}>{children}</div>
    </div>
  );
}

/**
 * Standalone screen (not a modal) for editing what appears on a printed schedule:
 * the header image, page and title, and the signatories: the labels of those picked per schedule,
 * up to two standing signatories (on every schedule while switched on) and the approver.
 *
 * Edits are a local draft — the preview follows them live — until Save (PUT /settings/print);
 * only then do printed schedules (on every device) use them. Discard throws the draft away, and
 * Reset to defaults fills the form with the defaults (still to be saved).
 *
 * <PrintSettings />
 */
export default function PrintSettings() {
  const print = usePrintSettings();
  return (
    <DataState state={print} loadingLabel="Loading print settings…" errorTitle="Unable to load print settings." card>
      {() => <PrintSettingsForm saved={print.settings} />}
    </DataState>
  );
}

const FIELDS = Object.keys(DEFAULT_PRINT_SETTINGS);
// The labels and standing signatories are lists: compared by content.
const sameSettings = (a, b) => FIELDS.every((key) => a[key] === b[key] || JSON.stringify(a[key]) === JSON.stringify(b[key]));
const todayKey = () => new Date().toISOString().slice(0, 10);
// Shown under the Names choices, as it would print.
const SAMPLE_EMPLOYEE = { firstName: 'Juan', middleName: 'Tomas', lastName: 'dela Cruz', name: 'Juan Tomas dela Cruz' };

function PrintSettingsForm({ saved }) {
  const [settings, setSettings] = useState(saved); // the draft the form and preview show
  const [imageError, setImageError] = useState('');
  const save = useAsyncAction();
  const paper = getPaper(settings.paper);
  const signatoryBottom = settings.signatoryBottom ?? DEFAULT_PRINT_SETTINGS.signatoryBottom; // mm above the paper's edge
  // Who can be a standing signatory: anyone in a position that can sign.
  const directory = useEmployeeDirectory();
  const positions = usePositions();
  const shiftCodes = useShiftCodes();
  // Test print: a made-up schedule (new every time) printed with the settings as they are in the form.
  // Its dialog sets how many employees and signatories, and what's included.
  const [testPrint, setTestPrint] = useState(null); // { …SchedulePrint props, requestId }
  const [testOpen, setTestOpen] = useState(false);
  const [testOptions, setTestOptions] = useState(() => ({
    ...TEST_PRINT_DEFAULTS,
    holidays: saved.showHolidays !== false,
    legend: saved.showLegend !== false,
    positions: saved.showPositions !== false,
  }));
  const setTestOption = (patch) => setTestOptions((o) => ({ ...o, ...patch }));
  const handleTestPrint = () => {
    setTestOpen(false);
    setTestPrint((current) => ({
      ...buildTestPrint({ settings, shiftCodes: shiftCodes.data, positions: positions.data, options: testOptions }),
      requestId: (current?.requestId ?? 0) + 1,
    }));
  };
  const signers = directory.data.filter((employee) => isSignatoryEligible(positions.data, employee));
  const slots = scheduleSignatorySlots(settings);
  // Print Settings privileges (Users > Access matrix): without Edit the controls are locked and the
  // preview is just for looking at.
  const can = usePermissions('print');

  // The preview stays in view under the sticky toolbar while the settings scroll: it needs the
  // toolbar's height, which changes (the "Unsaved changes" line, wrapping on a narrow window).
  const toolbarRef = useRef(null);
  const [toolbarHeight, setToolbarHeight] = useState(0);
  useEffect(() => {
    const toolbar = toolbarRef.current;
    if (!toolbar) return undefined;
    const observer = new ResizeObserver(() => setToolbarHeight(toolbar.offsetHeight));
    observer.observe(toolbar);
    return () => observer.disconnect();
  }, []);

  // When the saved settings change underneath (someone saved them on another device), follow
  // them — unless there are unsaved edits here, which are never overwritten.
  const [base, setBase] = useState(saved);
  if (saved !== base) {
    setBase(saved);
    if (sameSettings(settings, base)) setSettings(saved);
  }

  const dirty = !sameSettings(settings, saved);
  const fieldErrors = getFieldErrors(save.error);
  // Checked before saving: the approver's name and position, and someone for each standing signatory switched on.
  const [approverErrors, setApproverErrors] = useState({});
  const update = (patch) => {
    setSettings((s) => ({ ...s, ...patch }));
    setApproverErrors((errors) => {
      const next = { ...errors };
      Object.keys(patch).forEach((key) => delete next[key]);
      return next;
    });
    save.reset();
  };
  // Back to the default layout; who signs isn't layout, so the approver and standing signatories are kept.
  const reset = () =>
    update({
      ...DEFAULT_PRINT_SETTINGS,
      approverName: settings.approverName,
      approverTitle: settings.approverTitle,
      standingSignatories: settings.standingSignatories,
    });
  const setLabel = (index, value) =>
    update({ signatoryLabels: SIGNATORY_LABELS.map((_, i) => (i === index ? value : signatoryLabel(settings, i))) });
  const setStanding = (index, patch) => {
    update({ standingSignatories: settings.standingSignatories.map((s, i) => (i === index ? { ...s, ...patch } : s)) });
    setApproverErrors((errors) => {
      const next = { ...errors };
      delete next[`standingSignatories.${index}.employeeId`];
      delete next[`standingSignatories.${index}.name`];
      return next;
    });
  };
  const handleSave = () => {
    const missing = {};
    if (!settings.approverName.trim()) missing.approverName = "Enter the approver's name.";
    if (!settings.approverTitle.trim()) missing.approverTitle = "Enter the approver's position.";
    settings.standingSignatories.forEach((s, i) => {
      if (!s.enabled) return;
      if (s.custom && !s.name?.trim()) missing[`standingSignatories.${i}.name`] = 'Enter who signs, or switch this off.';
      if (!s.custom && !s.employeeId) missing[`standingSignatories.${i}.employeeId`] = 'Choose who signs, or switch this off.';
    });
    setApproverErrors(missing);
    if (Object.keys(missing).length > 0) return;
    // Saved trimmed, and the form shows it trimmed too, so it matches what's saved.
    const trimmed = {
      ...settings,
      approverName: settings.approverName.trim(),
      approverTitle: settings.approverTitle.trim(),
      signatoryLabels: SIGNATORY_LABELS.map((_, i) => signatoryLabel(settings, i).trim()),
      standingSignatories: settings.standingSignatories.map((s) => ({
        ...s,
        label: s.label.trim(),
        name: (s.name ?? '').trim(),
        title: (s.title ?? '').trim(),
      })),
    };
    setSettings(trimmed);
    save.run(() => savePrintSettings(trimmed)).then((failure) => !failure && notify.success('Print settings saved'));
  };
  const handleDiscard = () => {
    setSettings(saved);
    setImageError('');
    setApproverErrors({});
    save.reset();
  };

  const handleFile = async (file) => {
    if (!file) return;
    setImageError('');

    if (!file.type.startsWith('image/')) {
      setImageError('Choose an image file (PNG, JPG, SVG or WebP).');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setImageError('That image is over 5 MB. Choose a smaller one.');
      return;
    }

    try {
      update({ headerImage: await fileToDataUrl(file) });
    } catch (error) {
      setImageError(error.message);
    }
  };

  return (
    <PageCard style={{ '--toolbar-h': `${toolbarHeight}px` }}>
      {testPrint && <SchedulePrint {...testPrint} />}
      <Modal opened={testOpen} onClose={() => setTestOpen(false)} title={<Text fw={600}>Test print</Text>} centered radius="lg">
        <Stack gap="md">
          <Text size="sm" c="dimmed">
            A made-up schedule — random names, shifts and signatories under an example logo — printed with the settings
            as they are now (saved or not). Nothing is saved.
          </Text>
          <SimpleGrid cols={2} spacing="sm">
            <NumberInput
              label="Employees"
              description={`Up to ${MAX_TEST_EMPLOYEES}`}
              variant="filled"
              min={1}
              max={MAX_TEST_EMPLOYEES}
              clampBehavior="strict"
              allowDecimal={false}
              value={testOptions.employees}
              onChange={(value) => setTestOption({ employees: Number(value) || 1 })}
            />
            <NumberInput
              label="Signatories"
              description={`Up to ${MAX_SIGNATORIES}; the last one approves`}
              variant="filled"
              min={1}
              max={MAX_SIGNATORIES}
              clampBehavior="strict"
              allowDecimal={false}
              value={testOptions.signatories}
              onChange={(value) => setTestOption({ signatories: Number(value) || 1 })}
            />
          </SimpleGrid>
          <Stack gap="xs">
            <Switch label="Holidays" checked={testOptions.holidays} onChange={(e) => setTestOption({ holidays: e.currentTarget.checked })} />
            <Switch label="Notes" checked={testOptions.notes} onChange={(e) => setTestOption({ notes: e.currentTarget.checked })} />
            <Switch label="Legend" checked={testOptions.legend} onChange={(e) => setTestOption({ legend: e.currentTarget.checked })} />
            <Switch
              label="Each employee's position"
              checked={testOptions.positions}
              onChange={(e) => setTestOption({ positions: e.currentTarget.checked })}
            />
          </Stack>
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setTestOpen(false)}>
              Cancel
            </Button>
            <Button leftSection={<PrinterIcon />} onClick={handleTestPrint}>
              Print
            </Button>
          </Group>
        </Stack>
      </Modal>
      <PageHeader
        ref={toolbarRef}
        title="Print Settings"
        meta={
          dirty && (
            <Badge variant="light" color="yellow" size="md" radius="sm" tt="none">
              Unsaved changes
            </Badge>
          )
        }
        description={
          dirty
            ? 'The preview shows your changes; printing uses them once they are saved.'
            : 'How a printed schedule looks: its paper, header, names and signatories.'
        }
        actions={
          <>
            <Button variant="default" leftSection={<PrinterIcon />} onClick={() => setTestOpen(true)} title="Print a made-up schedule with these settings">
              Test print
            </Button>
            {can.edit && (
              <>
                <Button variant="subtle" color="gray" onClick={reset} disabled={save.pending}>
                  Reset to defaults
                </Button>
                <Button variant="default" onClick={handleDiscard} disabled={!dirty || save.pending}>
                  Discard
                </Button>
                <Button onClick={handleSave} disabled={!dirty} loading={save.pending}>
                  Save
                </Button>
              </>
            )}
          </>
        }
        sticky
      />

      {save.error && (
        <Alert color={STATUS_COLORS.danger} variant="light" radius={0} role="alert">
          Print settings not saved:{' '}
          {Object.keys(fieldErrors).length > 0 ? Object.values(fieldErrors).join(' ') : getErrorMessage(save.error)}
        </Alert>
      )}

      <div className={classes.body}>
        {/* display: contents keeps the layout as if the fieldset weren't there; it's only here so
            "no Edit privilege" can disable every control inside it in one go. */}
        <fieldset disabled={!can.edit} style={{ display: 'contents', border: 0, margin: 0, padding: 0 }}>
        <Stack gap="lg" className={classes.form}>
          <Section title="Header image" description="Your logo or letterhead, shown at the top of the page.">
            <Stack gap="sm">
              <Group gap="xs">
                <FileButton onChange={handleFile} accept="image/png,image/jpeg,image/webp,image/svg+xml">
                  {(props) => (
                    <Button variant="light" {...props}>
                      {settings.headerImage ? 'Replace image' : 'Upload image'}
                    </Button>
                  )}
                </FileButton>
                {settings.headerImage && (
                  <Button variant="subtle" color="red" onClick={() => update({ headerImage: '' })}>
                    Remove
                  </Button>
                )}
              </Group>

              {imageError && (
                <Text size="xs" c="red">
                  {imageError}
                </Text>
              )}

              {settings.headerImage && (
                <>
                  <div>
                    <Text size="xs" c="dimmed" mb={4}>
                      Alignment
                    </Text>
                    <SegmentedControl
                      fullWidth
                      data={[
                        { label: 'Left', value: 'left' },
                        { label: 'Center', value: 'center' },
                        { label: 'Right', value: 'right' },
                      ]}
                      value={settings.headerAlign}
                      onChange={(headerAlign) => update({ headerAlign })}
                    />
                  </div>
                  <div>
                    <Group justify="space-between" mb={4}>
                      <Text size="xs" c="dimmed">
                        Image height
                      </Text>
                      <Text size="xs" c="dimmed">
                        {settings.headerImageHeight} mm
                      </Text>
                    </Group>
                    <Slider
                      min={10}
                      max={50}
                      step={1}
                      value={settings.headerImageHeight}
                      onChange={(headerImageHeight) => update({ headerImageHeight })}
                      label={(value) => `${value} mm`}
                    />
                  </div>
                </>
              )}
            </Stack>
          </Section>

          {/* Up to five lines: the ones picked for each schedule (labelled here), the standing ones
              (the same person on every schedule) and the approver, always last. */}
          <Section
            title="Signatories"
            description={`Up to ${MAX_SIGNATORIES} signature lines, in one row at the bottom of the page.`}
          >
            <Stack gap="md">
              <Checkbox
                label="Show the signature labels"
                description="The label above each signature line, e.g. “Prepared by:”."
                checked={settings.showSignatoryLabels}
                onChange={(e) => update({ showSignatoryLabels: e.currentTarget.checked })}
              />

              <div>
                <Group justify="space-between" mb={4}>
                  <Text size="xs" c="dimmed">
                    Height above the paper&apos;s bottom edge
                  </Text>
                  <Text size="xs" c="dimmed">
                    {signatoryBottom} mm
                  </Text>
                </Group>
                <Slider
                  min={0}
                  max={70}
                  step={1}
                  value={signatoryBottom}
                  onChange={(value) => update({ signatoryBottom: value })}
                  label={(value) => `${value} mm`}
                  marks={[{ value: PAGE_MARGIN_MM, label: 'Page margin' }]}
                  thumbLabel="Signatories' height above the paper's bottom edge, in millimetres"
                  mb="lg"
                />
                <Text size="xs" c="dimmed" mt={4}>
                  The signatories sit at the bottom of the page; raise them to bring them closer to the table (they
                  stop just under it), or lower them past the {PAGE_MARGIN_MM} mm page margin toward the edge — most
                  printers can&apos;t print the last few millimetres. When the schedule runs past one page, they
                  follow the table instead.
                </Text>
              </div>

              <div>
                <Text size="sm" fw={600}>
                  Picked for each schedule · {slots}
                </Text>
                <Text size="xs" c="dimmed">
                  Employees from the schedule's department, chosen when you create a schedule, in a preset or in its
                  Signatories dialog. Labelled in the order they're picked.
                </Text>
                <SimpleGrid cols={2} spacing="xs" verticalSpacing="xs" mt={8}>
                  {Array.from({ length: slots }, (_, i) => (
                    <TextInput
                      key={i}
                      label={`Line ${i + 1}`}
                      variant="filled"
                      maxLength={40}
                      value={signatoryLabel(settings, i)}
                      error={fieldErrors[`signatoryLabels.${i}`]}
                      onChange={(e) => setLabel(i, e.currentTarget.value)}
                    />
                  ))}
                </SimpleGrid>
              </div>

              <div>
                <Text size="sm" fw={600}>
                  On every schedule
                </Text>
                <Text size="xs" c="dimmed">
                  Up to two people who sign every printed schedule after its own signatories: an employee in a
                  position that can sign, or a name and position you type. Each one switched on leaves one line
                  fewer to pick per schedule.
                </Text>
                <Stack gap="sm" mt={8}>
                  {settings.standingSignatories.map((standing, i) => {
                    const other = settings.standingSignatories[1 - i]?.employeeId;
                    return (
                      <div key={i} className={classes.standing}>
                        <Group justify="space-between" gap="xs" wrap="wrap">
                          <Switch
                            label={`Signatory ${i + 1}`}
                            checked={standing.enabled}
                            onChange={(e) => setStanding(i, { enabled: e.currentTarget.checked })}
                          />
                          {/* An employee (their name and position follow their record), or anyone, typed in. */}
                          <SegmentedControl
                            size="xs"
                            data={[
                              { label: 'Employee', value: 'employee' },
                              { label: 'Type a name', value: 'custom' },
                            ]}
                            value={standing.custom ? 'custom' : 'employee'}
                            onChange={(value) => setStanding(i, { custom: value === 'custom' })}
                            disabled={!standing.enabled}
                          />
                        </Group>
                        <SimpleGrid cols={2} spacing="xs">
                          <TextInput
                            label="Label"
                            variant="filled"
                            maxLength={40}
                            value={standing.label}
                            error={fieldErrors[`standingSignatories.${i}.label`]}
                            onChange={(e) => setStanding(i, { label: e.currentTarget.value })}
                            disabled={!standing.enabled}
                          />
                          {standing.custom ? (
                            <TextInput
                              label="Name"
                              placeholder="e.g. Ana Cruz, RN"
                              variant="filled"
                              maxLength={120}
                              value={standing.name ?? ''}
                              error={approverErrors[`standingSignatories.${i}.name`] ?? fieldErrors[`standingSignatories.${i}.name`]}
                              onChange={(e) => setStanding(i, { name: e.currentTarget.value })}
                              disabled={!standing.enabled}
                            />
                          ) : (
                          <Select
                            label="Who signs"
                            placeholder="Choose someone"
                            variant="filled"
                            searchable
                            clearable
                            nothingFoundMessage="No one in a position that can sign"
                            data={signers
                              .filter((e) => e.id !== other)
                              .map((e) => ({ value: e.id, label: e.position ? `${e.name} — ${e.position}` : e.name }))}
                            value={standing.employeeId || null}
                            onChange={(employeeId) => setStanding(i, { employeeId: employeeId ?? '' })}
                            error={
                              approverErrors[`standingSignatories.${i}.employeeId`] ?? fieldErrors[`standingSignatories.${i}.employeeId`]
                            }
                            disabled={!standing.enabled}
                          />
                          )}
                          {standing.custom && (
                            <TextInput
                              label="Position"
                              placeholder="e.g. Chief Nurse"
                              variant="filled"
                              maxLength={120}
                              value={standing.title ?? ''}
                              error={fieldErrors[`standingSignatories.${i}.title`]}
                              onChange={(e) => setStanding(i, { title: e.currentTarget.value })}
                              disabled={!standing.enabled}
                            />
                          )}
                        </SimpleGrid>
                      </div>
                    );
                  })}
                </Stack>
              </div>

              <div>
                <Text size="sm" fw={600}>
                  {APPROVER_LABEL} the approver
                </Text>
                <Text size="xs" c="dimmed">
                  On every printed schedule, always the last signature. Its label doesn't change.
                </Text>
                <SimpleGrid cols={2} spacing="xs" mt={8}>
                  <TextInput
                    label="Name"
                    placeholder="e.g. Juan Dela Cruz, MD"
                    variant="filled"
                    required
                    maxLength={120}
                    value={settings.approverName}
                    error={approverErrors.approverName ?? fieldErrors.approverName}
                    onChange={(e) => update({ approverName: e.currentTarget.value })}
                  />
                  <TextInput
                    label="Position"
                    placeholder="e.g. Medical Director"
                    variant="filled"
                    required
                    maxLength={120}
                    value={settings.approverTitle}
                    error={approverErrors.approverTitle ?? fieldErrors.approverTitle}
                    onChange={(e) => update({ approverTitle: e.currentTarget.value })}
                  />
                </SimpleGrid>
              </div>
            </Stack>
          </Section>

          <Section
            title="Names"
            description="How names print: in which order, and as they're entered, in capitals or capitalized word by word."
          >
            <Stack gap="md">
              {[
                { key: 'employee', title: 'Employees in the table' },
                {
                  key: 'signatory',
                  title: 'Signatories',
                  note: 'Names typed in (the approver, a typed-in signatory) keep their order; only their letters change.',
                },
              ].map(({ key, title, note }) => {
                const format = settings[`${key}NameFormat`] ?? 'first';
                const nameCase = settings[`${key}NameCase`] ?? 'none';
                return (
                  <div key={key}>
                    <Text size="sm" fw={600}>
                      {title}
                    </Text>
                    <Text size="xs" c="dimmed">
                      e.g. {printedName(SAMPLE_EMPLOYEE, format, nameCase)}, RN{note ? ` · ${note}` : ''}
                    </Text>
                    <SimpleGrid cols={2} spacing="xs" mt={8}>
                      <Select
                        label="Order"
                        variant="filled"
                        data={NAME_FORMATS}
                        value={format}
                        onChange={(value) => value && update({ [`${key}NameFormat`]: value })}
                        allowDeselect={false}
                      />
                      <Select
                        label="Letters"
                        variant="filled"
                        data={NAME_CASES}
                        value={nameCase}
                        onChange={(value) => value && update({ [`${key}NameCase`]: value })}
                        allowDeselect={false}
                      />
                    </SimpleGrid>
                  </div>
                );
              })}
            </Stack>
          </Section>

          <Section title="Page">
            <Stack gap="sm">
              <Select
                aria-label="Paper size"
                variant="filled"
                data={paperOptions}
                value={settings.paper}
                onChange={(value) => value !== null && update({ paper: value })}
                allowDeselect={false}
                description={`Prints in landscape. In the print dialog, set Paper size to ${paper.dialog}.`}
              />
              <Switch
                label="Show schedule name and half above the table"
                checked={settings.showTitle}
                onChange={(e) => update({ showTitle: e.currentTarget.checked })}
              />
              <Checkbox
                label="Show each employee's position"
                description="Under their name. Can be switched for each print (Print, on a schedule's page)."
                checked={settings.showPositions !== false}
                onChange={(e) => update({ showPositions: e.currentTarget.checked })}
              />
              <Checkbox
                label="Show holidays"
                description="The half's holidays, listed in the box at the top right (above the notes), their day columns outlined by kind."
                checked={settings.showHolidays !== false}
                onChange={(e) => update({ showHolidays: e.currentTarget.checked })}
              />
              <Checkbox
                label="Show legend"
                description="At the top left, beside the header: each shift code the schedule uses, with its name and hours."
                checked={settings.showLegend}
                onChange={(e) => update({ showLegend: e.currentTarget.checked })}
              />
              <Checkbox
                label="Show confidentiality note"
                description="At the bottom left: “*confidential* SCHEDULE MONTH YEAR_HALF” and that it may not be reproduced or distributed. At the bottom right: the app's version and build date, and when it was printed."
                checked={settings.showConfidentialNote !== false}
                onChange={(e) => update({ showConfidentialNote: e.currentTarget.checked })}
              />
              <Checkbox
                label="Show date created and updated"
                description="At the top right: when the schedule was created and when it was last saved."
                checked={settings.showDates !== false}
                onChange={(e) => update({ showDates: e.currentTarget.checked })}
              />
            </Stack>
          </Section>
        </Stack>
        </fieldset>

        {/* live preview of the page, at true proportions */}
        <div className={classes.previewPane}>
          <div className={classes.previewScale}>
            <div
              className={classes.previewPage}
              style={{ '--paper-w': paper.width, aspectRatio: `${paper.width} / ${paper.height}`, paddingBottom: 0 }}
            >
              {/* As on paper: the header and title centered, the holidays & notes box at the top right. */}
              <div className={classes.previewTop}>
                {settings.showLegend && <div className={classes.previewLegendBox}>Legend of the shift codes used</div>}
                <div className={classes.previewTopMain}>
                  <PrintHeader settings={settings} placeholder />
                  {settings.showTitle && (
                    <div className={classes.previewTitle}>
                      <div className={classes.previewTitleMain}>
                        Schedule for the month of Month Year, <span className={classes.previewTitlePeriod}>1–15</span>
                      </div>
                    </div>
                  )}
                </div>
                <div className={classes.previewInfoBox}>
                  {settings.showHolidays !== false ? 'Holidays and notes, when there are any' : 'Notes, when there are any'}
                </div>
              </div>
              {settings.showTitle && <div className={classes.previewScheduleName}>Schedule name</div>}
              <div className={classes.previewTable}>Schedule table prints here</div>
              {/* As on a one-page printout: no bottom margin; the signatories signatoryBottom above the edge. */}
              <div className={classes.previewSpacer} />
              <PrintSignatories
                signatories={previewSignatories(settings, standingSignatoryLines(directory.data, todayKey(), positions.data, settings))}
                showLabels={settings.showSignatoryLabels}
                placeholder
              />
              <div style={{ flex: 'none', height: `calc(${signatoryBottom} * var(--mm))` }} />
              {settings.showDates !== false && (
                <div className={classes.previewDates}>
                  Date created: date time
                  <br />
                  Date updated: date time
                </div>
              )}
              {settings.showConfidentialNote !== false && (
                <>
                  <div className={classes.previewConfidential}>*confidential* SCHEDULE MONTH YEAR_1ST HALF</div>
                  <div className={classes.previewStamp}>v.: version Build Date: date · Date Time Printed: time date</div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </PageCard>
  );
}
