import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInstallmentSchedule } from '../lib/finance.mjs';

test('EMI schedule allocates the exact balance without rounding drift', () => {
  const result = buildInstallmentSchedule({ total: 24000, advance: 6000, installment: 3000, count: 6, firstDue: '2026-01-10' });
  assert.equal(result.remaining, 18000);
  assert.equal(result.installments.reduce((sum, x) => sum + x.amount, 0), 18000);
  assert.equal(result.installments[1].due_on, '2026-02-09');
});

test('last installment is capped to the exact remaining balance', () => {
  const result = buildInstallmentSchedule({ total: 100, advance: 10, installment: 30, count: 4, firstDue: '2026-03-01' });
  assert.deepEqual(result.installments.map(x => x.amount), [30, 30, 30]);
});

test('rejects schedules that underfund the balance or use invalid dates', () => {
  assert.throws(() => buildInstallmentSchedule({ total: 100, advance: 10, installment: 20, count: 2, firstDue: '2026-03-01' }));
  assert.throws(() => buildInstallmentSchedule({ total: 100, advance: 10, installment: 30, count: 3, firstDue: 'tomorrow' }));
});
