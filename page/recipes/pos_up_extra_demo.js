// Records of the pos_up_extra_demo addon (UrbanPiper, US stores).
import { Recipe } from '../core/recipe.js';
import { UrbanPiper } from '../core/urbanpiper.js';

export const group = 'pos_up_extra_demo';
export const title = 'UrbanPiper Demo'; // popup section header

class UrbanPiperUsStores extends Recipe {
    static id = 'up_us_stores';
    static label = 'UrbanPiper stores (US)';
    static description = 'Test-P Restaurant on Restaurant (Uber Eats, DoorDash, Just Eat) and Test-P Store on Furniture Shop (Uber Eats, DoorDash), test mode. Needs the UrbanPiper US credentials. With the Indian shops, also Test-P Ahmedabad on IN Restaurant.';
    static modules = ['pos_restaurant'];
    static install = ['pos_urban_piper'];
    static settings = ['upUsUsername', 'upUsApiKey'];

    async run() {
        const { odoo, opts } = this;
        const urbanPiper = new UrbanPiper(this.ctx);
        const providerIds = await odoo.refs([
            'pos_urban_piper.pos_delivery_provider_ubereats',
            'pos_urban_piper.pos_delivery_provider_doordash',
            'pos_urban_piper.pos_delivery_provider_justeat',
        ]);
        await urbanPiper.setParams();
        const credentials = { username: opts.upUsUsername, apiKey: opts.upUsApiKey, city: 'San Francisco' };
        await urbanPiper.configureStore(await odoo.ref('pos_restaurant.pos_config_main_restaurant'), {
            ...credentials,
            storeId: opts.upUsStorePrimary,
            providerIds,
            name: 'Test-P Restaurant',
        });
        await urbanPiper.configureStore(await odoo.ref('point_of_sale.pos_config_main'), {
            ...credentials,
            storeId: opts.upUsStoreSecondary,
            providerIds: providerIds.slice(0, -1),
            name: 'Test-P Store',
        });
        await UrbanPiper.configureIndiaStore(this.ctx);
    }
}

export const recipes = [UrbanPiperUsStores];
