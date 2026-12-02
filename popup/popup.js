// Popup entry point: check the tab, inspect the database, render, load.
import { isAllowedUrl } from '../allowlist.js';
import { callLoader } from './inject.js';
import { applySettings, loadState, saveState, settingFields, readSettings } from './state.js';
import {
    checkedIds, refresh, renderRecipes, selectedIds, selectedInstalls,
    showBlocked, showLogs, showSession,
} from './render.js';

let tabId = null;
let recipes = [];

function persist() {
    saveState({ selection: checkedIds() });
}

async function load() {
    const button = document.getElementById('load');
    button.disabled = true;
    button.textContent = 'Loading…';
    persist();
    const installs = selectedInstalls(recipes);
    if (installs.length) {
        showLogs([{ level: 'info', message: `Installing ${installs.join(', ')} first. This can take a few minutes: keep this popup open.` }]);
    }
    let lines;
    try {
        lines = await callLoader(tabId, 'run', [selectedIds(), readSettings()]);
    } catch (error) {
        lines = [{ level: 'error', message: error.message }];
    }
    lines.push({ level: 'done', message: 'Done, reload the tab.' });
    showLogs(lines);
    refresh();
}

async function init() {
    const saved = await loadState();
    applySettings(saved);
    for (const field of settingFields()) {
        field.addEventListener('change', persist);
    }
    document.getElementById('load').addEventListener('click', load);

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url || !isAllowedUrl(tab.url)) {
        showSession(null);
        showBlocked('This tab is not localhost or a runbot build (https://*.runbotN.odoo.com). Nothing will be loaded here.');
        return;
    }
    tabId = tab.id;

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
    renderRecipes(recipes, saved, persist);
}

init();
