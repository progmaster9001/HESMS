import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { getSheetSize } from './printUtilsProperties';
import PrintSheet from './PrintSheet';
import { buildPrintCss } from './printUtils';
import classes from './PrintSheet.module.css';
import { useHolidays } from '../hooks/useHolidays';

/**
 * Renders the schedule's print sheet into a portal and calls window.print()
 * immediately — no dialog. Mount it once and call `requestPrint()` (e.g. from
 * the toolbar's Print button); it disappears again as soon as printing ends.
 *
 * <SchedulePrint schedule={schedule} settings={print.settings} signatories={signatories} showPositions={…} manpowerOnly={…} showRemarks={…}
 *                requestId={requestId} />
 * Bump `requestId` (e.g. a counter) each time you want it to print again. `holidays`: the ones to
 * print, instead of the Holidays page's (Print Settings' test print).
 */
export default function SchedulePrint({ schedule, settings, signatories, positions, notes = '', showPositions = true, manpowerOnly = false, showRemarks = true, createdAt = '', updatedAt = '', requestId, holidays: givenHolidays }) {
  const loadedHolidays = useHolidays();
  const [printing, setPrinting] = useState(false);

  // A new requestId means "print now" — including the one it's first rendered with (Print Settings'
  // test print mounts it ready to print). Noticed while rendering rather than in an effect.
  const [seenRequestId, setSeenRequestId] = useState(null);
  if (requestId !== seenRequestId) {
    setSeenRequestId(requestId);
    if (requestId) setPrinting(true);
  }

  useEffect(() => {
    if (!printing) return undefined;

    let cancelled = false;
    const finish = () => setPrinting(false);
    window.addEventListener('afterprint', finish);

    const run = async () => {
      // make sure the header image is decoded before the browser takes its snapshot
      const images = Array.from(document.querySelectorAll('[data-print-root] img'));
      await Promise.all(images.map((img) => (img.decode ? img.decode().catch(() => undefined) : undefined)));
      if (!cancelled) window.print();
    };
    const frame = requestAnimationFrame(run);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('afterprint', finish);
    };
  }, [printing]);

  if (!printing) return null;

  const size = getSheetSize(settings.paper);

  return createPortal(
    <div data-print-root className={classes.printRoot} style={{ '--sheet-h': `${size.height}mm` }}>
      <style>{buildPrintCss(settings.paper)}</style>
      <PrintSheet
        forPrint
        schedule={schedule}
        settings={settings}
        signatories={signatories}
        positions={positions}
        notes={notes}
        showPositions={showPositions}
        manpowerOnly={manpowerOnly}
        showRemarks={showRemarks}
        createdAt={createdAt}
        updatedAt={updatedAt}
        holidays={givenHolidays ?? loadedHolidays.data}
      />
    </div>,
    document.body
  );
}
