import { extractGst } from './gst.js';

/**
 * Build a GST tax invoice from a confirmed order. Prices are
 * GST-inclusive, so tax is extracted per line. Intra-state splits
 * CGST/SGST, inter-state is IGST. Pure function over the order
 * document so it is unit-testable without a database.
 */

export function buildInvoice(order, { sellerState, sellerGstin = null, slabPercent = 18 } = {}) {
  const buyerState = order.shippingAddress?.state || null;
  const interState = Boolean(sellerState && buyerState && sellerState !== buyerState);
  const lines = (order.items || []).map((item) => {
    const lineTotal = Math.round(item.price * item.quantity * 100) / 100;
    const gst = extractGst(lineTotal, slabPercent, { interState });
    return {
      sku: item.sku,
      name: item.name,
      quantity: item.quantity,
      unitPrice: item.price,
      lineTotal,
      taxableValue: gst.taxableValue,
      cgst: gst.cgst,
      sgst: gst.sgst,
      igst: gst.igst,
      ratePercent: slabPercent,
    };
  });

  const sum = (key) => Math.round(lines.reduce((acc, l) => acc + l[key], 0) * 100) / 100;

  return {
    invoiceNumber: `INV-${order.orderNumber}`,
    orderNumber: order.orderNumber,
    isseuAt: order.paidAt || order.createdAt || null,
    sellerGstin,
    sellerState: sellerState || null,
    buyerState,
    interState,
    currency: order.currency || 'INR',
    lines,
    taxableValue: sum('taxableValue'),
    cgst: sum('cgst'),
    sgst: sum('sgst'),
    igst: sum('igst'),
    discount: order.discount || 0,
    couponCode: order.couponCode || null,
    shippingCost: order.shippingCost,
    grandTotal: order.total,
  };
}
