const express = require('express');
const { join } = require('node:path');
const { date, validOperation, productInput, routeId } = require('./validation');
const webRoot = join(__dirname, '../dist');

function createApp(store) {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', express.json({ limit: '16kb' }));
  app.get('/api/health', async (_req, res) => {
    try {
      await store.health();
      res.json({ ok: true });
    } catch {
      res.status(503).json({ error: 'База данных недоступна.' });
    }
  });
  app.get('/api/report', async (req, res) => {
    const { from = '', to = '' } = req.query;
    if ((from !== '' && !date(from)) || (to !== '' && !date(to)) || (from && to && from > to)) {
      return res.status(400).json({ error: 'Проверьте даты отчёта: начальная дата не может быть позже конечной.' });
    }
    res.set('Cache-Control', 'no-store').json(await store.getReport({ from: from || null, to: to || null }));
  });
  app.get('/api/products', async (_req, res) => {
    res.set('Cache-Control', 'no-store').json(await store.getProducts());
  });
  app.post('/api/products', async (req, res) => {
    res.status(201).json(await store.createProduct(productInput(req.body)));
  });
  app.put('/api/products/:id', async (req, res) => {
    res.json(await store.updateProduct(routeId(req.params.id), productInput(req.body)));
  });
  app.delete('/api/products/:id', async (req, res) => {
    res.json(await store.deleteProduct(routeId(req.params.id)));
  });
  app.post('/api/products/:id/restore', async (req, res) => {
    res.json(await store.restoreProduct(routeId(req.params.id)));
  });
  for (const [route, isSale] of [['receipts', false], ['sales', true]]) {
    app.post(`/api/${route}`, async (req, res) => {
      if (!validOperation(req.body, isSale)) {
        return res.status(400).json({ error: 'Проверьте дату, количество и суммы операции.' });
      }
      const operation = isSale ? store.createSale : store.createReceipt;
      res.status(201).json(await operation(req.body));
    });
    app.delete(`/api/${route}/:id`, async (req, res) => {
      res.json(await store.removeOperation(route, routeId(req.params.id)));
    });
  }
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Маршрут не найден.' }));
  app.use(express.static(webRoot));
  app.get(['/operations', '/stock', '/products'], (_req, res) => res.sendFile(join(webRoot, 'index.html')));
  app.use((err, _req, res, next) => {
    if (res.headersSent) return next(err);
    if (['INSUFFICIENT_STOCK', 'ARCHIVED_PRODUCT', 'MAPPING_IN_USE'].includes(err.code)) return res.status(409).json({ error: err.message });
    if (err.code === '23505') return res.status(409).json({ error: 'Этот SKU или артикул площадки уже используется.' });
    if (err.code === 'NOT_FOUND') return res.status(404).json({ error: err.message });
    if (err.code === 'INVALID_INPUT') return res.status(400).json({ error: err.message });
    if (err.code === '23503') return res.status(400).json({ error: 'Товар не привязан к этой площадке.' });
    if (err.status === 400 || err.status === 413) return res.status(err.status).json({ error: 'Некорректное тело запроса.' });
    console.error(err);
    res.status(500).json({ error: 'Не удалось обработать запрос. Попробуйте ещё раз.' });
  });
  return app;
}

module.exports = { createApp };
