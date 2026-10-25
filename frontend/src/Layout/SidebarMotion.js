import { createContext, useContext } from 'react';

/**
 * Whether the desktop sidebar is widening or narrowing right now — the page's left edge sliding
 * with it (AppLayout provides it). A page that's costly to lay out again on every frame of that
 * (the schedule table, whose days fill the width) holds its layout until it's over.
 *
 *   const moving = useSidebarMoving();
 */
export const SidebarMotionContext = createContext(false);

export const useSidebarMoving = () => useContext(SidebarMotionContext);
