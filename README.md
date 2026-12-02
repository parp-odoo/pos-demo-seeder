# Odoo POS Demo Loader

A Chrome extension (Manifest V3) that loads the same demo records as the addons in
[parp-odoo/odoo-pos-dev-demo](https://github.com/parp-odoo/odoo-pos-dev-demo) into an
Odoo that is already running (a runbot build or a local server), **without installing
those addons on the server**.

Open an Odoo tab, click the toolbar icon, tick the records you want and press
**Load N selected**. The popup shows a log of what was created, updated or skipped.
Reload the tab afterwards.

## Install

1. Open `chrome://extensions`.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this repository folder.

`npm run pack` (or `sh scripts/pack.sh`) builds `dist/odoo-pos-demo-loader-<version>.zip`
with the extension files only.

## How it works

- The popup injects `page/loader.js` into the active tab with
  `chrome.scripting.executeScript`. It runs in the isolated world, so `fetch()` is
  same-origin and reuses the logged-in Odoo session; no credentials are stored.
- The loader calls `/web/session/get_session_info`, then
  `/web/dataset/call_kw/<model>/<method>` (JSON-RPC 2.0) with
  `allowed_company_ids = [current company]` in the context.
- `inspect()` returns the session (db, version, user, company, admin) and the records.
  A record whose modules are not installed is shown as unavailable, with the missing
  modules listed.
- `run(ids, opts)` runs each selected record in its own `try/catch` and returns log
  lines.
- Every record is idempotent: it is found by XML id (when the addon happens to be
  installed), name or barcode, updated if it exists and created otherwise.
- Field names differ between Odoo versions, so the loader checks `fields_get` before
  writing and logs a skip when a field is missing (for example `printer_ip` /
  `epson_printer_ip`, `receipt_printer_ids` / 18.0's `epson_printer_ip` on the config,
  `preparation_printer_ids` / `printer_ids`, the pos_hr role fields / `basic_` and
  `advanced_employee_ids`, `pos.prep.display` / `pos_preparation_display.display`).

### Settings

Saved in `chrome.storage.local`, together with the last selection.

| Setting | Default | Effect |
| --- | --- | --- |
| Scope | Demo configs, as the addons do | *All POS configs in the current company* links printers, payment methods and displays to every config instead of the demo ones |
| Printer IP / proxy | `pos.stva.ovh/test-p` | IP of both printers |
| Receipt printer name | `Test-P Receipt` | |
| Preparation printer name | `Test-P Preparation` | |

## Safety model

The extension must only ever touch test databases.

1. **No host permissions.** The manifest asks for `activeTab`, `scripting`,
   `declarativeContent` and `storage` only: no `host_permissions`, no
   `content_scripts`. Nothing runs until you click the icon.
2. **Toolbar icon disabled elsewhere.** `service_worker.js` disables the action on
   install and startup, then enables it with `declarativeContent` only on
   `localhost`, `127.0.0.1`, `[::1]` and URLs matching
   `^https://[a-z0-9-]+\.runbot[0-9]*\.odoo\.com/`.
3. **Popup check.** `allowlist.js` checks the tab URL again (https required for
   `*.odoo.com`) before injecting anything.
4. **Page check.** `page/loader.js` checks `location.hostname` against the same list.
5. **Demo database only.** The loader refuses to run unless you are logged in **and**
   the `base` module has `demo = True`. A database without demo data is treated as
   production.

## Records

| Group | Record | Modules | What it does |
| --- | --- | --- | --- |
| pos_extra_demo | Marc Demo is a POS user | point_of_sale | Adds `base.user_demo` to `point_of_sale.group_pos_user` |
| pos_extra_demo | Receipt printer on the shops | point_of_sale | "Test-P Receipt", Epson ePOS, receipt type, cash drawer; linked to Furniture, Clothes and Bakery shops |
| pos_extra_demo | Demo Online payment method | pos_online_payment, payment_demo | "Demo Online" on `payment.payment_provider_demo` (copied into the current company if needed); linked to the same shops |
| pos_extra_demo | Fast payment on Furniture Shop | point_of_sale | `use_fast_payment` with its Cash and Card methods |
| pos_extra_demo | Multi-currency cash on Furniture Shop | point_of_sale | Cash methods accept the store currency, USD and EUR (activated if needed) |
| pos_restaurant_extra_demo | Preparation printer on Restaurant and Bar | pos_restaurant | "Test-P Preparation" for Food, Drinks, Cocktails and Soft drinks; the receipt printer is linked too, as the addon does |
| pos_restaurant_extra_demo | Mobile self-ordering on Restaurant | pos_restaurant, pos_self_order | `self_ordering_mode = mobile`, `self_ordering_pay_after = each` |
| pos_restaurant_extra_demo | Preparation displays | pos_restaurant + pos_enterprise or pos_preparation_display | Every display of the current company shows Restaurant, Bar and Kiosk with no category filter; one is created if none exists |
| pos_restaurant_extra_demo | Printers on Kiosk | pos_self_order, pos_restaurant | Links both printers to the "Kiosk" config |
| pos_hr_extra_demo | Employees by POS role | pos_hr | Employees Supervised, Restrictive, Cashier and Manager (barcode `POS<NAME>`) in the company of `hr.employee_admin`; role fields and `module_pos_hr` set on every config of that company, one config at a time; the admin is also a manager |

## Adding a record

Add an entry to `RECIPES` in [page/loader.js](page/loader.js):

```js
{
    id: 'my_record',                 // unique, saved in the popup selection
    group: 'pos_extra_demo',         // popup group (one per addon)
    label: 'Short label',
    description: 'One line shown under the label.',
    modules: ['point_of_sale'],      // all must be installed
    // anyModule: ['a', 'b'],        // optional: at least one must be installed
    async run(ctx) {
        const { odoo, opts } = ctx;  // opts: scope, printerIp, receiptPrinterName, prepPrinterName
        if (!(await odoo.hasField('pos.config', 'my_field'))) {
            ctx.skip('pos.config.my_field does not exist in this version.');
            return;
        }
        const id = await odoo.ref('point_of_sale.pos_config_main');
        await odoo.write('pos.config', [id], { my_field: true });
        ctx.ok('Done.');
    },
},
```

Available helpers on `odoo`: `ref`, `refs`, `search`, `searchRead`, `read`, `create`,
`write`, `call`, `fields`, `hasField`, `pickField`, `hasModel`. Log with `ctx.info`,
`ctx.ok`, `ctx.warn` and `ctx.skip`. Keep the record idempotent (find it first, update
or create), then cover it in `test/loader.mock.test.mjs`. A new group also needs an
entry in `GROUPS` in `popup.js`.

## Not covered

- The DE and IN localization demos (`l10n_de_pos_cert_demo`, `pos_l10n_in_extra_demo`).
- UrbanPiper (`pos_up_extra_demo`, `pos_up_in_extra_demo`), Razorpay and Pine Labs:
  they need private server methods or secrets from `.env`.
- The DPO and Stripe simulators (`pos_dpopay_simulator`, `pos_stripe_simulator`): they
  need their Python overrides on the server.

## Tests

```sh
npm test
```

Plain Node, no dependencies. `test/allowlist.test.mjs` checks the host list;
`test/loader.mock.test.mjs` runs the loader against an in-memory Odoo (mocked `fetch`
and `location`), runs every record twice to check that nothing is duplicated, and
checks the refusals (no demo data, not logged in, host not allowed).

## License

LGPL-3.0, like the addons. See [LICENSE](LICENSE).
