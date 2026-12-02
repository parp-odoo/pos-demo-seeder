import { isAllowedUrl } from './allowlist.js';

// Popup groups, one per addon of odoo-pos-dev-demo.
const GROUPS = ['pos_extra_demo', 'pos_restaurant_extra_demo', 'pos_hr_extra_demo'];
const SETTING_IDS = ['scope', 'printerIp', 'receiptPrinterName', 'prepPrinterName'];
const DEFAULTS = {
    scope: 'demo',
    printerIp: 'pos.stva.ovh/test-p',
    receiptPrinterName: 'Test-P Receipt',
    prepPrinterName: 'Test-P Preparation',
    selection: null,
};

const $ = (id) => document.getElementById(id);
let tabId = null;

function showBlocked(message) {
    $('blocked').textContent = message;
    $('blocked').hidden = false;
    $('main').hidden = true;
}

async function injectLoader() {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['page/loader.js'] });
}

async function callLoader(method, args = []) {
    await injectLoader();
    const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId },
        func: (name, params) => globalThis.__odooDemoLoader[name](...params),
        args: [method, args],
    });
    return result;
}

function checkboxes() {
    return [...document.querySelectorAll('input[data-recipe]')];
}

function selectedIds() {
    return checkboxes().filter((box) => box.checked && !box.disabled).map((box) => box.dataset.recipe);
}

function refreshButton() {
    const count = selectedIds().length;
    $('load').textContent = `Load ${count} selected`;
    $('load').disabled = count === 0;
    for (const all of document.querySelectorAll('input[data-group-all]')) {
        const boxes = checkboxes().filter((box) => box.dataset.group === all.dataset.groupAll && !box.disabled);
        all.checked = boxes.length > 0 && boxes.every((box) => box.checked);
        all.indeterminate = !all.checked && boxes.some((box) => box.checked);
        all.disabled = boxes.length === 0;
    }
}

async function saveState() {
    const state = { selection: checkboxes().filter((box) => box.checked).map((box) => box.dataset.recipe) };
    for (const id of SETTING_IDS) {
        state[id] = $(id).value;
    }
    await chrome.storage.local.set(state);
}

function renderRecipes(recipes, saved) {
    const container = $('groups');
    container.replaceChildren();
    for (const group of GROUPS) {
        const items = recipes.filter((recipe) => recipe.group === group);
        if (!items.length) continue;
        const fieldset = document.createElement('fieldset');
        const legend = document.createElement('legend');
        const allLabel = document.createElement('label');
        const all = document.createElement('input');
        all.type = 'checkbox';
        all.dataset.groupAll = group;
        all.addEventListener('change', () => {
            for (const box of checkboxes()) {
                if (box.dataset.group === group && !box.disabled) box.checked = all.checked;
            }
            refreshButton();
            saveState();
        });
        allLabel.append(all, ` ${group}`);
        legend.append(allLabel);
        fieldset.append(legend);

        for (const recipe of items) {
            const label = document.createElement('label');
            label.className = 'record' + (recipe.available ? '' : ' unavailable');
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.dataset.recipe = recipe.id;
            box.dataset.group = group;
            box.disabled = !recipe.available;
            box.checked = recipe.available && (saved.selection ? saved.selection.includes(recipe.id) : true);
            box.addEventListener('change', () => {
                refreshButton();
                saveState();
            });
            const text = document.createElement('span');
            text.textContent = recipe.label;
            const desc = document.createElement('span');
            desc.className = 'desc';
            desc.textContent = recipe.available
                ? recipe.description
                : `Unavailable, missing: ${recipe.missing.join(', ')}`;
            text.append(desc);
            label.append(box, text);
            fieldset.append(label);
        }
        container.append(fieldset);
    }
    refreshButton();
}

function showLogs(lines) {
    const list = $('log');
    list.replaceChildren();
    for (const { level, message } of lines) {
        const item = document.createElement('li');
        item.className = level;
        item.textContent = level === 'header' ? `▶ ${message}` : message;
        list.append(item);
    }
    list.hidden = false;
    list.scrollTop = list.scrollHeight;
}

async function load() {
    $('load').disabled = true;
    $('load').textContent = 'Loading…';
    await saveState();
    const opts = Object.fromEntries(SETTING_IDS.map((id) => [id, $(id).value.trim()]));
    let lines;
    try {
        lines = await callLoader('run', [selectedIds(), opts]);
    } catch (error) {
        lines = [{ level: 'error', message: error.message }];
    }
    lines.push({ level: 'done', message: 'Done, reload the tab.' });
    showLogs(lines);
    refreshButton();
}

async function init() {
    const saved = { ...DEFAULTS, ...(await chrome.storage.local.get(null)) };
    for (const id of SETTING_IDS) {
        $(id).value = saved[id];
        $(id).addEventListener('change', saveState);
    }
    $('load').addEventListener('click', load);

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url || !isAllowedUrl(tab.url)) {
        $('session').textContent = '';
        showBlocked('This tab is not localhost or a runbot build (https://*.runbotN.odoo.com). Nothing will be loaded here.');
        return;
    }
    tabId = tab.id;

    let info;
    try {
        info = await callLoader('inspect');
    } catch (error) {
        $('session').textContent = '';
        showBlocked(`Cannot reach the page: ${error.message}`);
        return;
    }
    if (info.session) {
        const s = info.session;
        $('session').textContent = `${s.db} · ${s.version} · ${s.user}${s.is_admin ? ' (admin)' : ''} · ${s.company}`;
    } else {
        $('session').textContent = '';
    }
    if (!info.ok) {
        showBlocked(info.reason);
        return;
    }
    if (info.session && !info.session.is_admin) {
        showLogs([{ level: 'warn', message: 'You are not an administrator: some records may fail with access errors.' }]);
    }
    $('main').hidden = false;
    renderRecipes(info.recipes, saved);
}

init();
