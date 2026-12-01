#!/bin/zsh
# Installs a macOS launchd job that runs scripts/nightly.sh every day at 07:30.
# Remove with: launchctl bootout gui/$(id -u)/com.finance-tracker.nightly && rm ~/Library/LaunchAgents/com.finance-tracker.nightly.plist
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LABEL="com.finance-tracker.nightly"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
# Use the Node major version pinned in .node-version (the native SQLite module is built for it).
WANT="$(cat "$ROOT/.node-version")"
NODE_BIN=""
for n in $(which -a node) /opt/homebrew/bin/node /opt/homebrew/opt/node@$WANT/bin/node; do
  [[ -x "$n" ]] && [[ "$("$n" -v)" == v$WANT.* ]] && { NODE_BIN="$n"; break; }
done
[[ -z "$NODE_BIN" ]] && { echo "Node $WANT not found. Install it (brew install node@$WANT) and retry."; exit 1; }
NODE_DIR="$(dirname "$NODE_BIN")"
PNPM_DIR="$(dirname "$(command -v pnpm)")"
sed "s|__PATH__|$NODE_DIR:$PNPM_DIR:/usr/bin:/bin:/usr/sbin:/sbin|" "$ROOT/scripts/nightly.sh" > "$ROOT/data/nightly-run.sh"
chmod +x "$ROOT/data/nightly-run.sh"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/zsh</string><string>$ROOT/data/nightly-run.sh</string></array>
  <key>WorkingDirectory</key><string>$ROOT</string>
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>7</integer><key>Minute</key><integer>30</integer></dict>
  <key>StandardErrorPath</key><string>$ROOT/data/nightly.err.log</string>
</dict></plist>
PLIST
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed: runs daily at 07:30 (or at next wake if the Mac was asleep). Logs: data/nightly.log"
