const maximumMinorUnits = 999999999999999999n;

export function moneyFromMinor(units: bigint): string {
  if (units < 0n || units > maximumMinorUnits) throw new Error('Số tiền vượt giới hạn NUMERIC(18,2).');
  return `${units / 100n}.${(units % 100n).toString().padStart(2, '0')}`;
}

/** Exact decimal conversion. A legacy number is accepted only when it loses no cents. */
export function canonicalMoney(value: string | number): string {
  let decimal: string;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) throw new Error('Số tiền không hợp lệ.');
    decimal = value.toFixed(2);
    if (Number(decimal) !== value) throw new Error('Số tiền chỉ được có tối đa hai chữ số thập phân.');
  } else decimal = value;
  if (!/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/.test(decimal)) throw new Error('Số tiền không hợp lệ.');
  const [whole, fraction = ''] = decimal.split('.');
  const units = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (typeof value === 'number' && units > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Số tiền dạng số không thể biểu diễn chính xác.');
  return moneyFromMinor(units);
}

export function moneyMinor(value: string): bigint {
  const decimal = canonicalMoney(value);
  return BigInt(decimal.replace('.', ''));
}

export function sumMoney(values: readonly string[]): string {
  return moneyFromMinor(values.reduce((total, value) => total + moneyMinor(value), 0n));
}
