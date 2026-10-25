import { useMemo } from 'react';
import { MantineProvider } from '@mantine/core';
import { MotionConfig } from 'framer-motion';
import { Navigate, Route, RouterProvider, Routes, createBrowserRouter } from 'react-router-dom';
import '@fontsource-variable/inter';
import '@mantine/core/styles.css';
import '@mantine/charts/styles.css';
import './motion/motion.css';
import './theme/tokens.css';
import { defaultTransition } from './motion/motion';
import { useAnimationsDisabled } from './motion/animationPreference';
import { AutoColorScheme } from './theme/colorSchemeAuto';
import { buildTheme } from './theme/theme';
import AttendanceSnackbar from './components/AttendanceSnackbar';
import DataState from './components/DataState';
import Notifications from './components/Notifications';
import { combineResources } from './hooks/resourceStore';
import { useAccessMatrix } from './hooks/useAccessControl';
import { useDepartments } from './hooks/useDepartments';
import { useLiveUpdates } from './hooks/useLiveUpdates';
import { logout, useSession } from './hooks/useSession';
import { useBrandingSettings } from './hooks/useSettings';
import AppLayout from './Layout/AppLayout';
import { ADMIN_ROLE } from './constants/roles';
import { DEFAULT_PATH } from './Layout/navConfig';
import { PermissionsProvider } from './Layout/PermissionsContext';
import { allowedDepartmentIds } from './Layout/permissions';
import ScheduleTable from './ScheduleTable/ScheduleTable';
import ScheduleBrowser from './ScheduleTable/ScheduleBrowser';
import { COUNT_GROUPS } from './ScheduleTable/scheduleConfig';
import ShiftCodeManager from './ShiftCodeManager/ShiftCodeManager';
import PrintSettings from './PrintSettings/PrintSettings';
import EmployeeManagement from './EmployeeManagement/EmployeeManagement';
import EmployeeDetail from './EmployeeManagement/EmployeeDetail';
import Holidays from './Holidays/Holidays';
import DoctorsDirectory from './DoctorsDirectory/DoctorsDirectory';
import Home from './Home/Home';
import Login from './Login/Login';
import Settings from './Settings/Settings';
import UserManagement from './Settings/UserManagement';

// The look of the whole app (src/theme/theme.js; docs/DESIGN_SYSTEM.md).
const theme = buildTheme(false);
const stillTheme = buildTheme(true);

// One route around the whole app (its pages are the <Routes> below): a data router, so a page with
// unsaved changes can ask before it's left (useBlocker — the schedule page).
const router = createBrowserRouter([{ path: '*', element: <SessionGate /> }]);

const EMPLOYEE_MANAGEMENT_PATHS = ['/employees', '/departments', '/positions', '/salaries', '/status', '/employees-config'];

function App() {
  const animationsDisabled = useAnimationsDisabled();
  return (
    <MantineProvider theme={animationsDisabled ? stillTheme : theme} defaultColorScheme="light">
      <AutoColorScheme />
      {/* notify()'s messages (components/notify.js), on every page. */}
      <Notifications />
      <MotionConfig reducedMotion={animationsDisabled ? 'always' : 'user'} transition={defaultTransition}>
        <RouterProvider router={router} />
      </MotionConfig>
    </MantineProvider>
  );
}

/**
 * Restores the session (GET /auth/me) before anything else, then shows either the login page or
 * the app. No application data lives here any more — every page loads what it needs through the
 * hooks in src/hooks/ (see docs/ARCHITECTURE.md).
 */
function SessionGate() {
  const session = useSession();
  const branding = useBrandingSettings();
  const { logoImage, appName } = branding.settings;

  return (
    <DataState state={session} loadingLabel="Signing you in…" errorTitle="Unable to reach the server." fullScreen>
      {() =>
        session.data ? (
          <SignedInApp currentUser={session.data} logoImage={logoImage} appName={appName} />
        ) : (
          <Login />
        )
      }
    </DataState>
  );
}

function SignedInApp({ currentUser, logoImage, appName }) {
  // What each role may do (Users > Access matrix) and the departments the signed-in user is
  // limited to (null = no limit — see permissions.js) are needed by every page.
  const accessMatrix = useAccessMatrix();
  const departments = useDepartments();
  // Changes made on other devices show up here without a refresh.
  useLiveUpdates();
  const scopeIds = useMemo(() => allowedDepartmentIds(currentUser, departments.data), [currentUser, departments.data]);

  return (
    <DataState state={combineResources(accessMatrix, departments)} loadingLabel="Loading…" errorTitle="Unable to load the app." fullScreen>
      {() => (
        <PermissionsProvider
          value={{
            matrix: accessMatrix.data,
            role: currentUser.role,
            scopeIds,
            canUnlockPast: currentUser.role === ADMIN_ROLE || Boolean(currentUser.canUnlockPastSchedules),
            canFixAttendance: currentUser.role === ADMIN_ROLE || Boolean(currentUser.canFixAttendance),
          }}
        >
          {/* "… clocked in": biometric punches, announced on every page. */}
          <AttendanceSnackbar />
          <Routes>
            <Route element={<AppLayout logoImage={logoImage} appName={appName} currentUser={currentUser} onLogout={logout} />}>
              <Route path="/" element={<Navigate to={DEFAULT_PATH} replace />} />
              <Route path="/home" element={<Home currentUser={currentUser} />} />
              <Route path="/schedule" element={<ScheduleBrowser />} />
              <Route path="/schedule/table" element={<ScheduleTable />} />
              <Route path="/print-settings" element={<PrintSettings />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/holidays" element={<Holidays />} />
              <Route path="/users" element={<UserManagement currentUserId={currentUser.id} />} />
              <Route path="/shift-codes" element={<ShiftCodeManager groups={COUNT_GROUPS} />} />
              {EMPLOYEE_MANAGEMENT_PATHS.map((path) => (
                <Route key={path} path={path} element={<EmployeeManagement view={path.slice(1)} />} />
              ))}
              <Route path="/employees/:employeeId" element={<EmployeeDetail />} />
              <Route path="/doctors" element={<DoctorsDirectory />} />
              {/* Unknown URL under the app shell: send them somewhere real instead of a blank page. */}
              <Route path="*" element={<Navigate to={DEFAULT_PATH} replace />} />
            </Route>
          </Routes>
        </PermissionsProvider>
      )}
    </DataState>
  );
}

export default App;
