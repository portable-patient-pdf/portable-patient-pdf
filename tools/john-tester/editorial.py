"""Build an offline reading copy from the checked fictional gallery. Requires Poppler."""
import base64
import hashlib
import html
import re
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory


GALLERY = Path(__file__).resolve().parents[2] / "examples" / "john-tester"
TEMPLATE = """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>John Tester · Does it read well?</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#edf2f1;color:#173247;font:16px/1.45 system-ui,sans-serif}
header,main{max-width:1600px;padding:1em 3vw;margin:auto}header{background:#173247;color:white}
h1{font-size:1.45rem;margin:0}header p{margin:.35em 0}nav{display:flex;align-items:center;gap:.6em;flex-wrap:wrap}
button,select{font:inherit;border:1px solid #99beba;border-radius:5px;color:#134944;background:white;padding:.4em .65em;max-width:100%}
button:disabled{opacity:.62}button,input,select{cursor:pointer}label{white-space:nowrap}
h2{font-size:1.35rem;margin:0}h3{font-size:.95rem;color:#065b52}p{max-width:80ch}
article{display:grid;grid-template-columns:45% minmax(0,1fr);gap:1.5em;margin-bottom:2em}
img{width:100%;display:block;box-shadow:0 0 0 1px #c9d7d9}pre{margin:0;background:white;padding:1em;font:14px/1.55 ui-monospace,monospace;overflow:auto}
.wrap pre{white-space:pre-wrap;overflow-wrap:anywhere}
@media(max-width:920px){article{grid-template-columns:minmax(0,1fr);gap:.2em}header{padding:1em}}
@media print{header,nav{display:none}article{display:block;break-after:page}img{max-height:91vh;object-fit:contain}pre{white-space:pre-wrap;overflow-wrap:anywhere}}
</style>
<header><h1>Does it read well?</h1><p>John Tester · Fictional examples · COUNT files · PAGES pages</p>
<p>Read the full page aloud. Compare the words with the layout. Can you tell who is speaking, what they want and what travels with the copy?</p>
<nav aria-label="Examples"><select id="choice" aria-label="Choose an example">OPTIONS</select>
<button id="prev">Previous</button><button id="next">Next</button>
<label><input type="checkbox" id="wrap" checked> Wrap long lines</label></nav></header>
<main class="wrap">SECTIONS</main>
<script>
const choice=document.getElementById('choice'), prev=document.getElementById('prev'), next=document.getElementById('next');
const examples=[...document.querySelectorAll('section')];
function show(){
 const i=Math.max(0,examples.findIndex(e=>'#'+e.id===location.hash));
 choice.selectedIndex=i;
 examples.forEach((e,j)=>e.hidden=i!==j);
 prev.disabled=i===0; next.disabled=i===examples.length-1;
 window.scrollTo(0,0);
}
choice.onchange=()=>location.hash=choice.value;
prev.onclick=()=>location.hash=examples[choice.selectedIndex-1].id;
next.onclick=()=>location.hash=examples[choice.selectedIndex+1].id;
document.getElementById('wrap').onchange=e=>document.querySelector('main').classList.toggle('wrap',e.target.checked);
window.onhashchange=show; show();
</script></html>
"""


def build():
    """Show the actual visible pages and their text. Never substitute the generator inputs."""
    options, sections = [], []
    count = 0
    files = sorted(GALLERY.glob("J*.pdf"), key=lambda f: (f.name[:3] not in ("J02", "J25"), f.name))
    sums = (GALLERY / "SHA256SUMS").read_text().splitlines()
    if sorted(f"{hashlib.sha256(f.read_bytes()).hexdigest()}  {f.name}" for f in files) != sorted(sums) or not files:
        raise ValueError("Verify the gallery checksums first")
    for pdf in files:
        key = pdf.stem.split("-")[0]
        label = html.escape(pdf.stem.replace("-", " · "))
        options.append(f'<option value="{key}">{label}</option>')
        pages = subprocess.check_output(["pdftotext", "-layout", str(pdf), "-"]).decode().split("\f")
        if not pages[-1].strip():
            pages.pop()
        body = [f'<section id="{key}"><h2>{label}</h2>']
        with TemporaryDirectory() as tmp:
            subprocess.run(["pdftoppm", "-png", "-scale-to", "1240", str(pdf), tmp + "/page"], check=True)
            images = sorted(Path(tmp).glob("page-*.png"))
            if not pages or len(pages) != len(images):
                raise ValueError(f"Page count mismatch in {pdf.name}")
            for i, (page, image) in enumerate(zip(pages, images, strict=True), 1):
                if not page.strip() or "\ufffd" in page:
                    raise ValueError(f"Check text extraction in {pdf.name} page {i}")
                if key == "J25":
                    lines = [" ".join(line.split()) for line in page.splitlines()]
                    for name in ("Specification", "About", "Reading"):
                        if not any(re.fullmatch(name + r" https://\S+", line) for line in lines):
                            raise ValueError(f"Interleaved disclosure link in J25 ({name})")
                png = base64.b64encode(image.read_bytes()).decode()
                body.append(f'<article><div><h3>Page {i} of {len(pages)} · Layout</h3>'
                            f'<img loading="lazy" src="data:image/png;base64,{png}" alt="{label} page {i}. Full text follows."></div>'
                            f'<div><h3>Page {i} · Extracted text</h3><pre tabindex="0">{html.escape(page.rstrip())}</pre></div></article>')
                count += 1
        sections.append("".join(body) + "</section>")
    return (TEMPLATE.replace("COUNT", str(len(files))).replace("PAGES", str(count))
            .replace("OPTIONS", "".join(options)).replace("SECTIONS", "".join(sections)))


if __name__ == "__main__":
    if len(sys.argv) != 2 or Path(sys.argv[1]).suffix != ".html":
        raise SystemExit("Usage: python3 tools/john-tester/editorial.py NEW-FILE.html")
    result = build()
    with Path(sys.argv[1]).open("x", encoding="utf-8") as output:
        output.write(result)
