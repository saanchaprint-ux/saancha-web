// GST helper. Prices on the site are treated as GST-INCLUSIVE (customer pays the
// shown price). The invoice shows the tax broken out of that inclusive amount.
// Same state (seller state == buyer state) → CGST + SGST; else IGST.

export function gstBreakup(inclusiveAmount, ratePercent, sameState) {
  const rate = Number(ratePercent) || 0;
  const amt = Number(inclusiveAmount) || 0;
  const taxable = rate > 0 ? amt / (1 + rate / 100) : amt;
  const gst = amt - taxable;
  const r2 = (n) => Math.round(n * 100) / 100;
  if (sameState) {
    return { taxable: r2(taxable), cgst: r2(gst / 2), sgst: r2(gst / 2), igst: 0, gst: r2(gst), rate };
  }
  return { taxable: r2(taxable), cgst: 0, sgst: 0, igst: r2(gst), gst: r2(gst), rate };
}

// Normalise a state string for same-state comparison ("Delhi" == "delhi" == "DL"-ish).
export function sameState(sellerState, buyerState) {
  const n = (s) => (s || '').toString().trim().toLowerCase().replace(/[^a-z]/g, '');
  const a = n(sellerState), b = n(buyerState);
  if (!a || !b) return true; // default to intra-state (CGST+SGST) if unknown
  return a === b || a.includes(b) || b.includes(a);
}
