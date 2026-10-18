import { useState } from 'react';
import { Button, Group, Switch, Text } from '@mantine/core';
import Modal from '../components/Modal';
import { useHolidays } from '../hooks/useHolidays';
import { PrinterIcon } from '../ShiftCodeManager/Icons';
import PrintPreview from './PrintPreview';
import PrintSheet from './PrintSheet';
import classes from './PrintDialog.module.css';

/**
 * The schedule page's Print: a preview of the printout with its options, then the browser's print.
 * The options are for this print: positions under the names (starting as the schedule's own choice
 * or Print Settings'), and only the "Total manpower of the day" row instead of all the total rows
 * (off to start with). `onPrint({ showPositions, manpowerOnly })` prints with them.
 *
 *   <PrintDialog opened={…} onClose={…} onPrint={(options) => …} title="Accounting" subtitle="October 2026, days 16–31"
 *     schedule={schedule} settings={settings} signatories={…} positions={…} notes={…} defaultShowPositions={…} />
 */
export default function PrintDialog({ opened, onClose, ...props }) {
  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={600}>Print</Text>} size="min(1400px, 96vw)" radius="lg" centered>
      {/* Mounted only while open, so each opening starts from the defaults. */}
      {opened && <PrintForm {...props} onClose={onClose} />}
    </Modal>
  );
}

function PrintForm({ title, subtitle, schedule, settings, signatories, positions, notes, defaultShowPositions, onPrint, onClose }) {
  const holidays = useHolidays().data;
  const [showPositions, setShowPositions] = useState(defaultShowPositions);
  const [manpowerOnly, setManpowerOnly] = useState(false);

  return (
    <>
      <div className={classes.bar}>
        <Group gap="xl" className={classes.options}>
          <Switch
            label="Positions on the printout"
            description="Each employee's position under their name."
            checked={showPositions}
            onChange={(e) => setShowPositions(e.currentTarget.checked)}
          />
          <Switch
            label="Show only total manpower row"
            description="Leaves out the Total Day, AM, PM and Night Shift rows."
            checked={manpowerOnly}
            onChange={(e) => setManpowerOnly(e.currentTarget.checked)}
          />
        </Group>
        <Group gap="xs" wrap="nowrap">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button leftSection={<PrinterIcon width={16} height={16} />} onClick={() => onPrint({ showPositions, manpowerOnly })} data-autofocus>
            Print
          </Button>
        </Group>
      </div>

      <PrintPreview title={title} subtitle={subtitle} paperKey={settings.paper}>
        <PrintSheet
          schedule={schedule}
          settings={settings}
          signatories={signatories}
          positions={positions}
          notes={notes}
          showPositions={showPositions}
          manpowerOnly={manpowerOnly}
          holidays={holidays}
        />
      </PrintPreview>
    </>
  );
}
