import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { pick, startTestApp } from './helpers.js';

let ctx;
let admin;
let departments;

const newEmployee = (overrides = {}) => ({
  firstName: 'Juan',
  lastName: 'Dela Cruz',
  idNo: '900',
  departmentId: departments.find((d) => d.name === 'Accounting').id,
  position: 'Accountant',
  status: 'Active',
  statusDate: '2024-01-15',
  dateHired: '2024-01-15',
  sex: 'Male',
  ...overrides,
});

before(async () => {
  ctx = await startTestApp();
});
after(() => ctx.stop());
beforeEach(async () => {
  await ctx.reset();
  admin = await ctx.signIn();
  departments = (await admin.get('/api/departments')).body.data;
});

describe('GET /api/employees — pagination, search, filter, sort', () => {
  it('paginates at the database level with the contract shape', async () => {
    const res = await admin.get('/api/employees?page=2&limit=7').expect(200);
    assert.equal(res.body.data.length, 7);
    assert.deepEqual(res.body.pagination, { page: 2, limit: 7, total: 30, totalPages: 5, hasNextPage: true, hasPreviousPage: true });
    assert.ok(res.body.data[0].id && !('_id' in res.body.data[0]) && !('__v' in res.body.data[0]));
  });

  it('defaults to page 1 / 20, clamps limit to 100, and returns an empty page past the end', async () => {
    assert.equal((await admin.get('/api/employees')).body.pagination.limit, 20);
    assert.equal((await admin.get('/api/employees?limit=5000')).body.pagination.limit, 100);
    const past = await admin.get('/api/employees?page=99').expect(200);
    assert.equal(past.body.data.length, 0);
    assert.equal(past.body.pagination.total, 30);
  });

  it('rejects invalid pagination, sort and filter parameters with 400', async () => {
    for (const query of ['page=0', 'page=-1', 'page=abc', 'limit=0', 'limit=2.5', 'sortBy=passwordHash', 'sortOrder=up', 'department=xyz', 'departmentIds=a,b']) {
      const res = await admin.get(`/api/employees?${query}`).expect(400);
      assert.equal(res.body.error.code, 'BAD_REQUEST', query);
      assert.ok(res.body.error.fields, query);
    }
  });

  it('searches name, ID, position and address case-insensitively, safely escaping regex characters', async () => {
    assert.equal((await admin.get('/api/employees?search=NURSE')).body.pagination.total, 8);
    assert.ok((await admin.get('/api/employees?search=1')).body.data.some((e) => e.idNo === '1' && e.name === 'Ana Reyes'));
    assert.equal((await admin.get('/api/employees?search=.*')).body.pagination.total, 0);
  });

  it('filters by department (a main department includes its sub-departments) and status, combined', async () => {
    const nursing = departments.find((d) => d.name === 'Nursing');
    const icu = departments.find((d) => d.name === 'ICU');
    const [first] = (await admin.get(`/api/employees?department=${nursing.id}&limit=1`)).body.data;
    await admin.put(`/api/employees/${first.id}`).send({ ...first, departmentId: icu.id }).expect(200);

    assert.equal((await admin.get(`/api/employees?department=${nursing.id}`)).body.pagination.total, 8);
    assert.equal((await admin.get(`/api/employees?department=${icu.id}`)).body.pagination.total, 1);
    const resigned = await admin.get(`/api/employees?status=Resigned&department=${nursing.id}`);
    assert.ok(resigned.body.data.every((e) => e.status === 'Resigned'));
    // Several departments, comma-separated: everyone in any of them.
    const other = departments.find((d) => !d.parentId && d.id !== nursing.id);
    const otherCount = (await admin.get(`/api/employees?department=${other.id}`)).body.pagination.total;
    assert.equal((await admin.get(`/api/employees?department=${nursing.id},${other.id}`)).body.pagination.total, 8 + otherCount);
    await admin.get(`/api/employees?department=${nursing.id},xyz`).expect(400);
  });

  it('sorts by whitelisted fields in either direction', async () => {
    const asc = (await admin.get('/api/employees?sortBy=name&limit=100')).body.data.map((e) => e.name);
    const desc = (await admin.get('/api/employees?sortBy=name&sortOrder=desc&limit=100')).body.data.map((e) => e.name);
    assert.deepEqual(asc, [...asc].sort((a, b) => a.localeCompare(b)));
    assert.deepEqual(desc, [...asc].reverse());
  });

  it('sorts by license: missing numbers on licensed positions first, then numbers, then no license needed', async () => {
    const nursing = (await admin.get('/api/departments')).body.data.find((d) => d.name === 'Nursing');
    const licensed = (await admin.get('/api/positions')).body.data.filter((p) => p.requiresLicense).map((p) => p.name);
    // A nurse without a license number (allowed: it can be filled in later).
    await admin.post('/api/employees').send(newEmployee({ idNo: '931', departmentId: nursing.id, position: 'Staff Nurse', licenseNumber: '', licenseValidUntil: '' })).expect(201);

    const rankOf = (e) => (!licensed.includes(e.position) ? 2 : e.licenseNumber ? 1 : 0);
    const asc = (await admin.get('/api/employees?sortBy=license&limit=100').expect(200)).body.data.map(rankOf);
    assert.equal(asc[0], 0, 'a missing license number comes first');
    assert.deepEqual(asc, [...asc].sort((a, b) => a - b));
    const desc = (await admin.get('/api/employees?sortBy=license&sortOrder=desc&limit=100').expect(200)).body.data.map(rankOf);
    assert.deepEqual(desc, [...desc].sort((a, b) => b - a));

    // Roles that don't see license numbers can't learn them from the order either.
    const user = await ctx.signIn('user');
    await user.get('/api/employees?sortBy=license').expect(400);
  });

  it('sorts by age, employment and department name too, page after page', async () => {
    const all = (path) => admin.get(`/api/employees?${path.includes('limit=') ? '' : 'limit=100&'}${path}`).then((r) => r.body.data);

    // Age: youngest first = latest date of birth first.
    const byAge = (await all('sortBy=age')).map((e) => e.dateOfBirth).filter(Boolean);
    assert.deepEqual(byAge, [...byAge].sort().reverse());

    // Employment: Probationary, Regular, then Ended (a status that ends employment), the most
    // recently hired first in each; descending, the other way round.
    const recent = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const resigned = (await admin.post('/api/employees').send(newEmployee({ idNo: '912', status: 'Resigned', statusDate: recent, dateHired: recent })).expect(201)).body.data;
    const probationary = (await admin.post('/api/employees').send(newEmployee({ idNo: '913', statusDate: recent, dateHired: recent })).expect(201)).body.data;
    const regularBy = new Date(new Date().setMonth(new Date().getMonth() - 6)).toISOString().slice(0, 10);
    const group = (e) => (e.status === 'Resigned' ? 2 : e.dateHired > regularBy ? 0 : 1); // all have a hire date here
    const asc = await all('sortBy=employment');
    assert.equal(asc[0].id, probationary.id, 'Probationary first');
    assert.ok(asc.some((e) => e.id === resigned.id));
    const groups = asc.map(group);
    assert.deepEqual(groups, [...groups].sort(), 'Probationary, then Regular, then Ended');
    for (const g of [1, 2]) {
      const hired = asc.filter((e) => group(e) === g).map((e) => e.dateHired);
      assert.deepEqual(hired, [...hired].sort().reverse(), 'the most recently hired first');
    }
    const descGroups = (await all('sortBy=employment&sortOrder=desc')).map(group);
    assert.deepEqual(descGroups, [...descGroups].sort().reverse(), 'descending: Ended first, Probationary last');
    await admin.delete(`/api/employees/${resigned.id}`).expect(204);
    await admin.delete(`/api/employees/${probationary.id}`).expect(204);

    // Date hired: the longest-serving first; no hire date yet comes last, either way.
    const nursing = (await admin.get('/api/departments')).body.data.find((d) => d.name === 'Nursing');
    const unknown = (await admin.post('/api/employees').send(newEmployee({ idNo: '911', departmentId: nursing.id, statusDate: '', dateHired: '' })).expect(201)).body.data;
    for (const order of ['asc', 'desc']) {
      const hired = (await all(`sortBy=dateHired&sortOrder=${order}`)).map((e) => e.dateHired);
      assert.equal(hired.at(-1), '', order);
      const dated = hired.filter(Boolean);
      assert.deepEqual(dated, order === 'asc' ? [...dated].sort() : [...dated].sort().reverse());
    }
    await admin.delete(`/api/employees/${unknown.id}`).expect(204);

    // Department: by the department's name, and the pages join up without gaps or repeats.
    const names = new Map((await admin.get('/api/departments')).body.data.map((d) => [d.id, d.name]));
    const byDepartment = await all('sortBy=department');
    const order = byDepartment.map((e) => names.get(e.departmentId)).filter(Boolean); // no department last
    assert.deepEqual(order, [...order].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
    const paged = [...(await all('sortBy=department&sortOrder=desc&limit=7&page=1')), ...(await all('sortBy=department&sortOrder=desc&limit=7&page=2'))];
    const fullDesc = await all('sortBy=department&sortOrder=desc');
    assert.deepEqual(paged.map((e) => e.id), fullDesc.slice(0, 14).map((e) => e.id));
  });

  it('searches license numbers, Gmail and mobile numbers (by their digits) too — for roles that may view employees', async () => {
    const nursing = departments.find((d) => d.name === 'Nursing');
    const created = (
      await admin
        .post('/api/employees')
        .send(newEmployee({ idNo: '914', departmentId: nursing.id, position: 'Staff Nurse', licenseNumber: 'PRC-770011', licenseValidUntil: '2031-01-01', email: 'juan.lookup@gmail.com', mobileNumber: '0917 555 0199' }))
        .expect(201)
    ).body.data;
    const found = async (search, agent = admin) =>
      (await agent.get(`/api/employees?search=${encodeURIComponent(search)}&limit=100`).expect(200)).body.data.map((e) => e.id);
    for (const search of ['PRC-770011', 'juan.lookup', '0917 555 0199', '09175550199', '555-0199']) {
      assert.deepEqual(await found(search), [created.id], search);
    }
    // A role without Employees view doesn't see those fields, so can't search by them either.
    const user = await ctx.signIn('user');
    assert.deepEqual(await found('juan.lookup', user), []);
  });

  it('quick filters: employment and license, with their counts (?summary=1) within the search and filters', async () => {
    const nursing = departments.find((d) => d.name === 'Nursing');
    const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
    const make = (idNo, fields) =>
      admin.post('/api/employees').send(newEmployee({ idNo, departmentId: nursing.id, position: 'Staff Nurse', licenseNumber: `PRC-${idNo}`, licenseValidUntil: day(400), ...fields })).expect(201).then((r) => r.body.data);
    const newcomer = await make('921', { dateHired: day(-20), statusDate: day(-20) });
    const expiring = await make('922', { licenseValidUntil: day(10) });
    const expired = await make('923', { licenseValidUntil: day(-5) });
    const missing = await make('924', { licenseNumber: '', licenseValidUntil: '' });
    const left = await make('925', { status: 'Resigned', statusDate: day(-3) });

    const list = (q) => admin.get(`/api/employees?department=${nursing.id}&status=all&limit=100&${q}`).expect(200).then((r) => r.body);
    const ids = async (q) => (await list(q)).data.map((e) => e.id);
    assert.ok((await ids('employment=probationary')).includes(newcomer.id));
    assert.ok(!(await ids('employment=probationary')).includes(left.id));
    assert.deepEqual(await ids('employment=ended&search=Dela Cruz'), [left.id]);
    assert.ok((await ids('employment=regular')).includes(expired.id));
    assert.ok((await ids('license=expiring')).includes(expiring.id));
    assert.ok(!(await ids('license=expiring')).includes(expired.id));
    assert.ok((await ids('license=expired')).includes(expired.id));
    assert.ok((await ids('license=missing')).includes(missing.id));
    assert.ok(!(await ids('license=missing')).includes(newcomer.id));

    // The counts are within the search and filters, before a quick filter, and match what each shows.
    const { summary } = await list('summary=1&license=expired');
    for (const [group, values] of Object.entries(summary)) {
      for (const [value, n] of Object.entries(values)) assert.equal((await ids(`${group}=${value}`)).length, n, `${group}=${value}`);
    }
    assert.equal((await list('')).summary, undefined, 'only when asked for');

    await admin.get('/api/employees?employment=retired').expect(400);
    const user = await ctx.signIn('user');
    await user.get('/api/employees?license=missing').expect(400);
  });
});

describe('employee CRUD', () => {
  it('takes ID numbers as whole numbers from 1 (without leading zeros), keeping an older style until it changes', async () => {
    for (const idNo of ['E-5', '0', '12a', '-3']) {
      const res = await admin.post('/api/employees').send(newEmployee({ idNo })).expect(422);
      assert.equal(res.body.error.fields.idNo, 'Use a whole number from 1, e.g. 15', idNo);
    }
    const created = (await admin.post('/api/employees').send(newEmployee({ idNo: '0077' })).expect(201)).body.data;
    assert.equal(created.idNo, '77');
    await admin.post('/api/employees').send(newEmployee({ idNo: '77', firstName: 'Other' })).expect(422); // taken

    const { Employee } = await import('../src/models/index.js');
    await Employee.updateOne({ _id: created.id }, { idNo: 'E-077' }); // as saved by an older version
    const full = (await admin.get(`/api/employees/${created.id}`)).body.data;
    await admin.put(`/api/employees/${created.id}`).send({ ...full, firstName: 'Renamed' }).expect(200);
    await admin.put(`/api/employees/${created.id}`).send({ ...full, idNo: 'E-078' }).expect(422);
    assert.equal((await admin.put(`/api/employees/${created.id}`).send({ ...full, idNo: '78' }).expect(200)).body.data.idNo, '78');
  });

  it('creates, reads, updates and deletes', async () => {
    const created = await admin.post('/api/employees').send(newEmployee({ middleName: 'Santos' })).expect(201);
    const { id } = created.body.data;
    assert.equal(created.body.data.name, 'Juan Santos Dela Cruz'); // rebuilt server-side
    assert.equal((await admin.get(`/api/employees/${id}`).expect(200)).body.data.idNo, '900');

    const updated = await admin.put(`/api/employees/${id}`).send(newEmployee({ address: 'Carmen, CDO' })).expect(200);
    assert.equal(updated.body.data.address, 'Carmen, CDO');

    await admin.delete(`/api/employees/${id}`).expect(204);
    const gone = await admin.get(`/api/employees/${id}`).expect(404);
    assert.equal(gone.body.error.code, 'NOT_FOUND');
  });

  it('keeps optional Gmail and mobile number, normalising the number', async () => {
    const plain = (await admin.post('/api/employees').send(newEmployee()).expect(201)).body.data;
    assert.equal(plain.email, '');
    assert.equal(plain.mobileNumber, '');

    const contact = { email: 'Juan.DelaCruz@Gmail.com', mobileNumber: '+63 917-123-4567' };
    const updated = (await admin.put(`/api/employees/${plain.id}`).send(newEmployee(contact)).expect(200)).body.data;
    assert.equal(updated.email, 'juan.delacruz@gmail.com');
    assert.equal(updated.mobileNumber, '09171234567');

    const bad = await admin.put(`/api/employees/${plain.id}`).send(newEmployee({ email: 'not-an-email', mobileNumber: '12345' })).expect(422);
    assert.ok(bad.body.error.fields.email && bad.body.error.fields.mobileNumber);
  });

  it('ignores client-supplied ids and unknown fields', async () => {
    const res = await admin
      .post('/api/employees')
      .send({ ...newEmployee(), id: 'client-id', _id: '000000000000000000000000', isAdmin: true, name: 'Hacker' })
      .expect(201);
    assert.notEqual(res.body.data.id, 'client-id');
    assert.equal(res.body.data.name, 'Juan Dela Cruz');
    assert.ok(!('isAdmin' in res.body.data));
  });

  it('returns 422 with field errors for missing or invalid data', async () => {
    const res = await admin
      .post('/api/employees')
      .send({ idNo: '', firstName: '  ', departmentId: 'not-an-id', dateOfBirth: '2020-13-45', sex: 'Other', status: 'Active' })
      .expect(422);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    const { fields } = res.body.error;
    for (const field of ['idNo', 'firstName', 'lastName', 'departmentId', 'dateOfBirth', 'sex']) assert.ok(fields[field], field);
  });

  it('accepts an Active employee with no effective date or hire date yet', async () => {
    const res = await admin.post('/api/employees').send(newEmployee({ idNo: '912', statusDate: '', dateHired: '' })).expect(201);
    assert.equal(res.body.data.statusDate, '');
    assert.equal(res.body.data.dateHired, '');
  });

  it('accepts a first status taking effect on a hire date still ahead', async () => {
    const res = await admin.post('/api/employees').send(newEmployee({ idNo: '913', statusDate: '2099-01-04', dateHired: '2099-01-04' })).expect(201);
    assert.equal(res.body.data.statusDate, '2099-01-04');
  });

  it('keeps the remarks logged with a transfer', async () => {
    const entry = { id: 'pos-1', date: '2026-10-01', fromPosition: 'Accountant', toPosition: 'Payroll Officer', fromDepartment: 'Accounting', toDepartment: 'Accounting', remarks: 'Covering for a leave', message: 'x' };
    const res = await admin.post('/api/employees').send(newEmployee({ idNo: '914', positionHistory: [entry] })).expect(201);
    assert.equal(res.body.data.positionHistory[0].remarks, 'Covering for a leave');
  });

  it('rejects a hire date after the status took effect', async () => {
    const res = await admin.post('/api/employees').send(newEmployee({ idNo: '915', dateHired: '2024-02-01' })).expect(422);
    assert.ok(res.body.error.fields.dateHired);
  });

  it('rejects type confusion and operator injection in bodies', async () => {
    const res = await admin.post('/api/employees').send(newEmployee({ idNo: { $gt: '' }, firstName: ['a'] })).expect(422);
    assert.ok(res.body.error.fields.idNo && res.body.error.fields.firstName);
  });

  it('enforces unique ID numbers (001 is 1)', async () => {
    const res = await admin.post('/api/employees').send(newEmployee({ idNo: '001' })).expect(422);
    assert.equal(res.body.error.fields.idNo, 'ID number already in use');
  });

  it('applies domain rules: dates, references; a license is optional', async () => {
    const future = await admin.post('/api/employees').send(newEmployee({ dateOfBirth: '2999-01-01' })).expect(422);
    assert.ok(future.body.error.fields.dateOfBirth);
    const hiredBeforeBirth = await admin.post('/api/employees').send(newEmployee({ dateOfBirth: '2000-01-01', dateHired: '1999-01-01' })).expect(422);
    assert.ok(hiredBeforeBirth.body.error.fields.dateHired);
    const unknown = await admin.post('/api/employees').send(newEmployee({ position: 'Astronaut', status: 'Retired' })).expect(422);
    assert.ok(unknown.body.error.fields.position && unknown.body.error.fields.status);
    const nursing = departments.find((d) => d.name === 'Nursing');
    // A licensed position may be saved without its license number and validity (filled in later).
    await admin.post('/api/employees').send(newEmployee({ departmentId: nursing.id, position: 'Staff Nurse' })).expect(201);
    const badDate = await admin
      .post('/api/employees')
      .send(newEmployee({ idNo: '902', departmentId: nursing.id, position: 'Staff Nurse', licenseValidUntil: '2027-13-40' }))
      .expect(422);
    assert.ok(badDate.body.error.fields.licenseValidUntil, 'a validity date given must still be a real date');
  });

  it('allows no department only for statuses that are not assignable (e.g. Trainee), or no status yet', async () => {
    await admin.post('/api/employees').send(newEmployee({ departmentId: '', position: '', status: 'Trainee' })).expect(201);
    const res = await admin.post('/api/employees').send(newEmployee({ idNo: '901', departmentId: '' })).expect(422);
    assert.equal(res.body.error.fields.departmentId, 'Choose a department');
    // No status yet: no department needed either.
    await admin.post('/api/employees').send(newEmployee({ idNo: '902', departmentId: '', position: '', status: '', statusDate: '' })).expect(201);
  });

  it('lets a status that is not assignable still have a department and position (optional, not forbidden)', async () => {
    const created = (await admin.post('/api/employees').send(newEmployee({ idNo: '903', status: 'Trainee' })).expect(201)).body.data;
    assert.equal(created.status, 'Trainee');
    assert.equal(created.position, 'Accountant');
    assert.ok(created.departmentId);
  });

  it('keeps a name suffix (Jr., III…), tidied, as part of the full name; anything else is refused', async () => {
    const created = (await admin.post('/api/employees').send(newEmployee({ idNo: '905', nameSuffix: 'jr' })).expect(201)).body.data;
    assert.equal(created.nameSuffix, 'Jr.');
    assert.equal(created.name, 'Juan Dela Cruz Jr.');
    const third = (await admin.put(`/api/employees/${created.id}`).send(newEmployee({ idNo: '905', nameSuffix: 'iii' })).expect(200)).body.data;
    assert.equal(third.nameSuffix, 'III');
    const bad = await admin.put(`/api/employees/${created.id}`).send(newEmployee({ idNo: '905', nameSuffix: 'Esq' })).expect(422);
    assert.ok(bad.body.error.fields.nameSuffix);
    const none = (await admin.put(`/api/employees/${created.id}`).send(newEmployee({ idNo: '905', nameSuffix: '' })).expect(200)).body.data;
    assert.equal(none.name, 'Juan Dela Cruz');
  });

  it('keeps remarks', async () => {
    const created = (await admin.post('/api/employees').send(newEmployee({ idNo: '904', remarks: '  Prefers day shifts.  ' })).expect(201)).body.data;
    assert.equal((await admin.get(`/api/employees/${created.id}`)).body.data.remarks, 'Prefers day shifts.');
    const long = await admin.put(`/api/employees/${created.id}`).send(newEmployee({ idNo: '904', remarks: 'x'.repeat(2001) })).expect(422);
    assert.ok(long.body.error.fields.remarks);
  });

  it('returns 404 for unknown and malformed ids on read, update and delete', async () => {
    for (const id of ['64b7f0c2a1b2c3d4e5f60718', 'abc', '123']) {
      await admin.get(`/api/employees/${id}`).expect(404);
      await admin.put(`/api/employees/${id}`).send(newEmployee()).expect(404);
      await admin.delete(`/api/employees/${id}`).expect(404);
    }
  });

  it('deleting an employee removes their shifts and takes them off schedules', async () => {
    const accounting = departments.find((d) => d.name === 'Accounting');
    const members = (await admin.get(`/api/employees?department=${accounting.id}`)).body.data;
    const schedule = await admin
      .post('/api/schedules')
      .send({ departmentId: accounting.id, year: 2026, month: 0, period: 1, name: 'Crew', employeeIds: members.map((e) => e.id) })
      .expect(201);
    await admin.put(`/api/schedules/${schedule.body.data.id}/shifts`).send({ shifts: [{ employeeId: members[0].id, date: '2026-01-02', code: 'AM' }] }).expect(200);

    await admin.delete(`/api/employees/${members[0].id}`).expect(204);
    const after = (await admin.get(`/api/schedules/${schedule.body.data.id}`)).body.data;
    assert.ok(!after.employeeIds.includes(members[0].id));
    assert.equal((await admin.get(`/api/shifts?employeeId=${members[0].id}`)).body.data.length, 0);
  });
});

describe('attachments', () => {
  it('uploads, serves, links to an employee and cleans up replaced files', async () => {
    const upload = await admin.post('/api/files').attach('file', Buffer.from('%PDF-1.4 test'), { filename: '../diploma.pdf', contentType: 'application/pdf' }).expect(201);
    const file = upload.body.data;
    assert.equal(file.name, 'diploma.pdf'); // path stripped
    const served = await admin.get(`/api/files/${file.fileId}`).expect(200);
    assert.equal(served.headers['content-type'], 'application/pdf');
    assert.match(served.headers['content-security-policy'], /sandbox/);

    const employee = (await admin.post('/api/employees').send(newEmployee({ complianceDocs: { diploma: file } })).expect(201)).body.data;
    assert.equal(employee.complianceDocs.diploma.fileId, file.fileId);

    await admin.put(`/api/employees/${employee.id}`).send({ ...employee, complianceDocs: { diploma: null } }).expect(200);
    await admin.get(`/api/files/${file.fileId}`).expect(404); // replaced file deleted
  });

  it('rejects disallowed types, unknown file references and anonymous access', async () => {
    const exe = await admin.post('/api/files').attach('file', Buffer.from('MZ'), { filename: 'x.exe', contentType: 'application/x-msdownload' }).expect(422);
    assert.ok(exe.body.error.fields.file);
    const fake = await admin.post('/api/employees').send(newEmployee({ idPicture: { fileId: '64b7f0c2a1b2c3d4e5f60718', name: 'a.png', size: 1, type: 'image/png' } })).expect(422);
    assert.ok(fake.body.error.fields.idPicture);
    await ctx.request().post('/api/files').attach('file', Buffer.from('x'), 'a.png').expect(401);
  });
});

describe('department scope', () => {
  it('limits a scoped user to their departments for reads and writes', async () => {
    const accounting = departments.find((d) => d.name === 'Accounting');
    const nursing = departments.find((d) => d.name === 'Nursing');
    const users = (await admin.get('/api/users')).body.data;
    const hr = pick({ body: { data: users } }, (u) => u.username === 'hr');
    await admin.put(`/api/users/${hr.id}`).send({ ...hr, password: '', scope: { limited: true, departmentIds: [accounting.id] } }).expect(200);
    const matrix = { 'Human Resource': { employees: { view: true, add: true, edit: true, delete: true } } };
    await admin.put('/api/access-matrix').send({ matrix }).expect(200);

    const scoped = await ctx.signIn('hr');
    const list = await scoped.get('/api/employees?limit=100').expect(200);
    assert.equal(list.body.pagination.total, 5);
    assert.ok(list.body.data.every((e) => e.departmentId === accounting.id));
    // Asking for other departments can't widen the scope.
    assert.equal((await scoped.get(`/api/employees?departmentIds=${nursing.id}`)).body.pagination.total, 0);

    const nurse = (await admin.get(`/api/employees?department=${nursing.id}&limit=1`)).body.data[0];
    await scoped.get(`/api/employees/${nurse.id}`).expect(403);
    await scoped.post('/api/employees').send(newEmployee({ departmentId: nursing.id, position: '' })).expect(403);
    await scoped.post('/api/employees').send(newEmployee()).expect(201);

    // Attachments too: another department's file isn't served even by its id; one of their own is,
    // and so is a file they've just uploaded that isn't on anyone yet.
    const pdf = (name) => admin.post('/api/files').attach('file', Buffer.from('%PDF-1.4'), { filename: name, contentType: 'application/pdf' });
    const nurseFile = (await pdf('nurse.pdf').expect(201)).body.data;
    await admin.put(`/api/employees/${nurse.id}`).send({ ...nurse, complianceDocs: { diploma: nurseFile } }).expect(200);
    const ownFile = (await pdf('own.pdf').expect(201)).body.data;
    await admin.post('/api/employees').send(newEmployee({ idNo: '901', complianceDocs: { diploma: ownFile } })).expect(201);
    await scoped.get(`/api/files/${nurseFile.fileId}`).expect(404);
    await scoped.get(`/api/files/${ownFile.fileId}`).expect(200);
    const draft = (await scoped.post('/api/files').attach('file', Buffer.from('%PDF-1.4'), { filename: 'draft.pdf', contentType: 'application/pdf' }).expect(201)).body.data;
    await scoped.get(`/api/files/${draft.fileId}`).expect(200);
    const someoneElses = (await pdf('loose.pdf').expect(201)).body.data;
    await scoped.get(`/api/files/${someoneElses.fileId}`).expect(404);
    await admin.get(`/api/files/${nurseFile.fileId}`).expect(200);
  });
});
