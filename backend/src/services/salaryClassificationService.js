import { conflict } from '../lib/httpErrors.js';
import { Checker } from '../lib/validation.js';
import { Position, SalaryClassification } from '../models/index.js';
import { findByIdOr404, isTaken } from './common.js';

export const listSalaryClassifications = () => SalaryClassification.find().sort({ createdAt: 1, _id: 1 });

async function validate(body, current) {
  const check = new Checker();
  const fields = {
    name: check.string(body.name, 'name', { required: true, max: 100, requiredMessage: 'Enter a classification name.' }),
    amount: check.number(body.amount, 'amount', { required: true, min: 0, max: 100_000_000, message: 'Enter an amount of 0 or more.' }),
    // Optional: a fixed daily rate, entered as is (0 = not set).
    dailyRate: check.number(body.dailyRate, 'dailyRate', { min: 0, max: 10_000_000, fallback: 0, message: 'Enter a daily rate of 0 or more.' }),
  };
  check.done('Unable to save salary classification.');
  if (await isTaken(SalaryClassification, 'name', fields.name, { excludeId: current?._id })) {
    check.error('name', 'That classification already exists.');
  }
  check.done('Unable to save salary classification.');
  return fields;
}

export async function createSalaryClassification(body) {
  return SalaryClassification.create(await validate(body, null));
}

export async function updateSalaryClassification(id, body) {
  const classification = await findByIdOr404(SalaryClassification, id, 'Salary classification');
  classification.set(await validate(body, classification));
  return classification.save();
}

export async function deleteSalaryClassification(id) {
  const classification = await findByIdOr404(SalaryClassification, id, 'Salary classification');
  if (await Position.exists({ salaryClassificationId: classification._id })) {
    throw conflict('Positions are still assigned to this classification.');
  }
  await classification.deleteOne();
}
