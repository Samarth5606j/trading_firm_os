import random
from datetime import datetime, timedelta
from app.database.models import get_connection

def simulate_l2_order_book(ticker: str, spot_price: float, quantity: int, action: str) -> dict:
    """Models a 5-level Bid/Ask liquidity ladder and computes realistic book-walking execution price."""
    is_inr = ticker.endswith((".NS", ".BO"))
    tick_size = 0.05 if is_inr else 0.01
    
    # Synthetic liquidity depth per level (institutional vs retail liquidity)
    base_level_qty = 25 if is_inr else 15
    asks = []
    bids = []

    for lvl in range(1, 6):
        ask_p = round(spot_price + (lvl * tick_size * 2), 2)
        bid_p = round(spot_price - (lvl * tick_size * 2), 2)
        level_cap = base_level_qty * lvl
        asks.append({"level": lvl, "price": ask_p, "size": level_cap})
        bids.append({"level": lvl, "price": bid_p, "size": level_cap})

    # Walk the book to calculate volume-weighted average execution price (VWAP)
    remaining = quantity
    total_notional = 0.0
    book_side = asks if action == "BUY" else bids

    for tier in book_side:
        fill_qty = min(remaining, tier["size"])
        total_notional += fill_qty * tier["price"]
        remaining -= fill_qty
        if remaining <= 0:
            break

    # Extra market-impact penalty if order exceeds total 5-level depth
    if remaining > 0:
        deep_slip = 1.004 if action == "BUY" else 0.996
        total_notional += remaining * round(book_side[-1]["price"] * deep_slip, 2)

    vwap_exec_price = round(total_notional / max(1, quantity), 2)
    slippage_pct = round(abs(vwap_exec_price - spot_price) / spot_price * 100, 3) if spot_price > 0 else 0.0

    return {
        "spot_price": spot_price,
        "vwap_exec_price": vwap_exec_price,
        "slippage_pct": slippage_pct,
        "asks": asks,
        "bids": bids
    }

def check_behavioral_tilt(ticker: str, action: str, quantity: int, current_price: float, bypass_cooldown: bool = False) -> dict:
    """Detects revenge-trading after recent stop-loss hits or rapid over-trading."""
    conn = get_connection()
    c = conn.cursor()
    
    # Check recent orders in last 10 minutes
    c.execute(
        """
        SELECT action, quantity, status, timestamp 
        FROM orders 
        ORDER BY id DESC LIMIT 5
        """
    )
    recent = c.fetchall()
    conn.close()

    recent_sl_hit = any(r[2] == "STOP_LOSS_TRIGGERED" for r in recent[:2])
    rapid_count = len(recent)

    if not bypass_cooldown and recent_sl_hit and action == "BUY":
        return {
            "tilt_detected": True,
            "reason": "REVENGE_TRADE_GUARD: You experienced a Stop-Loss liquidation recently. Re-entering immediately carries elevated emotional tilt risk.",
            "cooldown_seconds": 15
        }

    if not bypass_cooldown and rapid_count >= 4 and quantity >= 20:
        return {
            "tilt_detected": True,
            "reason": "IMPULSE_SIZING_GUARD: High order frequency paired with oversized lot detected. Confirm your thesis before routing.",
            "cooldown_seconds": 10
        }

    return {"tilt_detected": False, "reason": "CLEAN", "cooldown_seconds": 0}

def execute_paper_order(ticker: str, action: str, quantity: int, current_price: float, bypass_tilt: bool = False) -> dict:
    ticker = ticker.upper().strip()
    action = action.upper().strip()
    is_inr = ticker.endswith((".NS", ".BO"))

    # 1. Behavioral Tilt Check
    tilt_status = check_behavioral_tilt(ticker, action, quantity, current_price, bypass_cooldown=bypass_tilt)
    if tilt_status["tilt_detected"]:
        return {
            "success": False,
            "tilt_blocked": True,
            "tilt_reason": tilt_status["reason"],
            "cooldown_seconds": tilt_status["cooldown_seconds"]
        }

    # 2. L2 Order Book Market Impact Simulation
    l2_book = simulate_l2_order_book(ticker, current_price, quantity, action)
    executed_price = l2_book["vwap_exec_price"]
    slippage_cost = round(abs(executed_price - current_price), 2)

    gross_value = executed_price * quantity
    fee = round(gross_value * 0.0003, 2)  # 3 bps brokerage

    # Dynamic +/- 2.5% Stop-Loss & +3.75% Take-Profit
    stop_loss = round(executed_price * 0.975, 2) if action == "BUY" else round(executed_price * 1.025, 2)
    take_profit = round(executed_price * 1.0375, 2) if action == "BUY" else round(executed_price * 0.9625, 2)

    conn = get_connection()
    c = conn.cursor()

    try:
        c.execute("SELECT inr_cash, usd_cash, total_trades FROM portfolio WHERE id = 1")
        row = c.fetchone()
        inr_cash, usd_cash, total_trades = row if row else (100000.0, 10000.0, 0)

        c.execute("SELECT action, quantity FROM orders WHERE ticker = ? AND status = 'FILLED'", (ticker,))
        fills = c.fetchall()
        current_holding_qty = sum(q if act == "BUY" else -q for act, q in fills)

        if action == "BUY":
            total_cost = gross_value + fee
            if is_inr:
                if inr_cash < total_cost:
                    raise ValueError(f"Insufficient INR Vault funds. Required: ₹{total_cost:,.2f}")
                inr_cash = round(inr_cash - total_cost, 2)
            else:
                if usd_cash < total_cost:
                    raise ValueError(f"Insufficient USD Vault funds. Required: ${total_cost:,.2f}")
                usd_cash = round(usd_cash - total_cost, 2)
        elif action == "SELL":
            if current_holding_qty < quantity:
                raise ValueError(f"Insufficient shares of {ticker} to sell. Holding: {current_holding_qty}")
            net_credit = gross_value - fee
            if is_inr:
                inr_cash = round(inr_cash + net_credit, 2)
            else:
                usd_cash = round(usd_cash + net_credit, 2)

        c.execute(
            "UPDATE portfolio SET inr_cash = ?, usd_cash = ?, total_trades = ? WHERE id = 1",
            (inr_cash, usd_cash, total_trades + 1)
        )
        c.execute(
            """
            INSERT INTO orders (ticker, action, quantity, executed_price, stop_loss, take_profit, fee, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (ticker, action, quantity, executed_price, stop_loss, take_profit, fee, "FILLED")
        )
        conn.commit()

        net_holding = current_holding_qty + (quantity if action == "BUY" else -quantity)
        return {
            "success": True,
            "tilt_blocked": False,
            "executed_price": executed_price,
            "slippage_pct": l2_book["slippage_pct"],
            "fee": fee,
            "action": action,
            "stop_loss": stop_loss,
            "take_profit": take_profit,
            "net_holding": net_holding
        }
    finally:
        conn.close()

def evaluate_bracket_triggers(ticker: str, live_price: float) -> list:
    """Checks open BUY positions and auto-sells if Stop-Loss or Take-Profit is breached."""
    ticker = ticker.upper().strip()
    conn = get_connection()
    c = conn.cursor()
    triggered_events = []

    try:
        c.execute(
            """
            SELECT id, quantity, executed_price, stop_loss, take_profit 
            FROM orders 
            WHERE ticker = ? AND action = 'BUY' AND status = 'FILLED'
            """,
            (ticker,)
        )
        open_orders = c.fetchall()

        for order_id, qty, entry_price, sl, tp in open_orders:
            trigger_reason = None
            if sl and live_price <= sl:
                trigger_reason = "STOP_LOSS_TRIGGERED"
            elif tp and live_price >= tp:
                trigger_reason = "TAKE_PROFIT_TRIGGERED"

            if trigger_reason:
                c.execute("UPDATE orders SET status = ? WHERE id = ?", (trigger_reason, order_id))
                conn.commit()
                conn.close()

                # Execute automated closing SELL order bypassing tilt cooldown
                execute_paper_order(ticker, "SELL", qty, live_price, bypass_tilt=True)

                triggered_events.append({
                    "order_id": order_id,
                    "ticker": ticker,
                    "reason": trigger_reason,
                    "quantity": qty,
                    "trigger_price": live_price,
                    "entry_price": entry_price
                })

                conn = get_connection()
                c = conn.cursor()
    except Exception:
        pass
    finally:
        conn.close()

    return triggered_events