import { useEffect, useState } from 'react';
import { Alert, Button, FileButton, Group, Paper, Switch, Text, TextInput, Title } from '@mantine/core';
import { useSearchParams } from 'react-router-dom';
import DataState from '../components/DataState';
import FolderTabs from '../components/FolderTabs';
import { getWeatherSettings, saveWeatherSettings, searchWeatherPlaces } from '../api/weather';
import useAsyncAction from '../hooks/useAsyncAction';
import { onLiveChange } from '../hooks/useLiveUpdates';
import { saveBrandingSettings, useBrandingSettings } from '../hooks/useSettings';
import { CalendarIcon } from '../Layout/Icons';
import { setAnimationsDisabled, useAnimationsDisabled } from '../motion/animationPreference';
import { DARK_FROM, DARK_UNTIL, setColorSchemeAuto, useColorSchemeAuto } from '../theme/colorSchemeAuto';
import { usePermissions } from '../Layout/PermissionsContext';
import { MAX_IMAGE_BYTES, fileToDataUrl } from '../ScheduleTable/printUtilsProperties';
import { getErrorMessage, getFieldErrors } from '../utils/apiErrors';
import layout from '../EmployeeManagement/ManagerLayout.module.css';
import BiometricSettings from './BiometricSettings';
import classes from './Settings.module.css';

const tabIcon = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const SlidersIcon = () => (
  <svg {...tabIcon}>
    <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
    <circle cx="16" cy="6" r="2" />
    <circle cx="10" cy="12" r="2" />
    <circle cx="18" cy="18" r="2" />
  </svg>
);
const ScanIcon = () => (
  <svg {...tabIcon}>
    <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
    <circle cx="12" cy="10" r="2.5" />
    <path d="M8 16c.8-1.6 2.3-2.5 4-2.5s3.2.9 4 2.5" />
  </svg>
);

/** Settings' folder tabs: the app-wide look, and the biometric (fingerprint / face) devices. */
const TABS = [
  { key: 'general', label: 'General', icon: <SlidersIcon /> },
  { key: 'devices', label: 'Biometric devices', icon: <ScanIcon /> },
];

/**
 * Settings, in two folder tabs: General — this browser's own preferences, the sidebar logo and its label — and Biometric
 * devices — the fingerprint / face devices that send clock-ins and clock-outs, importing from the
 * attendance software's database, and punches no employee matches. The open tab is in the address
 * (?tab=devices).
 *
 * Everyone signed in can open Settings for this device's own preferences. The app-wide settings -
 * the sidebar's branding, the weather location and the Biometric devices tab - take the Settings
 * privileges (Users › Access matrix, "Settings: shared"): View to see them, Edit to change them.
 *
 *   <Settings />
 */
export default function Settings() {
  const can = usePermissions('settings');
  const [searchParams, setSearchParams] = useSearchParams();
  const tabs = can.view ? TABS : TABS.filter((t) => t.key === 'general');
  const tab = can.view && searchParams.get('tab') === 'devices' ? 'devices' : 'general';
  const openTab = (key) =>
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        if (key === 'general') next.delete('tab');
        else next.set('tab', key);
        return next;
      },
      { replace: true }
    );

  return (
    <Paper withBorder radius="lg" shadow="xs" className={classes.card}>
      <div className={classes.header}>
        <div className={classes.toolbar}>
          <div>
            <Title order={2} className={classes.title}>
              Settings
            </Title>
            <Text size="sm" c="dimmed" mt={2}>
              {can.view
                ? "This device's and the app's preferences, and the biometric devices that send clock-ins and clock-outs."
                : "This device's preferences."}
            </Text>
          </div>
        </div>
        <FolderTabs id="settings" label="Settings" tabs={tabs} value={tab} onChange={openTab} />
      </div>

      <div role="tabpanel" id={`settings-panel-${tab}`} aria-labelledby={`settings-tab-${tab}`} className={classes.body}>
        {tab === 'general' ? <GeneralSettings canView={can.view} canEdit={can.edit} /> : <BiometricSettings canEdit={can.edit} />}
      </div>
    </Paper>
  );
}

/**
 * General: this browser's own preferences (saved as soon as they're changed, open to everyone), then
 * - with the Settings View privilege - the sidebar logo and label (a local draft until Save, PUT
 * /settings/branding) and the weather location.
 */
function GeneralSettings({ canView, canEdit }) {
  const branding = useBrandingSettings();
  return (
    <div className={layout.page}>
      <DevicePreferences />
      {canView && (
        <>
          <DataState state={branding} loadingLabel="Loading settings…" errorTitle="Unable to load settings.">
            {() => <BrandingForm saved={branding.settings} canEdit={canEdit} />}
          </DataState>
          <WeatherSettings canEdit={canEdit} />
        </>
      )}
    </div>
  );
}

/**
 * The place Home's weather is for (PUT /settings/weather): found by name through Open-Meteo's
 * place search, saved as soon as one is picked. Turning it off hides the forecast.
 */
function WeatherSettings({ canEdit }) {
  const [place, setPlace] = useState(undefined); // undefined while loading, null when not set
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const search = useAsyncAction();
  const save = useAsyncAction();

  useEffect(() => {
    let current = true;
    const load = () =>
      getWeatherSettings()
        .then((saved) => current && setPlace(saved))
        .catch(() => current && setPlace(null));
    load();
    const stop = onLiveChange((resources) => {
      if (!resources || resources.includes('weather')) load();
    });
    return () => {
      current = false;
      stop();
    };
  }, []);

  const runSearch = () =>
    search.run(async () => {
      setResults(await searchWeatherPlaces(query.trim()));
    });
  const choose = (next) =>
    save.run(async () => {
      setPlace(await saveWeatherSettings(next));
      setResults(null);
      setQuery('');
    });

  return (
    <>
      <div className={layout.sectionHead}>
        <Text fw={700}>Weather</Text>
        <Text size="xs" c="dimmed">
          Location for Home&apos;s forecast (Open-Meteo).
        </Text>
      </div>
      <div className={layout.card}>
        <Group justify="space-between" gap="sm">
          <Text size="sm">
            {place === undefined ? 'Loading…' : place ? <b>{place.name}</b> : 'Not set'}
            {place && (
              <Text span size="xs" c="dimmed">
                {' '}
                · {place.latitude.toFixed(2)}, {place.longitude.toFixed(2)} · {place.timezone}
              </Text>
            )}
          </Text>
          {canEdit && place && (
            <Button variant="subtle" color="red" size="compact-sm" onClick={() => choose({ name: '' })} loading={save.pending}>
              Turn off
            </Button>
          )}
        </Group>
        {canEdit && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim().length >= 2) runSearch();
            }}
          >
            <Group gap="xs" align="flex-start" wrap="nowrap">
              <TextInput
                aria-label="Search a place"
                placeholder="City or town"
                variant="filled"
                value={query}
                onChange={(e) => setQuery(e.currentTarget.value)}
                style={{ flex: 1 }}
              />
              <Button type="submit" variant="light" loading={search.pending} disabled={query.trim().length < 2}>
                Search
              </Button>
            </Group>
          </form>
        )}
        {results && (
          <div className={classes.placeResults}>
            {results.length === 0 ? (
              <Text size="xs" c="dimmed">
                No matches.
              </Text>
            ) : (
              results.map((result) => (
                <Button
                  key={`${result.latitude},${result.longitude}`}
                  variant="default"
                  justify="space-between"
                  fullWidth
                  disabled={save.pending}
                  onClick={() => choose(result)}
                  rightSection={
                    <Text span size="xs" c="dimmed">
                      {result.timezone}
                    </Text>
                  }
                >
                  {result.name}
                </Button>
              ))
            )}
          </div>
        )}
        {(search.error || save.error) && (
          <Text size="xs" c="red">
            {getErrorMessage(search.error || save.error)}
          </Text>
        )}
      </div>
    </>
  );
}

/** An hour of the day as on a clock: 18 → "6 PM". */
const clock = (hour) => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;

/**
 * Kept in this browser only (see motion/animationPreference.js, theme/colorSchemeAuto.js), not
 * shared with other devices or users.
 */
function DevicePreferences() {
  const animationsDisabled = useAnimationsDisabled();
  const colorSchemeAuto = useColorSchemeAuto();
  return (
    <>
      <div className={layout.sectionHead}>
        <Text fw={700}>This device</Text>
        <Text size="xs" c="dimmed">
          Preferences for this browser only — other devices and users keep their own.
        </Text>
      </div>
      <div className={layout.card}>
        <Switch
          label="Disable animations"
          description="Dialogs, menus, page changes and other movement happen instantly instead of sliding or fading."
          checked={animationsDisabled}
          onChange={(e) => setAnimationsDisabled(e.currentTarget.checked)}
        />
        <Switch
          label="Automatic dark mode"
          description={`Dark from ${clock(DARK_FROM)} to ${clock(DARK_UNTIL)}, light otherwise. Picking light or dark in the sidebar turns it off.`}
          checked={colorSchemeAuto}
          onChange={(e) => setColorSchemeAuto(e.currentTarget.checked)}
        />
      </div>
    </>
  );
}

const sameBranding = (a, b) => a.logoImage === b.logoImage && a.appName === b.appName;

function BrandingForm({ saved, canEdit }) {
  const [draft, setDraft] = useState(saved);
  const [imageError, setImageError] = useState('');
  const save = useAsyncAction();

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
    <div className={layout.page}>
      <div className={layout.sectionHead}>
        <Text fw={700}>Sidebar</Text>
        <Text size="xs" c="dimmed">
          The logo and name at the top of the sidebar, also shown on the sign-in page.
        </Text>
      </div>

      <fieldset disabled={!canEdit} className={classes.fieldset}>
        <div className={layout.grid3}>
          <div className={layout.card}>
            <div>
              <Text fw={700}>Sidebar logo</Text>
              <Text size="xs" c="dimmed">
                Shown at the top of the sidebar, in place of the default mark.
              </Text>
            </div>
            <Group gap="md" align="center">
              <div className={classes.logoPreview} data-empty={!draft.logoImage || undefined}>
                {draft.logoImage ? (
                  <img src={draft.logoImage} alt="" className={classes.logoPreviewImage} />
                ) : (
                  <Text size="xs" c="dimmed">
                    No logo
                  </Text>
                )}
              </div>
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
            </Group>
            {(imageError || fieldErrors.logoImage) && (
              <Text size="xs" c="red">
                {imageError || fieldErrors.logoImage}
              </Text>
            )}
          </div>

          <div className={layout.card}>
            <div>
              <Text fw={700}>Sidebar label</Text>
              <Text size="xs" c="dimmed">
                Shown next to the logo when the sidebar is expanded. Leave it blank to show just the logo on its own.
              </Text>
            </div>
            <TextInput
              placeholder="e.g. Hofilena Hospital"
              variant="filled"
              value={draft.appName}
              error={fieldErrors.appName}
              onChange={(e) => set({ appName: e.currentTarget.value })}
            />
          </div>

          <div className={layout.card}>
            <div>
              <Text fw={700}>Preview</Text>
              <Text size="xs" c="dimmed">
                How the top of the sidebar looks{dirty ? ' once saved' : ''}.
              </Text>
            </div>
            <div className={classes.brandPreview}>
              <div className={classes.brandLogo} data-default={!draft.logoImage || undefined}>
                {draft.logoImage ? <img src={draft.logoImage} alt="" className={classes.logoPreviewImage} /> : <CalendarIcon width={24} height={24} />}
              </div>
              {draft.appName.trim() && (
                <div className={classes.brandText}>
                  <span className={classes.brandName}>{draft.appName.trim()}</span>
                  <span className={classes.brandSub}>Employee and Scheduling Management System</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </fieldset>

      {save.error && Object.keys(fieldErrors).length === 0 && (
        <Alert color="red" variant="light" radius="md" role="alert">
          Settings not saved: {getErrorMessage(save.error)}
        </Alert>
      )}

      {canEdit && (
        <div className={layout.saveBar}>
          {dirty && (
            <Text size="xs" c="orange" fw={600}>
              Unsaved changes
            </Text>
          )}
          <Button variant="default" onClick={handleDiscard} disabled={!dirty || save.pending}>
            Discard
          </Button>
          <Button onClick={handleSave} disabled={!dirty} loading={save.pending}>
            Save
          </Button>
        </div>
      )}
    </div>
  );
}
