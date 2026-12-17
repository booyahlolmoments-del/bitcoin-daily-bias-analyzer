// app.js — UI Controller for BTC & GOLD Bias Finder

let currentAsset = "BTC";

function selectAsset(asset) {
  currentAsset = asset;
  document.getElementById("btnBTC").classList.toggle("active", asset === "BTC");
  document.getElementById("btnGOLD").classList.toggle("active", asset === "GOLD");
  runAnalysis();
}

function fmt(num, dec) {
  return Number(num).toLocaleString("en-US", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec
  });
}

async function runAnalysis() {
  const biasTitle = document.getElementById("biasTitle");
  const biasReason = document.getElementById("biasReason");
  const biasBox = document.getElementById("biasBox");

  biasBox.className = "bias-box neutral";
  biasTitle.textContent = "স্ক্যানিং চলছে...";
  biasReason.textContent = `${currentAsset === "BTC" ? "Bitcoin" : "Gold"} এর 1D, 4H ও 1H ডেটা অ্যানালাইজ করা হচ্ছে...`;

  try {
    const res = await BiasEngine.evaluateAsset(currentAsset);

    document.getElementById("assetSubtitle").textContent = res.assetLabel;
    document.getElementById("livePrice").textContent = "$" + fmt(res.price, res.decimals);
    document.getElementById("scoreVal").textContent = (res.totalScore > 0 ? "+" : "") + res.totalScore;

    biasBox.className = `bias-box ${res.tone}`;
    biasTitle.textContent = res.verdict;
    biasReason.textContent = res.reason;

    // মিটার বার আপডেট (-100 থেকে +100 -> 0% থেকে 100%)
    const meterPct = Math.max(5, Math.min(95, (res.totalScore + 100) / 2));
    const meterFill = document.getElementById("meterFill");
    meterFill.style.width = `${meterPct}%`;
    meterFill.style.background =
      res.tone === "bull" ? "#22c55e" : res.tone === "bear" ? "#ef4444" : "#f59e0b";

    document.getElementById("dolTarget").textContent = "$" + fmt(res.dolTarget, res.decimals);
    document.getElementById("zoneVal").textContent = res.zone;
    document.getElementById("pdhVal").textContent = "$" + fmt(res.pdh, res.decimals);
    document.getElementById("pdlVal").textContent = "$" + fmt(res.pdl, res.decimals);

    // ৫টি পিলারের লিস্ট রেন্ডার
    const listEl = document.getElementById("factorsList");
    listEl.innerHTML = res.factors
      .map(f => {
        const cls = f.score > 0 ? "bull" : f.score < 0 ? "bear" : "neutral";
        const sign = f.score > 0 ? "+" : "";
        return `
          <div class="factor-item">
            <div>
              <div class="factor-name">${f.name}</div>
              <div class="factor-detail">${f.detail}</div>
            </div>
            <span class="badge ${cls}">${f.status} (${sign}${f.score})</span>
          </div>
        `;
      })
      .join("");

    const now = new Date();
    document.getElementById("lastUpdated").textContent =
      "সর্বশেষ আপডেট (IST): " + now.toLocaleTimeString("en-IN");
  } catch (err) {
    biasBox.className = "bias-box bear";
    biasTitle.textContent = "ডেটা লোড ব্যর্থ";
    biasReason.textContent = "ইন্টারনেট কানেকশন চেক করে আবার রিফ্রেশ করুন। (" + err.message + ")";
  }
}

// অ্যাপ ওপেন হলেই অটো রান হবে
window.addEventListener("DOMContentLoaded", () => {
  runAnalysis();
});
