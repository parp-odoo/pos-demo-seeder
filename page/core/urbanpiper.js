// UrbanPiper store setup for the US stores and, automatically, the Indian store.
// Credentials come from the popup settings (the addons read them from .env).
// Two shapes:
//  - master: one pos.urbanpiper.store per config, holding the credentials;
//  - 18.0 to saas-19.4: the store lives on pos.config (module_pos_urban_piper,
//    urbanpiper_store_identifier, urbanpiper_delivery_provider_ids), the
//    credentials on res.company (saas-18.2+) or in system parameters (18.0).
import { isLocalUrl } from '../../allowlist.js';
import { IndianCompany } from './l10n_in.js';
import { m2oId } from './rpc.js';

export class UrbanPiper {
    /** @param {import('./context.js').LoadContext} ctx */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /**
     * Test-P Ahmedabad on IN Restaurant (Zomato, Swiggy). Runs on its own after
     * "IN Company shops" and "UrbanPiper stores (US)" once l10n_in_pos_urban_piper
     * is installed (auto-installed with l10n_in and pos_urban_piper); silent
     * otherwise, so loading either record in any order ends with the store.
     */
    static async configureIndiaStore(ctx) {
        // Not listed by any record, so not in ctx.installed: ask the database.
        const states = await ctx.odoo.moduleStates(['l10n_in_pos_urban_piper']);
        if (states.get('l10n_in_pos_urban_piper') !== 'installed') return;
        const { opts } = ctx;
        if (!opts.upInUsername || !opts.upInApiKey || !opts.upInStoreId) {
            ctx.info('UrbanPiper India credentials are empty: no Indian UrbanPiper store.');
            return;
        }
        const india = await IndianCompany.open(ctx);
        if (!india) return;
        const restaurant = await india.ctx.findConfig('IN Restaurant');
        if (!restaurant) {
            ctx.info('No "IN Restaurant" yet: the Indian UrbanPiper store comes with "IN Company shops".');
            return;
        }
        const providerIds = await india.odoo.refs([
            'pos_urban_piper.pos_delivery_provider_zomato',
            'pos_urban_piper.pos_delivery_provider_swiggy',
        ]);
        const urbanPiper = new UrbanPiper(india.ctx);
        await urbanPiper.setParams();
        await urbanPiper.configureStore(restaurant, {
            storeId: opts.upInStoreId,
            username: opts.upInUsername,
            apiKey: opts.upInApiKey,
            providerIds,
            name: 'Test-P Ahmedabad',
            city: 'Ahmedabad',
        });
    }

    /**
     * Keep UrbanPiper out of production mode and, on a local server only,
     * point web.base.url to the ngrok tunnel so UrbanPiper webhooks reach it.
     * A runbot build is reachable already: its web.base.url is never changed.
     */
    async setParams() {
        const { odoo, opts } = this.ctx;
        if (opts.ngrokUrl) {
            if (isLocalUrl(globalThis.location && globalThis.location.href)) {
                await odoo.setParam('web.base.url', opts.ngrokUrl);
                this.ctx.ok(`web.base.url = ${opts.ngrokUrl}`);
            } else {
                this.ctx.skip('the ngrok webhook URL is for a local server only; web.base.url left unchanged.');
            }
        }
        await odoo.setParam('pos_urban_piper.is_production_mode', 'False');
        this.ctx.info('pos_urban_piper.is_production_mode = False');
    }

    async existingProviderIds(odoo, storeId) {
        if (!storeId) return [];
        const [store] = await odoo.read('pos.urbanpiper.store', [storeId], ['aggregator_lines']);
        if (!store.aggregator_lines.length) return [];
        const lines = await odoo.read('urbanpiper.store.aggregator', store.aggregator_lines, ['delivery_provider_id']);
        return lines.map((line) => m2oId(line.delivery_provider_id));
    }

    /** Create or update the UrbanPiper store of configId, adding the missing delivery providers. */
    async configureStore(configId, { storeId, username, apiKey, providerIds, name, city }) {
        const { ctx } = this;
        if (!configId) {
            ctx.skip(`No POS configuration for UrbanPiper store "${name}".`);
            return;
        }
        if (!storeId || !username || !apiKey) {
            ctx.skip(`UrbanPiper store "${name}": store id, username or API key is empty in Credentials.`);
            return;
        }
        const [config] = await ctx.odoo.read('pos.config', [configId], ['company_id']);
        const companyCtx = ctx.withCompany(m2oId(config.company_id));
        if (await companyCtx.odoo.hasModel('pos.urbanpiper.store')) {
            await this.upsertStoreRecord(companyCtx, configId, { storeId, username, apiKey, providerIds, name, city });
        } else if (await companyCtx.odoo.hasField('pos.config', 'urbanpiper_store_identifier')) {
            await this.writeCredentials(companyCtx, username, apiKey);
            await this.writeConfigStore(companyCtx, configId, { storeId, providerIds, name });
        } else {
            ctx.skip('pos_urban_piper has neither pos.urbanpiper.store nor pos.config.urbanpiper_store_identifier.');
        }
    }

    /** master: the pos.urbanpiper.store record of the config. */
    async upsertStoreRecord(companyCtx, configId, { storeId, username, apiKey, providerIds, name, city }) {
        const { odoo } = companyCtx;
        const [config] = await odoo.read('pos.config', [configId], ['urbanpiper_store_id']);
        const recordId = m2oId(config.urbanpiper_store_id);
        const known = await this.existingProviderIds(odoo, recordId);
        const values = await companyCtx.knownValues('pos.urbanpiper.store', {
            config_id: configId,
            company_id: odoo.companyId,
            name,
            city,
            store_identifier: storeId,
            urbanpiper_username: username,
            urbanpiper_apikey: apiKey,
            is_webhook_register: true,
            use_test_mode: true,
        });
        values.aggregator_lines = providerIds
            .filter((id) => !known.includes(id))
            .map((id) => [0, 0, { delivery_provider_id: id }]);
        await companyCtx.upsert('pos.urbanpiper.store', recordId, values, `UrbanPiper store "${name}"`);
    }

    /** 18.0 to saas-19.4: credentials per company, or global system parameters on 18.0. */
    async writeCredentials(companyCtx, username, apiKey) {
        const { odoo } = companyCtx;
        if (await odoo.hasField('res.company', 'pos_urbanpiper_username')) {
            await odoo.write('res.company', [odoo.companyId], {
                pos_urbanpiper_username: username,
                pos_urbanpiper_apikey: apiKey,
            });
            companyCtx.info(`UrbanPiper credentials set on company ${odoo.companyId}.`);
        } else {
            await odoo.setParam('pos_urban_piper.urbanpiper_username', username);
            await odoo.setParam('pos_urban_piper.urbanpiper_apikey', apiKey);
            companyCtx.info('UrbanPiper credentials set in the system parameters.');
        }
    }

    /** 18.0 to saas-19.4: the store identifier and providers on the config itself. */
    async writeConfigStore(companyCtx, configId, { storeId, providerIds, name }) {
        const written = await companyCtx.writeIfFields('pos.config', [configId], {
            module_pos_urban_piper: true,
            urbanpiper_store_identifier: storeId,
            urbanpiper_delivery_provider_ids: providerIds.map((id) => [4, id]),
        });
        if (written.urbanpiper_store_identifier) {
            companyCtx.ok(`UrbanPiper store "${name}" (${storeId}) set on ${await companyCtx.configNames([configId])}.`);
        }
    }
}
