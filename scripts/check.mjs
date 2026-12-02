// Static checks for the extension, no dependencies: npm run check
//  1. every JS file parses (node --check)
//  2. every file the manifest points to exists
//  3. recipes: unique ids, a label, and every required setting has a popup field
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const errors = [];
const fail = (message) => errors.push(message);

function walk(dir) {
    return readdirSync(dir).flatMap((name) => {
        if (['.git', 'node_modules', 'dist'].includes(name)) return [];
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
    });
}

const files = walk(root).map((path) => relative(root, path));

// 1. Syntax
const scripts = files.filter((file) => /\.(m?js)$/.test(file));
for (const file of scripts) {
    try {
        execFileSync(process.execPath, ['--check', join(root, file)], { stdio: 'pipe' });
    } catch (error) {
        fail(`${file}: ${String(error.stderr).trim().split('\n').slice(0, 4).join(' | ')}`);
    }
}

// 2. Manifest references
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const referenced = [
    manifest.background.service_worker,
    manifest.action.default_popup,
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action.default_icon || {}),
];
for (const file of referenced) {
    if (!existsSync(join(root, file))) fail(`manifest.json points to a missing file: ${file}`);
}
const globToRegExp = (glob) => new RegExp(`^${glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);
for (const entry of manifest.web_accessible_resources || []) {
    for (const glob of entry.resources) {
        if (!files.some((file) => globToRegExp(glob).test(file))) {
            fail(`web_accessible_resources "${glob}" matches no file`);
        }
    }
}

// 3. Recipes against the popup fields
const { GROUPS } = await import(pathToFileURL(join(root, 'page/recipes/index.js')));
const popupFields = new Set([...readFileSync(join(root, 'popup/popup.html'), 'utf8')
    .matchAll(/data-setting="([^"]+)"/g)].map((match) => match[1]));
const ids = new Set();
let count = 0;
for (const { group, title, recipes } of GROUPS) {
    if (!group || !title) fail(`a recipe group is missing its group or title export (${group})`);
    for (const Recipe of recipes) {
        count++;
        if (!Recipe.id || !Recipe.label) fail(`${group}: ${Recipe.name} needs a static id and label`);
        if (ids.has(Recipe.id)) fail(`duplicate recipe id: ${Recipe.id}`);
        ids.add(Recipe.id);
        for (const key of Recipe.settings) {
            if (!popupFields.has(key)) fail(`${Recipe.id}: setting "${key}" has no data-setting field in popup/popup.html`);
        }
    }
}

if (errors.length) {
    console.error(`${errors.length} problem(s):\n- ${errors.join('\n- ')}`);
    process.exit(1);
}
console.log(`OK: ${scripts.length} scripts parse, ${referenced.length} manifest files exist, ${count} recipes in ${GROUPS.length} groups.`);
