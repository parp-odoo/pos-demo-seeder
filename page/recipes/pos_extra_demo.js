// Records of the pos_extra_demo addon.
import { XMLIDS } from '../core/context.js';
import { Recipe } from '../core/recipe.js';
import { m2oId } from '../core/rpc.js';

export const group = 'pos_extra_demo';
export const title = 'Pos Demo'; // popup section header

class DemoUserPosGroup extends Recipe {
    static id = 'demo_user_pos_group';
    static label = 'Marc Demo is a POS user';
    static description = 'Adds base.user_demo to the POS User group.';
    static modules = ['point_of_sale'];

    async run() {
        const { ctx, odoo } = this;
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
    }
}

class ReceiptPrinter extends Recipe {
    static id = 'receipt_printer';
    static label = 'Receipt printer on the shops';
    static description = 'Epson ePOS receipt printer with cash drawer, linked to Furniture, Clothes and Bakery shops.';
    static modules = ['point_of_sale'];
    static optionalInstall = ['pos_epson_printer']; // Epson printers up to saas-18.4

    async run() {
        await this.printers.attachReceipt(await this.ctx.configsFor(XMLIDS.demoShopConfigs));
    }
}

class DemoOnlinePayment extends Recipe {
    static id = 'demo_online_payment';
    static label = 'Demo Online payment method';
    static description = 'Online payment method on the demo payment provider, linked to the shops.';
    static modules = ['point_of_sale', 'pos_online_payment', 'payment_demo'];

    async run() {
        await this.payments.attachDemoOnline(await this.ctx.configsFor(XMLIDS.demoShopConfigs));
    }
}

class FastPayment extends Recipe {
    static id = 'fast_payment';
    static label = 'Fast payment on Furniture Shop';
    static description = 'use_fast_payment with its Cash and Card methods.';
    static modules = ['point_of_sale'];

    async run() {
        const { ctx, odoo } = this;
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
    }
}

class CashCurrencies extends Recipe {
    static id = 'cash_currencies';
    static label = 'Multi-currency cash on Furniture Shop';
    static description = 'Cash methods accept the store currency, USD and EUR.';
    static modules = ['point_of_sale'];

    async run() {
        const { ctx, odoo } = this;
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
    }
}

export const recipes = [DemoUserPosGroup, ReceiptPrinter, DemoOnlinePayment, FastPayment, CashCurrencies];
