# NFL Playoff Pics

An invite-only NFL playoff pool. Pick both conferences’ seeds, predict the reseeded playoff bracket, and enter a Super Bowl score as a tiebreaker. Commissioners can configure the entry lock and scoring.

## Run locally

Install Node.js 24 and make sure `curl` is available on the path.

```sh
node server.mjs
```

Open http://localhost:3000 and choose **Try demo** or create a pool. Set `PORT` to use a different port. The playoff picture and team records come from ESPN. Turn on **Automatically refresh ESPN results** in commissioner settings to score entries from ESPN results.

The server stores pool state in `state.json` next to the source files. A shared deployment needs a running Node server and durable storage for that file. Keep it private because it contains entries, invitation links, and session credentials.

## Deploy on AWS Lightsail

Use a Linux instance with a public IPv4 address. Attach a Lightsail static IP and point your domain or subdomain's DNS A record at it. Allow inbound TCP 80 and 443 in the Lightsail firewall. The application service listens on loopback.

Install Node.js 24 system-wide, along with Git, curl, and Caddy. Clone the repository and install the service.

```sh
sudo git clone https://github.com/anishkp123/NFL-Playoff-Picture.git /opt/nfl-playoff-pics
sudo install -m 644 /opt/nfl-playoff-pics/deploy/nfl-playoff-pics.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now nfl-playoff-pics
```

Set `/etc/caddy/Caddyfile` to the following, replacing the example hostname with yours.

```caddyfile
playoffs.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

Run `sudo systemctl enable --now caddy` and `sudo systemctl reload caddy`. Open the HTTPS URL, create a pool, and test its invitation in a separate browser profile.

To deploy future updates, pull the new code and restart the service.

```sh
sudo git -C /opt/nfl-playoff-pics pull --ff-only
sudo systemctl restart nfl-playoff-pics
```

The service keeps `state.json` in `/var/lib/nfl-playoff-pics` across code updates and restarts. Back up that directory before replacing or deleting the instance.
