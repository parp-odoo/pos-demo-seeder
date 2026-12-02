// Runs the page loader in the tab. chrome.scripting.executeScript only injects
// classic scripts, so it injects one function that imports page/loader.js as an
// ES module (page/ is a web_accessible_resource for the allowed hosts only).

/** Call new DemoLoader()[method](...args) in the isolated world of the tab. */
export async function callLoader(tabId, method, args = []) {
    const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        func: async (url, name, params) => {
            const { DemoLoader } = await import(url);
            return new DemoLoader()[name](...params);
        },
        args: [chrome.runtime.getURL('page/loader.js'), method, args],
    });
    return result;
}
