// Keep the toolbar action disabled everywhere except localhost and runbot
// builds. The popup (allowlist.js) and the page (page/core/guard.js) check the
// host again.
import { LOCAL_HOSTS, RUNBOT_URL_PATTERN } from './allowlist.js';

function installRules() {
    chrome.action.disable();
    const conditions = [
        ...LOCAL_HOSTS.map((host) => ({ hostEquals: host })),
        { urlMatches: RUNBOT_URL_PATTERN },
    ].map((pageUrl) => new chrome.declarativeContent.PageStateMatcher({ pageUrl }));
    chrome.declarativeContent.onPageChanged.removeRules(undefined, () => {
        chrome.declarativeContent.onPageChanged.addRules([
            { conditions, actions: [new chrome.declarativeContent.ShowAction()] },
        ]);
    });
}

chrome.runtime.onInstalled.addListener(installRules);
chrome.runtime.onStartup.addListener(installRules);
