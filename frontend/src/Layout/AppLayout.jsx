import { Burger, Drawer, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import AnimatedOutlet from './AnimatedOutlet';
import Sidebar from './Sidebar';
import { SidebarMotionContext } from './SidebarMotion';
import { useBackButton } from '../hooks/useBackButton';
import { NAV_PATHS, findNavMeta } from './navConfig';
import { usePermissionsState } from './PermissionsContext';
import { canAccessPath, firstAllowedPath } from './permissions';
import classes from './AppLayout.module.css';

/**
 * App shell: a sidebar (an icon rail that expands on hover on desktop,
 * pushing the page over with it, or an off-canvas drawer on mobile) next to
 * the current route's page, rendered through AnimatedOutlet (a fading/rising
 * <Outlet />, see AnimatedOutlet.jsx).
 *
 * Use it as a layout route:
 *   <Route element={
 *     <AppLayout logoImage={appSettings.settings.logoImage} appName={appSettings.settings.appName} currentUser={currentUser} onLogout={() => setCurrentUserId(null)} />
 *   }>
 *     <Route path="/schedule" element={<ScheduleTable ... />} />
 *     ...
 *   </Route>
 */
const BLEED_PATHS = [
  '/schedule',
  '/shift-codes',
  '/employees',
  '/departments',
  '/positions',
  '/salaries',
  '/status',
  '/employees-config',
  '/holidays',
  '/users',
  '/settings',
];
// Longest the page's slide with the sidebar can take (its margin's transition, motion.css'
// --motion-duration-base), and a little more: when its transitionend doesn't come (Animations: Off).
const SIDEBAR_MOVE_MS = 260;

export default function AppLayout({ logoImage, appName, currentUser, onLogout }) {
  const { pathname } = useLocation();
  const { matrix, role } = usePermissionsState();
  // The one place access is enforced for whole pages: a role that can't view the page it's on (a
  // typed URL, an employee detail page, or its privileges changed under it) is sent to the first
  // page it can view — or, with none at all, shown a "no access" notice instead (never a redirect
  // loop).
  const allowed = canAccessPath(matrix, role, pathname);
  const fallbackPath = allowed ? null : firstAllowedPath(matrix, role);
  const isMobile = useMediaQuery('(max-width: 48em)', false, { getInitialValueInEffect: false });
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  // While the page slides with the sidebar (SidebarMotion.js): from a change until its transition ends.
  const [sidebarMoving, setSidebarMoving] = useState(false);
  const moveTimer = useRef(null);
  const contentRef = useRef(null);
  const stopMoving = () => {
    clearTimeout(moveTimer.current);
    setSidebarMoving(false);
  };
  const changeSidebar = (expanded) => {
    setSidebarExpanded(expanded);
    // No slide at all (Animations: Off, or the system's reduced motion): nothing to wait for.
    if (contentRef.current && parseFloat(getComputedStyle(contentRef.current).transitionDuration) === 0) return;
    setSidebarMoving(true);
    clearTimeout(moveTimer.current);
    moveTimer.current = setTimeout(stopMoving, SIDEBAR_MOVE_MS);
  };
  // The phone's sidebar drawer, open on the page it was opened on: going to another page (a link,
  // or Back) closes it without an effect.
  const [drawerOpenOn, setDrawerOpenOn] = useState(null);
  const mobileOpened = drawerOpenOn === pathname;
  const openMobile = () => setDrawerOpenOn(pathname);
  const closeMobile = () => setDrawerOpenOn(null);
  const toggleMobile = () => (mobileOpened ? closeMobile() : openMobile());

  // On a phone, Back on a top-level page (one in the sidebar, not a detail page like an employee's
  // own page) opens the sidebar first; Back again, with it open, goes back a page as usual. An
  // open dialog takes Back before this (see useBackButton).
  const topLevel = NAV_PATHS.includes(pathname);
  useBackButton(isMobile && allowed && topLevel && !mobileOpened, openMobile);

  // Every working page except Home and Print Settings is full-bleed on a phone — no inset card with
  // a border and rounded corners, just the page against the screen edges. (Each page's own
  // stylesheet drops its card look under the same breakpoint.)
  const bleed = BLEED_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  const { section, leaf } = findNavMeta(pathname);
  const title = leaf ? (section ? `${section.label} / ${leaf.label}` : leaf.label) : '';

  return (
    <div className={classes.shell}>
      {!isMobile && (
        <Sidebar
          logoImage={logoImage}
          appName={appName}
          currentUser={currentUser}
          onLogout={onLogout}
          onHoverChange={changeSidebar}
        />
      )}

      <div
        ref={contentRef}
        className={classes.content}
        data-offset={!isMobile ? (sidebarExpanded ? 'full' : 'rail') : undefined}
        onTransitionEnd={(event) => event.target === event.currentTarget && event.propertyName === 'margin-left' && stopMoving()}
      >
        {isMobile && (
          <div className={classes.mobileBar}>
            <Burger opened={mobileOpened} onClick={toggleMobile} size="sm" aria-label="Toggle navigation" />
            <span className={classes.mobileTitle}>{title}</span>
          </div>
        )}

        <main className={classes.main} data-bleed={bleed || undefined}>
          {allowed ? (
            <SidebarMotionContext.Provider value={sidebarMoving}>
              <AnimatedOutlet />
            </SidebarMotionContext.Provider>
          ) : fallbackPath ? (
            <Navigate to={fallbackPath} replace />
          ) : (
            <div className={classes.noAccess}>
              <Text fw={600}>You don&apos;t have access to any pages yet</Text>
              <Text size="sm" c="dimmed">
                Ask an admin to set your privileges in Users &rsaquo; Access matrix, or log out and sign in with another account.
              </Text>
            </div>
          )}
        </main>
      </div>

      <Drawer
        opened={isMobile && mobileOpened}
        onClose={closeMobile}
        withCloseButton={false}
        padding={0}
        size={260}
        zIndex={300}
        classNames={{ content: classes.drawerContent, body: classes.drawerBody }}
      >
        <Sidebar
          railMode={false}
          logoImage={logoImage}
          appName={appName}
          currentUser={currentUser}
          onLogout={onLogout}
          onNavigate={closeMobile}
        />
      </Drawer>
    </div>
  );
}
