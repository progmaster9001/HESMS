import { useState } from 'react';
import { Alert, Button, Divider, FileButton, Group, Paper, Stack, Text, TextInput, Title } from '@mantine/core';
import DataState from '../components/DataState';
import useAsyncAction from '../hooks/useAsyncAction';
import { saveBrandingSettings, useBrandingSettings } from '../hooks/useSettings';
import { usePermissions } from '../Layout/PermissionsContext';
import { MAX_IMAGE_BYTES, fileToDataUrl } from '../ScheduleTable/printUtilsProperties';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import classes from './Settings.module.css';

/**
 * App-wide settings — the sidebar logo and its label. A standalone page (not a modal), the same
 * way Print Settings is its own page rather than a dialog: it's a standing preference, not a
 * one-off action. Who can sign in lives on its own separate "Users" page instead of nested under
 * here, not this one.
 *
 * Edits are a local draft until Save (PUT /settings/branding) — the sidebar, the login page and
 * every other device then pick up the new logo/label. Discard throws the draft away.
 *
 *   <Settings />
 */
export default function Settings() {
  const branding = useBrandingSettings();
  return (
    <DataState state={branding} loadingLabel="Loading settings…" errorTitle="Unable to load settings." card>
      {() => <SettingsForm saved={branding.settings} />}
    </DataState>
  );
}

const sameBranding = (a, b) => a.logoImage === b.logoImage && a.appName === b.appName;

function SettingsForm({ saved }) {
  const [draft, setDraft] = useState(saved);
  const [imageError, setImageError] = useState('');
  const save = useAsyncAction();
  // Settings privileges (Users > Access matrix): without Edit the controls are locked.
  const can = usePermissions('settings');

  // When the saved settings change underneath (someone saved them on another device), follow
  // them — unless there are unsaved edits here, which are never overwritten.
  const [base, setBase] = useState(saved);
  if (saved !== base) {
    setBase(saved);
    if (sameBranding(draft, base)) setDraft(saved);
  }

  const dirty = !sameBranding(draft, saved);
  const fieldErrors = getFieldErrors(save.error);
  const set = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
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
      // Capped small — this only ever renders at ~44px in the sidebar.
      set({ logoImage: await fileToDataUrl(file, 256) });
    } catch (error) {
      setImageError(error.message);
    }
  };

  const handleSave = () => save.run(() => saveBrandingSettings({ ...draft, appName: draft.appName.trim() }));
  const handleDiscard = () => {
    setDraft(saved);
    setImageError('');
    save.reset();
  };

  return (
    <Paper withBorder radius="lg" shadow="xs" className={classes.card}>
      <div className={classes.toolbar}>
        <div>
          <Title order={2} className={classes.title}>
            Settings
          </Title>
          <Text size="sm" c="dimmed" mt={2}>
            App-wide preferences.
          </Text>
        </div>
      </div>

      <div className={classes.body}>
        <fieldset disabled={!can.edit} style={{ border: 0, margin: 0, padding: 0, minWidth: 0 }}>
        <Stack gap="lg">
          <div>
            <Text size="sm" fw={600}>
              Sidebar logo
            </Text>
            <Text size="xs" c="dimmed">
              Shown at the top of the sidebar, in place of the default mark.
            </Text>

            <Group gap="md" align="center" mt={10}>
              <div className={classes.logoPreview} data-empty={!draft.logoImage || undefined}>
                {draft.logoImage ? (
                  <img src={draft.logoImage} alt="" className={classes.logoPreviewImage} />
                ) : (
                  <Text size="xs" c="dimmed">
                    No logo
                  </Text>
                )}
              </div>

              <Stack gap={6}>
                <Group gap="xs">
                  <FileButton onChange={handleFile} accept="image/png,image/jpeg,image/webp,image/svg+xml">
                    {(props) => (
                      <Button variant="light" {...props}>
                        {draft.logoImage ? 'Replace logo' : 'Upload logo'}
                      </Button>
                    )}
                  </FileButton>
                  {draft.logoImage && (
                    <Button variant="subtle" color="red" onClick={() => set({ logoImage: '' })}>
                      Remove
                    </Button>
                  )}
                </Group>
                {(imageError || fieldErrors.logoImage) && (
                  <Text size="xs" c="red">
                    {imageError || fieldErrors.logoImage}
                  </Text>
                )}
              </Stack>
            </Group>
          </div>

          <Divider />

          <div>
            <Text size="sm" fw={600}>
              Sidebar label
            </Text>
            <Text size="xs" c="dimmed">
              Shown next to the logo when the sidebar is expanded. Leave it blank to show just the
              logo on its own.
            </Text>
            <TextInput
              placeholder="e.g. Hofilena Hospital"
              variant="filled"
              value={draft.appName}
              error={fieldErrors.appName}
              onChange={(e) => set({ appName: e.currentTarget.value })}
              maw={320}
              mt={10}
            />
          </div>

          {save.error && Object.keys(fieldErrors).length === 0 && (
            <Alert color="red" variant="light" radius="md" role="alert">
              Settings not saved: {getErrorMessage(save.error)}
            </Alert>
          )}

          {can.edit && (
            <Group gap="sm">
              <Button onClick={handleSave} disabled={!dirty} loading={save.pending}>
                Save
              </Button>
              <Button variant="default" onClick={handleDiscard} disabled={!dirty || save.pending}>
                Discard
              </Button>
              {dirty && (
                <Text size="xs" c="dimmed">
                  Unsaved changes
                </Text>
              )}
            </Group>
          )}
        </Stack>
        </fieldset>
      </div>
    </Paper>
  );
}
