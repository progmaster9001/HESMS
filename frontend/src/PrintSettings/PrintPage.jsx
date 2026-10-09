import { ALIGN_JUSTIFY, printName } from '../ScheduleTable/printUtilsProperties';
import classes from './PrintPage.module.css';

/**
 * The two editable parts of a printed page. The settings preview AND the schedule's
 * real print both render these, so what you see in the preview is what prints.
 *
 * Sizes are written as `calc(N * var(--mm))`. On paper --mm is 1mm; in the preview
 * it's scaled to fit the screen, so nothing else needs to change.
 */

/** Header image. `placeholder` shows a dashed box when no image is set (preview only). */
export function PrintHeader({ settings, placeholder = false }) {
  const { headerImage, headerAlign, headerImageHeight } = settings;
  if (!headerImage && !placeholder) return null;

  const height = `calc(${headerImageHeight} * var(--mm))`;

  return (
    <div className={classes.header} style={{ justifyContent: ALIGN_JUSTIFY[headerAlign] ?? 'center' }}>
      {headerImage ? (
        <img src={headerImage} alt="" className={classes.headerImage} style={{ height }} />
      ) : (
        <div className={classes.headerPlaceholder} style={{ height }}>
          Header image
        </div>
      )}
    </div>
  );
}

/**
 * Signatories in one row, centered. `placeholder` shows hints for empty fields (preview only).
 * `nameCase`: how the names print (Print Settings' signatoryNameCase — see printName).
 */
export function PrintSignatories({ signatories, showLabels = true, placeholder = false, nameCase = 'none' }) {
  if (signatories.length === 0) return null;

  return (
    <div className={classes.signatories}>
      {signatories.map((signatory) => (
        <div key={signatory.id} className={classes.signatory}>
          {/* Labels off: no label line at all. On, an empty label keeps its line so the signatures line up. */}
          {showLabels && <div className={classes.label}>{signatory.label || '\u00A0'}</div>}
          <div className={classes.name}>
            {printName(signatory.name, nameCase) || (placeholder ? <span className={classes.hint}>Full name</span> : null)}
          </div>
          <div className={classes.title}>
            {signatory.title || (placeholder ? <span className={classes.hint}>Position</span> : null)}
          </div>
        </div>
      ))}
    </div>
  );
}
