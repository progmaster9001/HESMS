import { ActionIcon, Tooltip, useComputedColorScheme, useMantineColorScheme } from '@mantine/core';
import { setColorSchemeAuto, useColorSchemeAuto } from '../theme/colorSchemeAuto';
import { MoonIcon, SunIcon } from '../ShiftCodeManager/Icons';
import classes from './ColorSchemeToggle.module.css';

/**
 * Switches the whole app between light and dark. The choice is remembered by Mantine (in this
 * browser's local storage), so it survives a reload and the login screen. Shows a moon in light
 * mode (click for dark) and a sun in dark mode (click for light). Choosing here turns off
 * automatic dark mode (Settings › General; theme/colorSchemeAuto.js).
 *
 *   <ColorSchemeToggle tooltipPosition="right" />
 */
export default function ColorSchemeToggle({ tooltipPosition = 'right', showTooltip = true }) {
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme('light', { getInitialValueInEffect: true });
  const auto = useColorSchemeAuto();
  const isDark = scheme === 'dark';
  const label = `${isDark ? 'Switch to light mode' : 'Switch to dark mode'}${auto ? ' (turns off automatic)' : ''}`;

  const toggle = () => {
    setColorSchemeAuto(false);
    setColorScheme(isDark ? 'light' : 'dark');
  };

  return (
    <Tooltip label={label} position={tooltipPosition} withArrow openDelay={200} disabled={!showTooltip}>
      <ActionIcon variant="subtle" color="gray" aria-label={label} onClick={toggle}>
        {/* A new key on each switch, so the new icon spins in. */}
        <span key={isDark ? 'sun' : 'moon'} className={classes.icon}>
          {isDark ? <SunIcon width={17} height={17} /> : <MoonIcon width={17} height={17} />}
        </span>
      </ActionIcon>
    </Tooltip>
  );
}
