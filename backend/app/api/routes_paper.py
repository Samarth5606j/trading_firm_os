from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from app.database.models import get_connection
from app.services.paper_broker import execute_paper_order, simulate_l2_order_book
from app.services.governance import evaluate_shadow_portfolio
from app.data.ingestor import fetch_market_data

router = APIRouter(prefix="/api/paper", tags=["Paper Broker"])

class OrderRequest(BaseModel):
    ticker: str
    action: str
    quantity: int
    current_price: float
    bypass_tilt: bool = False

@router.post("/order")
def create_order(req: OrderRequest):
    try:
        return execute_paper_order(req.ticker, req.action, req.quantity, req.current_price, req.bypass_tilt)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/l2-depth/{ticker}")
def get_l2_depth(ticker: str, qty: int = 10, action: str = "BUY"):
    ticker = ticker.upper().strip()
    mkt = fetch_market_data(ticker)
    spot = float(mkt.get("current_price", 100.0))
    return simulate_l2_order_book(ticker, spot, max(1, qty), action.upper())

@router.get("/portfolio")
def get_portfolio():
    conn = get_connection()
    c = conn.cursor()
    try:
        c.execute("SELECT inr_cash, usd_cash, total_trades FROM portfolio WHERE id = 1")
        row = c.fetchone()
        c.execute(
            """
            SELECT id, ticker, action, quantity, executed_price, stop_loss, take_profit, fee, status 
            FROM orders ORDER BY id DESC LIMIT 15
            """
        )
        orders = [
            {
                "id": r[0], "ticker": r[1], "action": r[2], "quantity": r[3],
                "executed_price": r[4], "stop_loss": r[5], "take_profit": r[6],
                "fee": r[7], "status": r[8]
            }
            for r in c.fetchall()
        ]
        return {
            "inr_cash": row[0] if row else 100000.0,
            "usd_cash": row[1] if row else 10000.0,
            "total_trades": row[2] if row else len(orders),
            "recent_orders": orders
        }
    finally:
        conn.close()

@router.get("/positions")
def get_open_positions():
    conn = get_connection()
    c = conn.cursor()
    try:
        c.execute("SELECT ticker, action, quantity, executed_price, stop_loss, take_profit FROM orders WHERE status = 'FILLED'")
        fills = c.fetchall()
        positions = {}

        for ticker, action, qty, price, sl, tp in fills:
            if ticker not in positions:
                positions[ticker] = {"quantity": 0, "total_cost": 0.0, "stop_loss": sl, "take_profit": tp}
            if action == "BUY":
                positions[ticker]["quantity"] += qty
                positions[ticker]["total_cost"] += (qty * price)
                positions[ticker]["stop_loss"] = sl
                positions[ticker]["take_profit"] = tp
            elif action == "SELL" and positions[ticker]["quantity"] > 0:
                avg_cost = positions[ticker]["total_cost"] / positions[ticker]["quantity"]
                positions[ticker]["quantity"] -= qty
                positions[ticker]["total_cost"] -= (qty * avg_cost)

        active_positions = []
        for sym, pos in positions.items():
            if pos["quantity"] > 0:
                avg_entry = round(pos["total_cost"] / pos["quantity"], 2)
                is_inr = sym.endswith((".NS", ".BO"))
                active_positions.append({
                    "ticker": sym,
                    "quantity": pos["quantity"],
                    "avg_price": avg_entry,
                    "stop_loss": pos["stop_loss"],
                    "take_profit": pos["take_profit"],
                    "currency_symbol": "₹" if is_inr else "$"
                })

        return {"positions": active_positions}
    finally:
        conn.close()

@router.get("/governance/{ticker}")
def get_governance_telemetry(ticker: str):
    ticker = ticker.upper().strip()
    mkt = fetch_market_data(ticker)
    shadow = evaluate_shadow_portfolio(ticker, float(mkt.get("current_price", 100.0)))

    conn = get_connection()
    c = conn.cursor()
    c.execute("SELECT id, ticker, proposed_action, final_action, confidence, override_reason, prev_hash, record_hash FROM audit_ledger ORDER BY id DESC LIMIT 5")
    audits = [
        {
            "id": r[0], "ticker": r[1], "proposed": r[2], "final": r[3],
            "confidence": r[4], "reason": r[5], "prev_hash": r[6][:12] + "...", "record_hash": r[7][:20] + "..."
        }
        for r in c.fetchall()
    ]
    conn.close()

    return {
        "shadow_portfolio": shadow,
        "audit_chain": audits
    }