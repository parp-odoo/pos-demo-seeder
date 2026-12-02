// Runs page/loader.js against an in-memory Odoo reached through a mocked
// fetch(). Many2one values are stored as [id, name], like read() returns them.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const LOADER_SOURCE = readFileSync(new URL('../page/loader.js', import.meta.url), 'utf8');

// ----------------------------------------------------------------------
// In-memory Odoo
// ----------------------------------------------------------------------
const m2o = (relation) => ({ type: 'many2one', relation });
const m2m = (relation) => ({ type: 'many2many', relation });
const char = { type: 'char' };
const bool = { type: 'boolean' };
const sel = { type: 'selection' };
const int = { type: 'integer' };

const SCHEMA = {
    'res.company': { name: char },
    'res.currency': { name: char, active: bool },
    'res.users': { name: char },
    'res.groups': { name: char, user_ids: m2m('res.users') },
    'ir.module.module': { name: char, state: sel, demo: bool },
    'ir.model': { model: char, name: char },
    'ir.model.data': { module: char, name: char, model: char, res_id: int },
    'pos.category': { name: char },
    'pos.printer': {
        name: char,
        printer_type: sel,
        use_type: sel,
        printer_ip: char,
        use_cashdrawer: bool,
        company_id: m2o('res.company'),
        product_categories_ids: m2m('pos.category'),
    },
    'pos.payment.method': {
        name: char,
        type: sel,
        company_id: m2o('res.company'),
        is_online_payment: bool,
        online_payment_provider_ids: m2m('payment.provider'),
        currency_ids: m2m('res.currency'),
    },
    'payment.provider': { name: char, code: char, company_id: m2o('res.company') },
    'pos.config': {
        name: char,
        company_id: m2o('res.company'),
        currency_id: m2o('res.currency'),
        payment_method_ids: m2m('pos.payment.method'),
        receipt_printer_ids: m2m('pos.printer'),
        preparation_printer_ids: m2m('pos.printer'),
        use_order_printer: bool,
        use_fast_payment: bool,
        fast_payment_method_ids: m2m('pos.payment.method'),
        self_ordering_mode: sel,
        self_ordering_pay_after: sel,
        module_pos_hr: bool,
        supervised_employee_ids: m2m('hr.employee'),
        restrictive_employee_ids: m2m('hr.employee'),
        cashier_employee_ids: m2m('hr.employee'),
        manager_employee_ids: m2m('hr.employee'),
    },
    'pos.prep.display': {
        name: char,
        company_id: m2o('res.company'),
        pos_config_ids: m2m('pos.config'),
        category_ids: m2m('pos.category'),
    },
    'hr.employee': { name: char, barcode: char, company_id: m2o('res.company') },
};

const INSTALLED = [
    'base', 'point_of_sale', 'pos_online_payment', 'payment_demo', 'pos_restaurant',
    'pos_self_order', 'pos_enterprise', 'pos_hr',
];

function createOdoo({ baseDemo = true, loggedIn = true, installed = INSTALLED } = {}) {
    const tables = Object.fromEntries(Object.keys(SCHEMA).map((model) => [model, new Map()]));
    const nextId = Object.fromEntries(Object.keys(SCHEMA).map((model) => [model, 1]));
    const calls = [];

    function nameOf(model, id) {
        const record = tables[model] && tables[model].get(id);
        return record ? record.name || record.model || `${model},${id}` : `${model},${id}`;
    }

    function applyValues(model, record, values) {
        for (const [field, value] of Object.entries(values)) {
            const def = SCHEMA[model][field];
            if (!def) {
                throw new Error(`Invalid field '${field}' on model '${model}'`);
            }
            if (def.type === 'many2one') {
                record[field] = value ? [value, nameOf(def.relation, value)] : false;
            } else if (def.type === 'many2many') {
                let ids = [...(record[field] || [])];
                for (const command of value) {
                    const [code, a, b] = command;
                    if (code === 4 && !ids.includes(a)) ids.push(a);
                    else if (code === 3) ids = ids.filter((id) => id !== a);
                    else if (code === 5) ids = [];
                    else if (code === 6) ids = [...b];
                    else if (code !== 4) throw new Error(`Unsupported command ${code}`);
                }
                record[field] = ids;
            } else {
                record[field] = value;
            }
        }
    }

    function insert(model, values) {
        const id = nextId[model]++;
        const record = { id };
        for (const [field, def] of Object.entries(SCHEMA[model])) {
            record[field] = def.type === 'many2many' ? [] : false;
        }
        if ('active' in SCHEMA[model]) record.active = true;
        applyValues(model, record, values);
        tables[model].set(id, record);
        return id;
    }

    function matches(model, record, domain, context) {
        if ('active' in SCHEMA[model] && context.active_test !== false && !record.active) {
            return false;
        }
        return domain.every(([field, operator, value]) => {
            const def = SCHEMA[model][field];
            let actual = record[field];
            if (def && def.type === 'many2one') actual = actual ? actual[0] : false;
            if (field === 'id') actual = record.id;
            switch (operator) {
                case '=': return actual === value;
                case '!=': return actual !== value;
                case 'in': return value.includes(actual);
                default: throw new Error(`Unsupported operator ${operator}`);
            }
        });
    }

    function doSearch(model, domain, { limit, context = {} } = {}) {
        const ids = [...tables[model].values()].filter((record) => matches(model, record, domain, context)).map((r) => r.id);
        return limit ? ids.slice(0, limit) : ids;
    }

    function doRead(model, ids, fields) {
        return ids.map((id) => {
            const record = tables[model].get(id);
            if (!record) throw new Error(`Record ${model}(${id}) does not exist`);
            const out = { id };
            for (const field of fields || Object.keys(SCHEMA[model])) {
                if (field === 'id') continue;
                if (!(field in SCHEMA[model]) && field !== 'active') throw new Error(`Invalid field '${field}' on model '${model}'`);
                out[field] = record[field];
            }
            return out;
        });
    }

    const methods = {
        search: (model, [domain], kwargs) => doSearch(model, domain, kwargs),
        search_read: (model, [domain], kwargs) => doRead(model, doSearch(model, domain, kwargs), kwargs.fields),
        read: (model, [ids, fields]) => doRead(model, ids, fields),
        create: (model, [values]) => insert(model, values),
        write: (model, [ids, values]) => {
            for (const id of ids) applyValues(model, tables[model].get(id), values);
            return true;
        },
        copy: (model, [[id]], kwargs) => {
            const { id: _id, ...values } = tables[model].get(id);
            const newId = nextId[model]++;
            tables[model].set(newId, { ...structuredClone(values), id: newId });
            applyValues(model, tables[model].get(newId), kwargs.default || {});
            return newId;
        },
        fields_get: (model) => structuredClone(SCHEMA[model]),
    };

    function callKw({ model, method, args, kwargs }) {
        if (!tables[model]) throw new Error(`Object ${model} doesn't exist`);
        if (!methods[method]) throw new Error(`Unsupported method ${method}`);
        calls.push({ model, method, args });
        return methods[method](model, args, kwargs || {});
    }

    // ---- seed data ----
    const xmlids = {};
    const seed = (xmlid, model, values) => {
        const id = insert(model, values);
        if (xmlid) {
            const [module, name] = xmlid.split('.');
            insert('ir.model.data', { module, name, model, res_id: id });
            xmlids[xmlid] = id;
        }
        return id;
    };

    for (const model of Object.keys(SCHEMA)) seed(null, 'ir.model', { model, name: model });
    for (const name of new Set([...installed, 'pos_hr', 'pos_enterprise', 'pos_self_order'])) {
        seed(null, 'ir.module.module', {
            name,
            state: installed.includes(name) ? 'installed' : 'uninstalled',
            demo: name === 'base' ? baseDemo : true,
        });
    }
    const company = seed('base.main_company', 'res.company', { name: 'YourCompany' });
    const eur = seed('base.EUR', 'res.currency', { name: 'EUR' });
    const usd = seed('base.USD', 'res.currency', { name: 'USD', active: false });
    seed('base.user_demo', 'res.users', { name: 'Marc Demo' });
    seed('point_of_sale.group_pos_user', 'res.groups', { name: 'POS User' });
    seed('payment.payment_provider_demo', 'payment.provider', { name: 'Demo', code: 'demo', company_id: company });
    for (const name of ['food', 'drinks', 'pos_category_cocktails', 'pos_category_soft_drinks']) {
        seed(`pos_restaurant.${name}`, 'pos.category', { name });
    }
    const pm = (name, type) => seed(null, 'pos.payment.method', { name, type, company_id: company });
    const shopMethods = [pm('Cash', 'cash'), pm('Card', 'bank'), pm('Customer Account', 'pay_later')];
    const config = (xmlid, name, methodIds = []) => seed(xmlid, 'pos.config', {
        name, company_id: company, currency_id: eur, payment_method_ids: [[6, 0, methodIds]],
    });
    config('point_of_sale.pos_config_main', 'Furniture Shop', shopMethods);
    config('point_of_sale.pos_config_clothes', 'Clothes Shop', [pm('Cash', 'cash')]);
    config('point_of_sale.pos_config_bakery', 'Bakery Shop', [pm('Cash', 'cash')]);
    config('pos_restaurant.pos_config_main_restaurant', 'Restaurant', [pm('Cash', 'cash')]);
    config('pos_restaurant.pos_config_main_bar', 'Bar', [pm('Cash', 'cash')]);
    config(null, 'Kiosk');
    seed('hr.employee_admin', 'hr.employee', { name: 'Mitchell Admin', company_id: company });

    const session = loggedIn ? {
        uid: 2,
        is_admin: true,
        is_system: true,
        db: 'mock',
        server_version: 'saas~19.1',
        name: 'Mitchell Admin',
        username: 'admin',
        user_companies: { current_company: company, allowed_companies: { [company]: { id: company, name: 'YourCompany' } } },
        user_context: { lang: 'en_US', tz: 'Europe/Brussels' },
    } : null;

    let fetchCount = 0;
    async function fetch(url, init) {
        fetchCount++;
        const body = JSON.parse(init.body);
        let payload;
        try {
            if (url === '/web/session/get_session_info') {
                if (!session) {
                    payload = { error: { code: 100, message: 'Odoo Session Expired', data: { message: 'Session expired' } } };
                } else {
                    payload = { result: session };
                }
            } else if (url.startsWith('/web/dataset/call_kw/')) {
                assert.deepEqual(body.params.kwargs.context.allowed_company_ids, [company]);
                payload = { result: JSON.parse(JSON.stringify(callKw(body.params))) };
            } else {
                return { ok: false, status: 404, json: async () => ({}) };
            }
        } catch (error) {
            payload = { error: { code: 200, message: 'Odoo Server Error', data: { message: error.message } } };
        }
        return { ok: true, status: 200, json: async () => ({ jsonrpc: '2.0', id: body.id, ...payload }) };
    }

    return {
        fetch,
        tables,
        xmlids,
        calls,
        get fetchCount() { return fetchCount; },
        all: (model) => [...tables[model].values()],
        get: (model, id) => tables[model].get(id),
    };
}

function loadLoader(odoo, hostname = 'localhost', protocol = 'http:') {
    const context = vm.createContext({
        fetch: odoo.fetch,
        location: { hostname, protocol, origin: `${protocol}//${hostname}` },
        console,
    });
    vm.runInContext(LOADER_SOURCE, context, { filename: 'page/loader.js' });
    // Injecting twice must be harmless.
    vm.runInContext(LOADER_SOURCE, context, { filename: 'page/loader.js' });
    return context.__odooDemoLoader;
}

const plain = (value) => JSON.parse(JSON.stringify(value));
const errorsOf = (logs) => logs.filter((line) => line.level === 'error');

// ----------------------------------------------------------------------
// Happy path: inspect, run, run again
// ----------------------------------------------------------------------
{
    const odoo = createOdoo();
    const loader = loadLoader(odoo);

    const info = plain(await loader.inspect());
    assert.equal(info.ok, true, info.reason);
    assert.equal(info.session.db, 'mock');
    assert.equal(info.session.company, 'YourCompany');
    assert.equal(info.session.is_admin, true);
    const recipeIds = info.recipes.map((recipe) => recipe.id);
    assert.ok(info.recipes.every((recipe) => recipe.available), 'all recipes available');
    assert.deepEqual(
        [...new Set(info.recipes.map((recipe) => recipe.group))],
        ['pos_extra_demo', 'pos_restaurant_extra_demo', 'pos_hr_extra_demo'],
    );

    const firstRun = plain(await loader.run(recipeIds, {}));
    assert.deepEqual(errorsOf(firstRun), [], JSON.stringify(firstRun, null, 1));

    const printers = odoo.all('pos.printer');
    assert.equal(printers.length, 2);
    const receipt = printers.find((p) => p.name === 'Test-P Receipt');
    const prep = printers.find((p) => p.name === 'Test-P Preparation');
    assert.equal(receipt.use_type, 'receipt');
    assert.equal(receipt.use_cashdrawer, true);
    assert.equal(receipt.printer_ip, 'pos.stva.ovh/test-p');
    assert.equal(prep.use_type, 'preparation');
    assert.equal(prep.product_categories_ids.length, 4);

    const config = (xmlid) => odoo.get('pos.config', odoo.xmlids[xmlid]);
    const kiosk = odoo.all('pos.config').find((c) => c.name === 'Kiosk');
    for (const xmlid of ['point_of_sale.pos_config_main', 'point_of_sale.pos_config_clothes', 'point_of_sale.pos_config_bakery',
        'pos_restaurant.pos_config_main_restaurant', 'pos_restaurant.pos_config_main_bar']) {
        assert.deepEqual(config(xmlid).receipt_printer_ids, [receipt.id], xmlid);
    }
    assert.deepEqual(kiosk.receipt_printer_ids, [receipt.id]);
    for (const c of [config('pos_restaurant.pos_config_main_restaurant'), config('pos_restaurant.pos_config_main_bar'), kiosk]) {
        assert.deepEqual(c.preparation_printer_ids, [prep.id], c.name);
        assert.equal(c.use_order_printer, true);
    }

    const online = odoo.all('pos.payment.method').filter((m) => m.name === 'Demo Online');
    assert.equal(online.length, 1);
    assert.equal(online[0].is_online_payment, true);
    assert.ok(config('point_of_sale.pos_config_bakery').payment_method_ids.includes(online[0].id));

    const shop = config('point_of_sale.pos_config_main');
    assert.equal(shop.use_fast_payment, true);
    assert.equal(shop.fast_payment_method_ids.length, 2);
    const cash = odoo.get('pos.payment.method', shop.payment_method_ids[0]);
    assert.deepEqual(cash.currency_ids.sort(), [odoo.xmlids['base.EUR'], odoo.xmlids['base.USD']].sort());
    assert.equal(odoo.get('res.currency', odoo.xmlids['base.USD']).active, true);

    const restaurant = config('pos_restaurant.pos_config_main_restaurant');
    assert.equal(restaurant.self_ordering_mode, 'mobile');
    assert.equal(restaurant.self_ordering_pay_after, 'each');

    const displays = odoo.all('pos.prep.display');
    assert.equal(displays.length, 1);
    assert.equal(displays[0].pos_config_ids.length, 3);
    assert.deepEqual(displays[0].category_ids, []);

    const employees = odoo.all('hr.employee');
    assert.equal(employees.length, 5);
    for (const c of odoo.all('pos.config')) {
        assert.equal(c.module_pos_hr, true, c.name);
        assert.equal(c.manager_employee_ids.length, 2, c.name);
        assert.ok(c.manager_employee_ids.includes(odoo.xmlids['hr.employee_admin']));
    }
    const demoUser = odoo.xmlids['base.user_demo'];
    assert.ok(odoo.get('res.groups', odoo.xmlids['point_of_sale.group_pos_user']).user_ids.includes(demoUser));

    // Second run: updates, never duplicates.
    const secondRun = plain(await loader.run(recipeIds, {}));
    assert.deepEqual(errorsOf(secondRun), [], JSON.stringify(secondRun, null, 1));
    assert.equal(odoo.all('pos.printer').length, 2, 'printers are not duplicated');
    assert.ok(secondRun.some((line) => line.message.startsWith('Updated printer "Test-P Receipt"')));
    assert.ok(secondRun.some((line) => line.message.startsWith('Updated printer "Test-P Preparation"')));
    assert.equal(odoo.all('pos.payment.method').filter((m) => m.name === 'Demo Online').length, 1);
    assert.equal(odoo.all('pos.prep.display').length, 1);
    assert.equal(odoo.all('hr.employee').length, 5);
    assert.deepEqual(odoo.get('pos.config', kiosk.id).receipt_printer_ids, [receipt.id]);

    // Custom settings flow through to the printer.
    await loader.run(['receipt_printer'], { printerIp: '192.168.1.50', receiptPrinterName: '' });
    assert.equal(odoo.get('pos.printer', receipt.id).printer_ip, '192.168.1.50');
    assert.equal(odoo.get('pos.printer', receipt.id).name, 'Test-P Receipt');
}

// ----------------------------------------------------------------------
// Missing module: the recipe is unavailable and skipped
// ----------------------------------------------------------------------
{
    const odoo = createOdoo({ installed: INSTALLED.filter((name) => name !== 'pos_hr') });
    const loader = loadLoader(odoo);
    const info = plain(await loader.inspect());
    const hr = info.recipes.find((recipe) => recipe.id === 'hr_employees');
    assert.equal(hr.available, false);
    assert.deepEqual(hr.missing, ['pos_hr']);
    const logs = plain(await loader.run(['hr_employees'], {}));
    assert.ok(logs.some((line) => line.message.includes('missing module(s): pos_hr')));
    assert.equal(odoo.all('hr.employee').length, 1);
}

// ----------------------------------------------------------------------
// Refusals
// ----------------------------------------------------------------------
const noWrites = (odoo) => odoo.calls.filter((call) => ['create', 'write', 'copy'].includes(call.method));

{
    const odoo = createOdoo({ baseDemo: false });
    const loader = loadLoader(odoo);
    const info = plain(await loader.inspect());
    assert.equal(info.ok, false);
    assert.match(info.reason, /no demo data/);
    const logs = plain(await loader.run(['receipt_printer', 'hr_employees'], {}));
    assert.equal(logs.length, 1);
    assert.equal(logs[0].level, 'error');
    assert.match(logs[0].message, /base\.demo is False/);
    assert.deepEqual(noWrites(odoo), []);
}

{
    const odoo = createOdoo({ loggedIn: false });
    const loader = loadLoader(odoo);
    const logs = plain(await loader.run(['receipt_printer'], {}));
    assert.match(logs[0].message, /not logged in/);
    assert.deepEqual(noWrites(odoo), []);
}

for (const [hostname, protocol] of [
    ['mycompany.odoo.com', 'https:'],
    ['www.odoo.com', 'https:'],
    ['x.runbot1.odoo.com', 'http:'],
    ['a.runbot1.odoo.com.evil.com', 'https:'],
]) {
    const odoo = createOdoo();
    const loader = loadLoader(odoo, hostname, protocol);
    const info = plain(await loader.inspect());
    assert.equal(info.ok, false, hostname);
    const logs = plain(await loader.run(['receipt_printer'], {}));
    assert.match(logs[0].message, /not localhost or a runbot build/, hostname);
    assert.equal(odoo.fetchCount, 0, `no request sent from ${hostname}`);
}

{
    // A runbot build over https is allowed.
    const odoo = createOdoo();
    const loader = loadLoader(odoo, '123-master-all.runbot262.odoo.com', 'https:');
    assert.equal((await loader.inspect()).ok, true);
}

console.log('loader mock: all assertions passed');
