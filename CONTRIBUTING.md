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

See [Adding a record](README.md#adding-a-record) in the README: one `Recipe` subclass
in `page/recipes/<addon>.js`.

## Regenerating images

- Icons: `python3 scripts/make_icons.py`
- Social preview: `python3 scripts/make_social_preview.py`
- README demo GIF: `npm run demo-gif` (needs Google Chrome and ffmpeg; uses fake data)

## Safety

Never relax the host allowlist or the demo-data check, and never commit real
credentials. See [SECURITY.md](SECURITY.md).
