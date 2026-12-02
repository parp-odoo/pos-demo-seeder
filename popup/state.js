// Popup state saved in chrome.storage.local: the settings fields
// ([data-setting]) and the selected records. Accordion sections always start closed.

export function settingFields() {
    return [...document.querySelectorAll('[data-setting]')];
}

/** Current settings, trimmed. Empty values fall back to the loader defaults. */
export function readSettings() {
    return Object.fromEntries(settingFields().map((field) => [field.dataset.setting, field.value.trim()]));
}

export async function loadState() {
    try {
        return await chrome.storage.local.get(null);
    } catch {
        return {};
    }
}

export function applySettings(saved) {
    for (const field of settingFields()) {
        const value = saved[field.dataset.setting];
        if (value != null) field.value = value;
    }
}

export async function saveState({ selection }) {
    await chrome.storage.local.set({ ...readSettings(), selection });
}
