import { useState } from 'react';
import { SegmentedControl } from '@mantine/core';
import { holidaysInYear } from '../constants/holidays';
import { MONTHS } from '../ScheduleTable/scheduleConfig';
import BirthdayList, { BIRTHDAYS_SHOWN } from './BirthdayList';
import { ViewAllButton } from './CappedList';
import HolidayCalendar from './HolidayCalendar';
import HomeCard from './HomeCard';
import { hasMore } from './homeUtils';

const pad = (n) => String(n).padStart(2, '0');

/**
 * Holidays and birthdays: dates to plan around, in one panel with a tab each (only the ones the role
 * may see — Users › Access matrix › Home: Holidays, Birthdays). Holidays is a month calendar
 * (HolidayCalendar.jsx), birthdays this month's list (BirthdayList.jsx); each tab says how many
 * this month has.
 */
export default function DatesCard({ holidays, birthdays, today, labelOf, canViewEmployees, showHolidays, showBirthdays }) {
  const tabs = [showHolidays && 'holidays', showBirthdays && 'birthdays'].filter(Boolean);
  const [picked, setPicked] = useState(tabs[0]);
  const [allOpen, setAllOpen] = useState(false);
  const tab = tabs.includes(picked) ? picked : tabs[0];

  const month = today.getMonth();
  const prefix = `${today.getFullYear()}-${pad(month + 1)}-`;
  const holidayCount = holidaysInYear(holidays, today.getFullYear(), { activeOnly: true }).filter((h) => h.date.startsWith(prefix)).length;
  const title = tabs.length === 2 ? 'Holidays and birthdays' : tab === 'holidays' ? 'Holidays' : 'Birthdays';

  return (
    <HomeCard
      title={title}
      subtitle={MONTHS[month]}
      action={tab === 'birthdays' && hasMore(birthdays, BIRTHDAYS_SHOWN) && <ViewAllButton onClick={() => setAllOpen(true)} />}
    >
      {tabs.length === 2 && (
        <SegmentedControl
          size="xs"
          fullWidth
          value={tab}
          onChange={setPicked}
          aria-label="Show holidays or birthdays"
          data={[
            { value: 'holidays', label: `Holidays · ${holidayCount}` },
            { value: 'birthdays', label: `Birthdays · ${birthdays.length}` },
          ]}
        />
      )}
      {tab === 'holidays' ? (
        <HolidayCalendar holidays={holidays} today={today} />
      ) : (
        <BirthdayList
          birthdays={birthdays}
          labelOf={labelOf}
          canViewEmployees={canViewEmployees}
          monthIndex={month}
          opened={allOpen}
          onClose={() => setAllOpen(false)}
        />
      )}
    </HomeCard>
  );
}
