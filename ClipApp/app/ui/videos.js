"use strict";
// ------------------------------------------------------------------ вкладки «Моменты» / «Видео»
// «Видео» — готовые клипы со звуком и субтитрами: смотрим, переименовываем, удаляем, экспортируем в нужном качестве.
let CLIPS = [];

function switchTab(t) {
  $$("#workTabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
  document.body.dataset.tab = t;
  document.body.classList.toggle("tab-vid-on", t !== "mom");
  $("#vidTab").hidden = t !== "vid";
  $("#dlTab").hidden = t !== "dl";
  if (t === "dl") loadDownloads();
  if (t !== "vid") $$("#vidGrid video").forEach((v) => v.pause());
  try { localStorage.setItem("clipapp_tab", t); } catch (_) { /* */ }
}
$$("#workTabs button").forEach((b) => b.onclick = () => switchTab(b.dataset.tab));

const escV = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

async function loadClips() {
  try { CLIPS = (await api("clips", {})).clips || []; } catch (_) { CLIPS = []; }
  renderClips();
}

function renderClips() {
  const g = $("#vidGrid");
  $("#tabVidN").textContent = CLIPS.length || "";
  $("#vidEmpty").hidden = CLIPS.length > 0;
  $(".vidbar").hidden = CLIPS.length === 0;
  const sel = CLIPS.filter((c) => c.checked !== false).length;
  $("#vidSel").textContent = CLIPS.length ? `выбрано ${sel} из ${CLIPS.length}` : "";
  $("#vidAll").checked = sel === CLIPS.length && sel > 0;
  $("#exportBtn").textContent = `⬇ Экспорт (${sel})`;
  $("#exportBtn").disabled = !sel;
  g.innerHTML = CLIPS.map((c, i) => `
    <div class="vcard${c.checked === false ? " off" : ""}" data-i="${i}">
      <video src="${media(c.file)}" controls preload="metadata" playsinline></video>
      <div class="vc-body">
        <input type="text" class="vc-title" value="${escV(c.title)}" placeholder="Название">
        <div class="vc-foot">
          <label class="chk inline"><input type="checkbox" class="vc-chk" ${c.checked === false ? "" : "checked"}> в экспорт</label>
          <span class="hint" style="margin:0">${(+c.duration || 0).toFixed(1)} с</span>
          <button class="ghost vc-del" title="Удалить клип">✕</button>
        </div>
      </div>
    </div>`).join("");
  $$(".vcard", g).forEach((card) => {
    const c = CLIPS[+card.dataset.i];
    $(".vc-title", card).addEventListener("change", (e) => { c.title = e.target.value; api("clip_update", { id: c.id, title: c.title }).catch(() => {}); });
    $(".vc-chk", card).addEventListener("change", (e) => {
      c.checked = e.target.checked; card.classList.toggle("off", !c.checked);
      api("clip_update", { id: c.id, checked: c.checked }).catch(() => {}); renderClipsBar();
    });
    $(".vc-del", card).onclick = async () => {
      if (!confirm(`Удалить клип «${c.title}»?`)) return;
      CLIPS = (await api("clip_del", { id: c.id }).catch((e) => { toast(e.message, true); return { clips: CLIPS }; })).clips;
      renderClips();
    };
    // играет только один клип за раз
    $("video", card).addEventListener("play", (e) => $$("#vidGrid video").forEach((v) => { if (v !== e.target) v.pause(); }));
  });
}
function renderClipsBar() {
  const sel = CLIPS.filter((c) => c.checked !== false).length;
  $("#vidSel").textContent = `выбрано ${sel} из ${CLIPS.length}`;
  $("#vidAll").checked = sel === CLIPS.length && sel > 0;
  $("#exportBtn").textContent = `⬇ Экспорт (${sel})`;
  $("#exportBtn").disabled = !sel;
}
$("#vidAll").addEventListener("change", (e) => {
  CLIPS.forEach((c) => { c.checked = e.target.checked; api("clip_update", { id: c.id, checked: c.checked }).catch(() => {}); });
  renderClips();
});
$("#vidDel").onclick = async () => {
  const ids = CLIPS.filter((c) => c.checked !== false).map((c) => c.id);
  if (!ids.length) return toast("Отметь клипы, которые удалить", true);
  if (!confirm(`Удалить отмеченные клипы (${ids.length})?`)) return;
  CLIPS = (await api("clip_del", { ids }).catch((e) => { toast(e.message, true); return { clips: CLIPS }; })).clips;
  renderClips();
};

// экспорт выбранных клипов в полном качестве
async function doExport() {
  const ids = CLIPS.filter((c) => c.checked !== false).map((c) => c.id);
  if (!ids.length) return toast("Отметь клипы для экспорта", true);
  S.out_dir = ($("#outDir").value || "").trim().replace(/^"|"$/g, "");
  if (!S.out_dir) { await $("#pickOut").onclick(); if (!S.out_dir) return; }
  const quality = $("#expQuality").value;
  try { localStorage.setItem("clipapp_quality", quality); } catch (_) { /* */ }
  $$("#vidGrid video").forEach((v) => v.pause());
  try { await api("export_clips", { ids, quality, out_dir: S.out_dir }); showProgress(true); poll(); } catch (e) { toast(e.message, true); }
}
$("#exportBtn").onclick = doExport;

// ------------------------------------------------------------------ вкладка «Скачанные»
let DLS = [];
const fmtSize = (b) => (b >= 1073741824 ? (b / 1073741824).toFixed(1) + " ГБ" : Math.round(b / 1048576) + " МБ");
async function loadDownloads() {
  try { DLS = (await api("downloads", {})).items || []; } catch (_) { DLS = []; }
  renderDownloads();
}
function renderDownloads() {
  $("#tabDlN").textContent = DLS.length || "";
  $("#dlEmpty").hidden = DLS.length > 0;
  const cur = ($("#source").value || "").trim().toLowerCase();
  $("#dlGrid").innerHTML = DLS.map((d, i) => `
    <div class="dlcard${d.path.toLowerCase() === cur ? " cur" : ""}" data-i="${i}">
      <div class="dl-th" style="background-image:url('${d.thumb ? media(d.thumb) : ""}')"><span class="dur">${fmt(d.duration)}</span>
        <button class="dl-play" title="Посмотреть">▶</button></div>
      <div class="dl-body">
        <div class="dl-name" title="${escV(d.name)}">${escV(d.name)}</div>
        <div class="hint" style="margin:0">${fmtSize(d.size)} · ${new Date(d.mtime * 1000).toLocaleDateString("ru-RU")}</div>
        <div class="dl-foot"><button class="primary dl-cut">✂ Нарезать</button><button class="ghost dl-del" title="Удалить файл">✕</button></div>
      </div>
    </div>`).join("");
  $$(".dlcard", $("#dlGrid")).forEach((card) => {
    const d = DLS[+card.dataset.i];
    $(".dl-cut", card).onclick = async () => {
      await setSource(d.path);
      switchTab("mom");
      $("#source").scrollIntoView({ behavior: "smooth", block: "center" });
      toast("Видео выбрано — жми «▶ Найти моменты»");
    };
    $(".dl-play", card).onclick = () => { $("#pv").src = media(d.path); $("#modal").hidden = false; };
    $(".dl-del", card).onclick = async () => {
      if (!confirm(`Удалить «${d.name}» с диска?`)) return;
      DLS = (await api("download_del", { path: d.path }).catch((e) => { toast(e.message, true); return { items: DLS }; })).items;
      renderDownloads();
    };
  });
}
$("#dlMany").onclick = async () => {
  const urls = ($("#dlLinks").value || "").split(/[\s,]+/).map((x) => x.trim()).filter((x) => /^https?:\/\//i.test(x));
  if (!urls.length) return toast("Вставь хотя бы одну ссылку", true);
  try { await api("download", { urls, settings: S }); showProgress(true); poll(); $("#dlLinks").value = ""; } catch (e) { toast(e.message, true); }
};
$("#dlFolder").onclick = () => api("downloads_folder", {}).catch((e) => toast(e.message, true));

(() => {
  try {
    const q = localStorage.getItem("clipapp_quality");
    if (q && [...$("#expQuality").options].some((o) => o.value === q)) $("#expQuality").value = q;
    else $("#expQuality").value = "1080:normal";
  } catch (_) { /* */ }
  let t = "mom";
  try { t = localStorage.getItem("clipapp_tab") || "mom"; } catch (_) { /* */ }
  loadDownloads();
  loadClips().then(() => switchTab(t === "vid" && CLIPS.length ? "vid" : t === "dl" ? "dl" : "mom"));
})();
