/**
 * Writes a PDF number with at most three decimals. The PHP writer has the same
 * function; both must round the same way (half towards positive infinity).
 */
export function formatNumber(value: number): string {
  if (Math.abs(value) >= 1e12) return BigInt(Math.round(value)).toString();
  const thousandths = Math.floor(value * 1000 + 0.5);
  if (thousandths === 0) return '0';
  const digits = Math.abs(thousandths);
  const fraction = digits % 1000;
  const whole = `${thousandths < 0 ? '-' : ''}${(digits - fraction) / 1000}`;
  return fraction === 0 ? whole : `${whole}.${String(fraction).padStart(3, '0').replace(/0+$/, '')}`;
}
