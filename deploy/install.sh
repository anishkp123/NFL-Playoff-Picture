#!/bin/bash
# Run as root from the checked-out release on the Ubuntu host.
set -euo pipefail
host=$1 bucket=$2
if [[ $bucket == - ]]; then
 bucket=$(sed -n 's/^BACKUP_BUCKET=//p' /etc/nfl-playoff-pics.env 2>/dev/null || true)
fi
[[ -z $bucket || $bucket =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ]] || exit 1
if [[ -z $bucket ]]; then echo 'Backups will be local only.'; else echo "Backup bucket: $bucket"; fi
app=$(pwd)
export DEBIAN_FRONTEND=noninteractive
export PATH=/opt/nfl-node24/bin:$PATH
apt-get update
apt-get install -y nginx curl ca-certificates snapd xz-utils python3
if [[ ! -x /opt/nfl-node24/bin/node ]]; then
 case $(uname -m) in
  x86_64) arch=x64 ;;
  aarch64) arch=arm64 ;;
  *) exit 1 ;;
 esac
 tmp=$(mktemp -d)
 (
 cd "$tmp"
 url=https://nodejs.org/dist/latest-v24.x
 curl -fsSLO "$url/SHASUMS256.txt"
 file=$(awk -v suffix="linux-$arch.tar.xz" 'index($2,suffix){print $2}' SHASUMS256.txt)
 curl -fsSLO "$url/$file"
 grep -F "  $file" SHASUMS256.txt | sha256sum -c -
 mkdir -p /opt/nfl-node24
 tar -xJf "$file" -C /opt/nfl-node24 --strip-components=1 --no-same-owner
 )
 rm -rf "$tmp"
fi
[[ -z $bucket || -x /snap/bin/aws ]] || snap install aws-cli --classic
[[ -x /snap/bin/certbot ]] || snap install certbot --classic
node --check app.js
node --check server.mjs
npm test
bash test/backup.sh
conf=/etc/nginx/sites-available/nfl-playoff-pics
cert=/etc/letsencrypt/live/nfl-playoff-pics
if [[ -e $conf ]] && ! grep -q '^# NFL Playoff Pics ' "$conf"; then
 echo 'Existing nginx configuration needs review.' >&2
 exit 1
fi
mkdir -p /var/www/nfl-acme
configure(){
 cat > "$conf" <<NGINX
# NFL Playoff Pics $host
server {
 listen 80;
 access_log off;
 server_name $host;
 location /.well-known/acme-challenge/ { root /var/www/nfl-acme; }
 location / { return 301 https://$host\$request_uri; }
}
NGINX
 if [[ -f $cert/fullchain.pem ]]; then
 cat >> "$conf" <<NGINX
server {
 listen 443 ssl;
 server_name $host;
 ssl_certificate $cert/fullchain.pem;
 ssl_certificate_key $cert/privkey.pem;
 access_log off;
 location / {
  proxy_pass http://127.0.0.1:3000;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-Proto https;
  proxy_set_header X-Forwarded-For \$remote_addr;
 }
}
NGINX
 fi
 ln -sfn "$conf" /etc/nginx/sites-enabled/nfl-playoff-pics
 nginx -t
 systemctl enable --now nginx
 systemctl reload nginx
}
configure
mkdir -p /etc/letsencrypt/renewal-hooks/deploy
hook=/etc/letsencrypt/renewal-hooks/deploy/nfl-nginx
printf '%s\n' '#!/bin/sh' 'nginx -t && systemctl reload nginx' > "$hook"
chmod 755 "$hook"
/snap/bin/certbot certonly --non-interactive --agree-tos --register-unsafely-without-email \
 --webroot -w /var/www/nfl-acme --preferred-profile shortlived --ip-address "$host" --cert-name nfl-playoff-pics --keep-until-expiring
configure
systemctl is-active snap.certbot.renew.timer
/snap/bin/certbot renew --cert-name nfl-playoff-pics --dry-run
unit=/etc/systemd/system/nfl-playoff-pics.service
envfile=/etc/nfl-playoff-pics.env
previous=$(mktemp -d)
if [[ -f $unit ]]; then cp "$unit" "$previous/unit"; fi
if [[ -f $envfile ]]; then cp "$envfile" "$previous/env"; fi
if [[ -f /opt/nfl-playoff-pics/state.json && ! -f /var/lib/nfl-playoff-pics/state.json ]]; then
 echo "Found a nonstandard state file. Migrate it before deploying." >&2
 exit 1
fi
restore_env(){
 if [[ -f $previous/env ]]; then cp "$previous/env" "$envfile"; fi
}
trap restore_env ERR
install -m 600 /dev/null "$envfile"
cat > "$envfile" <<ENV
PUBLIC_ORIGIN=https://$host
BACKUP_BUCKET=$bucket
AWS_DEFAULT_REGION=us-east-2
ENV
install -m 755 deploy/backup.sh /usr/local/sbin/nfl-backup
install -m 644 deploy/nfl-backup.{service,timer} /etc/systemd/system/
systemctl daemon-reload
/usr/local/sbin/nfl-backup --initial
rollback(){
 trap - ERR
 echo "Deployment failed. Restoring previous service configuration." >&2
 if [[ -f $previous/env ]]; then cp "$previous/env" "$envfile"; fi
 if [[ -f $previous/unit ]]; then
  cp "$previous/unit" "$unit"
  systemctl daemon-reload
  systemctl restart nfl-playoff-pics
 else
  systemctl disable --now nfl-playoff-pics
 fi
}
trap rollback ERR
sed -e "s|^WorkingDirectory=.*|WorkingDirectory=$app|" \
 -e 's|/usr/bin/env node|/opt/nfl-node24/bin/node|' \
 -e "/^\[Service\]/a EnvironmentFile=$envfile" deploy/nfl-playoff-pics.service > "$unit"
systemctl daemon-reload
systemctl enable nfl-playoff-pics
systemctl restart nfl-playoff-pics
curl --retry 8 --retry-connrefused -fsS http://127.0.0.1:3000/api/account | grep -F '"method":"password"'
curl -fsS --connect-to "$host:443:127.0.0.1:443" "https://$host/api/account" | grep -F '"method":"password"'
trap - ERR
systemctl enable --now nfl-backup.timer
systemctl start nfl-backup.service
systemctl is-active nfl-backup.timer
systemctl list-timers nfl-backup.timer
