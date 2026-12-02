"use strict";
// ------------------------------------------------------------------ окно «Кадр клипа»
// Подключается после app.js: использует его $, $$, S, api, media, fmt, toast, renderSettings, saveSoon, pick.
// Двигаешь картинку прямо в превью 9:16, превью — живое видео.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ED = { vid: null, fill: null, srcW: 16, srcH: 9, slot: "cam", drag: null, backup: null, raf: 0, open: false };
const CW = 405, CHt = 720;   // холст превью

const isStream = () => S.format === "stream";
const isBlur = () => S.format === "blur";
function st() {
  const x = S.stream || (S.stream = {});
  x.cam = Object.assign({ x: 0, y: 0, w: 0.28, h: 0.32 }, x.cam || {});
  x.game = Object.assign({ x: 0, y: 0, w: 1, h: 1 }, x.game || {});
  return x;
}
function frameRect() { return (S.frame = Object.assign({ x: 0.342, y: 0, w: 0.316, h: 1 }, S.frame || {})); }

// Геометрия слотов на выходном кадре
function slots() {
  if (!isStream()) return { frame: { x: 0, y: 0, w: CW, h: CHt } };
  const s = st();
  const ch = Math.round(CHt * clamp(+s.cam_h || 35, 10, 70) / 100), gh = CHt - ch;
  const top = s.cam_pos !== "bottom";
  return { cam: { x: 0, y: top ? 0 : gh, w: CW, h: ch }, game: { x: 0, y: top ? ch : 0, w: CW, h: gh } };
}
function regionOf(slot) { return slot === "frame" ? frameRect() : st()[slot]; }
function setRegion(slot, r) { if (slot === "frame") S.frame = r; else st()[slot] = r; }

// Подгоняем область исходника под пропорции слота, чтобы ничего не растягивалось
function fit(r, slot) {
  const sl = slots()[slot];
  if (!sl) return r;
  const ratio = (sl.h / sl.w) * (ED.srcW / ED.srcH);    // h/w в долях исходника
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  let w = clamp(r.w, 0.03, 1), h = w * ratio;
  if (h > 1) { h = 1; w = h / ratio; }
  const x = clamp(cx - w / 2, 0, 1 - w), y = clamp(cy - h / 2, 0, 1 - h);
  const q = (v) => Math.round(v * 10000) / 10000;
  return { x: q(x), y: q(y), w: q(w), h: q(h) };
}
function maxW(slot) { const sl = slots()[slot]; const ratio = (sl.h / sl.w) * (ED.srcW / ED.srcH); return Math.min(1, 1 / ratio); }
function fitAll() {
  if (isBlur()) return;
  if (isStream()) { st().cam = fit(st().cam, "cam"); st().game = fit(st().game, "game"); }
  else S.frame = fit(frameRect(), "frame");
}

// --------------------------------------------------------------- отрисовка
// «Размытый фон»: где лежит чёткая картинка (как в engine: обрезка по ширине на zoom, вписать в кадр)
function blurBox(W, H, sW, sH) {
  const z = clamp(+S.zoom || 1, 1, 3), fx = clamp(+(S.focus ?? 50), 0, 100) / 100;
  const cw = sW / z, kk = Math.min(W / cw, H / sH), w = cw * kk, h = sH * kk;
  return { z, sx: (sW - cw) * fx, sw: cw, x: (W - w) / 2, y: (H - h) * clamp(+(S.blur_y ?? 50), 0, 100) / 100, w, h };
}
function drawScene(ctx, W, H, opts = {}) {
  const k = W / CW;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  // источник: живое видео в окне или картинка (opts.img — кадр момента для карточки)
  const v = opts.img || ED.vid;
  const ready = opts.img ? opts.img.naturalWidth > 0 : (v && v.readyState >= 2);
  const sW = opts.img ? opts.img.naturalWidth : ED.srcW, sH = opts.img ? opts.img.naturalHeight : ED.srcH;
  if (isBlur()) {
    if (!ready) { ctx.fillStyle = "rgba(229,50,45,.22)"; ctx.fillRect(0, 0, W, H); return; }
    const kc = Math.max(W / sW, H / sH);
    ctx.save(); ctx.filter = `blur(${Math.round((+S.blur_sigma || 12) * W / 300)}px) brightness(${(1 - (+(S.blur_dark ?? 22)) / 100).toFixed(2)}) saturate(1.2)`;
    ctx.drawImage(v, (W - sW * kc * 1.08) / 2, (H - sH * kc * 1.08) / 2, sW * kc * 1.08, sH * kc * 1.08); ctx.restore();
    const bb = blurBox(W, H, sW, sH);
    ctx.drawImage(v, bb.sx, 0, bb.sw, sH, bb.x, bb.y, bb.w, bb.h);
    if (opts.highlight) { ctx.strokeStyle = "rgba(229,50,45,.9)"; ctx.lineWidth = 2; ctx.setLineDash([7, 5]); ctx.strokeRect(bb.x + 1, bb.y + 1, bb.w - 2, bb.h - 2); ctx.setLineDash([]); }
    return;
  }
  const sl = slots();
  for (const [name, b] of Object.entries(sl)) {
    const bx = b.x * k, by = b.y * k, bw = b.w * k, bh = b.h * k;
    ctx.save(); ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip();
    if (name === "game" && st().game_src === "file") {
      const f = opts.img ? ED.fillImg : ED.fill;
      const fw = f && (f.videoWidth || f.naturalWidth), fh = f && (f.videoHeight || f.naturalHeight);
      if (f && fw && (opts.img || f.readyState >= 2)) {
        const kk = Math.max(bw / fw, bh / fh);
        ctx.drawImage(f, bx + (bw - fw * kk) / 2, by + (bh - fh * kk) / 2, fw * kk, fh * kk);
      } else {
        ctx.fillStyle = "#1a1212"; ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = "#9d95b5"; ctx.font = `${14 * k}px Segoe UI`; ctx.textAlign = "center";
        ctx.fillText(st().game_file ? "Загружаю своё видео…" : "Выбери своё видео слева", bx + bw / 2, by + bh / 2);
      }
    } else if (ready) {
      const r = regionOf(name);
      ctx.drawImage(v, r.x * sW, r.y * sH, r.w * sW, r.h * sH, bx, by, bw, bh);
    } else {
      ctx.fillStyle = name === "cam" ? "rgba(255,196,0,.22)" : "rgba(229,50,45,.22)"; ctx.fillRect(bx, by, bw, bh);
    }
    ctx.restore();
  }
  if (isStream()) {
    const s = st();
    if (s.divider !== false && +s.div_w > 0) {
      const dw = Math.max(1, (+s.div_w) * W / 1080);
      const y = (s.cam_pos !== "bottom" ? sl.cam.h : sl.game.h) * k;
      ctx.fillStyle = s.div_color || "#ffc400"; ctx.fillRect(0, y - dw / 2, W, dw);
    }
    if (opts.highlight) {
      const b = sl[ED.slot];
      ctx.strokeStyle = ED.slot === "cam" ? "#ffc400" : "#e5322d"; ctx.lineWidth = 3; ctx.setLineDash([8, 6]);
      ctx.strokeRect(b.x * k + 2, b.y * k + 2, b.w * k - 4, b.h * k - 4); ctx.setLineDash([]);
      ctx.font = `600 ${12 * k}px Segoe UI`; const label = ED.slot === "cam" ? "ВЕБКА" : "НИЗ";
      ctx.fillStyle = ED.slot === "cam" ? "#ffc400" : "#e5322d"; ctx.fillRect(b.x * k + 8, b.y * k + 8, ctx.measureText(label).width + 12, 20 * k);
      ctx.fillStyle = ED.slot === "cam" ? "#120a05" : "#fff"; ctx.textAlign = "left"; ctx.fillText(label, b.x * k + 14, b.y * k + 22 * k);
    }
  }
}
// «Уменьшить видео в кадре»: вся картинка меньше, вокруг — размытое видео или чёрный; субтитры поверх как в клипе
function shrinkK() {
  const sh = S.shrink || {};
  return sh.on && S.format !== "original" ? clamp(+sh.size || 85, 40, 100) / 100 : 1;
}
function shrinkBox(W, H) {
  const k = shrinkK(), w = W * k, h = H * k;
  return { k, x: (W - w) / 2, y: (H - h) * clamp(+((S.shrink || {}).y ?? 50), 0, 100) / 100, w, h };
}
const _off = document.createElement("canvas");
function drawTo(ctx, W, H, opts = {}) {
  const b = shrinkBox(W, H);
  if (b.k >= 0.995) drawScene(ctx, W, H, opts);
  else {
    if (_off.width !== W || _off.height !== H) { _off.width = W; _off.height = H; }
    const o = _off.getContext("2d");
    drawScene(o, W, H, opts);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    if ((S.shrink || {}).bg !== "black") {
      ctx.save(); ctx.filter = `blur(${Math.round(W / 40)}px) brightness(0.78) saturate(1.15)`;
      ctx.drawImage(_off, -W * 0.05, -H * 0.05, W * 1.1, H * 1.1); ctx.restore();
    }
    ctx.drawImage(_off, b.x, b.y, b.w, b.h);
  }
  if (opts.highlight) {                                    // уголки: тянешь — видео меньше / больше
    const hs = 14 * W / CW;
    ctx.save();
    if (b.k < 0.995) { ctx.strokeStyle = "rgba(255,196,0,.9)"; ctx.lineWidth = 2; ctx.setLineDash([7, 5]); ctx.strokeRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2); ctx.setLineDash([]); }
    ctx.fillStyle = "#ffc400"; ctx.strokeStyle = "#120a05"; ctx.lineWidth = 2;
    for (const [x, y] of [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]) {
      const px = clamp(x - hs / 2, 0, W - hs), py = clamp(y - hs / 2, 0, H - hs);
      ctx.fillRect(px, py, hs, hs); ctx.strokeRect(px, py, hs, hs);
    }
    ctx.restore();
  }
  if (!opts.img) { drawHlSample(ctx, W, H, !!opts.highlight); drawSubSample(ctx, W, H, !!opts.highlight); }
}
// текст сверху (заголовок) на превью — как в клипе; в окне его можно тянуть мышкой
function hlText() {
  const h = S.headline || {};
  const t = h.mode === "custom" ? (h.text || "ТВОЙ ТЕКСТ [ЗДЕСЬ]") : h.mode === "title"
    ? ((typeof AN !== "undefined" && AN && AN.moments && AN.moments[0] && AN.moments[0].title) || "Название клипа") : "";
  return h.upper === false ? t : t.toUpperCase();
}
function drawHlSample(ctx, W, H, editable) {
  const h = S.headline || {};
  ED.hlBox = null;
  if (!h.mode || h.mode === "off") return;
  const txt = hlText(); if (!txt.trim()) return;
  const size = Math.max(6, (+h.size || 84) * H / 1920), maxw = W * (+h.width || 88) / 100;
  const toks = [];
  txt.replace(/\[([^\]]*)\]|(\S+)/g, (_, a, b) => {
    (a !== undefined ? a.split(/\s+/).filter(Boolean).map((w) => [w, 1]) : [[b, 0]]).forEach((x) => toks.push(x));
  });
  ctx.save();
  ctx.font = `${size}px '${h.font || "Impact"}', Impact, sans-serif`; ctx.textBaseline = "top"; ctx.lineJoin = "round"; ctx.textAlign = "left";
  const lines = []; let cur = [];
  for (const t of toks) {
    const test = cur.concat([t]).map((x) => x[0]).join(" ");
    if (cur.length && ctx.measureText(test).width > maxw) { lines.push(cur); cur = [t]; } else cur.push(t);
  }
  if (cur.length) lines.push(cur);
  const lh = size * (+h.line_gap || 112) / 100;
  let y = H * (+h.y || 7) / 100;
  const y0 = y, sw = size * (h.stroke ?? 9) / 100 * 2;
  if (h.plate) {
    const wmax = Math.max(...lines.map((ln) => ctx.measureText(ln.map((x) => x[0]).join(" ")).width));
    ctx.globalAlpha = Math.max(0.1, Math.min(1, (h.plate_alpha ?? 65) / 100)); ctx.fillStyle = h.plate_color || "#000";
    ctx.beginPath(); ctx.roundRect((W - wmax) / 2 - size * 0.45, y - size * 0.25, wmax + size * 0.9, lh * lines.length + size * 0.4, size * 0.3); ctx.fill();
    ctx.globalAlpha = 1;
  }
  for (const ln of lines) {
    let x = (W - ctx.measureText(ln.map((q) => q[0]).join(" ")).width) / 2;
    for (const [w, a] of ln) {
      if (h.shadow) { const so = size * 0.07; ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillText(w, x + so, y + so); }
      if (sw > 0) { ctx.lineWidth = sw; ctx.strokeStyle = h.stroke_color || "#0A080E"; ctx.strokeText(w, x, y); }
      ctx.fillStyle = a ? (h.accent || "#FFC446") : (h.color || "#fff"); ctx.fillText(w, x, y);
      x += ctx.measureText(w + " ").width;
    }
    y += lh;
  }
  ED.hlBox = { y0: (y0 - size * 0.3) / H * CHt, y1: (y + size * 0.1) / H * CHt };
  if (editable) {
    ctx.strokeStyle = ED.dragHl ? "#ffc400" : "rgba(255,196,0,.55)"; ctx.setLineDash([6, 5]); ctx.lineWidth = 2;
    ctx.strokeRect(6, y0 - size * 0.3, W - 12, y - y0 + size * 0.4); ctx.setLineDash([]);
    ctx.font = `600 ${Math.max(9, 11 * W / CW)}px Segoe UI`; ctx.fillStyle = "#ffc400"; ctx.textAlign = "right"; ctx.textBaseline = "alphabetic";
    ctx.fillText("↕ текст — тяни", W - 12, y + size * 0.1 + 14 * W / CW);
  }
  ctx.restore();
}
function hlHit(e) {
  if (!ED.hlBox) return false;
  const y = edPt(e).y;
  return y >= ED.hlBox.y0 && y <= ED.hlBox.y1;
}
// пример субтитров на превью — в окне их можно перетащить по высоте
function drawSubSample(ctx, W, H, editable) {
  const sb = S.subs || {};
  if (!sb.on) return;
  const y = (typeof subY === "function" ? subY() : 74) / 100 * H;
  const size = Math.max(8, (+sb.size || 92) * H / 1920);
  const words = ["ЭТО", "БЫЛО", "НЕВЕРОЯТНО"].slice(0, Math.max(1, Math.min(3, +sb.words || 3)));
  ctx.save();
  ctx.font = `${size}px '${sb.font || "Impact"}', Impact, sans-serif`;
  ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  const txt = words.map((w) => (sb.upper === false ? w.toLowerCase() : w));
  let gap = size * 0.3, widths = txt.map((w) => ctx.measureText(w).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (txt.length - 1);
  if (total > W * 0.88) {                                 // как в видео: строка не выходит за край
    const kk = W * 0.88 / total;
    ctx.font = `${size * kk}px '${sb.font || "Impact"}', Impact, sans-serif`;
    gap *= kk; widths = widths.map((x) => x * kk);
  }
  let x = (W - widths.reduce((a, b) => a + b, 0) - gap * (txt.length - 1)) / 2;
  if (sb.box) {                                            // плашка под субтитрами
    const tw = widths.reduce((a, b) => a + b, 0) + gap * (txt.length - 1), pad = size * 0.18;
    ctx.globalAlpha = Math.max(0.1, Math.min(1, (sb.box_alpha ?? 70) / 100));
    ctx.fillStyle = sb.box_color || "#000"; ctx.fillRect(x - pad, y - size * 0.55 - pad, tw + pad * 2, size * 1.1 + pad * 2);
    ctx.globalAlpha = 1;
  }
  txt.forEach((w, i) => {
    ctx.lineWidth = Math.max(1, (+sb.outline || 7) * H / 1920 * 2);
    ctx.strokeStyle = "#000"; ctx.strokeText(w, x, y);
    ctx.fillStyle = i === 1 ? (sb.active || "#FFC446") : (sb.color || "#fff"); ctx.fillText(w, x, y);
    x += widths[i] + gap;
  });
  if (editable) {
    ctx.strokeStyle = ED.dragSub ? "#ffc400" : "rgba(255,196,0,.55)"; ctx.setLineDash([6, 5]); ctx.lineWidth = 2;
    ctx.strokeRect(6, y - size * 0.75, W - 12, size * 1.5); ctx.setLineDash([]);
    ctx.font = `600 ${Math.max(9, 11 * W / CW)}px Segoe UI`; ctx.fillStyle = "#ffc400"; ctx.textAlign = "right";
    ctx.fillText("↕ субтитры — тяни", W - 12, y - size * 0.75 - 8);
  }
  ctx.restore();
}
function subHit(e) {
  const sb = S.subs || {};
  if (!sb.on) return false;
  const cv = $("#edCanvas"), b = cv.getBoundingClientRect();
  const y = (e.clientY - b.top) / b.height * CHt;
  const size = Math.max(8, (+sb.size || 92) * CHt / 1920);
  return Math.abs(y - subY() / 100 * CHt) < size * 0.9;
}
function redraw() {
  const cv = $("#edCanvas");
  if (cv && ED.open) drawTo(cv.getContext("2d"), cv.width, cv.height, { highlight: true });
  drawLayoutMini();
}
function loop() {
  redraw();
  if (ED.vid && !ED.vid.paused) {
    $("#edTime").value = ED.vid.currentTime; $("#edTimeO").textContent = fmt(ED.vid.currentTime);
  }
  ED.raf = ED.open ? requestAnimationFrame(loop) : 0;
}
function drawLayoutMini() {
  const cv = $("#layoutMini");
  if (!cv || !["crop", "stream", "blur"].includes(S.format)) return;
  drawTo(cv.getContext("2d"), cv.width, cv.height, {});
  const t = $("#frameTitle"), h = $("#frameHint");
  if (t) t.textContent = isStream() ? "Вебка + низ" : isBlur() ? "Размытый фон" : "Что видно в клипе";
  if (h) h.textContent = isStream()
    ? "Выбери, где вебка и что внизу — двигай картинку мышкой прямо в превью."
    : isBlur() ? "Посмотри, как будет: двигай видео мышкой, колёсико — крупнее / мельче, размытие и затемнение фона — ползунками."
    : "Выбери, какая часть видео попадёт в вертикальный кадр, и посмотри, как будет.";
}

// --------------------------------------------------------------- панель слева
function syncSide() {
  const stream = isStream();
  $$("#layoutModal [data-for=stream]").forEach((el) => { el.hidden = !stream; });
  $("#edTitle").textContent = stream ? "Стрим: вебка + низ" : "Кадр клипа";
  $("#edN2").textContent = stream ? "2" : "1";
  if (!stream) ED.slot = "frame";
  else if (ED.slot === "frame") ED.slot = "cam";
  $$("#layoutModal .slot").forEach((b) => b.classList.toggle("on", b.dataset.slot === ED.slot));
  const s = st();
  $$("#edGameSrc button").forEach((b) => b.classList.toggle("on", (s.game_src || "stream") === b.dataset.v));
  $$("#edCamPos button").forEach((b) => b.classList.toggle("on", (s.cam_pos || "top") === b.dataset.v));
  $("#edCamH").value = s.cam_h || 35; $("#edCamHO").textContent = (s.cam_h || 35) + "%";
  $("#edFileRow").hidden = s.game_src !== "file";
  renderBgGrid();
  const fileSlot = stream && ED.slot === "game" && s.game_src === "file";
  $("#edMoveHint").textContent = fileSlot
    ? "Фон растягивается на весь низ сам — двигать его не нужно."
    : "Тяни картинку мышкой. Жёлтые уголки — уменьшить видео в кадре, фон вокруг — выше/ниже. Колёсико — ближе / дальше.";
  const r = regionOf(ED.slot), z = isBlur() ? clamp(+S.zoom || 1, 1, 3) : maxW(ED.slot) / r.w;
  $("#edZoom").value = z; $("#edZoomO").textContent = z.toFixed(1) + "×";
  if (isBlur()) $("#edMoveHint").textContent = "Тяни видео мышкой: влево-вправо — какая часть видна, вверх-вниз — где в кадре. Колёсико — крупнее / мельче.";
  $$("#layoutModal [data-for=blur]").forEach((el) => { el.hidden = !isBlur(); });
  if ($("#edBlur")) {
    $("#edBlur").value = +S.blur_sigma || 12; $("#edBlurO").textContent = $("#edBlur").value;
    $("#edDark").value = +(S.blur_dark ?? 22); $("#edDarkO").textContent = $("#edDark").value + "%";
  }
  $("#edZoom").disabled = fileSlot;
  const sk = Math.round(shrinkK() * 100);
  $("#edShrink").value = sk; $("#edShrinkO").textContent = sk + "%";
}
function setShrink(v, light) {
  v = clamp(Math.round(v), 40, 100);
  S.shrink = Object.assign({ on: false, size: 85, y: 50, bg: "blur" }, S.shrink || {});
  S.shrink.on = v < 100; S.shrink.size = v;
  syncSide(); if (!light && typeof renderSettings === "function") renderSettings(); saveSoon();
}
// мышь → координаты холста превью; что под курсором: уголок видео / фон вокруг
function edPt(e) {
  const b = $("#edCanvas").getBoundingClientRect();
  return { x: (e.clientX - b.left) / b.width * CW, y: (e.clientY - b.top) / b.height * CHt };
}
function shrinkHit(e) {
  const p = edPt(e), sb = shrinkBox(CW, CHt), r = 16;
  for (const [x, y] of [[sb.x, sb.y], [sb.x + sb.w, sb.y], [sb.x, sb.y + sb.h], [sb.x + sb.w, sb.y + sb.h]])
    if (Math.abs(p.x - clamp(x, 7, CW - 7)) < r && Math.abs(p.y - clamp(y, 7, CHt - 7)) < r) return "corner";
  if (sb.k < 0.995 && (p.x < sb.x || p.x > sb.x + sb.w || p.y < sb.y || p.y > sb.y + sb.h)) return "bg";
  return null;
}
$("#edShrink").addEventListener("input", (e) => setShrink(+e.target.value));
function setZoom(z, slot = ED.slot) {
  if (isBlur()) { S.zoom = Math.round(clamp(z, 1, 3) * 100) / 100; syncSide(); saveSoon(); return; }
  const r = regionOf(slot), w = maxW(slot) / clamp(z, 1, 6);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  setRegion(slot, fit({ x: cx - w / 2, y: cy - (w * r.h / r.w) / 2, w, h: w * r.h / r.w }, slot));
  syncSide();
}

// --------------------------------------------------------------- открыть / закрыть
async function openEditor() {
  const src = $("#source").value.trim().replace(/^"|"$/g, "");
  let m;
  try { m = await api("media_src", { path: src }); } catch (e) { toast(e.message, true); return; }
  ED.backup = JSON.parse(JSON.stringify({ stream: S.stream, frame: S.frame, crop_mode: S.crop_mode, subs: S.subs, shrink: S.shrink, headline: S.headline,
    zoom: S.zoom, focus: S.focus, blur_y: S.blur_y, blur_sigma: S.blur_sigma, blur_dark: S.blur_dark }));
  ED.srcW = m.width || 16; ED.srcH = m.height || 9;
  ED.open = true;
  $("#layoutModal").hidden = false; $("#edLoading").hidden = false;
  if (!isStream()) ED.slot = "frame";
  fitAll(); syncSide();
  if (isStream()) loadBgList();
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = media(m.path);
  v.addEventListener("loadeddata", () => {
    $("#edLoading").hidden = true;
    $("#edTime").max = v.duration || 1;
    if (!v.currentTime) v.currentTime = Math.min((v.duration || 0) * 0.3, 600);
  });
  v.addEventListener("error", () => { $("#edLoading").textContent = "Не удалось открыть видео"; });
  v.addEventListener("seeked", redraw);
  ED.vid = v;
  loadFill();
  cancelAnimationFrame(ED.raf); ED.raf = requestAnimationFrame(loop);
}
async function loadFill() {
  const s = st();
  if (ED.fill) { ED.fill.pause(); ED.fill = null; }
  if (s.game_src !== "file" || !s.game_file) return;
  await api("allow", { path: s.game_file }).catch(() => {});
  const f = document.createElement("video");
  f.muted = true; f.loop = true; f.playsInline = true; f.preload = "auto"; f.src = media(s.game_file);
  f.addEventListener("loadedmetadata", () => { try { f.currentTime = 0.05; } catch (_) { /* */ } });
  f.addEventListener("loadeddata", () => { if (ED.vid && !ED.vid.paused) f.play().catch(() => {}); redraw(); });
  ED.fill = f;
}
function closeEditor(keep) {
  if (!keep && ED.backup) Object.assign(S, JSON.parse(JSON.stringify(ED.backup)));
  if (keep && S.format === "crop") S.crop_mode = "manual";
  ED.open = false;
  if (ED.vid) { ED.vid.pause(); ED.vid.removeAttribute("src"); ED.vid.load(); }
  if (ED.fill) { ED.fill.pause(); ED.fill = null; }
  $("#layoutModal").hidden = true; $("#edPlay").textContent = "▶";
  renderSettings(); saveSoon();
  if (keep) toast(isStream() ? "Раскладка сохранена. Сохрани пресет, чтобы потом выбрать её в один клик" : isBlur() ? "Размытый фон настроен" : "Кадр сохранён — режим «Как настроил»");
}

$("#layoutBtn").onclick = openEditor;
// весь клип (короткое видео / «Весь клип») или минута с текущего места — со всеми эффектами
$("#edQuick").onclick = async () => {
  const t = ED.vid ? ED.vid.currentTime : 0;
  const src = $("#source").value.trim().replace(/^"|"$/g, "");
  closeEditor(true);
  try {
    await api("quick_preview", { path: src, t, secs: 60, settings: S });
    showProgress(true); poll();
    toast("Собираю клип со всеми эффектами…");
  } catch (e) { toast(e.message, true); }
};
$("#layoutX").onclick = () => closeEditor(false);
$("#layCancel").onclick = () => closeEditor(false);
$("#layOk").onclick = () => closeEditor(true);

// плеер
$("#edPlay").onclick = () => {
  const v = ED.vid; if (!v) return;
  if (v.paused) { v.play().catch(() => {}); ED.fill?.play().catch(() => {}); $("#edPlay").textContent = "❚❚"; }
  else { v.pause(); ED.fill?.pause(); $("#edPlay").textContent = "▶"; }
};
$("#edTime").addEventListener("input", () => {
  if (!ED.vid) return;
  ED.vid.currentTime = +$("#edTime").value; $("#edTimeO").textContent = fmt(+$("#edTime").value);
});

// левая панель
$$("#layoutModal .slot").forEach((b) => b.onclick = () => { ED.slot = b.dataset.slot; syncSide(); });
$$("#edGameSrc button").forEach((b) => b.onclick = async () => {
  st().game_src = b.dataset.v;
  if (b.dataset.v === "file" && !st().game_file) { await loadBgList(); if (!st().game_file) await pickFill(); }
  syncSide(); loadFill();
});
// ---- библиотека фонов
ED.bgs = [];
async function loadBgList() {
  try { const r = await api("bg_list", {}); ED.bgs = r.items || []; } catch (e) { ED.bgs = []; }
  const s = st();
  if (s.game_src === "file" && !s.game_file && ED.bgs[0]) { s.game_file = ED.bgs[0].path; loadFill(); }
  renderBgGrid();
}
const escH = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
function renderBgGrid() {
  const g = $("#edBgGrid"); if (!g) return;
  const cur = (st().game_file || "").toLowerCase();
  if (!ED.bgs.length) { g.innerHTML = `<div class="hint" style="grid-column:1/-1">Фонов пока нет — нажми «+ Добавить фон» и выбери видео с геймплеем.</div>`; return; }
  g.innerHTML = ED.bgs.map((b, i) => `<button class="bg-tile${b.path.toLowerCase() === cur ? " on" : ""}" data-i="${i}" title="${escH(b.name)}">
      <span class="bg-img" style="background-image:url('${b.thumb ? media(b.thumb) : ""}')"></span><span class="bg-name">${escH(b.name)}</span>
      <span class="bg-x" data-x="${i}" title="Убрать из библиотеки">✕</span></button>`).join("");
  $$(".bg-tile", g).forEach((t) => t.onclick = async (e) => {
    const b = ED.bgs[+t.dataset.i];
    if (e.target.dataset.x !== undefined) {
      if (!confirm(`Убрать фон «${b.name}» из папки фонов?`)) return;
      const r = await api("bg_del", { path: b.path }).catch((er) => { toast(er.message, true); return null; });
      if (r) {
        ED.bgs = r.items;
        if ((st().game_file || "").toLowerCase() === b.path.toLowerCase()) st().game_file = "";
        renderBgGrid(); loadFill();
      }
      return;
    }
    st().game_src = "file"; st().game_file = b.path; ED.slot = "game"; syncSide(); loadFill();
  });
}
async function pickFill() {
  const p = await pick("video", "");
  if (!p) return;
  toast("Добавляю фон в библиотеку…");
  try {
    const r = await api("bg_add", { path: p });
    ED.bgs = r.items; st().game_file = r.path; st().game_src = "file"; ED.slot = "game";
  } catch (e) { toast(e.message, true); }
}
$("#edBgAdd").onclick = async () => { await pickFill(); syncSide(); loadFill(); };
$("#edBgFolder").onclick = () => api("bg_folder", {}).catch((e) => toast(e.message, true));
$$("#edCamPos button").forEach((b) => b.onclick = () => { st().cam_pos = b.dataset.v; fitAll(); syncSide(); });
$("#edCamH").addEventListener("input", () => { st().cam_h = +$("#edCamH").value; fitAll(); syncSide(); });
$("#edZoom").addEventListener("input", () => setZoom(+$("#edZoom").value));
$("#edBlur").addEventListener("input", () => { S.blur_sigma = +$("#edBlur").value; syncSide(); saveSoon(); });
$("#edDark").addEventListener("input", () => { S.blur_dark = +$("#edDark").value; syncSide(); saveSoon(); });
$("#edCenter").onclick = () => {
  if (isBlur()) { S.focus = 50; S.blur_y = 50; syncSide(); saveSoon(); return; }
  const r = regionOf(ED.slot);
  setRegion(ED.slot, fit({ x: (1 - r.w) / 2, y: (1 - r.h) / 2, w: r.w, h: r.h }, ED.slot)); syncSide();
};
$("#edReset").onclick = () => {
  if (isBlur()) { S.focus = 50; S.blur_y = 50; S.zoom = 1; S.blur_sigma = 12; S.blur_dark = 22; syncSide(); saveSoon(); return; }
  const d = { cam: { x: 0, y: 0, w: 0.28, h: 0.32 }, game: { x: 0, y: 0, w: 1, h: 1 }, frame: { x: 0.3, y: 0, w: 0.4, h: 1 } }[ED.slot];
  const r = fit(d, ED.slot);
  if (ED.slot !== "cam") { r.x = (1 - r.w) / 2; r.y = (1 - r.h) / 2; }
  setRegion(ED.slot, r); syncSide();
};

// мышь в превью: клик выбирает часть, перетаскивание двигает картинку, колёсико — масштаб
function slotAt(e) {
  const cv = $("#edCanvas"), b = cv.getBoundingClientRect();
  const sb = shrinkBox(CW, CHt);
  const y = ((e.clientY - b.top) / b.height * CHt - sb.y) / sb.k;
  if (!isStream()) return "frame";
  const sl = slots();
  return y >= sl.cam.y && y < sl.cam.y + sl.cam.h ? "cam" : "game";
}
$("#edCanvas").addEventListener("pointerdown", (e) => {
  let sh = shrinkHit(e);
  if (sh === "bg" && (hlHit(e) || subHit(e))) sh = null;   // текст и субтитры поверх фона — тянем их
  if (sh) {
    const p = edPt(e);
    ED.dragShrink = { mode: sh, y0: p.y, ys: +((S.shrink || {}).y ?? 50) };
    $("#edCanvas").setPointerCapture(e.pointerId);
    return;
  }
  if (hlHit(e) && !subHit(e)) {                            // тянем текст сверху по высоте
    ED.dragHl = { y0: edPt(e).y, ys: +((S.headline || {}).y || 7) };
    $("#edCanvas").setPointerCapture(e.pointerId);
    return;
  }
  if (subHit(e)) {                                         // тянем субтитры по высоте
    ED.dragSub = true;
    $("#edCanvas").setPointerCapture(e.pointerId);
    return;
  }
  ED.slot = slotAt(e); syncSide();
  if (isStream() && ED.slot === "game" && st().game_src === "file") return;
  const b = $("#edCanvas").getBoundingClientRect();
  ED.drag = { x0: e.clientX, y0: e.clientY, r0: Object.assign({}, regionOf(ED.slot)), sc: CW / b.width / shrinkK(),
    f0: +(S.focus ?? 50), by0: +(S.blur_y ?? 50) };
  $("#edCanvas").setPointerCapture(e.pointerId);
});
$("#edCanvas").addEventListener("pointermove", (e) => {
  if (ED.dragHl) {
    S.headline.y = Math.round(clamp(ED.dragHl.ys + (edPt(e).y - ED.dragHl.y0) / CHt * 100, 1, 85));
    saveSoon(); return;
  }
  if (ED.dragShrink) {
    const p = edPt(e), d = ED.dragShrink;
    if (d.mode === "corner") setShrink(Math.abs(p.x - CW / 2) * 2 / CW * 100, true);
    else {
      const free = CHt * (1 - shrinkK());
      if (free > 1) { S.shrink.y = Math.round(clamp(d.ys + (p.y - d.y0) / free * 100, 0, 100)); saveSoon(); }
    }
    return;
  }
  if (ED.dragSub) {
    const b = $("#edCanvas").getBoundingClientRect();
    S.subs.y = Math.round(Math.min(95, Math.max(5, (e.clientY - b.top) / b.height * 100)));
    return;
  }
  const hov = shrinkHit(e);
  $("#edCanvas").style.cursor = hov === "corner" ? "nwse-resize" : (hov === "bg" || subHit(e) || hlHit(e)) ? "ns-resize" : "";
  const d = ED.drag; if (!d) return;
  if (isBlur()) {
    const dx = (e.clientX - d.x0) * d.sc, dy = (e.clientY - d.y0) * d.sc, bb = blurBox(CW, CHt, ED.srcW, ED.srcH);
    if (bb.z > 1.001) S.focus = Math.round(clamp(d.f0 - dx / bb.w / (bb.z - 1) * 100, 0, 100));
    if (CHt - bb.h > 2) S.blur_y = Math.round(clamp(d.by0 + dy / (CHt - bb.h) * 100, 0, 100));
    saveSoon(); return;
  }
  const sl = slots()[ED.slot];
  const dx = (e.clientX - d.x0) * d.sc, dy = (e.clientY - d.y0) * d.sc;
  const r = Object.assign({}, d.r0);
  r.x = clamp(r.x - dx / sl.w * r.w, 0, 1 - r.w);
  r.y = clamp(r.y - dy / sl.h * r.h, 0, 1 - r.h);
  setRegion(ED.slot, r);
});
const up = () => {
  if ((ED.dragShrink || ED.dragHl) && typeof renderSettings === "function") renderSettings();
  ED.drag = null; ED.dragSub = false; ED.dragShrink = null; ED.dragHl = null; syncSide();
};
$("#edCanvas").addEventListener("pointerup", up);
$("#edCanvas").addEventListener("pointercancel", up);
$("#edCanvas").addEventListener("wheel", (e) => {
  e.preventDefault();
  ED.slot = slotAt(e);
  if (isStream() && ED.slot === "game" && st().game_src === "file") return;
  if (isBlur()) { setZoom((+S.zoom || 1) * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); return; }
  const z = maxW(ED.slot) / regionOf(ED.slot).w;
  const sz = Math.round(shrinkK() * 100);
  if (e.deltaY > 0 && z <= 1.001) { setShrink(sz - 4); return; }   // дальше некуда отдалять — уменьшаем видео в кадре
  if (e.deltaY < 0 && sz < 100) { setShrink(sz + 4); return; }
  setZoom(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
}, { passive: false });

// мини-превью в боковой панели следит за ползунками
document.addEventListener("input", (e) => { if (/^(stream|shrink)\./.test((e.target.dataset && e.target.dataset.k) || "")) drawLayoutMini(); });
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-k^='stream.'],[data-k^='shrink.'],[data-k='format'],[data-k='crop_mode']")) setTimeout(drawLayoutMini, 0);
});
$("#source").addEventListener("change", () => { ED.srcW = 16; ED.srcH = 9; });

// --------------------------------------------------------------- карточки моментов: вертикальное превью «как будет в клипе»
const imgCache = {};
function loadImg(src) {
  if (!src) return Promise.resolve(null);
  if (imgCache[src]) return imgCache[src];
  imgCache[src] = new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = media(src); });
  return imgCache[src];
}
async function ensureFillImg() {
  const s = st();
  if (!isStream() || s.game_src !== "file" || !s.game_file) { ED.fillImg = null; return; }
  if (!ED.bgs || !ED.bgs.length) { try { ED.bgs = (await api("bg_list", {})).items || []; } catch (_) { ED.bgs = []; } }
  const b = ED.bgs.find((x) => x.path.toLowerCase() === s.game_file.toLowerCase());
  ED.fillImg = b ? await loadImg(b.thumb) : null;
}
async function decorateMoments() {
  if (!AN || !AN.moments || !["crop", "stream", "blur"].includes(S.format)) {
    $$(".mom").forEach((el) => el.classList.remove("vert"));
    return;
  }
  await ensureFillImg();
  const cards = $$("#moments .mom");
  for (let i = 0; i < cards.length; i++) {
    const m = AN.moments[i], th = $(".th", cards[i]);
    if (!m || !th) continue;
    const im = await loadImg(m.thumb);
    if (!im) continue;
    cards[i].classList.add("vert");
    let cv = $("canvas.vthumb", th);
    if (!cv) { cv = document.createElement("canvas"); cv.className = "vthumb"; cv.width = 270; cv.height = 480; th.prepend(cv); }
    drawTo(cv.getContext("2d"), cv.width, cv.height, { img: im });
  }
}
// перерисовываем карточки после каждого обновления списка и при смене кадра
const _renderMoments = renderMoments;
renderMoments = function () { _renderMoments(); decorateMoments(); };
const _closeEditor = closeEditor;
closeEditor = function (keep) { _closeEditor(keep); decorateMoments(); };
document.addEventListener("click", (e) => { if (e.target.closest("[data-k='format'],[data-k^='stream.'],[data-k='crop_mode']")) setTimeout(decorateMoments, 0); });
document.addEventListener("keydown", (e) => {
  if (!ED.open) return;
  if (e.key === "Escape") closeEditor(false);
  if (e.key === " " && e.target.tagName !== "INPUT") { e.preventDefault(); $("#edPlay").click(); }
});
