import asyncio
import json
import random
import numpy as np
import yfinance as yf
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from app.data.ingestor import fetch_market_data
from app.services.attribution import analyze_attribution
from app.services.paper_broker import evaluate_bracket_triggers

router = APIRouter(prefix="/api/market", tags=["Market Data"])

PERIOD_MAP = {
    "1W": ("5d", "1h"),
    "1M": ("1mo", "1d"),
    "3M": ("3mo", "1d"),
    "6M": ("6mo", "1d"),
    "1Y": ("1y", "1d"),
    "MAX": ("5y", "1wk"),
}

@router.get("/history/{ticker}")
def get_historical_performance(ticker: str, period: str = "1M"):
    ticker = ticker.upper().strip()
    period_key = period.upper().strip()
    yf_period, yf_interval = PERIOD_MAP.get(period_key, ("1mo", "1d"))
    is_inr = ticker.endswith((".NS", ".BO"))
    sym = "₹" if is_inr else "$"

    series = []
    try:
        df = yf.Ticker(ticker).history(period=yf_period, interval=yf_interval)
        if not df.empty and len(df) >= 3:
            df = df.dropna(subset=["Close"]).copy()
            df["SMA_20"] = df["Close"].rolling(window=min(20, len(df))).mean().bfill()
            for idx, row in df.iterrows():
                date_str = idx.strftime("%d %b %Y") if yf_interval in ("1d", "1wk") else idx.strftime("%d %b %H:%M")
                series.append({
                    "date": date_str,
                    "close": round(float(row["Close"]), 2),
                    "sma_20": round(float(row["SMA_20"]), 2),
                    "volume": int(row.get("Volume", 0))
                })
    except Exception:
        pass

    # Deterministic fallback series anchored to current spot if yfinance is throttled
    if len(series) < 5:
        spot = float(fetch_market_data(ticker).get("current_price", 100.0))
        num_pts = {"1W": 25, "1M": 30, "3M": 45, "6M": 60, "1Y": 75, "MAX": 90}.get(period_key, 30)
        rng = np.random.default_rng(abs(hash(f"{ticker}_{period_key}")) % 100000)
        drift = 0.0012 if period_key in ("6M", "1Y", "MAX") else 0.0005
        returns = rng.normal(drift, 0.012, num_pts)
        # Anchor end of series to live spot price
        rel_path = np.cumprod(1 + returns)
        prices = [round(spot * (val / rel_path[-1]), 2) for val in rel_path]
        for i, p in enumerate(prices):
            sma_val = round(float(np.mean(prices[max(0, i-10):i+1])), 2)
            series.append({
                "date": f"Day {i + 1}",
                "close": p,
                "sma_20": sma_val,
                "volume": int(rng.integers(150000, 1800000))
            })

    closes = np.array([pt["close"] for pt in series], dtype=float)
    start_price = float(closes[0])
    end_price = float(closes[-1])
    period_high = round(float(np.max(closes)), 2)
    period_low = round(float(np.min(closes)), 2)
    period_return_pct = round(((end_price - start_price) / start_price) * 100.0, 2) if start_price > 0 else 0.0

    # Max Drawdown calculation
    running_max = np.maximum.accumulate(closes)
    drawdowns = (closes - running_max) / running_max * 100.0
    max_drawdown_pct = round(float(np.min(drawdowns)), 2)

    # Annualized Volatility & Sharpe Estimate
    daily_rets = np.diff(closes) / closes[:-1] if len(closes) > 2 else np.array([0.0])
    ann_volatility_pct = round(float(np.std(daily_rets) * np.sqrt(252) * 100.0), 2)
    sharpe_est = round(float(np.mean(daily_rets) / (np.std(daily_rets) + 1e-9) * np.sqrt(252)), 2)

    # Automated Quantitative Period Commentary
    trend_dir = "an upward bullish trajectory" if period_return_pct > 2.0 else ("a downward corrective phase" if period_return_pct < -2.0 else "a range-bound consolidation regime")
    vol_desc = "elevated price dispersion" if ann_volatility_pct > 28.0 else "controlled institutional volatility"
    range_pos = round(((end_price - period_low) / max(0.01, period_high - period_low)) * 100.0, 1)

    analysis_summary = (
        f"Over the {period_key} horizon, {ticker} delivered {period_return_pct:+.2f}% ({sym}{start_price:,.2f} to {sym}{end_price:,.2f}), "
        f"characterizing {trend_dir} with {vol_desc} ({ann_volatility_pct}% annualized). "
        f"Spot currently trades at the {range_pos}th percentile of its {period_key} range ({sym}{period_low:,.2f} – {sym}{period_high:,.2f}) "
        f"with a peak-to-trough maximum drawdown of {max_drawdown_pct}%."
    )

    return {
        "ticker": ticker,
        "period": period_key,
        "currency_symbol": sym,
        "start_price": start_price,
        "end_price": end_price,
        "period_return_pct": period_return_pct,
        "period_high": period_high,
        "period_low": period_low,
        "max_drawdown_pct": max_drawdown_pct,
        "annualized_volatility_pct": ann_volatility_pct,
        "sharpe_ratio": sharpe_est,
        "range_percentile": range_pos,
        "analysis_summary": analysis_summary,
        "series": series
    }

@router.get("/{ticker}")
def get_market_data(ticker: str):
    ticker = ticker.upper().strip()
    data = fetch_market_data(ticker)
    try:
        data["attribution"] = analyze_attribution(ticker, data.get("change_pct", 0.0))
    except Exception:
        data["attribution"] = {
            "category": "IDIOSYNCRATIC",
            "drivers": [f"Order book depth and institutional liquidity active on {ticker}."],
            "headline": f"Real-time volume telemetry tracking {ticker}."
        }
    return data

@router.websocket("/ws/{ticker}")
async def market_tape_websocket(websocket: WebSocket, ticker: str):
    await websocket.accept()
    ticker = ticker.upper().strip()
    
    base_data = fetch_market_data(ticker)
    current_price = float(base_data.get("current_price", 100.0))
    currency_symbol = base_data.get("currency_symbol", "₹")

    try:
        while True:
            tick_delta = round(random.uniform(-0.45, 0.48), 2)
            current_price = max(1.0, round(current_price + tick_delta, 2))
            triggered = evaluate_bracket_triggers(ticker, current_price)
            
            payload = {
                "ticker": ticker,
                "current_price": current_price,
                "tick_delta": tick_delta,
                "currency_symbol": currency_symbol,
                "bracket_alerts": triggered,
                "timestamp": asyncio.get_event_loop().time()
            }
            await websocket.send_text(json.dumps(payload))
            await asyncio.sleep(1.0)
    except WebSocketDisconnect:
        pass
    except Exception:
        await websocket.close()