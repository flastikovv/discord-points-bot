"""Optional: let an AI (free Google Gemini, or Claude) rank candidate moments and write titles.

Gemini: GEMINI_API_KEY env var (set by «Студия Монетизации») or config\\gemini_api_key.txt.
Claude: config\\claude_api_key.txt (or ANTHROPIC_API_KEY).
Any failure -> the caller falls back to local scoring, so the app never depends on it.
"""
import json, os, urllib.request, urllib.error

import engine

MODEL = "claude-opus-5-5"


def api_key():
    p = os.path.join(engine.CONFIG, "claude_api_key.txt")
    if os.path.isfile(p):
        for ln in open(p, encoding="utf-8-sig"):
            ln = ln.strip()
            if ln and not ln.startswith("#"):
                return ln
    return os.environ.get("ANTHROPIC_API_KEY")


def gemini_key():
    p = os.path.join(engine.CONFIG, "gemini_api_key.txt")
    if os.path.isfile(p):
        for ln in open(p, encoding="utf-8-sig"):
            ln = ln.strip()
            if ln and not ln.startswith("#"):
                return ln
    return os.environ.get("GEMINI_API_KEY")


GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash", "gemini-2.0-flash-lite", "gemini-flash-latest"]


def _gemini(prompt):
    key = gemini_key()
    body = json.dumps({
        "contents": [{"role": "user", "parts": [{"text": prompt + "\n\nОтветь только JSON по описанной схеме, без пояснений."}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.6},
    }).encode("utf-8")
    models = ([os.environ["GEMINI_MODEL"]] if os.environ.get("GEMINI_MODEL") else []) + GEMINI_MODELS
    last = None
    for m in models:
        req = urllib.request.Request(
            f"https://generativelanguage.googleapis.com/v1beta/models/{m}:generateContent",
            data=body, headers={"Content-Type": "application/json", "x-goog-api-key": key}, method="POST")
        data = None
        for attempt in range(2):
            try:
                with urllib.request.urlopen(req, timeout=180) as r:
                    data = json.loads(r.read().decode("utf-8"))
                break
            except urllib.error.HTTPError as e:
                last = RuntimeError("серверы Gemini перегружены, попробуй позже" if e.code in (500, 503) else
                                    "лимит Gemini исчерпан, подожди минуту" if e.code == 429 else f"Gemini HTTP {e.code}")
                if e.code in (500, 503) and attempt == 0:
                    import time
                    time.sleep(2)
                    continue
                if e.code in (404, 429, 500, 503):
                    break
                raise last
        if data is None:
            continue
        parts = (((data.get("candidates") or [{}])[0].get("content") or {}).get("parts") or [])
        text = "".join(p.get("text", "") for p in parts).strip()
        if text.startswith("```"):
            text = text.strip("`").split("\n", 1)[-1]
        return json.loads(text)
    raise last or RuntimeError("Gemini недоступен")


def engine_name():
    return "Gemini" if gemini_key() else "Claude"


def available():
    if gemini_key():
        return True
    try:
        import anthropic  # noqa: F401
    except Exception:
        return False
    return bool(api_key())


SCHEMA = {
    "type": "object",
    "properties": {
        "picks": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "index": {"type": "integer"},
                    "score": {"type": "integer"},
                    "title": {"type": "string"},
                },
                "required": ["index", "score", "title"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["picks"],
    "additionalProperties": False,
}


META_SCHEMA = {
    "type": "object",
    "properties": {
        "clips": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "index": {"type": "integer"},
                    "title": {"type": "string"},
                    "description": {"type": "string"},
                    "hashtags": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["index", "title", "description", "hashtags"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["clips"],
    "additionalProperties": False,
}


def _call(prompt, schema):
    if gemini_key():
        return _gemini(prompt + "\n\nСхема ответа (JSON Schema): " + json.dumps(schema, ensure_ascii=False))
    import anthropic
    client = anthropic.Anthropic(api_key=api_key(), timeout=180.0)
    resp = client.beta.messages.create(
        model=MODEL,
        max_tokens=16000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        output_config={"format": {"type": "json_schema", "schema": schema}},
        messages=[{"role": "user", "content": prompt}],
    )
    if resp.stop_reason == "refusal":
        raise RuntimeError("Claude отказался обрабатывать этот фрагмент")
    return json.loads("".join(b.text for b in resp.content if b.type == "text"))


def describe(ctx, clips, metas, s):
    """Upload title / description / hashtags for each clip. `metas` are the offline versions (kept on failure)."""
    hl = s.get("headline", {})
    md = s.get("meta", {})
    lang = s.get("language", "auto")
    tl = {"ru": "на русском", "en": "in English"}.get(lang, "на языке фрагмента")
    series = hl.get("text", "").replace("[", "").replace("]", "") if hl.get("mode") == "custom" else ""
    items = [f"[{i}] часть {i + 1}: {c.get('text', '')[:1200]}" for i, c in enumerate(clips)]
    prompt = (
        "Это нарезки одного видео для YouTube Shorts / TikTok / Reels. Для каждой напиши " + tl + ":\n"
        "- title: цепкое название до 70 символов" + (f" (серия называется «{series}», добавь «часть N»)" if series else "") + ";\n"
        "- description: 1–3 коротких предложения, о чём фрагмент, без спойлера концовки, с призывом досмотреть/подписаться;\n"
        f"- hashtags: 6–10 хештегов (с #), первым #shorts" +
        (f", обязательно включи: {md.get('tags')}" if md.get("tags") else "") + ".\n\n" + "\n".join(items))
    ctx.log(f"{engine_name()} пишет названия, описания и хештеги…")
    out = [dict(m) for m in metas]
    for c in _call(prompt, META_SCHEMA)["clips"]:
        i = c.get("index")
        if isinstance(i, int) and 0 <= i < len(out):
            tags = [t if t.startswith("#") else "#" + t for t in c.get("hashtags", []) if t.strip()]
            out[i] = {"title": c.get("title") or out[i]["title"], "description": c.get("description") or out[i]["description"],
                      "hashtags": tags or out[i]["hashtags"]}
            out[i]["description"] += "\n\n" + " ".join(out[i]["hashtags"])
    return out


def rank(ctx, pool, n, s):
    if not gemini_key() and not api_key():
        raise RuntimeError("нет ключа ИИ (Gemini или Claude)")
    lang = s.get("language", "auto")
    tl = {"ru": "на русском", "en": "in English"}.get(lang, "на языке фрагмента")
    items = []
    for i, c in enumerate(pool):
        items.append(f"[{i}] {engine.fmt_time(c['start'])}–{engine.fmt_time(c['end'])} "
                     f"({c['end'] - c['start']:.0f} с, локальная оценка {c.get('score100', 0)}): {c['text'][:900]}")
    prompt = (
        "Ты помогаешь нарезать длинное видео/стрим на вертикальные шортсы (YouTube Shorts, TikTok, Reels).\n"
        f"Ниже {len(pool)} кандидатов с расшифровкой речи. Выбери {n} лучших — тех, что смотрятся самостоятельно, "
        "с сильной зацепкой в первые секунды, законченной мыслью, эмоцией, шуткой или неожиданным фактом. "
        "Не бери повторяющиеся по смыслу фрагменты.\n"
        f"Для каждого выбранного дай score 0–100 и цепкий заголовок {tl} (до 60 символов, без хэштегов и кавычек).\n\n"
        + "\n".join(items)
    )
    ctx.log(f"Спрашиваю {engine_name()} о {len(pool)} кандидатах…")
    picks = _call(prompt, SCHEMA)["picks"]
    out = []
    for p in picks:
        i = p.get("index")
        if isinstance(i, int) and 0 <= i < len(pool) and pool[i] not in out:
            c = dict(pool[i])
            c["title"] = p.get("title") or None
            c["score100"] = max(0, min(100, int(p.get("score", 0))))
            c["parts"] = dict(c.get("parts", {}), **{engine_name(): round(c["score100"] / 100, 2)})
            out.append(c)
    if not out:
        raise RuntimeError("пустой ответ")
    ctx.log(f"{engine_name()} выбрал {len(out)} моментов")
    return out[:n]


STORY_SCHEMA = {
    "type": "object",
    "properties": {
        "stories": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "score": {"type": "integer"},
                    "pieces": {"type": "array", "items": {"type": "array", "items": {"type": "number"}}},
                },
                "required": ["title", "score", "pieces"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["stories"],
    "additionalProperties": False,
}


def stories(ctx, lines, s, dur, video_title=""):
    """lines: [(t, e, text)] — расшифровка кусками ~15 с. Возвращает [{title, score, pieces: [[a, b], …]}]."""
    if not gemini_key() and not api_key():
        raise RuntimeError("нет ключа ИИ (Gemini или Claude)")
    lang = s.get("language", "auto")
    tl = {"ru": "на русском", "en": "in English"}.get(lang, "на языке видео")
    lo, hi = int(s.get("story_min", 30) or 30), int(s.get("story_max", 90) or 90)
    n = int(s.get("story_count", 0) or 0)
    tr = "\n".join(f"[{int(a)}-{int(b)}] {x}" for a, b, x in lines)
    prompt = (
        "Ты монтажёр вертикальных шортсов (YouTube Shorts, TikTok, Reels). Ниже расшифровка длинного ролика "
        + (f"«{video_title}» " if video_title else "") + f"длиной {int(dur)} с, в квадратных скобках — секунды.\n"
        "В ролике идут несколько отдельных сюжетов/эпизодов (например: человек прыгает с парашютом, потом играет в хоккей "
        "и т.д.). Часто самый яркий момент сюжета (развязку) монтажёр ролика переставил в другое место — например, "
        "в начало или после другого эпизода, чтобы удержать зрителя.\n"
        "Задача: найди сюжеты" + (f" (до {n} самых интересных)" if n else "") + " и для каждого собери отдельный шортс:\n"
        "- pieces: 1–4 отрезка [начало, конец] в секундах В ПОРЯДКЕ ПОКАЗА в шортсе. Если развязка сюжета показана в ролике "
        "в другом месте — добавь её отдельным отрезком туда, где она должна быть по смыслу (обычно в конец, либо коротко "
        "в самое начало как зацепку). Не режь фразы посередине: начало и конец бери по границам строк расшифровки.\n"
        f"- суммарная длина отрезков сюжета от {lo} до {hi} с; если сюжет длиннее — оставь самое интересное.\n"
        "- сюжеты не должны повторять друг друга; рекламу, приветствия и прощания не бери.\n"
        f"- title: цепкое название шортса {tl}, до 60 символов, как кликбейт-заголовок (например «РАЗБИЛСЯ НА ПАРАШЮТЕ» "
        "или «ПРИНЯЛ 12 ШАЙБ В ЛИЦО»), без хештегов и кавычек.\n"
        "- score: 0–100 — насколько шортс зайдёт.\n\n" + tr
    )
    ctx.log(f"Спрашиваю {engine_name()}: какие сюжеты есть в ролике…")
    res = _call(prompt, STORY_SCHEMA).get("stories") or []
    out = []
    for st in res:
        pcs = []
        for p in st.get("pieces") or []:
            if isinstance(p, (list, tuple)) and len(p) >= 2:
                try:                                          # ИИ иногда пишет «1:05» вместо секунд
                    a = float(p[0]) if not isinstance(p[0], str) else engine.parse_time(p[0])
                    b = float(p[1]) if not isinstance(p[1], str) else engine.parse_time(p[1])
                except Exception:
                    continue
                a, b = max(0.0, a), min(float(dur), b)
                if b - a >= 1.5:
                    pcs.append([a, b])
        if pcs:
            out.append({"title": (st.get("title") or "").strip(), "score": max(0, min(100, int(st.get("score", 50) or 50))),
                        "pieces": pcs[:4]})
    if not out:
        raise RuntimeError("пустой ответ")
    ctx.log(f"{engine_name()} нашёл сюжетов: {len(out)}")
    return out
