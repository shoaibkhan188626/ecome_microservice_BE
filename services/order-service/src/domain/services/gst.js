/**
 * GST calculation for GST-inclusive prices: the listed price already
 * contains tax, so we extract it. Intra-state sale splits into
 * CGST + SGST (half each); inter-state is full IGST.
 * Pure function: unit-testable without a database.
 */

const roundPaise = (n) => Math.round(n * 100) / 100;

export function extractGst(inclusiveAmount, ratePercent, { interState = false } = {}) {
  if (!(inclusiveAmount >= 0) || !(ratePercent >= 0)) {
    throw new Error('Amount and GST rate must be non-negative');
  }

  const taxableValue = roundPaise((inclusiveAmount * 100) / (100 + ratePercent));
  const taxAmount = roundPaise(inclusiveAmount - taxableValue);
  if (interState) {
    return { taxableValue, taxAmount, cgst: 0, sgst: 0, igst: taxAmount, ratePercent };
  }

  const cgst = roundPaise(taxAmount / 2);
  const sgst = roundPaise(taxAmount - cgst);
  return { taxableValue, taxAmount, cgst, sgst, igst: 0, ratePercent };
}

export const GST_SLABS = [0, 5, 12, 18, 28];
export function isValidSlab(ratePercent) {
  return GST_SLABS.includes(ratePercent);
}
