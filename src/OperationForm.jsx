import React, { useEffect, useRef, useState } from 'react';
import { request } from './format';

function cents(form, name, optional = false) {
  const raw = form.get(name).trim();
  if (optional && !raw) return 0;
  const [whole, fraction = ''] = raw.replace(',', '.').split('.');
  if (!/^\d{1,10}([.,]\d{1,2})?$/.test(raw)) throw new Error('Введите суммы в рублях, не более двух знаков после запятой.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

function MoneyField({ name, label, optional = false }) {
  return <label>{label}<input name={name} inputMode="decimal" placeholder={optional ? '0,00' : '0'} required={!optional} /></label>;
}

export default function OperationForm({ products, marketplaces, initialDate, close, saved }) {
  const modal = useRef(null);
  const [kind, setKind] = useState('receipt');
  const [productId, setProductId] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const sale = kind === 'sale';
  const product = products.find((p) => p.id === Number(productId));
  const allowedMarketplaces = marketplaces.filter((m) => product?.externalIds[m.code]);
  useEffect(() => {
    const dialog = modal.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    setError('');
    const form = new FormData(event.currentTarget);
    const date = form.get('date');
    setPending(true);
    try {
      const common = { productId: Number(form.get('productId')), date, qty: Number(form.get('qty')) };
      const body = sale ? {
        ...common, marketplaceId: Number(form.get('marketplaceId')), unitPrice: cents(form, 'unitPrice'),
        commission: cents(form, 'commission', true), logistics: cents(form, 'logistics', true), advertising: cents(form, 'advertising', true),
      } : { ...common, unitCost: cents(form, 'unitCost') };
      await request(`/api/${sale ? 'sales' : 'receipts'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      saved(kind, date);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return <dialog className="dialog" ref={modal} aria-labelledby="operation-title" onCancel={(event) => { event.preventDefault(); if (!pending) close(); }}>
    <div className="dialog-head"><div><span className="overline">Журнал операций</span><h2 id="operation-title">Новая операция</h2></div>
      <button type="button" className="icon-button" aria-label="Закрыть" disabled={pending} onClick={close}>×</button></div>
    <div className="switcher" aria-label="Тип операции">
      {[['receipt', 'Поступление'], ['sale', 'Продажа']].map(([value, name]) =>
        <button type="button" key={value} aria-pressed={kind === value} disabled={pending} onClick={() => { setKind(value); setError(''); }}>{name}</button>)}
    </div>
    <form onSubmit={submit}>
      <fieldset disabled={pending} className="form-grid">
        <label>Дата<input name="date" type="date" min="0001-01-01" max="9999-12-31" defaultValue={initialDate} required /></label>
        <label>Товар<select name="productId" value={productId} onChange={(e) => setProductId(e.target.value)} required><option value="" disabled>{products.length ? 'Выберите товар' : 'Нет активных товаров'}</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        {sale && <label className="span-2">Площадка<select key={productId} name="marketplaceId" defaultValue="" required><option value="" disabled>{product ? (allowedMarketplaces.length ? 'Выберите площадку' : 'У товара нет артикулов площадок') : 'Сначала выберите товар'}</option>{allowedMarketplaces.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
        <label>Количество<input name="qty" type="number" min="1" max="2147483647" step="1" placeholder="1" required /></label>
        {sale ? <MoneyField key="sale" name="unitPrice" label="Цена продажи за шт., ₽" /> : <MoneyField key="receipt" name="unitCost" label="Цена закупки за шт., ₽" />}
        {sale && <>
          <p className="span-2 form-hint">Расходы по всей продаже. Если расхода нет, оставьте поле пустым.</p>
          <MoneyField name="commission" label="Комиссия, ₽" optional />
          <MoneyField name="logistics" label="Логистика, ₽" optional />
          <MoneyField name="advertising" label="Реклама, ₽" optional />
        </>}
      </fieldset>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="dialog-foot"><button type="button" className="button" onClick={close} disabled={pending}>Отмена</button>
        <button type="submit" className="button primary" disabled={pending}>{pending ? 'Сохраняем…' : 'Сохранить'}</button></div>
    </form>
  </dialog>;
}
