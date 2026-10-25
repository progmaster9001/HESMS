import { useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ActionIcon, Button, Group, Text, Tooltip, UnstyledButton } from '@mantine/core';
import Modal from '../components/Modal';
import { APP_VERSION } from '../constants/brand';
import { LayoutGroup, motion } from 'framer-motion';
import { getInitials } from '../ScheduleTable/scheduleUtils';
import ColorSchemeToggle from './ColorSchemeToggle';
import { CalendarIcon, LogoutIcon } from './Icons';
import { isPathActive } from './navConfig';
import { usePermissionsState } from './PermissionsContext';
import { navSectionsFor } from './permissions';
import classes from './Sidebar.module.css';

/**
 * Sidebar navigation. Each leaf is a real React Router link — the active
 * page comes from the current URL (useLocation), not from state passed in,
 * so the browser's back/forward and a hard refresh both land in the right
 * place. A group's sub-items (e.g. Shift Management's Schedule / Print
 * Settings / Shift Codes) always show — there's no per-group expand/collapse.
 *
 * <Sidebar onNavigate={...} onHoverChange={...} />
 *
 * On desktop it rests as an icon-only rail and expands to full width on
 * hover, pushing the page's content over with it — AppLayout owns that
 * reflow, so it needs to know when the hover state changes: `onHoverChange`
 * fires with the new boolean every time. Pass `railMode={false}` when
 * rendering the same sidebar inside a mobile drawer, where there's no point
 * collapsing to icons-only — this also turns off the standalone instance's
 * `position: fixed`, since the Drawer already handles its own positioning.
 * `onNavigate`, if given, fires after every link click — AppLayout uses it
 * to close that drawer.
 *
 * `logoImage` (the logo's address) and `appName` (plain text), both set in the setup, replace the default
 * mark and add a heading + fixed supporting text ("Hospital Employee and Scheduling Management System")
 * at the top — `appName` only shows once the sidebar is expanded (there's no room for it on the
 * icon-only rail), and only if it's actually set; leaving both unset shows just the default mark
 * with no label.
 *
 * `currentUser` ({ name, role }, whoever signed in on the login page) drives the account footer at
 * the bottom: an avatar (initials) plus name/role once expanded, and a Log out button that always
 * shows. Confirming it calls `onLogout`, which ends the session and returns to the login page. The
 * nav itself only lists the pages that user's role can view (see permissions.js).
 *
 * The active item's highlight is a single `motion.div` shared across the nav
 * list via `layoutId`, so it slides between items instead of snapping. Scoped
 * to this Sidebar instance's own `<LayoutGroup>` (keyed by useId()) because
 * the desktop sidebar and the one inside the mobile Drawer can both be
 * mounted at once — without that scoping they'd fight over the same pill.
 */
// The highlight follows the page with a soft spring: quick, a touch of give, no wobble.
const PILL_SPRING = { type: 'spring', stiffness: 520, damping: 40, mass: 0.8 };

/**
 * A ripple spreading from where an item was pressed (pointer down), under its icon and label — the
 * item's own feedback for the click (Animations: Subtle and Full; none at Off). It removes itself
 * once it has faded.
 */
function ripple(event) {
  if (document.documentElement.dataset.motion === 'off') return;
  const item = event.currentTarget;
  const box = item.getBoundingClientRect();
  const size = Math.max(box.width, box.height) * 2.2;
  const wave = document.createElement('span');
  wave.className = classes.ripple;
  wave.style.width = wave.style.height = `${size}px`;
  wave.style.left = `${event.clientX - box.left - size / 2}px`;
  wave.style.top = `${event.clientY - box.top - size / 2}px`;
  wave.addEventListener('animationend', () => wave.remove());
  item.appendChild(wave);
}

export default function Sidebar({
  railMode = true,
  logoImage,
  appName,
  currentUser,
  onLogout,
  onNavigate,
  onHoverChange,
}) {
  const { pathname } = useLocation();
  const { matrix, role } = usePermissionsState();
  // Only the pages the current role can view (see permissions.js) — and no group left empty.
  const navSections = navSectionsFor(matrix, role);
  const [hovered, setHovered] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const isRail = railMode && !hovered;
  const groupId = useId();

  const setHoveredAndNotify = (value) => {
    setHovered(value);
    onHoverChange?.(value);
  };

  return (
    <nav
      className={classes.sidebar}
      data-rail={isRail || undefined}
      data-standalone={railMode || undefined}
      onMouseEnter={() => setHoveredAndNotify(true)}
      onMouseLeave={() => setHoveredAndNotify(false)}
    >
      <div className={classes.brand}>
        <div className={classes.brandRow}>
          <div className={classes.logo} data-default={!logoImage || undefined}>
            {logoImage ? <img src={logoImage} alt="" className={classes.logoImage} /> : <CalendarIcon width={24} height={24} />}
          </div>
          {!isRail && appName && (
            <div className={classes.brandText}>
              <span className={classes.brandHeading}>{appName}</span>
              <span className={classes.brandSubtext}>Hospital Employee and Scheduling Management System</span>
            </div>
          )}
        </div>
        {/* The version being run (constants/brand.js) - short on the icon-only rail. */}
        {APP_VERSION && <span className={classes.version}>{isRail ? `v${APP_VERSION}` : `Version ${APP_VERSION}`}</span>}
      </div>

      <div className={classes.navList}>
        <LayoutGroup id={groupId}>
          {navSections.map((section, index) => {
            const Icon = section.icon;
            // Its place in the list: the items come in one after another when the sidebar first shows.
            const place = { '--i': index };

            if (!section.items) {
              // a top-level leaf with no group
              const isActive = isPathActive(pathname, section.path);
              const button = (
                <UnstyledButton
                  key={section.key}
                  component={Link}
                  to={section.path}
                  className={classes.navButton}
                  data-active={isActive || undefined}
                  aria-current={isActive || undefined}
                  onClick={onNavigate}
                  onPointerDown={ripple}
                  style={place}
                >
                  {isActive && (
                    <motion.div className={classes.activePill} layoutId="active-pill" transition={PILL_SPRING} />
                  )}
                  <Icon className={classes.navIcon} />
                  {!isRail && <span className={classes.navLabel}>{section.label}</span>}
                </UnstyledButton>
              );
              return isRail ? (
                <Tooltip key={section.key} label={section.label} position="right" withArrow openDelay={200}>
                  {button}
                </Tooltip>
              ) : (
                button
              );
            }

            // a group, e.g. Shift Management — its sub-items always show, no expand/collapse
            const groupHasActive = section.items.some((item) => isPathActive(pathname, item.path));

            const groupHeader = isRail ? (
              <div className={classes.navButton} data-active={groupHasActive || undefined} data-static>
                {groupHasActive && (
                  <motion.div className={classes.activePill} layoutId="active-pill" transition={PILL_SPRING} />
                )}
                <Icon className={classes.navIcon} />
              </div>
            ) : (
              <div className={classes.navButton} data-static>
                <Icon className={classes.navIcon} />
                <span className={classes.navLabel}>{section.label}</span>
              </div>
            );

            return (
              <div key={section.key} className={classes.group} style={place}>
                {isRail ? (
                  <Tooltip label={section.label} position="right" withArrow openDelay={200}>
                    {groupHeader}
                  </Tooltip>
                ) : (
                  groupHeader
                )}

                {!isRail && (
                  <div className={classes.subList}>
                    {section.items.map((item) => {
                      const ItemIcon = item.icon;
                      const isActive = isPathActive(pathname, item.path);
                      return (
                        <UnstyledButton
                          key={item.key}
                          component={Link}
                          to={item.path}
                          className={classes.subButton}
                          data-active={isActive || undefined}
                          aria-current={isActive || undefined}
                          onClick={onNavigate}
                          onPointerDown={ripple}
                        >
                          {isActive && (
                            <motion.div
                              className={classes.subActivePill}
                              layoutId="active-pill"
                              transition={PILL_SPRING}
                            />
                          )}
                          <ItemIcon className={classes.subIcon} />
                          <span className={classes.navLabel}>{item.label}</span>
                        </UnstyledButton>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </LayoutGroup>
      </div>

      <div className={classes.account}>
        <div className={classes.accountUser}>
          <div className={classes.avatar}>{currentUser ? getInitials(currentUser.name) : '?'}</div>
          {!isRail && (
            <div className={classes.accountText}>
              <span className={classes.accountName}>{currentUser?.name ?? 'Not signed in'}</span>
              <span className={classes.accountRole}>{currentUser?.role ?? ''}</span>
            </div>
          )}
        </div>

        <Group gap={2} wrap="nowrap" className={classes.accountActions}>
          <ColorSchemeToggle showTooltip={isRail} />
          <Tooltip label="Log out" position="right" withArrow openDelay={200} disabled={!isRail}>
            <ActionIcon variant="subtle" color="gray" aria-label="Log out" onClick={() => setLogoutOpen(true)}>
              <LogoutIcon width={17} height={17} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </div>

      <Modal
        opened={logoutOpen}
        onClose={() => setLogoutOpen(false)}
        title={<Text fw={600}>Log out</Text>}
        centered
        radius="lg"
        size="sm"
        zIndex={400} // above the phone menu drawer (z-index 300) this sidebar can be rendered inside
      >
        <Text size="sm" c="dimmed" mb="md">
          You&apos;ll need to sign back in to continue.
        </Text>
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={() => setLogoutOpen(false)}>
            Cancel
          </Button>
          <Button
            color="red"
            onClick={() => {
              setLogoutOpen(false);
              onLogout?.();
            }}
          >
            Log out
          </Button>
        </Group>
      </Modal>
    </nav>
  );
}
