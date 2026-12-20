"""Empacota a compilação Vite para uso independente, sem servidor."""
import base64
from pathlib import Path
import re

root = Path("dist")
html = (root / "index.html").read_text(encoding="utf-8")
types = {".jpg": "image/jpeg", ".woff2": "font/woff2", ".svg": "image/svg+xml"}


def inline(match):
    path = root / match[0][1:]
    data = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{types[path.suffix]};base64,{data}"


for ext, tag, pattern in [
    ("css", "style", '<link rel="stylesheet"[^>]*>'),
    ("js", 'script type="module"', '<script type="module"[^>]*></script>'),
]:
    code = next(root.glob("assets/*." + ext)).read_text(encoding="utf-8")
    html = re.sub(pattern, lambda m: f'<{tag}>{code}</{tag.split()[0]}>', html)

html = re.sub(r"/assets/[\w.-]+\.(?:jpg|woff2|svg)", inline, html)
assert "/assets/" not in html and "data:image/jpeg" in html and "data:font" in html
Path("ViuTicket.html").write_text(html,encoding="utf-8")
