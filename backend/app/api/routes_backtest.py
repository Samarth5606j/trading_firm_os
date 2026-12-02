import os
import re
import json
import requests
import yfinance as yf
import numpy as np
from fastapi import APIRouter
from pydantic import BaseModel
from app.data.ingestor import fetch_market_data

router = APIRouter(prefix="/api/backtest", tags=["Strategy Sandbox"])

class BacktestRequest(BaseModel):
    ticker: str
    prompt: str

def _parse_strategy_rules(prompt: str) -> dict:
    """Compiles natural-language strategy thesis into structured quantitative parameters via Groq or deterministic fallback."""
    groq_key = os.getenv("GROQ_API_KEY")
    if groq_key:
        try:
            resp = requests.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {groq_key}", "Content-Type": "application/json"},
                json={
                    "model": "llama-3.1-8b-instant",
                    "messages": [
                        {
                            "role": "system",
                            "content": (
                                "Extract trading strategy rules into strict JSON with keys: "
                                "rsi_buy_below (float, default 42.0), rsi_sell_above (float, default 68.0), "
                                "require_above_sma20 (bool, default true), stop_loss_pct (float, default 2.5), "
                                "take_profit_pct (float, default 4.0), summary (short string). Return ONLY valid JSON."
                            )
                        },
                        {"role": "user", "content": prompt}
                    ],
                    "temperature": 0.1
                },
                timeout=6
            )
            if resp.status_code == 200:
                raw = resp.json()["choices"][0]["message"]["content"].strip()
                raw = re.sub(r"^```json|```$", "", raw, flags=re.MULTILINE).strip()
                parsed = json.loads(raw)
                return {
                    "rsi_buy_below": float(parsed.get("rsi_buy_below", 42.0)),
                    "rsi_sell_above": float(parsed.get("rsi_sell_above", 68.0)),
                    "require_above_sma20": bool(parsed.get("require_above_sma20", True)),
                    "stop_loss_pct": float(parsed.get("stop_loss_pct", 2.5)),
                    "take_profit_pct": float(parsed.get("take_profit_pct", 4.0)),
                    "summary": str(parsed.get("summary", prompt))
                }
        except Exception:
            pass

    # Deterministic NLP extraction fallback
    rsi_buy = 42.0
    rsi_sell = 68.0
    sl_pct = 2.5
    tp_pct = 4.0

    m_buy = re.search(r"rsi\s*(?:<|below|under)\s*(\d+(?:\.\d+)?)", prompt.lower())
    if m_buy:
        rsi_buy = float(m_buy.group(1))

    m_sell = re.search(r"rsi\s*(?:>|above|over)\s*(\d+(?:\.\d+)?)", prompt.lower())
    if m_sell:
        rsi_sell = float(m_sell.group(1))

    m_sl = re.search(r"(\d+(?:\.\d+)?)\s*%?\s*(?:trailing\s*)?stop", prompt.lower())
    if m_sl:
        sl_pct = float(m_sl.group(1))

    m_tp = re.search(r"(\d+(?:\.\d+)?)\s*%?\s*(?:take\s*profit|target)", prompt.lower())
    if m_tp:
        tp_pct = float(m_tp.group(1))

    req_sma = "below 20" not in prompt.lower() and "under sma" not in prompt.lower()

    return {
        "rsi_buy_below": rsi_buy,
        "rsi_sell_above": rsi_sell,
        "require_above_sma20": req_sma,
        "stop_loss_pct": sl_pct,
        "take_profit_pct": tp_pct,
        "summary": f"Buy RSI < {rsi_buy:.0f} {'& > 20-SMA' if req_sma else ''} | Exit RSI > {rsi_sell:.0f} | SL -{sl_pct}% / TP +{tp_pct}%"
    }

@router.post("")
@router.post("/")
def run_strategy_backtest(req: BacktestRequest):
    ticker = req.ticker.upper().strip()
    rules = _parse_strategy_rules(req.prompt)

    closes = []
    try:
        df = yf.Ticker(ticker).history(period="1mo", interval="1h")
        if df.empty or len(df) < 15:
            df = yf.Ticker(ticker).history(period="3mo", interval="1d")
        if not df.empty and len(df) >= 15:
            closes = [float(x) for x in df["Close"].dropna().tolist()]
    except Exception:
        pass

    # Fallback synthetic 40-bar walk anchored to live ticker price
    if len(closes) < 15:
        base = float(fetch_market_data(ticker).get("current_price", 100.0))
        rng = np.random.default_rng(abs(hash(ticker)) % 10000)
        steps = rng.normal(0.0008, 0.011, 45)
        closes = [round(base * float(np.prod(1 + steps[:i+1])), 2) for i in range(45)]

    initial_capital = 100000.0 if ticker.endswith((".NS", ".BO")) else 10000.0
    sym = "₹" if ticker.endswith((".NS", ".BO")) else "$"

    cash = initial_capital
    shares = 0
    entry_price = 0.0
    trades = []
    equity_curve = []

    for i in range(14, len(closes)):
        price = closes[i]
        window = closes[max(0, i-14):i+1]
        diffs = np.diff(window)
        gains = np.mean([d for d in diffs if d > 0]) if any(d > 0 for d in diffs) else 0.0
        losses = np.mean([-d for d in diffs if d < 0]) if any(d < 0 for d in diffs) else 1e-6
        rsi = 100.0 - (100.0 / (1.0 + (gains / losses)))
        sma_20 = float(np.mean(closes[max(0, i-20):i+1]))

        if shares > 0:
            pct_move = ((price - entry_price) / entry_price) * 100.0
            hit_sl = pct_move <= -rules["stop_loss_pct"]
            hit_tp = pct_move >= rules["take_profit_pct"]
            hit_rsi_exit = rsi >= rules["rsi_sell_above"]

            if hit_sl or hit_tp or hit_rsi_exit:
                proceeds = shares * price * 0.9997
                pnl = proceeds - (shares * entry_price)
                trades.append({
                    "exit_reason": "STOP_LOSS" if hit_sl else ("TAKE_PROFIT" if hit_tp else "RSI_EXIT"),
                    "pnl": round(pnl, 2),
                    "return_pct": round(pct_move, 2)
                })
                cash += proceeds
                shares = 0
                entry_price = 0.0
        else:
            sma_ok = (price >= sma_20) if rules["require_above_sma20"] else True
            if rsi <= rules["rsi_buy_below"] and sma_ok:
                alloc = cash * 0.95
                qty = int(alloc // price)
                if qty > 0:
                    shares = qty
                    entry_price = price
                    cash -= (qty * price * 1.0003)

        total_eq = round(cash + (shares * price), 2)
        equity_curve.append({"bar": i - 13, "equity": total_eq, "price": round(price, 2)})

    # Mark-to-market close at end of replay
    final_equity = equity_curve[-1]["equity"] if equity_curve else initial_capital
    net_return_pct = round(((final_equity - initial_capital) / initial_capital) * 100.0, 2)
    wins = [t for t in trades if t["pnl"] > 0]
    win_rate = round((len(wins) / len(trades)) * 100.0, 1) if trades else 0.0

    eq_vals = [e["equity"] for e in equity_curve]
    eq_rets = np.diff(eq_vals) / np.array(eq_vals[:-1]) if len(eq_vals) > 2 else np.array([0.0])
    sharpe = round(float(np.mean(eq_rets) / (np.std(eq_rets) + 1e-9) * np.sqrt(252)), 2)

    return {
        "ticker": ticker,
        "currency_symbol": sym,
        "compiled_rules": rules,
        "initial_capital": initial_capital,
        "final_equity": final_equity,
        "net_return_pct": net_return_pct,
        "total_trades": len(trades),
        "win_rate_pct": win_rate,
        "sharpe_ratio": sharpe,
        "equity_curve": equity_curve,
        "recent_fills": trades[-5:]
    }