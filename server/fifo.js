class StockError extends Error {
  constructor(sale, missing) {
    super(`Недостаточно товара на ${sale.date}: не хватает ${missing} шт.`);
    this.code = 'INSUFFICIENT_STOCK';
  }
}

const chronological = (a, b) => a.date.localeCompare(b.date) || a.id - b.id;

function allocateFifo(receipts, sales) {
  const lots = receipts.map((receipt) => ({ ...receipt, remaining: receipt.qty })).sort(chronological);
  const allocations = [];
  let first = 0;
  for (const sale of [...sales].sort(chronological)) {
    let unfilled = sale.qty;
    while (unfilled > 0) {
      const lot = lots[first];
      if (!lot || lot.date > sale.date) throw new StockError(sale, unfilled);
      const qty = Math.min(unfilled, lot.remaining);
      allocations.push({ saleId: sale.id, receiptId: lot.id, qty, unitCost: lot.unitCost });
      lot.remaining -= qty;
      if (!lot.remaining) first++;
      unfilled -= qty;
    }
  }
  return allocations;
}

module.exports = { allocateFifo };
