import React, { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router';
import { request } from '../format';
import { Confirm, Dialog, Empty, Icon, PageHead, Table } from '../ui';

function EditProduct({ product, close, saved }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  return <Dialog title={product ? 'Изменить товар' : 'Новый товар'} label="Справочник" close={close} pending={pending}>
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (pending) return;
      setPending(true); setError('');
      const form = new FormData(event.currentTarget);
      try {
        await request(product ? `/api/products/${product.id}` : '/api/products', {
          method: product ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: form.get('name'), sku: form.get('sku'), externalIds: { ozon: form.get('ozon'), wb: form.get('wb') } }),
        });
        saved(product ? 'Карточка обновлена.' : 'Товар добавлен.');
      } catch (failure) { setError(failure.message); }
      finally { setPending(false); }
    }}>
      <fieldset className="form-grid" disabled={pending}>
        <label className="span-2">Название<input name="name" defaultValue={product?.name} maxLength={120} required autoFocus /></label>
        <label className="span-2">Внутренний SKU<input name="sku" defaultValue={product?.sku} maxLength={64} required /></label>
        <label>Артикул Ozon<input name="ozon" defaultValue={product?.externalIds.ozon} maxLength={100} /></label>
        <label>Артикул Wildberries<input name="wb" defaultValue={product?.externalIds.wb} maxLength={100} /></label>
        <p className="form-hint span-2">Артикул площадки нужен для добавления продажи на ней.</p>
      </fieldset>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="dialog-foot"><button type="button" className="button" onClick={close} disabled={pending}>Отмена</button><button type="submit" className="button primary" disabled={pending}>{pending ? 'Сохраняем…' : 'Сохранить'}</button></div>
    </form>
  </Dialog>;
}

export default function Products() {
  const { refresh, revision } = useOutletContext();
  const [products, setProducts] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [edit, setEdit] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [restoring, setRestoring] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    request('/api/products', { signal: controller.signal }).then(setProducts).catch((failure) => {
      if (!controller.signal.aborted) setError(failure.message);
    });
    return () => controller.abort();
  }, [revision]);
  const rows = products?.filter((p) => p.archived === showArchived);
  const countArchived = products?.filter((p) => p.archived).length ?? 0;
  const saved = (message) => { setEdit(null); setRemoving(null); setNotice(message); refresh(); };

  async function restore(id) {
    setRestoring(id);
    try { await request(`/api/products/${id}/restore`, { method: 'POST' }); saved('Товар восстановлен.'); }
    catch (failure) { setError(failure.message); }
    finally { setRestoring(null); }
  }

  return <>
    <PageHead title="Товары" description="Карточки товаров, внутренние SKU и артикулы площадок."><button type="button" className="button primary" onClick={() => setEdit({ product: null })}><Icon name="plus" />Добавить товар</button></PageHead>
    {error && <p className="notice error" role="alert">{error} <button type="button" className="button" onClick={refresh}>Повторить</button></p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <section className="panel catalog-page" aria-labelledby="catalog-title"><div className="panel-head"><div><h2 id="catalog-title">Справочник товаров</h2><p>Карточки с операциями можно архивировать, не удаляя историю.</p></div>
      <div className="switcher" aria-label="Вид каталога"><button type="button" aria-pressed={!showArchived} onClick={() => setShowArchived(false)}>Активные <span>{(products?.length ?? 0) - countArchived}</span></button><button type="button" aria-pressed={showArchived} onClick={() => setShowArchived(true)}>Архив <span>{countArchived}</span></button></div></div>
      {!rows ? (!error && <Empty>Загружаем товары…</Empty>) : !rows.length ? <Empty>{showArchived ? 'В архиве нет товаров.' : 'Нет активных товаров. Добавьте новую карточку.'}</Empty> :
        <Table label="Каталог товаров" columns={[["Название"], ['Внутренний SKU'], ['Ozon'], ['Wildberries'], ['Действия', true]]}>
          {rows.map((p) => <tr key={p.id}><th scope="row">{p.name}</th><td>{p.sku}</td><td>{p.externalIds.ozon || '—'}</td><td>{p.externalIds.wb || '—'}</td>
            <td className="numeric"><div className="row-actions"><button type="button" className="button" aria-label={`Изменить: ${p.name}`} onClick={() => setEdit({ product: p })}>Изменить</button>
              {p.archived ? <button type="button" className="button" disabled={restoring !== null} onClick={() => restore(p.id)}>Восстановить</button> :
                <button type="button" className={`button ${p.hasHistory ? '' : 'danger-text'}`} aria-label={`${p.hasHistory ? 'В архив' : 'Удалить'}: ${p.name}`} onClick={() => setRemoving(p)}>{p.hasHistory ? 'В архив' : 'Удалить'}</button>}
            </div></td></tr>)}
        </Table>}
    </section>
    {edit && <EditProduct product={edit.product} close={() => setEdit(null)} saved={saved} />}
    {removing && <Confirm title={removing.hasHistory ? 'Архивировать товар?' : 'Удалить товар?'}
      description={removing.hasHistory ? `«${removing.name}» исчезнет из форм новых операций. История и остатки сохранятся.` : `Карточка «${removing.name}» будет удалена из справочника.`}
      action={removing.hasHistory ? 'Архивировать' : 'Удалить товар'} close={() => setRemoving(null)} confirm={async () => {
        const result = await request(`/api/products/${removing.id}`, { method: 'DELETE' });
        saved(result.archived ? 'Товар в архиве.' : 'Товар удалён.');
      }} />}
  </>;
}
