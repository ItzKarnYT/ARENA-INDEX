"use strict";

const SUPABASE_URL = "https://xigqjetkvoitgvunbvcj.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_4rKnO0EZHoPrAyc7TxUcqg_7mQxWRn6";

const GAME_MODES = [
  { key: "crystal", label: "Crystal PvP" },
  { key: "mace", label: "Mace PvP" },
  { key: "nethpot", label: "NethPot" },
  { key: "diapot", label: "DiaPot / Nodebuff" },
  { key: "sword", label: "Sword" },
  { key: "uhc", label: "UHC" },
  { key: "axe", label: "Axe" },
  { key: "smp", label: "SMP" },
  { key: "boxing", label: "Boxing" },
  { key: "sumo", label: "Sumo" },
  { key: "bridge", label: "Bridge / Bedfight" }
];

const TIER_ORDER = ["HT1", "LT1", "HT2", "LT2", "HT3", "LT3", "HT4", "LT4", "HT5", "LT5", "None"];
const TIER_POINTS = Object.freeze({
  HT1: 60,
  LT1: 45,
  HT2: 30,
  LT2: 20,
  HT3: 10,
  LT3: 6,
  HT4: 4,
  LT4: 3,
  HT5: 2,
  LT5: 1,
  None: 0
});
const TIER_INDEX = new Map(TIER_ORDER.map((tier, index) => [tier, index]));
const REGION_CODES = ["AS", "EU", "NA", "SA", "OC"];
const PAGE_SIZE = 50;

const JAVA_FALLBACK_SKINS = [
  "https://mc-heads.net/skin/MHF_Steve",
  "https://minotar.net/skin/MHF_Steve",
  "https://mc-heads.net/skin/MHF_Alex"
];
const BEDROCK_FALLBACK_AVATAR = "https://mc-heads.net/avatar/MHF_Steve";
const LAST_RESORT_AVATAR = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="8" fill="#171116"/><path fill="#4b242a" d="M15 17h34v30H15z"/><path fill="#ff4d4d" d="M21 23h7v8h-7zm15 0h7v8h-7zM25 38h14v4H25z"/><path fill="#990000" d="M9 9h8v4H9zm38 0h8v4h-8zM9 51h8v4H9zm38 0h8v4h-8z"/></svg>'
);

const ICON_PATHS = {
  overall: '<path d="M4 19V5m0 14h17"/><path d="m7 15 4-4 3 2 6-7"/><path d="M17 6h3v3"/>',
  crystal: '<path d="m12 3 8 5v8l-8 5-8-5V8l8-5Z"/><path d="m12 3 0 18M4 8l8 5 8-5"/>',
  mace: '<path d="M8 4v8"/><path d="M5 4h6v3H5z"/><path d="m8 12 9 9"/><path d="m14 15 4-4 3 3-4 4z"/>',
  nethpot: '<path d="M9 3h6v4l3 3v9l-3 2H9l-3-2v-9l3-3V3Z"/><path d="M8 12h8M10 16h4"/>',
  diapot: '<path d="M6 6h12l2 4-8 11-8-11 2-4Z"/><path d="m6 6 6 15 6-15M4 10h16"/>',
  sword: '<path d="m5 19 3-3"/><path d="m7 14 9-9 4 4-9 9z"/><path d="m5 14 5 5"/>',
  uhc: '<path d="M12 3 20 6v6c0 5-3.6 8-8 10-4.4-2-8-5-8-10V6l8-3Z"/><path d="m8 12 2.5 2.5L16 9"/>',
  axe: '<path d="M5 20 14 8"/><path d="M12 5c3-2 7-1 8 2l-4 5-5-2-2-4 3-1Z"/><path d="m5 17 4 3"/>',
  smp: '<path d="M4 8 12 4l8 4-8 4-8-4Z"/><path d="M4 8v9l8 4 8-4V8M12 12v9"/>',
  boxing: '<path d="M6 10V7a3 3 0 0 1 6 0v3"/><path d="M12 10V6a3 3 0 0 1 6 0v6l-2 7H8l-2-7v-2a2 2 0 0 1 4 0v2"/>',
  sumo: '<circle cx="12" cy="7" r="4"/><path d="M5 21c0-4 2.5-7 7-7s7 3 7 7M8 14l-3-2m11 2 3-2"/>',
  bridge: '<path d="M3 18h18M5 18V9h14v9"/><path d="M8 9V6h8v3M8 13h2m4 0h2"/>'
};

let supabaseClient = null;
let supabaseConfigured = false;
let configurationProblem = "";
let players = [];
let activeMode = "overall";
let activeRegion = "all";
let activeEdition = "all";
let currentPage = 0;
let latestLoadRequest = 0;
let lastLoadError = "";
let lookupEdition = "Java";
let currentLookup = null;
let avatarObserver = null;
let adminCheckVersion = 0;

const skinCache = new Map();
const avatarCache = new Map();
const faceCache = new Map();
const viewerInstances = new Map();
const playerScoreCache = new WeakMap();
const avatarPlayers = new WeakMap();

let geyserActiveLookups = 0;
const geyserLookupQueue = [];
const MAX_GLYPH_LOOKUPS = 3;

function byId(id) {
  return document.getElementById(id);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function showToast(message, type = "info") {
  const region = byId("toast-region");
  if (!region) return;

  const toast = document.createElement("div");
  toast.className = `toast${type === "success" ? " is-success" : ""}${type === "error" ? " is-error" : ""}`;
  toast.setAttribute("role", type === "error" ? "alert" : "status");

  const symbol = document.createElement("span");
  symbol.className = "toast-symbol";
  symbol.setAttribute("aria-hidden", "true");
  symbol.textContent = type === "success" ? "✓" : type === "error" ? "!" : "i";

  const text = document.createElement("span");
  text.className = "toast-message";
  text.textContent = message;

  const close = document.createElement("button");
  close.className = "toast-close";
  close.type = "button";
  close.setAttribute("aria-label", "Dismiss notification");
  close.textContent = "×";
  close.addEventListener("click", () => toast.remove());

  toast.append(symbol, text, close);
  region.append(toast);

  window.setTimeout(() => {
    if (toast.isConnected) toast.remove();
  }, 4800);
}

function setDatabaseStatus(label, state) {
  const indicator = byId("db-indicator");
  const text = byId("db-indicator-text");
  if (!indicator || !text) return;

  indicator.classList.remove("is-online", "is-warning", "is-error");
  if (state === "online") indicator.classList.add("is-online");
  if (state === "warning") indicator.classList.add("is-warning");
  if (state === "error") indicator.classList.add("is-error");
  text.textContent = label;
}

function configureSupabase() {
  const url = SUPABASE_URL.trim();
  const key = SUPABASE_ANON_KEY.trim();

  if (
    !url.startsWith("https://") ||
    url.includes("YOUR_SUPABASE_PROJECT_URL") ||
    key.length < 30 ||
    key.includes("YOUR_SUPABASE_ANON_KEY")
  ) {
    configurationProblem = "Supabase is not configured. Add your project URL and anon key to script.js, then run the SQL setup.";
    setDatabaseStatus("Setup required", "warning");
    return false;
  }

  if (!window.supabase || typeof window.supabase.createClient !== "function") {
    configurationProblem = "The Supabase client could not be loaded. Check the Supabase CDN connection and try again.";
    setDatabaseStatus("Client unavailable", "error");
    return false;
  }

  try {
    supabaseClient = window.supabase.createClient(url, key, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
    supabaseConfigured = true;
    setDatabaseStatus("Connecting", "warning");
    return true;
  } catch (error) {
    configurationProblem = `Supabase could not be initialized: ${error.message || "Unknown configuration error."}`;
    setDatabaseStatus("Configuration error", "error");
    return false;
  }
}

function buildModeTabs() {
  const container = byId("mode-tabs");
  if (!container) return;

  const modes = [{ key: "overall", label: "Overall" }, ...GAME_MODES];
  container.replaceChildren();

  modes.forEach(mode => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `mode-tab${mode.key === activeMode ? " is-active" : ""}`;
    button.dataset.mode = mode.key;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", mode.key === activeMode ? "true" : "false");
    button.tabIndex = mode.key === activeMode ? 0 : -1;

    const icon = document.createElement("span");
    icon.className = "mode-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = `<svg viewBox="0 0 24 24">${ICON_PATHS[mode.key]}</svg>`;

    const label = document.createElement("span");
    label.textContent = mode.label;

    button.append(icon, label);
    container.append(button);
  });

  renderColumnHeadings();
}

function buildTierEditor() {
  const container = byId("tier-editor");
  if (!container) return;

  const choices = ["None", ...TIER_ORDER.filter(tier => tier !== "None")];
  container.innerHTML = GAME_MODES.map(mode => `
    <div class="tier-editor-field">
      <label for="tier-${mode.key}">${escapeHtml(mode.label)}</label>
      <select id="tier-${mode.key}" name="tier-${mode.key}">
        ${choices.map(tier => `<option value="${tier}">${tier === "None" ? "None — Unranked" : tier}</option>`).join("")}
      </select>
    </div>
  `).join("");
}

function bindControls() {
  byId("mode-tabs").addEventListener("click", event => {
    const tab = event.target.closest("[data-mode]");
    if (tab) setActiveMode(tab.dataset.mode);
  });

  byId("mode-tabs").addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const tabs = [...byId("mode-tabs").querySelectorAll("[role='tab']")];
    const current = tabs.indexOf(document.activeElement);
    if (current < 0) return;

    event.preventDefault();
    let next = current;
    if (event.key === "ArrowRight") next = (current + 1) % tabs.length;
    if (event.key === "ArrowLeft") next = (current - 1 + tabs.length) % tabs.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;
    tabs[next].focus();
    tabs[next].click();
  });

  byId("player-search").addEventListener("input", () => {
    currentPage = 0;
    renderLeaderboard();
  });

  byId("region-filters").addEventListener("click", event => {
    const button = event.target.closest("[data-region]");
    if (!button) return;
    activeRegion = button.dataset.region;
    setPressedGroup("#region-filters", "data-region", activeRegion);
    currentPage = 0;
    renderLeaderboard();
  });

  byId("edition-filters").addEventListener("click", event => {
    const button = event.target.closest("[data-edition]");
    if (!button) return;
    activeEdition = button.dataset.edition;
    setPressedGroup("#edition-filters", "data-edition", activeEdition);
    currentPage = 0;
    renderLeaderboard();
  });

  byId("page-prev").addEventListener("click", () => {
    if (currentPage > 0) {
      currentPage -= 1;
      renderLeaderboard();
    }
  });

  byId("page-next").addEventListener("click", () => {
    const pageCount = Math.ceil(getFilteredPlayers().length / PAGE_SIZE);
    if (currentPage + 1 < pageCount) {
      currentPage += 1;
      renderLeaderboard();
    }
  });

  byId("leaderboard-body").addEventListener("click", event => {
    const row = event.target.closest("[data-player-id]");
    if (row) openPlayerProfile(row.dataset.playerId);
  });

  byId("skin-platform-toggle").addEventListener("click", event => {
    const button = event.target.closest("[data-skin-platform]");
    if (!button) return;
    lookupEdition = button.dataset.skinPlatform;
    setPressedGroup("#skin-platform-toggle", "data-skin-platform", lookupEdition);
    byId("skin-ign").placeholder = lookupEdition === "Java"
      ? "Enter a Java username"
      : "Enter a Bedrock gamertag";
    byId("skin-input-error").textContent = "";
    byId("skin-input-error").classList.remove("is-error");
  });

  byId("skin-search-form").addEventListener("submit", event => {
    event.preventDefault();
    void searchSkin();
  });

  document.addEventListener("click", event => {
    const animationButton = event.target.closest("[data-viewer-target][data-viewer-animation]");
    if (animationButton) {
      setViewerAnimation(animationButton.dataset.viewerTarget, animationButton.dataset.viewerAnimation);
    }
  });

  byId("download-skin").addEventListener("click", () => {
    void downloadCurrentSkin();
  });

  document.querySelectorAll("[data-close-dialog]").forEach(button => {
    button.addEventListener("click", () => closeDialog(byId(button.dataset.closeDialog)));
  });

  [byId("profile-dialog"), byId("admin-dialog")].forEach(dialog => {
    dialog.addEventListener("click", event => {
      if (event.target === dialog) closeDialog(dialog);
    });
  });

  byId("profile-dialog").addEventListener("close", () => disposeViewer("profile"));

  byId("empty-admin-button").addEventListener("click", openAdminDialog);
  byId("admin-open").addEventListener("click", openAdminDialog);

  byId("admin-login-form").addEventListener("submit", event => {
    event.preventDefault();
    void signInAdmin();
  });

  byId("admin-denied-signout").addEventListener("click", signOutAdmin);
  byId("admin-signout").addEventListener("click", signOutAdmin);

  byId("admin-refresh").addEventListener("click", async () => {
    await loadPlayers({ quiet: true });
    showToast("Leaderboard data refreshed.", "success");
  });

  byId("admin-record-select").addEventListener("change", loadAdminPlayer);
  byId("admin-reset-button").addEventListener("click", resetPlayerForm);
  byId("player-editor-form").addEventListener("submit", event => {
    event.preventDefault();
    void savePlayer();
  });
  byId("admin-delete-button").addEventListener("click", () => {
    void deletePlayer();
  });

  window.addEventListener("pagehide", () => {
    disposeViewer("lookup");
    disposeViewer("profile");
  });
}

function setPressedGroup(selector, attribute, value) {
  document.querySelectorAll(`${selector} [${attribute}]`).forEach(button => {
    const active = button.getAttribute(attribute) === value;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function setActiveMode(modeKey) {
  const modes = new Set(["overall", ...GAME_MODES.map(mode => mode.key)]);
  if (!modes.has(modeKey)) return;

  activeMode = modeKey;
  currentPage = 0;

  document.querySelectorAll("#mode-tabs [role='tab']").forEach(tab => {
    const active = tab.dataset.mode === activeMode;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", active ? "true" : "false");
    tab.tabIndex = active ? 0 : -1;
  });

  renderColumnHeadings();
  renderLeaderboard();
}

function renderColumnHeadings() {
  if (!byId("column-primary")) return;

  byId("column-primary").textContent = activeMode === "overall" ? "Total points" : "Tier";
  byId("column-secondary").textContent = activeMode === "overall" ? "Combat title" : "Tier points";
}

function setupEmberCanvas() {
  const canvas = byId("ember-canvas");
  const context = canvas?.getContext("2d");
  if (!canvas || !context) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const particles = [];
  let width = window.innerWidth;
  let height = window.innerHeight;
  let pixelRatio = 1;
  let frameHandle = 0;
  let lastFrame = 0;

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.floor(width * pixelRatio);
    canvas.height = Math.floor(height * pixelRatio);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

    if (particles.length === 0) {
      for (let index = 0; index < 32; index += 1) {
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          size: 1.2 + Math.random() * 3.2,
          speed: 0.12 + Math.random() * 0.42,
          drift: (Math.random() - 0.5) * 0.24,
          alpha: 0.12 + Math.random() * 0.36,
          angle: Math.random() * Math.PI,
          spin: (Math.random() - 0.5) * 0.006,
          square: Math.random() > 0.48
        });
      }
    } else {
      particles.forEach(particle => {
        particle.x = Math.min(particle.x, width);
        particle.y = Math.min(particle.y, height);
      });
    }

    drawFrame(0, true);
  }

  function drawFrame(timestamp, staticFrame = false) {
    if (document.hidden) return;
    if (!staticFrame && timestamp - lastFrame < 1000 / 60) {
      frameHandle = window.requestAnimationFrame(nextFrame);
      return;
    }

    const delta = lastFrame ? Math.min((timestamp - lastFrame) / 16.67, 2) : 1;
    lastFrame = timestamp || lastFrame;
    context.clearRect(0, 0, width, height);

    particles.forEach(particle => {
      if (!staticFrame && !reducedMotion) {
        particle.y -= particle.speed * delta;
        particle.x += particle.drift * delta;
        particle.angle += particle.spin * delta;

        if (particle.y < -12) {
          particle.y = height + 8;
          particle.x = Math.random() * width;
        }
        if (particle.x < -12) particle.x = width + 8;
        if (particle.x > width + 12) particle.x = -8;
      }

      context.save();
      context.translate(particle.x, particle.y);
      context.rotate(particle.angle);
      context.globalAlpha = particle.alpha;
      context.fillStyle = "#ff3030";

      if (particle.square) {
        context.fillRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size);
      } else {
        context.beginPath();
        context.moveTo(0, -particle.size);
        context.lineTo(particle.size, 0);
        context.lineTo(0, particle.size);
        context.lineTo(-particle.size, 0);
        context.closePath();
        context.fill();
      }
      context.restore();
    });

    if (!staticFrame && !reducedMotion) {
      frameHandle = window.requestAnimationFrame(nextFrame);
    }
  }

  function nextFrame(timestamp) {
    drawFrame(timestamp, false);
  }

  function start() {
    if (document.hidden) return;
    window.cancelAnimationFrame(frameHandle);
    if (reducedMotion) {
      drawFrame(0, true);
      return;
    }
    frameHandle = window.requestAnimationFrame(nextFrame);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      window.cancelAnimationFrame(frameHandle);
      frameHandle = 0;
    } else {
      lastFrame = 0;
      start();
    }
  });

  window.addEventListener("resize", resize, { passive: true });
  resize();
  if (!reducedMotion) start();
}

function setupCardTilt() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

  document.querySelectorAll(".tilt-card").forEach(card => {
    card.addEventListener("pointermove", event => {
      const bounds = card.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width;
      const y = (event.clientY - bounds.top) / bounds.height;
      card.style.setProperty("--tilt-x", `${(0.5 - y) * 2.4}deg`);
      card.style.setProperty("--tilt-y", `${(x - 0.5) * 2.8}deg`);
    });

    card.addEventListener("pointerleave", () => {
      card.style.setProperty("--tilt-x", "0deg");
      card.style.setProperty("--tilt-y", "0deg");
    });
  });
}

function setupAvatarObserver() {
  if (!("IntersectionObserver" in window)) return;

  avatarObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      avatarObserver.unobserve(entry.target);
      const player = avatarPlayers.get(entry.target);
      if (player) void loadPlayerAvatar(entry.target, player);
    });
  }, { rootMargin: "160px 0px" });
}

function normalizeTier(value) {
  const raw = String(value ?? "None").trim().toUpperCase();
  const normalized = raw === "NONE" ? "None" : raw;
  return Object.prototype.hasOwnProperty.call(TIER_POINTS, normalized) ? normalized : "None";
}

function normalizePlayer(row) {
  let rawTiers = row.tiers;
  if (typeof rawTiers === "string") {
    try {
      rawTiers = JSON.parse(rawTiers);
    } catch {
      rawTiers = {};
    }
  }
  if (!rawTiers || typeof rawTiers !== "object" || Array.isArray(rawTiers)) rawTiers = {};

  const tiers = {};
  GAME_MODES.forEach(mode => {
    tiers[mode.key] = normalizeTier(rawTiers[mode.key]);
  });

  const platformValue = String(row.platform || "").toLowerCase();
  const platform = platformValue === "mcpe" || platformValue === "bedrock" ? "MCPE" : "Java";
  const regionValue = String(row.region || "").toUpperCase();

  return {
    id: String(row.id ?? ""),
    points: Number(rawTiers.points) || 0,
    ign: String(row.ign ?? "Unknown player").trim() || "Unknown player",
    platform,
    region: REGION_CODES.includes(regionValue) ? regionValue : "NA",
    tiers
  };
}

function getTier(player, modeKey) {
  return normalizeTier(player?.tiers?.[modeKey]);
}

function getTotalPoints(player) {
  if (player?.points) return player.points;
  if (player && playerScoreCache.has(player)) return playerScoreCache.get(player);

  const total = GAME_MODES.reduce((sum, mode) => sum + TIER_POINTS[getTier(player, mode.key)], 0);
  if (player) playerScoreCache.set(player, total);
  return total;
}

function getCombatTitle(points) {
  if (points >= 400) return "Combat Grandmaster";
  if (points >= 250) return "Combat Master";
  if (points >= 100) return "Combat Ace";
  if (points >= 50) return "Combat Specialist";
  return "Rookie";
}

function getTitleClass(title) {
  if (title === "Combat Grandmaster") return "title-grandmaster";
  if (title === "Combat Master") return "title-master";
  if (title === "Combat Ace") return "title-ace";
  if (title === "Combat Specialist") return "title-specialist";
  return "title-rookie";
}

function getFilteredPlayers() {
  const search = byId("player-search").value.trim().toLowerCase();

  const filtered = players.filter(player => {
    const matchesSearch = !search || player.ign.toLowerCase().includes(search);
    const matchesRegion = activeRegion === "all" || player.region === activeRegion;
    const matchesEdition = activeEdition === "all" || player.platform === activeEdition;
    return matchesSearch && matchesRegion && matchesEdition;
  });

  filtered.sort((a, b) => {
    if (activeMode === "overall") {
      return getTotalPoints(b) - getTotalPoints(a) ||
        a.ign.localeCompare(b.ign, undefined, { sensitivity: "base" });
    }

    const tierDifference = TIER_INDEX.get(getTier(a, activeMode)) - TIER_INDEX.get(getTier(b, activeMode));
    return tierDifference ||
      a.ign.localeCompare(b.ign, undefined, { sensitivity: "base" });
  });

  return filtered;
}

function createTierBadge(tier) {
  const badge = document.createElement("span");
  const safeTier = normalizeTier(tier);
  badge.className = `tier-badge tier-${safeTier.toLowerCase()}`;
  badge.textContent = safeTier;
  return badge;
}

function assignImageWithFallback(image, source, fallbacks = []) {
  const sources = [...new Set([source, ...fallbacks, LAST_RESORT_AVATAR])];
  let index = 0;

  image.onerror = () => {
    index += 1;
    if (index < sources.length) {
      image.src = sources[index];
    } else {
      image.onerror = null;
    }
  };

  image.src = sources[0];
}

function getJavaAvatarUrls(ign) {
  const name = encodeURIComponent(ign);
  return [
    `https://mc-heads.net/avatar/${name}/64`,
    `https://minotar.net/helm/${name}/64`,
    BEDROCK_FALLBACK_AVATAR,
    LAST_RESORT_AVATAR
  ];
}

function assignFallbackAvatar(image) {
  assignImageWithFallback(image, BEDROCK_FALLBACK_AVATAR, [LAST_RESORT_AVATAR]);
}

function attachPlayerAvatar(image, player, deferBedrock = true) {
  image.classList.add("player-avatar");
  image.loading = "lazy";
  image.decoding = "async";
  image.alt = `${player.ign} skin avatar`;
  image.src = LAST_RESORT_AVATAR;

  if (player.platform === "Java") {
    assignImageWithFallback(image, ...[getJavaAvatarUrls(player.ign)[0], getJavaAvatarUrls(player.ign).slice(1)]);
    return;
  }

  avatarPlayers.set(image, player);
  image.classList.add("is-loading");

  if (deferBedrock && avatarObserver) {
    avatarObserver.observe(image);
  } else {
    void loadPlayerAvatar(image, player);
  }
}

async function loadPlayerAvatar(image, player) {
  if (!image?.isConnected || image.dataset.avatarLoading === "true" || image.dataset.avatarLoaded === "true") return;

  if (player.platform === "Java") {
    const urls = getJavaAvatarUrls(player.ign);
    assignImageWithFallback(image, urls[0], urls.slice(1));
    image.dataset.avatarLoaded = "true";
    image.classList.remove("is-loading");
    return;
  }

  image.dataset.avatarLoading = "true";
  try {
    const source = await getBedrockAvatarSource(player);
    if (!image.isConnected) return;

    assignImageWithFallback(
      image,
      source,
      source === BEDROCK_FALLBACK_AVATAR ? [LAST_RESORT_AVATAR] : [BEDROCK_FALLBACK_AVATAR, LAST_RESORT_AVATAR]
    );
    image.dataset.avatarLoaded = "true";
  } catch {
    if (image.isConnected) {
      assignFallbackAvatar(image);
      image.dataset.avatarLoaded = "true";
    }
  } finally {
    image.dataset.avatarLoading = "false";
    image.classList.remove("is-loading");
  }
}

function createPlayerRow(player, position) {
  const row = document.createElement("button");
  row.type = "button";
  row.className = "player-row";
  row.dataset.playerId = player.id;

  const rank = document.createElement("span");
  rank.className = "rank-number";
  rank.textContent = String(position);

  const identity = document.createElement("span");
  identity.className = "player-identity-cell";

  const avatar = document.createElement("img");
  attachPlayerAvatar(avatar, player, true);

  const nameWrap = document.createElement("span");
  nameWrap.className = "player-name-wrap";

  const name = document.createElement("span");
  name.className = "player-name";
  name.textContent = player.ign;

  const subtitle = document.createElement("span");
  subtitle.className = "player-row-subtitle";
  subtitle.textContent = "Open player profile";

  nameWrap.append(name, subtitle);
  identity.append(avatar, nameWrap);

  const region = document.createElement("span");
  region.className = "region-tag";
  region.textContent = player.region;

  const edition = document.createElement("span");
  edition.className = `platform-tag ${player.platform === "Java" ? "is-java" : "is-mcpe"}`;
  edition.textContent = player.platform === "Java" ? "JAVA" : "MCPE";

  const primary = document.createElement("span");
  primary.className = "row-main-value";

  const secondary = document.createElement("span");
  secondary.className = "row-main-value";

  if (activeMode === "overall") {
    const points = getTotalPoints(player);
    const score = document.createElement("span");
    score.className = "overall-score";
    score.textContent = String(points);

    const suffix = document.createElement("span");
    suffix.className = "points-suffix";
    suffix.textContent = "pts";
    primary.append(score, suffix);

    const title = document.createElement("span");
    title.className = `title-badge ${getTitleClass(getCombatTitle(points))}`;
    title.textContent = getCombatTitle(points);
    secondary.append(title);
  } else {
    const tier = getTier(player, activeMode);
    primary.append(createTierBadge(tier));

    const points = document.createElement("span");
    points.className = "points-suffix";
    points.textContent = `${TIER_POINTS[tier]} pts`;
    secondary.append(points);
  }

  row.setAttribute(
    "aria-label",
    `Open ${player.ign}'s ${player.platform} profile. Position ${position}.`
  );

  row.append(rank, identity, region, edition, primary, secondary);
  return row;
}

function renderSkeletonRows() {
  const body = byId("leaderboard-body");
  body.innerHTML = Array.from({ length: 6 }, () => `
    <div class="skeleton-row" aria-hidden="true">
      <span class="skeleton short"></span>
      <span class="skeleton identity-skeleton"><span class="skeleton avatar-skeleton"></span><span class="skeleton long"></span></span>
      <span class="skeleton medium"></span>
      <span class="skeleton medium"></span>
      <span class="skeleton medium"></span>
      <span class="skeleton long"></span>
    </div>
  `).join("");

  byId("empty-state").hidden = true;
  byId("pagination").hidden = true;
  byId("result-count").textContent = "Loading players…";
}

function renderLeaderboard() {
  const body = byId("leaderboard-body");
  const emptyState = byId("empty-state");
  const filtered = getFilteredPlayers();
  const total = filtered.length;
  const pageCount = Math.ceil(total / PAGE_SIZE);

  if (pageCount === 0) {
    currentPage = 0;
  } else {
    currentPage = Math.min(currentPage, pageCount - 1);
  }

  byId("result-count").textContent = `${total.toLocaleString()} player${total === 1 ? "" : "s"}`;

  const status = byId("leaderboard-status");
  status.classList.toggle("is-error", Boolean(lastLoadError || configurationProblem));

  if (configurationProblem) {
    status.textContent = configurationProblem;
  } else if (lastLoadError) {
    status.textContent = `Leaderboard load failed: ${lastLoadError}`;
  } else if (!players.length) {
    status.textContent = supabaseConfigured ? "Live database connected. No player records have been added yet." : "Waiting for Supabase configuration.";
  } else {
    status.textContent = "Live rankings synced from Supabase.";
  }

  if (total === 0) {
    body.replaceChildren();
    emptyState.hidden = false;
    byId("pagination").hidden = true;
    byId("empty-admin-button").hidden = !supabaseClient;

    if (configurationProblem) {
      byId("empty-title").textContent = "Connect the leaderboard";
      byId("empty-copy").textContent = "Add your Supabase URL and anon key in script.js, then use the setup instructions.";
    } else if (lastLoadError) {
      byId("empty-title").textContent = "Rankings could not be loaded";
      byId("empty-copy").textContent = "Check the Supabase table, connection, and Row Level Security policies.";
    } else if (!players.length) {
      byId("empty-title").textContent = "No players have been ranked yet";
      byId("empty-copy").textContent = "An administrator can add the first player from the admin panel.";
    } else {
      byId("empty-title").textContent = "No matching players";
      byId("empty-copy").textContent = "Try changing your search or filters.";
    }
    return;
  }

  emptyState.hidden = true;
  const start = currentPage * PAGE_SIZE;
  const pagePlayers = filtered.slice(start, start + PAGE_SIZE);
  const fragment = document.createDocumentFragment();

  pagePlayers.forEach((player, index) => {
    fragment.append(createPlayerRow(player, start + index + 1));
  });

  body.replaceChildren(fragment);

  const pagination = byId("pagination");
  pagination.hidden = pageCount <= 1;
  byId("page-prev").disabled = currentPage <= 0;
  byId("page-next").disabled = currentPage + 1 >= pageCount;
  byId("page-indicator").textContent =
    `Page ${currentPage + 1} of ${pageCount} · ${start + 1}–${Math.min(start + PAGE_SIZE, total)} of ${total}`;
}

function updateStats() {
  byId("stat-players").textContent = players.length.toLocaleString();
  byId("stat-modes").textContent = String(GAME_MODES.length);

  if (!players.length) {
    byId("stat-top-player").textContent = "—";
    return;
  }

  const topPlayer = [...players].sort((a, b) =>
    getTotalPoints(b) - getTotalPoints(a) ||
    a.ign.localeCompare(b.ign, undefined, { sensitivity: "base" })
  )[0];

  byId("stat-top-player").textContent = `${topPlayer.ign} · ${getTotalPoints(topPlayer)} pts`;
}

async function loadPlayers(options = {}) {
  const quiet = Boolean(options.quiet);
  const requestId = ++latestLoadRequest;

  if (!supabaseClient) {
    players = [];
    updateStats();
    renderLeaderboard();
    return false;
  }

  if (!quiet) {
    renderSkeletonRows();
    setDatabaseStatus("Connecting", "warning");
  }

  try {
    const { data, error } = await supabaseClient
      .from("players")
      .select("id, ign, platform, region, tiers, created_at, updated_at")
      .order("ign", { ascending: true })
      .limit(1000);

    if (requestId !== latestLoadRequest) return false;
    if (error) throw error;

    players = (data || []).map(normalizePlayer);
    lastLoadError = "";
    setDatabaseStatus("Live data", "online");
    updateStats();
    renderLeaderboard();
    refreshAdminPlayerOptions();
    return true;
  } catch (error) {
    if (requestId !== latestLoadRequest) return false;

    players = [];
    lastLoadError = error?.message || "Unknown database error.";
    setDatabaseStatus("Database error", "error");
    updateStats();
    renderLeaderboard();
    return false;
  }
}

/* Skin lookup helpers */

function normalizeBedrockName(value) {
  const trimmed = String(value ?? "").trim();
  return trimmed.startsWith(".") ? trimmed.slice(1).trim() : trimmed;
}

function validatePlayerName(value, edition) {
  const entered = String(value ?? "").trim();

  if (!entered) {
    return { valid: false, message: "Enter a username or gamertag first." };
  }

  if (edition === "Java") {
    if (!/^[A-Za-z0-9_]{1,16}$/.test(entered)) {
      return { valid: false, message: "Java usernames must be 1–16 characters using letters, numbers, or underscores." };
    }
    return { valid: true, name: entered };
  }

  const clean = normalizeBedrockName(entered);
  if (!clean) {
    return { valid: false, message: "Enter a Bedrock gamertag without a standalone prefix." };
  }

  if (clean.length > 32 || /[\u0000-\u001f\u007f\/\\?#%<>]/.test(clean)) {
    return { valid: false, message: "Enter a valid Bedrock gamertag with up to 32 characters." };
  }

  return { valid: true, name: clean };
}

function withGeyserLookupLimit(task) {
  return new Promise((resolve, reject) => {
    geyserLookupQueue.push({ task, resolve, reject });
    drainGeyserQueue();
  });
}

function drainGeyserQueue() {
  while (geyserActiveLookups < MAX_GLYPH_LOOKUPS && geyserLookupQueue.length) {
    const item = geyserLookupQueue.shift();
    geyserActiveLookups += 1;

    Promise.resolve()
      .then(item.task)
      .then(item.resolve, item.reject)
      .finally(() => {
        geyserActiveLookups -= 1;
        drainGeyserQueue();
      });
  }
}

async function fetchJsonWithTimeout(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method: "GET",
      mode: "cors",
      headers: { Accept: "application/json" },
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error(`Lookup request returned ${response.status}.`);
    }

    return await response.json();
  } finally {
    window.clearTimeout(timeout);
  }
}

function extractUuid(data) {
  const value = typeof data === "string"
    ? data
    : data?.uuid ?? data?.UUID ?? data?.id ?? data?.java_uuid ?? data?.javaUuid;

  if (typeof value !== "string") return "";
  const cleaned = value.trim();
  return /^[0-9a-f-]{16,40}$/i.test(cleaned) ? cleaned : "";
}

function extractXuid(data) {
  const value = typeof data === "string" || typeof data === "number"
    ? String(data)
    : data?.xuid ?? data?.XUID ?? data?.id;

  if (value === undefined || value === null) return "";
  const cleaned = String(value).trim();
  return /^\d{1,20}$/.test(cleaned) ? cleaned : "";
}

function extractTextureId(data) {
  const candidates = [
    data?.texture_id,
    data?.textureId,
    data?.skin?.texture_id,
    data?.skin?.textureId,
    data?.textures?.SKIN?.url,
    data?.textures?.skin?.url,
    data?.skin_url,
    data?.skinUrl,
    data?.texture
  ];

  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const match = candidate.match(/[a-f0-9]{32,64}/i);
    if (match) return match[0];
  }

  return "";
}

async function fetchGeyserNameData(name) {
  const encoded = encodeURIComponent(name);
  const root = "https://api.geysermc.org/v2";

  const results = await Promise.allSettled([
    fetchJsonWithTimeout(`${root}/utils/uuid/bedrock_or_java/${encoded}`),
    fetchJsonWithTimeout(`${root}/skin/${encoded}`),
    fetchJsonWithTimeout(`${root}/xbox/xuid/${encoded}`)
  ]);

  return {
    uuidData: results[0].status === "fulfilled" ? results[0].value : null,
    skinData: results[1].status === "fulfilled" ? results[1].value : null,
    xuidData: results[2].status === "fulfilled" ? results[2].value : null
  };
}

async function resolveBedrockSkin(name) {
  return withGeyserLookupLimit(async () => {
    const safeName = normalizeBedrockName(name);
    let response = await fetchGeyserNameData(safeName);
    let uuid = extractUuid(response.uuidData);
    let xuid = extractXuid(response.xuidData);
    let textureId = extractTextureId(response.skinData);

    // A leading dot is used by some Floodgate setups. Try it once only when
    // the clean gamertag produced no public identity or skin data.
    if (!uuid && !textureId && !safeName.startsWith(".")) {
      const prefixedResponse = await fetchGeyserNameData(`.${safeName}`);
      uuid = extractUuid(prefixedResponse.uuidData) || uuid;
      xuid = extractXuid(prefixedResponse.xuidData) || xuid;
      textureId = extractTextureId(prefixedResponse.skinData) || textureId;
      response = prefixedResponse;
    }

    if (!textureId && uuid) {
      try {
        const byUuid = await fetchJsonWithTimeout(
          `https://api.geysermc.org/v2/skin/${encodeURIComponent(uuid)}`
        );
        textureId = extractTextureId(byUuid);
      } catch {
        // A UUID skin lookup is an optional fallback. Continue with Steve if it fails.
      }
    }

    const textureUrl = textureId
      ? `https://textures.minecraft.net/texture/${textureId}`
      : "";

    return {
      name: safeName,
      platform: "MCPE",
      uuid,
      xuid,
      textureId,
      textureUrl,
      skinCandidates: textureUrl ? [textureUrl, ...JAVA_FALLBACK_SKINS] : [...JAVA_FALLBACK_SKINS],
      isFallback: !textureUrl
    };
  });
}

function resolveSkin(ign, edition) {
  const name = edition === "MCPE" ? normalizeBedrockName(ign) : String(ign).trim();
  const cacheKey = `${edition}:${name.toLowerCase()}`;

  if (skinCache.has(cacheKey)) {
    return Promise.resolve(skinCache.get(cacheKey));
  }

  if (edition === "Java") {
    const encoded = encodeURIComponent(name);
    const result = {
      name,
      platform: "Java",
      uuid: "",
      xuid: "",
      textureId: "",
      textureUrl: "",
      skinCandidates: [
        `https://mc-heads.net/skin/${encoded}`,
        `https://minotar.net/skin/${encoded}`,
        ...JAVA_FALLBACK_SKINS
      ],
      isFallback: false
    };
    skinCache.set(cacheKey, result);
    return Promise.resolve(result);
  }

  const pending = resolveBedrockSkin(name)
    .catch(() => ({
      name,
      platform: "MCPE",
      uuid: "",
      xuid: "",
      textureId: "",
      textureUrl: "",
      skinCandidates: [...JAVA_FALLBACK_SKINS],
      isFallback: true
    }))
    .then(result => {
      skinCache.set(cacheKey, result);
      return result;
    });

  skinCache.set(cacheKey, pending);
  return pending;
}

function createFaceAvatar(textureUrl) {
  if (faceCache.has(textureUrl)) return Promise.resolve(faceCache.get(textureUrl));

  const pending = new Promise((resolve, reject) => {
    const image = new Image();
    const timeout = window.setTimeout(() => reject(new Error("Skin texture timed out.")), 10000);

    image.crossOrigin = "anonymous";
    image.onload = () => {
      window.clearTimeout(timeout);

      try {
        const width = image.naturalWidth;
        const height = image.naturalHeight;
        const scale = Math.max(1, Math.floor(width / 64));

        if (width < 16 * scale || height < 16 * scale) {
          throw new Error("The skin texture does not contain a standard face.");
        }

        const canvas = document.createElement("canvas");
        canvas.width = 64;
        canvas.height = 64;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas is unavailable.");

        context.imageSmoothingEnabled = false;
        context.drawImage(image, 8 * scale, 8 * scale, 8 * scale, 8 * scale, 0, 0, 64, 64);

        // Draw the outer head layer when the texture uses the standard layout.
        if (width >= 48 * scale && height >= 16 * scale) {
          context.drawImage(image, 40 * scale, 8 * scale, 8 * scale, 8 * scale, 0, 0, 64, 64);
        }

        resolve(canvas.toDataURL("image/png"));
      } catch (error) {
        reject(error);
      }
    };

    image.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error("Skin texture could not be read."));
    };

    image.src = textureUrl;
  });

  faceCache.set(textureUrl, pending);
  pending.catch(() => faceCache.delete(textureUrl));
  return pending;
}

async function getBedrockAvatarSource(player) {
  const key = `MCPE:${normalizeBedrockName(player.ign).toLowerCase()}`;
  if (avatarCache.has(key)) return avatarCache.get(key);

  const pending = (async () => {
    const skin = await resolveSkin(player.ign, "MCPE");

    if (skin.textureUrl) {
      try {
        return await createFaceAvatar(skin.textureUrl);
      } catch {
        // If the skin texture is unavailable to canvas, try a public profile avatar.
      }
    }

    if (skin.uuid) {
      return `https://mc-heads.net/avatar/${encodeURIComponent(skin.uuid)}/64`;
    }

    return BEDROCK_FALLBACK_AVATAR;
  })();

  avatarCache.set(key, pending);
  try {
    const source = await pending;
    avatarCache.set(key, source);
    return source;
  } catch {
    avatarCache.set(key, BEDROCK_FALLBACK_AVATAR);
    return BEDROCK_FALLBACK_AVATAR;
  }
}

/* skinview3d viewer lifecycle */

function ensureViewer(key, canvasId, shellId) {
  if (viewerInstances.has(key)) return viewerInstances.get(key);

  const canvas = byId(canvasId);
  const shell = byId(shellId);

  if (!canvas || !shell || !window.skinview3d?.SkinViewer) {
    return null;
  }

  const bounds = shell.getBoundingClientRect();
  let viewer;

  try {
    viewer = new window.skinview3d.SkinViewer({
      canvas,
      width: Math.max(180, Math.round(bounds.width || 300)),
      height: Math.max(220, Math.round(bounds.height || 290))
    });

    viewer.controls.enableRotate = true;
    viewer.controls.enableZoom = true;
    viewer.controls.enablePan = false;
  } catch {
    return null;
  }

  const state = {
    viewer,
    canvas,
    shell,
    resizeObserver: null,
    animation: "idle",
    skinUrl: ""
  };

  if ("ResizeObserver" in window) {
    state.resizeObserver = new ResizeObserver(() => resizeViewer(state));
    state.resizeObserver.observe(shell);
  }

  viewerInstances.set(key, state);
  requestAnimationFrame(() => resizeViewer(state));
  return state;
}

function resizeViewer(state) {
  if (!state || !state.viewer || !state.shell) return;
  const bounds = state.shell.getBoundingClientRect();
  if (bounds.width < 1 || bounds.height < 1) return;

  try {
    if (typeof state.viewer.setSize === "function") {
      state.viewer.setSize(Math.round(bounds.width), Math.round(bounds.height));
    }
  } catch {
    // Resizing is best effort; the viewer continues at its current canvas size.
  }
}

function applyViewerAnimation(state, animationName) {
  if (!state?.viewer) return;

  if (animationName === "pause") {
    state.viewer.animation = null;
    return;
  }

  const constructors = {
    idle: window.skinview3d?.IdleAnimation,
    walk: window.skinview3d?.WalkingAnimation,
    run: window.skinview3d?.RunningAnimation
  };

  let Animation = constructors[animationName];
  if (!Animation && animationName === "run") Animation = constructors.walk;

  try {
    state.viewer.animation = Animation ? new Animation() : null;
  } catch {
    state.viewer.animation = null;
  }
}

function setViewerAnimation(key, animationName) {
  const state = viewerInstances.get(key);
  if (!state) return;

  state.animation = animationName;
  applyViewerAnimation(state, animationName);

  document.querySelectorAll(`[data-viewer-target="${key}"]`).forEach(button => {
    const active = button.dataset.viewerAnimation === animationName;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  });
}

function setViewerBusy(key, busy, message = "Loading 3D skin…") {
  const state = viewerInstances.get(key);
  if (!state) return;

  const loader = state.shell.querySelector(".viewer-loader");
  if (!loader) return;

  loader.hidden = !busy;
  const text = loader.querySelector(".viewer-loader-text");
  if (text) text.textContent = message;
}

async function loadViewerSkin(state, candidates) {
  if (!state?.viewer) throw new Error("The 3D viewer is unavailable.");

  let lastError = null;

  for (const url of candidates) {
    try {
      await state.viewer.loadSkin(url);
      state.skinUrl = url;
      applyViewerAnimation(state, state.animation);
      return url;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("No skin texture could be loaded.");
}

function disposeViewer(key) {
  const state = viewerInstances.get(key);
  if (!state) return;

  state.resizeObserver?.disconnect();

  try {
    if (typeof state.viewer.dispose === "function") state.viewer.dispose();
  } catch {
    // Cleanup is best effort.
  }

  viewerInstances.delete(key);
}

function initializeLookupViewer() {
  const state = ensureViewer("lookup", "lookup-canvas", "lookup-viewer-shell");
  if (!state) {
    byId("lookup-status").textContent = "The 3D viewer could not load. Check the skinview3d CDN connection.";
    return;
  }

  setViewerBusy("lookup", true, "Loading default skin…");
  loadViewerSkin(state, JAVA_FALLBACK_SKINS)
    .then(() => setViewerBusy("lookup", false))
    .catch(() => {
      setViewerBusy("lookup", false);
      byId("lookup-status").textContent = "The 3D skin service is unavailable right now.";
    });
}

async function searchSkin() {
  const input = byId("skin-ign");
  const errorElement = byId("skin-input-error");
  const searchButton = byId("skin-search-button");
  const entered = input.value;
  const validation = validatePlayerName(entered, lookupEdition);

  errorElement.textContent = "";
  errorElement.classList.remove("is-error");

  if (!validation.valid) {
    errorElement.textContent = validation.message;
    errorElement.classList.add("is-error");
    showToast(validation.message, "error");
    input.focus();
    return;
  }

  const name = validation.name;
  const state = ensureViewer("lookup", "lookup-canvas", "lookup-viewer-shell");

  if (!state) {
    const message = "The 3D viewer is unavailable. Check the skinview3d CDN connection.";
    byId("lookup-status").textContent = message;
    showToast(message, "error");
    return;
  }

  searchButton.disabled = true;
  searchButton.textContent = "Searching…";
  byId("lookup-name").textContent = name;
  byId("lookup-edition").textContent = lookupEdition === "Java" ? "JAVA EDITION" : "MCPE / BEDROCK";
  byId("lookup-edition").classList.toggle("is-java", lookupEdition === "Java");
  byId("lookup-avatar").alt = `${name} skin avatar`;
  byId("lookup-status").textContent = lookupEdition === "MCPE"
    ? "Resolving the public Bedrock skin…"
    : "Loading the Java skin texture…";
  byId("download-skin").disabled = true;
  currentLookup = null;
  setViewerBusy("lookup", true, "Resolving player skin…");

  try {
    const skin = await resolveSkin(name, lookupEdition);
    const loadedUrl = await loadViewerSkin(state, skin.skinCandidates);

    currentLookup = {
      ...skin,
      name,
      platform: lookupEdition,
      loadedSkinUrl: loadedUrl
    };

    const avatar = byId("lookup-avatar");
    const playerLike = { ign: name, platform: lookupEdition };
    avatarPlayers.set(avatar, playerLike);
    await loadPlayerAvatar(avatar, playerLike);

    const usedFallback = loadedUrl !== skin.skinCandidates[0] || skin.isFallback;
    let message = "Skin loaded. Drag the model to rotate and scroll to zoom.";

    if (lookupEdition === "MCPE" && skin.isFallback) {
      message = "No linked public Bedrock skin texture was found. Showing the default Steve skin.";
    } else if (usedFallback) {
      message = "The requested texture was unavailable. A default skin is being shown.";
    }

    byId("lookup-status").textContent = message;
    byId("download-skin").disabled = false;
    setViewerBusy("lookup", false);
    showToast(`Skin preview loaded for ${name}.`, "success");
  } catch (error) {
    setViewerBusy("lookup", false);
    byId("lookup-status").textContent = error?.message || "The skin could not be loaded.";
    showToast("The skin could not be loaded. Please try again.", "error");
  } finally {
    searchButton.disabled = false;
    searchButton.textContent = "Search Skin";
  }
}

async function downloadCurrentSkin() {
  if (!currentLookup?.loadedSkinUrl) {
    showToast("Search for a skin before downloading.", "error");
    return;
  }

  const button = byId("download-skin");
  button.disabled = true;
  button.textContent = "Preparing download…";

  try {
    const response = await fetch(currentLookup.loadedSkinUrl, {
      mode: "cors",
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error(`Download request returned ${response.status}.`);
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    const safeName = currentLookup.name
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "minecraft-skin";

    anchor.href = objectUrl;
    anchor.download = `${safeName}-skin.png`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1200);

    showToast("Skin download started.", "success");
  } catch {
    showToast("The skin could not be downloaded from its source. Try again later.", "error");
  } finally {
    button.disabled = !currentLookup;
    button.textContent = "Download Skin (.PNG)";
  }
}

/* Player profiles */

function openDialog(dialog) {
  if (!dialog) return;
  if (typeof dialog.showModal === "function") {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute("open", "");
  }
}

function closeDialog(dialog) {
  if (!dialog) return;
  if (typeof dialog.close === "function" && dialog.open) {
    dialog.close();
  } else {
    dialog.removeAttribute("open");
  }
}

function openPlayerProfile(playerId) {
  const player = players.find(item => item.id === playerId);
  if (!player) return;

  const total = getTotalPoints(player);
  const title = getCombatTitle(total);
  const profileContent = byId("profile-content");

  byId("profile-modal-title").textContent = "Player profile";

  const tierCards = GAME_MODES.map(mode => {
    const tier = getTier(player, mode.key);
    return `
      <div class="profile-tier-card">
        <span>${escapeHtml(mode.label)}</span>
        <span class="tier-badge tier-${tier.toLowerCase()}">${tier}</span>
      </div>
    `;
  }).join("");

  profileContent.innerHTML = `
    <div class="profile-layout">
      <div class="profile-visual">
        <div id="profile-viewer-shell" class="viewer-shell profile-viewer-shell">
          <canvas id="profile-canvas" aria-label="Interactive 3D skin for ${escapeHtml(player.ign)}. Drag to rotate and scroll to zoom."></canvas>
          <div class="viewer-loader">
            <span class="loader-ring" aria-hidden="true"></span>
            <span class="viewer-loader-text">Resolving player skin…</span>
          </div>
        </div>
        <p id="profile-skin-status" class="profile-skin-status" aria-live="polite">Loading the public skin texture…</p>
        <div class="animation-controls" role="group" aria-label="Player profile skin animation">
          <button type="button" class="animation-button is-active" data-viewer-target="profile" data-viewer-animation="idle" aria-pressed="true">Idle</button>
          <button type="button" class="animation-button" data-viewer-target="profile" data-viewer-animation="walk" aria-pressed="false">Walk</button>
          <button type="button" class="animation-button" data-viewer-target="profile" data-viewer-animation="run" aria-pressed="false">Run</button>
          <button type="button" class="animation-button" data-viewer-target="profile" data-viewer-animation="pause" aria-pressed="false">Pause</button>
        </div>
      </div>

      <div class="profile-summary">
        <div class="profile-identity">
          <img id="profile-avatar" class="profile-avatar" alt="${escapeHtml(player.ign)} skin avatar" src="${LAST_RESORT_AVATAR}">
          <div>
            <h3>${escapeHtml(player.ign)}</h3>
            <div class="profile-tags">
              <span class="platform-tag ${player.platform === "Java" ? "is-java" : "is-mcpe"}">${player.platform === "Java" ? "JAVA EDITION" : "MCPE / BEDROCK"}</span>
              <span class="region-tag">${escapeHtml(player.region)}</span>
            </div>
          </div>
        </div>

        <div class="profile-stats">
          <div class="profile-stat-card">
            <span>Total points</span>
            <strong class="profile-points">${total}</strong>
          </div>
          <div class="profile-stat-card">
            <span>Combat title</span>
            <strong class="${getTitleClass(title)}">${escapeHtml(title)}</strong>
          </div>
        </div>

        <div class="tier-grid-heading">
          <h4>Game mode tiers</h4>
          <span>${GAME_MODES.length} competitive modes</span>
        </div>
        <div class="profile-tier-grid">${tierCards}</div>
      </div>
    </div>
  `;

  openDialog(byId("profile-dialog"));

  const state = ensureViewer("profile", "profile-canvas", "profile-viewer-shell");
  if (!state) {
    byId("profile-skin-status").textContent = "The 3D viewer could not load. Check the skinview3d CDN connection.";
    return;
  }

  requestAnimationFrame(() => resizeViewer(state));

  const avatar = byId("profile-avatar");
  void loadPlayerAvatar(avatar, player);

  setViewerBusy("profile", true, "Resolving player skin…");

  resolveSkin(player.ign, player.platform)
    .then(async skin => {
      const loadedUrl = await loadViewerSkin(state, skin.skinCandidates);
      if (!byId("profile-dialog").open) return;

      const usedFallback = loadedUrl !== skin.skinCandidates[0] || skin.isFallback;
      byId("profile-skin-status").textContent =
        skin.platform === "MCPE" && skin.isFallback
          ? "No linked public Bedrock skin was found. Showing the default Steve skin."
          : usedFallback
            ? "The requested texture was unavailable. Showing a default skin."
            : "Public skin loaded. Drag to rotate and scroll to zoom.";

      setViewerBusy("profile", false);
    })
    .catch(() => {
      setViewerBusy("profile", false);
      if (byId("profile-dialog").open) {
        byId("profile-skin-status").textContent = "The skin could not be loaded right now.";
      }
    });
}

/* Supabase Auth and admin-only player management */

function setAdminMessage(message, state = "") {
  const element = byId("admin-message");
  if (!element) return;
  element.textContent = message;
  element.classList.toggle("is-success", state === "success");
  element.classList.toggle("is-error", state === "error");
}

function showAdminLoginError(message) {
  byId("admin-login-error").textContent = message;
}

function initializeAdminAuth() {
  const warning = byId("admin-config-warning");
  const loginPanel = byId("admin-login-panel");

  if (!supabaseClient) {
    warning.textContent = configurationProblem || "Configure Supabase before signing in.";
    warning.hidden = false;
    loginPanel.hidden = true;
    byId("admin-denied-panel").hidden = true;
    byId("admin-panel").hidden = true;
    return;
  }

  warning.hidden = true;
  loginPanel.hidden = false;

  const authListener = supabaseClient.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(() => {
      void syncAdminSession(session);
    }, 0);
  });

  void supabaseClient.auth.getSession().then(({ data, error }) => {
    if (error) {
      showAdminLoginError("Could not check the current session. Try signing in again.");
      return;
    }
    void syncAdminSession(data?.session || null);
  });

  // Retain the subscription reference for debugging and future cleanup.
  window.__arenaAuthSubscription = authListener?.data?.subscription || null;
}

async function syncAdminSession(session) {
  const version = ++adminCheckVersion;

  if (!session || !supabaseClient) {
    byId("admin-login-panel").hidden = !supabaseClient;
    byId("admin-denied-panel").hidden = true;
    byId("admin-panel").hidden = true;
    return false;
  }

  byId("admin-login-panel").hidden = true;
  byId("admin-denied-panel").hidden = true;
  byId("admin-panel").hidden = true;
  showAdminLoginError("");

  const userId = session.user?.id;
  if (!userId) return false;

  try {
    const { data, error } = await supabaseClient
      .from("app_admins")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();

    if (version !== adminCheckVersion) return false;

    if (error) {
      byId("admin-denied-copy").textContent =
        "Admin access could not be verified. Check that the app_admins table and its Row Level Security policies are installed.";
      byId("admin-denied-panel").hidden = false;
      return false;
    }

    if (!data) {
      byId("admin-denied-copy").textContent =
        "This signed-in account is not on the administrator allowlist. Ask a project owner to grant access.";
      byId("admin-denied-panel").hidden = false;
      return false;
    }

    byId("admin-user-email").textContent = session.user.email || "Signed-in administrator";
    byId("admin-panel").hidden = false;
    byId("admin-login-panel").hidden = true;
    byId("admin-denied-panel").hidden = true;
    refreshAdminPlayerOptions();
    return true;
  } catch {
    if (version !== adminCheckVersion) return false;
    byId("admin-denied-copy").textContent =
      "Admin access could not be verified. Check your connection and Supabase table policies.";
    byId("admin-denied-panel").hidden = false;
    return false;
  }
}

function openAdminDialog() {
  openDialog(byId("admin-dialog"));

  if (!supabaseClient) {
    byId("admin-config-warning").textContent =
      configurationProblem || "Configure Supabase before using the admin panel.";
    byId("admin-config-warning").hidden = false;
    byId("admin-login-panel").hidden = true;
    byId("admin-denied-panel").hidden = true;
    byId("admin-panel").hidden = true;
  }
}

async function signInAdmin() {
  if (!supabaseClient) {
    showAdminLoginError("Supabase is not configured.");
    return;
  }

  const email = byId("admin-email").value.trim();
  const password = byId("admin-password").value;
  const button = byId("admin-login-submit");

  button.disabled = true;
  button.textContent = "Signing in…";
  showAdminLoginError("");

  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;

    const isAdmin = await syncAdminSession(data.session);
    if (isAdmin) {
      byId("admin-password").value = "";
      showToast("Administrator access verified.", "success");
    }
  } catch (error) {
    showAdminLoginError(error?.message || "Sign-in failed. Check your email and password.");
  } finally {
    button.disabled = false;
    button.textContent = "Sign in securely";
  }
}

async function signOutAdmin() {
  if (!supabaseClient) return;

  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    showToast("Sign-out failed. Please try again.", "error");
    return;
  }

  await syncAdminSession(null);
  showToast("Signed out.", "success");
}

function refreshAdminPlayerOptions() {
  const select = byId("admin-record-select");
  if (!select) return;

  const previous = select.value || byId("admin-record-id").value;
  select.replaceChildren(new Option("Create a new player", ""));

  players.forEach(player => {
    const option = new Option(`${player.ign} · ${player.platform}`, player.id);
    select.append(option);
  });

  if (previous && players.some(player => player.id === previous)) {
    select.value = previous;
  }
}

function loadAdminPlayer() {
  const id = byId("admin-record-select").value;
  if (!id) {
    resetPlayerForm();
    return;
  }

  const player = players.find(item => item.id === id);
  if (!player) return;

  byId("admin-record-id").value = player.id;
  byId("admin-ign").value = player.ign;
  byId("admin-platform").value = player.platform;
  byId("admin-region").value = player.region;

  GAME_MODES.forEach(mode => {
    const select = byId(`tier-${mode.key}`);
    if (select) select.value = getTier(player, mode.key);
  });

  byId("admin-delete-button").disabled = false;
  byId("admin-save-button").textContent = "Update player";
  setAdminMessage(`Editing ${player.ign}.`);
}

function resetPlayerForm() {
  const form = byId("player-editor-form");
  form.reset();
  byId("admin-record-id").value = "";
  byId("admin-record-select").value = "";
  byId("admin-platform").value = "Java";
  byId("admin-region").value = "NA";
  byId("admin-delete-button").disabled = true;
  byId("admin-save-button").textContent = "Add player";
  setAdminMessage("");
}

async function savePlayer() {
  if (!supabaseClient) {
    setAdminMessage("Supabase is not configured.", "error");
    return;
  }

  const ign = byId("admin-ign").value.trim();
  const platform = byId("admin-platform").value;
  const region = byId("admin-region").value;
  const validation = validatePlayerName(ign, platform);

  if (!validation.valid) {
    setAdminMessage(validation.message, "error");
    return;
  }

  const tiers = {};
  GAME_MODES.forEach(mode => {
    tiers[mode.key] = normalizeTier(byId(`tier-${mode.key}`).value);
  });

  const payload = {
    ign,
    platform,
    region,
    tiers
  };

  const recordId = byId("admin-record-id").value;
  const saveButton = byId("admin-save-button");
  saveButton.disabled = true;
  setAdminMessage(recordId ? "Updating player…" : "Adding player…");

  try {
    let query = recordId
      ? supabaseClient.from("players").update(payload).eq("id", recordId)
      : supabaseClient.from("players").insert(payload);

    const { error } = await query;
    if (error) {
      if (error.code === "23505") {
        throw new Error("A player with this IGN and edition already exists.");
      }
      throw error;
    }

    await loadPlayers({ quiet: true });
    resetPlayerForm();
    setAdminMessage(recordId ? "Player record updated." : "Player added to the leaderboard.", "success");
    showToast(recordId ? "Player record updated." : "Player added.", "success");
  } catch (error) {
    setAdminMessage(error?.message || "The player record could not be saved.", "error");
    showToast("The player record could not be saved.", "error");
  } finally {
    saveButton.disabled = false;
  }
}

async function deletePlayer() {
  const recordId = byId("admin-record-id").value;
  const player = players.find(item => item.id === recordId);

  if (!supabaseClient || !recordId || !player) return;

  const confirmed = window.confirm(
    `Delete ${player.ign}'s player record? This action cannot be undone.`
  );
  if (!confirmed) return;

  const button = byId("admin-delete-button");
  button.disabled = true;

  try {
    const { error } = await supabaseClient.from("players").delete().eq("id", recordId);
    if (error) throw error;

    await loadPlayers({ quiet: true });
    resetPlayerForm();
    setAdminMessage("Player record deleted.", "success");
    showToast("Player record deleted.", "success");
  } catch (error) {
    button.disabled = false;
    setAdminMessage(error?.message || "The player record could not be deleted.", "error");
    showToast("The player record could not be deleted.", "error");
  }
}

async function initApp() {
  buildModeTabs();
  buildTierEditor();
  bindControls();
  setupEmberCanvas();
  setupCardTilt();
  setupAvatarObserver();

  configureSupabase();
  initializeAdminAuth();
  initializeLookupViewer();

  if (supabaseClient) {
    renderSkeletonRows();
    void loadPlayers();
  } else {
    updateStats();
    renderLeaderboard();
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initApp, { once: true });
} else {
  initApp();
}
