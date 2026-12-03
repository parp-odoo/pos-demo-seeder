// Popup entry point: check the tab, inspect the database, render, load.
import { isAllowedUrl } from '../allowlist.js';
import { callLoader } from './inject.js';
import { openVirtualPrinter, printerPageUrl } from './printer.js';
import { applySettings, loadState, saveState, settingFields, readSettings } from './state.js';
import {
    checkedIds, endProgress, logsAsText, refresh, renderRecipes, selectedIds,
    setProgress, showBlocked, showLogs, showSession,
} from './render.js';

// Same value as PROGRESS_MESSAGE in page/core/progress.js.
const PROGRESS_MESSAGE = 'pos-demo-progress';

let tabId = null;
let recipes = [];

function persist() {
    saveState({ selection: checkedIds() });
}

/** Run the selected records; the page reports its progress while it runs. */
async function load() {
    persist();
    showSettings(false);
    const runId = crypto.randomUUID();
    const live = [];
    const onProgress = (message, sender) => {
        if (message?.type !== PROGRESS_MESSAGE || message.runId !== runId || sender.tab?.id !== tabId) return;
        if (message.line) {
            live.push(message.line);
            showLogs(live, { running: true });
        }
        setProgress(message.percent, message.task);
    };
    chrome.runtime.onMessage.addListener(onProgress);
    setProgress(0, 'Starting…');
    let lines;
    try {
        lines = await callLoader(tabId, 'run', [selectedIds(), readSettings(), runId]);
    } catch (error) {
        lines = [...live, { level: 'error', message: error.message }];
    } finally {
        chrome.runtime.onMessage.removeListener(onProgress);
    }
    lines.push({ level: 'done', message: 'Done, reload the tab.' });
    endProgress();
    showLogs(lines);
}

/** The gear button: show the credentials instead of the records, or back. */
function showSettings(show) {
    document.body.classList.toggle('settings', show);
    document.getElementById('credentials').hidden = !show;
    document.getElementById('settings-toggle').setAttribute('aria-pressed', String(show));
}

/** A short message under the header, for the Virtual Printer button. */
function notice(message, isError = false) {
    const node = document.getElementById('notice');
    node.textContent = message;
    node.classList.toggle('error', isError);
    node.hidden = false;
    clearTimeout(notice.timer);
    notice.timer = setTimeout(() => { node.hidden = true; }, 5000);
}

async function virtualPrinter() {
    const url = printerPageUrl(readSettings().printerIp);
    if (!url) {
        notice('The printer IP in Credentials > Printers is a plain address: there is no virtual printer page to open.', true);
        return;
    }
    try {
        notice(await openVirtualPrinter(tabId, url));
    } catch (error) {
        notice(`Could not open the virtual printer: ${error.message}`, true);
    }
}

async function copyLogs(event) {
    event.preventDefault(); // inside <summary>: do not fold the panel
    const button = event.currentTarget;
    try {
        await navigator.clipboard.writeText(logsAsText());
        button.classList.add('copied');
        button.title = 'Copied';
    } catch {
        button.title = 'Copy failed';
    }
    setTimeout(() => {
        button.classList.remove('copied');
        button.title = 'Copy logs';
    }, 1500);
}

async function init() {
    const saved = await loadState();
    applySettings(saved);
    for (const field of settingFields()) {
        field.addEventListener('change', persist);
    }
    document.getElementById('load').addEventListener('click', load);
    document.getElementById('copy-logs').addEventListener('click', copyLogs);
    document.getElementById('virtual-printer').addEventListener('click', virtualPrinter);
    document.getElementById('settings-toggle').addEventListener('click', () => {
        showSettings(!document.body.classList.contains('settings'));
    });

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url || !isAllowedUrl(tab.url)) {
        showSession(null);
        showBlocked('This tab is not localhost or a runbot build (https://*.runbotN.odoo.com). Nothing will be loaded here.');
        return;
    }
    tabId = tab.id;
    document.getElementById('virtual-printer').hidden = false;

    let info;
    try {
        info = await callLoader(tabId, 'inspect');
    } catch (error) {
        showSession(null);
        showBlocked(`Cannot reach the page: ${error.message}`);
        return;
    }
    showSession(info.session);
    if (!info.ok) {
        showBlocked(info.reason);
        return;
    }
    if (info.session && !info.session.is_admin) {
        showLogs([{ level: 'warn', message: 'You are not an administrator: some records may fail with access errors, and modules cannot be installed.' }]);
    }
    recipes = info.recipes;
    document.getElementById('main').hidden = false;
    document.getElementById('settings-toggle').hidden = false;
    renderRecipes(recipes, saved, persist);
}

init();
