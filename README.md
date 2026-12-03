# pos-demo-seeder

Load Odoo POS demo data into any runbot or local Odoo in one click, no addons to install.

[![CI](https://github.com/parp-odoo/pos-demo-seeder/actions/workflows/ci.yml/badge.svg)](https://github.com/parp-odoo/pos-demo-seeder/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/parp-odoo/pos-demo-seeder)](https://github.com/parp-odoo/pos-demo-seeder/releases/latest)
[![License: LGPL-3.0](https://img.shields.io/badge/license-LGPL--3.0-blue)](LICENSE)

<p align="center"><img src="docs/demo.gif" alt="pos-demo-seeder demo: open a section, switch records, open the credentials, load with the progress bar and read the log tiles" width="404"></p>

```sh
git clone https://github.com/parp-odoo/pos-demo-seeder.git
```

Then in Chrome: `chrome://extensions` → turn on **Developer mode** → **Load unpacked** →
pick the `pos-demo-seeder` folder.

## What it does

A Chrome extension (Manifest V3, shown in Chrome as "Odoo POS Demo Loader") that loads
the same demo records as the addons in
[parp-odoo/odoo-pos-dev-demo](https://github.com/parp-odoo/odoo-pos-dev-demo) into an
Odoo that is already running (a runbot build or a local server), **without installing
those addons on the server**.

Open an Odoo tab and click the toolbar icon. Each addon is a collapsible section (all
closed when the popup opens), with a toggle per record and a toggle for the whole
section. Press **Load N selected**: the button fills up as the records load and shows
the task running now. The **Logs** panel lists one collapsible tile per record (with
its time and RPC calls; tiles with a warning or an error open), and its copy button
puts the whole log on the clipboard. Reload the tab afterwards.

The printer button in the header opens the **virtual printer** page
(`https://pos.stva.ovh/printer/test-p`, from the printer proxy in Credentials) beside
the Odoo tab in Chrome's split view, like the Virtual Printer button of the
`pos_extra_demo` debug menu, without its separate extension. Split view needs Chrome
155 or later; older versions get a new tab.

The icon is coloured only on tabs where the extension can run (localhost and runbot)
and grey everywhere else.

## Other ways to install

- **Release zip:** download `pos-demo-seeder-<version>.zip` from the
  [latest release](https://github.com/parp-odoo/pos-demo-seeder/releases/latest), unzip
  it, then **Load unpacked** on the unzipped folder.
- **Build the zip yourself:** `npm run pack` writes `dist/pos-demo-seeder-<version>.zip`
  with the extension files only.

## How it works

- `chrome.scripting.executeScript` injects one function into the active tab. That
  function runs `import(chrome.runtime.getURL('page/loader.js'))`, so the page code is
  real ES modules. It runs in the isolated world: `fetch()` is same-origin and reuses
  the logged-in Odoo session, and no credentials for Odoo are stored.
- RPC: `/web/session/get_session_info`, then `/web/dataset/call_kw/<model>/<method>`
  (JSON-RPC 2.0) with `allowed_company_ids = [company]` in the context.
- `inspect()` returns the session (db, version, user, company, admin) and the records.
  A record is unavailable, with the reason listed, when a module it needs is not
  installed and cannot be installed by the record.
- `run(ids, credentials, runId)` loads each selected record in its own `try/catch`
  and returns log lines; meanwhile it sends its progress (percent, current task, new
  log lines) to the popup with `chrome.runtime.sendMessage`.
- A record can list modules to **install** (`static install`). The modules of all
  selected records are installed together with `button_immediate_install`
  (administrators only) before the records run. On a demo database this also loads
  their demo data, for example the Indian demo company. Installing can take a few
  minutes: keep the popup open.
- Every record is idempotent: it is found by XML id (when the addon happens to be
  installed), name or barcode, updated if it exists and created otherwise.
- Field names differ between Odoo versions, so the loader checks `fields_get` before
  writing and logs a skip when a field is missing (`printer_ip` / `epson_printer_ip`,
  `receipt_printer_ids` / 18.0's `epson_printer_ip` on the config,
  `preparation_printer_ids` / `printer_ids`, the pos_hr role fields / `basic_` and
  `advanced_employee_ids`, `pos.prep.display` / `pos_preparation_display.display`,
  `ir.config_parameter.set_str` / `set_param`).

### Credentials

Saved in `chrome.storage.local`, together with the last selection. Empty printer fields
use the defaults.

**Credentials**, behind the gear icon at the top of the popup, replaces the addons'
`.env` file. It has one collapsible sub-section per
type, labelled with the record that uses it:

| Sub-section | Fields | Used by |
| --- | --- | --- |
| Printers | Printer IP / proxy (`pos.stva.ovh/test-p`), receipt printer name (`Test-P Receipt`), preparation printer name (`Test-P Preparation`) | every printer record |
| UrbanPiper webhook | ngrok URL, optional; sets `web.base.url` on a local server only, never on runbot | every UrbanPiper store |
| UrbanPiper US | username, API key, store ids for Restaurant and Furniture Shop | `up_us_stores` |
| UrbanPiper India | username, API key, store id for IN Restaurant | set up automatically by `in_shops` and `up_us_stores` once the Indian and UrbanPiper modules are both installed |
| Razorpay | username, device serial (TID), API key | `in_razorpay` |
| Pine Labs | merchant, store, client, security token | `in_pine_labs` |

Use test credentials only: they are stored in the browser profile. A record whose
credentials are empty is skipped with a log line.

## Contributing

Bug reports, new demo records and fixes are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).
`npm run check` runs the same static checks as CI. Questions go to
[Discussions](https://github.com/parp-odoo/pos-demo-seeder/discussions), security
problems to [SECURITY.md](SECURITY.md).

## License

LGPL-3.0, like the addons. See [LICENSE](LICENSE).
