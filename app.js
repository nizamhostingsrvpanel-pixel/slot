const API_BASE_URL = "https://blade-staunch-rosy.ngrok-free.dev";

const $ = s => document.querySelector(s);
const authBox = $("#auth"), gameBox = $("#game"), authMsg = $("#authMsg");
let me = null;

async function api(url, opts = {}) {
  try {
    const r = await fetch(API_BASE_URL + url, {
      mode: "cors",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "ngrok-skip-browser-warning": "true",
        ...(opts.headers || {})
      },
      ...opts
    });
    let data = {};
    try { data = await r.json(); } catch {}
    if (!r.ok) throw new Error(data.error || "Permintaan gagal.");
    return data;
  } catch (err) {
    if (err.message === "Failed to fetch") {
      throw new Error("Gagal terhubung ke server API (Cek CORS backend atau pastikan server & ngrok aktif).");
    }
    throw err;
  }
}

function showMsg(el, msg, bad = false) {
  el.textContent = msg;
  el.style.color = bad ? "#ff9cab" : "#a9edc4";
}

document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === b));
  $("#loginForm").hidden = b.dataset.tab !== "login";
  $("#registerForm").hidden = b.dataset.tab !== "register";
  showMsg(authMsg, "");
}));

$("#loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  try {
    await api("/api/login", { method: "POST", body: JSON.stringify({ login: f.get("login"), password: f.get("password") }) });
    await loadMe();
  } catch (err) {
    showMsg(authMsg, err.message, true);
  }
});

$("#registerForm").addEventListener("submit", async e => {
  e.preventDefault();
  const f = new FormData(e.currentTarget);
  try {
    const d = await api("/api/register", { method: "POST", body: JSON.stringify({ username: f.get("username"), email: f.get("email"), password: f.get("password") }) });
    showMsg(authMsg, d.message);
    e.currentTarget.reset();
  } catch (err) {
    showMsg(authMsg, err.message, true);
  }
});

async function loadMe() {
  try {
    const d = await api("/api/me");
    me = d.user;
    authBox.hidden = true;
    gameBox.hidden = false;
    $("#account").textContent = me.email;
    $("#username").textContent = me.username;
    $("#points").textContent = me.points;
    await loadHistory();
  } catch {
    me = null;
    authBox.hidden = false;
    gameBox.hidden = true;
    $("#account").textContent = "Belum masuk";
  }
}

$("#logout").addEventListener("click", async () => {
  await api("/api/logout", { method: "POST" });
  loadMe();
});

$("#pull").addEventListener("click", async () => {
  const b = $("#pull");
  b.disabled = true;
  showMsg($("#result"), "Mengacak koleksi demo...");
  try {
    const d = await api("/api/pull", { method: "POST", body: "{}" });
    const icons = ["🎴", "✨", "🌟"];
    $("#reel1").textContent = icons[Math.floor(Math.random() * 3)];
    $("#reel2").textContent = "🎁";
    $("#reel3").textContent = d.item.tier >= 13 ? "💎" : "🎴";
    $("#result").textContent = `Tingkat ${d.item.tier}/16 · ${d.item.name}. ${d.message}`;
    $("#points").textContent = d.points;
    await loadHistory();
  } catch (e) {
    showMsg($("#result"), e.message, true);
  } finally {
    b.disabled = false;
  }
});

async function loadHistory() {
  const d = await api("/api/history");
  $("#history").innerHTML = d.history.length
    ? d.history.map(x => `<div>Tingkat ${x.tier}/16 · ${escapeHtml(x.item_name)} <small>· ${new Date(x.created_at).toLocaleString("id-ID")}</small></div>`).join("")
    : "Belum ada riwayat.";
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "'" }[c]));
}

async function loadTiers() {
  const d = await api("/api/tiers");
  $("#tiers").innerHTML = d.tiers.map(t => `<div class="tier"><b>${t.tier}. ${escapeHtml(t.name)}</b><small>${escapeHtml(t.item)} · ${Number(t.chance).toFixed(2)}%</small></div>`).join("");
}

if (new URLSearchParams(location.search).get("verified") === "1") {
  showMsg(authMsg, "Email berhasil diverifikasi. Silakan masuk.");
}

loadTiers().catch(() => {});
loadMe();
