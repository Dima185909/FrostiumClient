import os
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "ui"
BUILD_ROOT = Path(os.environ.get("TEMP", str(ROOT))) / "FrostiumBuild"
DST = BUILD_ROOT / "ui_stage"


def strip_css(text: str) -> str:
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    text = re.sub(r"\s+", " ", text)
    text = re.sub(r"\s*([{};:,>~])\s*", r"\1", text)
    return text.replace(";}", "}").strip()


def strip_html(text: str) -> str:
    text = re.sub(r"<!--(?!\[if).*?-->", "", text, flags=re.S)
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    return "\n".join(lines)


def strip_js_comments_safe(text: str) -> str:
    out = []
    i = 0
    n = len(text)
    in_str = None
    while i < n:
        ch = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if in_str:
            out.append(ch)
            if ch == "\\" and i + 1 < n:
                out.append(nxt)
                i += 2
                continue
            if ch == in_str:
                in_str = None
            i += 1
            continue
        if ch in ('"', "'", "`"):
            in_str = ch
            out.append(ch)
            i += 1
            continue
        if ch == "/" and nxt == "*":
            end = text.find("*/", i + 2)
            i = n if end == -1 else end + 2
            continue
        if ch == "/" and nxt == "/":
            prev = out[-1] if out else "\n"
            if prev == ":":
                out.append(ch)
                i += 1
                continue
            end = text.find("\n", i + 2)
            i = n if end == -1 else end
            continue
        out.append(ch)
        i += 1
    lines = [ln.strip() for ln in "".join(out).splitlines() if ln.strip()]
    return "\n".join(lines)


def main() -> None:
    if DST.exists():
        try:
            shutil.rmtree(DST)
        except OSError:
            pass
    DST.mkdir(parents=True, exist_ok=True)
    for item in SRC.iterdir():
        if not item.is_file():
            continue
        ext = item.suffix.lower()
        target = DST / item.name
        if ext == ".css":
            target.write_text(strip_css(item.read_text(encoding="utf-8")), encoding="utf-8")
        elif ext == ".html":
            target.write_text(strip_html(item.read_text(encoding="utf-8")), encoding="utf-8")
        elif ext == ".js":
            target.write_text(strip_js_comments_safe(item.read_text(encoding="utf-8")), encoding="utf-8")
        else:
            shutil.copy2(item, target)
    print(f"[OK] Prepared protected UI staging folder: {DST}")


if __name__ == "__main__":
    main()
