import classes from './FolderTabs.module.css';

/**
 * Folder tabs along the bottom of a page's header: each a rounded-top tab resting on the header's
 * bottom line, the open one in the page's own colour so it reads as the front folder opening onto
 * the page below. Arrow keys move between them.
 *
 *   <FolderTabs id="settings" label="Settings" tabs={[{ key, label, icon }]} value={tab} onChange={setTab} />
 *
 * Each tab is `${id}-tab-${key}` and controls the panel `${id}-panel-${key}`.
 */
export default function FolderTabs({ id, label, tabs, value, onChange }) {
  return (
    <div role="tablist" aria-label={label} className={classes.tabs}>
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          id={`${id}-tab-${t.key}`}
          aria-selected={value === t.key}
          aria-controls={`${id}-panel-${t.key}`}
          tabIndex={value === t.key ? 0 : -1}
          className={classes.tab}
          onClick={() => onChange(t.key)}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
            const step = event.key === 'ArrowRight' ? 1 : tabs.length - 1;
            const next = tabs[(tabs.findIndex((x) => x.key === value) + step) % tabs.length];
            onChange(next.key);
            document.getElementById(`${id}-tab-${next.key}`)?.focus();
          }}
        >
          {t.icon}
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}
