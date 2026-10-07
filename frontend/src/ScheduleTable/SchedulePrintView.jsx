import { useLayoutEffect, useRef, useState } from 'react';
import { Button, Group, Text } from '@mantine/core';
import DataState from '../components/DataState';
import Modal from '../components/Modal';
import { combineResources } from '../hooks/resourceStore';
import { useDepartments } from '../hooks/useDepartments';
import { useEmployeeDirectory } from '../hooks/useEmployees';
import { usePositions } from '../hooks/usePositions';
import { useScheduleById, useShifts } from '../hooks/useSchedules';
import { usePrintSettings } from '../hooks/useSettings';
import { useShiftCodes } from '../hooks/useShiftCodes';
import PrintSheet from './PrintSheet';
import SchedulePrint from './SchedulePrint';
import { PAGE_MARGIN_MM, getPaper, getSheetSize } from './printUtilsProperties';
import { buildSignatories } from './scheduleUtils';
import useSchedule from './useSchedule';
import classes from './SchedulePrintView.module.css';

const PX_PER_MM = 96 / 25.4;

/**
 * Browse schedules › the printed version of a schedule, to look at: the same sheet Print makes
 * (header image, table, legend, notes, signatories) on the paper set in Print Settings, scaled to
 * the window. Only a view, so it opens for any month, past ones included; Print prints it as is.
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
  const { days } = schedule;
  const signatories = buildSignatories(employees, record.signatoryIds, days[days.length - 1]?.key, positions, settings);
  const rangeLabel = days.length > 0 ? `${schedule.monthLabel}, days ${days[0].day}–${days[days.length - 1].day}` : '';
  const paper = getPaper(settings.paper);
  const sheet = getSheetSize(settings.paper);
  const [printRequestId, setPrintRequestId] = useState(0);

  // The paper at its real size, scaled to the dialog's width (and its height measured, so
  // the space it takes up matches the scaled look).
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
      setFit({ scale, height: page.offsetHeight * scale });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(page);
    return () => observer.disconnect();
  }, [paper.width]);

  return (
    <>
      <Group justify="space-between" align="flex-start" gap="sm" mb="sm">
        <div>
          <Text fw={600}>{record.name || schedule.department?.name}</Text>
          <Text size="xs" c="dimmed">
            {rangeLabel} · {paper.label}, landscape (Print Settings). In the print dialog, set Paper size to {paper.dialog}.
          </Text>
        </div>
        <Button onClick={() => setPrintRequestId((id) => id + 1)}>Print</Button>
      </Group>

      <div ref={frameRef} className={classes.frame}>
        <div style={{ height: fit.height || undefined }}>
          <div
            ref={paperRef}
            className={classes.paper}
            style={{
              width: `${paper.width}mm`,
              minHeight: `${paper.height}mm`,
              padding: `${PAGE_MARGIN_MM}mm`,
              transform: `scale(${fit.scale})`,
              '--sheet-h': `${sheet.height}mm`,
            }}
          >
            <PrintSheet
              schedule={schedule}
              rangeLabel={rangeLabel}
              settings={settings}
              signatories={signatories}
              positions={positions}
              notes={record.notes ?? ''}
            />
          </div>
        </div>
      </div>

      <SchedulePrint
        schedule={schedule}
        rangeLabel={rangeLabel}
        settings={settings}
        signatories={signatories}
        positions={positions}
        notes={record.notes ?? ''}
        requestId={printRequestId}
      />
    </>
  );
}
