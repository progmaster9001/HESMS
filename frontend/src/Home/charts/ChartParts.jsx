import { useEffect, useRef, useState } from 'react';
import { Skeleton } from '@mantine/core';
import { EmptyNote } from '../HomeCard';
import classes from '../Home.module.css';

/** How long the width must hold still before the charts redraw at it. */
const SETTLE_MS = 150;

/**
 * Wraps a chart so a screen reader gets a one-line summary of what it shows (the picture itself is
 * not readable), and so it can shrink without forcing the card wider.
 *
 * Charts redraw themselves (in script) whenever their width changes — on every frame while a window
 * is being resized, which made pages with several charts stutter. So the chart keeps the width it
 * was last drawn at while its box is being resized (clipped, briefly) and redraws once at the new
 * width when resizing pauses.
 */
export function ChartBox({ label, children }) {
  const ref = useRef(null);
  const [width, setWidth] = useState(null); // px; null until first measured
  useEffect(() => {
    const box = ref.current;
    if (!box) return undefined;
    let timer;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.floor(entry.contentRect.width);
      clearTimeout(timer);
      timer = setTimeout(() => setWidth(next), SETTLE_MS);
    });
    observer.observe(box);
    setWidth(Math.floor(box.getBoundingClientRect().width));
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  return (
    <div ref={ref} className={classes.chart} role="img" aria-label={label}>
      <div className={classes.chartInner} style={width === null ? undefined : { width }}>
        {children}
      </div>
    </div>
  );
}

/**
 * The key for a donut (which has no built-in legend): a colored dot — the identity — then the name
 * and count in normal text. `color` is any CSS color.
 */
export function LegendList({ items }) {
  return (
    <div className={classes.legendList}>
      {items.map((item) => (
        <div key={item.label} className={classes.legendItem}>
          <span className={classes.legendDot} style={{ backgroundColor: item.color }} />
          <span className={classes.legendLabel}>{item.label}</span>
          <span className={classes.legendValue}>{item.value}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * The key under a multi-series chart: a colored swatch + name per series, in series order, wrapping
 * onto more lines on a narrow card instead of spilling out of it. `series` is `{ name, color }[]`.
 */
export function ChartKey({ series }) {
  return (
    <div className={classes.chartKey}>
      {series.map((s) => (
        <span key={s.name} className={classes.chartKeyItem}>
          <span className={classes.legendDot} style={{ backgroundColor: s.color }} />
          {s.name}
        </span>
      ))}
    </div>
  );
}

/** Shown in a chart's place when there's nothing to plot, so the card never shows an empty axis. */
export const ChartEmpty = EmptyNote;

/** Stand-in while a chart's code loads (the charts are split out of the main bundle). */
export function ChartSkeleton({ height = 260 }) {
  return <Skeleton height={height} radius="lg" />;
}
