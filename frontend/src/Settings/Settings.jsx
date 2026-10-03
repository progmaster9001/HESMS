import { useState } from 'react';
import { Alert, Button, Divider, FileButton, Group, Paper, Stack, Text, TextInput, Title } from '@mantine/core';
import DataState from '../components/DataState';
import { useBrandingSettings } from '../hooks/useSettings';
import { usePermissions } from '../Layout/PermissionsContext';
import { MAX_IMAGE_BYTES, fileToDataUrl } from '../ScheduleTable/printUtilsProperties';
import { getErrorMessage } from '../utils/apiErrors';
import classes from './Settings.module.css';

/**
 * App-wide settings — the sidebar logo and its label. A standalone page (not a modal), the same
 * way Print Settings is its own page rather than a dialog: it's a standing preference, not a
 * one-off action. Who can sign in lives on its own separate "Users" page instead of nested under
 * here, not this one.
 *
 * Reads and saves through useBrandingSettings() (GET/PUT /settings/branding): each change shows
 * at once — sidebar and login page included — and is saved in the background.
 *
 *   <Settings />
 */
export default function Settings() {
  const branding = useBrandingSettings();
  return (
    <DataState state={branding} loadingLabel="Loading settings…" errorTitle="Unable to load settings." card>
      {() => <SettingsForm {...branding} />}
    </DataState>
  );
}

function SettingsForm({ settings, update, saveError }) {
  const [imageError, setImageError] = useState('');
  // Settings privileges (Users > Access matrix): without Edit the controls are locked.
  const can = usePermissions('settings');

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
      update({ logoImage: await fileToDataUrl(file, 256) });
    } catch (error) {
      setImageError(error.message);
    }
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
        {saveError && (
          <Alert color="red" variant="light" radius="md" mb="md" role="alert">
            Your last change wasn&apos;t saved: {getErrorMessage(saveError)}
          </Alert>
        )}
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
              <div className={classes.logoPreview} data-empty={!settings.logoImage || undefined}>
                {settings.logoImage ? (
                  <img src={settings.logoImage} alt="" className={classes.logoPreviewImage} />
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
                        {settings.logoImage ? 'Replace logo' : 'Upload logo'}
                      </Button>
                    )}
                  </FileButton>
                  {settings.logoImage && (
                    <Button variant="subtle" color="red" onClick={() => update({ logoImage: '' })}>
                      Remove
                    </Button>
                  )}
                </Group>
                {imageError && (
                  <Text size="xs" c="red">
                    {imageError}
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
              value={settings.appName}
              onChange={(e) => update({ appName: e.currentTarget.value })}
              maw={320}
              mt={10}
            />
          </div>
        </Stack>
        </fieldset>
      </div>
    </Paper>
  );
}
