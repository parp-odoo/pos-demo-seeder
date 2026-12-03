// Records of the pos_hr_extra_demo addon.
import { Recipe } from '../core/recipe.js';
import { m2oId } from '../core/rpc.js';

export const group = 'pos_hr_extra_demo';
export const title = 'HR Demo'; // popup section header

const ROLES = ['Supervised', 'Restrictive', 'Cashier', 'Manager'];

class EmployeesByRole extends Recipe {
    static id = 'hr_employees';
    static label = 'Employees by POS role';
    static description = 'Supervised, Restrictive, Cashier and Manager (barcode POS<NAME>); admin is also a manager.';
    static modules = ['pos_hr'];

    /** Find each role employee by XML id, barcode or name; update or create it (the four in parallel). */
    async upsertEmployees(companyId) {
        const { ctx } = this;
        const ids = await Promise.all(ROLES.map(async (name) => {
            const barcode = `POS${name.toUpperCase()}`;
            let id = await ctx.findRecord('hr.employee', `pos_hr_extra_demo.employee_${name.toLowerCase()}`,
                [['barcode', '=', barcode]]);
            if (!id) {
                id = await ctx.findRecord('hr.employee', null, [['name', '=', name], ['company_id', '=', companyId]]);
            }
            return ctx.upsert('hr.employee', id, { name, company_id: companyId, barcode }, `employee "${name}"`);
        }));
        return Object.fromEntries(ROLES.map((name, index) => [name, ids[index]]));
    }

    /** Role fields: 19.0+ supervised/restrictive/cashier/manager, 18.0 basic/advanced. */
    async roleValues(employees, adminId) {
        const { ctx } = this;
        const fields = await this.odoo.fields('pos.config');
        const values = {};
        if (fields.supervised_employee_ids) {
            values.supervised_employee_ids = [[6, 0, [employees.Supervised]]];
            values.restrictive_employee_ids = [[6, 0, [employees.Restrictive]]];
            values.cashier_employee_ids = [[6, 0, [employees.Cashier]]];
            values.manager_employee_ids = [[6, 0, [employees.Manager, adminId]]];
        } else if (fields.basic_employee_ids) {
            ctx.info('Older pos_hr: Supervised, Restrictive and Cashier go to basic, Manager and admin to advanced.');
            values.basic_employee_ids = [[6, 0, [employees.Supervised, employees.Restrictive, employees.Cashier]]];
            values.advanced_employee_ids = [[6, 0, [employees.Manager, adminId]]];
        } else {
            ctx.skip('pos.config has no employee role fields.');
        }
        if (fields.module_pos_hr) {
            values.module_pos_hr = true;
        }
        return values;
    }

    async run() {
        const { ctx, odoo } = this;
        const adminId = await odoo.ref('hr.employee_admin');
        if (!adminId) {
            ctx.skip('hr.employee_admin not found.');
            return;
        }
        const [admin] = await odoo.read('hr.employee', [adminId], ['company_id']);
        const companyId = m2oId(admin.company_id);
        const employees = await this.upsertEmployees(companyId);
        const values = await this.roleValues(employees, adminId);
        const configIds = await odoo.search('pos.config', [['company_id', '=', companyId]]);
        // pos_hr writes company-dependent manager fields one configuration at a time.
        for (const configId of configIds) {
            await odoo.write('pos.config', [configId], values);
        }
        ctx.ok(`Employee roles set on ${await ctx.configNames(configIds)}.`);
    }
}

export const recipes = [EmployeesByRole];
