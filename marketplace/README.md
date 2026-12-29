# Marketplace app samples

Two marketplace apps to copy from. Both are installed for a whole company, so they work as themselves and not as a person.
They need Node 22 or later and no packages.

- `private-app.mjs` works on its own. It lists the tickets that nobody is assigned to, in each company that installed it.
- `panel-app.mjs` shows an app panel on tickets. The panel counts the ticket's comments and adds one.
- `cleo-board.mjs` is what both use: proving who the app is, getting a token for one app install, and checking the token
  an app panel is opened with.

## Run them

1. Make a key. The private half stays with you:
   ```bash
   openssl ecparam -name prime256v1 -genkey -noout -out private.pem
   openssl ec -in private.pem -pubout -out public.pem
   ```
2. In Cleo Board, open Company → Connected apps → Your apps and register an app:
   - Scopes: Read tickets for the private app. Read comments and Add comments too for the app panel.
   - App panel on a ticket, for the second app: `http://localhost:4100/ticket-panel` against a local server, or an https
     address on the app's website.
3. Press **Public keys** on the app and paste `public.pem`. Note the app id and the key id.
4. On App approval, press **Install app** and pick it.
5. Set the environment, then start one:
   ```bash
   export CLEO_BOARD_SERVER=https://api.staging.cleoboard.com
   export CLEO_BOARD_APP_ID=app_...
   export CLEO_BOARD_KEY_ID=...
   export CLEO_BOARD_PRIVATE_KEY="$(cat private.pem)"
   npm run private-app
   ```
   The app panel also reads these:

   | Variable | What it is | Without it |
   |---|---|---|
   | `CLEO_BOARD_PANEL_HOST` | The origin that frames app panels, `https://panels.cleoboardusercontent.com` in production | `CLEO_BOARD_SERVER`, which is right for a local server |
   | `CLEO_BOARD_SITE` | The address you open Cleo Board at | `http://localhost:4200` |
   | `PORT` | Where the panel listens | `4100` |

Never commit `private.pem`. `npm test` runs both against a stand-in server that checks what Cleo Board checks.
