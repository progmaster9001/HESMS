import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActionIcon, Group, Text, Tooltip, UnstyledButton } from '@mantine/core';
import DataState from '../components/DataState';
import Modal from '../components/Modal';
import { combineResources } from '../hooks/resourceStore';
import { useDepartments } from '../hooks/useDepartments';
import { useEmployeeDirectory } from '../hooks/useEmployees';
import { usePositions } from '../hooks/usePositions';
import { useScheduleById, useShifts } from '../hooks/useSchedules';
import { usePrintSettings } from '../hooks/useSettings';
import { useShiftCodes } from '../hooks/useShiftCodes';
import { useHolidays } from '../hooks/useHolidays';
import { MinusIcon, PlusIcon } from '../ShiftCodeManager/Icons';
import PrintSheet from './PrintSheet';
import { PAGE_MARGIN_MM, getPaper, getSheetSize } from './printUtilsProperties';
import { scheduleSignatories } from './scheduleUtils';
import useSchedule from './useSchedule';
import classes from './SchedulePrintView.module.css';

const PX_PER_MM = 96 / 25.4;
const FRAME_PAD = 16; // .frame's padding (SchedulePrintView.module.css)
// Zoom, as a multiple of "fit to the window": up to four times that, by 25% a click.
const MAX_ZOOM = 4;
const ZOOM_STEP = 1.25;
const clampZoom = (value) => Math.min(MAX_ZOOM, Math.max(1, Math.round(value * 100) / 100));

/**
 * Browse schedules › the printed version of a schedule, to look at: the same sheet Print makes
 * (header image, table, legend, notes, signatories) on the paper set in Print Settings, scaled to
 * the window, and zoomable from there (− / + / the level to fit again, a two-finger pinch, Ctrl +
 * wheel) so a phone can read it. Only for looking at (printing is from the schedule itself), so it
 * opens for any month, past ones included.
 *
 *   <SchedulePrintView scheduleId={id} onClose={() => setViewing(null)} />
 */
export default function SchedulePrintView({ scheduleId, onClose }) {
  const record = useScheduleById(scheduleId);
  const departments = useDepartments();
  const employees = useEmployeeDirectory();
  const positions = usePositions();
  const shiftCodes = useShiftCodes();
  const shifts = useShifts();
  const print = usePrintSettings();

  return (
    <Modal opened onClose={onClose} title={<Text fw={600}>Printed version</Text>} size="min(1400px, 96vw)" radius="lg" centered>
      <DataState
        state={combineResources(record, departments, employees, positions, shiftCodes, shifts, print)}
        loadingLabel="Loading schedule…"
        errorTitle="Unable to load this schedule."
      >
        {() =>
          record.data ? (
            <PrintView
              record={record.data}
              departments={departments.data}
              employees={employees.data}
              positions={positions.data}
              shiftCodes={shiftCodes.data}
              savedShifts={shifts.data}
              settings={print.settings}
            />
          ) : (
            <Text size="sm" c="dimmed">
              This schedule no longer exists.
            </Text>
          )
        }
      </DataState>
    </Modal>
  );
}

function PrintView({ record, departments, employees, positions, shiftCodes, savedShifts, settings }) {
  const schedule = useSchedule({ schedule: record, departments, employees, shiftCodes, savedShifts });
  const holidays = useHolidays().data;
  const { days } = schedule;
  const signatories = scheduleSignatories(record, employees, days[days.length - 1]?.key, positions, settings);
  const rangeLabel = days.length > 0 ? `${schedule.monthLabel}, days ${days[0].day}–${days[days.length - 1].day}` : '';
  const paper = getPaper(settings.paper);
  const sheet = getSheetSize(settings.paper);

  // The paper at its real size, scaled to the dialog's width (`fit`; its unscaled height measured,
  // so the space it takes up matches the scaled look) — then zoomed in from there (`zoom`, 1 = fit).
  const frameRef = useRef(null);
  const paperRef = useRef(null);
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const page = paperRef.current;
    if (!frame || !page) return undefined;
    const measure = () => {
      const style = getComputedStyle(frame);
      const inner = frame.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const scale = Math.min(1.6, inner / (paper.width * PX_PER_MM));
      setFit({ scale, height: page.offsetHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(page);
    return () => observer.disconnect();
  }, [paper.width]);

  const [zoom, setZoom] = useState(1);
  const scale = fit.scale * zoom;
  // The point of the paper to keep in place across a zoom (under the fingers, the pointer or the
  // frame's middle): set just before the zoom changes, applied once the paper has its new size.
  const anchor = useRef(null);
  const zoomTo = (next, focus) => {
    const frame = frameRef.current;
    const target = clampZoom(next);
    if (!frame || target === zoom) return;
    const fx = focus?.x ?? frame.clientWidth / 2;
    const fy = focus?.y ?? frame.clientHeight / 2;
    anchor.current = { fx, fy, x: (frame.scrollLeft + fx - FRAME_PAD) / scale, y: (frame.scrollTop + fy - FRAME_PAD) / scale };
    setZoom(target);
  };
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const point = anchor.current;
    if (!frame || !point) return;
    anchor.current = null;
    frame.scrollLeft = point.x * scale + FRAME_PAD - point.fx;
    frame.scrollTop = point.y * scale + FRAME_PAD - point.fy;
  }, [scale]);

  // Pinch with two fingers (phones, tablets) or Ctrl + wheel / a trackpad pinch (desktop) zooms;
  // one finger pans the zoomed paper as usual. Non-passive, so the page itself doesn't zoom instead.
  const pinch = useRef(null);
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const midpoint = (touches) => {
      const box = frame.getBoundingClientRect();
      return {
        x: (touches[0].clientX + touches[1].clientX) / 2 - box.left,
        y: (touches[0].clientY + touches[1].clientY) / 2 - box.top,
      };
    };
    const spread = (touches) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
    const onTouchStart = (event) => {
      if (event.touches.length === 2) pinch.current = { spread: spread(event.touches), zoom };
    };
    const onTouchMove = (event) => {
      if (event.touches.length !== 2 || !pinch.current) return;
      event.preventDefault();
      zoomTo((pinch.current.zoom * spread(event.touches)) / pinch.current.spread, midpoint(event.touches));
    };
    const onTouchEnd = (event) => {
      if (event.touches.length < 2) pinch.current = null;
    };
    const onWheel = (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const box = frame.getBoundingClientRect();
      zoomTo(zoom * Math.exp(-event.deltaY / 300), { x: event.clientX - box.left, y: event.clientY - box.top });
    };
    frame.addEventListener('touchstart', onTouchStart, { passive: true });
    frame.addEventListener('touchmove', onTouchMove, { passive: false });
    frame.addEventListener('touchend', onTouchEnd);
    frame.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      frame.removeEventListener('touchstart', onTouchStart);
      frame.removeEventListener('touchmove', onTouchMove);
      frame.removeEventListener('touchend', onTouchEnd);
      frame.removeEventListener('wheel', onWheel);
    };
  });

  return (
    <>
      <div className={classes.heading}>
        <div>
          <Text fw={600}>{record.name || schedule.department?.name}</Text>
          <Text size="xs" c="dimmed">
            {rangeLabel} · {paper.label}, landscape
          </Text>
        </div>
        <Group gap={4} wrap="nowrap" className={classes.zoom}>
          <Tooltip label="Zoom out">
            <ActionIcon variant="default" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => zoomTo(zoom / ZOOM_STEP)}>
              <MinusIcon />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={zoom > 1 ? 'Fit to the window' : 'Fits the window'}>
            <UnstyledButton className={classes.zoomLevel} onClick={() => zoomTo(1)} aria-label="Zoom: fit to the window">
              {Math.round(zoom * 100)}%
            </UnstyledButton>
          </Tooltip>
          <Tooltip label="Zoom in">
            <ActionIcon variant="default" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => zoomTo(zoom * ZOOM_STEP)}>
              <PlusIcon />
            </ActionIcon>
          </Tooltip>
        </Group>
      </div>

      <div ref={frameRef} className={classes.frame} data-zoomed={zoom > 1 || undefined}>
        <div style={{ width: paper.width * PX_PER_MM * scale, height: fit.height * scale || undefined }}>
          <div
            ref={paperRef}
            className={classes.paper}
            style={{
              width: `${paper.width}mm`,
              minHeight: `${paper.height}mm`,
              padding: `${PAGE_MARGIN_MM}mm`,
              transform: `scale(${scale})`,
              '--sheet-h': `${sheet.height}mm`,
            }}
          >
            <PrintSheet
              schedule={schedule}
              settings={settings}
              signatories={signatories}
              positions={positions}
              notes={record.notes ?? ''}
              showPositions={record.showPositions ?? settings.showPositions ?? true}
              holidays={holidays}
            />
          </div>
        </div>
      </div>
    </>
  );
}
