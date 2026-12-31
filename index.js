// Model Buttons: one-click model switching, with a separate list per connection profile.
const KEY = 'modelButtons';
const MAX = 24;
// [setting, label, min, max, default, unit]
const OPTIONS = [
    ['size', 'Button size', 10, 32, 12, ' px'],
    ['gap', 'Button spacing', -10, 16, 1, ' px'],
    ['perColumn', 'Buttons per column', 1, 12, 4, ''],
];
const CHOICES = ('⚡ 🧠 ✨ 🔥 💎 🚀 ⭐ 🌀 💡 🍀 🔪 💀 👾 ⚔️ 🔮 ☀️ 🌙 🔭 🎲 💮 👑 🎭 📖 🖋 💰 📌 🏁 🍒 🐋 🐼 🐉 🐌 🐢 🐇 🦉 🦇 🦑 🔴 🟠 🟡 🟢 🔵 🟣').split(' ');
const TEXTGEN = {
    generic: 'generic_model_textgenerationwebui', ooba: 'custom_model_textgenerationwebui',
    togetherai: 'model_togetherai_select', openrouter: 'openrouter_model',
    infermaticai: 'model_infermaticai_select', dreamgen: 'model_dreamgen_select',
    mancer: 'mancer_model', vllm: 'vllm_model', aphrodite: 'aphrodite_model',
    ollama: 'ollama_model', tabby: 'tabby_model', llamacpp: 'llamacpp_model',
    featherless: 'featherless_model',
};
const ctx = () => SillyTavern.getContext();

// The same form control SillyTavern itself uses for the active API's model.
function modelControl() {
    const c = ctx();
    let id;
    if (c.mainApi === 'openai') {
        const source = c.chatCompletionSettings.chat_completion_source;
        if (source === 'custom') id = 'custom_model_id';
        else if (source === 'azure_openai') id = 'azure_openai_model';
        else id = `model_${source === 'makersuite' ? 'google' : source}_select`;
    } else if (c.mainApi === 'textgenerationwebui') {
        id = TEXTGEN[c.textCompletionSettings.type];
    } else if (c.mainApi === 'novel') {
        id = 'model_novel_select';
    }
    return id ? document.getElementById(id) : null;
}

function availableModels() {
    let el = modelControl();
    if (el?.id === 'custom_model_id') el = document.getElementById('model_custom_select');
    return [...(el?.options ?? [])].map(o => o.value).filter(Boolean);
}

function profile() {
    const manager = ctx().extensionSettings.connectionManager;
    return manager?.profiles.find(p => p.id === manager.selectedProfile);
}

// Keyed by profile ID (survives renames). Without a profile, keyed by API/provider.
function listKey() {
    const p = profile();
    if (p) return p.id;
    const c = ctx();
    const sub = c.mainApi === 'openai' ? c.chatCompletionSettings.chat_completion_source
        : c.mainApi === 'textgenerationwebui' ? c.textCompletionSettings.type : '';
    return `api:${c.mainApi}:${sub}`;
}

function lists() {
    const all = ctx().extensionSettings;
    all[KEY] ??= { lists: {} };
    return all[KEY].lists;
}

const currentList = () => lists()[listKey()] ?? [];

function save(list) {
    lists()[listKey()] = list;
    ctx().saveSettingsDebounced();
    render();
}

function switchTo(model) {
    const el = modelControl();
    if (!el) return toastr.warning('Model switching is not supported for this API.');
    if (el instanceof HTMLSelectElement && ![...el.options].some(o => o.value === model)) {
        return toastr.warning(`"${model}" is not in this provider's model list. Check the spelling, or connect first.`);
    }
    $(el).val(model).trigger(el instanceof HTMLSelectElement ? 'change' : 'input');
    if (el.id === 'custom_model_id') {
        const dropdown = $('#model_custom_select');
        const listed = dropdown.find('option').toArray().some(o => o.value === model);
        dropdown.val(listed ? model : '').trigger('change.select2');
    }
    renderBar();
}

function add(model) {
    const list = currentList();
    if (list.length >= MAX) return toastr.info(`The list is full (${MAX}).`);
    if (model && list.some(e => e.model === model)) return toastr.info('That model is already listed.');
    const icon = CHOICES.find(i => !list.some(e => e.icon === i)) ?? '●';
    save([...list, { icon, model }]);
}

function addCurrent() {
    const model = modelControl()?.value;
    if (!model) return toastr.warning('No model is selected. Connect to your API first.');
    add(model);
}

// Alt+Up/Down steps through the buttons (wrapping); Alt+Left/Right jumps a column.
function onArrowKey(e) {
    if (ctx().extensionSettings[KEY]?.altArrows === false) return;
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !e.key.startsWith('Arrow')) return;
    // Leave other text fields alone.
    if (e.target.id !== 'send_textarea' && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const models = currentList().filter(m => m.model && !m.off).map(m => m.model);
    if (!models.length) return;
    // Also keeps Alt+Left/Right from navigating back or swiping the chat.
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;

    const vertical = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    const direction = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1;
    const column = ctx().extensionSettings[KEY]?.perColumn ?? OPTIONS[2][4];
    const current = models.indexOf(modelControl()?.value);
    let next;
    if (current < 0) next = direction > 0 ? 0 : models.length - 1;
    else if (vertical) next = (current + direction + models.length) % models.length;
    else {
        next = current + direction * column;
        // A shorter last column: land on its last button.
        const lastColumn = Math.floor((models.length - 1) / column);
        if (next >= models.length && Math.floor(current / column) < lastColumn) next = models.length - 1;
    }
    if (models[next]) switchTo(models[next]);
}

function button(text, title, onClick) {
    return $('<div class="mb-btn interactable" tabindex="0" role="button"></div>')
        .text(text).attr({ title, 'aria-label': title }).on('click', onClick);
}

function renderBar() {
    const bar = $('#mb_bar').empty();
    const active = modelControl()?.value;
    for (const { icon, model, off } of currentList()) {
        if (!model || off) continue;
        bar.append(button(icon, model, () => switchTo(model))
            .toggleClass('mb-active', model === active).attr('aria-pressed', model === active));
    }
    if (!currentList().length) bar.append(button('+', 'Add the current model to Model Buttons', addCurrent));
    const perColumn = ctx().extensionSettings[KEY]?.perColumn ?? OPTIONS[2][4];
    bar.css('--mb-rows', Math.max(1, Math.min(perColumn, bar.children().length)));
}

function renderSettings() {
    const p = profile();
    $('#mb_scope').text(p ? `List for profile: ${p.name}` : 'No profile selected: list is tied to this API.');
    $('#mb_models').empty().append(availableModels().map(m => $('<option>').val(m)));

    const rows = $('#mb_rows').empty();
    currentList().forEach((entry, i) => {
        const row = $('<div class="mb-row"></div>').data('index', i).toggleClass('mb-off', !!entry.off);
        const handle = $('<div class="mb-drag fa-solid fa-grip-lines" title="Drag to reorder"></div>');
        const update = (field, value) => {
            const list = currentList().map(e => ({ ...e }));
            list[i][field] = typeof value === 'string' ? value.trim() : value;
            lists()[listKey()] = list;
            ctx().saveSettingsDebounced();
            renderBar();
        };
        const icon = button(entry.icon, 'Choose icon', () => {
            const isOpen = row.next().hasClass('mb-picker');
            $('.mb-picker').remove();
            if (isOpen) return;
            const picker = $('<div class="mb-picker"></div>');
            for (const choice of CHOICES) {
                picker.append(button(choice, `Use ${choice}`, () => {
                    update('icon', choice);
                    renderSettings();
                }));
            }
            row.after(picker);
        }).addClass('mb-pick');
        const model = $('<input class="text_pole mb-model" list="mb_models" placeholder="Model ID" aria-label="Model ID">')
            .val(entry.model).on('change', function () { update('model', this.value); });
        const remove = button('✕', 'Remove', () => save(currentList().filter((_, j) => j !== i)));
        const toggle = button('', entry.off ? 'Enable' : 'Disable', () => {
            update('off', !entry.off);
            renderSettings();
        }).addClass(`fa-solid ${entry.off ? 'fa-eye-slash' : 'fa-eye'}`);
        row.append(handle, icon, model, toggle, remove).appendTo(rows);
    });
}

function render() {
    renderBar();
    renderSettings();
}

jQuery(() => {
    $('#send_textarea').after('<div id="mb_bar"></div>');
    // Clicking a button must not take the cursor out of the chat box, or Enter stops sending.
    $('#mb_bar')
        .on('mousedown', e => e.preventDefault())
        .on('click', e => {
            // Mouse clicks only: on touch screens, focusing would pop up the keyboard.
            if (e.originalEvent?.detail > 0 && matchMedia('(pointer: fine)').matches) {
                $('#send_textarea').trigger('focus');
            }
        });
    $('#extensions_settings2').append(`
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>Model Buttons</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <div id="mb_options"></div>
                <small id="mb_scope"></small>
                <div id="mb_rows"></div>
                <datalist id="mb_models"></datalist>
                <div class="flex-container">
                    <div id="mb_add_current" class="menu_button">Add current model</div>
                    <div id="mb_add_blank" class="menu_button">Add by name</div>
                </div>
            </div>
        </div>`);
    lists(); // make sure the settings object exists
    const settings = ctx().extensionSettings[KEY];
    for (const [name, label, min, max, fallback, unit] of OPTIONS) {
        const output = $('<span></span>');
        const slider = $('<input type="range" step="1">').attr({ id: `mb_${name}`, min, max, 'aria-label': label });
        const apply = value => {
            output.text(`${value}${unit}`);
            if (unit) document.documentElement.style.setProperty(`--mb-${name}`, `${value}px`);
        };
        slider.val(settings[name] ?? fallback).on('input', function () {
            settings[name] = Number(this.value);
            apply(settings[name]);
            renderBar();
            ctx().saveSettingsDebounced();
        });
        apply(settings[name] ?? fallback);
        $('#mb_options').append($('<div></div>').text(`${label}: `).append(output), slider);
    }
    const altArrows = $('<input type="checkbox" id="mb_alt_arrows">')
        .prop('checked', settings.altArrows !== false)
        .on('change', function () {
            settings.altArrows = this.checked;
            ctx().saveSettingsDebounced();
        });
    $('#mb_options').append($('<label class="checkbox_label"></label>')
        .append(altArrows, $('<span></span>').text('Switch models with Alt (Option) + arrow keys')));
    $('#mb_rows').sortable({
        items: '> .mb-row',
        handle: '.mb-drag',
        axis: 'y',
        start: () => $('.mb-picker').remove(),
        stop: () => setTimeout(() => {
            const list = currentList();
            save($('#mb_rows > .mb-row').toArray().map(row => list[$(row).data('index')]));
        }),
    });
    $('#mb_add_current').on('click', addCurrent);
    $('#mb_add_blank').on('click', () => add(''));

    const { eventSource, eventTypes } = ctx();
    for (const name of ['APP_READY', 'SETTINGS_LOADED', 'CONNECTION_PROFILE_LOADED', 'CONNECTION_PROFILE_UPDATED',
        'MAIN_API_CHANGED', 'CHATCOMPLETION_SOURCE_CHANGED', 'CHATCOMPLETION_MODEL_CHANGED', 'ONLINE_STATUS_CHANGED']) {
        if (eventTypes[name]) eventSource.on(eventTypes[name], render);
    }
    eventSource.on(eventTypes.CONNECTION_PROFILE_DELETED, deleted => {
        delete lists()[deleted.id];
        ctx().saveSettingsDebounced();
        render();
    });
    document.addEventListener('keydown', onArrowKey, true);
    // Keep the highlight right when the model or API type is changed elsewhere.
    $(document).on('change input', '[id^="model_"], [id$="_model"], [id$="_model_textgenerationwebui"], #custom_model_id, #textgen_type', () => setTimeout(renderBar));
    render();
});
