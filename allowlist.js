// Hosts where the extension may run. Keep in sync with service_worker.js and
// page/loader.js.

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const RUNBOT_HOST_RE = /^[a-z0-9-]+\.runbot[0-9]*\.odoo\.com$/;

/**
 * True for http(s)://localhost, 127.0.0.1 or [::1] (any port), and for
 * https://<build>.runbot<N>.odoo.com. Any other *.odoo.com host, or a runbot
 * host over plain http, is refused.
 */
export function isAllowedUrl(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    if (LOCAL_HOSTS.includes(hostname)) {
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    }
    if (hostname.endsWith('.odoo.com')) {
        return parsed.protocol === 'https:' && RUNBOT_HOST_RE.test(hostname);
    }
    return false;
}
