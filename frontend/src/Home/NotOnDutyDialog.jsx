import { Badge, Text } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import Modal from '../components/Modal';
import ShiftBadge from '../ShiftCodeManager/ShiftBadge';
import { PersonRow } from './HomeCard';
import { useSkyDialogProps } from './weather/skyContext';
import classes from './Home.module.css';

/**
 * Who isn't working today, opened from Duties today's "Not on duty": at the left, people with a
 * day off / leave code (shown with that code); at the right, people rostered on a schedule this
 * period who have no shift for today yet. Each list is a fixed height and scrolls on its own; one
 * above the other on a phone. Both are already limited to the departments the signed-in user may
 * see. Wears the card's sky.
 */
export default function NotOnDutyDialog({ opened, onClose, offRows, unassigned, labelOf, dateLabel }) {
  const fullScreen = useMediaQuery('(max-width: 48em)');
  const skyDialog = useSkyDialogProps();

  const column = (title, count, tone, emptyText, children) => (
    <section className={classes.offDutyColumn} aria-label={title}>
      <div className={classes.offDutyHead}>
        <Text fw={700} size="sm">
          {title}
        </Text>
        <Badge variant="light" color="gray" radius="sm" tt="none" data-tone={tone}>
          {count}
        </Badge>
      </div>
      <div className={classes.offDutyList}>
        {count === 0 ? (
          <Text size="sm" c="dimmed" className={classes.offDutyEmpty}>
            {emptyText}
          </Text>
        ) : (
          children
        )}
      </div>
    </section>
  );

  return (
    <Modal
      {...skyDialog}
      opened={opened}
      onClose={onClose}
      title={
        <div>
          <Text fw={700}>Not on duty · {offRows.length + unassigned.length}</Text>
          <Text size="xs" c="dimmed">
            {dateLabel}
          </Text>
        </div>
      }
      size="xl"
      radius="lg"
      centered
      fullScreen={fullScreen}
      overlayProps={{ backgroundOpacity: 0.35, blur: 3 }}
    >
      <div className={classes.offDutyColumns}>
        {column(
          'On leave / off',
          offRows.length,
          undefined,
          'Nobody is on leave or off today.',
          offRows.map(({ employee, code, shift }) => {
            const { name, position } = labelOf(employee);
            return (
              <PersonRow
                key={employee.id}
                employee={employee}
                name={name}
                subtitle={position}
                right={<ShiftBadge code={code} background={shift.background} color={shift.color} title={shift.name} />}
              />
            );
          })
        )}
        {column(
          'No shift assigned yet',
          unassigned.length,
          'warn',
          'Everyone on a schedule has a shift today.',
          unassigned.map((employee) => {
            const { name, position } = labelOf(employee);
            return <PersonRow key={employee.id} employee={employee} name={name} subtitle={position} />;
          })
        )}
      </div>
    </Modal>
  );
}
