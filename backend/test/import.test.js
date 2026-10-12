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
const EMPLOYEE_HEADINGS = ['ID No.', 'First Name', 'Middle Name', 'Last Name', 'Sex', 'Date of Birth', 'Date Hired', 'Department'];
const byRow = (body) => Object.fromEntries(body.data.rows.map((r) => [r.row, r]));

describe('employee import from Excel', () => {
  it('checks every row without saving, then imports only the ready ones', async () => {
    const departments = (await admin.get('/api/departments').expect(200)).body.data;
    const nursing = departments.find((d) => d.name === 'Nursing');
    assert.ok(nursing);
    const total = async () => (await admin.get('/api/employees').expect(200)).body.pagination.total;
    const before = await total();

    const file = await workbook(EMPLOYEE_HEADINGS, [
      [901, 'Lara', 'Cruz', 'Mendoza', 'F', new Date(Date.UTC(1990, 2, 14)), new Date(Date.UTC(2015, 5, 1)), 'nursing'], // 2: ready (capitals ignored)
      ['902', 'Paolo', null, 'Garcia', 'Male', '11/2/1988', '01/15/2010', 'Nursing'], // 3: ready, dates typed month first
      [1, 'Ana', null, 'Reyes', 'F', null, null, 'Nursing'], // 4: ID already Ana Reyes's
      [903, 'Mia', null, 'Lopez', null, null, null, 'Nursng'], // 5: no such department
      [904, 'Jon', null, 'Tan', 'X', '27/10/1979', null, 'Nursing'], // 6: bad sex, date written day first
      [901, 'Copy', null, 'Again', null, null, null, 'Nursing'], // 7: same ID as row 2
      ['E-905', null, null, 'Lim', null, null, null, null], // 8: bad ID, no first name, no department
      [907, 'Ella', null, 'Ong', 'F', '1995-05-05', '1990-01-01', 'Nursing'], // 9: hired before being born
    ]);

    const check = await send(admin, '/api/employees/import-sheet/check', file).expect(200);
    const rows = byRow(check.body);
    assert.equal(rows[2].status, 'ready');
    assert.equal(rows[2].name, 'Lara Cruz Mendoza');
    assert.equal(rows[3].status, 'ready');
    assert.equal(rows[4].status, 'exists');
    assert.match(rows[4].messages[0], /already Ana Reyes/);
    assert.equal(rows[5].status, 'error');
    assert.match(rows[5].messages.join(), /no department is named "Nursng"/);
    assert.equal(rows[6].status, 'error');
    assert.match(rows[6].messages.join(), /Sex: write Male or Female/);
    assert.match(rows[6].messages.join(), /Date of Birth: has no month 27/);
    assert.match(rows[7].messages.join(), /the same as row 2/);
    assert.match(rows[8].messages.join(), /ID No\.: Use a whole number/);
    assert.match(rows[8].messages.join(), /First Name: Enter a first name/);
    assert.match(rows[8].messages.join(), /Department: Choose a department/);
    assert.match(rows[9].messages.join(), /Date Hired: Can't be hired before they were born/);
    assert.deepEqual(check.body.data.counts, { ready: 2, imported: 0, exists: 1, error: 5, total: 8 });
    assert.equal(await total(), before, 'the check saves nothing');

    const done = await send(admin, '/api/employees/import-sheet', file).expect(200);
    assert.deepEqual(done.body.data.counts, { ready: 0, imported: 2, exists: 1, error: 5, total: 8 });
    const list = (await admin.get('/api/employees?limit=500').expect(200)).body.data;
    assert.equal(await total(), before + 2);
    const lara = list.find((e) => e.idNo === '901');
    assert.equal(lara.name, 'Lara Cruz Mendoza');
    assert.equal(lara.sex, 'Female');
    assert.equal(lara.dateOfBirth, '1990-03-14');
    assert.equal(lara.dateHired, '2015-06-01');
    const paolo = list.find((e) => e.idNo === '902');
    assert.deepEqual([paolo.dateOfBirth, paolo.dateHired], ['1988-11-02', '2010-01-15']);
    assert.equal(lara.departmentId, nursing.id);
    assert.equal(list.find((e) => e.idNo === '1').name, 'Ana Reyes', 'an existing employee is never changed');

    // The same file again: the imported IDs (rows 2, 3 and the repeat of 901 on row 7) are now "already there".
    const again = await send(admin, '/api/employees/import-sheet/check', file).expect(200);
    assert.equal(again.body.data.counts.exists, 4);
  });

  it('says which headings are missing, and refuses what isn\'t an Excel file', async () => {
    const res = await send(admin, '/api/employees/import-sheet/check', await workbook(['ID', 'Name'], [[1, 'Ana']])).expect(400);
    assert.match(res.body.error.message, /missing: First Name, Last Name, Department/);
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
    assert.deepEqual(book.worksheets[0].getRow(1).values.slice(1), [...EMPLOYEE_HEADINGS, 'Position', 'License No.', 'License Valid Until']);
    assert.equal(book.worksheets[1].name, 'How to fill in');

    const user = await ctx.signIn('user');
    await user.get('/api/employees/import-sheet/template').expect(403);
    await send(user, '/api/employees/import-sheet/check', await workbook(EMPLOYEE_HEADINGS, [])).expect(403);
  });

  it('takes a position of the department (or its main one), with the license a licensed one needs', async () => {
    const departments = (await admin.get('/api/departments').expect(200)).body.data;
    const positions = (await admin.get('/api/positions').expect(200)).body.data;
    const licensed = positions.find((p) => p.requiresLicense);
    const unlicensed = positions.find((p) => !p.requiresLicense && p.departmentId === licensed.departmentId);
    const elsewhere = positions.find((p) => p.departmentId !== licensed.departmentId);
    const home = departments.find((d) => d.id === licensed.departmentId).name;
    const owner = departments.find((d) => d.id === elsewhere.departmentId).name;

    const file = await workbook(
      ['ID No.', 'First Name', 'Last Name', 'Department', 'Position', 'License No.', 'License Valid Until'],
      [
        [911, 'Rosa', 'Lim', home, licensed.name.toUpperCase(), 'PRC 0123456', '10/27/2027'], // 2: ready, capitals ignored
        [912, 'Ben', 'Ong', home, licensed.name, null, null], // 3: licensed, no license
        [913, 'Kim', 'Sy', home, elsewhere.name, null, null], // 4: another department's position
        [914, 'Lea', 'Go', home, 'Astronaut', null, null], // 5: no such position
        [915, 'Ivy', 'Co', home, unlicensed?.name ?? null, null, null], // 6: ready (or no position)
      ]
    );
    const rows = byRow((await send(admin, '/api/employees/import-sheet/check', file).expect(200)).body);
    assert.equal(rows[2].status, 'ready');
    assert.match(rows[3].messages.join(), new RegExp(`License No\.: ${licensed.name} needs the PRC license number`));
    assert.match(rows[3].messages.join(), /License Valid Until: .* needs the license's validity date/);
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
    assert.deepEqual(done.body.data.counts, { ready: 0, imported: 2, exists: 1, error: 1, total: 4 });
    assert.equal(byRow(done.body)[2].id, 'DR-0002');
    const { doctors } = (await admin.get('/api/doctors').expect(200)).body.data;
    const jose = doctors.find((d) => d.firstName === 'Jose');
    assert.equal(jose.affiliation, 'active');
    assert.equal(jose.phone, '09171234567');
    assert.equal(doctors.find((d) => d.firstName === 'Ben').affiliation, 'pending');
  });
});
