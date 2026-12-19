#!/bin/bash
set -euo pipefail
umask 077
source /etc/nfl-playoff-pics.env
export AWS_DEFAULT_REGION
state=/var/lib/nfl-playoff-pics/state.json
dir=/var/backups/nfl-playoff-pics
install -d -m 700 "$dir"
stamp=$(date -u +%Y%m%dT%H%M%S%NZ)
if [[ -s "$state" ]]; then
  file="$dir/$stamp.json"
  cp -- "$state" "$file"
  python3 -c 'import json,sys; data=json.load(open(sys.argv[1])); assert isinstance(data,list)' "$file"
  key="nfl-playoff-pics/$stamp.json"
elif [[ ! -e "$state" && ${1:-} == --initial ]]; then
  file="$dir/setup-check.txt"
  echo "Backup access check" > "$file"
  key="nfl-playoff-pics/setup-check.txt"
else
  echo 'Pool state is missing or empty.' >&2
  exit 1
fi
if [[ -z "$BACKUP_BUCKET" ]]; then
 find "$dir" -type f -name '*.json' -mtime +30 -delete
 echo "Local backup only: $file"
 exit 0
fi
owner=$(/snap/bin/aws sts get-caller-identity --query Account --output text)
/snap/bin/aws s3api put-object --bucket "$BACKUP_BUCKET" --expected-bucket-owner "$owner" \
  --key "$key" --body "$file" --server-side-encryption AES256 >/dev/null
find "$dir" -type f -name '*.json' -mtime +30 -delete
echo "Uploaded $key"
