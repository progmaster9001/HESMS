import { Text } from '@mantine/core';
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
import PrintPreview from './PrintPreview';
import PrintSheet from './PrintSheet';
import { scheduleSignatories } from './scheduleUtils';
import useSchedule from './useSchedule';

/**
 * Browse schedules › the printed version of a schedule, to look at: the same sheet Print makes
 * (header image, table, legend, notes, signatories) on the paper set in Print Settings, scaled to
 * the window and zoomable (PrintPreview.jsx) so a phone can read it. Only for looking at (printing
 * is from the schedule itself), so it opens for any month, past ones included.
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

  return (
    <PrintPreview title={record.name || schedule.department?.name} subtitle={rangeLabel} paperKey={settings.paper}>
      <PrintSheet
        schedule={schedule}
        settings={settings}
        signatories={signatories}
        positions={positions}
        notes={record.notes ?? ''}
        showPositions={record.showPositions ?? settings.showPositions ?? true}
        holidays={holidays}
        createdAt={record.createdAt}
        updatedAt={record.updatedAt}
      />
    </PrintPreview>
  );
}
