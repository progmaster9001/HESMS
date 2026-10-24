import { Notification } from '@mantine/core';
import { dismiss, useNotifications } from './notify';
import classes from './Notifications.module.css';

const LOOK = {
  success: { color: 'teal', title: null },
  info: { color: 'blue', title: null },
  error: { color: 'red', title: 'Something went wrong' },
};

/**
 * Where notify()'s messages show: bottom right (across the bottom on a phone), newest at the bottom,
 * clear of the clock-in snackbars at the top. Each closes by itself, or with its ×. Rendered once, in
 * App.jsx.
 */
export default function Notifications() {
  const items = useNotifications();
  return (
    <div className={classes.stack} role="status" aria-live="polite">
      {items.map((item) => (
        <Notification
          key={item.id}
          className={classes.item}
          color={LOOK[item.kind].color}
          title={LOOK[item.kind].title}
          withBorder
          radius="md"
          onClose={() => dismiss(item.id)}
          closeButtonProps={{ 'aria-label': 'Dismiss' }}
        >
          {item.message}
        </Notification>
      ))}
    </div>
  );
}
