#!/bin/bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$(dirname "$0")/.."
sed -e "s|/etc/nfl-playoff-pics.env|$work/env|" -e "s|/var/lib/nfl-playoff-pics|$work|" \
 -e "s|/var/backups/nfl-playoff-pics|$work/backups|" -e "s|/snap/bin/aws|$work/aws|g" deploy/backup.sh > "$work/backup"
printf 'BACKUP_BUCKET=testbucket\nAWS_DEFAULT_REGION=us-east-2\n' > "$work/env"
cat > "$work/aws" <<'MOCK'
#!/bin/bash
if [[ $1 == sts ]]; then echo 123456789012;exit;fi
[[ "$*" == *"--expected-bucket-owner 123456789012"* && "$*" == *"--server-side-encryption AES256"* ]]
MOCK
chmod 755 "$work/aws"
bash "$work/backup" --initial
echo '[{"members":[]}]' > "$work/state.json"
bash "$work/backup"
cmp "$work/state.json" "$work"/backups/*.json
echo 'BACKUP_BUCKET=' >> "$work/env"
rm "$work/aws"
bash "$work/backup"
echo broken > "$work/state.json"
if bash "$work/backup" 2>/dev/null; then exit 1; fi
