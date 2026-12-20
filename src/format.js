const number = new Intl.NumberFormat('ru-RU');
const decimal = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function money(cents) {
  const amount = BigInt(cents);
  const absolute = amount < 0n ? -amount : amount;
  const remainder = absolute % 100n;
  return `${amount < 0n ? '−' : ''}${number.format(absolute / 100n)}${remainder ? `,${String(remainder).padStart(2, '0')}` : ''} ₽`;
}

export const percent = (value) => value === null ? '—' : `${decimal.format(value === 0 ? 0 : value)}%`;
export const dateLabel = (iso) => iso.split('-').reverse().join('.');
export const count = (value) => number.format(value);

export async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error || 'Сервер не ответил. Попробуйте ещё раз.');
  }
  return response.json();
}
