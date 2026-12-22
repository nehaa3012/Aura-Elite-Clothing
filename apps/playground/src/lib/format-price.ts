/**
 * Format integer minor units (paise) into INR display string without floating-point math.
 */
export function formatInrFromPaise(paise: number): string {
  const isNegative = paise < 0;
  const absPaise = Math.abs(Math.round(paise));
  const rupees = Math.floor(absPaise / 100);
  const formatted = rupees.toLocaleString("en-IN");
  return `${isNegative ? "-" : ""}₹${formatted}`;
}
