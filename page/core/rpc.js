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

/** Number of JSON-RPC calls made so far in this tab (for the timings in the log). */
export function rpcCount() {
    return rpcId;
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
        // Per run, shared by withCompany(): promises, so concurrent callers share one call.
        this._caches = caches || { fields: new Map(), models: new Map(), refs: new Map(), names: new Map() };
    }

    /** Same session, other company; caches are shared. */
    withCompany(companyId) {
        return new OdooClient(this.session, companyId, this._caches);
    }

    /** Forget fields, models and XML ids, after installing modules. */
    clearCaches() {
        this._caches.fields.clear();
        this._caches.models.clear();
        this._caches.refs.clear();
    }

    /** Cached promise for key in cache, computed once by compute(). */
    _cached(cache, key, compute) {
        if (!cache.has(key)) {
            const promise = compute();
            cache.set(key, promise);
            promise.catch(() => cache.delete(key));
        }
        return cache.get(key);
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

    fields(model) {
        return this._cached(this._caches.fields, model, () => this.call(model, 'fields_get', [], {
            attributes: ['type', 'relation', 'string', 'selection', 'store'],
        }));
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

    hasModel(model) {
        return this._cached(this._caches.models, model, async () => {
            const ids = await this.search('ir.model', [['model', '=', model]], { limit: 1 });
            return ids.length > 0;
        });
    }

    /** Resolve an XML id to a database id, or false if it is missing or deleted. */
    async ref(xmlid) {
        return (await this.resolve([xmlid])).get(xmlid);
    }

    /** Database ids of the XML ids that exist, in order. */
    async refs(xmlids) {
        const resolved = await this.resolve(xmlids);
        return xmlids.map((xmlid) => resolved.get(xmlid)).filter(Boolean);
    }

    /**
     * Map xmlid -> id or false. The XML ids not cached yet cost one
     * ir.model.data read plus one existence search per model, in parallel.
     */
    async resolve(xmlids) {
        const cache = this._caches.refs;
        const missing = [...new Set(xmlids)].filter((xmlid) => !cache.has(xmlid));
        if (missing.length) {
            const batch = this._resolveBatch(missing);
            for (const xmlid of missing) {
                cache.set(xmlid, batch.then((found) => found.get(xmlid) || false));
            }
            batch.catch(() => missing.forEach((xmlid) => cache.delete(xmlid)));
        }
        const ids = await Promise.all(xmlids.map((xmlid) => cache.get(xmlid)));
        return new Map(xmlids.map((xmlid, index) => [xmlid, ids[index]]));
    }

    async _resolveBatch(xmlids) {
        const pairs = xmlids.map((xmlid) => xmlid.split('.'));
        const rows = await this.searchRead('ir.model.data', [
            ['module', 'in', [...new Set(pairs.map(([module]) => module))]],
            ['name', 'in', [...new Set(pairs.map(([, name]) => name))]],
        ], ['module', 'name', 'model', 'res_id']);
        const wanted = new Set(xmlids);
        const byModel = new Map();
        for (const row of rows) {
            const xmlid = `${row.module}.${row.name}`;
            if (!wanted.has(xmlid) || !row.res_id) continue;
            if (!byModel.has(row.model)) byModel.set(row.model, []);
            byModel.get(row.model).push([xmlid, row.res_id]);
        }
        const found = new Map();
        await Promise.all([...byModel].map(async ([model, entries]) => {
            let existing;
            try {
                // Also checks the model is loaded: a search on an unknown model fails.
                existing = new Set(await this.search(model, [['id', 'in', entries.map(([, id]) => id)]], {
                    context: { active_test: false },
                }));
            } catch {
                return;
            }
            for (const [xmlid, id] of entries) {
                if (existing.has(id)) found.set(xmlid, id);
            }
        }));
        return found;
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
        if (this._caches.paramMethod) {
            await this.call('ir.config_parameter', this._caches.paramMethod, [key, value]);
            return;
        }
        try {
            await this.call('ir.config_parameter', 'set_str', [key, value]);
            this._caches.paramMethod = 'set_str';
        } catch {
            await this.call('ir.config_parameter', 'set_param', [key, value]);
            this._caches.paramMethod = 'set_param';
        }
    }
}
