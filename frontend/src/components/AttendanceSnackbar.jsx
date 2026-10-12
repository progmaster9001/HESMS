import { useEffect, useRef, useState } from 'react';
import { CloseButton, Portal } from '@mantine/core';
import { AnimatePresence, motion } from 'framer-motion';
import { getAttendance } from '../api/attendance';
import { onLiveChange } from '../hooks/useLiveUpdates';
import { usePolicySettings } from '../hooks/useSettings';
import { usePermissions } from '../Layout/PermissionsContext';
import { formatTime } from '../ShiftCodeManager/shiftCodeUtils';
import { playPunchSound, unlockPunchSounds } from '../utils/punchSound';
import { verifyMethod } from '../EmployeeManagement/attendanceUtils';
import EmployeeAvatar from './EmployeeAvatar';
import classes from './AttendanceSnackbar.module.css';

const MAX_SHOWN = 4; // older ones make way for new ones
const SOUND_SPACING = 0.45; // seconds between chimes when several punches arrive together
const ZERO_ID = '000000000000000000000000'; // "every punch so far" for the first look, when there were none

/**
 * "Juan Dela Cruz clocked in" — a snackbar, on whatever page is open, whenever someone punches on a
 * biometric (fingerprint or face) device. Only for roles that may view employees (attendance is personal data), and
 * the API only returns punches within the user's departments.
 *
 * When the API says new punches arrived ('attendance' on the live-update stream), the ones after
 * the last seen are fetched; those punched just now (`live`) are shown — not an old backlog a
 * device uploads after being offline. Each comes with a chime: rising for a clock-in, falling for
 * a clock-out (utils/punchSound.js).
 */
export default function AttendanceSnackbar() {
  const { view } = usePermissions('attendance');
  return view ? <Snackbars /> : null;
}

function Snackbars() {
  const [shown, setShown] = useState([]);
  const timers = useRef(new Map());
  // How long each one stays (Configuration › Attendance snackbar); read when a punch is shown, so a
  // change applies to the next one without restarting the listener.
  const seconds = usePolicySettings().data.attendanceSnackbarSeconds;
  const shownMs = useRef(seconds * 1000);
  useEffect(() => {
    shownMs.current = (Number(seconds) || 8) * 1000;
  }, [seconds]);

  const dismiss = (id) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setShown((list) => list.filter((p) => p.id !== id));
  };

  useEffect(() => {
    const pending = timers.current;
    let cursor = null; // the newest punch already seen
    let busy = false;
    let again = false;
    let stopped = false;

    const show = (punches) => {
      if (punches.length === 0) return;
      setShown((list) => [...list, ...punches].slice(-MAX_SHOWN));
      // A chime for each (rising for in, falling for out), one after another; at most MAX_SHOWN.
      punches.slice(-MAX_SHOWN).forEach((punch, i) => playPunchSound(punch.type, i * SOUND_SPACING));
      for (const punch of punches) {
        pending.set(
          punch.id,
          setTimeout(() => {
            pending.delete(punch.id);
            setShown((list) => list.filter((p) => p.id !== punch.id));
          }, shownMs.current)
        );
      }
    };

    // One fetch at a time; a notice arriving meanwhile triggers one more afterwards.
    const pull = async () => {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      try {
        do {
          again = false;
          if (cursor === null) {
            const [latest] = await getAttendance({ limit: 1 });
            cursor = latest?.id ?? ZERO_ID;
            continue;
          }
          const fresh = await getAttendance({ after: cursor, limit: 50 });
          if (stopped || fresh.length === 0) continue;
          cursor = fresh[fresh.length - 1].id;
          show(fresh.filter((p) => p.live));
          if (fresh.length === 50) again = true; // more than one page arrived at once
        } while (again && !stopped);
      } catch {
        // Offline or signed out: the next notice (or reconnect) tries again.
      } finally {
        busy = false;
      }
    };

    // Chimes need the page to have been clicked or typed on once (the browser's rule).
    window.addEventListener('pointerdown', unlockPunchSounds);
    window.addEventListener('keydown', unlockPunchSounds);

    pull(); // where "new" starts: nothing from before this page opened is announced
    const unsubscribe = onLiveChange((resources) => {
      if (!resources || resources.includes('attendance')) pull();
    });
    return () => {
      window.removeEventListener('pointerdown', unlockPunchSounds);
      window.removeEventListener('keydown', unlockPunchSounds);
      stopped = true;
      unsubscribe();
      pending.forEach(clearTimeout);
      pending.clear();
    };
  }, []);

  return (
    <Portal>
      <div className={classes.stack} role="status" aria-live="polite">
        <AnimatePresence initial={false}>
          {shown.map((punch) => (
            <motion.div
              key={punch.id}
              layout
              initial={{ opacity: 0, y: -24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40, transition: { duration: 0.18 } }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              className={classes.snackbar}
              data-type={punch.type}
            >
              <PunchSnackbar punch={punch} onClose={() => dismiss(punch.id)} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Portal>
  );
}

function PunchSnackbar({ punch, onClose }) {
  const who = punch.employee?.name ?? `User ID ${punch.pin}`;
  const action = punch.type === 'in' ? 'clocked in' : 'clocked out';
  const shift = punch.shiftCode
    ? `${punch.shiftCode} ${formatTime(punch.rangeStart)}–${formatTime(punch.rangeEnd)}`
    : punch.employee
      ? 'No shift at this time'
      : 'Not matched to an employee';
  const flag = punch.lateMinutes > 0 ? `Late ${punch.lateMinutes} min` : punch.undertimeMinutes > 0 ? `Undertime ${punch.undertimeMinutes} min` : '';

  return (
    <>
      <span className={classes.marker} aria-hidden />
      <EmployeeAvatar employee={punch.employee ?? { name: who }} size={36} />
      <div className={classes.body}>
        <div className={classes.title}>
          <span className={classes.name}>{who}</span> {action}
        </div>
        <div className={classes.detail}>
          {formatTime(punch.time.slice(0, 5))} · {shift}
          {verifyMethod(punch) && ` · ${verifyMethod(punch)}`}
          {flag && <span className={classes.flag}> · {flag}</span>}
        </div>
      </div>
      <CloseButton size="sm" aria-label="Dismiss" onClick={onClose} />
    </>
  );
}
