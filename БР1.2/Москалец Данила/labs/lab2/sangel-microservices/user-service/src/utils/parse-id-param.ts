export function parseIdParam(value: unknown, paramName: string): number {
  const parsed = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isInteger(parsed) || parsed < 1 || parsed > 2147483647) {
    throw Object.assign(new Error(`${paramName} must be a positive integer`), { statusCode: 400 });
  }
  return parsed;
}
