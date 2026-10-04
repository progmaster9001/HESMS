/**
 * The seed data still says which MAIN departments use each shift code (sampleData.js,
 * simulationData.js): that's how each seeded employee gets their own shift codes, the codes their
 * department (or its parent) uses, the same way the shift-codes-per-employee migration hands them
 * out. Returns a function: employee's department key → the seed keys of their shift codes.
 *
 *   const codesFor = shiftCodesFor(departments, shiftCodes);
 *   codesFor('nursing-icu') → ['shift-1', 'shift-2', …]
 */
export function shiftCodesFor(departments, shiftCodes) {
  const parentOf = new Map(departments.map((d) => [d.id, d.parentId || d.id]));
  return (departmentId) => {
    const main = departmentId ? parentOf.get(departmentId) : null;
    return main ? shiftCodes.filter((code) => code.departments.includes(main)).map((code) => code.id) : [];
  };
}

/**
 * Every time range of the given shift codes (seed keys), as an employee's `shiftRanges` with seed
 * keys still to be mapped: [{ shiftCodeId: 'shift-1', rangeId: 'range-1' }, …].
 */
export function allRangesOf(shiftCodes, codeKeys) {
  const byKey = new Map(shiftCodes.map((code) => [code.id, code]));
  return codeKeys.flatMap((key) => (byKey.get(key)?.ranges ?? []).map((range) => ({ shiftCodeId: key, rangeId: range.id })));
}
