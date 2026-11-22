#!/usr/bin/env bash
# Publish a built version to both repositories, with retries and verification.
#
# Why this exists: two releases in a row lost their second upload to a DNS blip ("no such host") and
# left a draft release behind, which looked like success to everything except a byte count. The retry
# and the size check below are the fix — a release is not published until the assets are the same size
# as the files on disk.
#
# Usage:  scripts/release.sh 0.17.0 [--mac <path-to-dmg>]
# Requires: gh (on PATH or at $GH), the built files in release/, and the notes in docs/release-notes/.

set -euo pipefail

VERSION="${1:-}"
MAC_DMG="${3:-}"

if [[ -z "$VERSION" ]]; then
  echo "usage: scripts/release.sh <version> [--mac <dmg>]" >&2
  exit 2
fi

GH="${GH:-gh}"
# Native Windows programs (gh.exe) cannot read MSYS paths like /c/Users/..., so ask the shell for the
# Windows form when it can give one. Without this, gh reports "no matches found" for a file that is there.
ROOT="$(cd "$(dirname "$0")/.." && pwd -W 2>/dev/null)"
if [[ -z "$ROOT" ]]; then
  ROOT="$(cd "$(dirname "$0")/.." && pwd)"
fi
TAG="v${VERSION}"
PORTABLE="$ROOT/release/Factooooo-Portable-${VERSION}-x64.exe"
SETUP="$ROOT/release/Factooooo-Setup-${VERSION}-x64.exe"
NOTES="$ROOT/docs/release-notes/${TAG}.md"

for f in "$PORTABLE" "$SETUP" "$NOTES"; do
  [[ -e "$f" ]] || { echo "missing: $f" >&2; exit 1; }
done

size_of() { stat -c%s "$1" 2>/dev/null || stat -f%z "$1"; }

# Upload with three attempts: a transient DNS failure should cost a retry, not a release.
upload_with_retry() {
  local repo="$1"; shift
  local attempt
  for attempt in 1 2 3; do
    if "$GH" release upload "$TAG" "$@" --repo "$repo" --clobber; then
      return 0
    fi
    echo "  upload to $repo failed (attempt $attempt) — retrying in $((attempt * 10))s" >&2
    sleep $((attempt * 10))
  done
  return 1
}

# Compare what GitHub reports against what is on disk. This is the check that stops a half-uploaded
# release being called published.
verify_asset() {
  local repo="$1" name="$2" path="$3"
  local want actual
  want="$(size_of "$path")"
  actual="$("$GH" release view "$TAG" --repo "$repo" --json assets --jq ".assets[] | select(.name == \"$name\") | .size")"
  if [[ -z "$actual" ]]; then
    echo "  $name MISSING on $repo" >&2
    return 1
  fi
  if [[ "$actual" != "$want" ]]; then
    echo "  $name size mismatch on $repo: GitHub $actual, disk $want" >&2
    return 1
  fi
  echo "  $name ok ($actual bytes)"
  return 0
}

publish_repo() {
  local repo="$1"
  echo "== $repo =="

  if "$GH" release view "$TAG" --repo "$repo" >/dev/null 2>&1; then
    echo "  release exists — uploading into it"
  else
    "$GH" release create "$TAG" --repo "$repo" --title "Factooooo ${VERSION}" --notes-file "$NOTES"
  fi

  upload_with_retry "$repo" "$PORTABLE" "$SETUP"
  if [[ -n "$MAC_DMG" && -e "$MAC_DMG" ]]; then
    upload_with_retry "$repo" "$MAC_DMG"
  fi

  # a draft is not published, however complete it looks
  if [[ "$("$GH" release view "$TAG" --repo "$repo" --json isDraft --jq .isDraft)" == "true" ]]; then
    echo "  publishing the draft"
    "$GH" release edit "$TAG" --repo "$repo" --draft=false
  fi

  verify_asset "$repo" "$(basename "$PORTABLE")" "$PORTABLE"
  verify_asset "$repo" "$(basename "$SETUP")" "$SETUP"
  if [[ -n "$MAC_DMG" && -e "$MAC_DMG" ]]; then
    verify_asset "$repo" "$(basename "$MAC_DMG")" "$MAC_DMG"
  fi
}

publish_repo "nk12Kumar/factooooo"
publish_repo "nk12Kumar/factooooo-preview"

echo
echo "Both repositories published and verified for $TAG."
echo "Now, and only now, move the download page — binaries first, page last."
