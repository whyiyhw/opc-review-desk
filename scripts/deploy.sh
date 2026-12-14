#!/usr/bin/env bash
# Deploy the Review Desk to Cloudflare (Workers static assets, the current form of Pages)
# as Worker "opc-review-desk" on the custom domain review.whyiyhw.com. wrangler creates the
# DNS record and certificate for the custom domain itself.
#
# Only what the browser needs is uploaded: the bundle and its config are built in a temp
# dir outside the repo, so scripts/, tests/, README and git files can never be published.
# The tests run first; if they fail, nothing is deployed.
# Usage: scripts/deploy.sh [--dry-run]
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
work="$(mktemp -d -t opc-review-desk)"
trap 'rm -rf "$work"' EXIT
(cd "$root" && node --test "tests/*.test.mjs" >/dev/null) || { echo "tests failed; not deploying" >&2; exit 1; }
# With the agentify-website skill at hand, also check that the network file matches the HOCON.
skill="${AGENTIFY_SKILL_DIR:-/tmp/agentic-web-ref/skills/agentify-website}"
if [ -f "$skill/scripts/build_network.mjs" ]; then
  node "$skill/scripts/build_network.mjs" "$root/review_desk.hocon" --manifest "$root/agent-manifest.json" --check >/dev/null \
    || { echo "build --check failed; not deploying" >&2; exit 1; }
else
  echo "warning: agentify-website skill not found at $skill; the network file was not checked against the HOCON" >&2
fi
mkdir -p "$work/public"
rsync -a --exclude '.git*' --exclude '.DS_Store' --exclude '.wrangler' --exclude 'node_modules' \
  --exclude '.assetsignore' --exclude 'wrangler.*' --exclude 'scripts/' --exclude 'tests/' \
  --exclude '/README.md' "$root/" "$work/public/"
cat > "$work/wrangler.jsonc" <<'JSON'
{
  "name": "opc-review-desk",
  "compatibility_date": "2026-12-01",
  "assets": { "directory": "./public" },
  "workers_dev": false,
  "routes": [{ "pattern": "review.whyiyhw.com", "custom_domain": true }]
}
JSON
echo "bundle: $(find "$work/public" -type f | wc -l | tr -d ' ') files"
cd "$work"
if [ "${1:-}" = "--dry-run" ]; then
  find public -type f | sed 's#^public/##' | sort
  npx wrangler deploy --dry-run
  exit 0
fi
npx wrangler deploy
