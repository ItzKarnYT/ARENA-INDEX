const API = "https://mctiers.net/api/v2";
const DB = (process.env.SUPABASE_URL || "").trim()
  .replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
const KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

const MODES = {
  crystal: ["vanilla"], mace: ["mace"],
  nethpot: ["nethop", "nethpot", "neth_pot"], diapot: ["pot"],
  sword: ["sword"], uhc: ["uhc"], axe: ["axe"], smp: ["smp"],
  boxing: [], sumo: [], bridge: []
};
// Site has no ME, AF or unknown region
const REGIONS = {
  NA: "NA", EU: "EU", SA: "SA", AS: "AS", AU: "OC", ME: "AS", AF: "EU"
};

async function request(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${new URL(url).pathname}: HTTP ${res.status} ${text.slice(0, 300)}`);
  }
  return text ? JSON.parse(text) : null;
}

function db(path, options = {}) {
  const headers = { apikey: KEY, "Content-Type": "application/json", ...options.headers };
  if (KEY.startsWith("eyJ")) headers.Authorization = `Bearer ${KEY}`;
  return request(`${DB}/rest/v1/${path}`, { ...options, headers });
}

function toTier(r) {
  if (!r) return "None";
  // API docs: show the peak tier for retired players
  const peak = r.retired && r.peak_tier != null;
  const tier = peak ? r.peak_tier : r.tier;
  const pos = peak ? r.peak_pos : r.pos;
  return `${pos === 0 ? "HT" : "LT"}${tier}`;
}

async function main() {
  if (!DB || !KEY) throw new Error("Supabase secrets missing");
  if (KEY.startsWith("sb_publishable_")) {
    throw new Error("SERVICE_ROLE_KEY has the publishable key. Use the secret key.");
  }

  const existing = await db("players?select=id,ign&platform=eq.Java&limit=1000");
  console.log(`[sync] Supabase OK: ${existing.length} Java players`);

  const found = new Map();
  for (let from = 0; from < 10000; from += 50) {
    const list = await request(`${API}/mode/overall?count=50&from=${from}`, {
      headers: { Accept: "application/json", "User-Agent": "Arena-Index-Sync/2.1" }
    });
    list.forEach(p => found.set(p.uuid, p));
  }
  if (!found.size) throw new Error("MCTiers returned no players");
  console.log(`[sync] MCTiers OK: ${found.size} players`);

  const ids = new Map(existing.map(p => [p.ign.toLowerCase(), p.id]));
  const known = new Set(Object.values(MODES).flat());
  const unknown = new Set();
  const updates = [];
  const inserts = [];

  for (const p of found.values()) {
    const rankings = p.rankings || {};
    Object.keys(rankings).forEach(m => { if (!known.has(m)) unknown.add(m); });

    const tiers = { points: p.points };
    for (const [mode, names] of Object.entries(MODES)) {
      const name = names.find(n => rankings[n]);
      tiers[mode] = toTier(name ? rankings[name] : null);
    }

    const row = { ign: p.name, platform: "Java", region: REGIONS[p.region] || "NA", tiers };
    const id = ids.get(p.name.toLowerCase());
    if (id) updates.push({ id, ...row });
    else inserts.push(row);
  }

  if (updates.length) await db("players?on_conflict=id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(updates)
  });
  if (inserts.length) await db("players", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(inserts)
  });

  if (unknown.size) console.log(`[sync] Modes not on site: ${[...unknown].join(", ")}`);
  console.log(`[sync] DONE. Updated ${updates.length}, added ${inserts.length}`);
}

main().catch(e => {
  console.error(`[sync] FATAL: ${e.message}`);
  process.exit(1);
});
