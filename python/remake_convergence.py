#!/usr/bin/env python3
"""Iteration convergence analyzer and standalone SVG plotter for remake-anything."""
from __future__ import annotations

import argparse
from dataclasses import dataclass
import html
import json
from pathlib import Path
import sys
import tempfile
from typing import Any, Sequence
import xml.etree.ElementTree as ET


@dataclass(frozen=True)
class ShotMetric:
    index: int
    start: float
    end: float
    score: int
    visual: float
    color: float
    delta_e: float
    motion: float
    tips: tuple[str, ...]


@dataclass(frozen=True)
class IterationSnapshot:
    iteration: int
    label: str
    score: int
    visual: float
    color: float
    cuts: float
    motion: float
    audio: float | None
    duration: float
    mean_delta_e: float
    shots: tuple[ShotMetric, ...]


@dataclass(frozen=True)
class ConvergenceReport:
    snapshots: tuple[IterationSnapshot, ...]
    target: int
    converged: bool
    best_score: int
    best_iteration: int
    net_delta: int
    regressing_axes: tuple[str, ...]
    stalled_shots: tuple[str, ...]


def parse_snapshot(raw: dict[str, Any], iteration: int, label: str | None = None) -> IterationSnapshot:
    comp = raw.get("components", {})
    shots = tuple(
        ShotMetric(
            int(s["index"]), float(s.get("start", 0.0)), float(s.get("end", 0.0)), int(s["score"]),
            float(s.get("visual", 0.0)), float(s.get("color", 0.0)), float(s.get("deltaE", 0.0)),
            float(s.get("motion", 0.0)), tuple(str(t) for t in s.get("tips", ())),
        )
        for s in raw.get("shots", ())
    )
    mean_de = round(sum(s.delta_e for s in shots) / len(shots), 2) if shots else 0.0
    audio_val = comp.get("audio")
    return IterationSnapshot(
        iteration=iteration,
        label=str(label or raw.get("_label") or f"iter-{iteration}"),
        score=int(raw["score"]),
        visual=float(comp.get("visual", 0.0)),
        color=float(comp.get("color", 0.0)),
        cuts=float(comp.get("cuts", 0.0)),
        motion=float(comp.get("motion", 0.0)),
        audio=None if audio_val is None else float(audio_val),
        duration=float(comp.get("duration", 1.0)),
        mean_delta_e=mean_de,
        shots=shots,
    )


def load_snapshots(paths: Sequence[Path]) -> list[IterationSnapshot]:
    records: list[dict[str, Any]] = []
    for p in paths:
        text = p.read_text(encoding="utf-8").strip()
        if not text:
            continue
        if p.suffix == ".jsonl":
            records.extend(json.loads(line) for line in text.splitlines() if line.strip())
        else:
            loaded = json.loads(text)
            records.extend(loaded if isinstance(loaded, list) else [loaded])
    return [parse_snapshot(rec, idx + 1) for idx, rec in enumerate(records)]


def append_snapshot(history_path: Path, score_path: Path, label: str | None = None) -> list[IterationSnapshot]:
    payload = json.loads(score_path.read_text(encoding="utf-8"))
    existing = load_snapshots([history_path]) if history_path.exists() else []
    payload["_label"] = label or f"iter-{len(existing) + 1}"
    history_path.parent.mkdir(parents=True, exist_ok=True)
    with history_path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(payload, separators=(",", ":")) + "\n")
    return load_snapshots([history_path])


def analyze_convergence(
    snapshots: Sequence[IterationSnapshot], target: int = 85, stall_tol: int = 1, drop_tol: float = 0.02
) -> ConvergenceReport:
    if not snapshots:
        raise ValueError("At least one score.json snapshot is required.")
    best, latest = max(snapshots, key=lambda s: s.score), snapshots[-1]
    regressions: list[str] = []
    stalled: list[str] = []
    if len(snapshots) >= 2:
        prev = snapshots[-2]
        for name, old_v, new_v in (
            ("SSIM (visual)", prev.visual, latest.visual), ("CIELAB (color)", prev.color, latest.color),
            ("Motion energy", prev.motion, latest.motion), ("Cut F1", prev.cuts, latest.cuts),
        ):
            if old_v - new_v > drop_tol:
                regressions.append(f"{name} dropped {round(old_v * 100)}% -> {round(new_v * 100)}%")
        if latest.mean_delta_e - prev.mean_delta_e > 1.5:
            regressions.append(f"Mean CIELAB dE worsened {prev.mean_delta_e:.1f} -> {latest.mean_delta_e:.1f}")
        prev_shots = {s.index: s for s in prev.shots}
        for sh in sorted(latest.shots, key=lambda s: s.score):
            old_sh = prev_shots.get(sh.index)
            if old_sh and sh.score < target and (sh.score - old_sh.score) <= stall_tol:
                axis, val = min((("SSIM", sh.visual), ("CIELAB", sh.color), ("Motion", sh.motion)), key=lambda kv: kv[1])
                stalled.append(
                    f"Shot #{sh.index} ({sh.start:g}-{sh.end:g}s) stalled at {old_sh.score} -> {sh.score}/100 "
                    f"[bottleneck: {axis} {round(val * 100)}%, dE={sh.delta_e:.1f}]"
                )
    return ConvergenceReport(
        tuple(snapshots), target, latest.score >= target, best.score,
        best.iteration, latest.score - snapshots[0].score, tuple(regressions), tuple(stalled),
    )


def render_markdown(rep: ConvergenceReport) -> str:
    last = rep.snapshots[-1]
    status = f"CONVERGED (>= {rep.target})" if rep.converged else f"IN PROGRESS (< {rep.target})"
    lines = [
        "# Remake Convergence Summary", "",
        f"- **Status**: {status} | **Latest**: `{last.score}/100` | **Best**: `{rep.best_score}/100` (iter {rep.best_iteration}) | **Net Delta**: `{rep.net_delta:+d}`", "",
        "| Iter | Label | Score | SSIM | CIELAB | Mean dE | Motion | Cuts |",
        "|---:|---|---:|---:|---:|---:|---:|---:|",
        *[
            f"| {s.iteration} | `{s.label}` | **{s.score}** | {round(s.visual * 100)}% | "
            f"{round(s.color * 100)}% | {s.mean_delta_e:.1f} | {round(s.motion * 100)}% | {round(s.cuts * 100)}% |"
            for s in rep.snapshots
        ],
        "", "## Perceptual Axis Regressions",
        *([f"- {r}" for r in rep.regressing_axes] or ["- None detected in latest iteration."]),
        "", "## Stalled Shots",
        *([f"- {st}" for st in rep.stalled_shots] or ["- No stalled shots below target threshold."]),
    ]
    return "\n".join(lines) + "\n"


def render_svg(rep: ConvergenceReport) -> str:
    w, h, pad_l, pad_r, pad_t, pad_b = 760, 380, 56, 28, 48, 52
    pw, ph, n = w - pad_l - pad_r, h - pad_t - pad_b, len(rep.snapshots)
    x_of = lambda idx: pad_l + (pw / 2 if n == 1 else idx * pw / (n - 1))
    y_of = lambda val: round(pad_t + ph * (1.0 - max(0.0, min(100.0, val)) / 100.0), 2)
    els = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="remake-anything convergence curve">',
        f'<rect width="{w}" height="{h}" rx="12" fill="#0b0d10"/>',
        f'<text x="{pad_l}" y="28" fill="#e8eaed" font-family="ui-sans-serif,system-ui,sans-serif" font-size="15" font-weight="700">remake-anything Perceptual Convergence (target {rep.target}/100)</text>',
    ]
    for tick in (0, 25, 50, 75, 100):
        y = y_of(tick)
        els.append(f'<line x1="{pad_l}" y1="{y}" x2="{w - pad_r}" y2="{y}" stroke="#23272e" stroke-width="1"/>')
        els.append(f'<text x="{pad_l - 10}" y="{y + 4}" text-anchor="end" fill="#9aa0a6" font-family="ui-monospace,monospace" font-size="11">{tick}</text>')
    els.append(f'<line x1="{pad_l}" y1="{y_of(rep.target)}" x2="{w - pad_r}" y2="{y_of(rep.target)}" stroke="#22c55e" stroke-dasharray="6 4" stroke-width="1.5"/>')
    series = (
        ("Score", "#7c9cff", 3.0, [float(s.score) for s in rep.snapshots]),
        ("SSIM", "#38bdf8", 1.7, [s.visual * 100 for s in rep.snapshots]),
        ("CIELAB", "#f472b6", 1.7, [s.color * 100 for s in rep.snapshots]),
        ("Motion", "#facc15", 1.7, [s.motion * 100 for s in rep.snapshots]),
    )
    for idx, (name, color, sw, vals) in enumerate(series):
        lx = w - pad_r - (4 - idx) * 90
        els.append(f'<circle cx="{lx}" cy="23" r="4" fill="{color}"/><text x="{lx + 8}" y="27" fill="#cbd5e1" font-family="ui-sans-serif,system-ui,sans-serif" font-size="11">{name}</text>')
        if n > 1:
            pts = " ".join(f"{x_of(i):.2f},{y_of(v):.2f}" for i, v in enumerate(vals))
            els.append(f'<polyline fill="none" stroke="{color}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" points="{pts}"/>')
        for i, v in enumerate(vals):
            cx, cy = x_of(i), y_of(v)
            els.append(f'<circle cx="{cx:.2f}" cy="{cy:.2f}" r="{4.0 if idx == 0 else 2.6}" fill="{color}"/>')
            if idx == 0:
                els.append(f'<text x="{cx:.2f}" y="{max(pad_t + 12, cy - 9):.2f}" text-anchor="middle" fill="#e8eaed" font-family="ui-monospace,monospace" font-size="11" font-weight="700">{int(round(v))}</text>')
    for i, s in enumerate(rep.snapshots):
        els.append(f'<text x="{x_of(i):.2f}" y="{h - 18}" text-anchor="middle" fill="#9aa0a6" font-family="ui-monospace,monospace" font-size="11">{html.escape(s.label)}</text>')
    return "\n".join([*els, "</svg>\n"])


def run_self_test() -> int:
    with tempfile.TemporaryDirectory(prefix="remake-conv-test-") as tmp:
        root, hist = Path(tmp), Path(tmp) / "history.jsonl"
        frames = [
            (71, 0.80, 0.84, 0.40, [(1, 82, 0.86, 0.88, 6.0, 0.50), (2, 66, 0.74, 0.80, 10.0, 0.30)]),
            (81, 0.88, 0.88, 0.62, [(1, 88, 0.91, 0.90, 5.0, 0.70), (2, 74, 0.84, 0.86, 7.0, 0.54)]),
            (80, 0.89, 0.81, 0.58, [(1, 90, 0.93, 0.88, 6.0, 0.80), (2, 74, 0.85, 0.74, 13.0, 0.36)]),
        ]
        snaps: list[IterationSnapshot] = []
        for idx, (sc, vis, col, mot, sh_rows) in enumerate(frames, 1):
            p = root / f"score-{idx}.json"
            p.write_text(json.dumps({
                "score": sc, "components": {"visual": vis, "color": col, "cuts": 1.0, "motion": mot, "audio": None, "duration": 1.0},
                "shots": [{"index": i, "start": (i - 1) * 2.0, "end": i * 2.0, "score": ssc, "visual": sv, "color": scol, "deltaE": sde, "motion": sm} for i, ssc, sv, scol, sde, sm in sh_rows],
            }), encoding="utf-8")
            snaps = append_snapshot(hist, p, label=f"iter-{idx}")
        rep = analyze_convergence(snaps, target=85)
        assert not rep.converged and rep.best_score == 81 and rep.net_delta == 9
        assert any("CIELAB" in r for r in rep.regressing_axes) and any("Shot #2" in s for s in rep.stalled_shots)
        assert ET.fromstring(render_svg(rep)).tag.endswith("svg") and "Shot #2" in render_markdown(rep)
    print("SELF-TEST OK: history, axis regression, stalled shot, markdown, and SVG verified.")
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description="Analyze remake-anything multi-iteration convergence and emit SVG/Markdown.")
    ap.add_argument("inputs", nargs="*", help="score.json or history.jsonl paths")
    ap.add_argument("--history", type=Path, help="JSONL history file to read/append")
    ap.add_argument("--append", type=Path, help="Append a score.json snapshot to --history")
    ap.add_argument("--label", help="Iteration label when using --append")
    ap.add_argument("--target", type=int, default=85, help="Target similarity score (0-100, default: 85)")
    ap.add_argument("--svg", type=Path, help="Output path for standalone convergence.svg")
    ap.add_argument("--markdown", type=Path, help="Output path for Markdown summary")
    ap.add_argument("--self-test", action="store_true", help="Run zero-dependency self-test and exit")
    args = ap.parse_args(argv)
    if args.self_test:
        return run_self_test()
    if args.append:
        snaps = append_snapshot(args.history or (args.append.parent / "history.jsonl"), args.append, args.label)
    else:
        paths = ([args.history] if args.history else []) + [Path(p) for p in args.inputs]
        if not paths:
            ap.error("Provide score.json/history.jsonl path(s), --append, or --self-test.")
        snaps = load_snapshots(paths)
    rep = analyze_convergence(snaps, target=args.target)
    md = render_markdown(rep)
    if args.markdown:
        args.markdown.parent.mkdir(parents=True, exist_ok=True)
        args.markdown.write_text(md, encoding="utf-8")
    if args.svg:
        args.svg.parent.mkdir(parents=True, exist_ok=True)
        args.svg.write_text(render_svg(rep), encoding="utf-8")
    print(md.strip())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
