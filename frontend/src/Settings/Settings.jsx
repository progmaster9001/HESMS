import { useEffect, useState } from 'react';
import { Button, Group, SegmentedControl, Switch, Text, TextInput } from '@mantine/core';
import { useSearchParams } from 'react-router-dom';
import FolderTabs from '../components/FolderTabs';
import PageCard, { PageBody } from '../components/PageCard';
import PageHeader from '../components/PageHeader';
import { notify } from '../components/notify';
import { getWeatherSettings, saveWeatherSettings, searchWeatherPlaces } from '../api/weather';
import useAsyncAction from '../hooks/useAsyncAction';
import { onLiveChange } from '../hooks/useLiveUpdates';
import { setMotionLevel, useMotionPreference } from '../motion/animationPreference';
import { DARK_FROM, DARK_UNTIL, setColorSchemeAuto, useColorSchemeAuto } from '../theme/colorSchemeAuto';
import { usePermissions } from '../Layout/PermissionsContext';
import { getErrorMessage } from '../utils/apiErrors';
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
 * the weather location and the Biometric devices tab - take the Settings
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
    <PageCard>
      <PageHeader
        title="Settings"
        description={
          can.view
            ? "This device's and the app's preferences, and the biometric devices that send clock-ins and clock-outs."
            : "This device's preferences."
        }
        tabs={<FolderTabs id="settings" label="Settings" tabs={tabs} value={tab} onChange={openTab} />}
        sticky
      />

      <PageBody role="tabpanel" id={`settings-panel-${tab}`} aria-labelledby={`settings-tab-${tab}`}>
        {tab === 'general' ? <GeneralSettings canView={can.view} canEdit={can.edit} /> : <BiometricSettings canEdit={can.edit} />}
      </PageBody>
    </PageCard>
  );
}

/**
 * General: this browser's own preferences (saved as soon as they're changed, open to everyone), then
 * - with the Settings View privilege - the weather location. (The sidebar's logo and name are set in
 * the setup, not here.)
 */
function GeneralSettings({ canView, canEdit }) {
  return (
    <div className={layout.page}>
      <DevicePreferences />
      {canView && <WeatherSettings canEdit={canEdit} />}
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
      const saved = await saveWeatherSettings(next);
      setPlace(saved);
      setResults(null);
      setQuery('');
      notify.success(saved ? `Weather: ${saved.name}` : 'Weather turned off');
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
                flex={1}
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

/** What each Animations choice does (motion/animationPreference.js). */
const MOTION_HINTS = {
  off: 'Nothing moves: dialogs, menus and page changes happen instantly. The loading stethoscope still beats.',
  subtle: 'Only movement that shows what changed: page and tab changes, a month sliding in, dialogs, notifications.',
  full: 'Everything: also cards and sections rising in, counts rolling up, and charts and bars growing.',
};

/** An hour of the day as on a clock: 18 → "6 PM". */
const clock = (hour) => `${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`;

/**
 * Kept in this browser only (see motion/animationPreference.js, theme/colorSchemeAuto.js), not
 * shared with other devices or users.
 */
function DevicePreferences() {
  const motion = useMotionPreference();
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
        <div>
          <Text size="sm" fw={500} id="motion-level-label">
            Animations
          </Text>
          <Text size="xs" c="dimmed" mb={8}>
            {MOTION_HINTS[motion.chosen]}
            {motion.chosen === 'full' && motion.reduced && ' This computer is set to reduce motion, so it shows as Subtle.'}
          </Text>
          <SegmentedControl
            aria-labelledby="motion-level-label"
            value={motion.chosen}
            onChange={setMotionLevel}
            data={[
              { value: 'off', label: 'Off' },
              { value: 'subtle', label: 'Subtle' },
              { value: 'full', label: 'Full' },
            ]}
          />
        </div>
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
