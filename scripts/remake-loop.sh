#!/usr/bin/env bash
# Automated iterative render -> score -> convergence-tracking loop for remake-anything.
set -euo pipefail

PROJECT_DIR="."
REF_VIDEO=""
CANDIDATE_VIDEO="out/remake.mp4"
MIN_SCORE=85
MAX_ITERS=6
OUT_DIR="out/convergence"
AGENT_CMD=""
RENDER_COMPARE=0

usage() {
  cat <<'EOF'
Usage: remake-loop.sh [options]
  --project <dir>      Remotion workspace directory (default: .)
  --ref <path>         Reference video path relative to project (default: reference.mp4)
  --candidate <path>   Candidate render output path (default: out/remake.mp4)
  --min <0..100>       Target composite similarity score (default: 85)
  --max-iters <n>      Maximum render/score iterations (default: 6)
  --out-dir <dir>      Directory for history.jsonl & convergence.svg (default: out/convergence)
  --agent-cmd <cmd>    Shell command run between failed iterations to refine weak shots
  --compare            Also render out/compare.mp4 once --min score is reached
  -h, --help           Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --project) PROJECT_DIR="$2"; shift 2 ;;
    --ref) REF_VIDEO="$2"; shift 2 ;;
    --candidate) CANDIDATE_VIDEO="$2"; shift 2 ;;
    --min) MIN_SCORE="$2"; shift 2 ;;
    --max-iters) MAX_ITERS="$2"; shift 2 ;;
    --out-dir) OUT_DIR="$2"; shift 2 ;;
    --agent-cmd) AGENT_CMD="$2"; shift 2 ;;
    --compare) RENDER_COMPARE=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
CONVERGENCE_PY="$REPO_ROOT/python/remake_convergence.py"

PYTHON_BIN=""
for candidate_py in python3 python; do
  if command -v "$candidate_py" >/dev/null 2>&1 && "$candidate_py" --version >/dev/null 2>&1; then
    PYTHON_BIN="$candidate_py"
    break
  fi
done

run_remake() {
  if [[ -f "$REPO_ROOT/dist/index.js" ]]; then
    node "$REPO_ROOT/bin/remake-anything.js" "$@"
  else
    npx remake-anything "$@"
  fi
}

cd "$PROJECT_DIR"
[[ -z "$REF_VIDEO" ]] && REF_VIDEO="reference.mp4"
mkdir -p "$OUT_DIR"

for ((iter=1; iter<=MAX_ITERS; iter++)); do
  printf '\n=== [remake-loop] Iteration %d/%d (target >= %s/100) ===\n' "$iter" "$MAX_ITERS" "$MIN_SCORE"
  npm run render
  SCORE_DIR="$OUT_DIR/score-iter-$(printf '%02d' "$iter")"
  set +e
  run_remake score "$REF_VIDEO" "$CANDIDATE_VIDEO" -o "$SCORE_DIR" --min "$MIN_SCORE"
  SCORE_STATUS=$?
  set -e

  if [[ -n "$PYTHON_BIN" && -f "$CONVERGENCE_PY" && -f "$SCORE_DIR/score.json" ]]; then
    "$PYTHON_BIN" "$CONVERGENCE_PY" --history "$OUT_DIR/history.jsonl" --append "$SCORE_DIR/score.json" \
      --label "iter-$iter" --target "$MIN_SCORE" --svg "$OUT_DIR/convergence.svg" --markdown "$OUT_DIR/convergence.md"
  fi

  if [[ "$SCORE_STATUS" -eq 0 ]]; then
    printf '\nConverged (>= %s/100) on iteration %d!\n' "$MIN_SCORE" "$iter"
    [[ "$RENDER_COMPARE" -eq 1 ]] && run_remake compare "$REF_VIDEO" "$CANDIDATE_VIDEO" -o "out/compare.mp4"
    exit 0
  fi
  if [[ "$iter" -lt "$MAX_ITERS" ]]; then
    [[ -z "$AGENT_CMD" ]] && { echo "No --agent-cmd configured; stopping after iteration $iter." >&2; exit 1; }
    eval "$AGENT_CMD"
  fi
done

printf 'Did not reach --min %s within %s iterations. Inspect %s/convergence.md\n' "$MIN_SCORE" "$MAX_ITERS" "$OUT_DIR" >&2
exit 1
