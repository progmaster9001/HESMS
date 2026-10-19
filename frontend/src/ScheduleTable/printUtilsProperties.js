/* Paper sizes, defaults and helpers shared by the settings screen and the schedule's print. */

export const PAGE_MARGIN_MM = 10;
// Left off the bottom of the printable height so the sheet never spills onto a blank page.
export const SHEET_SAFETY_MM = 2;

/**
 * A printed schedule has at most MAX_SIGNATORIES signature lines (as the API's lib/domain.js):
 *   1. the employees picked for that schedule (Create Schedule, a preset or its Signatories
 *      dialog — SignatoryPicker.jsx), labelled by `signatoryLabels` in the order they're picked;
 *   2. the standing signatories switched on in Print Settings — the same person on every schedule,
 *      each with their own label;
 *   3. the approver: a name and position typed in Print Settings, always last, always "Approved by:".
 * So each schedule picks MAX_SIGNATORIES - 1 - (standing ones on): 4 down to 2.
 */
export const MAX_SIGNATORIES = 5;
export const SIGNATORY_LABELS = ['Prepared by:', 'Reviewed by:', 'Checked by:', 'Noted by:'];
export const APPROVER_LABEL = 'Approved by:';
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * Everything prints in landscape (the schedule is wide), so these are
 * landscape width x height in millimetres. `css` is the page size the print asks for: the
 * standard name where there is one, so the printer's own paper of that name is matched exactly.
 * `dialog` is what to pick as Paper size in the print dialog. Folio is the 8.5 x 13 in "long bond"
 * size used in the Philippines; F4 is the slightly narrower 210 x 330 mm one, also sold as folio.
 */
export const PAPER_SIZES = {
  a4: { label: 'A4 (297 × 210 mm)', width: 297, height: 210, css: 'A4 landscape', dialog: 'A4' },
  letter: { label: 'Letter (11 × 8.5 in)', width: 279.4, height: 215.9, css: 'letter landscape', dialog: 'Letter' },
  folio: { label: 'Folio / long bond (13 × 8.5 in)', width: 330.2, height: 215.9, css: '330.2mm 215.9mm', dialog: 'Folio or Long (8.5 × 13 in)' },
  f4: { label: 'F4 (330 × 210 mm)', width: 330, height: 210, css: '330mm 210mm', dialog: 'F4 (210 × 330 mm)' },
  legal: { label: 'Legal (14 × 8.5 in)', width: 355.6, height: 215.9, css: 'legal landscape', dialog: 'Legal (8.5 × 14 in)' },
};

export const ALIGN_JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' };

export const DEFAULT_PRINT_SETTINGS = {
  headerImage: '', // data URL of the uploaded header image
  headerAlign: 'center', // 'left' | 'center' | 'right'
  headerImageHeight: 25, // mm
  showTitle: true, // schedule name + period above the table
  showLegend: true, // the shift codes used in the schedule, explained under the table
  showSignatoryLabels: true, // "Prepared by:" / "Reviewed by:" / "Approved by:" above the signatures
  // On a one-page printout: mm from the paper's bottom edge to the bottom of the signatories (higher =
  // closer to the table; under PAGE_MARGIN_MM they reach into the bottom margin).
  signatoryBottom: 22,
  showPositions: true, // each employee's position under their name (a schedule can choose for itself)
  showHolidays: true, // the period's holidays: listed in the box at the top, their day columns outlined
  showConfidentialNote: true, // "*confidential* SCHEDULE …" at the bottom left of the page, the version and print time at the bottom right
  showDates: true, // the schedule's "Date created" and "Date updated" at the top right of the page
  paper: 'a4', // key of PAPER_SIZES
  signatoryLabels: SIGNATORY_LABELS, // the lines picked per schedule, in the order they're picked
  // Up to two people who sign every schedule while switched on: an employee whose position can sign,
  // or (`custom`) a name and position typed in.
  standingSignatories: [
    { enabled: false, employeeId: '', label: 'Noted by:', custom: false, name: '', title: '' },
    { enabled: false, employeeId: '', label: 'Recommending approval:', custom: false, name: '', title: '' },
  ],
  signatoryNameCase: 'none', // how the signatories' names print: a NAME_CASES value
  employeeNameCase: 'none', // how the employees' names print in the table
  signatoryNameFormat: 'first', // in which order (NAME_FORMATS); typed-in names print as typed
  employeeNameFormat: 'first',
  approverName: '', // the last, mandatory signature (required when saving)
  approverTitle: 'Medical Director', // its position
};

/** The standing signatories switched on with someone chosen (or a name typed in). */
/**
 * A signatory with a blank name, just a position ("position:Head Nurse"): kept among a schedule's or
 * preset's signatoryIds in its place, printed as an empty name line over the position, filled in
 * later by picking someone in its place. Mirrors the API's lib/domain.js.
 */
export const BLANK_SIGNATORY_PREFIX = 'position:';

/** The position of a blank signatory entry, or null for a person (an employee id). */
export const blankSignatoryPosition = (entry) =>
  typeof entry === 'string' && entry.startsWith(BLANK_SIGNATORY_PREFIX) ? entry.slice(BLANK_SIGNATORY_PREFIX.length) : null;

export const activeStanding = (settings) =>
  (settings?.standingSignatories ?? []).filter((s) => s.enabled && (s.custom ? s.name : s.employeeId));

/** How a name can print: as entered, in capitals, or capitalized word by word. */
export const NAME_CASES = [
  { value: 'none', label: 'As entered' },
  { value: 'upper', label: 'ALL CAPITALS' },
  { value: 'title', label: 'Capitalized Each Word' },
];

/** The order a person's name can print in. */
export const NAME_FORMATS = [
  { value: 'first', label: 'First M. Last' },
  { value: 'last', label: 'Last, First M.' },
];

/** `text` in the chosen case ('none' | 'upper' | 'title'), all of it. */
export function caseText(text = '', nameCase = 'none') {
  if (!text || nameCase === 'none') return text;
  if (nameCase === 'upper') return text.toLocaleUpperCase();
  return text.toLocaleLowerCase().replace(/(^|[\s\-'’.(])(\p{L})/gu, (_, before, letter) => before + letter.toLocaleUpperCase());
}

/**
 * A typed-in name as it prints (`nameCase`: 'none' | 'upper' | 'title'). Only the name before the
 * first comma changes — a suffix after it ("Juan Dela Cruz, MD", "Ana Reyes, RN") prints as it is.
 *   printName('jose t. dela cruz, RN', 'title') → 'Jose T. Dela Cruz, RN'
 */
export function printName(name = '', nameCase = 'none') {
  if (!name || nameCase === 'none') return name;
  const comma = name.indexOf(',');
  if (comma < 0) return caseText(name, nameCase);
  return caseText(name.slice(0, comma), nameCase) + name.slice(comma);
}

/** How many signatories each schedule picks: the lines left after the standing ones and the approver. */
export const scheduleSignatorySlots = (settings) => MAX_SIGNATORIES - 1 - activeStanding(settings).length;

/** The label of the `index`th signatory picked for a schedule. */
export const signatoryLabel = (settings, index) => settings?.signatoryLabels?.[index] ?? SIGNATORY_LABELS[index] ?? '';

/** The last signature line, from the print settings. */
export const approverSignatory = (settings) => ({
  id: 'approver',
  label: APPROVER_LABEL,
  name: printName(settings?.approverName ?? '', settings?.signatoryNameCase),
  title: settings?.approverTitle || DEFAULT_PRINT_SETTINGS.approverTitle,
});

/**
 * What the Print Settings preview shows: a blank line for each one picked per schedule, then the
 * standing signatories (`standing`, already resolved to names), then the approver being set.
 */
export const previewSignatories = (settings, standing = []) => [
  ...Array.from({ length: scheduleSignatorySlots(settings) }, (_, i) => ({
    id: `preview-${i}`,
    label: signatoryLabel(settings, i),
    name: '',
    title: '',
  })),
  ...standing,
  approverSignatory(settings),
];

export const getPaper = (paperKey) => PAPER_SIZES[paperKey] ?? PAPER_SIZES.a4;

/** Printable area (paper minus margins) for the chosen paper. */
export function getSheetSize(paperKey) {
  const paper = getPaper(paperKey);
  return {
    pageWidth: paper.width,
    pageHeight: paper.height,
    width: paper.width - PAGE_MARGIN_MM * 2,
    height: paper.height - PAGE_MARGIN_MM * 2 - SHEET_SAFETY_MM,
  };
}

/**
 * Reads an image file as a data URL. Big rasters are scaled down first so the
 * result stays small enough to send and store as part of an app-wide setting. SVGs are passed through.
 */
export function fileToDataUrl(file, maxWidth = 1600) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.onload = () => {
      const source = reader.result;
      if (file.type === 'image/svg+xml') {
        resolve(source);
        return;
      }

      const image = new Image();
      image.onerror = () => reject(new Error('That file is not a valid image.'));
      image.onload = () => {
        const scale = Math.min(1, maxWidth / image.naturalWidth);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(image.naturalWidth * scale);
        canvas.height = Math.round(image.naturalHeight * scale);
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9));
      };
      image.src = source;
    };
    reader.readAsDataURL(file);
  });
}
