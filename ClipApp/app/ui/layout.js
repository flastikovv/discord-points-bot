"use strict";
// ------------------------------------------------------------------ стрим: разметка вебки и игры
// Подключается после app.js: использует его $, $$, S, api, media, fmt, toast, renderSettings, saveSoon.
const LAY = { img: null, drag: null, backup: null };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function layDefaults() {
  const st = S.stream || (S.stream = {});
  st.cam = Object.assign({ x: 0, y: 0, w: 0.28, h: 0.32 }, st.cam || {});
  st.game = Object.assign({ x: 0, y: 0, w: 1, h: 1 }, st.game || {});
  return st;
}

// Рисует 9:16 раскладку из кадра — то же, что потом сделает ffmpeg
function drawLayoutTo(cv, img, st) {
  const ctx = cv.getContext("2d"), W = cv.width, H = cv.height;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  const CH = Math.round(H * clamp(+st.cam_h || 35, 10, 70) / 100), GH = H - CH;
  const top = st.cam_pos !== "bottom";
  const camY = top ? 0 : GH, gameY = top ? CH : 0;
  if (!img || !img.naturalWidth) {
    ctx.fillStyle = "rgba(61,220,151,.35)"; ctx.fillRect(0, camY, W, CH);
    ctx.fillStyle = "rgba(155,107,255,.35)"; ctx.fillRect(0, gameY, W, GH);
    return;
  }
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const part = (r, dy, dh, focus, fit) => {
    const sx = r.x * iw, sy = r.y * ih, sw = r.w * iw, sh = r.h * ih;
    ctx.save(); ctx.beginPath(); ctx.rect(0, dy, W, dh); ctx.clip();
    if (fit) {
      ctx.filter = "blur(8px) brightness(0.8)";
      const k0 = Math.max(W / sw, dh / sh);
      ctx.drawImage(img, sx, sy, sw, sh, (W - sw * k0) / 2, dy + (dh - sh * k0) / 2, sw * k0, sh * k0);
      ctx.filter = "none";
      const k = Math.min(W / sw, dh / sh);
      ctx.drawImage(img, sx, sy, sw, sh, (W - sw * k) / 2, dy + (dh - sh * k) / 2, sw * k, sh * k);
    } else {
      const k = Math.max(W / sw, dh / sh), cw = W / k, ch = dh / k;
      ctx.drawImage(img, sx + (sw - cw) * focus, sy + (sh - ch) / 2, cw, ch, 0, dy, W, dh);
    }
    ctx.restore();
  };
  part(st.cam, camY, CH, (+st.cam_focus || 50) / 100, false);
  part(st.game, gameY, GH, (+st.game_focus || 50) / 100, st.game_fit === "fit");
  if (st.divider !== false && +st.div_w > 0) {
    const dw = Math.max(1, (+st.div_w) * W / 1080);
    ctx.fillStyle = st.div_color || "#9b6bff";
    ctx.fillRect(0, (top ? CH : GH) - dw / 2, W, dw);
  }
}

function drawLayoutMini() {
  const cv = $("#layoutMini");
  if (!cv || S.format !== "stream") return;
  drawLayoutTo(cv, LAY.img, layDefaults());
}

function layPlace() {
  const st = layDefaults();
  for (const k of ["cam", "game"]) {
    const r = st[k], el = $(`.lay-rect[data-r=${k}]`);
    el.style.left = r.x * 100 + "%"; el.style.top = r.y * 100 + "%";
    el.style.width = r.w * 100 + "%"; el.style.height = r.h * 100 + "%";
  }
  drawLayoutTo($("#layPrev"), LAY.img, st);
  drawLayoutMini();
}

async function layLoadFrame(t) {
  const src = $("#source").value.trim().replace(/^"|"$/g, "");
  try {
    const r = await api("frame", { path: /^https?:/i.test(src) ? "" : src, t });
    $("#layT").max = Math.max(1, Math.floor(r.duration || 1));
    $("#layT").value = Math.floor(r.t);
    $("#layTo").textContent = fmt(r.t);
    await new Promise((res) => {
      const im = new Image();
      im.onload = () => { LAY.img = im; $("#layImg").src = im.src; res(); };
      im.onerror = res;
      im.src = media(r.png);
    });
    layPlace();
  } catch (e) { toast(e.message, true); }
}

$("#layoutBtn").onclick = async () => {
  LAY.backup = JSON.parse(JSON.stringify(layDefaults()));
  $("#layoutModal").hidden = false;
  layPlace();
  if (!LAY.img) await layLoadFrame(0);
};
function layClose(keep) {
  if (!keep && LAY.backup) S.stream = LAY.backup;
  $("#layoutModal").hidden = true;
  renderSettings(); saveSoon();
}
$("#layoutX").onclick = () => layClose(false);
$("#layCancel").onclick = () => layClose(false);
$("#layOk").onclick = () => { layClose(true); toast("Раскладка сохранена. Сохрани пресет, чтобы использовать её для этого стримера и дальше"); };
$("#layT").addEventListener("input", () => { $("#layTo").textContent = fmt(+$("#layT").value); });
$("#layT").addEventListener("change", () => layLoadFrame(+$("#layT").value || 0.5));

$$(".lay-quick [data-q]").forEach((b) => b.onclick = () => {
  const st = layDefaults(), q = b.dataset.q;
  if (q === "game") st.game = { x: 0, y: 0, w: 1, h: 1 };
  else { const w = 0.28, h = 0.32; st.cam = { x: q[1] === "l" ? 0 : 1 - w, y: q[0] === "t" ? 0 : 1 - h, w, h }; }
  layPlace();
});

// перетаскивание рамок и углов
$("#layStage").addEventListener("pointerdown", (e) => {
  const rectEl = e.target.closest(".lay-rect");
  if (!rectEl) return;
  e.preventDefault();
  LAY.drag = {
    k: rectEl.dataset.r, h: e.target.dataset.h || "move", box: $("#layStage").getBoundingClientRect(),
    x0: e.clientX, y0: e.clientY, r0: Object.assign({}, layDefaults()[rectEl.dataset.r]),
  };
  $("#layStage").setPointerCapture(e.pointerId);
});
$("#layStage").addEventListener("pointermove", (e) => {
  const d = LAY.drag;
  if (!d) return;
  const dx = (e.clientX - d.x0) / d.box.width, dy = (e.clientY - d.y0) / d.box.height;
  const r = Object.assign({}, d.r0), MIN = 0.05;
  if (d.h === "move") {
    r.x = clamp(r.x + dx, 0, 1 - r.w); r.y = clamp(r.y + dy, 0, 1 - r.h);
  } else {
    if (d.h.includes("w")) { const nx = clamp(r.x + dx, 0, r.x + r.w - MIN); r.w += r.x - nx; r.x = nx; }
    if (d.h.includes("e")) r.w = clamp(r.w + dx, MIN, 1 - r.x);
    if (d.h.includes("n")) { const ny = clamp(r.y + dy, 0, r.y + r.h - MIN); r.h += r.y - ny; r.y = ny; }
    if (d.h.includes("s")) r.h = clamp(r.h + dy, MIN, 1 - r.y);
  }
  for (const key of ["x", "y", "w", "h"]) r[key] = Math.round(r[key] * 1000) / 1000;
  layDefaults()[d.k] = r;
  layPlace();
});
const layUp = () => { LAY.drag = null; };
$("#layStage").addEventListener("pointerup", layUp);
$("#layStage").addEventListener("pointercancel", layUp);

// живое обновление превью при движении ползунков в панели
document.addEventListener("input", (e) => {
  if (/^stream\./.test((e.target.dataset && e.target.dataset.k) || "")) {
    drawLayoutMini();
    if (!$("#layoutModal").hidden) layPlace();
  }
});
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-k^='stream.'],[data-k='format']")) setTimeout(() => { drawLayoutMini(); if (!$("#layoutModal").hidden) layPlace(); }, 0);
});
$("#source").addEventListener("change", () => { LAY.img = null; });
