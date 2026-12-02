// Records of the pos_restaurant_extra_demo addon.
import { PREP_DISPLAY_MODELS, XMLIDS } from '../core/context.js';
import { Recipe } from '../core/recipe.js';

export const group = 'pos_restaurant_extra_demo';
export const title = 'Restaurant Demo'; // popup section header

class PreparationPrinter extends Recipe {
    static id = 'prep_printer';
    static label = 'Preparation printer on Restaurant and Bar';
    static description = 'Food, drinks, cocktails and soft drinks; the receipt printer is linked too, as the addon does.';
    static modules = ['pos_restaurant'];
    static optionalInstall = ['pos_epson_printer']; // Epson printers up to saas-18.4

    async run() {
        const configIds = await this.ctx.configsFor(XMLIDS.restaurantConfigs);
        await this.printers.attachReceipt(configIds);
        await this.printers.attachPreparation(configIds);
    }
}

class RestaurantSelfOrder extends Recipe {
    static id = 'restaurant_self_order';
    static label = 'Mobile self-ordering on Restaurant';
    static description = 'self_ordering_mode = mobile, self_ordering_pay_after = each.';
    static modules = ['pos_restaurant', 'pos_self_order'];

    async run() {
        const { ctx } = this;
        const restaurantId = await this.odoo.ref('pos_restaurant.pos_config_main_restaurant');
        if (!restaurantId) {
            ctx.skip('pos_restaurant.pos_config_main_restaurant not found.');
            return;
        }
        const written = await ctx.writeIfFields('pos.config', [restaurantId], {
            self_ordering_mode: 'mobile',
            self_ordering_pay_after: 'each',
        });
        if (Object.keys(written).length) {
            ctx.ok('Restaurant self-ordering set to mobile, pay after each order.');
        }
    }
}

class PreparationDisplays extends Recipe {
    static id = 'prep_displays';
    static label = 'Preparation displays for Restaurant, Bar and Kiosk';
    static description = 'Every display of the company shows these configs and all categories; one is created if none exists.';
    static modules = ['pos_restaurant'];
    static anyModule = ['pos_enterprise', 'pos_preparation_display'];

    async run() {
        const { ctx, odoo } = this;
        const model = await ctx.prepDisplayModel();
        if (!model) {
            ctx.skip(`Neither ${PREP_DISPLAY_MODELS.join(' nor ')} exists.`);
            return;
        }
        const configIds = [...new Set([
            ...(await ctx.configsFor(XMLIDS.restaurantConfigs)),
            ...(await ctx.findConfigs('Kiosk')),
        ])];
        const values = { pos_config_ids: [[6, 0, configIds]] };
        if (await odoo.hasField(model, 'category_ids')) {
            values.category_ids = [[5, 0, 0]];
        }
        const displayIds = await odoo.search(model, [['company_id', '=', odoo.companyId]]);
        if (displayIds.length) {
            await odoo.write(model, displayIds, values);
            ctx.info(`Updated ${displayIds.length} preparation display(s).`);
        } else {
            const id = await odoo.create(model, { name: 'Preparation Display', company_id: odoo.companyId, ...values });
            ctx.ok(`Created preparation display (id ${id}).`);
        }
        ctx.ok(`Displays show ${await ctx.configNames(configIds)}.`);
    }
}

class KioskPrinters extends Recipe {
    static id = 'kiosk_printers';
    static label = 'Printers on Kiosk';
    static description = 'Link the receipt and preparation printers to the "Kiosk" config.';
    static modules = ['pos_self_order', 'pos_restaurant'];
    static optionalInstall = ['pos_epson_printer']; // Epson printers up to saas-18.4

    async run() {
        const kioskIds = await this.ctx.findConfigs('Kiosk');
        if (!kioskIds.length) {
            this.ctx.skip('No "Kiosk" POS configuration in the current company.');
            return;
        }
        await this.printers.attachReceipt(kioskIds);
        await this.printers.attachPreparation(kioskIds);
    }
}

export const recipes = [PreparationPrinter, RestaurantSelfOrder, PreparationDisplays, KioskPrinters];
