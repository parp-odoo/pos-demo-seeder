// Records of the pos_up_in_extra_demo addon (UrbanPiper, Indian store).
import { IndianCompany } from '../core/l10n_in.js';
import { Recipe } from '../core/recipe.js';
import { UrbanPiper } from '../core/urbanpiper.js';

export const group = 'pos_up_in_extra_demo';
export const title = 'Indian UP Demo'; // popup section header

class UrbanPiperIndiaStore extends Recipe {
    static id = 'up_in_store';
    static label = 'UrbanPiper store (India)';
    static description = 'Test-P Ahmedabad on IN Restaurant (Zomato, Swiggy), test mode. Needs "IN Company shops" and the UrbanPiper India credentials.';
    static modules = [];
    static install = ['l10n_in_pos', 'pos_urban_piper', 'l10n_in_pos_urban_piper'];
    static settings = ['upInUsername', 'upInApiKey', 'upInStoreId'];

    async run() {
        const india = await IndianCompany.open(this.ctx);
        if (!india) return;
        const restaurant = await india.ctx.findConfig('IN Restaurant');
        if (!restaurant) {
            this.ctx.skip('No "IN Restaurant": load "IN Company shops" first.');
            return;
        }
        const providerIds = await india.odoo.refs([
            'pos_urban_piper.pos_delivery_provider_zomato',
            'pos_urban_piper.pos_delivery_provider_swiggy',
        ]);
        const urbanPiper = new UrbanPiper(india.ctx);
        await urbanPiper.setParams();
        await urbanPiper.configureStore(restaurant, {
            storeId: this.opts.upInStoreId,
            username: this.opts.upInUsername,
            apiKey: this.opts.upInApiKey,
            providerIds,
            name: 'Test-P Ahmedabad',
            city: 'Ahmedabad',
        });
    }
}

export const recipes = [UrbanPiperIndiaStore];
