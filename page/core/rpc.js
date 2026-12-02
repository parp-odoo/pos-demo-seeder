// JSON-RPC client for the logged-in Odoo session of the tab.

let rpcId = 0;

export async function jsonrpc(url, params) {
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

/** create() and copy() return an id or a list of ids depending on the version. */
export function firstId(value) {
    return Array.isArray(value) ? value[0] : value;
}

/** Many2one values are read as [id, name]. */
export function m2oId(value) {
    return Array.isArray(value) ? value[0] : value || false;
}

export function currentCompanyId(session) {
    const companies = session.user_companies;
    if (companies && companies.current_company) {
        return m2oId(companies.current_company);
    }
    return m2oId(session.company_id);
}

export function currentCompanyName(session) {
    const companies = session.user_companies;
    const id = currentCompanyId(session);
    if (companies && companies.allowed_companies) {
        const company = companies.allowed_companies[id] || companies.allowed_companies[String(id)];
        if (company && company.name) return company.name;
    }
    return id ? `#${id}` : '?';
}

/** ORM calls through /web/dataset/call_kw, with allowed_company_ids = [companyId]. */
export class OdooClient {
    constructor(session, companyId = currentCompanyId(session), caches = null) {
        this.session = session;
        this.companyId = companyId;
        this.context = {
            ...(session.user_context || {}),
            allowed_company_ids: this.companyId ? [this.companyId] : [],
        };
        this._caches = caches || { fields: new Map(), models: new Map() };
    }

    /** Same session, other company; caches are shared. */
    withCompany(companyId) {
        return new OdooClient(this.session, companyId, this._caches);
    }

    /** Forget fields and models, after installing modules. */
    clearCaches() {
        this._caches.fields.clear();
        this._caches.models.clear();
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
        const cache = this._caches.fields;
        if (!cache.has(model)) {
            cache.set(model, await this.call(model, 'fields_get', [], {
                attributes: ['type', 'relation', 'string', 'selection', 'store'],
            }));
        }
        return cache.get(model);
    }

    async hasField(model, name) {
        return Boolean((await this.fields(model))[name]);
    }

    async pickField(model, names) {
        const fields = await this.fields(model);
        return names.find((name) => fields[name]) || null;
    }

    /** True when the selection field exists and offers value (selections can differ per installed module). */
    async selectionHas(model, name, value) {
        const field = (await this.fields(model))[name];
        return Boolean(field && (field.selection || []).some(([key]) => key === value));
    }

    /** True when the field exists and is stored (a computed field without store ignores writes). */
    async isStored(model, name) {
        const field = (await this.fields(model))[name];
        return Boolean(field && field.store !== false);
    }

    async hasModel(model) {
        const cache = this._caches.models;
        if (!cache.has(model)) {
            const ids = await this.search('ir.model', [['model', '=', model]], { limit: 1 });
            cache.set(model, ids.length > 0);
        }
        return cache.get(model);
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

    /** Map module name -> state, for the modules that exist in this database. */
    async moduleStates(names) {
        if (!names.length) return new Map();
        const rows = await this.searchRead('ir.module.module', [['name', 'in', names]], ['name', 'state']);
        return new Map(rows.map((row) => [row.name, row.state]));
    }

    async installModules(names) {
        const rows = await this.searchRead('ir.module.module', [['name', 'in', names]], ['name', 'state']);
        const ids = rows.filter((row) => row.state !== 'installed').map((row) => row.id);
        if (ids.length) {
            await this.call('ir.module.module', 'button_immediate_install', [ids]);
            this.clearCaches();
        }
    }

    /** ir.config_parameter: set_str (master) or set_param (older versions). */
    async setParam(key, value) {
        try {
            await this.call('ir.config_parameter', 'set_str', [key, value]);
        } catch {
            await this.call('ir.config_parameter', 'set_param', [key, value]);
        }
    }
}
