#!/usr/bin/env python3
"""Build the walter-ui-score HTML reports from report.json.

Usage:
    python3 build_report.py <report-dir>

<report-dir> must contain report.json (see references/report-schema.md), and the
screenshot and recording files it references (paths relative to <report-dir>).

Writes two files into <report-dir>:
    report.html     Self-contained: every image and video is embedded, and it
                    carries its own styles and light/dark theme. Open it in any
                    browser, offline, or share it.
    report.t3.html  For inline display in T3 Code (html_preview / html_render).
                    It uses T3's theme variables, has no page chrome, and
                    references images by absolute path, which T3 inlines itself.

It also computes the weighted overall score and prints warnings for missing
files, scores that exceed the rubric's severity ceilings, and unknown IDs.
Standard library only; works with Python 3.8+.
"""

import base64
from decimal import Decimal, ROUND_HALF_UP
import html
import json
import mimetypes
import os
import sys

PRINCIPLES = [
    ("P1", "Task efficiency"),
    ("P2", "Clarity and learnability"),
    ("P3", "Feedback, control and error recovery"),
    ("P4", "Visual hierarchy and consistency"),
    ("P5", "Accessibility"),
]
PRINCIPLE_NAMES = dict(PRINCIPLES)
DEFAULT_WEIGHTS = {"P1": 0.25, "P2": 0.25, "P3": 0.15, "P4": 0.25, "P5": 0.10}
SEVERITY = {4: "Critical", 3: "Major", 2: "Minor", 1: "Cosmetic"}
SEVERITY_CEILING = {4: 4, 3: 6}  # worst finding -> max score for that principle
RESULT_LABELS = {
    "completed": ("Completed", "success"),
    "difficulty": ("Completed with difficulty", "warning"),
    "failed": ("Failed", "destructive"),
    "stopped": ("Stopped before final step", "muted"),
}
VIDEO_EXT = {".webm", ".mp4", ".mov"}

warnings = []


def esc(value):
    return html.escape(str(value if value is not None else ""), quote=True)


def band_tone(score):
    if score >= 9:
        return "success"
    if score >= 7:
        return "info"
    if score >= 5:
        return "warning"
    return "destructive"


def severity_tone(sev):
    return {4: "destructive", 3: "destructive", 2: "warning", 1: "muted"}.get(sev, "muted")


class Media:
    """Resolves evidence paths for each output mode."""

    def __init__(self, report_dir):
        self.dir = os.path.abspath(report_dir)
        self.cache = {}

    def abs(self, rel):
        return os.path.normpath(os.path.join(self.dir, rel))

    def exists(self, rel):
        return os.path.isfile(self.abs(rel))

    def data_uri(self, rel):
        if rel not in self.cache:
            mime = mimetypes.guess_type(rel)[0] or "application/octet-stream"
            with open(self.abs(rel), "rb") as fh:
                self.cache[rel] = "data:%s;base64,%s" % (mime, base64.b64encode(fh.read()).decode("ascii"))
        return self.cache[rel]


def is_video(rel):
    return os.path.splitext(rel)[1].lower() in VIDEO_EXT


def chip(text, tone="muted", title=None):
    t = ' title="%s"' % esc(title) if title else ""
    return '<span class="chip tone-%s"%s>%s</span>' % (tone, t, esc(text))


def id_links(ids):
    return " ".join('<a class="ref" href="#%s">%s</a>' % (esc(i), esc(i)) for i in ids)


def media_html(paths, media, mode, captions):
    if not paths:
        return ""
    out = []
    for rel in paths:
        cap = captions.get(rel, os.path.basename(rel))
        if not media.exists(rel):
            out.append('<figure class="shot missing"><figcaption>Missing file: %s</figcaption></figure>' % esc(rel))
            continue
        if is_video(rel):
            if mode == "standalone":
                out.append(
                    '<figure class="shot"><video controls preload="metadata" src="%s"></video>'
                    "<figcaption>%s</figcaption></figure>" % (media.data_uri(rel), esc(cap))
                )
            else:
                out.append(
                    '<figure class="shot"><div class="video-note">Recording: <code>%s</code></div>'
                    "<figcaption>%s</figcaption></figure>" % (esc(media.abs(rel)), esc(cap))
                )
            continue
        if mode == "standalone":
            # Images are stored once in a JSON map and attached by a small script,
            # so a screenshot cited in several places is embedded only once.
            out.append(
                '<figure class="shot"><button type="button" class="zoom" aria-label="Enlarge: %s">'
                '<img data-media="%s" alt="%s" loading="lazy"></button><figcaption>%s</figcaption></figure>'
                % (esc(cap), esc(rel), esc(cap), esc(cap))
            )
            media.data_uri(rel)
        else:
            out.append(
                '<figure class="shot"><img src="%s" alt="%s"><figcaption>%s</figcaption></figure>'
                % (esc(media.abs(rel)), esc(cap), esc(cap))
            )
    return '<div class="shots">%s</div>' % "".join(out)


def validate(data, media):
    ids = set()
    for f in data.get("findings", []):
        ids.add(f.get("id"))
        if f.get("principle") not in PRINCIPLE_NAMES:
            warnings.append("Finding %s has unknown principle %r" % (f.get("id"), f.get("principle")))
        if f.get("severity") not in SEVERITY:
            warnings.append("Finding %s has severity %r (expected 1-4)" % (f.get("id"), f.get("severity")))
        if not f.get("evidence") and not f.get("measure"):
            warnings.append("Finding %s has no evidence or measured value" % f.get("id"))
    for s in data.get("strengths", []):
        ids.add(s.get("id"))
    paths = set()
    for item in data.get("findings", []) + data.get("strengths", []):
        paths.update(item.get("evidence", []))
    paths.update(e.get("path") for e in data.get("evidence", []) if e.get("path"))
    for p in sorted(paths):
        if not media.exists(p):
            warnings.append("Evidence file not found: %s" % p)
    scores = data.get("scores", {})
    for pid, _ in PRINCIPLES:
        s = scores.get(pid)
        if not s or not isinstance(s.get("score"), (int, float)) or not 1 <= s["score"] <= 10:
            warnings.append("Score for %s missing or outside 1-10" % pid)
            continue
        for ref in s.get("evidence", []):
            if ref not in ids:
                warnings.append("%s rationale cites unknown ID %s" % (pid, ref))
        sevs = [f["severity"] for f in data.get("findings", []) if f.get("principle") == pid and f.get("severity") in SEVERITY]
        if sevs:
            worst = max(sevs)
            cap = SEVERITY_CEILING.get(worst)
            if cap and s["score"] > cap:
                warnings.append(
                    "%s scored %s but has a %s finding (ceiling %s). Justify the exception in the rationale or lower the score."
                    % (pid, s["score"], SEVERITY[worst].lower(), cap)
                )


def weights_of(data):
    w = dict(DEFAULT_WEIGHTS)
    w.update(data.get("weights") or {})
    total = sum(w[p] for p, _ in PRINCIPLES)
    if abs(total - 1.0) > 0.001:
        warnings.append("Weights sum to %.3f, not 1.0; normalizing" % total)
        w = {p: w[p] / total for p, _ in PRINCIPLES}
    return w


def overall_of(data, w):
    scores = data.get("scores", {})
    total = Decimal("0")
    for pid, _ in PRINCIPLES:
        total += Decimal(str(scores.get(pid, {}).get("score", 0))) * Decimal(str(round(w[pid], 6)))
    return float(total.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


CSS = """
.wus { font-family: var(--font-sans); color: var(--foreground); line-height: 1.5; font-size: 14px; }
.wus *, .wus *::before, .wus *::after { box-sizing: border-box; }
.wus h1 { font-size: 22px; line-height: 1.25; margin: 0 0 4px; }
.wus h2 { font-size: 16px; margin: 32px 0 12px; padding-bottom: 6px; border-bottom: 1px solid var(--border); }
.wus h3 { font-size: 14px; margin: 0; }
.wus p { margin: 0; }
.wus code { font-family: var(--font-mono); font-size: 12px; background: var(--code-background, var(--muted)); padding: 1px 4px; border-radius: 4px; word-break: break-all; }
.wus .meta { color: var(--muted-foreground); font-size: 13px; }
.wus .box { background: var(--card); color: var(--card-foreground, var(--foreground)); border: 1px solid var(--border); border-radius: var(--radius); padding: 16px; }
.wus .stack > * + * { margin-top: 12px; }
.wus .chip { display: inline-block; font-size: 12px; font-weight: 600; line-height: 1; padding: 4px 8px; border-radius: 999px; white-space: nowrap;
  color: var(--tone); background: color-mix(in srgb, var(--tone) 14%, transparent); }
.wus .tone-success { --tone: var(--success); } .wus .tone-info { --tone: var(--info); }
.wus .tone-warning { --tone: var(--warning); } .wus .tone-destructive { --tone: var(--destructive); }
.wus .tone-muted { --tone: var(--muted-foreground); }
.wus a.ref { color: var(--primary); font-family: var(--font-mono); font-size: 12px; text-decoration: none; }
.wus a.ref:hover { text-decoration: underline; }
.wus a.ref:focus-visible, .wus button:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }

.wus .hero { display: flex; gap: 20px; align-items: center; flex-wrap: wrap; }
.wus .overall { min-width: 132px; text-align: center; }
.wus .overall .num { font-size: 44px; font-weight: 700; line-height: 1; color: var(--tone); font-variant-numeric: tabular-nums; }
.wus .overall .num small { font-size: 18px; color: var(--muted-foreground); font-weight: 600; }
.wus .overall .lbl { font-size: 12px; color: var(--muted-foreground); margin-top: 6px; }
.wus .scorecard { flex: 1 1 320px; display: grid; gap: 10px; margin: 0; padding: 0; list-style: none; }
.wus .row { display: grid; grid-template-columns: minmax(0, 1fr) 96px 40px; gap: 10px; align-items: center; }
.wus .row .name { font-size: 13px; min-width: 0; }
.wus .row .name b { font-family: var(--font-mono); font-size: 12px; margin-right: 6px; }
.wus .row .name .w { color: var(--muted-foreground); font-size: 12px; margin-left: 4px; }
.wus .bar { height: 8px; background: var(--muted); border-radius: 999px; overflow: hidden; }
.wus .bar > span { display: block; height: 100%; background: var(--tone); border-radius: 999px; }
.wus .row .val { text-align: right; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--tone); }
.wus .calc { margin-top: 12px; font-size: 12px; color: var(--muted-foreground); font-family: var(--font-mono); }

.wus dl.ctx { display: grid; grid-template-columns: max-content 1fr; gap: 6px 16px; margin: 0; }
.wus dl.ctx dt { color: var(--muted-foreground); font-size: 13px; }
.wus dl.ctx dd { margin: 0; }
.wus ul.plain { margin: 0; padding-left: 18px; }

.wus .task { display: grid; gap: 6px; }
.wus .task-head { display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; justify-content: space-between; }
.wus .steps { font-size: 12px; color: var(--muted-foreground); font-variant-numeric: tabular-nums; }

.wus .principle-head { display: flex; gap: 8px; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.wus .evid { margin-top: 8px; font-size: 12px; color: var(--muted-foreground); }

.wus .finding { border-left: 3px solid var(--tone); }
.wus .finding-head { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-bottom: 6px; }
.wus .finding-head .fid { font-family: var(--font-mono); font-weight: 700; font-size: 13px; margin-right: 2px; }
.wus .where { font-size: 12px; color: var(--muted-foreground); margin-bottom: 6px; }
.wus .measure { margin-top: 6px; font-size: 13px; }

.wus .shots { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; margin-top: 10px; }
.wus .shot { margin: 0; }
.wus .shot img, .wus .shot video { display: block; width: 100%; max-height: 320px; object-fit: contain; object-position: top;
  background: var(--muted); border: 1px solid var(--border); border-radius: calc(var(--radius) - 2px); }
.wus .shot figcaption { font-size: 12px; color: var(--muted-foreground); margin-top: 4px; }
.wus .shot.missing figcaption { color: var(--destructive); }
.wus .zoom { all: unset; display: block; width: 100%; cursor: zoom-in; border-radius: calc(var(--radius) - 2px); }
.wus .video-note { font-size: 12px; padding: 10px; background: var(--muted); border-radius: calc(var(--radius) - 2px); }
.wus .gallery .shots { grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); }
.wus .empty { color: var(--muted-foreground); font-size: 13px; }
"""

STANDALONE_CSS = """
:root {
  --background: #ffffff; --foreground: #18181b; --muted: #f4f4f5; --muted-foreground: #5f5f6a;
  --card: #ffffff; --border: #e4e4e7; --ring: #2563eb; --primary: #1d4ed8; --code-background: #f4f4f5;
  --success: #15803d; --info: #1d4ed8; --warning: #a16207; --destructive: #b91c1c;
  --radius: 10px; --font-sans: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root { --background: #0f0f12; --foreground: #ececef; --muted: #1f1f25; --muted-foreground: #a1a1aa;
    --card: #17171c; --border: #2c2c35; --ring: #60a5fa; --primary: #7cb0ff; --code-background: #1f1f25;
    --success: #4ade80; --info: #7cb0ff; --warning: #facc15; --destructive: #f87171; color-scheme: dark; }
}
html, body { margin: 0; background: var(--background); }
.page { max-width: 1040px; margin: 0 auto; padding: 32px 16px 64px; }
.page header { margin-bottom: 20px; }
dialog.lightbox { border: 0; padding: 0; background: transparent; max-width: 96vw; max-height: 96vh; }
dialog.lightbox::backdrop { background: rgba(0,0,0,.8); }
dialog.lightbox img { display: block; max-width: 96vw; max-height: 90vh; object-fit: contain; border-radius: 6px; }
dialog.lightbox p { color: #fff; font: 13px var(--font-sans); margin: 8px 0 0; text-align: center; }
dialog.lightbox button { position: fixed; top: 12px; right: 16px; font: 600 14px var(--font-sans); padding: 8px 12px;
  border-radius: 8px; border: 0; background: #fff; color: #111; cursor: pointer; }
"""

STANDALONE_JS = """
(function () {
  var media = JSON.parse(document.getElementById('wus-media').textContent);
  document.querySelectorAll('img[data-media]').forEach(function (img) {
    var src = media[img.getAttribute('data-media')]; if (src) img.src = src;
  });
  var dlg = document.getElementById('wus-lightbox');
  if (!dlg || !dlg.showModal) return;
  var big = dlg.querySelector('img'), cap = dlg.querySelector('p');
  document.querySelectorAll('button.zoom').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var img = btn.querySelector('img'); big.src = img.src; big.alt = img.alt; cap.textContent = img.alt; dlg.showModal();
    });
  });
  dlg.querySelector('button').addEventListener('click', function () { dlg.close(); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
})();
"""


def build_body(data, media, mode, w, overall):
    captions = {e["path"]: e.get("caption", "") for e in data.get("evidence", []) if e.get("path")}
    scores = data.get("scores", {})
    parts = []

    meta_bits = [data.get("date"), data.get("environment")]
    if data.get("viewports"):
        meta_bits.append("Viewports: " + ", ".join(data["viewports"]))
    if data.get("tools"):
        meta_bits.append("Tools: " + ", ".join(data["tools"]))
    meta = " · ".join(esc(b) for b in meta_bits if b)
    if mode == "standalone":
        parts.append('<header><h1>UI Score: %s</h1><p class="meta">%s</p></header>' % (esc(data.get("app", "")), meta))
    else:
        parts.append('<p class="meta" style="margin-bottom:12px">%s</p>' % meta)

    # Scorecard
    rows = []
    calc = []
    for pid, name in PRINCIPLES:
        s = scores.get(pid, {})
        val = s.get("score", 0)
        tone = band_tone(val)
        partial = " " + chip("partial coverage", "warning") if s.get("coverage") == "partial" else ""
        rows.append(
            '<li class="row tone-%s"><span class="name"><b>%s</b>%s<span class="w">%d%%</span>%s</span>'
            '<span class="bar" role="img" aria-label="%s out of 10"><span style="width:%d%%"></span></span>'
            '<span class="val">%s</span></li>'
            % (tone, pid, esc(name), round(w[pid] * 100), partial, esc(val), int(val * 10), esc(val))
        )
        calc.append("%s×%.2f" % (val, w[pid]))
    parts.append(
        '<section class="box"><div class="hero"><div class="overall tone-%s"><div class="num">%s<small>/10</small></div>'
        '<div class="lbl">Overall usability</div></div><ul class="scorecard">%s</ul></div>'
        '<div class="calc">%s = %s</div></section>'
        % (band_tone(overall), overall, "".join(rows), " + ".join(calc), overall)
    )

    # Context
    tasks = data.get("tasks", [])
    sources = sorted({t.get("source", "") for t in tasks if t.get("source")})
    task_src = ""
    if sources == ["inferred"]:
        task_src = " (inferred)"
    elif sources == ["provided"]:
        task_src = " (provided by the user)"
    ctx = ['<dt>Users</dt><dd>%s</dd>' % esc(data.get("users", "—"))]
    ctx.append(
        '<dt>Core tasks%s</dt><dd><ul class="plain">%s</ul></dd>'
        % (esc(task_src), "".join("<li><b>%s</b> %s%s</li>" % (
            esc(t.get("id")), esc(t.get("goal")),
            " " + chip(t["source"], "muted") if len(sources) > 1 and t.get("source") else "") for t in tasks))
    )
    nc = data.get("not_covered") or []
    ctx.append('<dt>Not covered</dt><dd>%s</dd>' % (
        '<ul class="plain">%s</ul>' % "".join("<li>%s</li>" % esc(x) for x in nc) if nc else "—"))
    parts.append('<h2>Context</h2><dl class="ctx">%s</dl>' % "".join(ctx))

    # Task results
    if tasks:
        cards = []
        for t in tasks:
            label, tone = RESULT_LABELS.get(t.get("result"), (t.get("result", "—"), "muted"))
            steps = []
            if t.get("steps") is not None:
                steps.append("%s steps taken" % t["steps"])
            if t.get("shortest") is not None:
                steps.append("shortest path found: %s" % t["shortest"])
            cards.append(
                '<div class="box task"><div class="task-head"><h3>%s · %s</h3>%s</div>'
                '<div class="steps">%s</div>%s</div>'
                % (esc(t.get("id")), esc(t.get("goal")), chip(label, tone), esc(" · ".join(steps)),
                   "<p>%s</p>" % esc(t["notes"]) if t.get("notes") else "")
            )
        parts.append('<h2>Task results</h2><div class="stack">%s</div>' % "".join(cards))

    # Scores by principle
    blocks = []
    for pid, name in PRINCIPLES:
        s = scores.get(pid, {})
        val = s.get("score", 0)
        cov = s.get("coverage", "full")
        cov_note = ""
        if cov == "partial" and s.get("coverage_note"):
            cov_note = '<p class="evid">Partial coverage: %s</p>' % esc(s["coverage_note"])
        blocks.append(
            '<div class="box"><div class="principle-head"><h3>%s %s</h3>%s</div><p>%s</p>%s%s</div>'
            % (pid, esc(name), chip("%s/10" % val, band_tone(val)), esc(s.get("rationale", "")), cov_note,
               '<p class="evid">Evidence: %s</p>' % id_links(s.get("evidence", [])) if s.get("evidence") else "")
        )
    parts.append('<h2>Scores by principle</h2><div class="stack">%s</div>' % "".join(blocks))

    # Findings
    findings = sorted(
        data.get("findings", []),
        key=lambda f: (-int(f.get("severity", 0) or 0), f.get("principle", ""), f.get("id", "")),
    )
    if findings:
        cards = []
        for f in findings:
            sev = f.get("severity")
            tone = severity_tone(sev)
            where = " · ".join(x for x in [f.get("task"), f.get("screen")] if x)
            conf = " " + chip("inferred", "warning", "Not directly verified by interaction") if f.get("confidence") == "inferred" else ""
            cards.append(
                '<article class="box finding tone-%s" id="%s"><div class="finding-head"><span class="fid">%s</span>%s%s%s</div>'
                '%s<p>%s</p>%s%s</article>'
                % (tone, esc(f.get("id")), esc(f.get("id")), chip("%s %s" % (sev, SEVERITY.get(sev, "?")), tone),
                   chip("%s %s" % (f.get("principle"), PRINCIPLE_NAMES.get(f.get("principle"), "")), "muted"), conf,
                   '<div class="where">%s</div>' % esc(where) if where else "", esc(f.get("observed", "")),
                   '<p class="measure"><b>Measured:</b> %s</p>' % esc(f["measure"]) if f.get("measure") else "",
                   media_html(f.get("evidence", []), media, mode, captions))
            )
        parts.append('<h2>Findings (%d)</h2><div class="stack">%s</div>' % (len(findings), "".join(cards)))
    else:
        parts.append('<h2>Findings</h2><p class="empty">No findings recorded.</p>')

    # Strengths
    strengths = data.get("strengths", [])
    if strengths:
        cards = []
        for s in strengths:
            cards.append(
                '<article class="box" id="%s"><div class="finding-head"><span class="fid">%s</span>%s</div><p>%s</p>%s</article>'
                % (esc(s.get("id")), esc(s.get("id")),
                   chip("%s %s" % (s.get("principle"), PRINCIPLE_NAMES.get(s.get("principle"), "")), "success"),
                   esc(s.get("text", "")), media_html(s.get("evidence", []), media, mode, captions))
            )
        parts.append('<h2>Strengths (%d)</h2><div class="stack">%s</div>' % (len(strengths), "".join(cards)))

    # Evidence gallery (standalone only; the T3 view already shows evidence inline and stays small)
    ev = data.get("evidence", [])
    if ev:
        if mode == "standalone":
            parts.append('<h2>Evidence (%d)</h2><div class="gallery">%s</div>'
                         % (len(ev), media_html([e["path"] for e in ev if e.get("path")], media, mode, captions)))
        else:
            parts.append('<h2>Evidence</h2><p class="meta">%d screenshots and recordings are in the full report.</p>' % len(ev))
    return "".join(parts)


def render(data, media, mode, w, overall):
    body = build_body(data, media, mode, w, overall)
    title = "UI Score: %s" % esc(data.get("app", ""))
    if mode == "standalone":
        media_map = json.dumps({k: v for k, v in media.cache.items() if not is_video(k)}).replace("</", "<\\/")
        return (
            '<!doctype html><html lang="en"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width, initial-scale=1"><title>%s</title>'
            "<style>%s%s</style></head><body><main class=\"page wus\">%s</main>"
            '<dialog class="lightbox" id="wus-lightbox" aria-label="Screenshot"><button type="button">Close</button><img alt=""><p></p></dialog>'
            '<script type="application/json" id="wus-media">%s</script><script>%s</script></body></html>'
            % (title, STANDALONE_CSS, CSS, body, media_map, STANDALONE_JS)
        )
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>%s</title><style>%s</style></head>'
        '<body><main class="wus">%s</main></body></html>' % (title, CSS, body)
    )


def main():
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    report_dir = sys.argv[1]
    src = os.path.join(report_dir, "report.json")
    with open(src, encoding="utf-8") as fh:
        data = json.load(fh)
    media = Media(report_dir)
    validate(data, media)
    w = weights_of(data)
    overall = overall_of(data, w)

    t3 = render(data, media, "t3", w, overall)
    standalone = render(data, media, "standalone", w, overall)
    out_t3 = os.path.join(media.dir, "report.t3.html")
    out_sa = os.path.join(media.dir, "report.html")
    with open(out_t3, "w", encoding="utf-8") as fh:
        fh.write(t3)
    with open(out_sa, "w", encoding="utf-8") as fh:
        fh.write(standalone)

    print("Overall usability: %s/10" % overall)
    print("Self-contained report: %s (%.1f MB)" % (out_sa, os.path.getsize(out_sa) / 1e6))
    print("T3 inline report:      %s (%d characters)" % (out_t3, len(t3)))
    if len(t3) > 500000:
        warnings.append("report.t3.html is over T3's 512,000-character limit; shorten text or drop findings' secondary images")
    for msg in warnings:
        print("WARNING: " + msg)


if __name__ == "__main__":
    main()
