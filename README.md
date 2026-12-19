# NFL Playoff Pics

Create a private pool, share its invitation, rank the AFC and NFC seeds, fill out the bracket and predict the Super Bowl score. Commissioners set scoring and the entry lock. Enable automatic ESPN refresh in settings to score real games.

## Deploy from your Mac

1. Use the current public IPv4 address of the Ubuntu EC2 instance. Keep the same IP while migrating existing players. Allow inbound TCP 80 and 443 and restrict port 22 to your Mac's public IP. Keep port 3000 private.
2. Run `bash deploy/mac.sh` from this repository or `bash ~/Downloads/deploy-nfl-accounts.sh` using the updated Mac copy. It uses `~/Downloads/nfl-playoff-pics-key.pem`. Supply the current IP, then a private S3 bucket name or press Enter to retain the current backup setting. A fresh installation with an empty bucket field uses local backups only.
3. The installer pulls main into a new release, installs Node 24, runs tests, configures nginx and a short-lived Let's Encrypt IP certificate, checks renewal and restarts the systemd service. No domain or Google credentials are needed. Reuse this script for later deployments.
4. Open the HTTPS address, create a pool and test an invitation in another browser. Save picks and verify them from a second device. Use the same IP for subsequent visits. If it changes, run the installer again and send new invitation links.

## Accounts

Existing players should first open the original HTTPS address in a browser that still has their old session. The app will ask them to set a username and password for that entry. This keeps picks, display name and commissioner privileges. Clearing cookies before upgrading loses this proof of ownership. Names alone cannot restore access.

New players use an invitation to join an existing pool before the lock. The home page also lets anyone start a separate pool. Each username belongs to one pool entry. Use another username to join a second pool. Usernames are case insensitive and globally unique. New passwords must be 8–128 characters and include a number and a special character. Existing passwords still work. Use a password manager because there is no email reset. Passwords are stored as salted scrypt hashes.

Choose **Keep me signed in** only on a personal device. This creates a 30-day session. Otherwise the browser receives a session cookie with a 12-hour server limit. Browser session restore may keep session cookies after closing a window. Sign out on shared devices. Sign-out revokes only the current session. Up to ten sessions per player are retained.

## Optional off-instance backups

Local snapshots are lost with the underlying disk. For off-instance protection create a private S3 bucket in us-east-2 in the same AWS account, enable Block Public Access and configure lifecycle retention. S3 charges may apply. Attach this policy to the EC2 instance role, substituting the bucket name for BUCKET.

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

## Backups and recovery

State is written to /var/lib/nfl-playoff-pics/state.json. Treat all copies as private. The file contains invitations, password hashes, picks and session data. 

The daily timer runs around 05:00 UTC, catching up after downtime. It keeps about 30 days of root-only snapshots in /var/backups/nfl-playoff-pics and, when configured, uploads a new encrypted snapshot under s3://BUCKET/nfl-playoff-pics/. S3 retention depends on your lifecycle settings. On first installation without data, the installer uploads a setup check. Run these on EC2 after creating a pool and check for a new JSON object in S3.

```sh
sudo systemctl start nfl-backup.service
sudo journalctl -u nfl-backup.service -n 15
systemctl list-timers nfl-backup.timer
```

For recovery, first download a trusted snapshot privately using an administrator account. Stop nfl-playoff-pics, preserve the existing file separately, validate the snapshot as a JSON array and restore it to the same path with the same owner and mode 0600. Restart the service and verify the pool. Restoring an older snapshot reverts later edits and can revive older sessions. Test recovery on an isolated instance before relying on it.

## Local development

Use Node 24, npm and curl. Keep real pool data out of the checkout.

```sh
npm test
mkdir -p "$HOME/.nfl-dev"
PUBLIC_ORIGIN=http://localhost:3000 POOL_DATA_DIR="$HOME/.nfl-dev" npm start
```
