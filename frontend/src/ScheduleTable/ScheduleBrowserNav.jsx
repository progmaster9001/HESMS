import { useId } from 'react';
import { Select, Text, UnstyledButton } from '@mantine/core';
import { LayoutGroup, motion } from 'framer-motion';
import { defaultTransition } from '../motion/motion';
import { MONTHS } from './scheduleConfig';
import classes from './ScheduleBrowser.module.css';

/**
 * Page-scoped year/month picker for the schedule browser — separate from the app's primary
 * Sidebar (which is reserved for top-level navigation), but styled and sized to match it:
 * full viewport height, flush left, no card shadow, on desktop. On mobile it instead sits above
 * the content as a normal-flow block, and the month list swaps for a dropdown `<Select>` (see
 * .monthList/.monthSelect's media query) — a full vertical list of 12 links has nowhere to go on
 * a narrow screen, so both are always rendered and CSS toggles which one shows.
 */
export default function ScheduleBrowserNav({ year, month, yearOptions, onYearChange, onMonthChange }) {
  const yearSelectOptions = yearOptions.map((y) => ({ value: String(y.value), label: y.label }));
  const monthSelectOptions = MONTHS.map((label, index) => ({ value: String(index), label }));
  const groupId = useId();

  return (
    <div className={classes.nav}>
      <Text fw={600} size="sm" className={classes.navTitle}>
        Browse schedules
      </Text>

      <Select
        label="Year"
        variant="filled"
        data={yearSelectOptions}
        value={String(year)}
        onChange={(value) => value !== null && onYearChange(Number(value))}
        allowDeselect={false}
      />

      <Select
        label="Month"
        variant="filled"
        data={monthSelectOptions}
        value={String(month)}
        onChange={(value) => value !== null && onMonthChange(Number(value))}
        allowDeselect={false}
        className={classes.monthSelect}
      />

      {/* The open month's highlight slides to the month picked (like the sidebar's), and the months
          come in one after another (--i). */}
      <LayoutGroup id={groupId}>
        <div className={classes.monthList}>
          {MONTHS.map((label, index) => (
            <UnstyledButton
              key={label}
              className={classes.monthItem}
              data-active={index === month || undefined}
              aria-current={index === month ? 'date' : undefined}
              onClick={() => onMonthChange(index)}
              style={{ '--i': index }}
            >
              {index === month && <motion.span className={classes.monthPill} layoutId="month-pill" transition={defaultTransition} />}
              <span className={classes.monthName}>{label}</span>
            </UnstyledButton>
          ))}
        </div>
      </LayoutGroup>
    </div>
  );
}
