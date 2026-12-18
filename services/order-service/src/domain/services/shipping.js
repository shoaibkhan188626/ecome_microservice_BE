/**
 * Shipping calculation rates are per tenant setting with sane
 * defaults so a store can configure its own without code changes
 * Pure function: unit-testable without DB
 */

export const DEFAULT_SHIPPING = {
  rates: { standard: 49, express: 149, overnight: 299 },
  freeAbove: 999,
};

export function calculateShipping(method = 'standard', subtotal = 0, settings = DEFAULT_SHIPPING) {
  const rates = { ...DEFAULT_SHIPPING.rates, ...(settings?.rates || {}) };
  const rate = rates[method] ?? rates.standard;
  const freeAbove = settings?.freeAbove ?? DEFAULT_SHIPPING.freeAbove;
  if (method === 'standard' && freeAbove > 0 && subtotal >= freeAbove) return 0;
  return rate;
}
