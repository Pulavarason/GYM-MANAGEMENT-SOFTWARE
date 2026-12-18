export function buildInstallmentSchedule(input: { total: number; advance?: number; installment: number; count: number; firstDue: string; frequencyDays?: number }): {
  total: number;
  advance: number;
  remaining: number;
  installments: Array<{ installment_no: number; due_on: string; amount: number }>;
};
