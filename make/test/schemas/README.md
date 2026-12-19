# Make editor schemas

The JSON schemas Make's app editor and its VS Code extension check app code with, copied unchanged from
[integromat/vscode-apps-sdk](https://github.com/integromat/vscode-apps-sdk) at commit
`45affd1fd1092107e1ea5f43e05866633081525a`:

- `syntaxes/imljson/schemas/*.json`: base, communication, OAuth communication (`api-oauth.json`), parameters,
  interface, samples, scope, scope list and groups.
- `syntaxes/local-development/schemas/makecomapp.schema.json`: the `makecomapp.json` manifest.

`LICENSE.md` is that repository's licence, copied unchanged. `test/editor-schemas.test.mjs` checks every file in
`src/` against the schema the extension gives it. Refresh them by copying the same files from a newer commit.
