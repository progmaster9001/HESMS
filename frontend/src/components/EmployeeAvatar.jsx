import { Avatar } from '@mantine/core';
import { employeePhotoUrl } from '../api/files';
import { avatarColor, getInitials } from '../ScheduleTable/scheduleUtils';

/**
 * An employee's avatar: their uploaded ID picture when they have one, otherwise the coloured
 * circle with their initials (also the fallback if the picture can't be loaded).
 *
 *   <EmployeeAvatar employee={employee} size={32} />
 */
export default function EmployeeAvatar({ employee, size = 32, radius = 'xl', className }) {
  return (
    <Avatar
      src={employeePhotoUrl(employee)}
      alt={employee?.name ?? ''}
      size={size}
      radius={radius}
      variant="light"
      color={avatarColor(employee?.name)}
      className={className}
    >
      {getInitials(employee?.name)}
    </Avatar>
  );
}
