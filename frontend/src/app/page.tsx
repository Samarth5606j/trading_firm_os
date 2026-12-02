"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Activity, Globe2, ShieldAlert, CheckCircle2,
  ArrowUpRight, ArrowDownRight, RefreshCcw, BookOpen, BarChart3, Wallet, Clock, Search, TrendingUp, Radio, ShieldCheck, GitCompare, Cpu
} from "lucide-react";

export default function TradingDesk() {
  const [mounted, setMounted] = useState(false);
  const [selectedAction, setSelectedAction] = useState<"BUY" | "SELL">("BUY");
  const [activeMarket, setActiveMarket] = useState<"INDIA" | "US">("INDIA");
  const [ticker, setTicker] = useState("GOOGL");
  const [customTicker, setCustomTicker] = useState("");
  const [simResult, setSimResult] = useState<any>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [bracketAlert, setBracketAlert] = useState<string | null>(null);
  const [analysisTab, setAnalysisTab] = useState<"QUANT" | "BEGINNER">("QUANT");
  const [loading, setLoading] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [orderQuantity, setOrderQuantity] = useState(1);
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);

  const [portfolio, setPortfolio] = useState<any>({
    inr_cash: 100000.00,
    usd_cash: 10000.00,
    total_trades: 0,
    recent_orders: []
  });

  const [positions, setPositions] = useState<any[]>([]);
  const [governanceData, setGovernanceData] = useState<any>({
    shadow_portfolio: { total_inr_saved: 0, total_usd_saved: 0, records: [] },
    audit_chain: []
  });

  const [marketData, setMarketData] = useState<any>({
    ticker: "GOOGL",
    currency_symbol: "$",
    current_price: 302.72,
    change_pct: 1.40,
    rsi: 61.0,
    sma_20: 299.31,
    sma_50: 299.38,
    pe_ratio: 24.2,
    candles: [
      { time: "10:00", close: 298.5, sma_20: 298.0, sma_50: 298.2, bb_upper: 301.5, bb_lower: 294.5 },
      { time: "11:30", close: 299.8, sma_20: 298.6, sma_50: 298.8, bb_upper: 302.2, bb_lower: 295.0 },
      { time: "13:00", close: 301.1, sma_20: 299.0, sma_50: 299.1, bb_upper: 303.0, bb_lower: 295.2 },
      { time: "14:30", close: 302.72, sma_20: 299.31, sma_50: 299.38, bb_upper: 303.8, bb_lower: 295.4 }
    ],
    attribution: {
      category: "MACRO_DOMINATED",
      drivers: ["Intraday sector capital rebalancing and order book depth actively tracking GOOGL."],
      headline: "Order book accumulation and dynamic liquidity positioning confirmed on GOOGL."
    }
  });

  const presets = {
    INDIA: ["RELIANCE.NS", "TCS.NS", "INFY.NS", "HDFCBANK.NS", "TATAMOTORS.NS"],
    US: ["NVDA", "AAPL", "MSFT", "TSLA", "GOOGL"],
  };

  const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const loadMarket = async (sym: string) => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/api/market/${sym}`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.candles && Array.isArray(data.candles)) {
          setMarketData(data);
        }
      }
    } catch (err) {
      console.warn("Market fetch network warning:", err);
    } finally {
      setLoading(false);
    }
  };

  const loadPortfolioAndGovernance = async (sym: string) => {
    try {
      const [portRes, posRes, govRes] = await Promise.all([
        fetch(`${API_BASE}/api/paper/portfolio`),
        fetch(`${API_BASE}/api/paper/positions`),
        fetch(`${API_BASE}/api/paper/governance/${sym}`)
      ]);
      if (portRes.ok) setPortfolio(await portRes.json());
      if (posRes.ok) {
        const posData = await posRes.json();
        setPositions(posData.positions || []);
      }
      if (govRes.ok) {
        setGovernanceData(await govRes.json());
      }
    } catch (err) {
      console.warn("Portfolio/Governance fetch warning:", err);
    }
  };

  useEffect(() => {
    if (!mounted) return;

    loadMarket(ticker);
    loadPortfolioAndGovernance(ticker);

    const wsUrl = `${API_BASE.replace(/^http/, "ws")}/api/market/ws/${ticker}`;

    try {
      if (wsRef.current) wsRef.current.close();
      const ws = new WebSocket(wsUrl);

      ws.onopen = () => setWsConnected(true);
      ws.onmessage = (event) => {
        try {
          const tick = JSON.parse(event.data);

          if (tick.bracket_alerts && tick.bracket_alerts.length > 0) {
            const alertItem = tick.bracket_alerts[0];
            setBracketAlert(
              `⚡ ${alertItem.reason.replace(/_/g, " ")}: Auto-sold ${alertItem.quantity} share(s) of ${alertItem.ticker} at ${tick.currency_symbol}${alertItem.trigger_price.toFixed(2)}`
            );
            loadPortfolioAndGovernance(ticker);
          }

          setMarketData((prev: any) => {
            if (!prev || prev.ticker !== tick.ticker) return prev;
            const updatedPrice = tick.current_price;
            const updatedCandles = [...(prev.candles || [])];

            if (updatedCandles.length > 0) {
              updatedCandles[updatedCandles.length - 1] = {
                ...updatedCandles[updatedCandles.length - 1],
                close: updatedPrice
              };
            }

            return {
              ...prev,
              current_price: updatedPrice,
              candles: updatedCandles
            };
          });
        } catch (e) {
          console.warn("WS parse error:", e);
        }
      };
      ws.onerror = () => setWsConnected(false);
      ws.onclose = () => setWsConnected(false);
      wsRef.current = ws;
    } catch (err) {
      setWsConnected(false);
    }

    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, [ticker, mounted]);

  const handleSelectTicker = (sym: string) => {
    const cleanSym = sym.trim().toUpperCase();
    if (!cleanSym) return;
    setTicker(cleanSym);
    setSimResult(null);
    setSimError(null);
  };

  const switchMarket = (market: "INDIA" | "US") => {
    setActiveMarket(market);
    const nextTicker = market === "INDIA" ? "RELIANCE.NS" : "NVDA";
    setTicker(nextTicker);
    setSimResult(null);
    setSimError(null);
  };

  const handleCustomSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (customTicker.trim()) {
      handleSelectTicker(customTicker.trim());
      setCustomTicker("");
    }
  };

  const runSimulation = async () => {
    setSimulating(true);
    setSimError(null);
    try {
      const res = await fetch(`${API_BASE}/api/simulate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker }),
      });
      if (res.ok) {
        const data = await res.json();
        setSimResult(data);
        if (data.final_action === "BUY" || data.final_action === "SELL") {
          setSelectedAction(data.final_action);
        }
        await loadPortfolioAndGovernance(ticker);
      } else {
        const errJson = await res.json().catch(() => ({}));
        setSimError(`Consensus returned ${res.status}: ${errJson.detail || "Route unavailable"}`);
      }
    } catch (err: any) {
      setSimError(`Network error: ${err.message}`);
    } finally {
      setSimulating(false);
    }
  };

  const executeTrade = async (action: "BUY" | "SELL") => {
    if (!marketData) return;
    setOrderSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/paper/order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker,
          action,
          quantity: orderQuantity,
          current_price: marketData.current_price,
        }),
      });
      if (res.ok) {
        const fill = await res.json();
        alert(`Executed paper ${action} order for ${orderQuantity} share(s) of ${ticker} at ${fill.executed_price}. Armed Stop-Loss: ${fill.stop_loss}, Take-Profit: ${fill.take_profit}.`);
        await loadPortfolioAndGovernance(ticker);
      } else {
        const err = await res.json().catch(() => ({ detail: "Order rejected." }));
        alert(err.detail || "Order failed.");
      }
    } catch (err: any) {
      alert("Execution error: " + err.message);
    } finally {
      setOrderSubmitting(false);
    }
  };

  // CHART 1: Bollinger Envelope + 20-SMA + Active Stop-Loss/Take-Profit Bracket Overlay
  const renderBollingerBracketChart = () => {
    const candles = marketData?.candles || [];
    if (candles.length === 0) return null;

    const activePos = positions.find((p) => p.ticker === ticker);
    const activeSL = activePos?.stop_loss || simResult?.volatility_profile?.stop_loss_price || Number(marketData.current_price) * 0.975;
    const activeTP = activePos?.take_profit || simResult?.volatility_profile?.take_profit_price || Number(marketData.current_price) * 1.0375;

    const allValues = [
      ...candles.map((c: any) => Number(c.close) || 0),
      ...candles.map((c: any) => Number(c.bb_upper || c.close) || 0),
      ...candles.map((c: any) => Number(c.bb_lower || c.close) || 0),
      activeSL,
      activeTP
    ];

    const min = Math.min(...allValues);
    const max = Math.max(...allValues);
    const range = max - min || 1;
    const width = 600;
    const height = 165;

    const getY = (val: number) => height - ((val - min) / range) * (height - 26) - 13;

    const pricePoints = candles.map((c: any, i: number) => `${(i / Math.max(candles.length - 1, 1)) * width},${getY(Number(c.close))}`).join(" ");
    const smaPoints = candles.map((c: any, i: number) => `${(i / Math.max(candles.length - 1, 1)) * width},${getY(Number(c.sma_20 || c.close))}`).join(" ");
    const upperPoints = candles.map((c: any, i: number) => `${(i / Math.max(candles.length - 1, 1)) * width},${getY(Number(c.bb_upper || c.close * 1.01))}`).join(" ");
    const lowerPoints = candles.map((c: any, i: number) => `${(i / Math.max(candles.length - 1, 1)) * width},${getY(Number(c.bb_lower || c.close * 0.99))}`).join(" ");

    const slY = getY(activeSL);
    const tpY = getY(activeTP);
    const sym = marketData.currency_symbol || "₹";

    return (
      <div className="w-full bg-slate-900 rounded-2xl p-5 text-white shadow-sm flex flex-col justify-between">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
          <div className="flex items-center space-x-2">
            <span className="text-xs font-semibold text-slate-300">Bollinger Envelope + Bracket Overlay ({ticker})</span>
            {wsConnected && (
              <span className="flex items-center space-x-1 text-[10px] text-emerald-400 font-extrabold uppercase bg-emerald-950/60 px-2 py-0.5 rounded-full border border-emerald-800">
                <Radio className="w-2.5 h-2.5 animate-pulse" />
                <span>1S WS LIVE</span>
              </span>
            )}
          </div>
          <div className="flex items-center space-x-3 text-[10px] font-bold">
            <span className="text-emerald-400">● Spot: {sym}{Number(marketData.current_price).toFixed(2)}</span>
            <span className="text-amber-400">-- 20-SMA</span>
            <span className="text-sky-400">··· Bollinger ±2σ</span>
          </div>
        </div>

        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
          {/* Take-Profit Line */}
          <line x1="0" y1={tpY} x2={width} y2={tpY} stroke="#10b981" strokeWidth="1" strokeDasharray="4 4" opacity="0.75" />
          <text x={width - 4} y={tpY - 4} fill="#34d399" fontSize="9" fontWeight="bold" textAnchor="end">
            TP: {sym}{activeTP.toFixed(2)}
          </text>

          {/* Stop-Loss Line */}
          <line x1="0" y1={slY} x2={width} y2={slY} stroke="#f43f5e" strokeWidth="1" strokeDasharray="4 4" opacity="0.75" />
          <text x={width - 4} y={slY + 10} fill="#fb7185" fontSize="9" fontWeight="bold" textAnchor="end">
            SL: {sym}{activeSL.toFixed(2)}
          </text>

          {/* Bollinger Upper & Lower Bands */}
          <polyline fill="none" stroke="#38bdf8" strokeWidth="1.2" strokeDasharray="2 3" opacity="0.65" points={upperPoints} />
          <polyline fill="none" stroke="#38bdf8" strokeWidth="1.2" strokeDasharray="2 3" opacity="0.65" points={lowerPoints} />

          {/* 20-SMA Baseline */}
          <polyline fill="none" stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="5 3" opacity="0.85" points={smaPoints} />

          {/* Spot Price Curve */}
          <polyline fill="none" stroke="#10b981" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" points={pricePoints} />
        </svg>
      </div>
    );
  };

  // CHART 2: 5-Axis Agent Consensus Radar (Spider) Chart
  const renderConsensusRadarChart = (metrics: any[]) => {
    if (!metrics || metrics.length < 3) return null;
    const size = 240;
    const cx = size / 2;
    const cy = size / 2;
    const radius = 78;
    const count = metrics.length;

    const getCoords = (index: number, valuePct: number) => {
      const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
      const r = (valuePct / 100) * radius;
      return {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle)
      };
    };

    const gridLevels = [25, 50, 75, 100];
    const dataPolygon = metrics
      .map((m, i) => {
        const pt = getCoords(i, m.score);
        return `${pt.x},${pt.y}`;
      })
      .join(" ");

    return (
      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 flex flex-col items-center justify-center">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
          Multi-Agent Consensus Radar (0–100)
        </span>
        <svg viewBox={`0 0 ${size} ${size}`} className="w-56 h-56 overflow-visible">
          {gridLevels.map((lvl) => {
            const poly = metrics
              .map((_, i) => {
                const pt = getCoords(i, lvl);
                return `${pt.x},${pt.y}`;
              })
              .join(" ");
            return <polygon key={lvl} points={poly} fill="none" stroke="#cbd5e1" strokeWidth="1" />;
          })}

          {metrics.map((m, i) => {
            const outer = getCoords(i, 100);
            const labelPt = getCoords(i, 122);
            return (
              <g key={m.axis}>
                <line x1={cx} y1={cy} x2={outer.x} y2={outer.y} stroke="#cbd5e1" strokeWidth="1" />
                <text
                  x={labelPt.x}
                  y={labelPt.y}
                  fill="#334155"
                  fontSize="9"
                  fontWeight="bold"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  {m.axis} ({m.score})
                </text>
              </g>
            );
          })}

          <polygon points={dataPolygon} fill="rgba(37, 99, 235, 0.22)" stroke="#2563eb" strokeWidth="2" />
          {metrics.map((m, i) => {
            const pt = getCoords(i, m.score);
            return <circle key={i} cx={pt.x} cy={pt.y} r="3.5" fill="#1d4ed8" />;
          })}
        </svg>
      </div>
    );
  };

  if (!mounted) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-xs font-bold text-slate-400 animate-pulse">
          Loading Autonomous Trading Desk...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans antialiased pb-16">
      <header className="border-b border-slate-200 bg-white sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="bg-blue-600 text-white p-2 rounded-xl font-bold flex items-center justify-center">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-bold text-slate-900 text-base leading-tight">Autonomous Trading Desk</h1>
              <p className="text-xs text-slate-500 font-medium">Neuro-Symbolic Consensus · Cryptographic Governance Desk</p>
            </div>
          </div>

          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              suppressHydrationWarning
              onClick={() => switchMarket("INDIA")}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeMarket === "INDIA"
                  ? "bg-white text-blue-700 shadow-sm border border-slate-200/80"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              🇮🇳 Indian Market (NSE)
            </button>
            <button
              suppressHydrationWarning
              onClick={() => switchMarket("US")}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeMarket === "US"
                  ? "bg-white text-blue-700 shadow-sm border border-slate-200/80"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              🇺🇸 US Market (NASDAQ/NYSE)
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 pt-6 space-y-6">
        {/* Watchlist & Search Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Watchlist:</span>
            {presets[activeMarket].map((sym) => (
              <button
                key={sym}
                suppressHydrationWarning
                onClick={() => handleSelectTicker(sym)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  ticker === sym
                    ? "bg-blue-50 text-blue-700 border border-blue-200 shadow-xs"
                    : "bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200/60"
                }`}
              >
                {sym}
              </button>
            ))}

            <form onSubmit={handleCustomSearch} className="flex items-center ml-2">
              <div className="relative flex items-center">
                <input
                  suppressHydrationWarning
                  type="text"
                  placeholder="Custom Ticker (e.g. INFY.NS)"
                  value={customTicker}
                  onChange={(e) => setCustomTicker(e.target.value)}
                  className="w-44 px-3 py-1.5 pl-7 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 font-semibold"
                />
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 pointer-events-none" />
              </div>
              <button
                suppressHydrationWarning
                type="submit"
                className="ml-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg border border-slate-200 transition-colors"
              >
                Go
              </button>
            </form>
          </div>

          <button
            suppressHydrationWarning
            onClick={runSimulation}
            disabled={simulating || loading}
            className="flex items-center space-x-2 bg-slate-900 hover:bg-blue-600 text-white px-5 py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer"
          >
            <RefreshCcw className={`w-3.5 h-3.5 ${simulating ? "animate-spin" : ""}`} />
            <span>{simulating ? `Synthesizing ${ticker} Consensus...` : `Run Consensus (${ticker})`}</span>
          </button>
        </div>

        {simError && (
          <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold p-4 rounded-2xl flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{simError}</span>
            </div>
            <button onClick={() => setSimError(null)} className="text-rose-500 hover:text-rose-800 underline ml-4">
              Dismiss
            </button>
          </div>
        )}

        {bracketAlert && (
          <div className="bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold p-4 rounded-2xl flex items-center justify-between shadow-xs">
            <span>{bracketAlert}</span>
            <button onClick={() => setBracketAlert(null)} className="text-amber-700 hover:text-amber-950 underline ml-4">
              Dismiss
            </button>
          </div>
        )}

        {/* Primary Market KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Current Price</span>
              {wsConnected && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />}
            </div>
            <div className="flex items-baseline space-x-2 mt-2">
              <span className="text-2xl font-black text-slate-900">
                {marketData.currency_symbol || "₹"}{Number(marketData.current_price).toFixed(2)}
              </span>
              <span className={`text-xs font-bold flex items-center ${marketData.change_pct >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                {marketData.change_pct >= 0 ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                {Math.abs(marketData.change_pct).toFixed(2)}%
              </span>
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">RSI (14-Period)</span>
            <div className="text-2xl font-black text-slate-900 mt-2">{Number(marketData.rsi).toFixed(1)}</div>
            <span className="text-[11px] font-semibold text-slate-400">
              {marketData.rsi > 70 ? "Overbought" : marketData.rsi < 30 ? "Oversold" : "Neutral Zone"}
            </span>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">20-Day SMA</span>
            <div className="text-2xl font-black text-slate-900 mt-2">
              {marketData.currency_symbol || "₹"}{Number(marketData.sma_20).toFixed(2)}
            </div>
            <span className="text-[11px] font-semibold text-slate-400">Short-Term Baseline</span>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">50-Day SMA</span>
            <div className="text-2xl font-black text-slate-900 mt-2">
              {marketData.currency_symbol || "₹"}{Number(marketData.sma_50).toFixed(2)}
            </div>
            <span className="text-[11px] font-semibold text-slate-400">Medium-Term Baseline</span>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">P/E Valuation</span>
            <div className="text-2xl font-black text-slate-900 mt-2">
              {marketData.pe_ratio > 0 ? Number(marketData.pe_ratio).toFixed(1) : "N/A"}
            </div>
            <span className="text-[11px] font-semibold text-slate-400">Earnings Multiple</span>
          </div>
        </div>

        {/* Chart 1 (Bollinger + Bracket Overlay) + Attribution Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {renderBollingerBracketChart()}

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3 flex flex-col justify-between">
            <div>
              <div className="flex items-center space-x-2 mb-2">
                <Globe2 className="w-4 h-4 text-blue-600" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Cross-Market Macro & Catalyst Attribution: {marketData.ticker}
                </h2>
                <span className="bg-blue-100 text-blue-800 text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase">
                  {marketData.attribution?.category || "DOMESTIC_MACRO"}
                </span>
              </div>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs text-slate-700 mb-2">
                <span className="font-bold text-slate-500 uppercase text-[10px] block mb-1">Market Contagion Drivers</span>
                {simResult?.contagion?.summary || marketData.attribution?.drivers?.[0] || "Asset movement driven by volume buildup."}
              </div>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-xs text-slate-800 italic">
              <span className="font-bold text-slate-500 uppercase text-[10px] block mb-1 not-italic">Top Corporate Catalyst</span>
              "{marketData.attribution?.headline || "Steady institutional order flow recorded."}"
            </div>
          </div>
        </div>

        {/* Real-Time Positions & PnL Tracker */}
        {positions.length > 0 && (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <TrendingUp className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-sm text-slate-900">Active Holdings & Real-Time Unrealized PnL</h3>
              </div>
              <span className="text-xs text-slate-400 font-medium">Armed with automated SL / TP bracket execution</span>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                  <tr>
                    <th className="px-4 py-3">Asset</th>
                    <th className="px-4 py-3">Shares Held</th>
                    <th className="px-4 py-3">Avg Cost</th>
                    <th className="px-4 py-3">Live Market Price</th>
                    <th className="px-4 py-3">Total Invested</th>
                    <th className="px-4 py-3">Current Value</th>
                    <th className="px-4 py-3">Unrealized PnL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {positions.map((p) => {
                    const livePrice = (p.ticker === marketData.ticker) ? marketData.current_price : p.avg_price;
                    const invested = p.quantity * p.avg_price;
                    const currentVal = p.quantity * livePrice;
                    const pnl = currentVal - invested;
                    const pnlPct = invested > 0 ? (pnl / invested) * 100 : 0;

                    return (
                      <tr key={p.ticker} className="hover:bg-slate-50/50">
                        <td className="px-4 py-2.5 font-bold text-slate-800">{p.ticker}</td>
                        <td className="px-4 py-2.5 font-semibold text-slate-700">{p.quantity}</td>
                        <td className="px-4 py-2.5 text-slate-600">{p.currency_symbol}{p.avg_price.toFixed(2)}</td>
                        <td className="px-4 py-2.5 font-bold text-slate-900">{p.currency_symbol}{livePrice.toFixed(2)}</td>
                        <td className="px-4 py-2.5 text-slate-600">{p.currency_symbol}{invested.toFixed(2)}</td>
                        <td className="px-4 py-2.5 font-bold text-slate-900">{p.currency_symbol}{currentVal.toFixed(2)}</td>
                        <td className="px-4 py-2.5 font-bold">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-black ${
                            pnl >= 0 ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                          }`}>
                            {pnl >= 0 ? "+" : ""}{p.currency_symbol}{pnl.toFixed(2)} ({pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(2)}%)
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Consensus, Radar Chart & Multi-Agent Debate */}
        {simResult && (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-bold text-base text-slate-900">Consensus & Deterministic Risk Audit ({simResult.ticker})</h3>
                <p className="text-xs text-slate-400">
                  SHA-256 Audit Proof: <span className="font-mono text-slate-600">{simResult.crypto_audit?.record_hash?.slice(0, 24)}...</span>
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-1.5">
                  <Cpu className="w-3.5 h-3.5" />
                  <span>{simResult.volatility_profile?.regime?.replace(/_/g, " ")}</span>
                </span>

                {simResult.override_triggered ? (
                  <div className="flex items-center space-x-2 bg-rose-50 text-rose-700 border border-rose-200 px-3.5 py-1.5 rounded-xl text-xs font-bold">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Circuit Breaker Enforced</span>
                  </div>
                ) : (
                  <div className="flex items-center space-x-2 bg-emerald-50 text-emerald-700 border border-emerald-200 px-3.5 py-1.5 rounded-xl text-xs font-bold">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Safety Bounds Verified</span>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-center">
                <span className="text-xs font-medium text-slate-400">Audited Decision</span>
                <div className={`mt-1 font-black text-2xl tracking-wide ${
                  simResult.final_action === "BUY" ? "text-emerald-600" : simResult.final_action === "SELL" ? "text-rose-600" : "text-amber-600"
                }`}>
                  {simResult.final_action}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-center">
                <span className="text-xs font-medium text-slate-400">Consensus Confidence</span>
                <div className="mt-1 font-black text-2xl text-slate-800">
                  {(Number(simResult.confidence_score) * 100).toFixed(1)}%
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-center">
                <span className="text-xs font-medium text-slate-400">Allocated Capital</span>
                <div className="mt-1 font-black text-2xl text-slate-800">
                  {(Number(simResult.final_allocation_pct) * 100).toFixed(1)}%
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-center">
                <span className="text-xs font-medium text-slate-400">Adaptive Stop Buffer</span>
                <div className="mt-1 font-black text-2xl text-slate-800">
                  ±{simResult.volatility_profile?.dynamic_sl_pct || 2.5}% ATR
                </div>
              </div>
            </div>

            {/* Chart 2 (Agent Consensus Radar) + Adversarial Debate Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
              <div className="lg:col-span-1">
                {renderConsensusRadarChart(simResult.radar_metrics)}
              </div>

              <div className="lg:col-span-3 space-y-4">
                <div className="bg-slate-900 text-white p-4 rounded-xl border border-slate-800">
                  <p className="text-[10px] font-extrabold text-blue-400 uppercase tracking-wider mb-1">
                    Chief Portfolio Manager — Final Consensus Synthesis
                  </p>
                  <p className="text-xs text-slate-100 font-medium leading-relaxed">{simResult.rationale}</p>
                </div>

                {simResult.debate_transcript && Array.isArray(simResult.debate_transcript) && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {simResult.debate_transcript.map((turn: any, idx: number) => (
                      <div key={idx} className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/80 flex flex-col justify-between space-y-2.5">
                        <div>
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="text-xs font-bold text-slate-900">{turn.agent}</span>
                            <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded-full uppercase ${
                              turn.stance === "BULLISH" || turn.stance === "ACCUMULATE" || turn.stance === "APPROVED"
                                ? "bg-emerald-100 text-emerald-800"
                                : turn.stance === "BEARISH" || turn.stance === "DISTRIBUTE" || turn.stance === "CIRCUIT_BREAKER"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-800"
                            }`}>
                              {turn.stance}
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-400 font-medium mb-2">{turn.role}</p>

                          <div className="bg-white p-2 rounded-lg border border-slate-200/70 mb-2">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-blue-700 block mb-0.5">
                              Technical Aspect
                            </span>
                            <p className="text-[10px] text-slate-700 font-mono leading-relaxed">
                              {turn.technical_view}
                            </p>
                          </div>

                          <div className="bg-white p-2 rounded-lg border border-slate-200/70">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-700 block mb-0.5">
                              Descriptive Takeaway
                            </span>
                            <p className="text-[11px] text-slate-700 leading-relaxed">
                              {turn.descriptive_view}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Quant vs Beginner Tabs */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="flex items-center border-b border-slate-200 bg-slate-50">
                <button
                  suppressHydrationWarning
                  onClick={() => setAnalysisTab("QUANT")}
                  className={`flex items-center space-x-2 px-5 py-3 text-xs font-bold transition-all ${
                    analysisTab === "QUANT" ? "bg-white text-blue-700 border-r border-slate-200" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>Institutional Quant Metrics (Sharpe / Volatility)</span>
                </button>
                <button
                  suppressHydrationWarning
                  onClick={() => setAnalysisTab("BEGINNER")}
                  className={`flex items-center space-x-2 px-5 py-3 text-xs font-bold transition-all ${
                    analysisTab === "BEGINNER" ? "bg-white text-blue-700 border-l border-r border-slate-200" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <BookOpen className="w-4 h-4" />
                  <span>Beginner Investor Briefing (Adaptive ELI5 Guidance)</span>
                </button>
              </div>

              <div className="p-5 bg-white">
                {analysisTab === "BEGINNER" ? (
                  <div className="space-y-4">
                    <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl">
                      <p className="text-xs font-bold text-amber-800 uppercase tracking-wide">Plain-Language Risk Warning</p>
                      <p className="text-xs text-amber-900 mt-1 leading-relaxed">
                        {simResult.analysis?.beginner_guidance?.plain_risk_warning}
                      </p>
                    </div>

                    <div className="bg-blue-50 border border-blue-200 p-4 rounded-xl">
                      <p className="text-xs font-bold text-blue-800 uppercase tracking-wide">Tangible Currency Scenario</p>
                      <p className="text-xs text-blue-900 mt-1 leading-relaxed font-medium">
                        {simResult.analysis?.beginner_guidance?.tangible_currency_scenario}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                      <span className="text-xs text-slate-400">Sharpe Ratio</span>
                      <p className="text-xl font-bold text-slate-900 mt-1">{simResult.analysis?.quant_metrics?.sharpe_ratio}</p>
                    </div>
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                      <span className="text-xs text-slate-400">Sortino Ratio</span>
                      <p className="text-xl font-bold text-slate-900 mt-1">{simResult.analysis?.quant_metrics?.sortino_ratio}</p>
                    </div>
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                      <span className="text-xs text-slate-400">Realized Volatility</span>
                      <p className="text-xl font-bold text-slate-900 mt-1">{simResult.analysis?.quant_metrics?.realized_volatility_pct}%</p>
                    </div>
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
                      <span className="text-xs text-slate-400">Max Drawdown</span>
                      <p className="text-xl font-bold text-slate-900 mt-1">{simResult.analysis?.quant_metrics?.max_drawdown_pct}%</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Paper Execution Bar */}
            <div className="bg-slate-900 text-white p-5 rounded-2xl flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Deploy Paper Order ({ticker})
                </p>
                <p className="text-xs text-slate-300 mt-0.5">
                  Simulates execution slippage (0.05% - 0.15%) and arms automated ±{simResult.volatility_profile?.dynamic_sl_pct || 2.5}% Stop-Loss brackets.
                </p>
              </div>

              <div className="flex items-center space-x-3">
                <div className="flex bg-slate-800 p-1 rounded-xl border border-slate-700">
                  <button
                    type="button"
                    suppressHydrationWarning
                    onClick={() => setSelectedAction("BUY")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      selectedAction === "BUY" ? "bg-emerald-600 text-white shadow-xs" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    BUY
                  </button>
                  <button
                    type="button"
                    suppressHydrationWarning
                    onClick={() => setSelectedAction("SELL")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      selectedAction === "SELL" ? "bg-rose-600 text-white shadow-xs" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    SELL
                  </button>
                </div>

                <input
                  suppressHydrationWarning
                  type="number"
                  min="1"
                  value={orderQuantity}
                  onChange={(e) => setOrderQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-20 px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-bold text-center"
                />

                <button
                  suppressHydrationWarning
                  onClick={() => executeTrade(selectedAction)}
                  disabled={orderSubmitting}
                  className={`px-5 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer ${
                    selectedAction === "BUY"
                      ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                      : "bg-rose-600 hover:bg-rose-500 text-white"
                  }`}
                >
                  {orderSubmitting ? "Routing..." : `Place ${selectedAction} Order`}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Counterfactual Shadow Portfolio & Cryptographic Governance Ledger */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Counterfactual Shadow Regret Engine */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <GitCompare className="w-5 h-5 text-indigo-600" />
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Counterfactual Shadow Regret Ledger</h3>
                  <p className="text-[11px] text-slate-400">Measures Avoided Drawdown (Alpha Saved) from Gatekeeper vetoes</p>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Avoided Loss Saved</span>
                <span className="text-xs font-black text-emerald-600">
                  ₹{Number(governanceData.shadow_portfolio?.total_inr_saved || 0).toFixed(2)} / ${Number(governanceData.shadow_portfolio?.total_usd_saved || 0).toFixed(2)}
                </span>
              </div>
            </div>

            {governanceData.shadow_portfolio?.records?.length > 0 ? (
              <div className="space-y-2">
                {governanceData.shadow_portfolio.records.slice(0, 4).map((s: any) => (
                  <div key={s.id} className="bg-slate-50 p-3 rounded-xl border border-slate-100 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-slate-800">{s.ticker}</span>
                      <span className="text-slate-400 ml-2 text-[11px]">{s.reason}</span>
                    </div>
                    <span className={`font-bold px-2 py-0.5 rounded text-[11px] ${
                      s.alpha_saved >= 0 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                    }`}>
                      {s.alpha_saved >= 0 ? `Saved ${s.currency_symbol}${s.alpha_saved.toFixed(2)}` : `Missed ${s.currency_symbol}${Math.abs(s.alpha_saved).toFixed(2)}`}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-xs text-slate-500 text-center">
                No blocked trades yet. When the Risk Gatekeeper vetoes an overbought or high-risk trade, its counterfactual outcome tracks here automatically.
              </div>
            )}
          </div>

          {/* Cryptographic SHA-256 Audit Chain */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                <div>
                  <h3 className="font-bold text-sm text-slate-900">SHA-256 Neuro-Symbolic Governance Chain</h3>
                  <p className="text-[11px] text-slate-400">Tamper-evident hash-chained audit trail of every consensus decision</p>
                </div>
              </div>
              <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold px-2.5 py-1 rounded-full">
                IMMUTABLE LEDGER
              </span>
            </div>

            {governanceData.audit_chain?.length > 0 ? (
              <div className="space-y-2">
                {governanceData.audit_chain.map((a: any) => (
                  <div key={a.id} className="bg-slate-900 text-slate-200 p-3 rounded-xl text-[11px] font-mono space-y-1">
                    <div className="flex justify-between">
                      <span className="text-emerald-400 font-bold">#{a.id} {a.ticker} → {a.final} ({a.reason})</span>
                      <span className="text-slate-400">Prev: {a.prev_hash}</span>
                    </div>
                    <div className="text-sky-400 truncate">SHA-256: {a.record_hash}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-xs text-slate-500 text-center">
                Run a consensus simulation to append a cryptographically signed governance block to the ledger.
              </div>
            )}
          </div>
        </div>

        {/* Paper Portfolio Cash Vaults & Order Book */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Wallet className="w-5 h-5 text-blue-600" />
              <h3 className="font-bold text-sm text-slate-900">Paper Trading Cash Vaults</h3>
            </div>
            <span className="text-xs text-slate-400 font-medium">Total Orders Logged: {portfolio?.total_trades || 0}</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
              <span className="text-xs font-medium text-slate-400">🇮🇳 Indian Cash Vault (NSE)</span>
              <p className="text-2xl font-bold text-slate-900 mt-1">₹{Number(portfolio?.inr_cash || 100000).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</p>
            </div>
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100">
              <span className="text-xs font-medium text-slate-400">🇺🇸 US Cash Vault (USD)</span>
              <p className="text-2xl font-bold text-slate-900 mt-1">${Number(portfolio?.usd_cash || 10000).toLocaleString("en-US", { minimumFractionDigits: 2 })}</p>
            </div>
          </div>

          {portfolio?.recent_orders && portfolio.recent_orders.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center space-x-2">
                <Clock className="w-4 h-4 text-slate-500" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Executed Order Book & Bracket Stops</h4>
              </div>
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                    <tr>
                      <th className="px-4 py-3">Order ID</th>
                      <th className="px-4 py-3">Asset</th>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">Quantity</th>
                      <th className="px-4 py-3">Fill Price</th>
                      <th className="px-4 py-3">Stop-Loss</th>
                      <th className="px-4 py-3">Take-Profit</th>
                      <th className="px-4 py-3">Brokerage Fee</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {portfolio.recent_orders.map((o: any) => (
                      <tr key={o.id} className="hover:bg-slate-50/50">
                        <td className="px-4 py-2.5 font-mono text-slate-400">#{o.id}</td>
                        <td className="px-4 py-2.5 font-bold text-slate-800">{o.ticker}</td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            o.action === "BUY" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                          }`}>
                            {o.action}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 font-semibold">{o.quantity}</td>
                        <td className="px-4 py-2.5 font-bold text-slate-900">{o.executed_price}</td>
                        <td className="px-4 py-2.5 text-rose-600 font-medium">{o.stop_loss}</td>
                        <td className="px-4 py-2.5 text-emerald-600 font-medium">{o.take_profit}</td>
                        <td className="px-4 py-2.5 text-slate-400">{o.fee}</td>
                        <td className="px-4 py-2.5">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            o.status.includes("TRIGGERED") ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"
                          }`}>
                            {o.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}