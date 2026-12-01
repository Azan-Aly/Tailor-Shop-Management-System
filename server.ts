import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createTailorDatabase } from './src/shared/database.ts';
import type { OrderStatus } from './src/types/tailor.ts';

async function startServer() {
  const app = express();
  const PORT = 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '4mb' }));

  const dbPath = path.join(process.cwd(), 'data', 'cheef_tailors.db');
  const db = createTailorDatabase(dbPath);

  const api = express.Router();

  api.get('/stats', (_req, res) => {
    try {
      res.json(db.getStats());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  api.get('/next-slip-no', (_req, res) => {
    try {
      res.json({ slip_no: db.getNextSlipNo() });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  api.get('/search', (req, res) => {
    try {
      const q = String(req.query.q ?? '');
      const limit = Number(req.query.limit ?? 60);
      res.json(db.searchSlips(q, limit));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  api.get('/orders', (req, res) => {
    try {
      const status = req.query.status ? String(req.query.status) : undefined;
      const dueToday = req.query.dueToday === 'true';
      const limit = req.query.limit ? Number(req.query.limit) : 120;
      res.json(db.listOrders({ status, dueToday, limit }));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  api.get('/slips/by-no/:slipNo', (req, res) => {
    try {
      const slip = db.getSlipBySlipNo(req.params.slipNo);
      if (!slip) return res.status(404).json({ error: 'Slip not found' });
      res.json(slip);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  api.get('/slips/:orderId', (req, res) => {
    try {
      const slip = db.getSlip(Number(req.params.orderId));
      if (!slip) return res.status(404).json({ error: 'Slip not found' });
      res.json(slip);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  api.post('/slips', (req, res) => {
    try {
      const created = db.createSlip(req.body);
      res.status(201).json(created);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  api.put('/slips/:orderId', (req, res) => {
    try {
      const updated = db.updateSlip({
        ...req.body,
        order_id: Number(req.params.orderId),
      });
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  api.patch('/orders/:orderId/status', (req, res) => {
    try {
      const status = req.body.status as OrderStatus;
      const updated = db.updateOrderStatus(Number(req.params.orderId), status);
      res.json(updated);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  api.delete('/orders/:orderId', (req, res) => {
    try {
      db.deleteOrder(Number(req.params.orderId));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  api.get('/customers', (req, res) => {
    try {
      const q = String(req.query.q ?? '');
      res.json(db.listCustomers(q));
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  api.get('/customers/:customerId/history', (req, res) => {
    try {
      const history = db.getCustomerHistory(Number(req.params.customerId));
      if (!history) return res.status(404).json({ error: 'Customer not found' });
      res.json(history);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  api.post('/customers', (req, res) => {
    try {
      const customer = db.upsertCustomer(req.body);
      res.json(customer);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  api.get('/settings', (_req, res) => {
    try {
      res.json(db.getSettings());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  api.put('/settings', (req, res) => {
    try {
      res.json(db.updateSettings(req.body));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  api.get('/export', (_req, res) => {
    try {
      res.json(db.exportAllData());
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.use('/api', api);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cheef Tailors server listening on http://localhost:${PORT}`);
  });
}

startServer();
