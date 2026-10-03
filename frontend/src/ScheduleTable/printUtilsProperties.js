/* Paper sizes, defaults and helpers shared by the settings screen and the schedule's print. */

export const PAGE_MARGIN_MM = 10;

/**
 * Every printed schedule has exactly three signature lines: up to two employees picked from the
 * schedule's department (in Create Schedule or a preset — see SignatoryPicker.jsx), then the
 * Medical Director, who is always last and can't be changed from anywhere in the app.
 */
export const MAX_EMPLOYEE_SIGNATORIES = 2;
export const SIGNATORY_COUNT = MAX_EMPLOYEE_SIGNATORIES + 1;
export const SIGNATORY_LABELS = ['Prepared by:', 'Reviewed by:'];
export const MEDICAL_DIRECTOR_LABEL = 'Approved by:';
// The one fixed signatory. TODO: fill in the Medical Director's full name here — it's the only
// place it's set, and until then the line prints with the position only.
export const MEDICAL_DIRECTOR = { id: 'medical-director', name: '', title: 'Medical Director' };
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * Everything prints in landscape (the schedule is wide), so these are
 * landscape width x height in millimetres.
 * Folio is the 8.5 x 13 in "long bond" size used in the Philippines.
 */
export const PAPER_SIZES = {
  a4: { label: 'A4 (297 × 210 mm)', width: 297, height: 210 },
  letter: { label: 'Letter (11 × 8.5 in)', width: 279.4, height: 215.9 },
  folio: { label: 'Folio / long bond (13 × 8.5 in)', width: 330.2, height: 215.9 },
  legal: { label: 'Legal (14 × 8.5 in)', width: 355.6, height: 215.9 },
};

export const ALIGN_JUSTIFY = { left: 'flex-start', center: 'center', right: 'flex-end' };

export const DEFAULT_PRINT_SETTINGS = {
  headerImage: '', // data URL of the uploaded header image
  headerAlign: 'center', // 'left' | 'center' | 'right'
  headerImageHeight: 25, // mm
  showTitle: true, // schedule name + period above the table
  paper: 'a4', // key of PAPER_SIZES
};

/** What the Print Settings preview shows: two blank employee lines, then the real Medical Director. */
export const PREVIEW_SIGNATORIES = [
  { id: 'preview-1', label: SIGNATORY_LABELS[0], name: '', title: '' },
  { id: 'preview-2', label: SIGNATORY_LABELS[1], name: '', title: '' },
  { ...MEDICAL_DIRECTOR, label: MEDICAL_DIRECTOR_LABEL },
];

export const getPaper = (paperKey) => PAPER_SIZES[paperKey] ?? PAPER_SIZES.a4;

/** Printable area (paper minus margins) for the chosen paper. */
export function getSheetSize(paperKey) {
  const paper = getPaper(paperKey);
  return {
    pageWidth: paper.width,
    pageHeight: paper.height,
    width: paper.width - PAGE_MARGIN_MM * 2,
    height: paper.height - PAGE_MARGIN_MM * 2 - 2, // 2mm safety so we never spill onto a blank page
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
