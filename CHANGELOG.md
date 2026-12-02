# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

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

[1.3.0]: https://github.com/parp-odoo/pos-demo-seeder/releases/tag/v1.3.0
