# Rink: online air hockey

Login, a lobby of online players, random matchmaking, direct challenges, and practice against the computer.

## Setup (once)

1. Go to https://console.firebase.google.com and create a project (free Spark plan).
2. **Authentication > Sign-in method:** enable *Email/Password* and *Google*.
3. **Realtime Database > Create database:** pick the Singapore region (closest to Bangladesh), start in locked mode.
4. **Realtime Database > Rules:** paste the contents of `database.rules.json` and publish.
5. **Project settings > Your apps > Web:** register an app and copy its config into `config.js`. Make sure `databaseURL` is included.
6. Push this folder to a GitHub repository and enable **Settings > Pages**.
7. In Firebase, **Authentication > Settings > Authorized domains:** add `<your-username>.github.io`.

To run locally: `python -m http.server`, then open http://localhost:8000. Opening index.html directly will not work.

## Testing
Use two different accounts in two separate browsers or devices. Keep both game tabs visible.

## Limits
- The free plan allows 100 simultaneous connections and 10 GB of downloads a month.
- The player who starts the match runs the physics, so the other player feels a little delay.
- The host's browser is trusted, so a determined player could cheat. Fine for friends, not for prizes.
- If the host switches tabs, the game pauses.
