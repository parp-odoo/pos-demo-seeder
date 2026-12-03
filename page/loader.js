// Odoo POS Demo Loader: page entry point. The popup imports this module into
// the isolated world of the tab (see popup/inject.js), so fetch() reuses the
// logged-in Odoo session.
import { LoadContext, PRELOAD_XMLIDS } from './core/context.js';
import { guard } from './core/guard.js';
import { Progress } from './core/progress.js';
import { currentCompanyId, currentCompanyName, rpcCount } from './core/rpc.js';
import { GROUPS } from './recipes/index.js';

const DEFAULT_OPTS = {
    printerIp: 'pos.stva.ovh/test-p',
    receiptPrinterName: 'Test-P Receipt',
    prepPrinterName: 'Test-P Preparation',
};

/** Elapsed time and RPC calls since a start point: "12.4 s, 38 calls". */
function since(start) {
    const seconds = ((performance.now() - start.time) / 1000).toFixed(1);
    const calls = rpcCount() - start.calls;
    return `${seconds} s, ${calls} call${calls === 1 ? '' : 's'}`;
}

function mark() {
    return { time: performance.now(), calls: rpcCount() };
}

const SETTING_LABELS = {
    razorpayUsername: 'Razorpay username',
    razorpayTid: 'Razorpay device serial (TID)',
    razorpayApiKey: 'Razorpay API key',
    pineLabsMerchant: 'Pine Labs merchant',
    pineLabsStore: 'Pine Labs store',
    pineLabsClient: 'Pine Labs client',
    pineLabsSecurityToken: 'Pine Labs security token',
    upUsUsername: 'UrbanPiper US username',
    upUsApiKey: 'UrbanPiper US API key',
    upInUsername: 'UrbanPiper India username',
    upInApiKey: 'UrbanPiper India API key',
    upInStoreId: 'UrbanPiper India store id',
};

/** [{ group, title, Recipe }] in popup order. */
const RECIPES = GROUPS.flatMap(({ group, title, recipes }) => recipes.map((Recipe) => ({ group, title, Recipe })));

function describe({ group, title, Recipe }) {
    return {
        id: Recipe.id,
        group,
        groupTitle: title,
        label: Recipe.label,
        description: Recipe.description,
        modules: Recipe.modules,
        settings: Recipe.settings,
        available: false,
        missing: [],
        toInstall: [],
    };
}

export class DemoLoader {
    /**
     * Returns { recipes, installed }. A module in `install` does not make a
     * record unavailable, as long as it exists in this database.
     */
    async availability(odoo) {
        const names = [...new Set(RECIPES.flatMap(({ Recipe }) => [
            ...Recipe.modules, ...(Recipe.anyModule || []), ...Recipe.install, ...Recipe.optionalInstall,
        ]))];
        const states = await odoo.moduleStates(names);
        const installed = new Set([...states].filter(([, state]) => state === 'installed').map(([name]) => name));
        const recipes = RECIPES.map((entry) => {
            const { Recipe } = entry;
            const missing = Recipe.modules.filter((name) => !installed.has(name));
            if (Recipe.anyModule && !Recipe.anyModule.some((name) => installed.has(name))) {
                missing.push(Recipe.anyModule.join(' or '));
            }
            const toInstall = Recipe.install.filter((name) => !installed.has(name));
            for (const name of toInstall) {
                if (!states.has(name) || states.get(name) === 'uninstallable') {
                    missing.push(`${name} (not in this database)`);
                }
            }
            for (const name of Recipe.optionalInstall) {
                if (states.has(name) && !['installed', 'uninstallable'].includes(states.get(name))) {
                    toInstall.push(name);
                }
            }
            return { ...describe(entry), available: missing.length === 0, missing, toInstall };
        });
        return { recipes, installed };
    }

    /** Session info and the records, with what is missing or will be installed. */
    async inspect() {
        const check = await guard();
        const result = { ok: check.ok, reason: check.reason || null, session: null, recipes: RECIPES.map(describe) };
        if (check.session) {
            const session = check.session;
            result.session = {
                db: session.db,
                version: session.server_version,
                user: session.name || session.username,
                company: currentCompanyName(session),
                company_id: currentCompanyId(session),
                is_admin: Boolean(session.is_admin || session.is_system),
            };
        }
        if (check.ok) {
            result.recipes = (await this.availability(check.odoo)).recipes;
        }
        return result;
    }

    /** Install the record's missing modules. Returns false when the record must be skipped. */
    async installFor(ctx, state, isAdmin) {
        if (!isAdmin) {
            ctx.skip(`installing ${state.toInstall.join(', ')} needs an administrator.`);
            return false;
        }
        ctx.info(`Installing ${state.toInstall.join(', ')}, this can take a few minutes…`);
        ctx.step(`Installing ${state.toInstall.join(', ')} (a few minutes)…`);
        const start = mark();
        try {
            await ctx.odoo.installModules(state.toInstall);
        } catch (error) {
            ctx.error(`Install failed: ${error.message}`);
            return false;
        }
        ctx.ok(`Installed ${state.toInstall.join(', ')} (${since(start)}).`);
        return true;
    }

    /**
     * Load the selected records, each in its own try/catch. Returns
     * [{ level, message }]; each header ends with the record's time and RPC
     * calls, and a last line gives the totals. With a runId, the progress
     * (percent, current task, new log lines) is sent to the popup as it goes.
     */
    async run(recipeIds, options = {}, runId = null) {
        const total = mark();
        const check = await guard();
        if (!check.ok) {
            return [{ level: 'error', message: check.reason }];
        }
        const filled = Object.entries(options).filter(([, value]) => value !== '' && value != null);
        const progress = new Progress(runId);
        const ctx = new LoadContext({ odoo: check.odoo, opts: { ...DEFAULT_OPTS, ...Object.fromEntries(filled) }, progress });
        const isAdmin = Boolean(check.session.is_admin || check.session.is_system);

        let states;
        const refreshStates = async () => {
            const { recipes, installed } = await this.availability(ctx.odoo);
            states = new Map(recipes.map((state) => [state.id, state]));
            ctx.installed = installed;
        };
        const wanted = new Set(recipeIds || []);
        const selected = RECIPES.filter(({ Recipe }) => wanted.has(Recipe.id));
        progress.step('Reading the database…');
        await Promise.all([refreshStates(), ctx.odoo.resolve(PRELOAD_XMLIDS)]);
        const installs = isAdmin
            ? [...new Set(selected.flatMap(({ Recipe }) => this.runnable(ctx, Recipe, states.get(Recipe.id))?.toInstall || []))]
            : [];
        progress.total = selected.length + (installs.length ? 1 : 0);
        if (installs.length) {
            if (await this.installAll(ctx, installs)) {
                await Promise.all([refreshStates(), ctx.odoo.resolve(PRELOAD_XMLIDS)]);
            }
            progress.advance();
        }

        for (const { Recipe } of selected) {
            const header = ctx.header(Recipe.label);
            progress.step(`${Recipe.label}…`);
            const start = mark();
            try {
                await this.runOne(ctx, Recipe, states.get(Recipe.id), isAdmin, refreshStates);
            } finally {
                header.message = `${Recipe.label} (${since(start)})`;
                progress.advance();
            }
        }
        ctx.log('summary', `Total: ${since(total)}.`);
        return ctx.logs;
    }

    /** The state of a record that will run (available, settings filled), or null. */
    runnable(ctx, Recipe, state) {
        if (!state.available) return null;
        return Recipe.settings.every((key) => ctx.opts[key]) ? state : null;
    }

    /**
     * Install the modules of every runnable record in one go: one registry
     * reload instead of one per record. Returns true when something was
     * installed. On failure the records install their own modules, which
     * isolates the module that fails.
     */
    async installAll(ctx, names) {
        const header = ctx.header(`Installing ${names.join(', ')}`);
        ctx.step(`Installing ${names.join(', ')} (a few minutes)…`);
        const start = mark();
        try {
            await ctx.odoo.installModules(names);
            ctx.ok(`Installed ${names.join(', ')}.`);
            return true;
        } catch (error) {
            ctx.error(`Install failed (${error.message}); each record installs its own modules instead.`);
            return false;
        } finally {
            header.message = `Installing ${names.join(', ')} (${since(start)})`;
        }
    }

    /** One record: check modules and settings, install what it needs, run it. */
    async runOne(ctx, Recipe, state, isAdmin, refreshStates) {
        if (!state.available) {
            ctx.skip(`missing module(s): ${state.missing.join(', ')}.`);
            return;
        }
        const missingSettings = Recipe.settings.filter((key) => !ctx.opts[key]);
        if (missingSettings.length) {
            ctx.skip(`fill in ${missingSettings.map((key) => SETTING_LABELS[key] || key).join(', ')} in Credentials.`);
            return;
        }
        if (state.toInstall.length) {
            if (!(await this.installFor(ctx, state, isAdmin))) return;
            await refreshStates();
        }
        try {
            await new Recipe(ctx).run();
        } catch (error) {
            ctx.error(`Failed: ${error.message}`);
        }
    }
}
