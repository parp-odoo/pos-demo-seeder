// Receipt and preparation printers, with the field names of each version:
// pos.printer.printer_ip or epson_printer_ip, use_type, use_cashdrawer;
// pos.config.receipt_printer_ids (18.0: epson_printer_ip on the config);
// preparation_printer_ids + use_order_printer, or printer_ids + is_order_printer.
import { XMLIDS } from './context.js';

export class Printers {
    /** @param {import('./context.js').LoadContext} ctx */
    constructor(ctx) {
        this.ctx = ctx;
    }

    async upsertPrinter({ xmlid, name, useType, cashdrawer, categoryIds }) {
        const { ctx } = this;
        const { odoo, opts } = ctx;
        const model = 'pos.printer';
        const fields = await odoo.fields(model);
        const values = { name };
        if (fields.printer_type) {
            values.printer_type = 'epson_epos';
        } else {
            ctx.skip('pos.printer.printer_type does not exist in this version.');
        }
        const ipField = await odoo.pickField(model, ['printer_ip', 'epson_printer_ip']);
        if (ipField) {
            values[ipField] = opts.printerIp;
        } else {
            ctx.skip('pos.printer has neither printer_ip nor epson_printer_ip; printer IP not set.');
        }
        if (fields.use_type) {
            values.use_type = useType;
        } else if (useType === 'receipt') {
            ctx.skip('pos.printer.use_type does not exist in this version.');
        }
        if (cashdrawer) {
            if (fields.use_cashdrawer) {
                values.use_cashdrawer = true;
            } else {
                ctx.skip('pos.printer.use_cashdrawer does not exist in this version.');
            }
        }
        if (categoryIds) {
            values.product_categories_ids = [[6, 0, categoryIds]];
        }
        const domain = [['name', '=', name]];
        if (fields.company_id) {
            domain.push(['company_id', 'in', [odoo.companyId, false]]);
        }
        const id = await ctx.findRecord(model, xmlid, domain);
        return ctx.upsert(model, id, values, `printer "${name}"`);
    }

    /** Create or update the receipt printer and link it to configIds. */
    async attachReceipt(configIds) {
        const { ctx } = this;
        const { odoo, opts } = ctx;
        if (!configIds.length) {
            ctx.warn('No POS configuration to link the receipt printer to.');
            return;
        }
        const configFields = await odoo.fields('pos.config');
        if (configFields.receipt_printer_ids) {
            const printerId = await this.upsertPrinter({
                xmlid: 'pos_extra_demo.receipt_printer_001',
                name: opts.receiptPrinterName,
                useType: 'receipt',
                cashdrawer: true,
            });
            await odoo.write('pos.config', configIds, { receipt_printer_ids: [[4, printerId]] });
            ctx.ok(`Receipt printer linked to ${await ctx.configNames(configIds)}.`);
        } else if (configFields.epson_printer_ip) {
            const values = { epson_printer_ip: opts.printerIp };
            if (configFields.other_devices) values.other_devices = true;
            await odoo.write('pos.config', configIds, values);
            ctx.ok(`pos.config has no receipt_printer_ids; set epson_printer_ip = ${opts.printerIp} on ${await ctx.configNames(configIds)}.`);
        } else {
            ctx.skip('pos.config has neither receipt_printer_ids nor epson_printer_ip; receipt printer skipped.');
        }
    }

    /** Create or update the preparation printer and link it to configIds. */
    async attachPreparation(configIds) {
        const { ctx } = this;
        const { odoo, opts } = ctx;
        if (!configIds.length) {
            ctx.warn('No POS configuration to link the preparation printer to.');
            return;
        }
        const categoryIds = await odoo.refs(XMLIDS.prepCategories);
        if (categoryIds.length < XMLIDS.prepCategories.length) {
            ctx.warn(`Only ${categoryIds.length} of ${XMLIDS.prepCategories.length} restaurant categories found.`);
        }
        const configFields = await odoo.fields('pos.config');
        const [linkField, flagField] = configFields.preparation_printer_ids
            ? ['preparation_printer_ids', 'use_order_printer']
            : ['printer_ids', 'is_order_printer'];
        if (!configFields[linkField]) {
            ctx.skip('pos.config has neither preparation_printer_ids nor printer_ids; preparation printer skipped.');
            return;
        }
        const printerId = await this.upsertPrinter({
            xmlid: 'pos_restaurant_extra_demo.prep_printer_001',
            name: opts.prepPrinterName,
            useType: 'preparation',
            categoryIds,
        });
        const values = { [linkField]: [[4, printerId]] };
        if (configFields[flagField]) {
            values[flagField] = true;
        } else {
            ctx.skip(`pos.config.${flagField} does not exist in this version.`);
        }
        await odoo.write('pos.config', configIds, values);
        ctx.ok(`Preparation printer linked to ${await ctx.configNames(configIds)}.`);
    }
}
