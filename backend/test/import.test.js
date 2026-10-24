import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import ExcelJS from 'exceljs';
import { startTestApp } from './helpers.js';

let ctx;
let admin;

before(async () => {
  ctx = await startTestApp();
});
after(() => ctx.stop());
beforeEach(async () => {
  await ctx.reset();
  admin = await ctx.signIn();
});

/** An .xlsx with `headings` on row 1 and `rows` under them. */
async function workbook(headings, rows) {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Sheet1');
  sheet.addRow(headings);
  for (const row of rows) sheet.addRow(row);
  return Buffer.from(await book.xlsx.writeBuffer());
}

const send = (agent, path, buffer) => agent.post(path).attach('file', buffer, 'people.xlsx');
const EMPLOYEE_HEADINGS = ['ID No.', 'First Name', 'Middle Name', 'Last Name', 'Sex', 'Date of Birth', 'Date Hired', 'Status', 'Department'];
const byRow = (body) => Object.fromEntries(body.data.rows.map((r) => [r.row, r]));

describe('employee import from Excel', () => {
  it('checks every row without saving, then adds the new, updates the changed (unless unticked)', async () => {
    const departments = (await admin.get('/api/departments').expect(200)).body.data;
    const nursing = departments.find((d) => d.name === 'Nursing');
    assert.ok(nursing);
    const total = async () => (await admin.get('/api/employees').expect(200)).body.pagination.total;
    const everyone = async () => (await admin.get('/api/employees?limit=500').expect(200)).body.data;
    const before = await total();
    const byId = (list, idNo) => list.find((e) => e.idNo === idNo);
    const people = await everyone();
    const ana = byId(people, '1');
    const ben = byId(people, '2');
    const carla = byId(people, '3');
    const deptName = (id) => departments.find((d) => d.id === id)?.name;

    const file = await workbook(EMPLOYEE_HEADINGS, [
      [901, 'Lara', 'Cruz', 'Mendoza', 'F', new Date(Date.UTC(1990, 2, 14)), new Date(Date.UTC(2015, 5, 1)), 'active', 'nursing'], // 2: ready (capitals ignored)
      ['902', 'Paolo', null, 'Garcia', 'Male', '11/2/1988', '01/15/2010', 'Active', 'Nursing'], // 3: ready, dates typed month first
      [1, 'Ana', null, 'Reyes', null, null, null, ana.status, deptName(ana.departmentId)], // 4: Ana Reyes, nothing different
      [903, 'Mia', null, 'Lopez', null, null, null, 'Active', 'Nursng'], // 5: no such department
      [904, 'Jon', null, 'Tan', 'X', '27/10/1979', null, 'Active', 'Nursing'], // 6: bad sex, date written day first
      [901, 'Copy', null, 'Again', null, null, null, 'Active', 'Nursing'], // 7: same ID as row 2
      ['E-905', null, null, 'Lim', null, null, null, null, null], // 8: bad ID, no first name, no status, no department
      [907, 'Ella', null, 'Ong', 'F', '1995-05-05', '1990-01-01', 'Active', 'Nursing'], // 9: hired before being born
      [908, 'Tess', null, 'Uy', 'F', null, '03/01/2026', 'Trainee', null], // 10: ready - a trainee needs no department
      [909, 'Rey', null, 'Sy', 'M', null, null, 'Retired', 'Nursing'], // 11: no such status
      [2, null, null, null, null, null, null, 'Resigned', null], // 12: Ben Cruz resigned (blanks change nothing)
      [3, null, 'Changed', null, null, null, null, null, null], // 13: Carla's middle name - to be unticked
    ]);

    const check = await send(admin, '/api/employees/import-sheet/check', file).expect(200);
    const rows = byRow(check.body);
    assert.equal(rows[2].status, 'ready');
    assert.equal(rows[2].name, 'Lara Cruz Mendoza');
    assert.equal(rows[3].status, 'ready');
    assert.equal(rows[4].status, 'exists');
    assert.match(rows[4].messages[0], /already Ana Reyes, with nothing different/);
    assert.equal(rows[5].status, 'error');
    assert.match(rows[5].messages.join(), /no department is named "Nursng"/);
    assert.equal(rows[6].status, 'error');
    assert.match(rows[6].messages.join(), /Sex: write Male or Female/);
    assert.match(rows[6].messages.join(), /Date of Birth: has no month 27/);
    assert.match(rows[7].messages.join(), /the same as row 2/);
    assert.match(rows[8].messages.join(), /ID No\.: Use a whole number/);
    assert.match(rows[8].messages.join(), /First Name: Enter a first name/);
    assert.match(rows[8].messages.join(), /Status: Choose a status/);
    assert.match(rows[8].messages.join(), /Department: Choose a department/);
    assert.match(rows[9].messages.join(), /Date Hired: Can't be hired before they were born/);
    assert.equal(rows[10].status, 'ready');
    assert.match(rows[11].messages.join(), /Status: no status is named "Retired"/);
    assert.equal(rows[12].status, 'update');
    assert.deepEqual(rows[12].changes, [`Status: ${ben.status} → Resigned`]);
    assert.equal(rows[13].status, 'update');
    assert.deepEqual(rows[13].changes, [`Middle Name: ${carla.middleName || '(blank)'} → Changed`]);
    assert.deepEqual(check.body.data.counts, { ready: 3, imported: 0, update: 2, updated: 0, kept: 0, exists: 1, error: 6, total: 12 });
    assert.equal(await total(), before, 'the check saves nothing');
    assert.equal(byId(await everyone(), '2').status, ben.status, 'the check changes nothing');

    // Import, with row 13 unticked.
    const done = await admin.post('/api/employees/import-sheet').field('skipRows', JSON.stringify([13])).attach('file', file, 'people.xlsx').expect(200);
    assert.deepEqual(done.body.data.counts, { ready: 0, imported: 3, update: 0, updated: 1, kept: 1, exists: 1, error: 6, total: 12 });
    const list = await everyone();
    assert.equal(await total(), before + 3);
    const lara = byId(list, '901');
    assert.equal(lara.name, 'Lara Cruz Mendoza');
    assert.equal(lara.sex, 'Female');
    assert.equal(lara.dateOfBirth, '1990-03-14');
    assert.equal(lara.dateHired, '2015-06-01');
    assert.deepEqual([lara.status, lara.statusDate], ['Active', '2015-06-01'], 'the status takes effect on the hire date');
    const paolo = byId(list, '902');
    assert.deepEqual([paolo.dateOfBirth, paolo.dateHired], ['1988-11-02', '2010-01-15']);
    assert.equal(lara.departmentId, nursing.id);
    const tess = byId(list, '908');
    assert.deepEqual([tess.status, tess.departmentId], ['Trainee', '']);

    // Ben resigned: recorded in his status history, as the form does; nothing else of his changed.
    const benNow = (await admin.get(`/api/employees/${ben.id}`).expect(200)).body.data;
    assert.equal(benNow.status, 'Resigned');
    const entry = benNow.statusHistory.at(-1);
    assert.deepEqual([entry.fromStatus, entry.toStatus, entry.remarks], [ben.status, 'Resigned', 'Imported from Excel']);
    assert.equal(benNow.statusDate, entry.date);
    assert.deepEqual([benNow.name, benNow.departmentId, benNow.position, benNow.dateHired], [ben.name, ben.departmentId, ben.position, ben.dateHired]);
    assert.equal(byId(list, '3').middleName, carla.middleName, 'an unticked update is left as it was');
    assert.equal(byId(list, '1').name, 'Ana Reyes');

    // The same file again: what was added or changed is now as the file says.
    const again = (await send(admin, '/api/employees/import-sheet/check', file).expect(200)).body.data.counts;
    assert.equal(again.exists, 5); // rows 2, 3, 4, 10, 12
    assert.equal(again.update, 1); // row 13, still different
  });

  it('reads an optional Suffix column (Jr., III…), tidied; anything else is a row error', async () => {
    const file = await workbook(
      [...EMPLOYEE_HEADINGS, 'Suffix'],
      [
        [921, 'Ramon', null, 'Santos', 'M', null, null, 'Active', 'Nursing', 'jr'], // 2: Jr.
        [922, 'Luis', null, 'Reyes', 'M', null, null, 'Active', 'Nursing', 'iii'], // 3: III
        [923, 'Tom', null, 'Cruz', 'M', null, null, 'Active', 'Nursing', 'Esq'], // 4: not a suffix
      ]
    );
    const rows = byRow((await send(admin, '/api/employees/import-sheet/check', file).expect(200)).body);
    assert.deepEqual([rows[2].status, rows[2].name], ['ready', 'Ramon Santos Jr.']);
    assert.equal(rows[3].name, 'Luis Reyes III');
    assert.equal(rows[4].status, 'error');
    assert.match(rows[4].messages.join(), /Suffix: use Jr\., Sr\./);

    await send(admin, '/api/employees/import-sheet', file).expect(200);
    const list = (await admin.get('/api/employees?limit=500').expect(200)).body.data;
    const ramon = list.find((e) => e.idNo === '921');
    assert.deepEqual([ramon.nameSuffix, ramon.name], ['Jr.', 'Ramon Santos Jr.']);
  });

  it('says which headings are missing, and refuses what isn\'t an Excel file', async () => {
    const res = await send(admin, '/api/employees/import-sheet/check', await workbook(['ID', 'Name'], [[1, 'Ana']])).expect(400);
    assert.match(res.body.error.message, /missing: First Name, Last Name, Status, Department/);
    const junk = await admin.post('/api/employees/import-sheet/check').attach('file', Buffer.from('not a workbook'), 'x.xlsx').expect(400);
    assert.match(junk.body.error.message, /isn't an Excel workbook/);
    await admin.post('/api/employees/import-sheet/check').expect(400); // no file
  });

  it('gives a template with the headings, and needs the Employees Add privilege', async () => {
    const res = await admin.get('/api/employees/import-sheet/template').buffer(true).parse((r, done) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => done(null, Buffer.concat(chunks)));
    }).expect(200);
    assert.match(res.headers['content-type'], /spreadsheetml/);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(res.body);
    assert.deepEqual(book.worksheets[0].getRow(1).values.slice(1), [...EMPLOYEE_HEADINGS.slice(0, 4), 'Suffix', ...EMPLOYEE_HEADINGS.slice(4), 'Position', 'License No.', 'License Valid Until']);
    assert.equal(book.worksheets[1].name, 'How to fill in');

    const user = await ctx.signIn('user');
    await user.get('/api/employees/import-sheet/template').expect(403);
    await send(user, '/api/employees/import-sheet/check', await workbook(EMPLOYEE_HEADINGS, [])).expect(403);
  });

  it('takes a position of the department (or its main one); a license is optional', async () => {
    const departments = (await admin.get('/api/departments').expect(200)).body.data;
    const positions = (await admin.get('/api/positions').expect(200)).body.data;
    const licensed = positions.find((p) => p.requiresLicense);
    const unlicensed = positions.find((p) => !p.requiresLicense && p.departmentId === licensed.departmentId);
    const elsewhere = positions.find((p) => p.departmentId !== licensed.departmentId);
    const home = departments.find((d) => d.id === licensed.departmentId).name;
    const owner = departments.find((d) => d.id === elsewhere.departmentId).name;

    const file = await workbook(
      ['ID No.', 'First Name', 'Last Name', 'Status', 'Department', 'Position', 'License No.', 'License Valid Until'],
      [
        [911, 'Rosa', 'Lim', 'Active', home, licensed.name.toUpperCase(), 'PRC 0123456', '10/27/2027'], // 2: ready, capitals ignored
        [912, 'Ben', 'Ong', 'Active', home, licensed.name, null, null], // 3: ready - the license may be left out
        [913, 'Kim', 'Sy', 'Active', home, elsewhere.name, null, null], // 4: another department's position
        [914, 'Lea', 'Go', 'Active', home, 'Astronaut', null, null], // 5: no such position
        [915, 'Ivy', 'Co', 'Active', home, unlicensed?.name ?? null, null, null], // 6: ready (or no position)
      ]
    );
    const rows = byRow((await send(admin, '/api/employees/import-sheet/check', file).expect(200)).body);
    assert.equal(rows[2].status, 'ready');
    assert.equal(rows[3].status, 'ready', 'a licensed position may come without its license');
    assert.match(rows[4].messages.join(), new RegExp(`Position: ${elsewhere.name} belongs to ${owner}, not ${home}`));
    assert.match(rows[5].messages.join(), /Position: no position is named "Astronaut"/);
    assert.equal(rows[6].status, 'ready');

    await send(admin, '/api/employees/import-sheet', file).expect(200);
    const rosa = (await admin.get('/api/employees?search=Rosa').expect(200)).body.data.find((e) => e.idNo === '911');
    assert.deepEqual([rosa.position, rosa.licenseNumber, rosa.licenseValidUntil], [licensed.name, 'PRC 0123456', '2027-10-27']);
  });
});

describe('doctor import from Excel', () => {
  it('needs only first name, last name and specialty; skips doctors already listed', async () => {
    await admin.post('/api/doctors').send({ lastName: 'Santos', firstName: 'Maria', specialty: 'Pediatrics', affiliation: 'active' }).expect(201);

    const file = await workbook(
      ['Last Name', 'First Name', 'Middle Initial', 'Title', 'Specialty', 'Subspecialty', 'Email', 'Phone', 'Affiliation', 'Remarks'],
      [
        ['Dela Cruz', 'Jose', 'P.', 'MD', 'Surgery', null, null, '09171234567', null, null], // 2: ready, Active
        ['santos', 'MARIA', null, null, 'Pediatrics', null, null, null, null, null], // 3: already listed
        ['Uy', 'Grace', null, null, null, null, 'grace@', null, 'Retired', null], // 4: no specialty, bad email, bad affiliation
        ['Lim', 'Ben', null, null, 'Cardiology', null, null, null, 'pending', 'Visiting'], // 5: ready, Pending
      ]
    );
    const check = await send(admin, '/api/doctors/import-sheet/check', file).expect(200);
    const rows = byRow(check.body);
    assert.equal(rows[2].status, 'ready');
    assert.equal(rows[3].status, 'exists');
    assert.match(rows[3].messages[0], /Already in the directory as DR-0001/);
    assert.equal(rows[4].status, 'error');
    assert.match(rows[4].messages.join(), /Specialty: Enter the specialty/);
    assert.match(rows[4].messages.join(), /Email: Enter a valid email/);
    assert.match(rows[4].messages.join(), /Affiliation: write Active, Pending or Inactive/);

    const done = await send(admin, '/api/doctors/import-sheet', file).expect(200);
    assert.deepEqual(done.body.data.counts, { ready: 0, imported: 2, update: 0, updated: 0, kept: 0, exists: 1, error: 1, total: 4 });
    assert.equal(byRow(done.body)[2].id, 'DR-0002');
    const { doctors } = (await admin.get('/api/doctors').expect(200)).body.data;
    const jose = doctors.find((d) => d.firstName === 'Jose');
    assert.equal(jose.affiliation, 'active');
    assert.equal(jose.phone, '09171234567');
    assert.equal(doctors.find((d) => d.firstName === 'Ben').affiliation, 'pending');
  });
});
