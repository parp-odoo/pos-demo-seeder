// Virtual Printer: open the demo printer page beside the Odoo tab in Chrome's
// native split view (chrome.tabs.createSplit, Chrome 155+), like the debug menu
// button of pos_extra_demo with its "Odoo POS Virtual Printer" extension.
// The printer tab opened here is remembered in chrome.storage.session, so an
// existing pair is recognised without any host permission.

const DEFAULT_PROXY = 'pos.stva.ovh/test-p';
const STORAGE_KEY = 'virtualPrinterTabs'; // { [odooTabId]: printerTabId }

/**
 * Printer page of a proxy setting: "pos.stva.ovh/test-p" ->
 * "https://pos.stva.ovh/printer/test-p". Null for a plain IP (a real printer
 * has no page to open).
 */
export function printerPageUrl(proxy) {
    const value = (proxy || DEFAULT_PROXY).trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const [host, ...path] = value.split('/');
    if (!host || !path.length) return null;
    return `https://${host}/printer/${path.join('/')}`;
}

async function pairs() {
    try {
        return (await chrome.storage.session.get(STORAGE_KEY))[STORAGE_KEY] || {};
    } catch {
        return {};
    }
}

async function remember(odooTabId, printerTabId) {
    const all = await pairs();
    all[odooTabId] = printerTabId;
    try {
        await chrome.storage.session.set({ [STORAGE_KEY]: all });
    } catch {
        // not remembered: the next click asks to separate the split first
    }
}

/** The printer tab opened earlier for this tab, if it still shares its split view. */
async function pairedPrinter(odooTab) {
    const printerTabId = (await pairs())[odooTab.id];
    if (!printerTabId) return null;
    try {
        const printer = await chrome.tabs.get(printerTabId);
        return printer.splitViewId === odooTab.splitViewId ? printer : null;
    } catch {
        return null; // closed
    }
}

/**
 * Open url beside odooTab in split view. Returns a message for the popup.
 * Without split view support, the page opens in a new tab next to it.
 */
export async function openVirtualPrinter(odooTabId, url) {
    const odooTab = await chrome.tabs.get(odooTabId);
    if (typeof chrome.tabs.createSplit !== 'function') {
        await chrome.tabs.create({ url, index: odooTab.index + 1, openerTabId: odooTab.id });
        return 'Split view needs Chrome 155 or later: the printer opened in a new tab.';
    }
    if (odooTab.splitViewId >= 0) {
        if (await pairedPrinter(odooTab)) {
            await chrome.tabs.update(odooTab.id, { active: true });
            return 'The virtual printer is already open beside this tab.';
        }
        throw new Error('This tab is already in a split view: separate it first, then try again.');
    }
    const printer = await chrome.tabs.create({
        url,
        windowId: odooTab.windowId,
        index: odooTab.index + 1,
        openerTabId: odooTab.id,
        pinned: odooTab.pinned,
        active: false,
    });
    try {
        if (odooTab.groupId >= 0) {
            await chrome.tabs.group({ groupId: odooTab.groupId, tabIds: [printer.id] });
            const current = await chrome.tabs.get(odooTab.id);
            await chrome.tabs.move(printer.id, { index: current.index + 1 });
        }
        await chrome.tabs.createSplit([odooTab.id, printer.id]);
    } catch (error) {
        await chrome.tabs.remove(printer.id).catch(() => {}); // only the tab opened here
        throw error;
    }
    await remember(odooTab.id, printer.id);
    await chrome.tabs.update(odooTab.id, { active: true });
    return 'Virtual printer opened beside this tab.';
}
