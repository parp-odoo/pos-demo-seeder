// Base class of every record the popup can load. Subclass it in
// page/recipes/<addon>.js, set the static fields and implement run().
import { Payments } from './payments.js';
import { Printers } from './printers.js';

export class Recipe {
    /** Unique key, saved in the popup selection. */
    static id = '';
    static label = '';
    /** One line under the label in the popup. */
    static description = '';
    /** Modules that must already be installed. */
    static modules = [];
    /** Optional: at least one of these must be installed. */
    static anyModule = null;
    /** Modules installed when the record is loaded. */
    static install = [];
    /** Modules installed when the record is loaded, if this version has them (ignored otherwise). */
    static optionalInstall = [];
    /** Popup settings (data-setting keys) that must be filled in. */
    static settings = [];

    /** @param {import('./context.js').LoadContext} ctx */
    constructor(ctx) {
        this.ctx = ctx;
    }

    get odoo() {
        return this.ctx.odoo;
    }

    get opts() {
        return this.ctx.opts;
    }

    get printers() {
        return new Printers(this.ctx);
    }

    get payments() {
        return new Payments(this.ctx);
    }

    /** Find, then update or create: every record must be safe to load twice. */
    async run() {
        throw new Error(`${this.constructor.name}.run() is not implemented`);
    }
}
