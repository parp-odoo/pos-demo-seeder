// Keep the toolbar action disabled (grey icon) everywhere except localhost and
// runbot builds, where it is enabled with the coloured icon. The popup
// (allowlist.js) and the page (page/core/guard.js) check the host again.
import { LOCAL_HOSTS, RUNBOT_URL_PATTERN } from './allowlist.js';

const ICON_SIZES = [16, 32, 48];

/** declarativeContent.SetIcon takes pixels, not paths: draw each PNG on a canvas. */
async function activeIconData() {
    const imageData = {};
    for (const size of ICON_SIZES) {
        const response = await fetch(chrome.runtime.getURL(`icons/active-${size}.png`));
        const bitmap = await createImageBitmap(await response.blob());
        const context = new OffscreenCanvas(size, size).getContext('2d');
        context.drawImage(bitmap, 0, 0, size, size);
        imageData[size] = context.getImageData(0, 0, size, size);
    }
    return imageData;
}

async function installRules() {
    chrome.action.disable();
    const conditions = [
        ...LOCAL_HOSTS.map((host) => ({ hostEquals: host })),
        { urlMatches: RUNBOT_URL_PATTERN },
    ].map((pageUrl) => new chrome.declarativeContent.PageStateMatcher({ pageUrl }));
    const actions = [new chrome.declarativeContent.ShowAction()];
    try {
        actions.push(new chrome.declarativeContent.SetIcon({ imageData: await activeIconData() }));
    } catch (error) {
        // The action still turns on, only with the grey icon.
        console.warn('Odoo POS Demo Loader: active icon not set', error);
    }
    chrome.declarativeContent.onPageChanged.removeRules(undefined, () => {
        chrome.declarativeContent.onPageChanged.addRules([{ conditions, actions }], () => {
            if (chrome.runtime.lastError) {
                console.error('Odoo POS Demo Loader: rules not installed', chrome.runtime.lastError.message);
            }
        });
    });
}

chrome.runtime.onInstalled.addListener(installRules);
chrome.runtime.onStartup.addListener(installRules);
