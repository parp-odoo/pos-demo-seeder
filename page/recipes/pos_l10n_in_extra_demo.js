// Records of the pos_l10n_in_extra_demo addon. The modules in `install` are
// installed when the record is loaded.
import { IndianCompany } from '../core/l10n_in.js';
import { Payments } from '../core/payments.js';
import { Printers } from '../core/printers.js';
import { Recipe } from '../core/recipe.js';
import { UrbanPiper } from '../core/urbanpiper.js';

export const group = 'pos_l10n_in_extra_demo';
export const title = 'Indian Demo'; // popup section header

class IndianShops extends Recipe {
    static id = 'in_shops';
    static label = 'IN Company shops';
    static description = 'IN Furniture Shop, IN Restaurant and IN Kiosk in the Indian demo company, with printers, a preparation display and Demo Online; plus the UrbanPiper India store when UrbanPiper is installed.';
    static modules = [];
    static install = ['l10n_in_pos', 'pos_restaurant', 'pos_self_order'];
    static optionalInstall = ['pos_epson_printer']; // Epson printers up to saas-18.4

    async run() {
        const india = await IndianCompany.open(this.ctx);
        if (!india) return;
        const inCtx = india.ctx;
        const furniture = await india.getOrCreateScenarioConfig('IN Furniture Shop', 'load_onboarding_furniture_scenario', 'Furniture Shop');
        const restaurant = await india.getOrCreateScenarioConfig('IN Restaurant', 'load_onboarding_restaurant_scenario', 'Restaurant');
        const kiosk = await india.getOrCreateScenarioConfig('IN Kiosk', 'load_onboarding_kiosk_scenario', 'Kiosk');
        if (restaurant.id) {
            await inCtx.writeIfFields('pos.config', [restaurant.id], {
                self_ordering_mode: 'mobile',
                self_ordering_pay_after: 'each',
            });
        }
        if (kiosk.created) {
            // The addon starts the kiosk without payment methods; Demo Online and terminals are linked later.
            await inCtx.writeIfFields('pos.config', [kiosk.id], {
                self_ordering_mode: 'kiosk',
                payment_method_ids: [[5, 0, 0]],
            });
        }
        const configIds = [furniture.id, restaurant.id, kiosk.id].filter(Boolean);
        const prepIds = [restaurant.id, kiosk.id].filter(Boolean);
        if (prepIds.length) {
            await india.upsertPrepDisplay(prepIds);
        }
        const printers = new Printers(inCtx);
        await printers.attachPreparation(prepIds);
        await printers.attachReceipt(configIds);
        if (this.ctx.installed.has('pos_online_payment') && this.ctx.installed.has('payment_demo')) {
            await new Payments(inCtx).attachDemoOnline(configIds);
        } else {
            this.ctx.skip('Demo Online needs pos_online_payment and payment_demo.');
        }
        await UrbanPiper.configureIndiaStore(this.ctx);
    }
}

class RazorpayTerminal extends Recipe {
    static id = 'in_razorpay';
    static label = 'Demo Razorpay terminal';
    static description = 'Razorpay terminal in test mode on the IN configs. Needs the Razorpay credentials.';
    static modules = [];
    static install = ['l10n_in_pos', 'pos_razorpay'];
    static settings = ['razorpayUsername', 'razorpayTid', 'razorpayApiKey'];

    async run() {
        const india = await IndianCompany.open(this.ctx);
        if (!india) return;
        const { opts } = this;
        await india.upsertTerminal('Demo Razorpay', 'razorpay', {
            razorpay_username: opts.razorpayUsername,
            razorpay_tid: opts.razorpayTid,
            razorpay_api_key: opts.razorpayApiKey,
            razorpay_test_mode: true,
            razorpay_allowed_payment_modes: 'all',
        });
    }
}

class PineLabsTerminal extends Recipe {
    static id = 'in_pine_labs';
    static label = 'Demo Pine Labs terminal';
    static description = 'Pine Labs terminal in test mode on the IN configs. Needs the Pine Labs credentials.';
    static modules = [];
    static install = ['l10n_in_pos', 'pos_pine_labs'];
    static settings = ['pineLabsMerchant', 'pineLabsStore', 'pineLabsClient', 'pineLabsSecurityToken'];

    async run() {
        const india = await IndianCompany.open(this.ctx);
        if (!india) return;
        const { opts } = this;
        await india.upsertTerminal('Demo Pine Labs', 'pine_labs', {
            pine_labs_merchant: opts.pineLabsMerchant,
            pine_labs_store: opts.pineLabsStore,
            pine_labs_client: opts.pineLabsClient,
            pine_labs_security_token: opts.pineLabsSecurityToken,
            pine_labs_allowed_payment_mode: 'all',
            pine_labs_test_mode: true,
        });
    }
}

export const recipes = [IndianShops, RazorpayTerminal, PineLabsTerminal];
