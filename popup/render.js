// DOM rendering: one accordion section per addon, a toggle switch per record,
// the progress of the load button and the log tiles.

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
}

/** An on/off toggle: a checkbox with role="switch", styled in popup.css. */
function createSwitch(label) {
    const input = el('input', 'switch');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    input.setAttribute('aria-label', label);
    return input;
}

function switches() {
    return [...document.querySelectorAll('input[data-recipe]')];
}

export function selectedIds() {
    return switches().filter((box) => box.checked && !box.disabled).map((box) => box.dataset.recipe);
}

export function checkedIds() {
    return switches().filter((box) => box.checked).map((box) => box.dataset.recipe);
}

/** Update the load button, the group switches and the n/m counters. */
export function refresh() {
    const count = selectedIds().length;
    if (!$('load').classList.contains('running')) {
        $('load').querySelector('.label').textContent = `Load ${count} selected`;
        $('load').disabled = count === 0;
    }
    for (const all of document.querySelectorAll('input[data-group-all]')) {
        const group = all.dataset.groupAll;
        const boxes = switches().filter((box) => box.dataset.group === group && !box.disabled);
        const on = boxes.filter((box) => box.checked).length;
        all.checked = boxes.length > 0 && on === boxes.length;
        all.indeterminate = on > 0 && on < boxes.length;
        all.disabled = boxes.length === 0;
        document.querySelector(`[data-group-count="${group}"]`).textContent = `${on}/${boxes.length}`;
    }
}

function recipeHint(recipe) {
    if (!recipe.available) {
        return `Unavailable, missing: ${recipe.missing.join(', ')}`;
    }
    const parts = [recipe.description];
    if (recipe.toInstall.length) {
        parts.push(`Installs ${recipe.toInstall.join(', ')}.`);
    }
    return parts.filter(Boolean).join(' ');
}

function renderGroup(group, items, { selection, onChange }) {
    const section = el('details', 'panel group');
    section.name = 'groups'; // exclusive accordion: one group open at a time
    section.dataset.group = group; // closed by default

    const title = items[0].groupTitle || group;
    const all = createSwitch(`Select all of ${title}`);
    all.dataset.groupAll = group;
    all.addEventListener('click', (event) => event.stopPropagation());
    all.addEventListener('change', () => {
        for (const box of switches()) {
            if (box.dataset.group === group && !box.disabled) box.checked = all.checked;
        }
        refresh();
        onChange();
    });
    const count = el('span', 'count');
    count.dataset.groupCount = group;
    const summary = el('summary');
    const heading = el('span', 'title', title);
    heading.title = group; // addon it mirrors
    summary.append(el('span', 'chevron'), heading, count, all);

    const body = el('div', 'body');
    for (const recipe of items) {
        const row = el('label', 'record' + (recipe.available ? '' : ' unavailable'));
        const box = createSwitch(recipe.label);
        box.dataset.recipe = recipe.id;
        box.dataset.group = group;
        box.disabled = !recipe.available;
        // Records that install modules start off; the others start on.
        const byDefault = recipe.toInstall.length === 0 && recipe.settings.length === 0;
        box.checked = recipe.available && (selection ? selection.includes(recipe.id) : byDefault);
        box.addEventListener('change', () => {
            refresh();
            onChange();
        });
        const text = el('span', 'text', recipe.label);
        text.append(el('span', 'desc', recipeHint(recipe)));
        row.append(text, box);
        body.append(row);
    }
    section.append(summary, body);
    return section;
}

/** Render the groups in the order the loader returns the records. */
export function renderRecipes(recipes, saved, onChange) {
    const groups = [...new Set(recipes.map((recipe) => recipe.group))];
    $('groups').replaceChildren(...groups.map((group) => renderGroup(
        group,
        recipes.filter((recipe) => recipe.group === group),
        { selection: saved.selection, onChange },
    )));
    refresh();
}

// ---- Load button progress ----

/** Turn the load button into a progress bar (wave fill up to percent, current task). */
export function setProgress(percent, task) {
    const button = $('load');
    button.classList.add('running');
    button.disabled = true;
    button.style.setProperty('--progress', `${percent}%`);
    button.querySelector('.label').textContent = `(${percent} %) ${task || 'Loading…'}`;
    button.setAttribute('aria-valuenow', String(percent));
}

export function endProgress() {
    const button = $('load');
    button.classList.remove('running');
    button.style.removeProperty('--progress');
    button.removeAttribute('aria-valuenow');
    refresh();
}

// ---- Logs: one collapsible tile per record ----

let shownLines = [];

/** Lines before the first record, one tile per record header, and the closing lines. */
function groupLines(lines) {
    const intro = [];
    const tiles = [];
    const footer = [];
    for (const line of lines) {
        if (line.level === 'header') {
            tiles.push({ header: line, lines: [] });
        } else if (line.level === 'summary' || line.level === 'done') {
            footer.push(line);
        } else if (tiles.length) {
            tiles[tiles.length - 1].lines.push(line);
        } else {
            intro.push(line);
        }
    }
    return { intro, tiles, footer };
}

function tileStatus(tile) {
    const levels = new Set(tile.lines.map((line) => line.level));
    if (levels.has('error')) return 'error';
    if (levels.has('warn')) return 'warn';
    return 'success';
}

function lineNode({ level, message }) {
    return el('div', `line ${level}`, message);
}

/**
 * Show the log. A tile is open when it has a warning or an error, or when it
 * is the record running now; tiles the user opened or closed stay that way.
 */
export function showLogs(lines, { running = false } = {}) {
    shownLines = lines;
    const { intro, tiles, footer } = groupLines(lines);
    const previous = new Map([...$('log').querySelectorAll('details.tile')]
        .filter((tile) => tile.dataset.touched)
        .map((tile) => [tile.dataset.key, tile.open]));
    const nodes = intro.map(lineNode);
    tiles.forEach((tile, index) => {
        const status = tileStatus(tile);
        const key = `${index}:${tile.header.message.replace(/ \(\d+\.\d s, .*\)$/, '')}`;
        const node = el('details', `tile ${status}`);
        node.dataset.key = key;
        const current = running && index === tiles.length - 1;
        node.open = previous.has(key) ? previous.get(key) : status !== 'success' || current;
        if (previous.has(key)) node.dataset.touched = '1';
        const summary = el('summary');
        // A click, not 'toggle': setting open from code fires 'toggle' too.
        summary.addEventListener('click', () => { node.dataset.touched = '1'; });
        summary.append(el('span', current ? 'dot running' : 'dot'), el('span', 'tile-title', tile.header.message),
            el('span', 'tile-count', String(tile.lines.length)));
        node.append(summary, ...tile.lines.map(lineNode));
        nodes.push(node);
    });
    nodes.push(...footer.map(lineNode));
    $('log').replaceChildren(...nodes);
    const problems = tiles.filter((tile) => tileStatus(tile) !== 'success').length;
    $('log-count').textContent = tiles.length
        ? `${tiles.length} record${tiles.length === 1 ? '' : 's'}${problems ? `, ${problems} to check` : ''}`
        : '';
    $('logs').hidden = false;
    $('log').scrollTop = $('log').scrollHeight;
}

/** The log as plain text, for the copy button. */
export function logsAsText() {
    return shownLines.map(({ level, message }) => (level === 'header' ? `▶ ${message}` : message)).join('\n');
}

export function showBlocked(message) {
    $('blocked').textContent = message;
    $('blocked').hidden = false;
    $('main').hidden = true;
}

export function showSession(session) {
    $('session').textContent = session
        ? `${session.db} · ${session.version} · ${session.user}${session.is_admin ? ' (admin)' : ''} · ${session.company}`
        : '';
}
