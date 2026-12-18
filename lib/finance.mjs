export function buildInstallmentSchedule({ total, advance = 0, installment, count, firstDue, frequencyDays = 30 }) {
  const cents = value => Math.round(Number(value) * 100);
  const totalCents = cents(total), advanceCents = cents(advance), installmentCents = cents(installment);
  if (![totalCents, advanceCents, installmentCents].every(Number.isSafeInteger) || totalCents <= 0 || advanceCents < 0 || installmentCents <= 0) throw new Error('Amounts must be positive values with at most two decimal places.');
  if (!Number.isInteger(count) || count < 1 || count > 60 || !Number.isInteger(frequencyDays) || frequencyDays < 1 || frequencyDays > 366) throw new Error('Installment count or frequency is outside the allowed range.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(firstDue) || Number.isNaN(Date.parse(`${firstDue}T00:00:00Z`))) throw new Error('First due date must be a valid ISO date.');
  const remaining = totalCents - advanceCents;
  if (remaining <= 0 || installmentCents * count < remaining) throw new Error('Installments must cover the balance and leave a positive amount due.');
  const installments = []; let balance = remaining;
  for (let i = 0; i < count && balance > 0; i++) {
    const due = new Date(`${firstDue}T00:00:00Z`); due.setUTCDate(due.getUTCDate() + i * frequencyDays);
    const amount = Math.min(installmentCents, balance); balance -= amount;
    installments.push({ installment_no: i + 1, due_on: due.toISOString().slice(0, 10), amount: amount / 100 });
  }
  return { total: totalCents / 100, advance: advanceCents / 100, remaining: remaining / 100, installments };
}
