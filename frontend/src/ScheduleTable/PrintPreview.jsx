import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActionIcon, Group, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { MinusIcon, PlusIcon } from '../ShiftCodeManager/Icons';
import { PAGE_MARGIN_MM, getPaper, getSheetSize } from './printUtilsProperties';
import classes from './PrintPreview.module.css';

const PX_PER_MM = 96 / 25.4;
const FRAME_PAD = 16; // .frame's padding (PrintPreview.module.css)
// Zoom, as a multiple of "fit to the window": up to four times that, by 25% a click.
const MAX_ZOOM = 4;
const ZOOM_STEP = 1.25;
const clampZoom = (value) => Math.min(MAX_ZOOM, Math.max(1, Math.round(value * 100) / 100));

/**
 * A printed schedule on screen: the paper set in Print Settings (`paperKey`) at its real size with
 * the page margins, the sheet (`children`, a PrintSheet) on it, scaled to the available width and
 * zoomable from there (− / + / the level to fit again, a two-finger pinch, Ctrl + wheel) so a phone
 * can read it. `title` and `subtitle` head it, beside the zoom controls (the paper's name and
 * "landscape" follow the subtitle).
 *
 *   <PrintPreview title="Accounting" subtitle="October 2026, days 16–31" paperKey={settings.paper}>
 *     <PrintSheet … />
 *   </PrintPreview>
 */
export default function PrintPreview({ title, subtitle, paperKey, children }) {
  const paper = getPaper(paperKey);
  const sheet = getSheetSize(paperKey);

  // The paper at its real size, scaled to the frame's width (`fit`; its unscaled height measured,
  // so the space it takes up matches the scaled look) — then zoomed in from there (`zoom`, 1 = fit).
  const frameRef = useRef(null);
  const paperRef = useRef(null);
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const page = paperRef.current;
    if (!frame || !page) return undefined;
    const measure = () => {
      const style = getComputedStyle(frame);
      const inner = frame.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const scale = Math.min(1.6, inner / (paper.width * PX_PER_MM));
      setFit({ scale, height: page.offsetHeight });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(page);
    return () => observer.disconnect();
  }, [paper.width]);

  const [zoom, setZoom] = useState(1);
  const scale = fit.scale * zoom;
  // The point of the paper to keep in place across a zoom (under the fingers, the pointer or the
  // frame's middle): set just before the zoom changes, applied once the paper has its new size.
  const anchor = useRef(null);
  const zoomTo = (next, focus) => {
    const frame = frameRef.current;
    const target = clampZoom(next);
    if (!frame || target === zoom) return;
    const fx = focus?.x ?? frame.clientWidth / 2;
    const fy = focus?.y ?? frame.clientHeight / 2;
    anchor.current = { fx, fy, x: (frame.scrollLeft + fx - FRAME_PAD) / scale, y: (frame.scrollTop + fy - FRAME_PAD) / scale };
    setZoom(target);
  };
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const point = anchor.current;
    if (!frame || !point) return;
    anchor.current = null;
    frame.scrollLeft = point.x * scale + FRAME_PAD - point.fx;
    frame.scrollTop = point.y * scale + FRAME_PAD - point.fy;
  }, [scale]);

  // Pinch with two fingers (phones, tablets) or Ctrl + wheel / a trackpad pinch (desktop) zooms;
  // one finger pans the zoomed paper as usual. Non-passive, so the page itself doesn't zoom instead.
  const pinch = useRef(null);
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const midpoint = (touches) => {
      const box = frame.getBoundingClientRect();
      return {
        x: (touches[0].clientX + touches[1].clientX) / 2 - box.left,
        y: (touches[0].clientY + touches[1].clientY) / 2 - box.top,
      };
    };
    const spread = (touches) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
    const onTouchStart = (event) => {
      if (event.touches.length === 2) pinch.current = { spread: spread(event.touches), zoom };
    };
    const onTouchMove = (event) => {
      if (event.touches.length !== 2 || !pinch.current) return;
      event.preventDefault();
      zoomTo((pinch.current.zoom * spread(event.touches)) / pinch.current.spread, midpoint(event.touches));
    };
    const onTouchEnd = (event) => {
      if (event.touches.length < 2) pinch.current = null;
    };
    const onWheel = (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const box = frame.getBoundingClientRect();
      zoomTo(zoom * Math.exp(-event.deltaY / 300), { x: event.clientX - box.left, y: event.clientY - box.top });
    };
    frame.addEventListener('touchstart', onTouchStart, { passive: true });
    frame.addEventListener('touchmove', onTouchMove, { passive: false });
    frame.addEventListener('touchend', onTouchEnd);
    frame.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      frame.removeEventListener('touchstart', onTouchStart);
      frame.removeEventListener('touchmove', onTouchMove);
      frame.removeEventListener('touchend', onTouchEnd);
      frame.removeEventListener('wheel', onWheel);
    };
  });

  return (
    <>
      <div className={classes.heading}>
        <div>
          <Text fw={600}>{title}</Text>
          <Text size="xs" c="dimmed">
            {subtitle} · {paper.label}, landscape
          </Text>
        </div>
        <Group gap={4} wrap="nowrap" className={classes.zoom}>
          <Tooltip label="Zoom out">
            <ActionIcon variant="default" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => zoomTo(zoom / ZOOM_STEP)}>
              <MinusIcon />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={zoom > 1 ? 'Fit to the window' : 'Fits the window'}>
            <UnstyledButton className={classes.zoomLevel} onClick={() => zoomTo(1)} aria-label="Zoom: fit to the window">
              {Math.round(zoom * 100)}%
            </UnstyledButton>
          </Tooltip>
          <Tooltip label="Zoom in">
            <ActionIcon variant="default" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => zoomTo(zoom * ZOOM_STEP)}>
              <PlusIcon />
            </ActionIcon>
          </Tooltip>
        </Group>
      </div>

      <div ref={frameRef} className={classes.frame} data-zoomed={zoom > 1 || undefined}>
        <div style={{ width: paper.width * PX_PER_MM * scale, height: fit.height * scale || undefined }}>
          <div
            ref={paperRef}
            className={classes.paper}
            style={{
              width: `${paper.width}mm`,
              minHeight: `${paper.height}mm`,
              padding: `${PAGE_MARGIN_MM}mm`,
              transform: `scale(${scale})`,
              '--sheet-h': `${sheet.height}mm`,
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </>
  );
}
