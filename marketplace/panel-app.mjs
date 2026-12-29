// An app with an app panel on tickets. The panel says how many comments the ticket has, and has a button that adds one.
// It reads and writes with the app install's own token, never as the person looking.
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { fromEnvironment } from './cleo-board.mjs';

const page = panelHost => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<title>Comment counter</title>
<style>
  /* flow-root, so the body's height counts the margins inside it. */
  body { display: flow-root; margin: 0; padding: 12px; font: 14px/1.5 system-ui, sans-serif; background: Canvas; color: CanvasText; }
</style>
<p id="text" role="status">Loading</p>
<button id="add" hidden>Add a comment</button>
<script>
  const panelHost = ${JSON.stringify(panelHost)};
  const text = document.getElementById('text');
  const add = document.getElementById('add');
  let token = null;

  const say = message => window.parent.postMessage(message, panelHost);
  const resize = () => say({ type: 'cleoboard.resize', height: document.body.getBoundingClientRect().height });
  const ask = method => fetch('/comments', { method, headers: { Authorization: 'Bearer ' + token } });

  async function show() {
    const response = await ask('GET');
    text.textContent = await response.text();
    add.hidden = !response.ok;
    resize();
  }

  window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== panelHost || event.data?.type !== 'cleoboard.context') return;
    const isFirst = token === null;
    token = event.data.token;
    document.documentElement.style.colorScheme = event.data.theme;
    if (isFirst) show();
  });

  add.addEventListener('click', async () => {
    add.disabled = true;
    await ask('POST');
    add.disabled = false;
    say({ type: 'cleoboard.refresh' });
    show();
  });

  say({ type: 'cleoboard.ready' });
</script>
</html>`;

/** `panelHost` is the origin that frames the panel, and `site` is Cleo Board's own address around it. */
export function panelApp({ cleoBoard, panelHost, site }) {
  return createServer(async (request, response) => {
    const send = (status, body, type = 'text/plain') => {
      response.writeHead(status, {
        'Content-Type': `${type}; charset=utf-8`,
        'Cache-Control': 'no-store',
        // Browsers check every page around this one, so both have to be named.
        'Content-Security-Policy': `default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors ${panelHost} ${site}`,
      });
      response.end(body);
    };

    try {
      if (request.method === 'GET' && request.url === '/ticket-panel') {
        return send(200, page(panelHost), 'text/html');
      }
      if (request.url !== '/comments') {
        return send(404, 'Not found');
      }

      const who = await cleoBoard.readPanelToken((request.headers.authorization ?? '').replace(/^Bearer /, ''));
      if (!who?.ticket_key) {
        return send(401, 'Open this from a ticket in Cleo Board.');
      }

      const comments = `/tickets/${encodeURIComponent(who.ticket_key)}/comments`;
      if (request.method === 'POST') {
        await cleoBoard.call(who.app_install_id, 'POST', comments, { contentHtml: '<p>Added from the app panel.</p>' });
        return send(204, '');
      }
      const { items, nextCursor } = await cleoBoard.call(who.app_install_id, 'GET', `${comments}?limit=100`);
      const count = nextCursor ? 'more than 100' : items.length;
      return send(200, `${who.ticket_key} has ${count} ${count === 1 ? 'comment' : 'comments'}.`);
    } catch (error) {
      console.error(error.message);
      return send(502, 'Cleo Board did not answer. Try again in a moment.');
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT ?? 4100);
  const panelHost = process.env.CLEO_BOARD_PANEL_HOST ?? process.env.CLEO_BOARD_SERVER;
  const site = process.env.CLEO_BOARD_SITE ?? 'http://localhost:4200';
  panelApp({ cleoBoard: fromEnvironment(), panelHost, site }).listen(port, () => console.log(`App panel at http://localhost:${port}/ticket-panel`));
}
