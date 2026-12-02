// Payment methods shared by several recipes.
import { firstId, m2oId } from './rpc.js';

export class Payments {
    /** @param {import('./context.js').LoadContext} ctx */
    constructor(ctx) {
        this.ctx = ctx;
    }

    /** Demo payment provider of companyId, copied from payment.payment_provider_demo if needed. */
    async demoProvider(companyId) {
        const { ctx } = this;
        const { odoo } = ctx;
        const providerId = await odoo.ref('payment.payment_provider_demo');
        if (!providerId) {
            return false;
        }
        const [provider] = await odoo.read('payment.provider', [providerId], ['company_id']);
        if (m2oId(provider.company_id) === companyId) {
            return providerId;
        }
        const [existing] = await odoo.search('payment.provider', [
            ['code', '=', 'demo'], ['company_id', '=', companyId],
        ], { limit: 1 });
        if (existing) {
            return existing;
        }
        const copyId = firstId(await odoo.call('payment.provider', 'copy', [[providerId]], {
            default: { company_id: companyId },
        }));
        ctx.ok(`Copied the demo payment provider into company ${companyId} (id ${copyId}).`);
        return copyId;
    }

    /**
     * Values that mark a payment method as online: is_online_payment up to
     * saas-19.4, type = 'online' (a stored selection) on master. Null if neither.
     */
    async onlineValues() {
        const { odoo } = this.ctx;
        if (await odoo.hasField('pos.payment.method', 'is_online_payment')) {
            return { is_online_payment: true };
        }
        if (await odoo.isStored('pos.payment.method', 'type')
            && await odoo.selectionHas('pos.payment.method', 'type', 'online')) {
            return { type: 'online' };
        }
        return null;
    }

    /** Link the "Demo Online" payment method (created if needed) to configIds, per company. */
    async attachDemoOnline(configIds) {
        const { ctx } = this;
        const { odoo } = ctx;
        const online = await this.onlineValues();
        if (!online) {
            ctx.skip('pos.payment.method has neither is_online_payment nor an online type.');
            return;
        }
        if (!configIds.length) {
            ctx.warn('No POS configuration found.');
            return;
        }
        const configs = await odoo.read('pos.config', configIds, ['company_id']);
        const companyIds = [...new Set(configs.map((config) => m2oId(config.company_id)))];
        for (const companyId of companyIds) {
            const ids = configs.filter((config) => m2oId(config.company_id) === companyId).map((config) => config.id);
            const onlineDomain = Object.entries(online).map(([field, value]) => [field, '=', value]);
            let [methodId] = await odoo.search('pos.payment.method', [
                ...onlineDomain,
                ['name', 'in', ['Online Payment', 'Demo Online']],
                ['company_id', '=', companyId],
            ], { limit: 1 });
            if (methodId) {
                ctx.info(`Payment method already exists (id ${methodId}).`);
            } else {
                const providerId = await this.demoProvider(companyId);
                if (!providerId) {
                    ctx.skip('payment.payment_provider_demo not found.');
                    continue;
                }
                methodId = await odoo.create('pos.payment.method', {
                    name: 'Demo Online',
                    company_id: companyId,
                    ...online,
                    online_payment_provider_ids: [[4, providerId]],
                });
                ctx.ok(`Created payment method "Demo Online" (id ${methodId}).`);
            }
            await odoo.write('pos.config', ids, { payment_method_ids: [[4, methodId]] });
            ctx.ok(`Payment method linked to ${await ctx.configNames(ids)}.`);
        }
    }
}
