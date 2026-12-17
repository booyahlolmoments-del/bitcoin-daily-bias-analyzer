// engine.js — Flexible Multi-Timeframe SMC/ICT Bias Engine (BTC & GOLD)

const BiasEngine = (() => {
  // Binance Public API: BTCUSDT এবং Gold-এর জন্য PAXGUSDT (1:1 Gold Spot Proxy, 24/7, CORS-free)
  const SYMBOL_MAP = {
    BTC: { apiSymbol: "BTCUSDT", label: "BTCUSDT (Bitcoin)", decimals: 1, mode: "LIQUIDITY_FIRST" },
    GOLD: { apiSymbol: "PAXGUSDT", label: "XAUUSD (Gold · PAXG Live)", decimals: 2, mode: "POI_FIRST" }
  };

  async function fetchCandles(apiSymbol, interval, limit = 60) {
    const url = `https://api.binance.com/api/v3/klines?symbol=${apiSymbol}&interval=${interval}&limit=${limit}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`API Error (${interval}): ${res.status}`);
    const data = await res.json();
    return data.map(c => ({
      time: c[0],
      open: parseFloat(c[1]),
      high: parseFloat(c[2]),
      low: parseFloat(c[3]),
      close: parseFloat(c[4]),
      volume: parseFloat(c[5])
    }));
  }

  // 3-Candle Swing High & Swing Low শনাক্তকরণ
  function findSwings(candles) {
    const highs = [];
    const lows = [];
    for (let i = 1; i < candles.length - 1; i++) {
      if (candles[i].high > candles[i - 1].high && candles[i].high > candles[i + 1].high) {
        highs.push({ index: i, price: candles[i].high });
      }
      if (candles[i].low < candles[i - 1].low && candles[i].low < candles[i + 1].low) {
        lows.push({ index: i, price: candles[i].low });
      }
    }
    return { highs, lows };
  }

  // পিলার ১: Daily Candle Bias (PDH/PDL Sweep বনাম Liquidity Run + OLHC/OHLC)
  function analyzeDailyBias(d1) {
    const prev = d1[d1.length - 3]; // 2 দিন আগে
    const yest = d1[d1.length - 2]; // গতকালের ক্লোজড ক্যান্ডেল
    const curr = d1[d1.length - 1]; // আজকের চলমান ক্যান্ডেল

    const pdh = yest.high;
    const pdl = yest.low;

    let score = 0;
    let status = "Neutral";
    let detail = "";

    // ১) আজকের ক্যান্ডেল যদি PDL সুইপ করে ওপরে থাকে -> Bullish Sweep
    if (curr.low < pdl && curr.close > pdl) {
      score = 25;
      status = "Bullish";
      detail = "আজ PDL সুইপ করে রিক্লেইম করেছে (PDH টার্গেট)";
    }
    // ২) আজকের ক্যান্ডেল যদি PDH সুইপ করে নিচে থাকে -> Bearish Sweep
    else if (curr.high > pdh && curr.close < pdh) {
      score = -25;
      status = "Bearish";
      detail = "আজ PDH সুইপ করে নিচে এসেছে (PDL টার্গেট)";
    }
    // ৩) গতকালের ক্যান্ডেল আগের দিনের লো সুইপ করে ওপরে ক্লোজ করেছিল -> Bullish
    else if (yest.low < prev.low && yest.close > prev.low) {
      score = 22;
      status = "Bullish";
      detail = "গতকাল PDL সুইপ হয়েছিল (বুলিশ রিভার্সাল)";
    }
    // ৪) গতকালের ক্যান্ডেল আগের দিনের হাই সুইপ করে নিচে ক্লোজ করেছিল -> Bearish
    else if (yest.high > prev.high && yest.close < prev.high) {
      score = -22;
      status = "Bearish";
      detail = "গতকাল PDH সুইপ হয়েছিল (বেয়ারিশ রিভার্সাল)";
    }
    // ৫) Liquidity Run (বডি ক্লোজ কন্টিনিউয়েশন)
    else if (yest.close > prev.high) {
      score = 20;
      status = "Bullish";
      detail = "ডেইলি হাই ব্রেক ও ক্লোজ (বুলিশ কন্টিনিউয়েশন)";
    } else if (yest.close < prev.low) {
      score = -20;
      status = "Bearish";
      detail = "ডেইলি লো ব্রেক ও ক্লোজ (বেয়ারিশ কন্টিনিউয়েশন)";
    }
    // ৬) ফ্লেক্সিবল ফলব্যাক: OLHC / OHLC ওপেনিং ডিরেকশন
    else {
      if (curr.close >= curr.open) {
        score = 12;
        status = "Bullish";
        detail = "ইনসাইড রেঞ্জ · আজকের ডেইলি ওপেনের ওপরে (OLHC)";
      } else {
        score = -12;
        status = "Bearish";
        detail = "ইনসাইড রেঞ্জ · আজকের ডেইলি ওপেনের নিচে (OHLC)";
      }
    }

    return { score, status, detail, pdh, pdl };
  }

  // পিলার ২: 4H & 1H Fractal Structure (MSS + ITH/ITL)
  function analyzeFractalStructure(h4, h1) {
    const h4Swings = findSwings(h4.slice(-30));
    const h1Swings = findSwings(h1.slice(-30));
    const lastPrice = h1[h1.length - 1].close;

    let score = 0;
    let h4Dir = 0;
    let h1Dir = 0;

    if (h4Swings.highs.length >= 2 && h4Swings.lows.length >= 2) {
      const lastH = h4Swings.highs[h4Swings.highs.length - 1].price;
      const prevH = h4Swings.highs[h4Swings.highs.length - 2].price;
      const lastL = h4Swings.lows[h4Swings.lows.length - 1].price;
      const prevL = h4Swings.lows[h4Swings.lows.length - 2].price;

      if (lastPrice > lastH || (lastH > prevH && lastL > prevL)) h4Dir = 1;
      else if (lastPrice < lastL || (lastH < prevH && lastL < prevL)) h4Dir = -1;
    }

    if (h1Swings.highs.length >= 2 && h1Swings.lows.length >= 2) {
      const lastH = h1Swings.highs[h1Swings.highs.length - 1].price;
      const lastL = h1Swings.lows[h1Swings.lows.length - 1].price;
      if (lastPrice > lastH) h1Dir = 1;
      else if (lastPrice < lastL) h1Dir = -1;
      else {
        const prevH = h1Swings.highs[h1Swings.highs.length - 2].price;
        h1Dir = lastH >= prevH ? 1 : -1;
      }
    }

    if (h4Dir === 1 && h1Dir === 1) {
      score = 25;
      return { score, status: "Bullish", detail: "4H ও 1H উভয়ই বুলিশ স্ট্রাকচারে অ্যালাইন্ড" };
    } else if (h4Dir === -1 && h1Dir === -1) {
      score = -25;
      return { score, status: "Bearish", detail: "4H ও 1H উভয়ই বেয়ারিশ স্ট্রাকচারে অ্যালাইন্ড" };
    } else if (h4Dir === 1) {
      score = 12;
      return { score, status: "Bullish", detail: "4H বুলিশ (1H-এ সাময়িক পুলব্যাক চলছে)" };
    } else if (h4Dir === -1) {
      score = -12;
      return { score, status: "Bearish", detail: "4H বেয়ারিশ (1H-এ সাময়িক পুলব্যাক চলছে)" };
    } else {
      score = h1Dir * 10;
      return {
        score,
        status: score > 0 ? "Bullish" : score < 0 ? "Bearish" : "Neutral",
        detail: "4H রেঞ্জিং · 1H শর্ট-টার্ম MSS অনুসরণ করছে"
      };
    }
  }

  // পিলার ৩: Dealing Range ও Premium / Discount (0.5 Equilibrium)
  function analyzeDealingRange(h4) {
    const recent = h4.slice(-24); // শেষ ৪ দিনের 4H রেঞ্জ
    const drHigh = Math.max(...recent.map(c => c.high));
    const drLow = Math.min(...recent.map(c => c.low));
    const eq = (drHigh + drLow) / 2;
    const price = recent[recent.length - 1].close;
    const posPct = ((price - drLow) / (drHigh - drLow)) * 100;

    let score = 0;
    let zone = "Equilibrium";
    let detail = "";

    if (posPct < 45) {
      score = 15;
      zone = `Discount (${posPct.toFixed(0)}%)`;
      detail = "0.5-এর নিচে (ডিসকাউন্ট জোন) — বাইয়ের জন্য উপযুক্ত";
    } else if (posPct > 55) {
      score = -15;
      zone = `Premium (${posPct.toFixed(0)}%)`;
      detail = "0.5-এর ওপরে (প্রিমিয়াম জোন) — সেলের জন্য উপযুক্ত";
    } else {
      score = price >= eq ? 5 : -5;
      zone = `Equilibrium (${posPct.toFixed(0)}%)`;
      detail = "ঠিক 0.5 ইকুইলিব্রিয়াম জোনের কাছে রয়েছে";
    }

    return { score, status: score >= 0 ? "Bullish" : "Bearish", detail, zone, drHigh, drLow, eq };
  }

  // পিলার ৪: POI (FVG) ও Liquidity Sweep (BTC ও Gold-এর জন্য আলাদা ওয়েট)
  function analyzePoiAndLiquidity(h1, assetMode) {
    const recent = h1.slice(-20);
    const price = recent[recent.length - 1].close;
    let bullFvg = false;
    let bearFvg = false;

    // 1H Fair Value Gap (FVG) চেক
    for (let i = 2; i < recent.length - 1; i++) {
      if (recent[i].low > recent[i - 2].high && price >= recent[i - 2].high && price <= recent[i].low * 1.003) {
        bullFvg = true;
      }
      if (recent[i].high < recent[i - 2].low && price <= recent[i - 2].low && price >= recent[i].high * 0.997) {
        bearFvg = true;
      }
    }

    // 1H রিসেন্ট সুইং লিকুইডিটি সুইপ চেক
    const last5 = recent.slice(-5);
    const prev15 = recent.slice(0, 15);
    const prevHigh = Math.max(...prev15.map(c => c.high));
    const prevLow = Math.min(...prev15.map(c => c.low));
    const currHigh = Math.max(...last5.map(c => c.high));
    const currLow = Math.min(...last5.map(c => c.low));

    const sweptLow = currLow < prevLow && price > prevLow;
    const sweptHigh = currHigh > prevHigh && price < prevHigh;

    let score = 0;
    let detail = "";

    // BTC: Liquidity-to-Liquidity বেশি গুরুত্ব পায় | GOLD: POI (FVG/OB) বেশি গুরুত্ব পায়
    const sweepWeight = assetMode === "LIQUIDITY_FIRST" ? 22 : 16;
    const poiWeight = assetMode === "POI_FIRST" ? 20 : 14;

    if (sweptLow) {
      score += sweepWeight;
      detail = "1H সেল-সাইড লিকুইডিটি সুইপ হয়েছে (বুলিশ রিঅ্যাকশন)";
    } else if (sweptHigh) {
      score -= sweepWeight;
      detail = "1H বাই-সাইড লিকুইডিটি সুইপ হয়েছে (বেয়ারিশ রিঅ্যাকশন)";
    } else if (bullFvg) {
      score += poiWeight;
      detail = "1H বুলিশ FVG/POI জোন থেকে সাপোর্ট নিচ্ছে";
    } else if (bearFvg) {
      score -= poiWeight;
      detail = "1H বেয়ারিশ FVG/POI জোন থেকে রিজেকশন নিচ্ছে";
    } else {
      // কাছাকাছি লিকুইডিটি ড্র
      const distHigh = Math.abs(prevHigh - price);
      const distLow = Math.abs(price - prevLow);
      score = distHigh < distLow ? 8 : -8;
      detail = distHigh < distLow ? "বাই-সাইড লিকুইডিটির দিকে এগোচ্ছে" : "সেল-সাইড লিকুইডিটির দিকে এগোচ্ছে";
    }

    return {
      score,
      status: score > 0 ? "Bullish" : score < 0 ? "Bearish" : "Neutral",
      detail,
      bsl: prevHigh,
      ssl: prevLow
    };
  }

  // পিলার ৫: Momentum / Displacement (Impulsive vs Slow Pullback)
  function analyzeMomentum(h1) {
    const closes = h1.map(c => c.close);
    const ema20 = closes.slice(-20).reduce((a, b) => a + b, 0) / 20;
    const last3 = h1.slice(-3);
    const bullBodies = last3.filter(c => c.close > c.open).length;
    const price = closes[closes.length - 1];

    let score = 0;
    let detail = "";

    if (price > ema20 && bullBodies >= 2) {
      score = 15;
      detail = "ইমপালসিভ বুলিশ ডিসপ্লেসমেন্ট (20 EMA-এর ওপরে)";
    } else if (price < ema20 && bullBodies <= 1) {
      score = -15;
      detail = "ইমপালসিভ বেয়ারিশ ডিসপ্লেসমেন্ট (20 EMA-এর নিচে)";
    } else if (price > ema20) {
      score = 7;
      detail = "বুলিশ মোমেন্টাম (হালকা স্লো পুলব্যাক)";
    } else {
      score = -7;
      detail = "বেয়ারিশ মোমেন্টাম (হালকা স্লো পুলব্যাক)";
    }

    return { score, status: score >= 0 ? "Bullish" : "Bearish", detail };
  }

  async function evaluateAsset(assetKey) {
    const cfg = SYMBOL_MAP[assetKey];
    const [d1, h4, h1] = await Promise.all([
      fetchCandles(cfg.apiSymbol, "1d", 15),
      fetchCandles(cfg.apiSymbol, "4h", 40),
      fetchCandles(cfg.apiSymbol, "1h", 40)
    ]);

    const currentPrice = h1[h1.length - 1].close;

    const p1 = analyzeDailyBias(d1);
    const p2 = analyzeFractalStructure(h4, h1);
    const p3 = analyzeDealingRange(h4);
    const p4 = analyzePoiAndLiquidity(h1, cfg.mode);
    const p5 = analyzeMomentum(h1);

    let totalScore = Math.max(-100, Math.min(100, p1.score + p2.score + p3.score + p4.score + p5.score));

    // ফ্লেক্সিবল ভার্ডিক্ট থ্রেশহোল্ড (যাতে সবসময় "No Bias" না দেখায়)
    let verdict = "CONSOLIDATION";
    let tone = "neutral";
    let reason = "মার্কেট রেঞ্জের মধ্যে আছে — ডিসকাউন্ট/প্রিমিয়াম সুইপের জন্য অপেক্ষা করুন।";
    let dolTarget = p1.pdh;

    if (totalScore >= 40) {
      verdict = "STRONG BULLISH BIAS";
      tone = "bull";
      reason = "হাই প্রোবাবিলিটি বাই — ডিসকাউন্ট বা 15m/1H পুলব্যাকে লং সেটআপ খুঁজুন।";
      dolTarget = Math.max(p1.pdh, p4.bsl);
    } else if (totalScore >= 12) {
      verdict = "LEAN BULLISH (FLEXIBLE)";
      tone = "bull";
      reason = "মৃদু বুলিশ বায়াস — শর্ট-টার্ম পুলব্যাক শেষে বাই-সাইড লিকুইডিটি টার্গেট।";
      dolTarget = p4.bsl > currentPrice ? p4.bsl : p1.pdh;
    } else if (totalScore <= -40) {
      verdict = "STRONG BEARISH BIAS";
      tone = "bear";
      reason = "হাই প্রোবাবিলিটি সেল — প্রিমিয়াম বা 15m/1H পুলব্যাকে শর্ট সেটআপ খুঁজুন।";
      dolTarget = Math.min(p1.pdl, p4.ssl);
    } else if (totalScore <= -12) {
      verdict = "LEAN BEARISH (FLEXIBLE)";
      tone = "bear";
      reason = "মৃদু বেয়ারিশ বায়াস — পুলব্যাক শেষে সেল-সাইড লিকুইডিটি টার্গেট।";
      dolTarget = p4.ssl < currentPrice ? p4.ssl : p1.pdl;
    } else {
      dolTarget = totalScore >= 0 ? p4.bsl : p4.ssl;
    }

    return {
      assetLabel: cfg.label,
      decimals: cfg.decimals,
      price: currentPrice,
      totalScore,
      verdict,
      tone,
      reason,
      dolTarget,
      pdh: p1.pdh,
      pdl: p1.pdl,
      zone: p3.zone,
      factors: [
        { name: "১. Daily Candle (PDH/PDL)", ...p1 },
        { name: "২. Fractal Structure (4H/1H MSS)", ...p2 },
        { name: "৩. Dealing Range (0.5 Eq)", ...p3 },
        { name: `৪. ${assetKey === "BTC" ? "Liquidity Sweep (BTC)" : "POI / FVG Reaction (Gold)"}`, ...p4 },
        { name: "৫. Displacement & Momentum", ...p5 }
      ]
    };
  }

  return { evaluateAsset };
})();
