"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Activity, Globe2, ShieldAlert, CheckCircle2,
  ArrowUpRight, ArrowDownRight, RefreshCcw, BookOpen, BarChart3,
  Wallet, Clock, Search, TrendingUp, Radio, ShieldCheck,
  GitCompare, Cpu, Copy, Check, XCircle, Layers, SlidersHorizontal
} from "lucide-react";

export default function TradingDesk() {
  const [mounted, setMounted] = useState(false);
  const [selectedAction, setSelectedAction] = useState<"BUY" | "SELL">("BUY");
  const [activeMarket, setActiveMarket] = useState<"INDIA" | "US">("INDIA");
  const [workspaceView, setWorkspaceView] = useState<"ALL" | "CHARTS" | "DEBATE" | "GOVERNANCE">("ALL");
  const [ticker, setTicker] = useState("MSFT");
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
  const [hoveredCandleIdx, setHoveredCandleIdx] = useState<number | null>(null);
  const [copiedHashId, setCopiedHashId] = useState<number | null>(null);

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
    ticker: "MSFT",
    currency_symbol: "$",
    current_price: 475.61,
    change_pct: -1.41,
    rsi: 37.4,
    sma_20: 475.86,
    sma_50: 476.20,
    pe_ratio: 35.8,
    candles: [
      { time: "10:00", close: 478.2, sma_20: 477.5, sma_50: 477.9, bb_upper: 480.1, bb_lower: 474.9 },
      { time: "11:30", close: 476.9, sma_20: 476.8, sma_50: 477.1, bb_upper: 479.4, bb_lower: 474.2 },
      { time: "13:00", close: 476.1, sma_20: 476.2, sma_50: 476.6, bb_upper: 478.8, bb_lower: 473.6 },
      { time: "14:30", close: 475.61, sma_20: 475.86, sma_50: 476.20, bb_upper: 478.4, bb_lower: 473.3 }
    ],
    attribution: {
      category: "MACRO_DOMINATED",
      drivers: ["Cross-market lead-lag pair TCS.NS exerts negative headwind on MSFT."],
      headline: "Order book accumulation and dynamic liquidity positioning confirmed on MSFT."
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
    setHoveredCandleIdx(null);
  };

  const switchMarket = (market: "INDIA" | "US") => {
    setActiveMarket(market);
    const nextTicker = market === "INDIA" ? "RELIANCE.NS" : "NVDA";
    setTicker(nextTicker);
    setSimResult(null);
    setSimError(null);
    setHoveredCandleIdx(null);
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

  const executeTrade = async (action: "BUY" | "SELL", overrideTicker?: string, overrideQty?: number, overridePrice?: number) => {
    const targetTicker = overrideTicker || ticker;
    const targetQty = overrideQty || orderQuantity;
    const targetPrice = overridePrice || marketData?.current_price;
    if (!targetPrice) return;

    setOrderSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/paper/order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker: targetTicker,
          action,
          quantity: targetQty,
          current_price: targetPrice,
        }),
      });
      if (res.ok) {
        const fill = await res.json();
        setBracketAlert(
          `✓ ${action} FILLED: ${targetQty} ${targetTicker} @ ${fill.executed_price} | SL: ${fill.stop_loss} | TP: ${fill.take_profit}`
        );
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

  // Smart Position Sizing Helper
  const applyCapitalPreset = (pctOfVault: number) => {
    const isInr = ticker.endsWith(".NS") || ticker.endsWith(".BO");
    const availableCash = isInr ? Number(portfolio?.inr_cash || 100000) : Number(portfolio?.usd_cash || 10000);
    const price = Number(marketData?.current_price || 100);
    const budget = availableCash * pctOfVault;
    const computedShares = Math.max(1, Math.floor(budget / price));
    setOrderQuantity(computedShares);
  };

  const copyHashToClipboard = (id: number, hashText: string) => {
    navigator.clipboard?.writeText(hashText);
    setCopiedHashId(id);
    setTimeout(() => setCopiedHashId(null), 2000);
  };

  // Interactive Bollinger + Bracket Overlay Chart with Hover Crosshair Scrubber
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
    const height = 180;

    const getX = (i: number) => (i / Math.max(candles.length - 1, 1)) * width;
    const getY = (val: number) => height - ((val - min) / range) * (height - 28) - 14;

    const pricePoints = candles.map((c: any, i: number) => `${getX(i)},${getY(Number(c.close))}`).join(" ");
    const smaPoints = candles.map((c: any, i: number) => `${getX(i)},${getY(Number(c.sma_20 || c.close))}`).join(" ");
    const upperPoints = candles.map((c: any, i: number) => `${getX(i)},${getY(Number(c.bb_upper || c.close * 1.01))}`).join(" ");
    const lowerPoints = candles.map((c: any, i: number) => `${getX(i)},${getY(Number(c.bb_lower || c.close * 0.99))}`).join(" ");

    // Shaded area between upper and lower Bollinger bands
    const upperCoords = candles.map((c: any, i: number) => `${getX(i)},${getY(Number(c.bb_upper || c.close * 1.01))}`);
    const lowerCoordsReversed = [...candles].reverse().map((c: any, revI: number) => {
      const origI = candles.length - 1 - revI;
      return `${getX(origI)},${getY(Number(c.bb_lower || c.close * 0.99))}`;
    });
    const bandPolygon = [...upperCoords, ...lowerCoordsReversed].join(" ");

    const slY = getY(activeSL);
    const tpY = getY(activeTP);
    const sym = marketData.currency_symbol || "₹";

    const hoveredCandle = hoveredCandleIdx !== null ? candles[hoveredCandleIdx] : null;

    return (
      <div className="w-full bg-slate-950 rounded-2xl p-5 text-white shadow-md border border-slate-800 flex flex-col justify-between relative">
        <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
          <div className="flex items-center space-x-2">
            <span className="text-xs font-bold text-slate-200 tracking-wide">Bollinger Envelope & Bracket Telemetry ({ticker})</span>
            {wsConnected && (
              <span className="flex items-center space-x-1 text-[10px] text-emerald-400 font-extrabold uppercase bg-emerald-950/80 px-2 py-0.5 rounded-full border border-emerald-700/70">
                <Radio className="w-2.5 h-2.5 animate-pulse" />
                <span>1S WS LIVE</span>
              </span>
            )}
          </div>
          <div className="flex items-center space-x-3 text-[10px] font-bold">
            <span className="text-emerald-400">● Spot: {sym}{Number(marketData.current_price).toFixed(2)}</span>
            <span className="text-amber-400">-- 20-SMA</span>
            <span className="text-sky-400">▤ Bollinger ±2σ</span>
          </div>
        </div>

        {/* Interactive Hover Inspector HUD */}
        <div className="h-6 mb-1 flex items-center justify-between text-[11px] font-mono bg-slate-900/90 px-3 rounded-lg border border-slate-800/80">
          {hoveredCandle ? (
            <>
              <span className="text-slate-400">Bar: <strong className="text-white">{hoveredCandle.time}</strong></span>
              <span className="text-emerald-400">Close: <strong>{sym}{Number(hoveredCandle.close).toFixed(2)}</strong></span>
              <span className="text-amber-300">SMA20: <strong>{sym}{Number(hoveredCandle.sma_20 || hoveredCandle.close).toFixed(2)}</strong></span>
              <span className="text-sky-300">BB: [{sym}{Number(hoveredCandle.bb_lower || 0).toFixed(1)} – {sym}{Number(hoveredCandle.bb_upper || 0).toFixed(1)}]</span>
            </>
          ) : (
            <span className="text-slate-500 text-[10px]">Hover across chart tape to inspect bar-by-bar Bollinger & SMA telemetry</span>
          )}
        </div>

        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-40 overflow-visible cursor-crosshair"
          onMouseLeave={() => setHoveredCandleIdx(null)}
        >
          {/* Shaded Bollinger Channel */}
          <polygon points={bandPolygon} fill="rgba(56, 189, 248, 0.08)" />

          {/* Take-Profit Line */}
          <line x1="0" y1={tpY} x2={width} y2={tpY} stroke="#10b981" strokeWidth="1" strokeDasharray="4 4" opacity="0.8" />
          <text x={width - 4} y={tpY - 4} fill="#34d399" fontSize="9" fontWeight="bold" textAnchor="end">
            TP: {sym}{activeTP.toFixed(2)}
          </text>

          {/* Stop-Loss Line */}
          <line x1="0" y1={slY} x2={width} y2={slY} stroke="#f43f5e" strokeWidth="1" strokeDasharray="4 4" opacity="0.8" />
          <text x={width - 4} y={slY + 10} fill="#fb7185" fontSize="9" fontWeight="bold" textAnchor="end">
            SL: {sym}{activeSL.toFixed(2)}
          </text>

          {/* Bollinger Upper & Lower Bands */}
          <polyline fill="none" stroke="#38bdf8" strokeWidth="1.2" strokeDasharray="2 3" opacity="0.7" points={upperPoints} />
          <polyline fill="none" stroke="#38bdf8" strokeWidth="1.2" strokeDasharray="2 3" opacity="0.7" points={lowerPoints} />

          {/* 20-SMA Baseline */}
          <polyline fill="none" stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="5 3" opacity="0.9" points={smaPoints} />

          {/* Spot Price Curve */}
          <polyline fill="none" stroke="#10b981" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" points={pricePoints} />

          {/* Active Crosshair */}
          {hoveredCandleIdx !== null && (
            <g>
              <line
                x1={getX(hoveredCandleIdx)}
                y1="0"
                x2={getX(hoveredCandleIdx)}
                y2={height}
                stroke="#94a3b8"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={getX(hoveredCandleIdx)}
                cy={getY(Number(candles[hoveredCandleIdx].close))}
                r="4.5"
                fill="#10b981"
                stroke="#ffffff"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* Invisible Interactive Hover Hit-Slices */}
          {candles.map((_: any, i: number) => {
            const sliceWidth = width / Math.max(candles.length, 1);
            return (
              <rect
                key={i}
                x={Math.max(0, getX(i) - sliceWidth / 2)}
                y="0"
                width={sliceWidth}
                height={height}
                fill="transparent"
                onMouseEnter={() => setHoveredCandleIdx(i)}
              />
            );
          })}
        </svg>
      </div>
    );
  };

  // Interactive 5-Axis Agent Consensus Radar Chart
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
      <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 flex flex-col items-center justify-center h-full">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
          Agent Factor Radar (0–100)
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
          Initializing Institutional Trading Terminal...
        </div>
      </div>
    );
  }

  // Order ticket live cost & risk preview calculations
  const sym = marketData.currency_symbol || (ticker.endsWith(".NS") ? "₹" : "$");
  const liveSpot = Number(marketData.current_price || 0);
  const estOrderValue = liveSpot * orderQuantity;
  const estFee = estOrderValue * 0.0003;
  const slPct = simResult?.volatility_profile?.dynamic_sl_pct || 2.5;
  const estMaxRisk = estOrderValue * (slPct / 100);

  return (
    <div className="min-h-screen bg-slate-100/70 text-slate-900 font-sans antialiased pb-16">
      {/* Top Institutional Status Bar */}
      <div className="bg-slate-950 text-slate-300 text-[11px] font-mono py-1.5 px-6 border-b border-slate-800 flex items-center justify-between overflow-x-auto">
        <div className="flex items-center space-x-5 shrink-0">
          <span className="flex items-center space-x-1.5 text-emerald-400 font-bold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>ENGINE: ONLINE</span>
          </span>
          <span>RISK CAP: <strong className="text-white">5.0%</strong></span>
          <span>CONFIDENCE FLOOR: <strong className="text-white">70.0%</strong></span>
          <span>GOVERNANCE: <strong className="text-sky-400">SHA-256 VERIFIED</strong></span>
        </div>
        <div className="flex items-center space-x-4 shrink-0">
          <span>INR VAULT: <strong className="text-white">₹{Number(portfolio?.inr_cash || 100000).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
          <span>USD VAULT: <strong className="text-white">${Number(portfolio?.usd_cash || 10000).toLocaleString("en-US", { minimumFractionDigits: 2 })}</strong></span>
        </div>
      </div>

      {/* Main Sticky Header */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="bg-slate-900 text-white p-2 rounded-xl font-bold flex items-center justify-center shadow-xs">
              <Activity className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h1 className="font-extrabold text-slate-900 text-base tracking-tight leading-tight">Autonomous Trading Desk</h1>
              <p className="text-[11px] text-slate-500 font-medium">Neuro-Symbolic Consensus · Cryptographic Governance Terminal</p>
            </div>
          </div>

          {/* Workspace Mode Switcher */}
          <div className="hidden lg:flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            {[
              { id: "ALL", label: "All Panels" },
              { id: "CHARTS", label: "Market & Charts" },
              { id: "DEBATE", label: "Agent Debate" },
              { id: "GOVERNANCE", label: "Audit & Vaults" }
            ].map((tab) => (
              <button
                key={tab.id}
                suppressHydrationWarning
                onClick={() => setWorkspaceView(tab.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  workspaceView === tab.id
                    ? "bg-white text-slate-900 shadow-xs border border-slate-200/80"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Market Jurisdiction Switcher */}
          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              suppressHydrationWarning
              onClick={() => switchMarket("INDIA")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeMarket === "INDIA"
                  ? "bg-white text-blue-700 shadow-xs border border-slate-200/80"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              🇮🇳 NSE
            </button>
            <button
              suppressHydrationWarning
              onClick={() => switchMarket("US")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeMarket === "US"
                  ? "bg-white text-blue-700 shadow-xs border border-slate-200/80"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              🇺🇸 US
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 pt-6 space-y-6">
        {/* Watchlist & Search Command Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Layers className="w-3.5 h-3.5" /> Watchlist:
            </span>
            {presets[activeMarket].map((symItem) => (
              <button
                key={symItem}
                suppressHydrationWarning
                onClick={() => handleSelectTicker(symItem)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  ticker === symItem
                    ? "bg-blue-600 text-white shadow-xs"
                    : "bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200/80"
                }`}
              >
                {symItem}
              </button>
            ))}

            <form onSubmit={handleCustomSearch} className="flex items-center ml-2">
              <div className="relative flex items-center">
                <input
                  suppressHydrationWarning
                  type="text"
                  placeholder="Custom Ticker..."
                  value={customTicker}
                  onChange={(e) => setCustomTicker(e.target.value)}
                  className="w-36 px-3 py-1.5 pl-7 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 font-semibold"
                />
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 pointer-events-none" />
              </div>
              <button
                suppressHydrationWarning
                type="submit"
                className="ml-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg border border-slate-200 transition-colors"
              >
                Load
              </button>
            </form>
          </div>

          <button
            suppressHydrationWarning
            onClick={runSimulation}
            disabled={simulating || loading}
            className="flex items-center space-x-2 bg-slate-900 hover:bg-blue-600 text-white px-5 py-2.5 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer shadow-xs"
          >
            <RefreshCcw className={`w-3.5 h-3.5 ${simulating ? "animate-spin" : ""}`} />
            <span>{simulating ? `Running Multi-Agent Audit...` : `Run Consensus (${ticker})`}</span>
          </button>
        </div>

        {/* Notifications */}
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
          <div className="bg-emerald-950 border border-emerald-700 text-emerald-100 text-xs font-bold p-4 rounded-2xl flex items-center justify-between shadow-sm">
            <span>{bracketAlert}</span>
            <button onClick={() => setBracketAlert(null)} className="text-emerald-400 hover:text-white underline ml-4">
              Dismiss
            </button>
          </div>
        )}

        {/* Primary Market KPI Strip */}
        {(workspaceView === "ALL" || workspaceView === "CHARTS") && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Spot Price</span>
                  {wsConnected && <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />}
                </div>
                <div className="flex items-baseline space-x-2 mt-2">
                  <span className="text-2xl font-black text-slate-900">
                    {sym}{liveSpot.toFixed(2)}
                  </span>
                  <span className={`text-xs font-bold flex items-center ${marketData.change_pct >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                    {marketData.change_pct >= 0 ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                    {Math.abs(marketData.change_pct).toFixed(2)}%
                  </span>
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">RSI (14-Period)</span>
                <div className="text-2xl font-black text-slate-900 mt-2">{Number(marketData.rsi).toFixed(1)}</div>
                <span className={`text-[11px] font-bold ${marketData.rsi > 70 ? "text-rose-600" : marketData.rsi < 35 ? "text-amber-600" : "text-slate-400"}`}>
                  {marketData.rsi > 70 ? "Overbought (>70)" : marketData.rsi < 35 ? "Near Oversold" : "Neutral Regime"}
                </span>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">20-Day SMA</span>
                <div className="text-2xl font-black text-slate-900 mt-2">
                  {sym}{Number(marketData.sma_20).toFixed(2)}
                </div>
                <span className="text-[11px] font-semibold text-slate-400">Short-Term Baseline</span>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">50-Day SMA</span>
                <div className="text-2xl font-black text-slate-900 mt-2">
                  {sym}{Number(marketData.sma_50).toFixed(2)}
                </div>
                <span className="text-[11px] font-semibold text-slate-400">Medium-Term Baseline</span>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col justify-between">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">P/E Valuation</span>
                <div className="text-2xl font-black text-slate-900 mt-2">
                  {marketData.pe_ratio > 0 ? `${Number(marketData.pe_ratio).toFixed(1)}x` : "N/A"}
                </div>
                <span className="text-[11px] font-semibold text-slate-400">Earnings Multiple</span>
              </div>
            </div>

            {/* Chart 1 + Contagion Attribution */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {renderBollingerBracketChart()}

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-3 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center space-x-2">
                      <Globe2 className="w-4 h-4 text-blue-600" />
                      <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                        Cross-Market Contagion & Catalyst: {marketData.ticker}
                      </h2>
                    </div>
                    <span className="bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-extrabold px-2.5 py-0.5 rounded-full uppercase">
                      {marketData.attribution?.category || "DOMESTIC_MACRO"}
                    </span>
                  </div>
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 text-xs text-slate-700 mb-2.5">
                    <span className="font-extrabold text-slate-500 uppercase text-[10px] block mb-1">US ↔ NSE Lead-Lag Driver</span>
                    {simResult?.contagion?.summary || marketData.attribution?.drivers?.[0] || "Asset movement driven by institutional volume buildup."}
                  </div>
                </div>
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200/70 text-xs text-slate-800 italic">
                  <span className="font-extrabold text-slate-500 uppercase text-[10px] block mb-1 not-italic">Top Corporate Catalyst</span>
                  "{marketData.attribution?.headline || "Steady institutional order flow recorded."}"
                </div>
              </div>
            </div>
          </>
        )}

        {/* Active Holdings & Real-Time Unrealized PnL with One-Click Flatten */}
        {(workspaceView === "ALL" || workspaceView === "CHARTS" || workspaceView === "GOVERNANCE") && positions.length > 0 && (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <TrendingUp className="w-5 h-5 text-emerald-600" />
                <h3 className="font-bold text-sm text-slate-900">Active Holdings & Real-Time Unrealized PnL</h3>
              </div>
              <span className="text-xs text-slate-400 font-medium">Armed with automated SL / TP bracket execution</span>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                  <tr>
                    <th className="px-4 py-3">Asset</th>
                    <th className="px-4 py-3">Shares</th>
                    <th className="px-4 py-3">Avg Cost</th>
                    <th className="px-4 py-3">Live Spot</th>
                    <th className="px-4 py-3">Market Value</th>
                    <th className="px-4 py-3">Unrealized PnL</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {positions.map((p) => {
                    const posLivePrice = (p.ticker === marketData.ticker) ? liveSpot : p.avg_price;
                    const invested = p.quantity * p.avg_price;
                    const currentVal = p.quantity * posLivePrice;
                    const pnl = currentVal - invested;
                    const pnlPct = invested > 0 ? (pnl / invested) * 100 : 0;

                    return (
                      <tr key={p.ticker} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3 font-extrabold text-slate-900">{p.ticker}</td>
                        <td className="px-4 py-3 font-semibold text-slate-700">{p.quantity}</td>
                        <td className="px-4 py-3 text-slate-600">{p.currency_symbol}{p.avg_price.toFixed(2)}</td>
                        <td className="px-4 py-3 font-bold text-slate-900">{p.currency_symbol}{posLivePrice.toFixed(2)}</td>
                        <td className="px-4 py-3 font-bold text-slate-900">{p.currency_symbol}{currentVal.toFixed(2)}</td>
                        <td className="px-4 py-3 font-bold">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-black ${
                            pnl >= 0 ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"
                          }`}>
                            {pnl >= 0 ? "+" : ""}{p.currency_symbol}{pnl.toFixed(2)} ({pnlPct >= 0 ? "+" : ""}{pnlPct.toFixed(2)}%)
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            suppressHydrationWarning
                            disabled={orderSubmitting}
                            onClick={() => executeTrade("SELL", p.ticker, p.quantity, posLivePrice)}
                            className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[11px] font-bold transition-all cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Flatten</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Consensus, Radar Chart, Multi-Agent Debate & Interactive Order Ticket */}
        {(workspaceView === "ALL" || workspaceView === "DEBATE") && simResult && (
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div>
                <h3 className="font-extrabold text-base text-slate-900">Consensus & Deterministic Risk Audit ({simResult.ticker})</h3>
                <p className="text-xs text-slate-400">
                  SHA-256 Governance Hash: <span className="font-mono text-slate-600">{simResult.crypto_audit?.record_hash?.slice(0, 28)}...</span>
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

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/60 text-center">
                <span className="text-[11px] font-bold uppercase text-slate-400">Audited Decision</span>
                <div className={`mt-1 font-black text-2xl tracking-wide ${
                  simResult.final_action === "BUY" ? "text-emerald-600" : simResult.final_action === "SELL" ? "text-rose-600" : "text-amber-600"
                }`}>
                  {simResult.final_action}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/60 text-center">
                <span className="text-[11px] font-bold uppercase text-slate-400">Consensus Confidence</span>
                <div className="mt-1 font-black text-2xl text-slate-800">
                  {(Number(simResult.confidence_score) * 100).toFixed(1)}%
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/60 text-center">
                <span className="text-[11px] font-bold uppercase text-slate-400">Allocated Capital</span>
                <div className="mt-1 font-black text-2xl text-slate-800">
                  {(Number(simResult.final_allocation_pct) * 100).toFixed(1)}%
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/60 text-center">
                <span className="text-[11px] font-bold uppercase text-slate-400">Adaptive Stop Buffer</span>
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
                            <span className="text-xs font-extrabold text-slate-900">{turn.agent}</span>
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

                          <div className="bg-white p-2.5 rounded-lg border border-slate-200/70 mb-2">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-blue-700 block mb-0.5">
                              Technical Aspect
                            </span>
                            <p className="text-[10px] text-slate-700 font-mono leading-relaxed">
                              {turn.technical_view}
                            </p>
                          </div>

                          <div className="bg-white p-2.5 rounded-lg border border-slate-200/70">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-700 block mb-0.5">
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

            {/* Interactive Paper Execution Ticket with Smart Sizing Calculator */}
            <div className="bg-slate-950 text-white p-5 rounded-2xl border border-slate-800 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-blue-400 flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5" /> Interactive Paper Execution Ticket ({ticker})
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Arms automated ±{slPct}% Stop-Loss and +{(slPct * 1.5).toFixed(2)}% Take-Profit brackets upon fill.
                  </p>
                </div>

                {/* Quick Capital Allocation Pills */}
                <div className="flex items-center space-x-1.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400 mr-1">Auto-Size:</span>
                  {[
                    { label: "2.5% Vault", pct: 0.025 },
                    { label: "5% Risk Cap", pct: 0.05 },
                    { label: "10% Vault", pct: 0.10 }
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      suppressHydrationWarning
                      onClick={() => applyCapitalPreset(preset.pct)}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold border border-slate-700 transition-colors cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-800/80">
                {/* Live Pre-Trade Cost & Risk Preview */}
                <div className="flex flex-wrap items-center gap-5 text-xs font-mono">
                  <div>
                    <span className="text-slate-500 block text-[10px]">EST. EXPOSURE</span>
                    <span className="font-bold text-white">{sym}{estOrderValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">BROKERAGE (3 BPS)</span>
                    <span className="font-bold text-slate-300">{sym}{estFee.toFixed(2)}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">MAX BRACKET RISK (-{slPct}%)</span>
                    <span className="font-bold text-rose-400">-{sym}{estMaxRisk.toFixed(2)}</span>
                  </div>
                </div>

                <div className="flex items-center space-x-3">
                  <div className="flex bg-slate-900 p-1 rounded-xl border border-slate-800">
                    <button
                      type="button"
                      suppressHydrationWarning
                      onClick={() => setSelectedAction("BUY")}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        selectedAction === "BUY" ? "bg-emerald-600 text-white shadow-xs" : "text-slate-400 hover:text-white"
                      }`}
                    >
                      BUY
                    </button>
                    <button
                      type="button"
                      suppressHydrationWarning
                      onClick={() => setSelectedAction("SELL")}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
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
                    className="w-20 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs font-bold text-center"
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
                    {orderSubmitting ? "Routing..." : `Execute ${selectedAction}`}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Governance, Counterfactual Shadow Portfolio & Order Book */}
        {(workspaceView === "ALL" || workspaceView === "GOVERNANCE") && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Counterfactual Shadow Regret Engine */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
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
                      <div key={s.id} className="bg-slate-50 p-3 rounded-xl border border-slate-200/70 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-slate-800">{s.ticker}</span>
                          <span className="text-slate-500 ml-2 text-[11px]">{s.reason}</span>
                        </div>
                        <span className={`font-bold px-2.5 py-0.5 rounded-md text-[11px] ${
                          s.alpha_saved >= 0 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
                        }`}>
                          {s.alpha_saved >= 0 ? `Saved ${s.currency_symbol}${s.alpha_saved.toFixed(2)}` : `Missed ${s.currency_symbol}${Math.abs(s.alpha_saved).toFixed(2)}`}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-xs text-slate-500 text-center">
                    No blocked trades yet. When the Risk Gatekeeper vetoes a trade, its counterfactual outcome tracks here automatically.
                  </div>
                )}
              </div>

              {/* Cryptographic SHA-256 Audit Chain with Copy-to-Clipboard */}
              <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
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
                      <div key={a.id} className="bg-slate-950 text-slate-200 p-3 rounded-xl text-[11px] font-mono space-y-1 border border-slate-800">
                        <div className="flex justify-between items-center">
                          <span className="text-emerald-400 font-bold">#{a.id} {a.ticker} → {a.final} ({a.reason})</span>
                          <button
                            suppressHydrationWarning
                            onClick={() => copyHashToClipboard(a.id, a.record_hash)}
                            className="inline-flex items-center space-x-1 text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded transition-colors cursor-pointer"
                          >
                            {copiedHashId === a.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedHashId === a.id ? "Copied" : "Copy Hash"}</span>
                          </button>
                        </div>
                        <div className="flex justify-between text-[10px] text-slate-400">
                          <span className="text-sky-400 truncate">SHA-256: {a.record_hash}</span>
                          <span>Prev: {a.prev_hash}</span>
                        </div>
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
            <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Wallet className="w-5 h-5 text-blue-600" />
                  <h3 className="font-bold text-sm text-slate-900">Paper Trading Cash Vaults & Execution Ledger</h3>
                </div>
                <span className="text-xs text-slate-400 font-medium">Total Orders Logged: {portfolio?.total_trades || 0}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/70">
                  <span className="text-xs font-bold text-slate-400">🇮🇳 Indian Cash Vault (NSE)</span>
                  <p className="text-2xl font-black text-slate-900 mt-1">₹{Number(portfolio?.inr_cash || 100000).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</p>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/70">
                  <span className="text-xs font-bold text-slate-400">🇺🇸 US Cash Vault (USD)</span>
                  <p className="text-2xl font-black text-slate-900 mt-1">${Number(portfolio?.usd_cash || 10000).toLocaleString("en-US", { minimumFractionDigits: 2 })}</p>
                </div>
              </div>

              {portfolio?.recent_orders && portfolio.recent_orders.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center space-x-2">
                    <Clock className="w-4 h-4 text-slate-500" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Executed Order Book & Bracket Stops</h4>
                  </div>
                  <div className="border border-slate-200 rounded-xl overflow-x-auto">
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
                          <tr key={o.id} className="hover:bg-slate-50/70">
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
          </>
        )}
      </main>
    </div>
  );
}