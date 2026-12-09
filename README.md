# NFL Playoff Pics

An invite-only NFL playoff pool. Pick both conferences’ seeds, predict the reseeded playoff bracket, and enter a Super Bowl score as a tiebreaker. Commissioners can configure the entry lock and scoring.

## Run locally

Install Node.js 24 and make sure `curl` is available on the path.

```sh
node server.mjs
```

Open http://localhost:3000 and choose **Try demo** or create a pool. Set `PORT` to use a different port. The playoff picture and team records come from ESPN. Turn on **Automatically refresh ESPN results** in commissioner settings to score entries from ESPN results.

The server stores pool state in `state.json` next to the source files. A shared deployment needs a running Node server and durable storage for that file. Keep it private because it contains entries, invitation links, and session credentials.
