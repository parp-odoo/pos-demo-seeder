/*
 * Odoo POS Demo Loader: page-side loader.
 *
 * Injected by the popup with chrome.scripting.executeScript into the active
 * tab (isolated world). fetch() is same-origin there, so every RPC reuses the
 * logged-in Odoo session. Wrapped in an IIFE so it can be injected again.
 *
 * Exposes window.__odooDemoLoader = { inspect(), run(recipeIds, opts) }.
 */
(() => {
    'use strict';

    // ------------------------------------------------------------------
    // Safety: same host list as allowlist.js and service_worker.js.
    // ------------------------------------------------------------------
    const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
    const RUNBOT_HOST_RE = /^[a-z0-9-]+\.runbot[0-9]*\.odoo\.com$/;

    function isAllowedLocation(loc) {
        if (!loc) {
            return false;
        }
        const hostname = String(loc.hostname || '').toLowerCase();
        const protocol = String(loc.protocol || '');
        if (LOCAL_HOSTS.includes(hostname)) {
            return protocol === 'http:' || protocol === 'https:';
        }
        if (hostname.endsWith('.odoo.com')) {
            return protocol === 'https:' && RUNBOT_HOST_RE.test(hostname);
        }
        return false;
    }

    const DEFAULT_OPTS = {
        scope: 'demo', // 'demo' (configs the addons target) or 'all' (all configs of the company)
        printerIp: 'pos.stva.ovh/test-p',
        receiptPrinterName: 'Test-P Receipt',
        prepPrinterName: 'Test-P Preparation',
    };

    // ------------------------------------------------------------------
    // JSON-RPC client
    // ------------------------------------------------------------------
    let rpcId = 0;

    async function jsonrpc(url, params) {
        const response = await fetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', method: 'call', id: ++rpcId, params }),
        });
        if (!response.ok) {
            throw new Error(`HTTP ${response.status} on ${url}`);
        }
        const data = await response.json();
        if (data.error) {
            const err = data.error;
            const error = new Error((err.data && err.data.message) || err.message || 'RPC error');
            error.odoo = err;
            throw error;
        }
        return data.result;
    }

    function firstId(value) {
        return Array.isArray(value) ? value[0] : value;
    }

    function m2oId(value) {
        return Array.isArray(value) ? value[0] : value || false;
    }

    class Odoo {
        constructor(session) {
            this.session = session;
            this.companyId = currentCompanyId(session);
            this.context = {
                ...(session.user_context || {}),
                allowed_company_ids: this.companyId ? [this.companyId] : [],
            };
            this._fields = new Map();
            this._models = new Map();
        }

        call(model, method, args = [], kwargs = {}) {
            const context = { ...this.context, ...(kwargs.context || {}) };
            return jsonrpc(`/web/dataset/call_kw/${model}/${method}`, {
                model,
                method,
                args,
                kwargs: { ...kwargs, context },
            });
        }

        search(model, domain, { limit, order, context } = {}) {
            const kwargs = {};
            if (limit) kwargs.limit = limit;
            if (order) kwargs.order = order;
            if (context) kwargs.context = context;
            return this.call(model, 'search', [domain], kwargs);
        }

        searchRead(model, domain, fields, { limit, order, context } = {}) {
            const kwargs = { fields };
            if (limit) kwargs.limit = limit;
            if (order) kwargs.order = order;
            if (context) kwargs.context = context;
            return this.call(model, 'search_read', [domain], kwargs);
        }

        read(model, ids, fields, { context } = {}) {
            return this.call(model, 'read', [ids, fields], context ? { context } : {});
        }

        async create(model, values) {
            return firstId(await this.call(model, 'create', [values]));
        }

        write(model, ids, values) {
            return this.call(model, 'write', [ids, values]);
        }

        async fields(model) {
            if (!this._fields.has(model)) {
                this._fields.set(model, await this.call(model, 'fields_get', [], {
                    attributes: ['type', 'relation', 'string'],
                }));
            }
            return this._fields.get(model);
        }

        async hasField(model, name) {
            return Boolean((await this.fields(model))[name]);
        }

        async pickField(model, names) {
            const fields = await this.fields(model);
            return names.find((name) => fields[name]) || null;
        }

        async hasModel(model) {
            if (!this._models.has(model)) {
                const ids = await this.search('ir.model', [['model', '=', model]], { limit: 1 });
                this._models.set(model, ids.length > 0);
            }
            return this._models.get(model);
        }

        /** Resolve an XML id to a database id, or false if it is missing or deleted. */
        async ref(xmlid) {
            const [module, name] = xmlid.split('.');
            const rows = await this.searchRead(
                'ir.model.data',
                [['module', '=', module], ['name', '=', name]],
                ['model', 'res_id'],
                { limit: 1 },
            );
            if (!rows.length || !rows[0].res_id) {
                return false;
            }
            const { model, res_id: resId } = rows[0];
            if (!(await this.hasModel(model))) {
                return false;
            }
            const ids = await this.search(model, [['id', '=', resId]], {
                limit: 1,
                context: { active_test: false },
            });
            return ids.length ? resId : false;
        }

        async refs(xmlids) {
            const ids = [];
            for (const xmlid of xmlids) {
                const id = await this.ref(xmlid);
                if (id) ids.push(id);
            }
            return ids;
        }

        async installedModules(names) {
            if (!names.length) return new Set();
            const rows = await this.searchRead(
                'ir.module.module',
                [['name', 'in', names], ['state', '=', 'installed']],
                ['name'],
            );
            return new Set(rows.map((row) => row.name));
        }
    }

    function currentCompanyId(session) {
        const companies = session.user_companies;
        if (companies && companies.current_company) {
            return m2oId(companies.current_company);
        }
        return m2oId(session.company_id);
    }

    function currentCompanyName(session) {
        const companies = session.user_companies;
        const id = currentCompanyId(session);
        if (companies && companies.allowed_companies) {
            const company = companies.allowed_companies[id] || companies.allowed_companies[String(id)];
            if (company && company.name) return company.name;
        }
        return id ? `#${id}` : '?';
    }

    async function getSession() {
        let session;
        try {
            session = await jsonrpc('/web/session/get_session_info', {});
        } catch {
            return null;
        }
        return session && session.uid ? session : null;
    }

    /**
     * Run every guard. Returns { ok, reason, session, odoo }.
     * A database without demo data on base is treated as production.
     */
    async function guard() {
        if (!isAllowedLocation(globalThis.location)) {
            return { ok: false, reason: `Refused: ${globalThis.location && globalThis.location.hostname} is not localhost or a runbot build.` };
        }
        const session = await getSession();
        if (!session) {
            return { ok: false, reason: 'Refused: you are not logged in to Odoo in this tab.' };
        }
        const odoo = new Odoo(session);
        let base;
        try {
            [base] = await odoo.searchRead('ir.module.module', [['name', '=', 'base']], ['demo', 'state'], { limit: 1 });
        } catch (error) {
            return { ok: false, reason: `Refused: cannot read the base module (${error.message}).`, session, odoo };
        }
        if (!base || !base.demo) {
            return { ok: false, reason: 'Refused: this database has no demo data (base.demo is False), it is treated as production.', session, odoo };
        }
        return { ok: true, session, odoo };
    }

    // ------------------------------------------------------------------
    // Shared helpers used by the recipes
    // ------------------------------------------------------------------
    const DEMO_SHOP_CONFIGS = [
        'point_of_sale.pos_config_main',
        'point_of_sale.pos_config_clothes',
        'point_of_sale.pos_config_bakery',
    ];
    const RESTAURANT_CONFIGS = [
        'pos_restaurant.pos_config_main_restaurant',
        'pos_restaurant.pos_config_main_bar',
    ];
    const PREP_CATEGORIES = [
        'pos_restaurant.food',
        'pos_restaurant.drinks',
        'pos_restaurant.pos_category_cocktails',
        'pos_restaurant.pos_category_soft_drinks',
    ];
    const PREP_DISPLAY_MODELS = ['pos.prep.display', 'pos_preparation_display.display'];

    /** Configs to touch: the addon's XML ids, or every config of the company with scope "all". */
    async function configsFor(ctx, xmlids) {
        const { odoo, opts } = ctx;
        if (opts.scope === 'all') {
            return odoo.search('pos.config', [['company_id', '=', odoo.companyId]]);
        }
        const ids = await odoo.refs(xmlids);
        if (ids.length < xmlids.length) {
            ctx.warn(`${xmlids.length - ids.length} of ${xmlids.join(', ')} not found, skipped.`);
        }
        return ids;
    }

    async function findKiosk(ctx) {
        return ctx.odoo.search('pos.config', [['name', '=', 'Kiosk'], ['company_id', '=', ctx.odoo.companyId]]);
    }

    async function configNames(ctx, ids) {
        if (!ids.length) return '(none)';
        const rows = await ctx.odoo.read('pos.config', ids, ['name']);
        return rows.map((row) => row.name).join(', ');
    }

    /** Find a record by XML id first, then by domain. */
    async function findRecord(ctx, model, xmlid, domain) {
        const { odoo } = ctx;
        if (xmlid) {
            const id = await odoo.ref(xmlid);
            if (id) return id;
        }
        const ids = await odoo.search(model, domain, { limit: 1, context: { active_test: false } });
        return ids[0] || false;
    }

    async function upsert(ctx, model, id, values, label) {
        if (id) {
            await ctx.odoo.write(model, [id], values);
            ctx.info(`Updated ${label} (id ${id}).`);
            return id;
        }
        const newId = await ctx.odoo.create(model, values);
        ctx.ok(`Created ${label} (id ${newId}).`);
        return newId;
    }

    async function upsertPrinter(ctx, { xmlid, name, useType, cashdrawer, categoryIds }) {
        const { odoo, opts } = ctx;
        const model = 'pos.printer';
        const fields = await odoo.fields(model);
        const values = { name };
        if (fields.printer_type) {
            values.printer_type = 'epson_epos';
        } else {
            ctx.skip('pos.printer.printer_type does not exist in this version.');
        }
        const ipField = await odoo.pickField(model, ['printer_ip', 'epson_printer_ip']);
        if (ipField) {
            values[ipField] = opts.printerIp;
        } else {
            ctx.skip('pos.printer has neither printer_ip nor epson_printer_ip; printer IP not set.');
        }
        if (fields.use_type) {
            values.use_type = useType;
        } else if (useType === 'receipt') {
            ctx.skip('pos.printer.use_type does not exist in this version.');
        }
        if (cashdrawer) {
            if (fields.use_cashdrawer) {
                values.use_cashdrawer = true;
            } else {
                ctx.skip('pos.printer.use_cashdrawer does not exist in this version.');
            }
        }
        if (categoryIds) {
            values.product_categories_ids = [[6, 0, categoryIds]];
        }
        const domain = [['name', '=', name]];
        if (fields.company_id) {
            domain.push(['company_id', 'in', [odoo.companyId, false]]);
        }
        const id = await findRecord(ctx, model, xmlid, domain);
        return upsert(ctx, model, id, values, `printer "${name}"`);
    }

    /** Create or update the receipt printer and link it to configIds (18.0: set epson_printer_ip on the config). */
    async function attachReceiptPrinter(ctx, configIds) {
        const { odoo, opts } = ctx;
        if (!configIds.length) {
            ctx.warn('No POS configuration to link the receipt printer to.');
            return;
        }
        const configFields = await odoo.fields('pos.config');
        if (configFields.receipt_printer_ids) {
            const printerId = await upsertPrinter(ctx, {
                xmlid: 'pos_extra_demo.receipt_printer_001',
                name: opts.receiptPrinterName,
                useType: 'receipt',
                cashdrawer: true,
            });
            await odoo.write('pos.config', configIds, { receipt_printer_ids: [[4, printerId]] });
            ctx.ok(`Receipt printer linked to ${await configNames(ctx, configIds)}.`);
        } else if (configFields.epson_printer_ip) {
            const values = { epson_printer_ip: opts.printerIp };
            if (configFields.other_devices) values.other_devices = true;
            await odoo.write('pos.config', configIds, values);
            ctx.ok(`pos.config has no receipt_printer_ids; set epson_printer_ip = ${opts.printerIp} on ${await configNames(ctx, configIds)}.`);
        } else {
            ctx.skip('pos.config has neither receipt_printer_ids nor epson_printer_ip; receipt printer skipped.');
        }
    }

    /** Create or update the preparation printer and link it to configIds. */
    async function attachPrepPrinter(ctx, configIds) {
        const { odoo, opts } = ctx;
        if (!configIds.length) {
            ctx.warn('No POS configuration to link the preparation printer to.');
            return;
        }
        const categoryIds = await odoo.refs(PREP_CATEGORIES);
        if (categoryIds.length < PREP_CATEGORIES.length) {
            ctx.warn(`Only ${categoryIds.length} of ${PREP_CATEGORIES.length} restaurant categories found.`);
        }
        const configFields = await odoo.fields('pos.config');
        // 17.0+: preparation_printer_ids + use_order_printer; older: printer_ids + is_order_printer.
        const [linkField, flagField] = configFields.preparation_printer_ids
            ? ['preparation_printer_ids', 'use_order_printer']
            : ['printer_ids', 'is_order_printer'];
        if (!configFields[linkField]) {
            ctx.skip('pos.config has neither preparation_printer_ids nor printer_ids; preparation printer skipped.');
            return;
        }
        const printerId = await upsertPrinter(ctx, {
            xmlid: 'pos_restaurant_extra_demo.prep_printer_001',
            name: opts.prepPrinterName,
            useType: 'preparation',
            categoryIds,
        });
        const values = { [linkField]: [[4, printerId]] };
        if (configFields[flagField]) {
            values[flagField] = true;
        } else {
            ctx.skip(`pos.config.${flagField} does not exist in this version.`);
        }
        await odoo.write('pos.config', configIds, values);
        ctx.ok(`Preparation printer linked to ${await configNames(ctx, configIds)}.`);
    }

    async function prepDisplayModel(odoo) {
        for (const model of PREP_DISPLAY_MODELS) {
            if (await odoo.hasModel(model)) return model;
        }
        return null;
    }

    // ------------------------------------------------------------------
    // Recipes. Each one is idempotent: find by name, barcode or XML id,
    // update it if it exists, create it otherwise.
    //
    //   id        unique key, saved in the popup selection
    //   group     addon it mirrors (popup group)
    //   label     shown in the popup
    //   modules   modules that must all be installed
    //   anyModule optional: at least one of these must be installed
    //   run(ctx)  ctx = { odoo, opts, info, ok, warn, skip }
    // ------------------------------------------------------------------
    const RECIPES = [
        {
            id: 'demo_user_pos_group',
            group: 'pos_extra_demo',
            label: 'Marc Demo is a POS user',
            modules: ['point_of_sale'],
            async run(ctx) {
                const { odoo } = ctx;
                const groupId = await odoo.ref('point_of_sale.group_pos_user');
                const userId = await odoo.ref('base.user_demo');
                if (!groupId || !userId) {
                    ctx.skip('point_of_sale.group_pos_user or base.user_demo not found.');
                    return;
                }
                const field = await odoo.pickField('res.groups', ['user_ids', 'users']);
                if (!field) {
                    ctx.skip('res.groups has neither user_ids nor users.');
                    return;
                }
                await odoo.write('res.groups', [groupId], { [field]: [[4, userId]] });
                ctx.ok('base.user_demo added to point_of_sale.group_pos_user.');
            },
        },
        {
            id: 'receipt_printer',
            group: 'pos_extra_demo',
            label: 'Receipt printer on the shops',
            description: 'Epson ePOS receipt printer with cash drawer, linked to Furniture, Clothes and Bakery shops.',
            modules: ['point_of_sale'],
            async run(ctx) {
                await attachReceiptPrinter(ctx, await configsFor(ctx, DEMO_SHOP_CONFIGS));
            },
        },
        {
            id: 'demo_online_payment',
            group: 'pos_extra_demo',
            label: 'Demo Online payment method',
            description: 'Online payment method on the demo payment provider, linked to the shops.',
            modules: ['point_of_sale', 'pos_online_payment', 'payment_demo'],
            async run(ctx) {
                const { odoo } = ctx;
                if (!(await odoo.hasField('pos.payment.method', 'is_online_payment'))) {
                    ctx.skip('pos.payment.method.is_online_payment does not exist.');
                    return;
                }
                const configIds = await configsFor(ctx, DEMO_SHOP_CONFIGS);
                if (!configIds.length) {
                    ctx.warn('No POS configuration found.');
                    return;
                }
                const configs = await odoo.read('pos.config', configIds, ['company_id']);
                const companyIds = [...new Set(configs.map((config) => m2oId(config.company_id)))];
                for (const companyId of companyIds) {
                    const ids = configs.filter((config) => m2oId(config.company_id) === companyId).map((config) => config.id);
                    let [methodId] = await odoo.search('pos.payment.method', [
                        ['name', 'in', ['Online Payment', 'Demo Online']],
                        ['company_id', '=', companyId],
                    ], { limit: 1 });
                    if (methodId) {
                        ctx.info(`Payment method already exists (id ${methodId}).`);
                    } else {
                        let providerId = await odoo.ref('payment.payment_provider_demo');
                        if (!providerId) {
                            ctx.skip('payment.payment_provider_demo not found.');
                            continue;
                        }
                        const [provider] = await odoo.read('payment.provider', [providerId], ['company_id']);
                        if (m2oId(provider.company_id) !== companyId) {
                            const [existing] = await odoo.search('payment.provider', [
                                ['code', '=', 'demo'], ['company_id', '=', companyId],
                            ], { limit: 1 });
                            if (existing) {
                                providerId = existing;
                            } else {
                                providerId = firstId(await odoo.call('payment.provider', 'copy', [[providerId]], {
                                    default: { company_id: companyId },
                                }));
                                ctx.ok(`Copied the demo payment provider into company ${companyId} (id ${providerId}).`);
                            }
                        }
                        methodId = await odoo.create('pos.payment.method', {
                            name: 'Demo Online',
                            company_id: companyId,
                            is_online_payment: true,
                            online_payment_provider_ids: [[4, providerId]],
                        });
                        ctx.ok(`Created payment method "Demo Online" (id ${methodId}).`);
                    }
                    await odoo.write('pos.config', ids, { payment_method_ids: [[4, methodId]] });
                    ctx.ok(`Payment method linked to ${await configNames(ctx, ids)}.`);
                }
            },
        },
        {
            id: 'fast_payment',
            group: 'pos_extra_demo',
            label: 'Fast payment on Furniture Shop',
            description: 'use_fast_payment with its Cash and Card methods.',
            modules: ['point_of_sale'],
            async run(ctx) {
                const { odoo } = ctx;
                if (!(await odoo.hasField('pos.config', 'use_fast_payment'))) {
                    ctx.skip('pos.config.use_fast_payment does not exist in this version.');
                    return;
                }
                const shopId = await odoo.ref('point_of_sale.pos_config_main');
                if (!shopId) {
                    ctx.skip('point_of_sale.pos_config_main not found.');
                    return;
                }
                const [shop] = await odoo.read('pos.config', [shopId], ['payment_method_ids']);
                const methods = shop.payment_method_ids.length
                    ? await odoo.read('pos.payment.method', shop.payment_method_ids, ['name'])
                    : [];
                const fastIds = methods.filter((method) => ['Cash', 'Card'].includes(method.name)).map((method) => method.id);
                const values = { use_fast_payment: true };
                if (await odoo.hasField('pos.config', 'fast_payment_method_ids')) {
                    values.fast_payment_method_ids = [[6, 0, fastIds]];
                }
                await odoo.write('pos.config', [shopId], values);
                ctx.ok(`Fast payment enabled with ${fastIds.length} method(s).`);
            },
        },
        {
            id: 'cash_currencies',
            group: 'pos_extra_demo',
            label: 'Multi-currency cash on Furniture Shop',
            description: 'Cash methods accept the store currency, USD and EUR.',
            modules: ['point_of_sale'],
            async run(ctx) {
                const { odoo } = ctx;
                if (!(await odoo.hasField('pos.payment.method', 'currency_ids'))) {
                    ctx.skip('pos.payment.method.currency_ids does not exist in this version.');
                    return;
                }
                const shopId = await odoo.ref('point_of_sale.pos_config_main');
                if (!shopId) {
                    ctx.skip('point_of_sale.pos_config_main not found.');
                    return;
                }
                const [shop] = await odoo.read('pos.config', [shopId], ['payment_method_ids', 'currency_id']);
                const methods = shop.payment_method_ids.length
                    ? await odoo.read('pos.payment.method', shop.payment_method_ids, ['type'])
                    : [];
                const cashIds = methods.filter((method) => method.type === 'cash').map((method) => method.id);
                if (!cashIds.length) {
                    ctx.warn('Furniture Shop has no cash payment method.');
                    return;
                }
                const currencyIds = [...new Set([
                    m2oId(shop.currency_id),
                    await odoo.ref('base.USD'),
                    await odoo.ref('base.EUR'),
                ].filter(Boolean))];
                const currencies = await odoo.read('res.currency', currencyIds, ['name', 'active'], {
                    context: { active_test: false },
                });
                const inactive = currencies.filter((currency) => !currency.active);
                if (inactive.length) {
                    await odoo.write('res.currency', inactive.map((currency) => currency.id), { active: true });
                    ctx.ok(`Activated ${inactive.map((currency) => currency.name).join(', ')}.`);
                }
                await odoo.write('pos.payment.method', cashIds, {
                    currency_ids: currencyIds.map((id) => [4, id]),
                });
                ctx.ok(`Cash methods accept ${currencies.map((currency) => currency.name).join(', ')}.`);
            },
        },
        {
            id: 'prep_printer',
            group: 'pos_restaurant_extra_demo',
            label: 'Preparation printer on Restaurant and Bar',
            description: 'Food, drinks, cocktails and soft drinks; the receipt printer is linked too, as the addon does.',
            modules: ['pos_restaurant'],
            async run(ctx) {
                const configIds = await configsFor(ctx, RESTAURANT_CONFIGS);
                await attachReceiptPrinter(ctx, configIds);
                await attachPrepPrinter(ctx, configIds);
            },
        },
        {
            id: 'restaurant_self_order',
            group: 'pos_restaurant_extra_demo',
            label: 'Mobile self-ordering on Restaurant',
            description: 'self_ordering_mode = mobile, self_ordering_pay_after = each.',
            modules: ['pos_restaurant', 'pos_self_order'],
            async run(ctx) {
                const { odoo } = ctx;
                const restaurantId = await odoo.ref('pos_restaurant.pos_config_main_restaurant');
                if (!restaurantId) {
                    ctx.skip('pos_restaurant.pos_config_main_restaurant not found.');
                    return;
                }
                const values = {};
                for (const [field, value] of [['self_ordering_mode', 'mobile'], ['self_ordering_pay_after', 'each']]) {
                    if (await odoo.hasField('pos.config', field)) {
                        values[field] = value;
                    } else {
                        ctx.skip(`pos.config.${field} does not exist in this version.`);
                    }
                }
                if (Object.keys(values).length) {
                    await odoo.write('pos.config', [restaurantId], values);
                    ctx.ok('Restaurant self-ordering set to mobile, pay after each order.');
                }
            },
        },
        {
            id: 'prep_displays',
            group: 'pos_restaurant_extra_demo',
            label: 'Preparation displays for Restaurant, Bar and Kiosk',
            description: 'Every display of the company shows these configs and all categories; one is created if none exists.',
            modules: ['pos_restaurant'],
            anyModule: ['pos_enterprise', 'pos_preparation_display'],
            async run(ctx) {
                const { odoo } = ctx;
                const model = await prepDisplayModel(odoo);
                if (!model) {
                    ctx.skip(`Neither ${PREP_DISPLAY_MODELS.join(' nor ')} exists.`);
                    return;
                }
                let configIds = await configsFor(ctx, RESTAURANT_CONFIGS);
                if (ctx.opts.scope !== 'all') {
                    configIds = [...new Set([...configIds, ...(await findKiosk(ctx))])];
                }
                const fields = await odoo.fields(model);
                const values = { pos_config_ids: [[6, 0, configIds]] };
                if (fields.category_ids) {
                    values.category_ids = [[5, 0, 0]];
                }
                let displayIds = await odoo.search(model, [['company_id', '=', odoo.companyId]]);
                if (!displayIds.length) {
                    const id = await odoo.create(model, { name: 'Preparation Display', company_id: odoo.companyId, ...values });
                    ctx.ok(`Created preparation display (id ${id}).`);
                    displayIds = [id];
                } else {
                    await odoo.write(model, displayIds, values);
                    ctx.info(`Updated ${displayIds.length} preparation display(s).`);
                }
                ctx.ok(`Displays show ${await configNames(ctx, configIds)}.`);
            },
        },
        {
            id: 'kiosk_printers',
            group: 'pos_restaurant_extra_demo',
            label: 'Printers on Kiosk',
            description: 'Link the receipt and preparation printers to the "Kiosk" config.',
            modules: ['pos_self_order', 'pos_restaurant'],
            async run(ctx) {
                const kioskIds = await findKiosk(ctx);
                if (!kioskIds.length) {
                    ctx.skip('No "Kiosk" POS configuration in the current company.');
                    return;
                }
                await attachReceiptPrinter(ctx, kioskIds);
                await attachPrepPrinter(ctx, kioskIds);
            },
        },
        {
            id: 'hr_employees',
            group: 'pos_hr_extra_demo',
            label: 'Employees by POS role',
            description: 'Supervised, Restrictive, Cashier and Manager (barcode POS<NAME>); admin is also a manager.',
            modules: ['pos_hr'],
            async run(ctx) {
                const { odoo } = ctx;
                const adminId = await odoo.ref('hr.employee_admin');
                if (!adminId) {
                    ctx.skip('hr.employee_admin not found.');
                    return;
                }
                const [admin] = await odoo.read('hr.employee', [adminId], ['company_id']);
                const companyId = m2oId(admin.company_id);
                const employees = {};
                for (const name of ['Supervised', 'Restrictive', 'Cashier', 'Manager']) {
                    const barcode = `POS${name.toUpperCase()}`;
                    let id = await findRecord(ctx, 'hr.employee', `pos_hr_extra_demo.employee_${name.toLowerCase()}`,
                        [['barcode', '=', barcode]]);
                    if (!id) {
                        id = await findRecord(ctx, 'hr.employee', null, [['name', '=', name], ['company_id', '=', companyId]]);
                    }
                    employees[name] = await upsert(ctx, 'hr.employee', id, { name, company_id: companyId, barcode }, `employee "${name}"`);
                }
                const fields = await odoo.fields('pos.config');
                const values = {};
                if (fields.supervised_employee_ids) {
                    values.supervised_employee_ids = [[6, 0, [employees.Supervised]]];
                    values.restrictive_employee_ids = [[6, 0, [employees.Restrictive]]];
                    values.cashier_employee_ids = [[6, 0, [employees.Cashier]]];
                    values.manager_employee_ids = [[6, 0, [employees.Manager, adminId]]];
                } else if (fields.basic_employee_ids) {
                    ctx.info('Older pos_hr: Supervised, Restrictive and Cashier go to basic, Manager and admin to advanced.');
                    values.basic_employee_ids = [[6, 0, [employees.Supervised, employees.Restrictive, employees.Cashier]]];
                    values.advanced_employee_ids = [[6, 0, [employees.Manager, adminId]]];
                } else {
                    ctx.skip('pos.config has no employee role fields.');
                }
                if (fields.module_pos_hr) {
                    values.module_pos_hr = true;
                }
                const configIds = await odoo.search('pos.config', [['company_id', '=', companyId]]);
                // pos_hr writes company-dependent manager fields one configuration at a time.
                for (const configId of configIds) {
                    await odoo.write('pos.config', [configId], values);
                }
                ctx.ok(`Employee roles set on ${await configNames(ctx, configIds)}.`);
            },
        },
    ];

    // ------------------------------------------------------------------
    // Public API
    // ------------------------------------------------------------------
    async function availability(odoo) {
        const names = [...new Set(RECIPES.flatMap((recipe) => [...recipe.modules, ...(recipe.anyModule || [])]))];
        const installed = await odoo.installedModules(names);
        return RECIPES.map((recipe) => {
            const missing = recipe.modules.filter((name) => !installed.has(name));
            if (recipe.anyModule && !recipe.anyModule.some((name) => installed.has(name))) {
                missing.push(recipe.anyModule.join(' or '));
            }
            return {
                id: recipe.id,
                group: recipe.group,
                label: recipe.label,
                description: recipe.description || '',
                modules: recipe.modules,
                available: missing.length === 0,
                missing,
            };
        });
    }

    function recipeList() {
        return RECIPES.map((recipe) => ({
            id: recipe.id,
            group: recipe.group,
            label: recipe.label,
            description: recipe.description || '',
            modules: recipe.modules,
            available: false,
            missing: [],
        }));
    }

    async function inspect() {
        const check = await guard();
        const result = { ok: check.ok, reason: check.reason || null, session: null, recipes: recipeList() };
        if (check.session) {
            const session = check.session;
            result.session = {
                db: session.db,
                version: session.server_version,
                user: session.name || session.username,
                company: currentCompanyName(session),
                company_id: currentCompanyId(session),
                is_admin: Boolean(session.is_admin || session.is_system),
            };
        }
        if (check.ok) {
            result.recipes = await availability(check.odoo);
        }
        return result;
    }

    async function run(recipeIds, options = {}) {
        const logs = [];
        const log = (level) => (message) => logs.push({ level, message });
        const check = await guard();
        if (!check.ok) {
            log('error')(check.reason);
            return logs;
        }
        const { odoo } = check;
        const opts = { ...DEFAULT_OPTS, ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== '' && value != null)) };
        const ctx = {
            odoo,
            opts,
            info: log('info'),
            ok: log('success'),
            warn: log('warn'),
            skip: (message) => log('warn')(`Skipped: ${message}`),
        };
        const wanted = new Set(recipeIds || []);
        const states = new Map((await availability(odoo)).map((state) => [state.id, state]));
        for (const recipe of RECIPES.filter((item) => wanted.has(item.id))) {
            log('header')(recipe.label);
            const state = states.get(recipe.id);
            if (!state.available) {
                ctx.skip(`missing module(s): ${state.missing.join(', ')}.`);
                continue;
            }
            try {
                await recipe.run(ctx);
            } catch (error) {
                log('error')(`Failed: ${error.message}`);
            }
        }
        return logs;
    }

    globalThis.__odooDemoLoader = { inspect, run, version: 1 };
})();
