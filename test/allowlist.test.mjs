import assert from 'node:assert/strict';
import { isAllowedUrl } from '../allowlist.js';

const allowed = [
    'http://localhost:8069',
    'http://localhost:8069/odoo/action-point_of_sale.action_pos_config_kanban',
    'https://localhost/odoo',
    'http://127.0.0.1:8069/web',
    'http://[::1]:8069/odoo',
    'https://123-master-all.runbot262.odoo.com',
    'https://123-master-all.runbot262.odoo.com/odoo/point-of-sale',
    'https://456-saas-18-4-pos.runbot.odoo.com/web',
];

const refused = [
    'https://mycompany.odoo.com',
    'https://www.odoo.com',
    'http://x.runbot1.odoo.com',
    'https://a.runbot1.odoo.com.evil.com',
    'https://runbot262.odoo.com',
    'https://a.b.runbot1.odoo.com',
    'https://localhost.evil.com',
    'file:///home/user/index.html',
    'chrome://extensions',
    'not a url',
    '',
];

for (const url of allowed) {
    assert.equal(isAllowedUrl(url), true, `should allow ${url}`);
}
for (const url of refused) {
    assert.equal(isAllowedUrl(url), false, `should refuse ${url}`);
}

console.log(`allowlist: ${allowed.length + refused.length} assertions passed`);
