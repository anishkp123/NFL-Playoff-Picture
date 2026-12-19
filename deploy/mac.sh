#!/bin/bash
set -euo pipefail
read -rp 'Current EC2 public IPv4 address: ' ip
read -rp 'Website hostname (without https://): ' host
read -rp 'Google web client ID (ends in .apps.googleusercontent.com): ' client
read -rp 'Private S3 bucket name in us-east-2 (without s3://): ' bucket
[[ $ip =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo 'Enter a public IPv4 address.'; exit 1; }
[[ $host =~ ^[a-z0-9][a-z0-9.-]*\.[a-z]+$ ]] || { echo 'Enter a lowercase DNS hostname.'; exit 1; }
[[ $client =~ ^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$ ]] || { echo 'Invalid Google client ID.'; exit 1; }
[[ $bucket =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ]] || { echo 'Invalid bucket name.'; exit 1; }
key="$HOME/Downloads/nfl-playoff-pics-key.pem"
chmod 400 "$key"
echo "Deploy NFL Playoff Pics on $ip for https://$host and back up to $bucket."
echo "Review the Let's Encrypt subscriber agreement at https://letsencrypt.org/repository/"
read -rp 'Type yes to accept the agreement and deploy: ' answer
[[ $answer == yes ]] || exit 1
ssh -o IdentitiesOnly=yes -o ConnectTimeout=12 -i "$key" "ubuntu@$ip" "sudo -n bash -se -- $host $client $bucket $ip" <<'REMOTE'
set -euo pipefail
getent ahostsv4 "$1" | awk '{print $1}' | grep -Fx "$4" || { echo "Check DNS. The hostname must point directly to the EC2 IP."; exit 1; }
command -v git >/dev/null || { apt-get update; apt-get install -y git; }
release=$(mktemp -d /opt/nfl-release.XXXXXXXX)
chmod 755 "$release"
git clone --depth 1 --branch main https://github.com/anishkp123/NFL-Playoff-Picture.git "$release"
cd "$release"
git log -1 --oneline
bash deploy/install.sh "$@"
REMOTE
curl -fsS --max-time 15 "https://$host/" >/dev/null
curl -fsS --max-time 15 "https://$host/api/account" | grep -F "$client"
echo "Verified HTTPS and account configuration at https://$host/. Now test Google sign-in."
