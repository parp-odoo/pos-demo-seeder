// Keep the toolbar action disabled everywhere except localhost and runbot
// builds. The same hosts are checked again in allowlist.js (popup) and in
// page/loader.js (page).

const RULE_CONDITIONS = [
    { hostEquals: 'localhost' },
    { hostEquals: '127.0.0.1' },
    { hostEquals: '[::1]' },
    { urlMatches: '^https://[a-z0-9-]+\\.runbot[0-9]*\\.odoo\\.com/' },
];

function installRules() {
    chrome.action.disable();
    chrome.declarativeContent.onPageChanged.removeRules(undefined, () => {
        chrome.declarativeContent.onPageChanged.addRules([
            {
                conditions: RULE_CONDITIONS.map(
                    (pageUrl) => new chrome.declarativeContent.PageStateMatcher({ pageUrl }),
                ),
                actions: [new chrome.declarativeContent.ShowAction()],
            },
        ]);
    });
}

chrome.runtime.onInstalled.addListener(installRules);
chrome.runtime.onStartup.addListener(installRules);
