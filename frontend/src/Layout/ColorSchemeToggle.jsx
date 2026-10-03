import { ActionIcon, Tooltip, useComputedColorScheme, useMantineColorScheme } from '@mantine/core';
import { MoonIcon, SunIcon } from '../ShiftCodeManager/Icons';

/**
 * Switches the whole app between light and dark. The choice is remembered by Mantine (in this
 * browser's local storage), so it survives a reload and the login screen. Shows a moon in light
 * mode (click for dark) and a sun in dark mode (click for light).
 *
 *   <ColorSchemeToggle tooltipPosition="right" />
 */
export default function ColorSchemeToggle({ tooltipPosition = 'right', showTooltip = true }) {
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme('light', { getInitialValueInEffect: true });
  const isDark = scheme === 'dark';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <Tooltip label={label} position={tooltipPosition} withArrow openDelay={200} disabled={!showTooltip}>
      <ActionIcon variant="subtle" color="gray" aria-label={label} onClick={() => setColorScheme(isDark ? 'light' : 'dark')}>
        {isDark ? <SunIcon width={17} height={17} /> : <MoonIcon width={17} height={17} />}
      </ActionIcon>
    </Tooltip>
  );
}
