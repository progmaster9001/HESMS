import { useState } from 'react';
import { Button, Group, Stack, Switch, Text } from '@mantine/core';
import Modal from '../components/Modal';
import { PrinterIcon } from '../ShiftCodeManager/Icons';
import { FOOTER_ROWS } from './scheduleConfig';
import { getPaper } from './printUtilsProperties';
import classes from './PrintDialog.module.css';

const SKETCH_ROWS = 6; // employee rows drawn in the sketch

/**
 * The schedule page's Print: the options for this print, with a small sketch of the page (placeholders,
 * not the schedule itself) showing what they change, then the browser's print. The options:
 * positions under the names (starting as the schedule's own choice or Print Settings'), only the
 * "Total manpower of the day" row instead of all the total rows (off to start with), the legend
 * (starting as Print Settings says) and the remarks & holidays box (on to start with).
 * `onPrint({ showPositions, manpowerOnly, showLegend, showRemarks })` prints with them.
 *
 *   <PrintDialog opened={…} onClose={…} onPrint={(options) => …} settings={printSettings} defaultShowPositions={…} />
 */
export default function PrintDialog({ opened, onClose, ...props }) {
  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={600}>Print</Text>} size="lg" radius="lg" centered>
      {/* Mounted only while open, so each opening starts from the defaults. */}
      {opened && <PrintForm {...props} onClose={onClose} />}
    </Modal>
  );
}

function PrintForm({ settings, defaultShowPositions, onPrint, onClose }) {
  const [showPositions, setShowPositions] = useState(defaultShowPositions);
  const [manpowerOnly, setManpowerOnly] = useState(false);
  const [showLegend, setShowLegend] = useState(Boolean(settings.showLegend));
  const [showRemarks, setShowRemarks] = useState(true);

  return (
    <Stack gap="md">
      <Stack gap="sm">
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
        <Switch
          label="Legend"
          description="The shift codes used, with their times, above the schedule's name."
          checked={showLegend}
          onChange={(e) => setShowLegend(e.currentTarget.checked)}
        />
        <Switch
          label="Remarks and holidays"
          description="The box on the table's top right: the half's holidays and the schedule's notes."
          checked={showRemarks}
          onChange={(e) => setShowRemarks(e.currentTarget.checked)}
        />
      </Stack>

      <PrintSketch
        settings={settings}
        showPositions={showPositions}
        manpowerOnly={manpowerOnly}
        showLegend={showLegend}
        showRemarks={showRemarks}
      />

      <Group justify="flex-end" gap="xs">
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
        <Button leftSection={<PrinterIcon width={16} height={16} />} onClick={() => onPrint({ showPositions, manpowerOnly, showLegend, showRemarks })} data-autofocus>
          Print
        </Button>
      </Group>
    </Stack>
  );
}

/**
 * The page in outline, on the paper set in Print Settings: the header and title (when shown), the
 * legend and the remarks & holidays box above the table (`showLegend`, `showRemarks`), the table's rows (a position line under each
 * name with `showPositions`), its total rows (just the manpower one with `manpowerOnly`), the
 * signatures and the notes at the bottom corners (with the confidentiality note).
 */
function PrintSketch({ settings, showPositions, manpowerOnly, showLegend, showRemarks }) {
  const paper = getPaper(settings.paper);
  const totalRows = FOOTER_ROWS.filter((row) => !manpowerOnly || row.showColumnTotals);

  return (
    <div className={classes.desk}>
      <div className={classes.page} style={{ aspectRatio: `${paper.width} / ${paper.height}` }} aria-label="Sketch of the printout">
        {settings.showDates !== false && (
          <div className={classes.dates}>
            <span className={classes.footLine} />
            <span className={classes.footLine} />
          </div>
        )}
        <div className={classes.top}>
          {settings.headerImage && <div className={classes.headerBlock} />}
          {settings.showTitle && <div className={classes.titleBar} />}
        </div>

        <div className={classes.above}>
          <div className={classes.aboveLeft}>
            {showLegend && <div className={classes.box}>Legend</div>}
            {settings.showTitle && <div className={classes.nameBar} />}
          </div>
          {showRemarks && <div className={classes.box}>Remarks and Holidays</div>}
        </div>

        <div className={classes.table}>
          <div className={classes.headRow} />
          {Array.from({ length: SKETCH_ROWS }, (_, index) => (
            <div key={index} className={classes.row} data-tall={showPositions || undefined}>
              <div className={classes.nameCell}>
                <span className={classes.nameLine} />
                {showPositions && <span className={classes.positionLine} />}
              </div>
              <div className={classes.daysCell} />
            </div>
          ))}
          {totalRows.map((row) => (
            <div key={row.key} className={classes.totalRow}>
              <span className={classes.totalLabel}>{row.label}</span>
              <div className={classes.daysCell} />
            </div>
          ))}
        </div>

        <div className={classes.signatures}>
          <span className={classes.signature} />
          <span className={classes.signature} />
        </div>

        {settings.showConfidentialNote !== false && (
          <div className={classes.footer}>
            <span className={classes.footLine} />
            <span className={classes.footLine} />
          </div>
        )}
      </div>
    </div>
  );
}
