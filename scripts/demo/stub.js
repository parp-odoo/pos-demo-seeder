// Fake chrome.* API for recording the README demo: the real popup runs
// against made-up data. No Odoo, no network, no real credentials.
(() => {
    const record = (id, group, groupTitle, label, description, extra = {}) => ({
        id, group, groupTitle, label, description, modules: [], settings: [],
        available: true, missing: [], toInstall: [], ...extra,
    });
    const recipes = [
        record('demo_user_pos_group', 'pos_extra_demo', 'Pos Demo', 'Marc Demo is a POS user', 'Adds base.user_demo to the POS User group.'),
        record('receipt_printer', 'pos_extra_demo', 'Pos Demo', 'Receipt printer on the shops', 'Epson ePOS receipt printer with cash drawer, linked to Furniture, Clothes and Bakery shops.'),
        record('demo_online_payment', 'pos_extra_demo', 'Pos Demo', 'Demo Online payment method', 'Online payment method on the demo payment provider, linked to the shops.'),
        record('fast_payment', 'pos_extra_demo', 'Pos Demo', 'Fast payment on Furniture Shop', 'use_fast_payment with its Cash and Card methods.'),
        record('prep_printer', 'pos_restaurant_extra_demo', 'Restaurant Demo', 'Preparation printer on Restaurant and Bar', 'Food, drinks, cocktails and soft drinks.'),
        record('restaurant_self_order', 'pos_restaurant_extra_demo', 'Restaurant Demo', 'Mobile self-ordering on Restaurant', 'self_ordering_mode = mobile, pay after each order.'),
        record('hr_employees', 'pos_hr_extra_demo', 'HR Demo', 'Employees by POS role', 'Supervised, Restrictive, Cashier and Manager.'),
        record('in_shops', 'pos_l10n_in_extra_demo', 'Indian Demo', 'IN Company shops', 'IN Furniture Shop, IN Restaurant and IN Kiosk.', { toInstall: ['l10n_in_pos'] }),
        record('up_us_stores', 'pos_up_extra_demo', 'UrbanPiper Demo', 'UrbanPiper stores (US)', 'Needs the UrbanPiper US credentials.', { toInstall: ['pos_urban_piper'], settings: ['upUsUsername'] }),
        record('up_in_store', 'pos_up_in_extra_demo', 'Indian UP Demo', 'UrbanPiper store (India)', 'Needs the UrbanPiper India credentials.', { toInstall: ['l10n_in_pos_urban_piper'], settings: ['upInUsername'] }),
    ];
    const logs = [
        { level: 'header', message: 'Marc Demo is a POS user' },
        { level: 'success', message: 'base.user_demo added to point_of_sale.group_pos_user.' },
        { level: 'header', message: 'Receipt printer on the shops' },
        { level: 'success', message: 'Created printer "Test-P Receipt" (id 7).' },
        { level: 'success', message: 'Receipt printer linked to Furniture Shop, Clothes Shop, Bakery Shop.' },
        { level: 'header', message: 'Demo Online payment method' },
        { level: 'success', message: 'Created payment method "Demo Online" (id 12).' },
        { level: 'header', message: 'Preparation printer on Restaurant and Bar' },
        { level: 'success', message: 'Created printer "Test-P Preparation" (id 8).' },
        { level: 'success', message: 'Preparation printer linked to Restaurant, Bar.' },
    ];
    window.chrome = {
        runtime: { getURL: (path) => path },
        storage: { local: { get: async () => ({}), set: async () => {} } },
        tabs: { query: async () => [{ id: 1, url: 'http://localhost:8069/odoo' }] },
        scripting: {
            async executeScript({ args }) {
                const [, method] = args;
                if (method === 'run') {
                    await new Promise((resolve) => setTimeout(resolve, 700));
                    return [{ result: logs.map((line) => ({ ...line })) }];
                }
                return [{ result: {
                    ok: true,
                    session: { db: 'pos-demo', version: 'saas~19.1', user: 'Mitchell Admin', company: 'YourCompany', is_admin: true },
                    recipes,
                } }];
            },
        },
    };
})();
