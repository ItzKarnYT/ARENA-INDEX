// MCTiers v2 -> Supabase auto sync
// Node 20 native fetch, zero dependencies

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY || "";
const MCTIERS_BASE = (process.env.MCTIERS_API_BASE || "https://mctiers.net/api/v2").replace(/\/$/, "");
const MCTIERS_KEY = process.env.MCTIERS_API_KEY || "";

// Our mode -> MCTiers mode slug
// Agar docs me slug alag hai to sirf right side change karna
const MODE_MAP = {
  crystal: "crystal",
  mace: "mace",
  nethpot: "nethpot",
  diapot: "diapot",
  sword: "sword",
  uhc: "uhc",
  axe: "axe",
  smp: "smp",
  boxing: "boxing",
  sumo: "sumo",
  bridge: "bridge"
};

const OUR_MODES = Object.keys(MODE_MAP);
const VALID_TIERS = new Set(["HT1","LT1","HT2","LT2","HT3","LT3","HT4","LT4","HT5","LT5","None"]);

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function mctiersHeaders() {
  const h = { "Accept": "application/json", "User-Agent": "Arena-Index-Sync/1.0" };
  if (MCTIERS_KEY) h["Authorization"] = `Bearer ${MCTIERS_KEY}`;
  return h;
}

function supabaseHeaders() {
  return {
    "apikey": PUBLISHABLE_KEY || SERVICE_KEY,
    "Authorization": `Bearer ${SERVICE_KEY}`,
    "Content-Type": "application/json"
  };
}

// Handles HT1, Tier 1, T2, 3, {tier:1, placement:"high"}, etc.
function normalizeTier(raw) {
  if (raw == null) return "None";
  if (typeof raw === "object") {
    const t = raw.tier ?? raw.rank ?? raw.level ?? raw.value ?? "";
    const p = String(raw.placement ?? raw.position ?? raw.side ?? raw.high_low ?? "").toLowerCase();
    if (t !== "") {
      const tierNum = String(t).replace(/[^1-5]/g, "");
      if (["1","2","3","4","5"].includes(tierNum)) {
        const isHigh = p.startsWith("h") || p === "high" || p === "top" || p === "a";
        const isLow = p.startsWith("l") || p === "low" || p === "bottom" || p === "b";
        if (isHigh) return `HT${tierNum}`;
        if (isLow) return `LT${tierNum}`;
        return `LT${tierNum}`;
      }
    }
    raw = raw.name ?? raw.label ?? raw.tier_name ?? "";
  }

  let s = String(raw).trim().toUpperCase().replace(/[\s_\-]+/g, "");
  if (VALID_TIERS.has(s)) return s;
  if (/^H?T?([1-5])H?$/.test(s) && s.includes("H")) {
    const n = s.match(/[1-5]/)[0];
    return `HT${n}`;
  }
  // T1, TIER1, 1 -> default Low
  let m = s.match(/TIER?([1-5])/);
  if (m) return `LT${m[1]}`;
  m = s.match(/^([1-5])$/);
  if (m) return `LT${m[1]}`;
  // H1, L2 style
  m = s.match(/^H([1-5])$/);
  if (m) return `HT${m[1]}`;
  m = s.match(/^L([1-5])$/);
  if (m) return `LT${m[1]}`;
  return "None";
}

function normalizeRegion(raw) {
  if (!raw) return "NA";
  const s = String(raw).trim().toUpperCase();
  if (["AS","EU","NA","SA","OC"].includes(s)) return s;
  if (s.includes("ASIA")) return "AS";
  if (s.includes("EUROPE")) return "EU";
  if (s.includes("NORTH") && s.includes("AMERICA")) return "NA";
  if (s.includes("SOUTH") && s.includes("AMERICA")) return "SA";
  if (s.includes("OCEANIA") || s.includes("AUSTRALIA")) return "OC";
  if (s === "USA" || s === "US" || s === "CANADA") return "NA";
  return "NA";
}

function extractList(json) {
  if (Array.isArray(json)) return json;
  if (!json || typeof json !== "object") return [];
  for (const k of ["data", "players", "leaderboard", "rankings", "results", "entries"]) {
    if (Array.isArray(json[k])) return json[k];
    if (json[k] && typeof json[k] === "object") {
      for (const k2 of ["players", "data", "leaderboard", "rankings"]) {
        if (Array.isArray(json[k][k2])) return json[k][k2];
      }
    }
  }
  return [];
}

function extractIGN(entry) {
  const v = entry.username ?? entry.ign ?? entry.name ?? entry.player ?? entry.nickname ?? entry.gamertag;
  if (typeof v === "string") return v.trim();
  if (v && typeof v === "object") return String(v.username ?? v.ign ?? v.name ?? "").trim();
  return "";
}

function extractTier(entry) {
  return entry.tier ?? entry.rank ?? entry.placement ?? entry.rating ?? entry.tier_name ?? entry.value ?? entry;
}

async function fetchJson(url, retries = 3) {
  let lastErr;
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, { headers: mctiersHeaders() });
      if (res.status === 429) {
        await sleep(2000 * (i + 1));
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      lastErr = e;
      await sleep(1000 * (i + 1));
    }
  }
  throw lastErr;
}

async function main() {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY secrets");
  }

  console.log(`[sync] MCTiers base: ${MCTIERS_BASE}`);

  // 1. Fetch existing players
  const existingRes = await fetch(
    `${SUPABASE_URL}/rest/v1/players?select=id,ign,platform,region,tiers&limit=1000`,
    { headers: supabaseHeaders() }
  );
  if (!existingRes.ok) throw new Error(`Supabase read failed: HTTP ${existingRes.status}`);
  const existing = await existingRes.json();
  const existingMap = new Map();
  for (const p of existing) {
    existingMap.set(`${String(p.ign).toLowerCase()}::${p.platform}`, p);
  }
  console.log(`[sync] Existing Supabase players: ${existing.length}`);

  // 2. Fetch MCTiers per mode
  const synced = new Map(); // ign_lower -> {ign, region, tiers}
  for (const ourMode of OUR_MODES) {
    const slug = MODE_MAP[ourMode];
    const url = `${MCTIERS_BASE}/leaderboard/${encodeURIComponent(slug)}`;
    try {
      console.log(`[sync] Fetching ${ourMode} -> ${url}`);
      const json = await fetchJson(url);
      const list = extractList(json);
      console.log(`[sync] ${ourMode}: got ${list.length} entries`);
      if (list.length > 0 && synced.size === 0) {
        console.log(`[sync] Sample entry: ${JSON.stringify(list[0]).slice(0, 300)}`);
      }
      for (const entry of list) {
        const ign = extractIGN(entry);
        if (!ign) continue;
        const key = ign.toLowerCase();
        if (!synced.has(key)) {
          synced.set(key, { ign, region: "NA", tiers: {} });
        }
        const rec = synced.get(key);
        const region = normalizeRegion(entry.region ?? entry.country ?? entry.location);
        if (entry.region) rec.region = region;
        rec.tiers[ourMode] = normalizeTier(extractTier(entry));
      }
    } catch (e) {
      console.log(`[sync] WARN ${ourMode} failed: ${e.message}. Check MODE_MAP slug in script.`);
    }
    await sleep(600); // rate limit safe
  }

  console.log(`[sync] Total unique MCTiers players: ${synced.size}`);
  if (synced.size === 0) {
    throw new Error("No players fetched. Base URL or endpoint path is wrong. Check MCTIERS_API_BASE secret and docs.");
  }

  // 3. Upsert to Supabase (Java only, MCPE untouched)
  let inserted = 0, updated = 0, skipped = 0;
  for (const rec of synced.values()) {
    const fullTiers = {};
    for (const m of OUR_MODES) fullTiers[m] = rec.tiers[m] || "None";

    const payload = {
      ign: rec.ign,
      platform: "Java",
      region: rec.region || "NA",
      tiers: fullTiers
    };

    const found = existingMap.get(`${rec.ign.toLowerCase()}::Java`);
    if (!found) {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/players`, {
        method: "POST",
        headers: { ...supabaseHeaders(), "Prefer": "return=minimal" },
        body: JSON.stringify(payload)
      });
      if (r.ok) inserted++;
      else console.log(`[sync] Insert failed ${rec.ign}: HTTP ${r.status}`);
    } else {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/players?id=eq.${found.id}`, {
        method: "PATCH",
        headers: { ...supabaseHeaders(), "Prefer": "return=minimal" },
        body: JSON.stringify(payload)
      });
      if (r.ok) updated++;
      else { console.log(`[sync] Update failed ${rec.ign}: HTTP ${r.status}`); skipped++; }
    }
    if ((inserted + updated) % 20 === 0) await sleep(300);
  }

  console.log(`[sync] DONE. Inserted: ${inserted}, Updated: ${updated}, Skipped: ${skipped}`);
}

main().catch(e => {
  console.error(`[sync] FATAL: ${e.message}`);
  process.exit(1);
});
