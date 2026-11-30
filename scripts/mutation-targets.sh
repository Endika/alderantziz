#!/usr/bin/env bash
# Comma-separated logic files a PR must leave without surviving mutants: every changed
# source file plus the source file behind every changed test (tests/<layer>/X.test.ts → src/**/X.ts).
# Components (.tsx), the app entry, type-only ports, the browser audio adapter
# (microphone and speakers) and the i18n setup stay out.
set -euo pipefail
base="$1"
# A deleted test counts too: removing it can leave its source with surviving mutants.
git diff --name-only --diff-filter=AMRD "$base"...HEAD -- src tests |
  while read -r f; do
    case "$f" in
      tests/*.test.ts) find src -name "$(basename "$f" .test.ts).ts" ;;
      *) [ -f "$f" ] && echo "$f" ;;
    esac
  done |
  grep -E '^src/.*\.ts$' |
  grep -vE '\.d\.ts$|^src/application/audio/port\.ts$|^src/infrastructure/audio/browserAudio\.ts$|^src/presentation/i18n/' |
  sort -u | paste -sd, -
