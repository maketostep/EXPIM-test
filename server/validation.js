const int32 = 2147483647;
// The prototype accepts at most one billion rubles per monetary field.
const maxMoney = 100000000000;

function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function validOperation(data, sale) {
  if (!data || !date(data.date) || !integer(data.productId, 1, int32) || !integer(data.qty, 1, int32)) return false;
  if (!sale) return integer(data.unitCost, 0, maxMoney) && Number.isSafeInteger(data.qty * data.unitCost);
  return integer(data.marketplaceId, 1, int32)
    && integer(data.unitPrice, 0, maxMoney) && Number.isSafeInteger(data.qty * data.unitPrice)
    && ['commission', 'logistics', 'advertising'].every((field) => data[field] === undefined || integer(data[field], 0, maxMoney));
}

const invalid = (message) => Object.assign(new Error(message), { code: 'INVALID_INPUT' });

function routeId(value) {
  const id = Number(value);
  if (!/^\d+$/.test(value) || !integer(id, 1, int32)) throw invalid('Некорректный номер записи.');
  return id;
}

function productInput(data) {
  const name = typeof data?.name === 'string' ? data.name.trim() : '';
  const sku = typeof data?.sku === 'string' ? data.sku.trim() : '';
  if (!name || name.length > 120 || !sku || sku.length > 64) throw invalid('Введите название (до 120 символов) и SKU (до 64).');
  const externalIds = {};
  for (const key of ['ozon', 'wb']) {
    const value = data.externalIds?.[key] ?? '';
    if (typeof value !== 'string' || value.trim().length > 100) throw invalid('Артикул площадки должен содержать не более 100 символов.');
    externalIds[key] = value.trim();
  }
  return { name, sku, externalIds };
}

module.exports = { date, validOperation, productInput, routeId };
