// DOM rendering: one accordion section per addon, a toggle switch per record.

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

/** Selected records that will install modules first. */
export function selectedInstalls(recipes) {
    const ids = new Set(selectedIds());
    return [...new Set(recipes.filter((recipe) => ids.has(recipe.id)).flatMap((recipe) => recipe.toInstall))];
}

/** Update the load button, the group switches and the n/m counters. */
export function refresh() {
    const count = selectedIds().length;
    $('load').textContent = `Load ${count} selected`;
    $('load').disabled = count === 0;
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

export function showLogs(lines) {
    const list = $('log');
    list.replaceChildren(...lines.map(({ level, message }) => el('li', level, level === 'header' ? `▶ ${message}` : message)));
    list.hidden = false;
    list.scrollTop = list.scrollHeight;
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
