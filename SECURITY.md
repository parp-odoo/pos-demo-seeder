# Security

This extension writes to an Odoo database, so its safety checks matter as much as
its features. It must only ever run on test databases:

- the toolbar action is enabled only on `localhost`, `127.0.0.1`, `[::1]` and
  `https://<build>.runbot<N>.odoo.com`;
- the popup and the page check the host again;
- the loader refuses a database whose `base` module has no demo data.

## Reporting a problem

If you find a way to make it run elsewhere (another host, a production database),
or a way it could leak the credentials stored in the popup, please do **not** open a
public issue. Use GitHub's private reporting instead:
**Security → Report a vulnerability** on
https://github.com/parp-odoo/pos-demo-seeder.

Credentials typed into the popup are stored in `chrome.storage.local` of your
browser profile. Use test credentials only.
