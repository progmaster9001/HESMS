import { Modal as MantineModal } from '@mantine/core';
import { useBackButton } from '../hooks/useBackButton';

/**
 * Mantine's Modal, closed by the Back button (a phone's back gesture, or the browser's) instead
 * of going back a page. Same props; use it in place of the Mantine one:
 *
 *   import Modal from '../components/Modal';
 */
export default function Modal(props) {
  useBackButton(Boolean(props.opened), props.onClose, 1);
  return <MantineModal {...props} />;
}
