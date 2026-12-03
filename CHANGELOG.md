# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [1.6.0] - 2026-12-03

### Added

- The log shows the time and number of RPC calls of each record in its header,
  of each module install, and in total, to see where a run spends its time.
- Popup: a **Virtual Printer** button in the header opens the demo printer page
  beside the Odoo tab in Chrome's split view (Chrome 155+, else a new tab), like
  the `pos_extra_demo` debug menu, without its separate extension.

### Changed

- Popup: **Credentials** moved behind a gear icon in the header; while loading,
  the load button is a progress bar (wave fill, percent and the task running
  now, sent live by the page); the log is a collapsible **Logs** panel with one
  tile per record (open when it has a warning or an error) and a copy button.
- Faster runs, measured with the new timings (about 0.2 s per call on runbot):
  - the modules of all selected records are installed in one go, before the
    records run: one registry reload instead of one per record;
  - XML ids are resolved in batches and cached for the run, with the common
    ones preloaded in one call; field definitions, model checks, config names
    and the `ir.config_parameter` method are cached too;
  - the four role employees are created in parallel;
  - IN Restaurant goes straight to the scenario without demo data when
    `pos_restaurant_appointment` is installed, instead of failing first.
  On a mocked run of the Pos, Restaurant and HR records: 45 calls instead of 113.

### Fixed

- The UrbanPiper India store is set up again after IN Company shops and
  UrbanPiper stores (US): the check for `l10n_in_pos_urban_piper` now asks
  the database instead of the records' module list.

## [1.5.0] - 2026-12-02

### Changed

- The **Indian UP Demo** group is gone: the UrbanPiper India store
  (Test-P Ahmedabad) is set up automatically by **IN Company shops** and
  **UrbanPiper stores (US)** once the Indian and UrbanPiper modules are both
  installed and the UrbanPiper India credentials are filled in.

### Fixed

- IN Restaurant is created on runbot: when an onboarding scenario fails in the
  IN company (pos_restaurant_appointment edits the main Restaurant config,
  which has an open session), it is retried without demo data.

## [1.4.0] - 2026-12-02

### Added

- Release workflow: pushing a `vX.Y.Z` tag publishes the GitHub Release with
  the extension zip and this changelog section.

### Fixed

- Works from 17.0 to master: each record checks the fields of the running
  version and skips, with a log line, what that version does not have.
- Demo Online uses `type = 'online'` on master (no `is_online_payment`).
- Razorpay and Pine Labs set `payment_provider` (saas-19.4+) or
  `use_payment_terminal`; `type` is only written where it is stored.
- UrbanPiper before master: the store goes on the POS configuration and the
  credentials on the company (or in system parameters on 18.0).
- Printers: the Epson type is only set when offered; `pos_epson_printer` is
  installed where it still exists (up to saas-18.4); the cash drawer falls
  back to `iface_cashdrawer` on the configuration.
- IN Company shops skips cleanly on 17.0, which has no onboarding scenarios.

## [1.3.0] - 2026-12-02

First public release.

### Added

- Chrome extension (Manifest V3) that loads the demo records of
  [odoo-pos-dev-demo](https://github.com/parp-odoo/odoo-pos-dev-demo) into a running
  Odoo, without installing the addons.
- **Pos Demo:** receipt printer on the shops, Demo Online payment method, fast payment
  and multi-currency cash on Furniture Shop, Marc Demo as POS user.
- **Restaurant Demo:** preparation printer on Restaurant and Bar, mobile self-ordering,
  preparation displays, printers on Kiosk.
- **HR Demo:** Supervised, Restrictive, Cashier and Manager employees with their POS
  roles.
- **Indian Demo:** installs `l10n_in_pos` when needed, then creates IN Furniture Shop,
  IN Restaurant and IN Kiosk with printers, a preparation display and Demo Online;
  Razorpay and Pine Labs test terminals.
- **UrbanPiper Demo** and **Indian UP Demo:** UrbanPiper stores in test mode for the US
  and Indian restaurants.
- Records can install the modules they need (administrators only).
- Popup: one collapsible section per addon with toggle switches, and a Credentials
  panel grouped by type that replaces the addons' `.env` file.
- Toolbar icon: coloured where the extension can run, grey everywhere else.
- Safety: runs only on localhost and `*.runbot<N>.odoo.com` builds, only for a
  logged-in user, and only on databases with demo data. The ngrok webhook URL is
  applied on a local server only.
- Field-name fallbacks for older Odoo versions (18.0 printers, pos_hr roles,
  preparation display model, `ir.config_parameter` API).
- `npm run check` static checks and a CI workflow; contributing guide, issue and pull
  request templates, security policy; demo GIF and social preview image.

[1.6.0]: https://github.com/parp-odoo/pos-demo-seeder/releases/tag/v1.6.0
[1.5.0]: https://github.com/parp-odoo/pos-demo-seeder/releases/tag/v1.5.0
[1.4.0]: https://github.com/parp-odoo/pos-demo-seeder/releases/tag/v1.4.0
[1.3.0]: https://github.com/parp-odoo/pos-demo-seeder/releases/tag/v1.3.0
