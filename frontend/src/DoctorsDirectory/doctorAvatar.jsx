import { useState } from 'react';
import { Avatar } from '@mantine/core';
import DocumentViewerModal from '../EmployeeManagement/DocumentViewerModal';
import { useObjectUrl } from '../EmployeeManagement/useObjectUrl';

/**
 * A doctor's photo, or their initials on a soft background when there isn't one (or it fails to
 * load). Takes anything with { firstName, lastName, photo } — a saved doctor, or a form's draft whose
 * `photo` may be a File not saved yet. The photo is shown the way an employee's ID picture is
 * (useObjectUrl), and with `viewable` a click or Enter/Space opens it larger in the same viewer.
 * Decorative otherwise: the doctor's name is always shown beside it, so the image has no alt text.
 *
 *   <DoctorAvatar doctor={doctor} size={40} viewable />
 */
const initialsOf = ({ firstName, lastName }) =>
  [firstName, lastName]
    .map((part) => part?.trim()?.[0])
    .filter(Boolean)
    .join('')
    .toUpperCase();

export default function DoctorAvatar({ doctor, size = 40, viewable = false, ...props }) {
  const photo = doctor.photo || null;
  const url = useObjectUrl(photo);
  const [viewing, setViewing] = useState(false);

  const avatar = (
    <Avatar src={url} alt="" size={size} radius="xl" color="blue" variant="light" {...props}>
      {initialsOf(doctor)}
    </Avatar>
  );
  if (!viewable || !url) return avatar;

  const open = (event) => {
    event.stopPropagation();
    setViewing(true);
  };
  return (
    <>
      {/* A div, not a button, so it still opens inside a disabled fieldset (as the employee's ID picture does). */}
      <div
        role="button"
        tabIndex={0}
        aria-label="View profile photo"
        style={{ display: 'inline-flex', flexShrink: 0, borderRadius: '50%', cursor: 'pointer' }}
        onClick={open}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          open(event);
        }}
      >
        {avatar}
      </div>
      <DocumentViewerModal file={photo} title="Profile photo" opened={viewing} onClose={() => setViewing(false)} />
    </>
  );
}
