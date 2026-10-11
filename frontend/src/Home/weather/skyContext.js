import { createContext, useContext } from 'react';
import classes from './Weather.module.css';
import home from '../Home.module.css';

/**
 * The sky a part of Home sits in - { phase, weather } from SkyCard.jsx, or null outside one - so
 * what it opens elsewhere on the page (dialogs, which render outside the card) can wear the same sky.
 */
export const SkyContext = createContext(null);

export const useSky = () => useContext(SkyContext);

/**
 * Props for a Modal opened from inside a SkyCard: the card's sky as the dialog's background, its ink
 * on the text, panels and inputs. Nothing (the app's usual dialog) outside one.
 *
 *   <Modal {...useSkyDialogProps()} opened={…} … />
 */
export function useSkyDialogProps() {
  const sky = useSky();
  if (!sky) return {};
  return {
    classNames: {
      content: `${classes.skyPaint} ${home.skyInk} ${classes.skyDialog}`,
      header: classes.skyDialogHeader,
      close: classes.skyDialogClose,
    },
    attributes: { content: { 'data-phase': sky.phase, 'data-weather': sky.weather } },
  };
}
