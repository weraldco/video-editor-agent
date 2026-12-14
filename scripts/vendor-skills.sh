#!/usr/bin/env bash
# Vendor the HyperFrames agent skills that match the pinned CLI (hyperframes@0.10.43).
# `hyperframes skills` only installs the latest skills, so we copy them from the release tag.
# Re-run after bumping HYPERFRAMES_VERSION in src/lib/run.ts.
set -euo pipefail

VERSION="0.10.43"
REF="v${VERSION}"
REPO="https://github.com/heygen-com/hyperframes"
SKILLS=(hyperframes hyperframes-cli hyperframes-registry media-use)

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VENDOR="$ROOT/.agents/skills/vendor"
LINKS="$ROOT/.claude/skills"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$REF" "$REPO" "$TMP/hyperframes"
SHA="$(git -C "$TMP/hyperframes" rev-parse HEAD)"

mkdir -p "$VENDOR" "$LINKS" "$ROOT/LICENSES"
for name in "${SKILLS[@]}"; do
  src="$TMP/hyperframes/skills/$name"
  if [ ! -f "$src/SKILL.md" ]; then
    echo "missing skills/$name/SKILL.md at $REF" >&2
    exit 1
  fi
  rm -rf "${VENDOR:?}/$name"
  cp -R "$src" "$VENDOR/$name"
  rm -f "$LINKS/$name"
  ln -s "../../.agents/skills/vendor/$name" "$LINKS/$name"
done

cp "$TMP/hyperframes/LICENSE" "$ROOT/LICENSES/Apache-2.0.txt"

cat > "$VENDOR/skills-lock.json" <<JSON
{
  "hyperframesVersion": "$VERSION",
  "source": "github:heygen-com/hyperframes",
  "ref": "$REF",
  "commit": "$SHA",
  "skills": ["${SKILLS[0]}", "${SKILLS[1]}", "${SKILLS[2]}", "${SKILLS[3]}"],
  "copiedAt": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
JSON

echo "vendored ${#SKILLS[@]} skills from $REF ($SHA)"
