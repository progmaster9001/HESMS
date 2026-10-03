/**
 * API shape ⇄ UI shape conversions, kept in one place so a change in the backend's response
 * format only touches this file (and the API module), never the components.
 */

/** [{ id, ... }] → { [id]: record } — the schedule and preset utilities look records up by id. */
export const indexById = (records) => Object.fromEntries(records.map((record) => [record.id, record]));

/**
 * Flat shift entries from the API ([{ employeeId, date, code }]) → the nested map every schedule
 * calculation works with: { [employeeId]: { 'YYYY-MM-DD': code } }.
 */
export function shiftEntriesToMap(entries) {
  const map = {};
  entries.forEach(({ employeeId, date, code }) => {
    if (!code) return;
    (map[employeeId] ??= {})[date] = code;
  });
  return map;
}

/** The reverse, limited to `employeeIds` × `dateKeys` — what a schedule's Save sends. */
export function shiftMapToEntries(map, employeeIds, dateKeys) {
  return employeeIds.flatMap((employeeId) =>
    dateKeys.flatMap((date) => {
      const code = map[employeeId]?.[date];
      return code ? [{ employeeId, date, code }] : [];
    })
  );
}
