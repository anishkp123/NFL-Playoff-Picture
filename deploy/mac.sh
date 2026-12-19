#!/bin/bash
set -euo pipefail
read -rp 'Current EC2 public IPv4 address: ' ip
read -rp 'S3 bucket in us-east-2 (Enter for existing setting or local backups only): ' bucket
[[ $ip =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo 'Enter a public IPv4 address.'; exit 1; }
[[ -z $bucket || $bucket =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ]] || { echo 'Invalid bucket name.'; exit 1; }
key="$HOME/Downloads/nfl-playoff-pics-key.pem"
chmod 400 "$key"
echo "Deploy NFL Playoff Pics at https://$ip with daily backups."
echo "Review the Let's Encrypt subscriber agreement at https://letsencrypt.org/repository/"
read -rp 'Type yes to accept the agreement and deploy: ' answer
[[ $answer == yes ]] || exit 1
ssh -o IdentitiesOnly=yes -o ConnectTimeout=12 -i "$key" "ubuntu@$ip" "sudo -n bash -se -- $ip ${bucket:--}" <<'REMOTE'
set -euo pipefail
command -v git >/dev/null || { apt-get update; apt-get install -y git; }
release=$(mktemp -d /opt/nfl-release.XXXXXXXX)
chmod 755 "$release"
git clone --depth 1 --branch main https://github.com/anishkp123/NFL-Playoff-Picture.git "$release"
cd "$release"
git log -1 --oneline
bash deploy/install.sh "$@"
REMOTE
curl -fsS --max-time 15 "https://$ip/" >/dev/null
curl -fsS --max-time 15 "https://$ip/api/account" | grep -F '"method":"password"'
echo "Verified HTTPS and account configuration at https://$ip/. Now test sign-in."
