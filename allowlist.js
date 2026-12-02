// Hosts where the extension may run, shared by the service worker and the
// popup. page/core/guard.js repeats the same list (page scripts cannot import
// ES modules).

export const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
export const RUNBOT_URL_PATTERN = '^https://[a-z0-9-]+\\.runbot[0-9]*\\.odoo\\.com/';

const RUNBOT_HOST_RE = /^[a-z0-9-]+\.runbot[0-9]*\.odoo\.com$/;

/** True for http(s)://localhost, 127.0.0.1 or [::1] (any port): a local server, not a runbot build. */
export function isLocalUrl(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return false;
    }
    return LOCAL_HOSTS.includes(parsed.hostname.toLowerCase())
        && (parsed.protocol === 'http:' || parsed.protocol === 'https:');
}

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
