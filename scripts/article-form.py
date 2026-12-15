#!/usr/bin/env python3
"""Article-form detail text.

Detail-page full text is an article, not one paragraph: lead summary
(the existing short description, shown on the detail page) plus a
structured body with subheadings and short paragraphs.

No new facts are introduced here. Bodies are built only from the
already source-checked summary sentences (first-party sources
preferred; non-first-party claims were cross-checked against 2+
sources in the content audit, unconfirmed points stay marked
未確認 in the text). This script only regroups those sentences
under neutral structural subheadings and splits them into
paragraphs, in all eight languages (dictionary order:
zh-Hant, yue, zh-Hans, en, ja, ko, es, fr). Idempotent: values
already in article form are left untouched.

Usage: python3 scripts/article-form.py [impact|news|rest|all]
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

HEADINGS = {
    "collab": [
        ["聯動概要", "內容與展開", "記錄要點"],
        ["聯動概要", "內容同展開", "記錄要點"],
        ["联动概要", "内容与展开", "记录要点"],
        ["Collaboration overview", "What was released", "Record notes"],
        ["コラボ概要", "内容と展開", "記録メモ"],
        ["콜라보 개요", "내용과 전개", "기록 요점"],
        ["Resumen de la colaboración", "Contenido y despliegue", "Notas del registro"],
        ["Aperçu de la collaboration", "Contenu et déploiement", "Notes du registre"],
    ],
    "impact": [
        ["背景與起點", "經過", "結果與後續"],
        ["背景同起點", "經過", "結果同後續"],
        ["背景与起点", "经过", "结果与后续"],
        ["Background and starting point", "How it unfolded", "Outcome and aftermath"],
        ["背景と起点", "経過", "結果とその後"],
        ["배경과 출발점", "경과", "결과와 이후"],
        ["Contexto y punto de partida", "Desarrollo", "Resultado y secuelas"],
        ["Contexte et point de départ", "Déroulement", "Résultat et suites"],
    ],
    "news": [
        ["概要", "詳情", "相關資訊"],
        ["概要", "詳情", "相關資訊"],
        ["概要", "详情", "相关信息"],
        ["Overview", "Details", "Related information"],
        ["概要", "詳細", "関連情報"],
        ["개요", "상세", "관련 정보"],
        ["Resumen", "Detalles", "Información relacionada"],
        ["Aperçu", "Détails", "Informations liées"],
    ],
    "codex": [
        ["概要", "設定與作用"],
        ["概要", "設定同作用"],
        ["概要", "设定与作用"],
        ["Overview", "Role in the story"],
        ["概要", "設定と役割"],
        ["개요", "설정과 역할"],
        ["Resumen", "Papel en la historia"],
        ["Aperçu", "Rôle dans l'histoire"],
    ],
    "scenes": [
        ["場景背景", "解析"],
        ["場景背景", "解析"],
        ["场景背景", "解析"],
        ["Scene context", "Reading the scene"],
        ["場面の背景", "読み解き"],
        ["장면 배경", "해석"],
        ["Contexto de la escena", "Lectura de la escena"],
        ["Contexte de la scène", "Lecture de la scène"],
    ],
}

SENT_RE = re.compile(
    r"(?<=[。！？])\s*|(?<=[.!?])\s+(?=[A-ZÀ-ÖØ-Þ가-힯0-9《<\"'“«(])|(?<=;)\s+(?=[A-Z])"
)


def sentences(text: str) -> list[str]:
    text = text.strip()
    if not text:
        return []
    parts = [p.strip() for p in SENT_RE.split(text) if p and p.strip()]
    return parts or [text]


def paragraphs(sents: list[str], per: int = 2) -> list[str]:
    return [" ".join(sents[i : i + per]) if _latin(sents[i]) else "".join(sents[i : i + per])
            for i in range(0, len(sents), per)]


def _latin(s: str) -> bool:
    return bool(re.search(r"[A-Za-zÀ-ÿ]", s)) and not re.search(r"[一-鿿぀-ヿ가-힯0-9《]", s)


def article(text: str, kind: str, lang: int) -> str:
    """Regroup source-checked sentences into a headed article body."""
    if text.strip().startswith("<h4"):
        return text
    # Existing paragraph breaks (news) are kept as section seeds.
    blocks = [b.strip() for b in re.split(r"\n\n+", text) if b.strip()]
    sents: list[str] = []
    for b in blocks:
        sents.extend(sentences(b))
    if not sents:
        return text
    heads = HEADINGS[kind][lang]
    # Split sentences into len(heads) contiguous sections, as evenly
    # as possible, keeping source order (no reordering of facts).
    n = min(len(heads), len(sents))
    if n == 1:
        sections = [sents]
    else:
        base, extra = divmod(len(sents), n)
        sections, at = [], 0
        for i in range(n):
            take = base + (1 if i < extra else 0)
            sections.append(sents[at : at + take])
            at += take
    out = []
    for head, sec in zip(heads, sections):
        out.append(f"<h4>{head}</h4>")
        for para in paragraphs(sec):
            out.append(f"<p>{para}</p>")
    return "".join(out)


def load(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


def save(p: Path, data) -> None:
    # Preserve each file's existing layout (compact one-line vs indent-1).
    head = p.read_text(encoding="utf-8")[:200] if p.exists() else ""
    if "\n" not in head.strip():
        p.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    else:
        p.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def ids_in(page: str) -> set[str]:
    src = (ROOT / "content" / "pages" / f"{page}.ts").read_text(encoding="utf-8")
    return set(re.findall(r'data-i18n=\\"im\.([a-z]+\d+)\.t\\"', src))


def do_impact() -> int:
    path = ROOT / "data" / "i18n" / "impact.json"
    data = load(path)
    changed = 0
    for key, values in data.items():
        if not re.fullmatch(r"im\.[a-z]+\d+\.p", key):
            continue
        new = [article(v, "impact", i) for i, v in enumerate(values)]
        if new != values:
            data[key] = new
            changed += 1
    save(path, data)
    # Collaboration detail text lives in per-record data files.
    for rec_path in sorted((ROOT / "data" / "collab").glob("*.json")):
        rec = load(rec_path)
        values = rec["i18n"]["p"]
        new = [article(v, "collab", i) for i, v in enumerate(values)]
        if new != values:
            rec["i18n"]["p"] = new
            save(rec_path, rec)
            changed += 1
    return changed


def do_news() -> int:
    changed = 0
    for path in sorted((ROOT / "data" / "news").glob("*.json")):
        rec = load(path)
        full = rec["i18n"]["full"]
        new = [article(v, "news", i) for i, v in enumerate(full)]
        if new != full:
            rec["i18n"]["full"] = new
            save(path, rec)
            changed += 1
    return changed


def do_rest() -> int:
    """Codex (atlas) descriptions and scene readings: same treatment.
    People profiles already carry headed sections (surface / wound /
    relations / choices / versions) and music releases already carry
    release data, editions and tracklists, so they need no regrouping;
    their article styling lives in CSS."""
    changed = 0
    for path in sorted((ROOT / "data" / "i18n").glob("*.json")):
        data = load(path)
        touched = False
        for key, values in data.items():
            if re.fullmatch(r"cx\.[a-z0-9]+\.desc", key):
                kind = "codex"
            elif re.fullmatch(r"sc\d+\.ctx", key):
                kind = "scenes"
            else:
                continue
            new = [article(v, kind, i) for i, v in enumerate(values)]
            if new != values:
                data[key] = new
                changed += 1
                touched = True
        if touched:
            save(path, data)
    return changed


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "all"
    if mode in ("impact", "all"):
        print("impact/collab articles:", do_impact())
    if mode in ("news", "all"):
        print("news articles:", do_news())
    if mode in ("rest", "all"):
        print("codex/scenes articles:", do_rest())
