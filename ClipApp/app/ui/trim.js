"use strict";
// ------------------------------------------------------------------ «✂ Выбрать отрезок»: видео + шкала с ручками начала и конца
// Подключается последним: использует $, $$, S, AN, api, media, fmt, toast, renderSettings, saveSoon, renderMoments, retime, syncMoments.
const TR = { a: 0, b: 30, dur: 0, mode: "new", idx: -1, drag: null, playing: false };

async function openTrim(mode, idx) {
  const src = $("#source").value.trim().replace(/^"|"$/g, "");
  let m;
  try { m = await api("media_src", { path: src }); } catch (e) { toast(e.message, true); return; }
  TR.mode = mode; TR.idx = idx;
  const v = $("#trimVid");
  v.src = media(m.path);
  TR.dur = m.duration || 0;
  if (mode === "edit" && AN && AN.moments[idx]) {
    TR.a = AN.moments[idx].start; TR.b = AN.moments[idx].end;
    $("#trimTitle").textContent = `Момент #${idx + 1}: подвинь начало и конец`;
  } else {
    const st = Math.max(0, Math.min(TR.dur - 1, TR.dur > 120 ? TR.dur * 0.3 : 0));
    TR.a = st; TR.b = Math.min(TR.dur, st + Math.min(45, TR.dur || 45));
    $("#trimTitle").textContent = "Выбери отрезок: тяни ручки начала и конца";
  }
  $("#trimModal").hidden = false;
  v.addEventListener("loadedmetadata", () => { TR.dur = v.duration || TR.dur; v.currentTime = TR.a; trimDraw(); }, { once: true });
  trimDraw();
}
function trimClose() {
  const v = $("#trimVid"); v.pause(); v.removeAttribute("src"); v.load();
  $("#trimModal").hidden = true; TR.playing = false; $("#trimPlay").textContent = "▶ Проиграть отрезок";
}
function trimDraw() {
  const d = TR.dur || 1, pct = (t) => (Math.max(0, Math.min(d, t)) / d * 100) + "%";
  $("#trimA").style.left = pct(TR.a); $("#trimB").style.left = pct(TR.b);
  $("#trimSel").style.left = pct(TR.a); $("#trimSel").style.width = ((TR.b - TR.a) / d * 100) + "%";
  $("#trimPh").style.left = pct($("#trimVid").currentTime || 0);
  $("#trimAo").textContent = fmt(TR.a, true); $("#trimBo").textContent = fmt(TR.b, true);
  $("#trimLo").textContent = (TR.b - TR.a).toFixed(1) + " с";
}
$("#trimVid").addEventListener("timeupdate", () => {
  const v = $("#trimVid");
  if (TR.playing && v.currentTime >= TR.b) { v.pause(); TR.playing = false; $("#trimPlay").textContent = "▶ Проиграть отрезок"; }
  trimDraw();
});
$("#trimVid").addEventListener("click", () => { const v = $("#trimVid"); v.paused ? v.play() : v.pause(); });
$("#trimPlay").onclick = () => {
  const v = $("#trimVid");
  if (TR.playing) { v.pause(); TR.playing = false; $("#trimPlay").textContent = "▶ Проиграть отрезок"; return; }
  v.currentTime = TR.a; v.play().catch(() => {}); TR.playing = true; $("#trimPlay").textContent = "❚❚ Пауза";
};
$("#trimSetA").onclick = () => { TR.a = Math.min($("#trimVid").currentTime, TR.b - 1); trimDraw(); };
$("#trimSetB").onclick = () => { TR.b = Math.max($("#trimVid").currentTime, TR.a + 1); trimDraw(); };

// шкала: ручки тянутся, клик по шкале — перемотка
function tlTime(e) {
  const r = $("#trimTl").getBoundingClientRect();
  return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (TR.dur || 0);
}
$("#trimTl").addEventListener("pointerdown", (e) => {
  const h = e.target.closest(".trim-h");
  if (h) { TR.drag = h.id === "trimA" ? "a" : "b"; }
  else {
    const t = tlTime(e);
    // клик ближе к ручке — двигаем её, иначе просто перематываем
    const near = Math.abs(t - TR.a) < Math.abs(t - TR.b) ? "a" : "b";
    const px = $("#trimTl").getBoundingClientRect().width;
    if (Math.abs(t - TR[near]) / (TR.dur || 1) * px < 14) TR.drag = near;
    else { $("#trimVid").currentTime = t; TR.drag = "seek"; }
  }
  $("#trimTl").setPointerCapture(e.pointerId);
});
$("#trimTl").addEventListener("pointermove", (e) => {
  if (!TR.drag) return;
  const t = tlTime(e), v = $("#trimVid");
  if (TR.drag === "a") { TR.a = Math.min(t, TR.b - 1); v.currentTime = TR.a; }
  else if (TR.drag === "b") { TR.b = Math.max(t, TR.a + 1); v.currentTime = TR.b; }
  else v.currentTime = t;
  trimDraw();
});
const trimUp = () => { TR.drag = null; };
$("#trimTl").addEventListener("pointerup", trimUp);
$("#trimTl").addEventListener("pointercancel", trimUp);
document.addEventListener("keydown", (e) => {
  if ($("#trimModal").hidden) return;
  if (e.key === "Escape") trimClose();
  if (e.key === " " && e.target.tagName !== "INPUT" && e.target.tagName !== "TEXTAREA") {
    e.preventDefault(); const v = $("#trimVid"); v.paused ? v.play() : v.pause();
  }
});
$("#trimX").onclick = trimClose;
$("#trimCancel").onclick = trimClose;
$("#trimOk").onclick = async () => {
  const a = Math.round(TR.a * 10) / 10, b = Math.round(TR.b * 10) / 10;
  if (b - a < 1) return toast("Отрезок слишком короткий", true);
  if (TR.mode === "edit" && AN && AN.moments[TR.idx]) {
    const m = AN.moments[TR.idx]; m.start = a; m.end = b;
    trimClose(); await retime(m); renderMoments();
    toast(`Момент #${TR.idx + 1}: ${fmt(a)}–${fmt(b)}`);
  } else if (TR.mode === "new" && AN) {
    trimClose();
    try { const r = await api("add_moment", { start: fmt(a, true), end: fmt(b, true) }); AN = r.analysis; renderMoments(); toast("Отрезок добавлен в моменты"); }
    catch (e) { toast(e.message, true); }
  } else {
    // до поиска моментов: дописываем отрезок в «Я выбираю → Отрезки по времени»
    const line = `${fmt(a, true)}-${fmt(b, true)}`;
    setK("cut_mode", "manual"); setK("manual_kind", "ranges");
    S.ranges = ((S.ranges || "").trim() ? S.ranges.trim() + "\n" : "") + line;
    trimClose(); renderSettings(); saveSoon();
    toast(`Добавил отрезок ${line}. Можно выбрать ещё или жать «Найти моменты»`);
  }
};
$("#trimNewRange").onclick = () => openTrim("range", -1);
$("#trimAdd").onclick = () => openTrim("new", -1);

// кнопка ✂ на каждой карточке момента
const _renderMomentsT = renderMoments;
renderMoments = function () {
  _renderMomentsT();
  $$("#moments .mom").forEach((card, i) => {
    const foot = $(".foot", card);
    if (!foot || $(".trim-btn", foot)) return;
    const b = document.createElement("button");
    b.className = "ghost trim-btn"; b.title = "Подвинуть начало и конец ползунком"; b.textContent = "✂ Отрезок";
    b.onclick = () => openTrim("edit", i);
    foot.insertBefore(b, foot.lastElementChild);
  });
};
if (AN) renderMoments();
