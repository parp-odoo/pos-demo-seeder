// LoadContext: what a recipe works with during a run. It holds the Odoo
// client, the popup options, the log lines and the generic ORM helpers.

export const XMLIDS = {
    demoShopConfigs: [
        'point_of_sale.pos_config_main',
        'point_of_sale.pos_config_clothes',
        'point_of_sale.pos_config_bakery',
    ],
    restaurantConfigs: [
        'pos_restaurant.pos_config_main_restaurant',
        'pos_restaurant.pos_config_main_bar',
    ],
    prepCategories: [
        'pos_restaurant.food',
        'pos_restaurant.drinks',
        'pos_restaurant.pos_category_cocktails',
        'pos_restaurant.pos_category_soft_drinks',
    ],
};

// pos_enterprise (master) or pos_preparation_display (older versions).
export const PREP_DISPLAY_MODELS = ['pos.prep.display', 'pos_preparation_display.display'];

export class LoadContext {
    /**
     * @param {object} params
     * @param {import('./rpc.js').OdooClient} params.odoo
     * @param {object} params.opts popup settings, with defaults applied
     * @param {Set<string>} [params.installed] installed module names
     * @param {{level: string, message: string}[]} [params.logs] shared log lines
     */
    constructor({ odoo, opts, installed = new Set(), logs = [] }) {
        this.odoo = odoo;
        this.opts = opts;
        this.installed = installed;
        this.logs = logs;
    }

    /** Same run (options, logs), bound to another company. */
    withCompany(companyId) {
        return new LoadContext({
            odoo: this.odoo.withCompany(companyId),
            opts: this.opts,
            installed: this.installed,
            logs: this.logs,
        });
    }

    // ---- logging ----

    log(level, message) {
        this.logs.push({ level, message });
    }

    header(message) {
        this.log('header', message);
    }

    info(message) {
        this.log('info', message);
    }

    ok(message) {
        this.log('success', message);
    }

    warn(message) {
        this.log('warn', message);
    }

    error(message) {
        this.log('error', message);
    }

    skip(message) {
        this.log('warn', `Skipped: ${message}`);
    }

    // ---- configs ----

    /** The configs the addon targets, by XML id; missing ones are logged and skipped. */
    async configsFor(xmlids) {
        const ids = await this.odoo.refs(xmlids);
        if (ids.length < xmlids.length) {
            this.warn(`${xmlids.length - ids.length} of ${xmlids.join(', ')} not found, skipped.`);
        }
        return ids;
    }

    async findConfigs(name) {
        return this.odoo.search('pos.config', [['name', '=', name], ['company_id', '=', this.odoo.companyId]]);
    }

    async findConfig(name) {
        const [id] = await this.findConfigs(name);
        return id || false;
    }

    async configNames(ids) {
        if (!ids.length) return '(none)';
        const rows = await this.odoo.read('pos.config', ids, ['name']);
        return rows.map((row) => row.name).join(', ');
    }

    // ---- records ----

    /** Find a record by XML id first, then by domain (archived records included). */
    async findRecord(model, xmlid, domain) {
        if (xmlid) {
            const id = await this.odoo.ref(xmlid);
            if (id) return id;
        }
        const ids = await this.odoo.search(model, domain, { limit: 1, context: { active_test: false } });
        return ids[0] || false;
    }

    /** Write the record when id is set, create it otherwise. Returns the id. */
    async upsert(model, id, values, label) {
        if (id) {
            await this.odoo.write(model, [id], values);
            this.info(`Updated ${label} (id ${id}).`);
            return id;
        }
        const newId = await this.odoo.create(model, values);
        this.ok(`Created ${label} (id ${newId}).`);
        return newId;
    }

    /** Keep the values whose field exists on model; log a skip for the others. */
    async knownValues(model, values) {
        const fields = await this.odoo.fields(model);
        const known = {};
        for (const [field, value] of Object.entries(values)) {
            if (fields[field]) {
                known[field] = value;
            } else {
                this.skip(`${model}.${field} does not exist in this version.`);
            }
        }
        return known;
    }

    async writeIfFields(model, ids, values) {
        const known = await this.knownValues(model, values);
        if (Object.keys(known).length) {
            await this.odoo.write(model, ids, known);
        }
        return known;
    }

    async prepDisplayModel() {
        for (const model of PREP_DISPLAY_MODELS) {
            if (await this.odoo.hasModel(model)) return model;
        }
        return null;
    }
}
