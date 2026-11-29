"use strict";
// ------------------------------------------------------------------ простой режим: прячем редкие настройки
// Подключается после app.js: использует его $ и $$.
const ADV = ["active_share", "dl_quality", "dl_section", "live_from_start", "live_minutes", "stream_scan", "encoder", "quality",
  "color", "pause_thr", "jumpcut", "loudnorm", "beep", "keywords", "zoom", "focus",
  "subs.outline", "subs.pop", "subs.upper", "subs.censor", "subs.words", "subs.active", "subs.position",
  "headline.part_bg", "headline.part_color", "headline.part_start", "headline.part_tpl", "headline.plate", "headline.secs",
  "headline.upper", "headline.y", "headline.accent", "headline.size", "meta.desc_tpl", "meta.auto_tags",
  "stream.div_w", "stream.div_color", "stream.divider"];

function markAdvanced() {
  ADV.forEach((k) => $$(`[data-k="${k}"]`).forEach((el) => {
    const box = el.closest(".row, label.chk") || el;
    box.dataset.adv = "1";
    // подпись над блоком без своего поля (например «Цвет» над образцами)
    const prev = box.previousElementSibling;
    if (prev && prev.tagName === "DIV" && !prev.querySelector("input,select,button,textarea") && prev.textContent.trim().length < 40) prev.dataset.adv = "1";
  }));
}

// раздел, в котором всё спрятано (например «Ссылки»), прячем целиком — чтобы не открывался пустым
function markEmptySections() {
  $$("details").forEach((d) => {
    const kids = [...d.children].filter((c) => c.tagName !== "SUMMARY");
    if (kids.length && kids.every((c) => c.dataset.adv || c.matches("[data-adv]") || (c.tagName === "DETAILS" && c.dataset.adv))) d.dataset.adv = "1";
  });
}

function applySimple(on) {
  document.body.classList.toggle("simple", on);
  try { localStorage.setItem("clipapp_simple", on ? "1" : "0"); } catch (_) { /* */ }
}

markAdvanced();
markEmptySections();
(() => {
  let on = true;
  try { on = localStorage.getItem("clipapp_simple") !== "0"; } catch (_) { /* */ }
  const box = $("#simpleMode");
  if (!box) return;
  box.checked = on;
  applySimple(on);
  box.addEventListener("change", (e) => applySimple(e.target.checked));
})();
