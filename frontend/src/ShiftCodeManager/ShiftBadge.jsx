import classes from './ShiftCodeManager.module.css';

/** A code shown with its chosen background + font color. size: 'sm' | 'lg'. */
export default function ShiftBadge({ code, background, color, size = 'sm', title }) {
  return (
    <span className={classes.badge} data-size={size} title={title} style={{ backgroundColor: background, color }}>
      {code}
    </span>
  );
}
