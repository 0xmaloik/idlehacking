const STORAGE_KEY = "ihsim.inputs.v1";
const STORAGE_SHARED_COMBAT = "ihsim.shared.lastCombat.v1";

const el = {
  form: document.getElementById("calc"),
  status: document.getElementById("status"),
  reset: document.getElementById("reset"),
  copyLink: document.getElementById("copyLink"),

  inputs: {
    enemyLevel: document.getElementById("enemyLevel"),
    playerLevel: document.getElementById("playerLevel"),
    enemyDefense: document.getElementById("enemyDefense"),
    armorPen: document.getElementById("armorPen"),
    critChance: document.getElementById("critChance"),
    critDamage: document.getElementById("critDamage"),
  },
  errors: {
    enemyLevel: document.getElementById("err-enemyLevel"),
    playerLevel: document.getElementById("err-playerLevel"),
    enemyDefense: document.getElementById("err-enemyDefense"),
    armorPen: document.getElementById("err-armorPen"),
    critChance: document.getElementById("err-critChance"),
    critDamage: document.getElementById("err-critDamage"),
  },
  out: {
    dr: document.getElementById("out-dr"),
    drSub: document.getElementById("out-dr-sub"),
    drBar: document.getElementById("bar-dr"),

    final: document.getElementById("out-final"),
    finalSub: document.getElementById("out-final-sub"),

    h: document.getElementById("out-h"),
    i: document.getElementById("out-i"),
    j: document.getElementById("out-j"),
    k: document.getElementById("out-k"),
    l: document.getElementById("out-l"),
  },

  opt: {
    progress: document.getElementById("opt-progress"),
    baseline: document.getElementById("opt-baseline"),
    best: document.getElementById("opt-best"),
    change: document.getElementById("opt-change"),
    alloc: document.getElementById("opt-alloc"),
    statCC: document.getElementById("opt-stat-cc"),
    statCD: document.getElementById("opt-stat-cd"),
    statAP: document.getElementById("opt-stat-ap"),
    deltaCC: document.getElementById("opt-delta-cc"),
    deltaCD: document.getElementById("opt-delta-cd"),
    deltaAP: document.getElementById("opt-delta-ap"),
    stop: document.getElementById("opt-stop"),
    simulate: document.getElementById("opt-simulate"),
  },
};

let lastOkState = null;
let optRunToken = 0;
let optIsRunning = false;
let prefillNote = "";

const optState = {
  budgetPct: 0,
};

function clamp(x, min, max) {
  return Math.min(max, Math.max(min, x));
}

function isFiniteNumber(x) {
  return typeof x === "number" && Number.isFinite(x);
}

function parseLooseNumber(raw) {
  if (raw == null) return { ok: false, value: null };
  const s = String(raw).trim();
  if (!s) return { ok: false, value: null };

  // Extract the first number-like token from a forgiving input.
  // Examples:
  // - "x4.16" -> 4.16
  // - "46.98%" -> 46.98
  // - "1,670.2 (69.8%)" -> 1670.2
  const match = s.match(/[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/);
  if (!match) return { ok: false, value: null };

  const n = Number(match[0].replaceAll(",", ""));
  if (!Number.isFinite(n)) return { ok: false, value: null };
  return { ok: true, value: n };
}

function normalizePercentInput(raw, { allowFraction = true } = {}) {
  const parsed = parseLooseNumber(raw);
  if (!parsed.ok) return { ok: false, value: null, note: "" };
  const n = parsed.value;

  if (allowFraction && n >= 0 && n <= 1) {
    return { ok: true, value: n * 100, note: "interpreted as fraction" };
  }
  return { ok: true, value: n, note: "" };
}

function normalizeCritDamage(raw) {
  const parsed = parseLooseNumber(raw);
  if (!parsed.ok) return { ok: false, value: null, mode: "" };
  const n = parsed.value;

  // Heuristic:
  // - If user types x4.16 or 4.16, interpret as multiplier and convert to percent (416).
  // - If user types 416, interpret as percent.
  // Note: This is intentionally forgiving for copy/paste from the game UI.
  if (n >= 0 && n <= 25) {
    return { ok: true, value: n * 100, mode: "multiplier" };
  }
  return { ok: true, value: n, mode: "percent" };
}

function fmtNumber(x, { digits = 2 } = {}) {
  if (!isFiniteNumber(x)) return "--";
  return x.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtPercent01(x, { digits = 2 } = {}) {
  if (!isFiniteNumber(x)) return "--%";
  return `${(x * 100).toFixed(digits)}%`;
}

function fmtSignedPercent(x, { digits = 2 } = {}) {
  if (!isFiniteNumber(x)) return "--%";
  const v = x * 100;
  const sign = v > 0 ? "+" : "";
  return `${sign}${v.toFixed(digits)}%`;
}

function fmtCritDamage(critDamagePercent) {
  if (!isFiniteNumber(critDamagePercent)) return "--";
  return `x${fmtNumber(critDamagePercent / 100, { digits: 4 })}`;
}

function fmtArrowDelta(delta) {
  if (!isFiniteNumber(delta) || Math.abs(delta) < 1e-12) return "";
  return delta > 0 ? "\u25B2" : "\u25BC"; // ▲ ▼
}

function setDeltaNode(node, delta, suffix = "") {
  if (!node) return;
  node.classList.remove("text-emerald-300", "text-rose-300", "text-slate-400");
  if (!isFiniteNumber(delta) || Math.abs(delta) < 1e-12) {
    node.classList.add("text-slate-400");
    node.textContent = "no change";
    return;
  }
  const arrow = fmtArrowDelta(delta);
  const color = delta > 0 ? "text-emerald-300" : "text-rose-300";
  node.classList.add(color);
  node.textContent = `${arrow} ${fmtSignedPercent(delta, { digits: 2 })}${suffix}`;
}

function setDeltaNodeSmart(node, { base, next, kind }) {
  if (!node) return;
  const abs = next - base;
  node.classList.remove("text-emerald-300", "text-rose-300", "text-slate-400");

  if (!isFiniteNumber(abs) || Math.abs(abs) < 1e-12) {
    node.classList.add("text-slate-400");
    node.textContent = "no change";
    return;
  }

  const arrow = abs > 0 ? "\u25B2" : "\u25BC";
  node.classList.add(abs > 0 ? "text-emerald-300" : "text-rose-300");

  // Prefer relative deltas, but fall back to absolute when baseline is 0.
  if (base > 0) {
    node.textContent = `${arrow} ${fmtSignedPercent(abs / base, { digits: 2 })}`;
    return;
  }

  const sign = abs > 0 ? "+" : "";
  if (kind === "cc") {
    node.textContent = `${arrow} ${sign}${abs.toFixed(2)}%`;
  } else if (kind === "cd") {
    node.textContent = `${arrow} ${sign}${fmtNumber(abs / 100, { digits: 4 })}x`;
  } else if (kind === "ap") {
    node.textContent = `${arrow} ${sign}${fmtNumber(abs, { digits: 2 })}`;
  } else {
    node.textContent = `${arrow} ${sign}${fmtNumber(abs, { digits: 2 })}`;
  }
}

function readInputsRaw() {
  return Object.fromEntries(
    Object.entries(el.inputs).map(([k, node]) => [k, node.value])
  );
}

function writeInputsRaw(obj) {
  for (const [k, v] of Object.entries(obj)) {
    if (el.inputs[k]) el.inputs[k].value = v ?? "";
  }
}

function saveToStorage(rawInputs) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rawInputs));
  } catch {
    // ignore
  }
}

function loadFromStorage() {
  try {
    const s = localStorage.getItem(STORAGE_KEY);
    if (!s) return null;
    const obj = JSON.parse(s);
    if (!obj || typeof obj !== "object") return null;
    return obj;
  } catch {
    return null;
  }
}

function loadSharedCombat() {
  try {
    const s = localStorage.getItem(STORAGE_SHARED_COMBAT);
    if (!s) return null;
    const obj = JSON.parse(s);
    if (!obj || typeof obj !== "object") return null;
    return obj;
  } catch {
    return null;
  }
}

function applyPrefillFromCombat() {
  prefillNote = "";
  const shared = loadSharedCombat();
  if (!shared) return;

  const enemyDef = shared?.enemy?.def;
  const enemyName = shared?.enemy?.name;
  const enemyLevel = shared?.levels?.enemyLevel;
  const playerLevel = shared?.levels?.playerLevel;

  const filled = [];

  if (!String(el.inputs.enemyDefense.value || "").trim() && Number.isFinite(enemyDef)) {
    el.inputs.enemyDefense.value = String(enemyDef);
    filled.push("enemy DEF");
  }

  if (!String(el.inputs.enemyLevel.value || "").trim() && Number.isFinite(enemyLevel)) {
    el.inputs.enemyLevel.value = String(enemyLevel);
    filled.push("enemy level");
  }

  if (!String(el.inputs.playerLevel.value || "").trim() && Number.isFinite(playerLevel)) {
    el.inputs.playerLevel.value = String(playerLevel);
    filled.push("player level");
  }

  if (filled.length) {
    const namePart = enemyName ? ` (${enemyName})` : "";
    prefillNote = `Prefilled from Combat Log${namePart}: ${filled.join(", ")}.`;
  }
}

function clearErrors() {
  for (const node of Object.values(el.errors)) {
    if (node) node.textContent = "";
  }
}

function setError(key, msg) {
  if (!el.errors[key]) return;
  el.errors[key].textContent = msg;
}

function buildUrlFromInputs(rawInputs) {
  const url = new URL(window.location.href);
  const p = url.searchParams;
  const map = {
    enemyLevel: "el",
    playerLevel: "pl",
    enemyDefense: "ed",
    armorPen: "ap",
    critChance: "cc",
    critDamage: "cd",
  };

  for (const [k, short] of Object.entries(map)) {
    const v = String(rawInputs[k] ?? "").trim();
    if (!v) p.delete(short);
    else p.set(short, v);
  }
  url.search = p.toString();
  return url.toString();
}

function readInputsFromUrl() {
  const url = new URL(window.location.href);
  const p = url.searchParams;
  const map = {
    el: "enemyLevel",
    pl: "playerLevel",
    ed: "enemyDefense",
    ap: "armorPen",
    cc: "critChance",
    cd: "critDamage",
  };
  const out = {};
  for (const [short, key] of Object.entries(map)) {
    if (p.has(short)) out[key] = p.get(short);
  }
  return Object.keys(out).length ? out : null;
}

function compute(rawInputs) {
  clearErrors();

  const enemyLevelN = parseLooseNumber(rawInputs.enemyLevel);
  const playerLevelN = parseLooseNumber(rawInputs.playerLevel);
  const enemyDefenseN = parseLooseNumber(rawInputs.enemyDefense);
  const armorPenN = parseLooseNumber(rawInputs.armorPen);

  const critChanceN = normalizePercentInput(rawInputs.critChance, { allowFraction: true });
  const critDamageN = normalizeCritDamage(rawInputs.critDamage);

  const required = [
    ["enemyLevel", enemyLevelN],
    ["playerLevel", playerLevelN],
    ["enemyDefense", enemyDefenseN],
    ["armorPen", armorPenN],
    ["critChance", critChanceN],
    ["critDamage", critDamageN],
  ];

  for (const [k, parsed] of required) {
    if (!parsed.ok) setError(k, "Enter a number");
  }

  if (!required.every(([, parsed]) => parsed.ok)) {
    return { ok: false, reason: "missing" };
  }

  // Guardrails: treat negative inputs as invalid (game stats are non-negative).
  const enemyLevel = enemyLevelN.value;
  const playerLevel = playerLevelN.value;
  const enemyDefense = enemyDefenseN.value;
  const armorPen = armorPenN.value;
  const critChance = critChanceN.value;
  const critDamage = critDamageN.value;

  const nonNeg = [
    ["enemyLevel", enemyLevel],
    ["playerLevel", playerLevel],
    ["enemyDefense", enemyDefense],
    ["armorPen", armorPen],
    ["critChance", critChance],
    ["critDamage", critDamage],
  ];
  let anyNeg = false;
  for (const [k, v] of nonNeg) {
    if (v < 0) {
      anyNeg = true;
      setError(k, "Must be >= 0");
    }
  }
  if (anyNeg) return { ok: false, reason: "negative" };

  // Game formulas:
  // effectiveCritMultiplier:
  //   if critChance <= 100: (critChance/100) * (critDamage/100)
  //   else: (critDamage + (critChance - 100)) / 100
  // armorPenDenominator A = 400 + 0.1 * defenderLevel
  // defenseDenominator D = 100 + 0.04 * attackerLevel
  // effectiveDefense = defense * (1 - 0.95 * armorPen / (armorPen + A))
  // damageReduction = effectiveDefense / (effectiveDefense + D)
  // finalDamage = effectiveCritMultiplier * (1 - damageReduction)

  const H = critChance <= 100 ? (critChance / 100) * (critDamage / 100) : (critDamage + (critChance - 100)) / 100;
  const I = 400 + 0.1 * enemyLevel;
  const J = 100 + 0.04 * playerLevel;
  const safeArmorPen = Math.max(0, armorPen);
  const K = enemyDefense * (1 - (0.95 * safeArmorPen) / (safeArmorPen + I));
  const L = K / (K + J);
  const M = H * (1 - L);

  const dr = clamp(L, 0, 1);
  const final = isFiniteNumber(M) ? Math.max(0, M) : NaN;

  return {
    ok: true,
    inputs: {
      enemyLevel,
      playerLevel,
      enemyDefense,
      armorPen: safeArmorPen,
      critChance,
      critDamage,
      critDamageMode: critDamageN.mode,
      critChanceNote: critChanceN.note,
    },
    H,
    I,
    J,
    K,
    L: dr,
    M: final,
  };
}

function computeFromNumbers({ enemyLevel, playerLevel, enemyDefense, armorPen, critChance, critDamage }) {
  const safeArmorPen = Math.max(0, armorPen);
  const H =
    critChance <= 100
      ? (critChance / 100) * (critDamage / 100)
      : (critDamage + (critChance - 100)) / 100;
  const I = 400 + 0.1 * enemyLevel;
  const J = 100 + 0.04 * playerLevel;
  const K = enemyDefense * (1 - (0.95 * safeArmorPen) / (safeArmorPen + I));
  const L = clamp(K / (K + J), 0, 1);
  const M = Math.max(0, H * (1 - L));
  return { H, I, J, K, L, M };
}

function render(state) {
  if (!state.ok) {
    el.out.dr.textContent = "--%";
    el.out.drSub.textContent = "";
    el.out.drBar.style.width = "0%";

    el.out.final.textContent = "--";
    el.out.finalSub.textContent = "";

    el.out.h.textContent = "--";
    el.out.i.textContent = "--";
    el.out.j.textContent = "--";
    el.out.k.textContent = "--";
    el.out.l.textContent = "--";

    el.status.textContent = prefillNote || "";

    lastOkState = null;
    renderOptEmpty();
    return;
  }

  lastOkState = state;

  el.out.dr.textContent = fmtPercent01(state.L, { digits: 2 });
  el.out.drBar.style.width = `${(state.L * 100).toFixed(2)}%`;
  el.out.drSub.textContent = `Monster takes ${(100 - state.L * 100).toFixed(2)}% of your damage.`;

  el.out.final.textContent = `x${fmtNumber(state.M, { digits: 4 })}`;
  el.out.finalSub.textContent = `Relative to base damage: ${(state.M * 100).toFixed(2)}%.`; // base = 1.0

  el.out.h.textContent = `x${fmtNumber(state.H, { digits: 6 })}`;
  el.out.i.textContent = fmtNumber(state.I, { digits: 2 });
  el.out.j.textContent = fmtNumber(state.J, { digits: 2 });
  el.out.k.textContent = fmtNumber(state.K, { digits: 4 });
  el.out.l.textContent = fmtPercent01(state.L, { digits: 6 });

  const notes = [];
  if (state.inputs.critDamageMode === "multiplier") notes.push("crit dmg: multiplier");
  if (state.inputs.critChanceNote) notes.push("crit chance: fraction");
  const parts = [];
  if (prefillNote) parts.push(prefillNote);
  if (notes.length) parts.push(`Parsed: ${notes.join("; ")}`);
  el.status.textContent = parts.join("  ");

  renderOptBaseline();
}

function renderOptEmpty() {
  if (el.opt.baseline) el.opt.baseline.textContent = "--";
  if (el.opt.best) el.opt.best.textContent = "--";
  if (el.opt.change) el.opt.change.textContent = "--";
  if (el.opt.alloc) el.opt.alloc.textContent = "";
  if (el.opt.progress) el.opt.progress.textContent = "";
  if (el.opt.statCC) el.opt.statCC.textContent = "--";
  if (el.opt.statCD) el.opt.statCD.textContent = "--";
  if (el.opt.statAP) el.opt.statAP.textContent = "--";
  if (el.opt.deltaCC) el.opt.deltaCC.textContent = "--";
  if (el.opt.deltaCD) el.opt.deltaCD.textContent = "--";
  if (el.opt.deltaAP) el.opt.deltaAP.textContent = "--";
}

function renderOptBaseline() {
  const base = getBaselineNumbers();
  if (!base) {
    renderOptEmpty();
    return;
  }
  const baseRes = computeFromNumbers(base);
  if (el.opt.baseline) el.opt.baseline.textContent = `x${fmtNumber(baseRes.M, { digits: 4 })}`;
  if (el.opt.best) el.opt.best.textContent = "--";
  if (el.opt.change) el.opt.change.textContent = "Select options and click Simulate.";
  if (el.opt.alloc) el.opt.alloc.textContent = "";
  if (el.opt.progress) el.opt.progress.textContent = "";

  if (el.opt.statCC) el.opt.statCC.textContent = `${fmtNumber(base.critChance, { digits: 2 })}%`;
  if (el.opt.statCD) el.opt.statCD.textContent = fmtCritDamage(base.critDamage);
  if (el.opt.statAP) el.opt.statAP.textContent = fmtNumber(base.armorPen, { digits: 2 });

  if (el.opt.deltaCC) el.opt.deltaCC.textContent = "baseline";
  if (el.opt.deltaCD) el.opt.deltaCD.textContent = "baseline";
  if (el.opt.deltaAP) el.opt.deltaAP.textContent = "baseline";
  el.opt.deltaCC?.classList.add("text-slate-400");
  el.opt.deltaCD?.classList.add("text-slate-400");
  el.opt.deltaAP?.classList.add("text-slate-400");
}

function setOptUiRunning(running) {
  if (!el.opt.stop) return;
  optIsRunning = running;
  el.opt.stop.classList.toggle("hidden", !running);
  const buttons = document.querySelectorAll("button[data-budget], #opt-simulate");
  for (const b of buttons) b.disabled = running;
  for (const b of buttons) {
    b.classList.toggle("opacity-60", running);
    b.classList.toggle("cursor-not-allowed", running);
  }
}

function getBaselineNumbers() {
  if (!lastOkState?.ok) return null;
  return {
    enemyLevel: lastOkState.inputs.enemyLevel,
    playerLevel: lastOkState.inputs.playerLevel,
    enemyDefense: lastOkState.inputs.enemyDefense,
    armorPen: lastOkState.inputs.armorPen,
    critChance: lastOkState.inputs.critChance,
    critDamage: lastOkState.inputs.critDamage,
  };
}

async function optimizeDeterministic({ base, budgetPct }) {
  const token = ++optRunToken;
  setOptUiRunning(true);

  const baseRes = computeFromNumbers(base);

  const stats = [
    { key: "critChance", kind: "cc", base: base.critChance },
    { key: "critDamage", kind: "cd", base: base.critDamage },
    { key: "armorPen", kind: "ap", base: base.armorPen },
  ];

  const active = stats.filter((s) => isFiniteNumber(s.base) && s.base > 0);
  if (active.length < 2) {
    setOptUiRunning(false);
    if (el.opt.progress) el.opt.progress.textContent = "Not enough non-zero stats to optimize.";
    return {
      ok: true,
      base,
      baseRes,
      bestStats: { ...base },
      bestRes: baseRes,
      multipliers: {},
      note: "",
    };
  }

  const n = active.length;
  const total = n * (1 + clamp(budgetPct / 100, 0, 10));

  function evalX(x) {
    const cand = { ...base };
    for (let i = 0; i < n; i++) {
      cand[active[i].key] = active[i].base * x[i];
    }
    const res = computeFromNumbers(cand);
    return { cand, res };
  }

  function hillClimb(x0) {
    let x = x0.slice();
    let { cand, res } = evalX(x);
    let bestM = res.M;

    const steps = [0.5, 0.25, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001];
    for (const step of steps) {
      let improved = true;
      while (improved) {
        improved = false;
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            if (i === j) continue;
            const move = Math.min(step, x[i]);
            if (move <= 0) continue;
            const x2 = x.slice();
            x2[i] -= move;
            x2[j] += move;
            const r2 = evalX(x2);
            if (r2.res.M > bestM) {
              x = x2;
              cand = r2.cand;
              res = r2.res;
              bestM = r2.res.M;
              improved = true;
            }
          }
        }
      }
    }

    return { x, cand, res };
  }

  // Deterministic multi-start to reduce chance of a local optimum.
  const starts = [];
  starts.push(Array.from({ length: n }, () => total / n));
  for (let i = 0; i < n; i++) {
    const x = Array.from({ length: n }, () => 0);
    x[i] = total;
    starts.push(x);
  }
  if (n === 3) {
    starts.push([total / 2, total / 2, 0]);
    starts.push([total / 2, 0, total / 2]);
    starts.push([0, total / 2, total / 2]);
  }

  if (el.opt.progress) el.opt.progress.textContent = "Optimizing...";
  if (el.opt.alloc) el.opt.alloc.textContent = "";

  const t0 = performance.now();

  let best = { M: baseRes.M, cand: { ...base }, res: baseRes, x: null };
  for (let si = 0; si < starts.length; si++) {
    if (optRunToken !== token) {
      setOptUiRunning(false);
      return null;
    }

    // Yield occasionally so UI stays responsive.
    if (si > 0) await new Promise((r) => window.setTimeout(r, 0));

    const r = hillClimb(starts[si]);
    if (r.res.M > best.M) {
      best = { M: r.res.M, cand: r.cand, res: r.res, x: r.x };
    }
  }

  const t1 = performance.now();
  setOptUiRunning(false);
  if (el.opt.progress) el.opt.progress.textContent = `Done in ${((t1 - t0) / 1000).toFixed(2)}s.`;

  const multipliers = {};
  if (best.x) {
    for (let i = 0; i < n; i++) {
      multipliers[active[i].key] = best.x[i];
    }
  }

  return {
    ok: true,
    base,
    baseRes,
    bestStats: best.cand,
    bestRes: best.res,
    multipliers,
    note: active.length < 3 ? "Only non-zero stats are optimized." : "",
  };
}

function renderOptResult({ base, baseRes, bestStats, bestRes, allocText }) {
  if (el.opt.best) el.opt.best.textContent = `x${fmtNumber(bestRes.M, { digits: 4 })}`;
  const gain = (bestRes.M - baseRes.M) / (baseRes.M || 1);
  if (el.opt.change) el.opt.change.textContent = `${fmtSignedPercent(gain, { digits: 2 })} vs baseline`;
  el.opt.change?.classList.remove("text-emerald-300", "text-rose-300", "text-slate-300");
  el.opt.change?.classList.add(gain >= 0 ? "text-emerald-300" : "text-rose-300");

  if (el.opt.statCC) el.opt.statCC.textContent = `${fmtNumber(bestStats.critChance, { digits: 2 })}%`;
  if (el.opt.statCD) el.opt.statCD.textContent = fmtCritDamage(bestStats.critDamage);
  if (el.opt.statAP) el.opt.statAP.textContent = fmtNumber(bestStats.armorPen, { digits: 2 });

  setDeltaNodeSmart(el.opt.deltaCC, { base: base.critChance, next: bestStats.critChance, kind: "cc" });
  setDeltaNodeSmart(el.opt.deltaCD, { base: base.critDamage, next: bestStats.critDamage, kind: "cd" });
  setDeltaNodeSmart(el.opt.deltaAP, { base: base.armorPen, next: bestStats.armorPen, kind: "ap" });

  if (el.opt.alloc) el.opt.alloc.textContent = allocText || "";
}

function recomputeAndRender() {
  const raw = readInputsRaw();
  saveToStorage(raw);

  // If inputs change mid-simulation, stop so results stay consistent.
  if (optIsRunning) {
    optRunToken++;
    setOptUiRunning(false);
    if (el.opt.progress) el.opt.progress.textContent = "Stopped (inputs changed).";
  }

  render(compute(raw));
}

function resetAll() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  writeInputsRaw({
    enemyLevel: "",
    playerLevel: "",
    enemyDefense: "",
    armorPen: "",
    critChance: "",
    critDamage: "",
  });
  recomputeAndRender();
}

async function copyShareLink() {
  const url = buildUrlFromInputs(readInputsRaw());
  try {
    await navigator.clipboard.writeText(url);
    el.status.textContent = "Copied share link.";
    window.setTimeout(() => recomputeAndRender(), 900);
  } catch {
    // Fallback: prompt.
    window.prompt("Copy link:", url);
  }
}

function hydrate() {
  const fromUrl = readInputsFromUrl();
  const fromStorage = loadFromStorage();

  if (fromUrl) {
    writeInputsRaw({ ...fromStorage, ...fromUrl });
  } else if (fromStorage) {
    writeInputsRaw(fromStorage);
  }

  // If the user didn't explicitly set values, try prefilling enemy fields from the last parsed combat log.
  applyPrefillFromCombat();

  recomputeAndRender();

  if (window.location.protocol === "file:") {
    const tip = "Tip: open via a local server (python3 -m http.server) for best browser compatibility.";
    el.status.textContent = el.status.textContent ? `${el.status.textContent}  ${tip}` : tip;
  }
}

for (const node of Object.values(el.inputs)) {
  node.addEventListener("input", () => recomputeAndRender());
  node.addEventListener("blur", () => recomputeAndRender());
}

el.reset.addEventListener("click", resetAll);
el.copyLink.addEventListener("click", copyShareLink);
el.form.addEventListener("submit", (e) => e.preventDefault());

hydrate();

function setActiveToggle(group, value) {
  const buttons = document.querySelectorAll(`button[data-toggle-group='${group}']`);
  for (const b of buttons) {
    const isActive =
      group === "budget" && b.getAttribute("data-budget") === String(value);

    b.classList.toggle("ring-1", isActive);
    b.classList.toggle("ring-neon-500/50", isActive);
    b.classList.toggle("shadow-glow", isActive);
    b.classList.toggle("text-white", isActive);
  }
}

setActiveToggle("budget", optState.budgetPct);

async function simulate() {
  const base = getBaselineNumbers();
  if (!base) {
    renderOptEmpty();
    if (el.opt.change) el.opt.change.textContent = "Enter inputs to simulate.";
    return;
  }

  const baseRes = computeFromNumbers(base);
  if (el.opt.baseline) el.opt.baseline.textContent = `x${fmtNumber(baseRes.M, { digits: 4 })}`;

  const result = await optimizeDeterministic({ base, budgetPct: optState.budgetPct });
  if (!result?.ok) return;

  let allocText = `Budget: +${optState.budgetPct}% (CC/CD/AP pool).`;
  if (result.note) allocText += ` ${result.note}`;

  if (Object.keys(result.multipliers || {}).length) {
    const parts = [];
    if (result.multipliers.critChance != null) parts.push(`CC x${result.multipliers.critChance.toFixed(3)}`);
    if (result.multipliers.critDamage != null) parts.push(`CD x${result.multipliers.critDamage.toFixed(3)}`);
    if (result.multipliers.armorPen != null) parts.push(`AP x${result.multipliers.armorPen.toFixed(3)}`);
    if (parts.length) allocText += `  Best multipliers: ${parts.join(" / ")}`;
  }

  renderOptResult({
    base,
    baseRes,
    bestStats: result.bestStats,
    bestRes: result.bestRes,
    allocText,
  });
}

document.addEventListener("click", (e) => {
  const t = e.target;
  if (!(t instanceof HTMLElement)) return;

  const group = t.getAttribute("data-toggle-group");
  if (group === "budget") {
    const v = Number(t.getAttribute("data-budget") || "0");
    optState.budgetPct = v;
    setActiveToggle("budget", v);
    return;
  }
});

el.opt.simulate?.addEventListener("click", () => {
  void simulate();
});

el.opt.stop?.addEventListener("click", () => {
  optRunToken++;
  setOptUiRunning(false);
  if (el.opt.progress) el.opt.progress.textContent = "Stopped.";
});
