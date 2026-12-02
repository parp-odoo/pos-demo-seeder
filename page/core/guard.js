// Safety checks run before anything is read or written: allowed host, logged
// in user, and a database with demo data (anything else is treated as
// production).
import { isAllowedUrl } from '../../allowlist.js';
import { OdooClient, jsonrpc } from './rpc.js';

async function getSession() {
    let session;
    try {
        session = await jsonrpc('/web/session/get_session_info', {});
    } catch {
        return null;
    }
    return session && session.uid ? session : null;
}

/** Run every check. Returns { ok, reason, session, odoo }. */
export async function guard() {
    if (!isAllowedUrl(globalThis.location && globalThis.location.href)) {
        const host = globalThis.location && globalThis.location.hostname;
        return { ok: false, reason: `Refused: ${host} is not localhost or a runbot build.` };
    }
    const session = await getSession();
    if (!session) {
        return { ok: false, reason: 'Refused: you are not logged in to Odoo in this tab.' };
    }
    const odoo = new OdooClient(session);
    let base;
    try {
        [base] = await odoo.searchRead('ir.module.module', [['name', '=', 'base']], ['demo', 'state'], { limit: 1 });
    } catch (error) {
        return { ok: false, reason: `Refused: cannot read the base module (${error.message}).`, session, odoo };
    }
    if (!base || !base.demo) {
        return {
            ok: false,
            reason: 'Refused: this database has no demo data (base.demo is False), it is treated as production.',
            session,
            odoo,
        };
    }
    return { ok: true, session, odoo };
}
