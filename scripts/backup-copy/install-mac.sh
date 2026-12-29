#!/bin/bash
# Installs the off-site backup copy on a Mac: runs copy-backups.ts every hour
# and after waking. Run it again after changing the script or the folder.
#
#   scripts/backup-copy/install-mac.sh "<folder to save into>" [app address]
#
# The key must already be in the Keychain (docs/backups.md).
set -euo pipefail

DEST=${1:?"Give the folder to save backups into"}
APP_URL=${2:-https://stone-systems.vercel.app}
LABEL=com.stonesystems.backup-copy
STATE="$HOME/Library/Application Support/stonesystems-backup-copy"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
NODE=$(command -v node)
HERE=$(cd "$(dirname "$0")" && pwd)

if ! /usr/bin/security find-generic-password -s stonesystems-backup-copy >/dev/null 2>&1; then
  echo "The key isn't in the Keychain yet: see docs/backups.md" >&2
  exit 1
fi

mkdir -p "$STATE" "$HOME/Library/LaunchAgents"
# Copied out of the checkout, so switching branches can't break the job.
cp "$HERE/copy-backups.ts" "$STATE/copy-backups.mts"
{
  echo '#!/bin/bash'
  printf 'export BACKUP_APP_URL=%q BACKUP_DEST=%q BACKUP_STATE=%q\n' "$APP_URL" "$DEST" "$STATE"
  printf '%q %q\n' "$NODE" "$STATE/copy-backups.mts"
} > "$STATE/run.sh"

cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$STATE/run.sh</string></array>
  <key>RunAtLoad</key><true/>
  <!-- Hourly. Not StartInterval: that one skips runs that fall due while the Mac sleeps. -->
  <key>StartCalendarInterval</key><dict><key>Minute</key><integer>17</integer></dict>
  <key>StandardOutPath</key><string>$STATE/log.txt</string>
  <key>StandardErrorPath</key><string>$STATE/log.txt</string>
</dict></plist>
EOF
plutil -lint -s "$PLIST"

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed. Saving to: $DEST"
echo "Log: $STATE/log.txt"
