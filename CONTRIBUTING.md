# Contributing

Thanks for helping. Bug reports, new demo records and fixes are all welcome.

## How to help

1. **Fork and clone**

   ```sh
   git clone https://github.com/<you>/pos-demo-seeder.git
   cd pos-demo-seeder
   ```

2. **Load it in Chrome**: `chrome://extensions` → Developer mode → **Load unpacked** →
   this folder. After a change, click the reload icon on the extension card.

3. **Run the checks** (Node 20+, no install needed):

   ```sh
   npm run check
   ```

   It parses every script, checks the files the manifest points to, and checks the
   recipes (unique ids, and a popup field for every credential they need). CI runs
   the same command.

4. **Try your change** on a demo database (a runbot build or a local server with
   demo data), and load each record you touched **twice**: the second run must
   update, never duplicate.

5. **Open a pull request** against `main` and fill in the template, including the
   popup log.

## Adding a demo record

Add a `Recipe` subclass to `page/recipes/<addon>.js` and list it in that file's
`recipes` export:

```js
class MyRecord extends Recipe {
    static id = 'my_record';               // unique, saved in the popup selection
    static label = 'Short label';
    static description = 'One line shown under the label.';
    static modules = ['point_of_sale'];    // must already be installed
    // static anyModule = ['a', 'b'];      // at least one must be installed
    // static install = ['pos_x'];         // installed when the record is loaded
    // static settings = ['myKey'];        // popup fields (data-setting) that must be filled

    async run() {
        const { ctx, odoo, opts } = this;  // LoadContext, OdooClient, credentials
        if (!(await odoo.hasField('pos.config', 'my_field'))) {
            ctx.skip('pos.config.my_field does not exist in this version.');
            return;
        }
        const id = await odoo.ref('point_of_sale.pos_config_main');
        await odoo.write('pos.config', [id], { my_field: true });
        ctx.ok('Done.');
    }
}
```

- `this.odoo` (`OdooClient`): `ref`, `refs`, `search`, `searchRead`, `read`, `create`,
  `write`, `call`, `fields`, `hasField`, `pickField`, `hasModel`, `withCompany`.
- `this.ctx` (`LoadContext`): `info`, `ok`, `warn`, `skip`, `error`, `configsFor`,
  `findConfig`, `findRecord`, `upsert`, `knownValues`, `writeIfFields`, `withCompany`.
- `this.printers` and `this.payments` for the shared printer and payment setup.

Keep the record idempotent (find it first, then update or create). A new addon file
exports `group` (the addon name), `title` (the popup section header) and `recipes`,
and goes in `page/recipes/index.js`. A new setting needs an input with
`data-setting="<key>"` in `popup/popup.html` and, if required, a label in
`SETTING_LABELS` in `page/loader.js`.

## Regenerating images

- Icons: `python3 scripts/make_icons.py`
- Social preview: `python3 scripts/make_social_preview.py`
- README demo GIF: `npm run demo-gif` (needs Google Chrome and ffmpeg; uses fake data)

## Safety

Never relax the host allowlist or the demo-data check, and never commit real
credentials. See [SECURITY.md](SECURITY.md).

## Releasing

1. Bump `version` in `manifest.json` and `package.json`.
2. Move the changes into a `## [X.Y.Z] - YYYY-MM-DD` section of `CHANGELOG.md`.
3. Commit `RELEASE vX.Y.Z`, then `git tag vX.Y.Z && git push origin main vX.Y.Z`.

The Release workflow checks that the tag matches the manifest, packs the zip and
publishes the GitHub Release with that changelog section as notes.
