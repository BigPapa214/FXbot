/**
 * TradingView Pattern Alert Bot - Backend Server
 * Receives webhooks from TradingView, stores pending alerts,
 * and executes trades via broker API when confirmed.
 *
 * Run: node server.js
 * Deploy: Render, Railway, Fly.io (free tier)
 */

const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
const crypto = require('crypto');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(cors());
app.use(express.json());
app.use(express.static('../frontend'));

// In-memory store (swap for MongoDB/Postgres in production)
const pendingAlerts = new Map();
const executedTrades = [];

// ─── WebSocket broadcast to dashboard ────────────────────────────────────────
function broadcast(data) {
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify(data));
    }
  });
}

// ─── TradingView Webhook Receiver ─────────────────────────────────────────────
app.post('/webhook/tv-alerts', (req, res) => {
  const secret = req.headers['x-tv-secret'];
  if (process.env.WEBHOOK_SECRET && secret !== process.env.WEBHOOK_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { pattern, symbol, timeframe, direction, entry, stop, target, confidence } = req.body;

  if (!pattern || !symbol || !direction) {
    return res.status(400).json({ error: 'Missing required fields: pattern, symbol, direction' });
  }

  const rr = stop && target && entry
    ? ((Math.abs(target - entry)) / Math.abs(entry - stop)).toFixed(2)
    : null;

  const alert = {
    id: crypto.randomUUID(),
    pattern,
    symbol,
    timeframe: timeframe || '1H',
    direction: direction.toLowerCase(),
    entry: parseFloat(entry) || 0,
    stop: parseFloat(stop) || 0,
    target: parseFloat(target) || 0,
    confidence: confidence || null,
    riskReward: rr,
    receivedAt: new Date().toISOString(),
    status: 'pending',
  };

  pendingAlerts.set(alert.id, alert);
  console.log(`[ALERT] ${alert.pattern} on ${alert.symbol} (${alert.direction})`);

  // Push to dashboard via WebSocket
  broadcast({ type: 'NEW_ALERT', alert });

  res.json({ received: true, alertId: alert.id });
});

// ─── Get all pending alerts ───────────────────────────────────────────────────
app.get('/api/alerts', (req, res) => {
  res.json([...pendingAlerts.values()]);
});

// ─── Confirm: Execute a trade ─────────────────────────────────────────────────
app.post('/api/alerts/:id/execute', async (req, res) => {
  const alert = pendingAlerts.get(req.params.id);
  if (!alert) return res.status(404).json({ error: 'Alert not found' });

  try {
    const result = await executeTrade(alert);
    alert.status = 'executed';
    alert.executedAt = new Date().toISOString();
    alert.brokerOrderId = result.orderId;
    executedTrades.push({ ...alert });
    pendingAlerts.delete(alert.id);

    broadcast({ type: 'TRADE_EXECUTED', alertId: alert.id, orderId: result.orderId });
    res.json({ success: true, order: result });
  } catch (err) {
    console.error('[BROKER ERROR]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ─── Reject an alert ─────────────────────────────────────────────────────────
app.post('/api/alerts/:id/reject', (req, res) => {
  const alert = pendingAlerts.get(req.params.id);
  if (!alert) return res.status(404).json({ error: 'Alert not found' });

  alert.status = 'rejected';
  alert.rejectedAt = new Date().toISOString();
  executedTrades.push({ ...alert });
  pendingAlerts.delete(alert.id);

  broadcast({ type: 'ALERT_REJECTED', alertId: alert.id });
  res.json({ success: true });
});

// ─── Trade history ────────────────────────────────────────────────────────────
app.get('/api/history', (req, res) => {
  res.json(executedTrades.slice().reverse());
});

// ─── Broker Execution (Alpaca default, swap for others) ───────────────────────
async function executeTrade(alert) {
  const broker = process.env.BROKER || 'alpaca';

  if (broker === 'alpaca') return executeAlpaca(alert);
  if (broker === 'binance') return executeBinance(alert);
  if (broker === 'oanda') return executeOANDA(alert);

  throw new Error(`Unknown broker: ${broker}. Set BROKER=alpaca|binance|oanda in .env`);
}

// Alpaca Markets (stocks, crypto, forex)
async function executeAlpaca(alert) {
  const fetch = (await import('node-fetch')).default;
  const BASE = process.env.ALPACA_PAPER === 'true'
    ? 'https://paper-api.alpaca.markets'
    : 'https://api.alpaca.markets';

  const side = alert.direction === 'bullish' ? 'buy' : 'sell';
  const qty = process.env.DEFAULT_QTY || '1';

  const body = {
    symbol: alert.symbol.replace('/', ''),
    qty,
    side,
    type: 'limit',
    limit_price: alert.entry.toFixed(5),
    time_in_force: 'gtc',
    order_class: 'bracket',
    stop_loss: { stop_price: alert.stop.toFixed(5) },
    take_profit: { limit_price: alert.target.toFixed(5) },
  };

  const response = await fetch(`${BASE}/v2/orders`, {
    method: 'POST',
    headers: {
      'APCA-API-KEY-ID': process.env.ALPACA_KEY,
      'APCA-API-SECRET-KEY': process.env.ALPACA_SECRET,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Alpaca order failed');
  return { orderId: data.id, details: data };
}

// Binance Spot (crypto)
async function executeBinance(alert) {
  const fetch = (await import('node-fetch')).default;
  const crypto = require('crypto');
  const BASE = 'https://api.binance.com';

  const side = alert.direction === 'bullish' ? 'BUY' : 'SELL';
  const timestamp = Date.now();
  const params = new URLSearchParams({
    symbol: alert.symbol.replace('/', '').toUpperCase(),
    side,
    type: 'LIMIT',
    timeInForce: 'GTC',
    quantity: process.env.DEFAULT_QTY || '0.001',
    price: alert.entry.toFixed(2),
    timestamp,
  });

  const signature = crypto
    .createHmac('sha256', process.env.BINANCE_SECRET)
    .update(params.toString())
    .digest('hex');
  params.append('signature', signature);

  const response = await fetch(`${BASE}/api/v3/order?${params}`, {
    method: 'POST',
    headers: { 'X-MBX-APIKEY': process.env.BINANCE_KEY },
  });

  const data = await response.json();
  if (data.code) throw new Error(data.msg || 'Binance order failed');
  return { orderId: String(data.orderId), details: data };
}

// OANDA (forex)
async function executeOANDA(alert) {
  const fetch = (await import('node-fetch')).default;
  const BASE = process.env.OANDA_PRACTICE === 'true'
    ? 'https://api-fxpractice.oanda.com'
    : 'https://api-fxtrade.oanda.com';

  const units = alert.direction === 'bullish'
    ? process.env.DEFAULT_QTY || '1000'
    : `-${process.env.DEFAULT_QTY || '1000'}`;

  const body = {
    order: {
      type: 'LIMIT',
      instrument: alert.symbol.replace('/', '_'),
      units,
      price: alert.entry.toFixed(5),
      timeInForce: 'GTC',
      takeProfitOnFill: { price: alert.target.toFixed(5) },
      stopLossOnFill: { price: alert.stop.toFixed(5) },
    },
  };

  const response = await fetch(
    `${BASE}/v3/accounts/${process.env.OANDA_ACCOUNT}/orders`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.OANDA_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );

  const data = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(data.errorMessage || data));
  return { orderId: data.orderCreateTransaction?.id, details: data };
}

// ─── Start ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🤖 Trading Bot running on http://localhost:${PORT}`);
  console.log(`📡 Webhook endpoint: POST http://localhost:${PORT}/webhook/tv-alerts`);
  console.log(`🔌 WebSocket: ws://localhost:${PORT}\n`);
});
