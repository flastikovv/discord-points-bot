"use strict";
// ------------------------------------------------------------------ вкладка «Стримеры»: топ-клипы Twitch + пресет на стримера
// Подключается после app.js и videos.js.
let STREAMERS = [], ST_PRESETS = [], ST_CLIPS = [], ST_ACTIVE = null, ST_RANGE = "7d";
const escS = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const fmtViews = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n || 0));

async function loadStreamers() {
  try { const r = await api("streamers", {}); STREAMERS = r.items || []; ST_PRESETS = r.presets || []; } catch (_) { STREAMERS = []; }
  renderStreamers();
}
async function saveStreamers() {
  try { STREAMERS = (await api("streamers_save", { items: STREAMERS })).items; } catch (e) { toast(e.message, true); }
  renderStreamers();
}
function renderStreamers() {
  $("#tabStN").textContent = STREAMERS.length || "";
  $("#stList").innerHTML = STREAMERS.length ? STREAMERS.map((s, i) => `
    <div class="st-row${ST_ACTIVE === s.channel ? " on" : ""}" data-i="${i}">
      <button class="st-name" title="Показать клипы только этого стримера">${escS(s.channel)}</button>
      <select class="st-preset" title="Пресет для этого стримера"><option value="">без пресета</option>${ST_PRESETS.map((p) => `<option ${p === s.preset ? "selected" : ""}>${escS(p)}</option>`).join("")}</select>
      <button class="ghost st-x" title="Убрать">✕</button>
    </div>`).join("") : `<div class="hint">Пока никого. Впиши ник, например <b>evelone2004</b>, и нажми «+».</div>`;
  $$("#stList .st-row").forEach((row) => {
    const s = STREAMERS[+row.dataset.i];
    $(".st-name", row).onclick = () => { ST_ACTIVE = ST_ACTIVE === s.channel ? null : s.channel; renderStreamers(); loadTop(); };
    $(".st-preset", row).onchange = (e) => { s.preset = e.target.value; saveStreamers(); toast(s.preset ? `Для ${s.channel} будет пресет «${s.preset}»` : "Пресет убран"); };
    $(".st-x", row).onclick = () => { STREAMERS = STREAMERS.filter((x) => x !== s); if (ST_ACTIVE === s.channel) ST_ACTIVE = null; saveStreamers(); };
  });
}
$("#stAddBtn").onclick = () => {
  const v = $("#stNew").value.trim();
  if (!v) return;
  STREAMERS.push({ channel: v, preset: "" });
  $("#stNew").value = "";
  saveStreamers();
};
$("#stNew").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#stAddBtn").click(); });
$$("#stRange button").forEach((b) => b.onclick = () => {
  ST_RANGE = b.dataset.v;
  $$("#stRange button").forEach((x) => x.classList.toggle("on", x === b));
  if (ST_CLIPS.length) loadTop();
});

async function loadTop() {
  const chans = ST_ACTIVE ? [ST_ACTIVE] : STREAMERS.map((s) => s.channel);
  if (!chans.length) return toast("Сначала добавь стримера слева", true);
  $("#stLoad").disabled = true; $("#stLoad").textContent = "Ищу клипы…";
  $("#stGrid").innerHTML = ""; $("#stEmpty").hidden = true;
  try {
    const r = await api("streamer_clips", { channels: chans, range: ST_RANGE, limit: 30 });
    ST_CLIPS = (r.clips || []).map((c) => Object.assign(c, { sel: false }));
    if (r.errors && r.errors.length) toast("Не получилось у: " + r.errors.join("; ").slice(0, 300), true);
  } catch (e) { toast(e.message, true); ST_CLIPS = []; }
  $("#stLoad").disabled = false; $("#stLoad").textContent = "🔥 Показать топ-клипы";
  renderTop();
}
$("#stLoad").onclick = loadTop;

function renderTop() {
  $("#stEmpty").hidden = ST_CLIPS.length > 0;
  const sel = ST_CLIPS.filter((c) => c.sel).length;
  $("#stSel").textContent = ST_CLIPS.length ? `выбрано ${sel} из ${ST_CLIPS.length}` : "";
  $("#stDownload").disabled = !sel;
  $("#stDownload").textContent = `⬇ Скачать выбранные${sel ? ` (${sel})` : ""}`;
  $("#stGrid").innerHTML = ST_CLIPS.map((c, i) => `
    <div class="st-card${c.sel ? " sel" : ""}" data-i="${i}">
      <div class="st-th" style="background-image:url('${c.thumb ? escS(c.thumb) : ""}')">
        <span class="st-views">👁 ${fmtViews(c.views)}</span><span class="dur">${fmt(c.duration)}</span>
        <span class="st-check">${c.sel ? "✓" : ""}</span>
      </div>
      <div class="st-body"><div class="st-title" title="${escS(c.title)}">${escS(c.title)}</div>
        <div class="hint" style="margin:0">${escS(c.channel)}${c.timestamp ? " · " + new Date(c.timestamp * 1000).toLocaleDateString("ru-RU") : ""}</div></div>
    </div>`).join("");
  $$("#stGrid .st-card").forEach((card) => card.onclick = () => {
    const c = ST_CLIPS[+card.dataset.i]; c.sel = !c.sel; renderTop();
  });
}
$("#stDownload").onclick = async () => {
  const sel = ST_CLIPS.filter((c) => c.sel && c.url);
  if (!sel.length) return;
  const channels = {};
  sel.forEach((c) => { channels[c.url] = c.channel; });
  try {
    await api("download", { urls: sel.map((c) => c.url), channels, settings: S });
    showProgress(true); poll();
    ST_CLIPS.forEach((c) => { c.sel = false; }); renderTop();
    toast(`Качаю ${sel.length} клип(ов) — они появятся во вкладке «Скачанные»`);
  } catch (e) { toast(e.message, true); }
};

// ---- пресет стримера подставляется сам, когда выбираешь его видео или ссылку
let lastAutoPreset = "";
async function autoPresetFor(path) {
  if (!path) return;
  try {
    const r = await api("channel_preset", { path });
    if (r.preset && r.preset !== $("#presetSel").value && r.preset !== lastAutoPreset) {
      lastAutoPreset = r.preset;
      const lr = await api("preset_load", { name: r.preset });
      S = lr.settings; $("#presetSel").value = r.preset; renderSettings(); renderBanners();
      toast(`Видео ${r.channel} — подставил пресет «${r.preset}»`);
      if (typeof applyLengthRule === "function") setTimeout(applyLengthRule, 3600);
    }
  } catch (_) { /* */ }
}
const _setSource = setSource;
setSource = async function (p) { await _setSource(p); autoPresetFor(p); };

const _switchTab = switchTab;
switchTab = function (t) {
  _switchTab(t);
  $("#stTab").hidden = t !== "st";
  if (t === "st") loadStreamers();
};
loadStreamers();
