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
    ];
    // [task shown on the button, log line] in run order; null task = same task.
    const steps = [
        ['Marc Demo is a POS user…', { level: 'header', message: 'Marc Demo is a POS user (0.4 s, 2 calls)' }],
        [null, { level: 'success', message: 'base.user_demo added to point_of_sale.group_pos_user.' }],
        ['Receipt printer on the shops…', { level: 'header', message: 'Receipt printer on the shops (1.2 s, 5 calls)' }],
        ['Creating printer "Test-P Receipt"…', { level: 'success', message: 'Created printer "Test-P Receipt" (id 7).' }],
        ['Adding the receipt printer to the configs…', { level: 'success', message: 'Receipt printer linked to Furniture Shop, Clothes Shop, Bakery Shop.' }],
        ['Demo Online payment method…', { level: 'header', message: 'Demo Online payment method (0.9 s, 4 calls)' }],
        ['Creating payment method "Demo Online"…', { level: 'success', message: 'Created payment method "Demo Online" (id 12).' }],
        ['Preparation printer on Restaurant and Bar…', { level: 'header', message: 'Preparation printer on Restaurant and Bar (1.6 s, 5 calls)' }],
        ['Creating printer "Test-P Preparation"…', { level: 'success', message: 'Created printer "Test-P Preparation" (id 8).' }],
        ['Adding the preparation printer to the configs…', { level: 'success', message: 'Preparation printer linked to Restaurant, Bar.' }],
        ['Mobile self-ordering on Restaurant…', { level: 'header', message: 'Mobile self-ordering on Restaurant (0.3 s, 1 call)' }],
        [null, { level: 'warn', message: 'Skipped: pos.config.self_ordering_pay_after does not exist in this version.' }],
    ];
    const listeners = new Set();
    const sender = { tab: { id: 1 } };
    window.chrome = {
        runtime: {
            getURL: (path) => path,
            onMessage: { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn) },
        },
        storage: { local: { get: async () => ({}), set: async () => {} } },
        tabs: { query: async () => [{ id: 1, url: 'http://localhost:8069/odoo' }] },
        scripting: {
            async executeScript({ args }) {
                const [, method, params] = args;
                if (method === 'run') {
                    const runId = params[2];
                    const records = steps.filter(([, line]) => line.level === 'header').length;
                    let done = -1;
                    let task = '';
                    const lines = [];
                    for (const [stepTask, line] of steps) {
                        if (line.level === 'header') done++;
                        task = stepTask || task;
                        lines.push(line);
                        const percent = Math.round((Math.max(done, 0) / records) * 100);
                        listeners.forEach((fn) => fn({ type: 'pos-demo-progress', runId, percent, task, line }, sender));
                        await new Promise((resolve) => setTimeout(resolve, 330));
                    }
                    listeners.forEach((fn) => fn({ type: 'pos-demo-progress', runId, percent: 100, task }, sender));
                    await new Promise((resolve) => setTimeout(resolve, 400));
                    return [{ result: [...lines, { level: 'summary', message: 'Total: 4.4 s, 17 calls.' }] }];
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
