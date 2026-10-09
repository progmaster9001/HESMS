/**
 * The Doctors Directory's starting records, until the backend has doctors. Doctors and their
 * credentials are separate lists, linked by `doctorId`.
 *
 * Only what the source list gives is filled in: name, title, specialty and the specialty
 * qualification (Diplomate (DPBA), or Residency Training). No PhilHealth or PRC numbers, validity
 * dates or BLS / ACLS certificates were supplied for these doctors, so none are recorded (they show
 * as "Not Provided"), and the qualifications await verification. Unknown values are null — nothing
 * here is made up.
 */

export const MOCK_DOCTORS = [
  { id: 'DR-0001', lastName: 'Abrenica', firstName: 'Sheryl Lucille', middleInitial: 'A.', title: 'MD', specialty: 'Anesthesiology' },
  { id: 'DR-0002', lastName: 'Borbon', firstName: 'Lyndon', middleInitial: 'P.', title: 'MD', specialty: 'Anesthesiology' },
  { id: 'DR-0003', lastName: 'Baul', firstName: 'Christine Grace', middleInitial: 'C.', title: 'MD', specialty: 'Anesthesiology' },
  { id: 'DR-0004', lastName: 'Cahoy', firstName: 'Diana Maree', middleInitial: 'G.', title: 'MD', specialty: 'Anesthesiology' },
  { id: 'DR-0005', lastName: 'Macalisang', firstName: 'Kristine', middleInitial: 'T.', title: 'MD', specialty: 'Anesthesiology' },
].map((doctor) => ({
  subspecialty: null,
  email: null,
  phone: null,
  affiliation: 'active',
  remarks: null,
  ...doctor,
}));

const qualification = (id, doctorId, category, designation) => ({
  id,
  doctorId,
  type: 'qualification',
  category,
  designation,
  issuingOrganization: null,
  number: null,
  issueDate: null,
  expirationDate: null,
  verification: 'pending',
  remarks: null,
});

export const MOCK_CREDENTIALS = [
  qualification('CR-0001', 'DR-0001', 'board', 'Diplomate (DPBA)'),
  qualification('CR-0002', 'DR-0002', 'residency', 'Residency Training'),
  qualification('CR-0003', 'DR-0003', 'residency', 'Residency Training'),
  qualification('CR-0004', 'DR-0004', 'residency', 'Residency Training'),
  qualification('CR-0005', 'DR-0005', 'board', 'Diplomate (DPBA)'),
];
