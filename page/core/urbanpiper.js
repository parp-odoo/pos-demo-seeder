// UrbanPiper store setup shared by pos_up_extra_demo and pos_up_in_extra_demo.
// Credentials come from the popup settings (the addons read them from .env).
import { isLocalUrl } from '../../allowlist.js';
import { m2oId } from './rpc.js';

export class UrbanPiper {
    /** @param {import('./context.js').LoadContext} ctx */
    constructor(ctx) {
        this.ctx = ctx;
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
        const [config] = await ctx.odoo.read('pos.config', [configId], ['company_id', 'urbanpiper_store_id']);
        const companyId = m2oId(config.company_id);
        const companyCtx = ctx.withCompany(companyId);
        const recordId = m2oId(config.urbanpiper_store_id);
        const known = await this.existingProviderIds(companyCtx.odoo, recordId);
        await companyCtx.upsert('pos.urbanpiper.store', recordId, {
            config_id: configId,
            company_id: companyId,
            name,
            city,
            store_identifier: storeId,
            urbanpiper_username: username,
            urbanpiper_apikey: apiKey,
            is_webhook_register: true,
            use_test_mode: true,
            aggregator_lines: providerIds
                .filter((id) => !known.includes(id))
                .map((id) => [0, 0, { delivery_provider_id: id }]),
        }, `UrbanPiper store "${name}"`);
    }
}
