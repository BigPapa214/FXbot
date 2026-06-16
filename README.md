# 🤖 TradingView Pattern Alert Bot

Detects 12 chart patterns via TradingView, sends alerts to your dashboard,
and executes trades only when YOU confirm them. Supports Alpaca, Binance, and OANDA.

---

## 📁 Project Structure

```
trading-bot/
├── server/
│   ├── server.js        ← Node.js backend (webhook receiver + broker API)
│   ├── package.json
│   └── .env.example     ← Copy to .env and fill in your keys
├── frontend/
│   └── index.html       ← Live dashboard (served by the backend)
└── pinescript/
    └── pattern_alerts.pine  ← Paste into TradingView Pine Script Editor
```

---

## 🚀 Quick Start

### Step 1 — Install & run locally

```bash
cd server
npm install
cp .env.example .env
# Edit .env with your broker keys
node server.js
```

Open http://localhost:3000 — your dashboard is live.

---

### Step 2 — Deploy to the internet (free)

**Option A: Render.com (recommended)**
1. Push this project to GitHub
2. Go to render.com → New Web Service → connect your repo
3. Root directory: `server`
4. Build command: `npm install`
5. Start command: `node server.js`
6. Add your `.env` variables in Render's Environment tab
7. Your webhook URL: `https://your-app.onrender.com/webhook/tv-alerts`

**Option B: Railway.app**
1. railway.app → New Project → Deploy from GitHub
2. Set root to `server/`
3. Add env variables → Deploy

---

### Step 3 — Add Pine Script to TradingView

1. Open TradingView → Pine Script Editor (bottom panel)
2. Paste contents of `pinescript/pattern_alerts.pine`
3. Click **Add to chart**
4. You'll see pattern labels appear on your chart

---

### Step 4 — Create alerts in TradingView

For each pattern you want to trade:

1. Right-click on chart → **Add Alert**
2. Condition: select **Pattern Alert Bot** → pick the pattern (e.g. "Double Bottom")
3. **Notifications** tab → enable **Webhook URL**
4. Paste your webhook URL: `https://your-server.com/webhook/tv-alerts`
5. **Message** box — paste this JSON (edit direction/pattern name):

```json
{
  "pattern": "DOUBLE_BOTTOM",
  "symbol": "{{ticker}}",
  "timeframe": "{{interval}}",
  "direction": "bullish",
  "entry": {{close}},
  "stop": 0,
  "target": 0,
  "confidence": 80
}
```

Pattern names to use:
- `DOUBLE_BOTTOM` / `DOUBLE_TOP`
- `HEAD_AND_SHOULDER` / `INV_HEAD_AND_SHOULDER`
- `ASCENDING_CHANNEL` / `DESCENDING_CHANNEL`
- `ASCENDING_TRIANGLE` / `DESCENDING_TRIANGLE`
- `SYM_TRIANGLE_BULL` / `SYM_TRIANGLE_BEAR`
- `RECTANGLE_BULL` / `RECTANGLE_BEAR`
- `FALLING_WEDGE` / `RISING_WEDGE`

---

### Step 5 — Connect your broker

Edit `.env`:

**Alpaca (stocks, crypto, forex):**
```
BROKER=alpaca
ALPACA_KEY=your_key
ALPACA_SECRET=your_secret
ALPACA_PAPER=true   # Change to false for live trading
```

**Binance (crypto):**
```
BROKER=binance
BINANCE_KEY=your_key
BINANCE_SECRET=your_secret
```

**OANDA (forex):**
```
BROKER=oanda
OANDA_TOKEN=your_token
OANDA_ACCOUNT=your_account_id
OANDA_PRACTICE=true  # Change to false for live
```

---

## ⚡ How It Works

```
TradingView detects pattern
        ↓
Fires webhook to your server
        ↓
Server stores alert + pushes to dashboard via WebSocket
        ↓
YOU see the alert with Entry / Stop / Target
        ↓
Click "Execute" → server places bracket order via broker API
Click "Reject"  → alert dismissed, no trade placed
```

---

## ⚠️ Important Notes

- **Always test with paper trading first** (ALPACA_PAPER=true / OANDA_PRACTICE=true)
- Set proper stop/target values in your TradingView alerts for real risk management
- The Pine Script detects patterns algorithmically — always verify visually before trading live
- This is a tool, not financial advice. Trade responsibly.

---

## 🔧 Troubleshooting

| Problem | Fix |
|---|---|
| No alerts arriving | Check TradingView webhook URL is correct and alert is active |
| WebSocket shows "Connecting" | Make sure server is running and accessible |
| Broker order fails | Check .env keys, broker account has funds, symbol format matches broker |
| Pine Script not detecting | Adjust `pivotLen` input (lower = more sensitive) |
# FXbot
