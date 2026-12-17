const maximumMinorUnits = 999999999999999999n;
const maximumSafeLegacyMinorUnits = BigInt(Number.MAX_SAFE_INTEGER);

/** Canonical NUMERIC(18,2), without a floating-point conversion for database values. */
export function normalizeCinemaMoney(value: string | number): string {
    if (typeof value === 'number' && (!Number.isFinite(value) || value < 0))
        throw new RangeError('Invalid Cinema money value.');
    const source = typeof value === 'number' ? String(value) : value.trim();
    const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(source);
    if (!match)
        throw new RangeError(
            'Cinema money requires a non-negative decimal with at most two fractional digits.',
        );
    const whole = (match[1] ?? '').replace(/^0+(?=\d)/, '');
    const fraction = (match[2] ?? '').padEnd(2, '0');
    if (whole.length > 16) throw new RangeError('Cinema money exceeds NUMERIC(18,2).');
    const units = BigInt(whole) * 100n + BigInt(fraction);
    if (
        units > maximumMinorUnits ||
        (typeof value === 'number' && units > maximumSafeLegacyMinorUnits)
    )
        throw new RangeError('Cinema money cannot be represented precisely.');
    return `${whole}.${fraction}`;
}

export function moneyMinorUnits(value: string | number): bigint {
    return BigInt(normalizeCinemaMoney(value).replace('.', ''));
}

export function compareCinemaMoney(left: string | number, right: string | number): -1 | 0 | 1 {
    const a = moneyMinorUnits(left),
        b = moneyMinorUnits(right);
    return a < b ? -1 : a > b ? 1 : 0;
}

export function sumCinemaMoney(values: readonly string[]): string {
    const units = values.reduce((total, value) => total + moneyMinorUnits(value), 0n);
    if (units > maximumMinorUnits) throw new RangeError('Cinema money total exceeds NUMERIC(18,2).');
    return `${units / 100n}.${String(units % 100n).padStart(2, '0')}`;
}
