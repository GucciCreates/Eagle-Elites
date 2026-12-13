/**
 * What a month cost, from the two places costs are written down: drivers log
 * fuel and repairs per van (vehicle_expenses), and the office enters the rest
 * in Accounting (expenses). Accounting can also hold a fuel or repair total
 * for the same month, so for those two the larger figure counts, never both.
 */
export type VanCost = { kind: 'fuel' | 'repair' | 'other'; amount_pkr: number };
export type OfficeCost = { category: string; amount: number };
export type CostLine = { key: string; label: string; amount: number };

export function monthCosts(van: VanCost[], office: OfficeCost[]): { total: number; lines: CostLine[] } {
  const vanSum = (kind: VanCost['kind']) => van.filter((row) => row.kind === kind).reduce((sum, row) => sum + Number(row.amount_pkr), 0);
  const officeSum = (category: string) => office.filter((row) => row.category === category).reduce((sum, row) => sum + Number(row.amount), 0);
  const named = ['Fuel', 'Maintenance', 'Driver Salary', 'Tolls', 'Rent'];
  const rest = office.filter((row) => !named.includes(row.category)).reduce((sum, row) => sum + Number(row.amount), 0);
  const lines: CostLine[] = [
    { key: 'fuel', label: 'Fuel', amount: Math.max(vanSum('fuel'), officeSum('Fuel')) },
    { key: 'pay', label: 'Driver pay', amount: officeSum('Driver Salary') },
    { key: 'repair', label: 'Repairs', amount: Math.max(vanSum('repair'), officeSum('Maintenance')) },
    { key: 'tolls', label: 'Tolls', amount: officeSum('Tolls') },
    { key: 'rent', label: 'Rent', amount: officeSum('Rent') },
    { key: 'other', label: 'Other', amount: vanSum('other') + rest },
  ].filter((line) => line.amount > 0);
  return { total: lines.reduce((sum, line) => sum + line.amount, 0), lines };
}
