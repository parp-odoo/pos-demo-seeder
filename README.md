# pos-demo-seeder

Load Odoo POS demo data into any runbot or local Odoo in one click, no addons to install.

[![CI](https://github.com/parp-odoo/pos-demo-seeder/actions/workflows/ci.yml/badge.svg)](https://github.com/parp-odoo/pos-demo-seeder/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/parp-odoo/pos-demo-seeder)](https://github.com/parp-odoo/pos-demo-seeder/releases/latest)
[![License: LGPL-3.0](https://img.shields.io/badge/license-LGPL--3.0-blue)](LICENSE)

<p align="center"><img src="docs/demo.gif" alt="pos-demo-seeder demo: open a section, switch records, load them and read the log" width="404"></p>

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
section. Press **Load N selected**: the popup shows what was created, updated or
skipped. Reload the tab afterwards.

The icon is coloured only on tabs where the extension can run (localhost and runbot)
and grey everywhere else.

## Other ways to install

- **Release zip:** download `pos-demo-seeder-<version>.zip` from the
  [latest release](https://github.com/parp-odoo/pos-demo-seeder/releases/latest), unzip
  it, then **Load unpacked** on the unzipped folder.
- **Build the zip yourself:** `npm run pack` writes `dist/pos-demo-seeder-<version>.zip`
  with the extension files only.

## Layout

```
manifest.json
service_worker.js        enables the toolbar icon (coloured) on allowed hosts only
icons/                   active (coloured) and disabled (grey) icons, from scripts/make_icons.py
allowlist.js             allowed hosts (service worker, popup and page)
popup/
  popup.html, popup.css  accordion UI and Credentials panel
  popup.js               entry point: check the tab, inspect, render, load
  inject.js              runs page/loader.js in the tab
  render.js              accordion sections and toggle switches
  state.js               chrome.storage.local (credentials and selection)
page/                    ES modules imported into the tab
  loader.js              DemoLoader: inspect() and run()
  core/rpc.js            OdooClient (JSON-RPC, fields_get cache, ref, install)
  core/guard.js          host, login and demo-data checks
  core/context.js        LoadContext: logs and ORM helpers for recipes
  core/recipe.js         Recipe base class
  core/printers.js       Printers (receipt and preparation)
  core/payments.js       Payments (Demo Online)
  core/l10n_in.js        IndianCompany (IN demo company, scenarios, terminals)
  core/urbanpiper.js     UrbanPiper (stores, parameters)
  recipes/index.js       recipe groups, in popup order
  recipes/<addon>.js     one file per addon, one Recipe subclass per record
scripts/
  check.mjs              static checks run by CI (npm run check)
  pack.sh                release zip (npm run pack)
  make_icons.py          toolbar icons
  make_social_preview.py docs/social-preview.png
  demo/                  records docs/demo.gif with fake data (npm run demo-gif)
docs/                    demo GIF and social preview image
.github/                 CI workflow, issue and pull request templates
```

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
- `run(ids, credentials)` loads each selected record in its own `try/catch` and returns
  log lines.
- A record can list modules to **install** (`static install`). They are installed with
  `button_immediate_install` (administrators only) right before the record runs. On a
  demo database this also loads their demo data, for example the Indian demo company.
  Installing can take a few minutes: keep the popup open.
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

**Credentials** replaces the addons' `.env` file. It has one collapsible sub-section per
type, labelled with the record that uses it:

| Sub-section | Fields | Used by |
| --- | --- | --- |
| Printers | Printer IP / proxy (`pos.stva.ovh/test-p`), receipt printer name (`Test-P Receipt`), preparation printer name (`Test-P Preparation`) | every printer record |
| UrbanPiper webhook | ngrok URL, optional; sets `web.base.url` on a local server only, never on runbot | both UrbanPiper records |
| UrbanPiper US | username, API key, store ids for Restaurant and Furniture Shop | `up_us_stores` |
| UrbanPiper India | username, API key, store id for IN Restaurant | `up_in_store` |
| Razorpay | username, device serial (TID), API key | `in_razorpay` |
| Pine Labs | merchant, store, client, security token | `in_pine_labs` |

Use test credentials only: they are stored in the browser profile. A record whose
credentials are empty is skipped with a log line.

## Safety model

The extension must only ever touch test databases.

1. **No host permissions.** The manifest asks for `activeTab`, `scripting`,
   `declarativeContent` and `storage` only: no `host_permissions`, no
   `content_scripts`. Nothing runs until you click the icon.
2. **Toolbar icon disabled elsewhere.** The icon is grey and disabled by default.
   `service_worker.js` disables the action on install and startup, then enables it,
   with the coloured icon, through `declarativeContent` only on
   `localhost`, `127.0.0.1`, `[::1]` and URLs matching
   `^https://[a-z0-9-]+\.runbot[0-9]*\.odoo\.com/`.
3. **Popup check.** The popup checks the tab URL with `allowlist.js` (https required
   for `*.odoo.com`) before running anything.
4. **Page check.** `page/core/guard.js` checks `location` with the same `allowlist.js`.
5. **Demo database only.** The loader refuses to run unless you are logged in **and**
   the `base` module has `demo = True`. A database without demo data is treated as
   production.

`page/` and `allowlist.js` are `web_accessible_resources` for localhost and
`*.odoo.com`, because the page imports them as modules. This only lets those pages
read the files; it does not run anything.

## Records

| Section | Record | Needs / installs | What it does |
| --- | --- | --- | --- |
| Pos Demo (pos_extra_demo) | Marc Demo is a POS user | point_of_sale | Adds `base.user_demo` to `point_of_sale.group_pos_user` |
| Pos Demo (pos_extra_demo) | Receipt printer on the shops | point_of_sale | "Test-P Receipt", Epson ePOS, receipt type, cash drawer; linked to Furniture, Clothes and Bakery shops |
| Pos Demo (pos_extra_demo) | Demo Online payment method | pos_online_payment, payment_demo | "Demo Online" on `payment.payment_provider_demo` (copied into the company if needed); linked to the same shops |
| Pos Demo (pos_extra_demo) | Fast payment on Furniture Shop | point_of_sale | `use_fast_payment` with its Cash and Card methods |
| Pos Demo (pos_extra_demo) | Multi-currency cash on Furniture Shop | point_of_sale | Cash methods accept the store currency, USD and EUR (activated if needed) |
| Restaurant Demo (pos_restaurant_extra_demo) | Preparation printer on Restaurant and Bar | pos_restaurant | "Test-P Preparation" for Food, Drinks, Cocktails and Soft drinks; the receipt printer is linked too, as the addon does |
| Restaurant Demo (pos_restaurant_extra_demo) | Mobile self-ordering on Restaurant | pos_restaurant, pos_self_order | `self_ordering_mode = mobile`, `self_ordering_pay_after = each` |
| Restaurant Demo (pos_restaurant_extra_demo) | Preparation displays | pos_restaurant + pos_enterprise or pos_preparation_display | Every display of the current company shows Restaurant, Bar and Kiosk with no category filter; one is created if none exists |
| Restaurant Demo (pos_restaurant_extra_demo) | Printers on Kiosk | pos_self_order, pos_restaurant | Links both printers to the "Kiosk" config |
| HR Demo (pos_hr_extra_demo) | Employees by POS role | pos_hr | Employees Supervised, Restrictive, Cashier and Manager (barcode `POS<NAME>`) in the company of `hr.employee_admin`; role fields and `module_pos_hr` on every config of that company, one config at a time; the admin is also a manager |
| Indian Demo (pos_l10n_in_extra_demo) | IN Company shops | installs l10n_in_pos, pos_restaurant, pos_self_order | In `base.demo_company_in`: IN Furniture Shop, IN Restaurant (mobile self-order) and IN Kiosk, built with Odoo's onboarding scenarios; "IN Preparation Display" for Restaurant and Kiosk; both printers; Demo Online when its modules are installed |
| Indian Demo (pos_l10n_in_extra_demo) | Demo Razorpay terminal | installs pos_razorpay; Razorpay credentials | Razorpay terminal in test mode, linked to the IN configs |
| Indian Demo (pos_l10n_in_extra_demo) | Demo Pine Labs terminal | installs pos_pine_labs; Pine Labs credentials | Pine Labs terminal in test mode, linked to the IN configs |
| UrbanPiper Demo (pos_up_extra_demo) | UrbanPiper stores (US) | installs pos_urban_piper (enterprise); UrbanPiper US credentials | "Test-P Restaurant" on Restaurant (Uber Eats, DoorDash, Just Eat) and "Test-P Store" on Furniture Shop (Uber Eats, DoorDash), San Francisco, test mode; on a local server, sets `web.base.url` to the ngrok URL when given; always sets `pos_urban_piper.is_production_mode = False` |
| Indian UP Demo (pos_up_in_extra_demo) | UrbanPiper store (India) | installs l10n_in_pos_urban_piper; IN Company shops; UrbanPiper India credentials | "Test-P Ahmedabad" on IN Restaurant (Zomato, Swiggy), test mode |

Records that install modules or need credentials start switched off.

## Adding a record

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

## Not covered

- The German localization demo (`l10n_de_pos_cert_demo`): Fiskaly needs a local IAP
  server and its secrets.
- The DPO and Stripe simulators (`pos_dpopay_simulator`, `pos_stripe_simulator`): they
  need their Python overrides on the server.
- The UrbanPiper "Quick Order" debug button of `pos_up_extra_demo`: it is POS frontend
  code plus a server method.

## Contributing

Bug reports, new demo records and fixes are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).
`npm run check` runs the same static checks as CI. Questions go to
[Discussions](https://github.com/parp-odoo/pos-demo-seeder/discussions), security
problems to [SECURITY.md](SECURITY.md).

## License

LGPL-3.0, like the addons. See [LICENSE](LICENSE).
