const { Pool } = require('pg');
const { createStore } = require('./db');
const { createApp } = require('./app');

async function start() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
  pool.on('error', (err) => console.error('PostgreSQL:', err.message));
  const store = createStore(pool);
  try { await store.init(); } catch (err) { await pool.end(); throw err; }
  const server = createApp(store).listen(3000, '0.0.0.0', () => console.log('EXPIM is ready on port 3000'));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close(() => pool.end().catch(console.error)));
  }
}

start().catch((err) => { console.error(err); process.exitCode = 1; });
