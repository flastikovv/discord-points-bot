"use strict";
// ------------------------------------------------------------------ «✂ Выбрать отрезок»: видео + шкала с ручками начала и конца
// Подключается последним: использует $, $$, S, AN, api, media, fmt, toast, renderSettings, saveSoon, renderMoments, retime, syncMoments.
// Можно выбрать несколько отрезков («＋ Ещё отрезок») и склеить их в один клип в нужном порядке.
const TR = { a: 0, b: 30, dur: 0, mode: "new", idx: -1, drag: null, playing: false, list: [], cur: -1 };

async function openTrim(mode, idx) {
  const src = $("#source").value.trim().replace(/^"|"$/g, "");
  let m;
  try { m = await api("media_src", { path: src }); } catch (e) { toast(e.message, true); return; }
  TR.mode = mode; TR.idx = idx; TR.list = []; TR.cur = -1;
  const v = $("#trimVid");
  v.src = media(m.path);
  TR.dur = m.duration || 0;
  const mm = mode === "edit" && AN && AN.moments[idx];
  if (mm) {
    const pcs = (mm.pieces && mm.pieces.length > 1) ? mm.pieces.map((p) => [+p[0], +p[1]]) : [[mm.start, mm.end]];
    TR.list = pcs; TR.cur = 0; TR.a = pcs[0][0]; TR.b = pcs[0][1];
    $("#trimJoin").checked = true;
    $("#trimTitle").textContent = `Момент #${idx + 1}: подвинь начало и конец`;
  } else {
    const st = Math.max(0, Math.min(TR.dur - 1, TR.dur > 120 ? TR.dur * 0.3 : 0));
    TR.a = st; TR.b = Math.min(TR.dur, st + Math.min(45, TR.dur || 45));
    $("#trimTitle").textContent = "Выбери отрезок: тяни ручки начала и конца. Нужно несколько — жми «＋ Ещё отрезок»";
  }
  $("#trimModal").hidden = false;
  v.addEventListener("loadedmetadata", () => { TR.dur = v.duration || TR.dur; v.currentTime = TR.a; trimDraw(); }, { once: true });
  trimDraw();
}
function trimClose() {
  const v = $("#trimVid"); v.pause(); v.removeAttribute("src"); v.load();
  $("#trimModal").hidden = true; TR.playing = false; $("#trimPlay").textContent = "▶ Проиграть отрезок";
}
// все отрезки: сохранённые + тот, что сейчас под ручками
function trimAll() {
  const out = TR.list.map((x) => x.slice());
  if (TR.cur >= 0 && out[TR.cur]) out[TR.cur] = [TR.a, TR.b]; else out.push([TR.a, TR.b]);
  return out.map(([a, b]) => [Math.round(a * 10) / 10, Math.round(b * 10) / 10]).filter(([a, b]) => b - a >= 1);
}
function trimDraw() {
  const d = TR.dur || 1, pct = (t) => (Math.max(0, Math.min(d, t)) / d * 100) + "%";
  if (TR.cur >= 0 && TR.list[TR.cur]) TR.list[TR.cur] = [TR.a, TR.b];
  $("#trimA").style.left = pct(TR.a); $("#trimB").style.left = pct(TR.b);
  $("#trimSel").style.left = pct(TR.a); $("#trimSel").style.width = ((TR.b - TR.a) / d * 100) + "%";
  $("#trimPh").style.left = pct($("#trimVid").currentTime || 0);
  $("#trimAo").textContent = fmt(TR.a, true); $("#trimBo").textContent = fmt(TR.b, true);
  const all = trimAll(), tot = all.reduce((s, [a, b]) => s + b - a, 0);
  $("#trimLo").textContent = (TR.b - TR.a).toFixed(1) + " с" + (all.length > 1 ? ` · всего ${tot.toFixed(0)} с` : "");
  // метки остальных отрезков на шкале и список
  $("#trimMarks").innerHTML = TR.list.map(([a, b], i) => i === TR.cur ? "" :
    `<div class="trim-mark" style="left:${pct(a)};width:${(b - a) / d * 100}%"><span>${i + 1}</span></div>`).join("");
  $("#trimListRow").hidden = all.length < 2;
  const items = TR.cur >= 0 ? TR.list : TR.list.concat([[TR.a, TR.b]]);
  const curI = TR.cur >= 0 ? TR.cur : items.length - 1;
  $("#trimList").innerHTML = items.map(([a, b], i) =>
    `<span class="trim-chip${i === curI ? " on" : ""}" data-i="${i}">${i + 1}) ${fmt(a)}–${fmt(b)}` +
    (i > 0 ? `<button class="ghost mv" data-up="${i}" title="Поставить раньше">↑</button>` : "") +
    `<button class="ghost" data-del="${i}" title="Убрать отрезок">✕</button></span>`).join("");
}
// клик по отрезку в списке — редактируем его; ↑ — раньше в клипе; ✕ — убрать
$("#trimList").addEventListener("click", (e) => {
  const items = TR.cur >= 0 ? TR.list : TR.list.concat([[TR.a, TR.b]]);
  const del = e.target.closest("[data-del]"), up = e.target.closest("[data-up]"), chip = e.target.closest(".trim-chip");
  if (del) {
    const i = +del.dataset.del; items.splice(i, 1);
    TR.list = items; TR.cur = Math.min(i, items.length - 1);
    if (TR.cur >= 0) { [TR.a, TR.b] = TR.list[TR.cur]; $("#trimVid").currentTime = TR.a; }
  } else if (up) {
    const i = +up.dataset.up; [items[i - 1], items[i]] = [items[i], items[i - 1]];
    TR.list = items; TR.cur = i - 1; [TR.a, TR.b] = TR.list[TR.cur];
  } else if (chip) {
    TR.list = items; TR.cur = +chip.dataset.i; [TR.a, TR.b] = TR.list[TR.cur]; $("#trimVid").currentTime = TR.a;
  }
  trimDraw();
});
$("#trimMore").onclick = () => {
  if (TR.b - TR.a < 1) return toast("Отрезок слишком короткий", true);
  if (TR.cur < 0) TR.list.push([TR.a, TR.b]);
  TR.cur = -1;
  const st = Math.min(Math.max(0, TR.dur - 5), TR.b + 1);
  TR.a = st; TR.b = Math.min(TR.dur || st + 30, st + 30);
  $("#trimVid").currentTime = TR.a;
  trimDraw();
  toast(`Отрезок ${TR.list.length} запомнил — выбери следующий`);
};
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
  const all = trimAll();
  if (!all.length) return toast("Отрезок слишком короткий", true);
  const join = all.length > 1 && $("#trimJoin").checked;
  const span = (p) => [Math.min(...p.map((x) => x[0])), Math.max(...p.map((x) => x[1]))];
  if (TR.mode === "edit" && AN && AN.moments[TR.idx]) {
    const m = AN.moments[TR.idx];
    trimClose();
    if (all.length === 1 || join) {
      [m.start, m.end] = all.length === 1 ? all[0] : span(all);
      if (all.length > 1) m.pieces = all; else delete m.pieces;
      await retime(m); renderMoments();
      toast(all.length > 1 ? `Момент #${TR.idx + 1}: ${all.length} куска в одном клипе` : `Момент #${TR.idx + 1}: ${fmt(m.start)}–${fmt(m.end)}`);
    } else {
      [m.start, m.end] = all[0]; delete m.pieces;
      await retime(m);
      for (const [a, b] of all.slice(1)) {
        try { AN = (await api("add_moment", { start: fmt(a, true), end: fmt(b, true) })).analysis; } catch (e) { toast(e.message, true); }
      }
      renderMoments(); toast(`Готово: ${all.length} отдельных клипа`);
    }
  } else if (TR.mode === "new" && AN) {
    trimClose();
    try {
      if (join) AN = (await api("add_moment", { pieces: all })).analysis;
      else for (const [a, b] of all) AN = (await api("add_moment", { start: fmt(a, true), end: fmt(b, true) })).analysis;
      renderMoments();
      toast(join ? `Добавил клип из ${all.length} кусков` : all.length > 1 ? `Добавил ${all.length} отрезка` : "Отрезок добавлен в моменты");
    } catch (e) { toast(e.message, true); }
  } else {
    // до поиска моментов: дописываем в «Я выбираю → Отрезки по времени»; склейка — через «+»
    const fmtR = ([a, b]) => `${fmt(a, true)}-${fmt(b, true)}`;
    const lines = join ? [all.map(fmtR).join(" + ")] : all.map(fmtR);
    setK("cut_mode", "manual"); setK("manual_kind", "ranges");
    S.ranges = ((S.ranges || "").trim() ? S.ranges.trim() + "\n" : "") + lines.join("\n");
    trimClose(); renderSettings(); saveSoon();
    toast(`Добавил: ${lines.join(", ")}. Жми «Найти моменты»`);
  }
};
$("#trimNewRange").onclick = () => openTrim("range", -1);
$("#trimAdd").onclick = () => openTrim("new", -1);

// кнопка ✂ на каждой карточке момента + значок «из N кусков»
const _renderMomentsT = renderMoments;
renderMoments = function () {
  _renderMomentsT();
  $$("#moments .mom").forEach((card, i) => {
    const m = AN && AN.moments[i];
    const foot = $(".foot", card);
    if (foot && !$(".trim-btn", foot)) {
      const b = document.createElement("button");
      b.className = "ghost trim-btn"; b.title = "Подвинуть начало и конец ползунком, добавить ещё куски"; b.textContent = "✂ Отрезок";
      b.onclick = () => openTrim("edit", i);
      foot.insertBefore(b, foot.lastElementChild);
    }
    if (m && m.pieces && m.pieces.length > 1 && !$(".pieces", card)) {
      const tot = m.pieces.reduce((s, p) => s + p[1] - p[0], 0);
      const el = document.createElement("div"); el.className = "pieces";
      el.textContent = `🧩 ${m.pieces.length} куска подряд: ` + m.pieces.map((p) => `${fmt(p[0])}–${fmt(p[1])}`).join(" → ") + ` (${tot.toFixed(0)} с)`;
      const times = $(".times", card); if (times) times.after(el);
      const du = $(".dur", card); if (du) du.textContent = tot.toFixed(1) + " с";
      // правка времени вручную на карточке — снова один кусок
      $$(".times input, .times button", card).forEach((x) => x.addEventListener(x.tagName === "INPUT" ? "change" : "click", () => { delete m.pieces; }, true));
    }
  });
};
if (AN) renderMoments();
