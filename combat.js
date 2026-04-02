const STORAGE_HTML = "ihsim.combat.html.v1";
const STORAGE_STATS = "ihsim.combat.playerStats.v1";
const STORAGE_SHARED = "ihsim.shared.lastCombat.v1";

const el = {
  html: document.getElementById("combat-html"),
  parse: document.getElementById("combat-parse"),
  clear: document.getElementById("combat-clear"),
  error: document.getElementById("combat-error"),

  playerAcc: document.getElementById("player-acc"),
  playerEva: document.getElementById("player-eva"),

  out: {
    rounds: document.getElementById("out-rounds"),
    yourHit: document.getElementById("out-your-hit"),
    yourHitSub: document.getElementById("out-your-hit-sub"),
    enemyHit: document.getElementById("out-enemy-hit"),
    enemyHitSub: document.getElementById("out-enemy-hit-sub"),

    expYourHit: document.getElementById("out-exp-your-hit"),
    expYourHitSub: document.getElementById("out-exp-your-hit-sub"),
    expYourDodge: document.getElementById("out-exp-your-dodge"),
    expYourDodgeSub: document.getElementById("out-exp-your-dodge-sub"),
    expEnemyHit: document.getElementById("out-exp-enemy-hit"),
    expEnemyHitSub: document.getElementById("out-exp-enemy-hit-sub"),

    targetRows: document.getElementById("out-target-rows"),
    dmgDealt: document.getElementById("out-dmg-dealt"),
    dmgDealtSub: document.getElementById("out-dmg-dealt-sub"),
    dmgTaken: document.getElementById("out-dmg-taken"),
    dmgTakenSub: document.getElementById("out-dmg-taken-sub"),
    yourCrit: document.getElementById("out-your-crit"),
    enemyCrit: document.getElementById("out-enemy-crit"),
    hp: document.getElementById("out-hp"),
    suggestions: document.getElementById("out-suggestions"),
    enemyStats: document.getElementById("out-enemy-stats"),
  },
};

function isFiniteNumber(x) {
  return typeof x === "number" && Number.isFinite(x);
}

function clamp(x, min, max) {
  return Math.min(max, Math.max(min, x));
}

function parseLooseNumber(raw) {
  if (raw == null) return { ok: false, value: null };
  const s = String(raw).trim();
  if (!s) return { ok: false, value: null };
  const match = s.match(/[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/);
  if (!match) return { ok: false, value: null };
  const n = Number(match[0].replaceAll(",", ""));
  if (!Number.isFinite(n)) return { ok: false, value: null };
  return { ok: true, value: n };
}

function fmtInt(x) {
  if (!isFiniteNumber(x)) return "--";
  return Math.round(x).toLocaleString();
}

function fmtPercent(x, digits = 1) {
  if (!isFiniteNumber(x)) return "--";
  return `${(x * 100).toFixed(digits)}%`;
}

function setError(msg) {
  el.error.textContent = msg || "";
}

function loadStored() {
  try {
    const s = localStorage.getItem(STORAGE_HTML);
    if (s) el.html.value = s;
  } catch {
    // ignore
  }

  try {
    const s = localStorage.getItem(STORAGE_STATS);
    if (!s) return;
    const obj = JSON.parse(s);
    if (obj && typeof obj === "object") {
      if (obj.acc != null) el.playerAcc.value = String(obj.acc);
      if (obj.eva != null) el.playerEva.value = String(obj.eva);
    }
  } catch {
    // ignore
  }
}

function store() {
  try {
    localStorage.setItem(STORAGE_HTML, el.html.value);
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(
      STORAGE_STATS,
      JSON.stringify({
        acc: el.playerAcc.value,
        eva: el.playerEva.value,
      })
    );
  } catch {
    // ignore
  }
}

function parseStatValue(text) {
  const s = String(text || "").trim();
  if (!s) return null;
  if (/^x\s*/i.test(s)) {
    const n = parseLooseNumber(s.replace(/^x\s*/i, ""));
    return n.ok ? n.value : null;
  }
  if (/%$/.test(s)) {
    const n = parseLooseNumber(s.replace(/%$/, ""));
    return n.ok ? n.value / 100 : null;
  }
  const n = parseLooseNumber(s);
  return n.ok ? n.value : null;
}

function parseEnemyStats(root) {
  const out = {};
  const box = root.querySelector(".modal-enemy-stats");
  if (!box) return out;
  const items = box.querySelectorAll(".stat-item");
  for (const item of items) {
    const name = item.querySelector(".stat-name")?.textContent || "";
    const value = item.querySelector(".stat-value")?.textContent || "";
    const key = name.replace(/:\s*$/, "").trim().toUpperCase();
    if (!key) continue;
    out[key] = { raw: String(value).trim(), value: parseStatValue(value) };
  }
  return out;
}

function parseEnemyName(root) {
  const label = root.querySelector(".modal-enemy-stats .stats-label")?.textContent || "";
  const cleaned = label.replace(/\s+/g, " ").trim();
  const m = cleaned.match(/ENEMY\s+STATS\s*-\s*(.*)$/i);
  const name = (m ? m[1] : cleaned).trim();
  return name || null;
}

function parseLevels(root) {
  const text = (root.textContent || "").replace(/\s+/g, " ");
  const pick = (re) => {
    const m = text.match(re);
    if (!m) return null;
    const n = Number(m[1].replaceAll(",", ""));
    return Number.isFinite(n) ? n : null;
  };

  return {
    enemyLevel:
      pick(/(?:enemy|defender|monster)\s*level\s*[:#-]?\s*(\d[\d,]*)/i) ??
      pick(/\bdefender\s*lvl\b\s*[:#-]?\s*(\d[\d,]*)/i),
    playerLevel:
      pick(/(?:player|attacker)\s*level\s*[:#-]?\s*(\d[\d,]*)/i) ??
      pick(/\battacker\s*lvl\b\s*[:#-]?\s*(\d[\d,]*)/i),
  };
}

function storeSharedCombat({ enemyStats, enemyName, levels }) {
  try {
    const payload = {
      ts: Date.now(),
      enemy: {
        name: enemyName,
        stats: enemyStats,
        def: enemyStats?.DEF?.value ?? null,
        acc: enemyStats?.ACC?.value ?? null,
        eva: enemyStats?.EVA?.value ?? null,
      },
      levels: {
        enemyLevel: levels?.enemyLevel ?? null,
        playerLevel: levels?.playerLevel ?? null,
      },
    };
    localStorage.setItem(STORAGE_SHARED, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

function parseHpStatus(text) {
  const m = String(text || "").match(/HP:\s*(\d+)\s*vs\s*(\d+)/i);
  if (!m) return null;
  return { player: Number(m[1]), enemy: Number(m[2]) };
}

function countCrits(text) {
  const s = String(text || "");
  let total = 0;
  const re = /(\d+)\s*x\s*CRIT!/gi;
  let m;
  while ((m = re.exec(s))) total += Number(m[1]);
  return total;
}

function parseDamage(text) {
  const s = String(text || "");
  const m = s.match(/(\d[\d,]*)\s*DMG/i);
  if (!m) return 0;
  return Number(m[1].replaceAll(",", ""));
}

function parseHitsAndMisses(text) {
  const s = String(text || "");

  const totalFromBracket = (() => {
    const m = s.match(/\[(\d+)\s*hits?\]/i);
    return m ? Number(m[1]) : null;
  })();

  const landedFromText = (() => {
    const m = s.match(/(\d+)\s*hit\s*lands?/i);
    return m ? Number(m[1]) : null;
  })();

  let missed = 0;
  if (/\bMISS\b/i.test(s) && !/hit\s*lands?/i.test(s) && !/\bDMG\b/i.test(s)) {
    return { hits: 0, misses: 1, total: 1 };
  }

  if (/first\s*hit\s*misses/i.test(s)) missed += 1;
  const missMatches = s.match(/\b(\d+)\s*hit\s*miss(es)?\b/gi);
  if (missMatches) {
    for (const mm of missMatches) {
      const m = mm.match(/(\d+)/);
      if (m) missed += Number(m[1]);
    }
  }

  const dmg = parseDamage(s);
  let hits = 0;
  if (landedFromText != null) hits = landedFromText;
  else if (dmg > 0 && totalFromBracket != null) hits = totalFromBracket;
  else if (dmg > 0) hits = 1;

  let total = hits + missed;
  if (totalFromBracket != null) {
    total = totalFromBracket;
    missed = clamp(total - hits, 0, 999);
  }

  return { hits, misses: missed, total };
}

function parseRounds(root) {
  const grid = root.querySelector(".combat-log-grid");
  if (!grid) return { rounds: [], allRows: [] };
  const nums = grid.querySelectorAll(".round-num");
  const allRows = [];
  for (const n of nums) {
    const label = (n.textContent || "").trim();
    const player = n.nextElementSibling;
    const enemy = player?.nextElementSibling;
    const hp = enemy?.nextElementSibling;
    if (!(player && enemy && hp)) continue;

    allRows.push({
      label,
      playerText: (player.textContent || "").trim(),
      enemyText: (enemy.textContent || "").trim(),
      hpText: (hp.textContent || "").trim(),
      rowType: /^R\d+$/i.test(label) ? "round" : "other",
    });
  }

  const rounds = allRows
    .filter((r) => r.rowType === "round")
    .map((r) => ({
      round: Number(r.label.replace(/\D/g, "")),
      playerText: r.playerText,
      enemyText: r.enemyText,
      hp: parseHpStatus(r.hpText),
    }))
    .filter((r) => Number.isFinite(r.round));

  return { rounds, allRows };
}

function suggest({ stats, enemyStats, playerStats }) {
  const out = [];
  const push = (title, detail) => out.push({ title, detail });

  const yourAttempts = stats.player.hits + stats.player.misses;
  const enemyAttempts = stats.enemy.hits + stats.enemy.misses;
  const yourHitRate = yourAttempts ? stats.player.hits / yourAttempts : null;
  const enemyHitRate = enemyAttempts ? stats.enemy.hits / enemyAttempts : null;

  const enemyEVA = enemyStats?.EVA?.value;
  const enemyACC = enemyStats?.ACC?.value;
  const yourACC = playerStats.acc;
  const yourEVA = playerStats.eva;

  const expectedYourHit =
    isFiniteNumber(yourACC) && isFiniteNumber(enemyEVA) && yourACC + enemyEVA > 0
      ? yourACC / (yourACC + enemyEVA)
      : null;

  const expectedYourDodge =
    isFiniteNumber(yourEVA) && isFiniteNumber(enemyACC) && yourEVA + enemyACC > 0
      ? yourEVA / (yourEVA + enemyACC)
      : null;

  const expectedEnemyHit =
    expectedYourDodge == null
      ? null
      : 1 - expectedYourDodge;

  if (expectedYourHit != null && yourHitRate != null) {
    const diff = yourHitRate - expectedYourHit;
    if (Math.abs(diff) > 0.06) {
      push(
        "Observed hit rate differs from expected",
        `Observed is ${fmtPercent(yourHitRate, 1)} vs expected ${fmtPercent(expectedYourHit, 1)}. Small logs, multi-hit rounds, or hidden modifiers can cause drift.`
      );
    }
  }

  if (expectedEnemyHit != null && enemyHitRate != null) {
    const diff = enemyHitRate - expectedEnemyHit;
    if (Math.abs(diff) > 0.06) {
      push(
        "Observed enemy hit rate differs from expected",
        `Observed is ${fmtPercent(enemyHitRate, 1)} vs expected ${fmtPercent(expectedEnemyHit, 1)}. This is usually variance or extra effects not in the basic formula.`
      );
    }
  }

  // Exact benefit per +100 points.
  if (expectedYourHit != null) {
    const hitPlus100 = (yourACC + 100) / (yourACC + 100 + enemyEVA);
    const deltaPP = (hitPlus100 - expectedYourHit) * 100;
    push(
      "Offense: best benefit from ACC",
      `Hit chance is ${fmtPercent(expectedYourHit, 1)}. +100 ACC -> ${fmtPercent(hitPlus100, 1)} (Δ ${deltaPP.toFixed(2)}pp).`
    );
  }

  if (expectedYourDodge != null) {
    const dodgePlus100 = (yourEVA + 100) / (yourEVA + 100 + enemyACC);
    const deltaPP = (dodgePlus100 - expectedYourDodge) * 100;
    push(
      "Defense: best benefit from EVA",
      `Dodge chance is ${fmtPercent(expectedYourDodge, 1)}. +100 EVA -> ${fmtPercent(dodgePlus100, 1)} (Δ ${deltaPP.toFixed(2)}pp).`
    );
  }

  if (expectedYourHit != null && expectedEnemyHit != null) {
    const hitPlus100 = (yourACC + 100) / (yourACC + 100 + enemyEVA);
    const enemyHitMinus100 = enemyACC / (enemyACC + (yourEVA + 100));

    const gainAcc = hitPlus100 - expectedYourHit;
    const gainEva = expectedEnemyHit - enemyHitMinus100;
    const winner = gainAcc >= gainEva ? "ACC" : "EVA";

    push(
      "Most benefit per +100 points",
      `For net hit advantage, +100 ${winner} gives more change right now (ACC: +${(gainAcc * 100).toFixed(2)}pp to your hit, EVA: +${(gainEva * 100).toFixed(2)}pp to your dodge).`
    );
  }

  if (stats.player.damage > 0 && stats.enemy.damage > 0) {
    const ratio = stats.player.damage / stats.enemy.damage;
    if (ratio < 0.8) {
      push(
        "You are losing the damage race",
        `Total damage dealt is ${fmtInt(stats.player.damage)} vs taken ${fmtInt(stats.enemy.damage)}. If your survivability is fine, improving damage consistency (ACC/CRIT) can help.`
      );
    } else if (ratio > 1.2) {
      push(
        "Damage output looks competitive",
        `You dealt ${fmtInt(stats.player.damage)} vs took ${fmtInt(stats.enemy.damage)}. If you're still losing, the issue may be spike damage (enemy crits) or sustain (HP/REGEN/BARRIER).`
      );
    }
  }

  if (!out.length) {
    push("No obvious red flags", "Paste more rounds (or add your ACC/EVA) to get stronger suggestions.");
  }
  return out;
}

function renderSuggestions(items) {
  el.out.suggestions.innerHTML = "";
  for (const it of items) {
    const row = document.createElement("div");
    row.className = "rounded-md border border-white/10 bg-ink-950/30 p-3";
    row.innerHTML = `<div class="font-display font-semibold tracking-wide">${escapeHtml(it.title)}</div><div class="mt-1 text-sm text-slate-300">${escapeHtml(it.detail)}</div>`;
    el.out.suggestions.appendChild(row);
  }
}

function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderTargets({ enemyACC, enemyEVA, yourACC, yourEVA }) {
  if (!el.out.targetRows) return;
  const targets = [0.8, 0.85, 0.9, 0.95];
  el.out.targetRows.innerHTML = "";

  for (const t of targets) {
    const ratio = t / (1 - t);
    const reqAcc = ratio * enemyEVA;
    const reqEva = ratio * enemyACC;

    const deltaAcc = reqAcc - yourACC;
    const deltaEva = reqEva - yourEVA;

    const fmtDelta = (d) => {
      if (!isFiniteNumber(d)) return { text: "--", cls: "text-slate-400" };
      if (d <= 0) return { text: "met", cls: "text-emerald-300" };
      return { text: `+${fmtInt(d)}`, cls: "text-rose-300" };
    };

    const da = fmtDelta(deltaAcc);
    const de = fmtDelta(deltaEva);

    const row = document.createElement("div");
    row.className =
      "flex flex-wrap items-center justify-between gap-3 rounded-md border border-white/10 bg-ink-950/30 px-3 py-2";
    row.innerHTML = `
      <div class="min-w-[4rem] font-mono text-slate-200">${escapeHtml(String(Math.round(t * 100)))}%</div>
      <div class="flex min-w-[12rem] flex-1 items-baseline justify-between gap-3">
        <div class="font-display text-xs tracking-[0.16em] text-slate-400">ACC</div>
        <div class="text-right">
          <div class="font-mono text-slate-200">${escapeHtml(fmtInt(reqAcc))}</div>
          <div class="font-mono text-xs ${da.cls}">${escapeHtml(da.text)}</div>
        </div>
      </div>
      <div class="flex min-w-[12rem] flex-1 items-baseline justify-between gap-3">
        <div class="font-display text-xs tracking-[0.16em] text-slate-400">EVA</div>
        <div class="text-right">
          <div class="font-mono text-slate-200">${escapeHtml(fmtInt(reqEva))}</div>
          <div class="font-mono text-xs ${de.cls}">${escapeHtml(de.text)}</div>
        </div>
      </div>
    `;
    el.out.targetRows.appendChild(row);
  }
}

function renderEnemyStats(enemyStats) {
  const entries = Object.entries(enemyStats || {});
  if (!entries.length) {
    el.out.enemyStats.textContent = "No enemy stats found in the pasted HTML.";
    return;
  }
  el.out.enemyStats.innerHTML = "";
  for (const [k, v] of entries) {
    const row = document.createElement("div");
    row.className = "flex items-baseline justify-between gap-4";
    const valText = v.raw ?? "--";
    row.innerHTML = `<div class="text-slate-300">${escapeHtml(k)}</div><div class="font-mono text-slate-100">${escapeHtml(valText)}</div>`;
    el.out.enemyStats.appendChild(row);
  }
}

function analyze() {
  setError("");
  store();

  const html = el.html.value.trim();
  if (!html) {
    setError("Paste the combat HTML first.");
    return;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");
  const root = doc.body;

  const enemyStats = parseEnemyStats(root);
  const enemyName = parseEnemyName(root);
  const levels = parseLevels(root);
  const { rounds } = parseRounds(root);
  if (!rounds.length) {
    setError("Could not find any rounds. Make sure the pasted HTML contains a .combat-log-grid with R1, R2, ... entries.");
    return;
  }

  const enemyACC = enemyStats?.ACC?.value;
  const enemyEVA = enemyStats?.EVA?.value;
  if (!isFiniteNumber(enemyACC) || !isFiniteNumber(enemyEVA)) {
    setError(
      "Could not find enemy ACC/EVA in the pasted HTML. Paste the full combat modal content (including the ENEMY STATS block)."
    );
    return;
  }

  const accParsed = parseLooseNumber(el.playerAcc.value);
  const evaParsed = parseLooseNumber(el.playerEva.value);
  if (!accParsed.ok || !evaParsed.ok) {
    setError("Enter your ACC and EVA so we can compute exact hit/dodge chances.");
    return;
  }

  const playerStats = { acc: accParsed.value, eva: evaParsed.value };

  const player = { hits: 0, misses: 0, crits: 0, damage: 0 };
  const enemy = { hits: 0, misses: 0, crits: 0, damage: 0 };

  let firstHp = null;
  let lastHp = null;

  for (const r of rounds) {
    const pHM = parseHitsAndMisses(r.playerText);
    const eHM = parseHitsAndMisses(r.enemyText);

    player.hits += pHM.hits;
    player.misses += pHM.misses;
    enemy.hits += eHM.hits;
    enemy.misses += eHM.misses;

    player.crits += countCrits(r.playerText);
    enemy.crits += countCrits(r.enemyText);

    player.damage += parseDamage(r.playerText);
    enemy.damage += parseDamage(r.enemyText);

    if (r.hp) {
      if (!firstHp) firstHp = r.hp;
      lastHp = r.hp;
    }
  }

  const yourAttempts = player.hits + player.misses;
  const enemyAttempts = enemy.hits + enemy.misses;
  const yourHitRate = yourAttempts ? player.hits / yourAttempts : null;
  const enemyHitRate = enemyAttempts ? enemy.hits / enemyAttempts : null;

  el.out.rounds.textContent = String(rounds.length);
  el.out.yourHit.textContent = yourHitRate == null ? "--" : fmtPercent(yourHitRate, 1);
  el.out.enemyHit.textContent = enemyHitRate == null ? "--" : fmtPercent(enemyHitRate, 1);

  if (el.out.yourHitSub) {
    el.out.yourHitSub.textContent = `${fmtInt(player.hits)} hits, ${fmtInt(player.misses)} misses (${fmtInt(yourAttempts)} attempts)`;
  }
  if (el.out.enemyHitSub) {
    el.out.enemyHitSub.textContent = `${fmtInt(enemy.hits)} hits, ${fmtInt(enemy.misses)} misses (${fmtInt(enemyAttempts)} attempts)`;
  }

  el.out.dmgDealt.textContent = fmtInt(player.damage);
  el.out.dmgTaken.textContent = fmtInt(enemy.damage);
  el.out.dmgDealtSub.textContent = `${fmtInt(player.damage / rounds.length)} avg per round`;
  el.out.dmgTakenSub.textContent = `${fmtInt(enemy.damage / rounds.length)} avg per round`;

  const yourCritRate = player.hits ? player.crits / player.hits : null;
  const enemyCritRate = enemy.hits ? enemy.crits / enemy.hits : null;
  el.out.yourCrit.textContent =
    yourCritRate == null
      ? `${fmtInt(player.crits)} crits`
      : `${fmtInt(player.crits)} crits (${fmtPercent(yourCritRate, 1)} of hits)`;
  el.out.enemyCrit.textContent =
    enemyCritRate == null
      ? `${fmtInt(enemy.crits)} crits`
      : `${fmtInt(enemy.crits)} crits (${fmtPercent(enemyCritRate, 1)} of hits)`;

  if (firstHp && lastHp) {
    const dp = lastHp.player - firstHp.player;
    const de = lastHp.enemy - firstHp.enemy;
    const verdict = lastHp.player <= 0 ? "Defeat" : lastHp.enemy <= 0 ? "Victory" : "Incomplete log";
    el.out.hp.textContent = `HP trend: you ${dp >= 0 ? "+" : ""}${dp}, enemy ${de >= 0 ? "+" : ""}${de}. (${verdict})`;
  } else {
    el.out.hp.textContent = "";
  }

  const expectedYourHit = playerStats.acc / (playerStats.acc + enemyEVA);
  const expectedYourDodge = playerStats.eva / (playerStats.eva + enemyACC);
  const expectedEnemyHit = 1 - expectedYourDodge;

  const hitPlus100 = (playerStats.acc + 100) / (playerStats.acc + 100 + enemyEVA);
  const dodgePlus100 = (playerStats.eva + 100) / (playerStats.eva + 100 + enemyACC);
  const enemyHitMinus100 = enemyACC / (enemyACC + (playerStats.eva + 100));

  el.out.expYourHit.textContent = fmtPercent(expectedYourHit, 1);
  el.out.expYourDodge.textContent = fmtPercent(expectedYourDodge, 1);
  el.out.expEnemyHit.textContent = fmtPercent(expectedEnemyHit, 1);
  el.out.expYourHitSub.textContent = `+100 ACC => ${(hitPlus100 - expectedYourHit) * 100 >= 0 ? "+" : ""}${((hitPlus100 - expectedYourHit) * 100).toFixed(2)}pp`;
  el.out.expYourDodgeSub.textContent = `+100 EVA => ${(dodgePlus100 - expectedYourDodge) * 100 >= 0 ? "+" : ""}${((dodgePlus100 - expectedYourDodge) * 100).toFixed(2)}pp`;
  el.out.expEnemyHitSub.textContent = `+100 EVA => ${(expectedEnemyHit - enemyHitMinus100) * 100 >= 0 ? "+" : ""}${((expectedEnemyHit - enemyHitMinus100) * 100).toFixed(2)}pp`;

  renderTargets({
    enemyACC,
    enemyEVA,
    yourACC: playerStats.acc,
    yourEVA: playerStats.eva,
  });

  renderSuggestions(suggest({ stats: { player, enemy }, enemyStats, playerStats }));
  renderEnemyStats(enemyStats);

  storeSharedCombat({ enemyStats, enemyName, levels });
}

function clearAll() {
  el.html.value = "";
  setError("");
  try {
    localStorage.removeItem(STORAGE_HTML);
  } catch {
    // ignore
  }
}

el.parse.addEventListener("click", analyze);
el.clear.addEventListener("click", clearAll);
el.html.addEventListener("input", () => {
  setError("");
  store();
});
el.playerAcc.addEventListener("input", store);
el.playerEva.addEventListener("input", store);

loadStored();
