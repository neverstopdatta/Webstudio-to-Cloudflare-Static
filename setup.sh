#!/usr/bin/env bash
# One-time setup: links your Webstudio project on the server.
# Run this once after cloning the repo and configuring .env.local.
# You will be prompted to paste your Webstudio share link.

set -e

if [ -z "$WS_PROJECT_DIR" ]; then
  echo "ERROR: WS_PROJECT_DIR is not set. Export it or run with:"
  echo "  WS_PROJECT_DIR=/path/to/ws-project ./setup.sh"
  exit 1
fi

echo "Creating project directory at $WS_PROJECT_DIR ..."
mkdir -p "$WS_PROJECT_DIR"
cd "$WS_PROJECT_DIR"

echo ""
echo "Linking Webstudio project..."
echo "When prompted, paste your Webstudio share link."
echo "(Share link must have 'Build' permission or higher)"
echo ""

npx wstd link

echo ""
echo "Done! Webstudio project linked in $WS_PROJECT_DIR"
echo ""
echo "Next steps:"
echo "  1. Run: wrangler login   (one-time Cloudflare auth)"
echo "  2. Run: npm run build"
echo "  3. Run: pm2 start npm --name deploy-tool -- start"
