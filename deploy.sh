#!/usr/bin/env sh
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
command -v node >/dev/null 2>&1 || { echo 'Install Node.js 24 LTS from https://nodejs.org/'; exit 1; }
printf '%s\n' 'TRACEFIELD - Vercel production deployment' 'First run requires Vercel login and project selection.'
npm run check
npm run build
npx --yes vercel --prod
