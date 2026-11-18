#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node scripts/cloud-schema.mjs
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/prisma"
cp -r .vercel src assets public "$work/"
cp -r prisma/schema.prisma prisma/postgres "$work/prisma/"
cp package*.json next.config.mjs postcss.config.mjs tailwind.config.ts tsconfig.json vercel.json .vercelignore "$work/"
(cd "$work" && vercel deploy --prod --yes)
