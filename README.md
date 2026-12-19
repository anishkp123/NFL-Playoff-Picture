# NFL Playoff Pics

Create a private pool, share its invitation, rank the AFC and NFC seeds, fill out the bracket and predict the Super Bowl score. Commissioners set scoring and the entry lock. Enable automatic ESPN refresh in settings to score real games.

## Before deploying to Ubuntu EC2

1. Point a hostname you control (for example, playoffs.example.com) directly at your EC2 IPv4 address with a DNS A record. Keep the existing IP accessible for players who have old browser sessions. Allow inbound TCP 80 and 443 and restrict 22 to your Mac's public IP. Leave port 3000 private.
2. In [Google Auth Platform](https://console.cloud.google.com/auth/clients), configure Branding and an External audience. Add friends as test users while testing or publish for your intended audience. Create a **Web application** client. Under **Authorized JavaScript origins**, enter the exact HTTPS origin, such as `https://playoffs.example.com`, without a path. Copy the client ID. The app uses the Google Identity Services popup and verifies ID tokens on the server. No client secret is required.
3. Create a dedicated private S3 bucket in **us-east-2** in the same AWS account. Keep Block Public Access on. Enable versioning and set a lifecycle policy for current and noncurrent backups according to your retention needs. S3 storage, requests and domain registration can cost money.
4. Attach an EC2 IAM role to the instance, or add the following policy to its existing role. Replace BUCKET with the bucket name. Keep read/delete access separate for the administrator. Do not copy personal AWS credentials to EC2.

```json
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Action": "s3:PutObject",
    "Resource": "arn:aws:s3:::BUCKET/nfl-playoff-pics/*"
  }]
}
```

## Deploy from the Mac

Run `bash deploy/mac.sh` from this repository. It expects the SSH key at `~/Downloads/nfl-playoff-pics-key.pem`. Enter the current IPv4 address, hostname, public client ID and bucket name. The script targets Ubuntu with nginx and systemd, pulls main into a fresh release, installs Node 24 and dependencies, runs tests, obtains a Let's Encrypt certificate, checks S3 writes and restarts the app. It preserves the original service's /var/lib/nfl-playoff-pics directory. Repeat for future releases. Retire the earlier deployment scripts because they point to the old checkout.

After deployment, sign in, create a pool and try the invite using a second Google account in a private browser window. Save picks and sign in again on another device. The pool creator is the commissioner. Joining an existing pool requires its invitation. Anyone with the link and a Google account can join until the lock. A Google account can have only one entry per pool. Signing in from the homepage returns to the first matching pool. For another pool, sign out and use its invite link.

## Existing entries

Before joining or creating anything on the new hostname, open the **original HTTPS address** in the browser that still has your picks. Select **Get transfer code**. On the new hostname sign in with Google, open **Already have picks on the old site?** and paste the code. Use a separate browser profile if both addresses are identical. This preserves the entry, display name and commissioner role. Codes last ten minutes and work once. Never share a code. You need the original cookie to prove ownership. If it is missing, contact the commissioner before making a new entry. A matching name alone cannot recover an account.

## Backups and recovery

State is written to /var/lib/nfl-playoff-pics/state.json. Treat all copies as private. The file contains invitations, Google subject IDs, picks and session data. Active sessions last up to 30 days on up to ten browsers. Sign out on shared devices.

The daily timer runs around 05:00 UTC, catching up after downtime. It keeps about 30 days of root-only snapshots in /var/backups/nfl-playoff-pics and uploads a new encrypted snapshot under s3://BUCKET/nfl-playoff-pics/. S3 retention depends on your lifecycle settings. On first installation without data, the installer uploads a setup check. Run these on EC2 after creating a pool and check for a new JSON object in S3.

```sh
sudo systemctl start nfl-backup.service
sudo journalctl -u nfl-backup.service -n 15
systemctl list-timers nfl-backup.timer
```

For recovery, first download a trusted snapshot privately using an administrator account. Stop nfl-playoff-pics, preserve the existing file separately, validate the snapshot as a JSON array and restore it to the same path with the same owner and mode 0600. Restart the service and verify the pool. Restoring an older snapshot reverts later edits and can revive older sessions. Test recovery on an isolated instance before relying on it.

## Local development

Install Node 24, npm and curl. Add http://localhost:3000 as an authorized JavaScript origin on a development Google web client. Use a separate private data directory.

```sh
npm install
npm test
mkdir -p "$HOME/.nfl-dev"
GOOGLE_CLIENT_ID=YOUR_WEB_CLIENT_ID PUBLIC_ORIGIN=http://localhost:3000 BIND_ADDRESS=127.0.0.1 POOL_DATA_DIR="$HOME/.nfl-dev" npm start
```
