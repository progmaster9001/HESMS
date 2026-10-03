import { usePermissions } from '../Layout/PermissionsContext';
import { useState } from 'react';
import DataState from '../components/DataState';
import { usePrintSettings } from '../hooks/useSettings';
import { getErrorMessage } from '../utils/apiErrors';
import {
  Button,
  FileButton,
  Group,
  Paper,
  Select,
  SegmentedControl,
  Slider,
  Stack,
  Switch,
  Text,
} from '@mantine/core';
import { PrintHeader, PrintSignatories } from './PrintPage';
import { MAX_IMAGE_BYTES, MEDICAL_DIRECTOR, PAPER_SIZES, PREVIEW_SIGNATORIES, fileToDataUrl, getPaper } from '../ScheduleTable/printUtilsProperties';
import classes from './PrintSettings.module.css';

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
 * the header image, page and title (the signatories come from each schedule). Reads and saves
 * through usePrintSettings() (GET/PUT /settings/print) — the same store the schedule table's
 * Print button reads, so whatever is set here is what prints.
 *
 * <PrintSettings />
 */
export default function PrintSettings() {
  const print = usePrintSettings();
  return (
    <DataState state={print} loadingLabel="Loading print settings…" errorTitle="Unable to load print settings." card>
      {() => <PrintSettingsForm {...print} />}
    </DataState>
  );
}

function PrintSettingsForm({ settings, update, reset, saveError }) {
  const [imageError, setImageError] = useState('');
  const paper = getPaper(settings.paper);
  // Print Settings privileges (Users > Access matrix): without Edit the controls are locked and the
  // preview is just for looking at.
  const can = usePermissions('print');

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
    <Paper withBorder radius="lg" shadow="xs" className={classes.card}>
      <div className={classes.toolbar}>
        <Text size="sm" c="dimmed">
          Shown on every schedule you print, until you change them here.
        </Text>
        {saveError && (
          <Text size="sm" c="red" role="alert">
            Your last change wasn&apos;t saved: {getErrorMessage(saveError)}
          </Text>
        )}
        {can.edit && (
          <Button variant="subtle" color="gray" size="compact-sm" onClick={reset} className={classes.toolbarAction}>
            Reset to defaults
          </Button>
        )}
      </div>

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

          {/* Not editable here: who signs is chosen per schedule (Create Schedule / Preset), and the
              Medical Director is fixed — see printUtilsProperties.js. */}
          <Section
            title="Signatories"
            description="Three signature lines, shown in one row at the bottom of the page."
          >
            <Stack gap={6}>
              <Text size="sm">
                <b>Two employees</b> from the schedule's department, chosen when you create a schedule or set up a preset.
              </Text>
              <Text size="sm">
                <b>{MEDICAL_DIRECTOR.title}</b> is always the third, and can't be changed.
              </Text>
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
                description="Prints in landscape."
              />
              <Switch
                label="Show schedule name and period above the table"
                checked={settings.showTitle}
                onChange={(e) => update({ showTitle: e.currentTarget.checked })}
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
              style={{ '--paper-w': paper.width, aspectRatio: `${paper.width} / ${paper.height}` }}
            >
              <PrintHeader settings={settings} placeholder />
              {settings.showTitle && (
                <div className={classes.previewTitle}>
                  <div className={classes.previewTitleMain}>Schedule name</div>
                  <div className={classes.previewTitleSub}>Month, days 1–15</div>
                </div>
              )}
              <div className={classes.previewTable}>Schedule table prints here</div>
              <div className={classes.previewSpacer} />
              <PrintSignatories signatories={PREVIEW_SIGNATORIES} placeholder />
            </div>
          </div>
        </div>
      </div>
    </Paper>
  );
}
