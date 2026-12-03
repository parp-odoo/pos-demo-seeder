// The Indian demo company (base.demo_company_in), created by the l10n_in
// demo data when l10n_in_pos is installed on a demo database.

export const IN_CONFIGS = ['IN Furniture Shop', 'IN Restaurant', 'IN Kiosk'];

export class IndianCompany {
    /**
     * A context bound to base.demo_company_in, or null (with a skip line) when
     * the company does not exist.
     * @param {import('./context.js').LoadContext} ctx
     */
    static async open(ctx) {
        const companyId = await ctx.odoo.ref('base.demo_company_in');
        if (!companyId) {
            ctx.skip('base.demo_company_in not found: the l10n_in demo data is not loaded.');
            return null;
        }
        return new IndianCompany(ctx.withCompany(companyId));
    }

    constructor(ctx) {
        this.ctx = ctx;
    }

    get odoo() {
        return this.ctx.odoo;
    }

    /**
     * Find the config by name, or build it with Odoo's public onboarding
     * scenario (the loaders behind the POS dashboard buttons) and rename it.
     * Returns { id, created }.
     */
    async getOrCreateScenarioConfig(name, scenario, createdName) {
        const { ctx, odoo } = this;
        const existing = await ctx.findConfig(name);
        if (existing) {
            ctx.info(`POS "${name}" already exists (id ${existing}).`);
            return { id: existing, created: false };
        }
        ctx.step(`Creating POS "${name}" (Odoo onboarding scenario)…`);
        const result = await this.runScenario(scenario);
        if (result === null) return { id: false, created: false };
        let id = result && result.config_id;
        if (!id) {
            [id] = await odoo.search('pos.config', [['name', '=', createdName], ['company_id', '=', odoo.companyId]], {
                limit: 1, order: 'id desc',
            });
        }
        if (!id) {
            ctx.warn(`${scenario} did not create a configuration.`);
            return { id: false, created: false };
        }
        await odoo.write('pos.config', [id], { name });
        odoo._caches.names.set(id, name);
        ctx.ok(`Created POS "${name}" with ${scenario} (id ${id}).`);
        return { id, created: true };
    }

    /**
     * Call the onboarding scenario; null when it fails. Some demo hooks only
     * work for the main company: pos_restaurant_appointment rewrites the main
     * Restaurant config, which fails when it has an open session. So the
     * restaurant scenario goes without demo data first when that module is
     * installed (config, floors and categories are still created; the shared
     * demo products exist), and any failed call (rolled back) is retried the
     * other way.
     */
    async runScenario(scenario) {
        const { ctx, odoo } = this;
        let withoutDemoFirst = false;
        if (scenario === 'load_onboarding_restaurant_scenario') {
            const states = await odoo.moduleStates(['pos_restaurant_appointment']);
            withoutDemoFirst = states.get('pos_restaurant_appointment') === 'installed';
        }
        const attempts = withoutDemoFirst ? [{ with_demo_data: false }, {}] : [{}, { with_demo_data: false }];
        let firstError = null;
        for (const kwargs of attempts) {
            try {
                return await odoo.call('pos.config', scenario, [], kwargs);
            } catch (error) {
                firstError = firstError || error;
                // 17.0 has no onboarding scenarios; 18.0 and the kiosk take no with_demo_data.
                if (Object.keys(kwargs).length === 0 && !withoutDemoFirst) {
                    ctx.warn(`${scenario} failed (${error.message}); retrying without demo data.`);
                }
            }
        }
        ctx.error(`${scenario} failed: ${firstError.message}`);
        return null;
    }

    async upsertPrepDisplay(configIds) {
        const { ctx, odoo } = this;
        const model = await ctx.prepDisplayModel();
        if (!model) {
            ctx.skip('No preparation display model in this database; no IN preparation display.');
            return;
        }
        const name = 'IN Preparation Display';
        const [displayId] = await odoo.search(model, [['name', '=', name], ['company_id', '=', odoo.companyId]], { limit: 1 });
        const values = { pos_config_ids: [[6, 0, configIds]] };
        await ctx.upsert(model, displayId, displayId ? values : { name, company_id: odoo.companyId, ...values },
            `preparation display "${name}"`);
    }

    /**
     * Create or update a payment terminal method and link it to the IN configs.
     * provider goes to payment_provider (saas-19.4+) or use_payment_terminal.
     */
    async upsertTerminal(name, provider, values) {
        const { ctx, odoo } = this;
        const configIds = await odoo.search('pos.config', [['name', 'in', IN_CONFIGS], ['company_id', '=', odoo.companyId]]);
        if (!configIds.length) {
            ctx.skip('No IN configuration: load "IN Company shops" first.');
            return;
        }
        const [journalId] = await odoo.search('account.journal', [
            ['type', '=', 'bank'], ['currency_id', '=', false], ['company_id', '=', odoo.companyId],
        ], { limit: 1 });
        if (!journalId) {
            throw new Error('No bank journal in the IN company. Install the chart of accounts or create a bank journal.');
        }
        const providerField = await odoo.pickField('pos.payment.method', ['payment_provider', 'use_payment_terminal']);
        if (!providerField || !(await odoo.selectionHas('pos.payment.method', providerField, provider))) {
            ctx.skip(`pos.payment.method offers no "${provider}" terminal in this database.`);
            return;
        }
        const known = await ctx.knownValues('pos.payment.method', {
            name,
            company_id: odoo.companyId,
            journal_id: journalId,
            [providerField]: provider,
            ...values,
        });
        // type is computed from the journal until master, where it is a stored selection.
        if (await odoo.isStored('pos.payment.method', 'type')) {
            known.type = 'bank';
        }
        // payment_method_type exists from 18.0 on.
        if (await odoo.selectionHas('pos.payment.method', 'payment_method_type', 'terminal')) {
            known.payment_method_type = 'terminal';
        }
        const [existing] = await odoo.search('pos.payment.method', [
            ['name', '=', name], ['company_id', '=', odoo.companyId],
        ], { limit: 1 });
        const methodId = await ctx.upsert('pos.payment.method', existing, known, `payment method "${name}"`);
        await odoo.write('pos.config', configIds, { payment_method_ids: [[4, methodId]] });
        ctx.ok(`"${name}" linked to ${await ctx.configNames(configIds)}.`);
    }
}
