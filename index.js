// Narrative Engine v1.0 — SillyTavern Extension
// 5 modules: Scene Classifier, Event Roller, Word Injector, Route Generator, Dice System
// Uses window.SillyTavern.getContext() — no ES imports needed for third-party extensions.

const EXT = 'Narrative-Engine';
const PROMPT_KEY = 'ne_inject';

function getSTContext() {
    try { return window.SillyTavern ? window.SillyTavern.getContext() : null; } catch(e) { return null; }
}

/* ===== DEFAULT SETTINGS ===== */
const DEFAULTS = {
    enabled: true,
    // API settings
    api_mode: 'main', // 'main' = ST API, 'custom' = отдельный эндпоинт
    api_endpoint: '',
    api_key: '',
    api_model: '',
    // Scene Classifier
    sc_enabled: true,
    sc_types: 'Traveling,Combat,Conversation,Romance,Exploration,Rest',
    currentScene: 'Unknown',
    // Event Roller
    er_enabled: true,
    er_chance: 15,
    er_events: {
        Traveling: 'meet a stranger,find something unusual,encounter danger,discover a shortcut,weather changes drastically',
        Combat: 'enemy reinforcements arrive,weapon breaks,ally is wounded,environmental hazard,enemy retreats',
        Conversation: 'someone reveals a secret,an interruption occurs,mood shifts dramatically,a misunderstanding,unexpected visitor',
        Romance: '',
        Exploration: 'hidden passage found,trap triggered,ancient inscription,strange sound echoes,valuable item spotted',
        Rest: 'strange dream,night ambush,campfire story,supplies spoil,peaceful night'
    },
    // Word Injector
    wi_enabled: false,
    wi_method: 'selection',
    wi_count: 10,
    wi_pick: 2,
    // Route Generator
    rg_enabled: false,
    rg_variants: 4,
    rg_prompt: 'Based on the current RP situation and the user\'s last message, generate exactly {N} short, diverse, and compelling possible continuations for the roleplay. Number them 1-{N}. Be creative and unpredictable. Each should be 1-2 sentences max.',
    // Dice System
    ds_enabled: false,
    ds_dice: '1d6',
    ds_table: '1=Critical Fail,2=Fail,3-4=Partial Success,5=Success,6=Critical Success',
    // Roll history
    rollHistory: []
};

/* ===== WORD LISTS (compact) ===== */
const NOUNS_EN = ['sword','fire','shadow','river','tower','beast','crown','stone','wind','forest','cave','bridge','gate','storm','throne','dragon','wolf','raven','skull','flame','ghost','witch','knight','ruin','dawn','dusk','moon','sun','blood','bone','iron','gold','silver','crystal','mountain','valley','ocean','desert','swamp','village','castle','dungeon','temple','market','tavern','harbor','road','path','trail','secret','trap','curse','blessing','prophecy','legend','myth','hero','villain','warrior','mage','thief','healer','king','queen','prince','beggar','merchant','hunter','scholar','priest','demon','angel','spirit','goblin','orc','elf','dwarf','giant','undead','snake','eagle','horse','cat','dog','rat','spider','scorpion','garden','library','prison','arena','altar','tomb','mirror','ring','amulet','scroll','potion','dagger','shield','bow','arrow','staff','cloak','mask','chain','lock','key','door','window','wall','roof','floor','stair','well','fountain','statue','painting','book','letter','map','coin','gem','pearl','wine','bread','meat','herb','poison','smoke','fog','ice','snow','rain','thunder','lightning','earthquake','flood','plague','famine','war','peace','love','hate','fear','hope','anger','sorrow','joy','pride','shame','envy','greed','mercy','justice','betrayal','oath','riddle','dream','nightmare','memory','echo','whisper','scream','song','dance','feast','funeral','wedding','birth','death'];
const VERBS_EN = ['attack','defend','flee','hide','search','discover','steal','trade','negotiate','betray','forgive','threaten','charm','deceive','reveal','protect','destroy','build','heal','poison','curse','bless','summon','banish','transform','devour','pursue','escape','capture','release','sacrifice','resurrect','enchant','disenchant','forge','shatter','ignite','extinguish','freeze','melt','grow','wither','bloom','rot','soar','dive','climb','fall','crawl','sprint','sneak','observe','listen','taste','touch','smell','remember','forget','learn','teach','command','obey','rebel','surrender','challenge','accept','refuse','beg','demand','offer','take','give','share','hoard','create','mimic','adapt','evolve','corrupt','purify','illuminate','darken','silence','amplify','scatter','gather','split','merge','rise','sink','float','drift','wander','return','arrive','depart','enter','exit','open','close','lock','unlock','break','repair','tie','cut','carve','paint','write','read','sing','play','fight','rest','eat','drink','sleep','wake','cry','laugh','whisper','shout','pray','meditate','dance','mourn','celebrate','hunt','fish','cook','sew','weave','mine','farm','sail'];

/* ===== INIT ===== */
function loadSettings() {
    var ctx = getSTContext();
    if (!ctx) { console.warn('[NE] SillyTavern context not available'); return DEFAULTS; }
    var es = ctx.extensionSettings;
    if (!es[EXT]) es[EXT] = {};
    var s = es[EXT];
    for (const [k, v] of Object.entries(DEFAULTS)) {
        if (s[k] === undefined) {
            s[k] = typeof v === 'object' && !Array.isArray(v) ? JSON.parse(JSON.stringify(v)) : v;
        }
    }
    return s;
}

function S() {
    var ctx = getSTContext();
    return ctx && ctx.extensionSettings ? ctx.extensionSettings[EXT] : DEFAULTS;
}
function save() {
    var ctx = getSTContext();
    if (ctx && ctx.saveSettingsDebounced) ctx.saveSettingsDebounced();
}

/* ===== HELPERS ===== */
function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
function rollDice(expr) {
    const m = expr.match(/(\d+)d(\d+)([+-]\d+)?/i);
    if (!m) return { total: 0, rolls: [], expr };
    const [, count, sides, mod] = m;
    const n = parseInt(count), s = parseInt(sides), modifier = parseInt(mod || '0');
    const rolls = [];
    for (let i = 0; i < n; i++) rolls.push(Math.floor(Math.random() * s) + 1);
    return { total: rolls.reduce((a, b) => a + b, 0) + modifier, rolls, expr };
}
function parseDiceTable(str) {
    const entries = [];
    for (const part of str.split(',')) {
        const [range, ...rest] = part.split('=');
        const label = rest.join('=').trim();
        const rm = range.trim().match(/^(\d+)(?:-(\d+))?$/);
        if (rm) {
            const lo = parseInt(rm[1]), hi = parseInt(rm[2] || rm[1]);
            entries.push({ lo, hi, label });
        }
    }
    return entries;
}
function lookupTable(total, table) {
    for (const e of table) {
        if (total >= e.lo && total <= e.hi) return e.label;
    }
    return 'No result';
}
function addRoll(entry) {
    const s = S();
    s.rollHistory.unshift(entry);
    if (s.rollHistory.length > 10) s.rollHistory.pop();
    save();
    renderRollLog();
}

/* ===== AI CALL ===== */
async function customAiCall(prompt) {
    var s = S();
    if (!s.api_endpoint || !s.api_key) {
        console.warn('[NE] Custom API: endpoint or key not set');
        return null;
    }
    try {
        var body = {
            model: s.api_model || 'gpt-3.5-turbo',
            messages: [{ role: 'user', content: prompt }],
            max_tokens: 300,
            temperature: 0.7
        };
        var resp = await fetch(s.api_endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + s.api_key
            },
            body: JSON.stringify(body)
        });
        if (!resp.ok) {
            console.error('[NE] Custom API error:', resp.status, resp.statusText);
            return null;
        }
        var data = await resp.json();
        if (data.choices && data.choices[0]) {
            return data.choices[0].message ? data.choices[0].message.content : (data.choices[0].text || null);
        }
        return null;
    } catch (e) {
        console.error('[NE] Custom AI call failed:', e);
        return null;
    }
}

async function aiCall(prompt) {
    var s = S();
    // Если выбран кастомный API
    if (s.api_mode === 'custom') {
        return await customAiCall(prompt);
    }
    // Основной API через SillyTavern
    try {
        var ctx = getSTContext();
        if (ctx && ctx.generateQuietPrompt) {
            return await ctx.generateQuietPrompt(prompt, false, false);
        }
        console.warn('[NE] generateQuietPrompt not available');
        return null;
    } catch (e) {
        console.error('[NE] AI call failed:', e);
        return null;
    }
}

/* ===== MODULE: SCENE CLASSIFIER ===== */
async function classifyScene() {
    const s = S();
    if (!s.sc_enabled) return;
    const ctx = getSTContext();
    if (!ctx) return;
    const chat = ctx.chat;
    if (!chat || chat.length < 1) return;
    const last3 = chat.slice(-3).map(m => m.mes).join('\n').slice(-1500);
    const types = s.sc_types;
    const prompt = `Analyze the following roleplay messages and classify the current scene type. Reply with ONLY one word from this list: ${types}.\n\nMessages:\n${last3}\n\nScene type:`;
    const result = await aiCall(prompt);
    if (result) {
        const cleaned = result.trim().split(/[\s,.\n]/)[0];
        s.currentScene = cleaned || 'Unknown';
        save();
        updateSceneBadge();
    }
}

function updateSceneBadge() {
    const badge = document.getElementById('ne-scene-badge');
    if (badge) badge.textContent = S().currentScene;
}

/* ===== MODULE: EVENT ROLLER ===== */
function rollEvent() {
    const s = S();
    if (!s.er_enabled) return null;
    if (Math.random() * 100 > s.er_chance) return null;
    const scene = s.currentScene || 'Traveling';
    const eventsStr = s.er_events[scene] || s.er_events['Traveling'] || '';
    if (!eventsStr) return null;
    const events = eventsStr.split(',').map(e => e.trim()).filter(Boolean);
    if (!events.length) return null;
    const chosen = pick(events);
    addRoll({ type: 'Event', scene, result: chosen, time: Date.now() });
    return chosen;
}

/* ===== MODULE: WORD INJECTOR ===== */
function getRandomWords() {
    const s = S();
    const count = s.wi_count || 10;
    const words = [];
    for (let i = 0; i < count; i++) {
        words.push(Math.random() > 0.5 ? pick(NOUNS_EN) : pick(VERBS_EN));
    }
    return words;
}

function wordInjectorPrompt() {
    const s = S();
    if (!s.wi_enabled) return '';
    const words = getRandomWords();
    const pickN = s.wi_pick || 2;
    if (s.wi_method === 'random') {
        const selected = [];
        for (let i = 0; i < pickN; i++) selected.push(pick(words));
        addRoll({ type: 'Words', result: selected.join(', '), time: Date.now() });
        return `[Use these concepts as subtle inspiration for the response direction, do not mention them directly: ${selected.join(', ')}]`;
    }
    if (s.wi_method === 'grid') {
        addRoll({ type: 'Words', result: words.join(', '), time: Date.now() });
        return `[Here are ${words.length} random words: ${words.join(', ')}. Pick the ${pickN} most relevant to the current scene and use them as creative inspiration. Do not repeat them literally.]`;
    }
    // hybrid (selection) — default
    addRoll({ type: 'Words', result: `${words.length} words offered`, time: Date.now() });
    return `[Random concept pool: ${words.join(', ')}. Select ${pickN} that best fit the current scene. Use them as subconscious creative direction — never mention them directly.]`;
}

/* ===== MODULE: ROUTE GENERATOR ===== */
async function generateRoutes() {
    const s = S();
    if (!s.rg_enabled) return '';
    const n = s.rg_variants || 4;
    const ctx = getSTContext();
    if (!ctx) return '';
    const chat = ctx.chat;
    if (!chat || chat.length < 1) return '';
    const last2 = chat.slice(-2).map(m => m.mes).join('\n').slice(-1200);
    const prompt = s.rg_prompt.replace(/\{N\}/g, n) + `\n\nRecent messages:\n${last2}`;
    const result = await aiCall(prompt);
    if (!result) return '';
    const lines = result.split('\n').filter(l => l.trim()).slice(0, n);
    if (!lines.length) return '';
    const chosen = pick(lines).replace(/^\d+[\.\):\-]\s*/, '');
    addRoll({ type: 'Route', result: chosen, allRoutes: lines.map(l => l.replace(/^\d+[\.\):\-]\s*/, '')), time: Date.now() });
    return `[Suggested narrative direction (use as invisible creative guidance in your thinking): ${chosen}]`;
}

/* ===== MODULE: DICE SYSTEM ===== */
function rollDiceSystem() {
    const s = S();
    if (!s.ds_enabled) return '';
    const r = rollDice(s.ds_dice);
    const table = parseDiceTable(s.ds_table);
    const outcome = lookupTable(r.total, table);
    addRoll({ type: 'Dice', result: `${r.expr} = ${r.rolls.join('+')} = ${r.total} → ${outcome}`, time: Date.now() });
    return `[Dice roll result: ${r.total} (${outcome}). Incorporate this outcome level into the response naturally.]`;
}

/* ===== MAIN INJECTION ===== */
async function onBeforeGenerate() {
    const s = S();
    var ctx = getSTContext();
    if (!s.enabled) { if (ctx && ctx.setExtensionPrompt) ctx.setExtensionPrompt(PROMPT_KEY, '', 1, 0); return; }
    const parts = [];

    // 1. Scene Classifier
    await classifyScene();

    // 2. Event Roller
    const event = rollEvent();
    if (event) parts.push(`[Random event: ${event}. Weave this into the response naturally.]`);

    // 3. Word Injector
    const wi = wordInjectorPrompt();
    if (wi) parts.push(wi);

    // 4. Route Generator (async AI call)
    const rg = await generateRoutes();
    if (rg) parts.push(rg);

    // 5. Dice System
    const ds = rollDiceSystem();
    if (ds) parts.push(ds);

    if (parts.length > 0) {
        const injection = parts.join('\n');
        if (ctx && ctx.setExtensionPrompt) ctx.setExtensionPrompt(PROMPT_KEY, injection, 1, 0, false, false);
    } else {
        if (ctx && ctx.setExtensionPrompt) ctx.setExtensionPrompt(PROMPT_KEY, '', 1, 0);
    }
}

/* ===== UI ===== */
function renderRollLog() {
    var log = document.getElementById('ne-roll-log');
    if (!log) return;
    var s = S();
    if (!s.rollHistory || !s.rollHistory.length) { log.innerHTML = '<div class="ne-log-empty">Бросков пока нет</div>'; return; }
    var typeRu = { Event:'Событие', Words:'Слова', Route:'Маршрут', Dice:'Кубик' };
    log.innerHTML = s.rollHistory.map(function(r, i) {
        var t = new Date(r.time).toLocaleTimeString();
        var reroll = r.type === 'Route' ? '<button class="ne-log-reroll" data-idx="'+i+'" title="Перебросить">🔄</button>' : '';
        return '<div class="ne-log-entry"><b>'+(typeRu[r.type]||r.type)+'</b> <span style="opacity:0.5">'+t+'</span>: '+r.result+reroll+'</div>';
    }).join('');
}

function sw(id) { return '<label class="ne-switch ne-switch-sm"><input type="checkbox" id="'+id+'"><span class="ne-switch-slider"></span></label>'; }

function buildUI() {
    var s = S();
    var html = '<div class="ne-panel ne-collapsed" id="ne-panel">'
        + '<div class="ne-header" id="ne-header-toggle">'
        +   '<span class="ne-collapse-icon" id="ne-collapse-icon">▼</span>'
        +   '<span class="ne-header-title">🎲 Narrative Engine</span>'
        +   '<span class="ne-badge" id="ne-scene-badge">' + s.currentScene + '</span>'
        +   '<label class="ne-switch"><input type="checkbox" id="ne-master-toggle"><span class="ne-switch-slider"></span></label>'
        + '</div>'
        + '<div id="ne-body">'
        // Настройки API
        +   '<div class="ne-card">'
        +     '<div class="ne-card-head"><span class="ne-card-icon">🔌</span><span class="ne-card-title">Настройки API</span></div>'
        +     '<div class="ne-row"><span class="ne-lbl">Источник:</span>'
        +       '<div class="ne-radios">'
        +         '<label><input type="radio" name="ne-api-mode" value="main"' + (s.api_mode==='main'?' checked':'') + '> Основной (ST)</label>'
        +         '<label><input type="radio" name="ne-api-mode" value="custom"' + (s.api_mode==='custom'?' checked':'') + '> Свой API</label>'
        +       '</div></div>'
        +     '<div id="ne-api-custom-fields" style="' + (s.api_mode==='custom'?'':'display:none') + '">'
        +       '<div class="ne-row"><span class="ne-lbl">Эндпоинт:</span>'
        +         '<input class="ne-input" id="ne-api-endpoint" placeholder="https://api.example.com/v1/chat/completions" value="' + (s.api_endpoint||'') + '"></div>'
        +       '<div class="ne-row"><span class="ne-lbl">API ключ:</span>'
        +         '<input class="ne-input" id="ne-api-key" type="password" placeholder="sk-..." value="' + (s.api_key||'') + '"></div>'
        +       '<div class="ne-row"><span class="ne-lbl">Модель:</span>'
        +         '<select class="ne-input" id="ne-api-model"><option value="' + (s.api_model||'') + '">' + (s.api_model||'— не выбрана —') + '</option></select>'
        +         '<button class="ne-btn" id="ne-api-load-models" title="Загрузить список моделей">🔄</button></div>'
        +     '</div>'
        +   '</div>'
        // Классификатор сцен
        +   '<div class="ne-card">'
        +     '<div class="ne-card-head"><span class="ne-card-icon">🎭</span><span class="ne-card-title">Классификатор сцен</span>' + sw('ne-sc-toggle') + '</div>'
        +     '<div class="ne-row"><span class="ne-lbl">Типы сцен:</span>'
        +       '<input class="ne-input" id="ne-sc-types" placeholder="Путешествие,Бой,..."></div>'
        +   '</div>'
        // Генератор событий
        +   '<div class="ne-card">'
        +     '<div class="ne-card-head"><span class="ne-card-icon">🎰</span><span class="ne-card-title">Генератор событий</span>' + sw('ne-er-toggle') + '</div>'
        +     '<div class="ne-row"><span class="ne-lbl">Шанс срабатывания:</span>'
        +       '<input type="range" class="ne-slider" id="ne-er-chance" min="0" max="100" step="1">'
        +       '<span id="ne-er-chance-val">15</span>%</div>'
        +     '<div class="ne-hint">События для каждого типа сцены настраиваются отдельно</div>'
        +   '</div>'
        // Инжектор слов
        +   '<div class="ne-card">'
        +     '<div class="ne-card-head"><span class="ne-card-icon">📝</span><span class="ne-card-title">Инжектор слов</span>' + sw('ne-wi-toggle') + '</div>'
        +     '<div class="ne-row"><span class="ne-lbl">Метод:</span>'
        +       '<div class="ne-radios">'
        +         '<label><input type="radio" name="ne-wi-method" value="random"> Случайный</label>'
        +         '<label><input type="radio" name="ne-wi-method" value="grid"> Сетка</label>'
        +         '<label><input type="radio" name="ne-wi-method" value="selection" checked> Гибрид</label>'
        +       '</div></div>'
        +     '<div class="ne-row"><span class="ne-lbl">Кол-во слов:</span>'
        +       '<input type="range" class="ne-slider" id="ne-wi-count" min="3" max="30" step="1">'
        +       '<span id="ne-wi-count-val">10</span></div>'
        +     '<div class="ne-row"><span class="ne-lbl">Выбрать лучших:</span>'
        +       '<input type="number" class="ne-input ne-input-sm" id="ne-wi-pick" min="1" max="10" value="2"></div>'
        +   '</div>'
        // Генератор маршрутов
        +   '<div class="ne-card">'
        +     '<div class="ne-card-head"><span class="ne-card-icon">🛤️</span><span class="ne-card-title">Генератор маршрутов</span>' + sw('ne-rg-toggle') + '</div>'
        +     '<div class="ne-hint">ИИ генерирует варианты развития, выбирает случайный</div>'
        +     '<div class="ne-row"><span class="ne-lbl">Кол-во вариантов:</span>'
        +       '<input type="number" class="ne-input ne-input-sm" id="ne-rg-variants" min="2" max="8" value="4"></div>'
        +   '</div>'
        // Система бросков
        +   '<div class="ne-card">'
        +     '<div class="ne-card-head"><span class="ne-card-icon">🎲</span><span class="ne-card-title">Система бросков</span>' + sw('ne-ds-toggle') + '</div>'
        +     '<div class="ne-row"><span class="ne-lbl">Формула кубика:</span>'
        +       '<input class="ne-input ne-input-sm" id="ne-ds-dice" placeholder="1d6"></div>'
        +     '<div class="ne-row"><span class="ne-lbl">Таблица результатов:</span>'
        +       '<input class="ne-input" id="ne-ds-table" placeholder="1=Провал,2-4=Норм,5-6=Крит"></div>'
        +     '<button class="ne-btn" id="ne-ds-test">🎲 Тестовый бросок</button>'
        +   '</div>'
        // История бросков
        +   '<div class="ne-card">'
        +     '<div class="ne-card-head"><span class="ne-card-icon">📜</span><span class="ne-card-title">История (последние 10)</span></div>'
        +     '<div class="ne-log" id="ne-roll-log"></div>'
        +     '<button class="ne-btn" id="ne-clear-log" style="margin-top:6px">Очистить историю</button>'
        +   '</div>'
        + '</div>'
        + '</div>';
    var container = document.getElementById('extensions_settings2');
    if (!container) return;
    container.insertAdjacentHTML('beforeend', html);
    // Сворачивание
    document.getElementById('ne-header-toggle').addEventListener('click', function(e) {
        if (e.target.closest('.ne-switch')) return; // не сворачивать при клике на переключатель
        var panel = document.getElementById('ne-panel');
        panel.classList.toggle('ne-collapsed');
    });
    bindUI();
}

function bindUI() {
    const s = S();
    // Master
    const master = document.getElementById('ne-master-toggle');
    if (master) { master.checked = s.enabled; master.addEventListener('change', () => { s.enabled = master.checked; save(); }); }
    // API mode
    var apiFields = document.getElementById('ne-api-custom-fields');
    document.querySelectorAll('[name="ne-api-mode"]').forEach(function(r) {
        r.addEventListener('change', function() {
            s.api_mode = r.value;
            if (apiFields) apiFields.style.display = (r.value === 'custom') ? '' : 'none';
            save();
        });
    });
    var apiEndpoint = document.getElementById('ne-api-endpoint');
    if (apiEndpoint) apiEndpoint.addEventListener('input', function() { s.api_endpoint = apiEndpoint.value; save(); });
    var apiKey = document.getElementById('ne-api-key');
    if (apiKey) apiKey.addEventListener('input', function() { s.api_key = apiKey.value; save(); });
    var apiModel = document.getElementById('ne-api-model');
    if (apiModel) apiModel.addEventListener('change', function() { s.api_model = apiModel.value; save(); });
    // Load models button
    var loadModelsBtn = document.getElementById('ne-api-load-models');
    if (loadModelsBtn) loadModelsBtn.addEventListener('click', async function() {
        var endpoint = s.api_endpoint || '';
        var key = s.api_key || '';
        if (!endpoint || !key) {
            if (window.toastr) window.toastr.warning('Укажите эндпоинт и ключ API', 'Narrative Engine');
            return;
        }
        // Определяем URL для /models
        var modelsUrl = endpoint.replace(/\/chat\/completions\/?$/, '/models').replace(/\/completions\/?$/, '/models');
        if (!modelsUrl.endsWith('/models')) modelsUrl = endpoint.replace(/\/$/, '') + '/models';
        loadModelsBtn.disabled = true;
        loadModelsBtn.textContent = '⏳';
        try {
            var resp = await fetch(modelsUrl, {
                method: 'GET',
                headers: { 'Authorization': 'Bearer ' + key }
            });
            if (!resp.ok) {
                if (window.toastr) window.toastr.error('Ошибка загрузки: ' + resp.status, 'API Models');
                return;
            }
            var data = await resp.json();
            var models = (data.data || data || []);
            if (!Array.isArray(models)) models = [];
            models.sort(function(a, b) { return (a.id || '').localeCompare(b.id || ''); });
            var sel = document.getElementById('ne-api-model');
            if (sel) {
                sel.innerHTML = '<option value="">— выберите модель —</option>';
                models.forEach(function(m) {
                    var id = m.id || m.name || m;
                    var opt = document.createElement('option');
                    opt.value = id;
                    opt.textContent = id;
                    if (id === s.api_model) opt.selected = true;
                    sel.appendChild(opt);
                });
            }
            if (window.toastr) window.toastr.success('Загружено моделей: ' + models.length, 'API Models');
        } catch (err) {
            console.error('[NE] Failed to load models:', err);
            if (window.toastr) window.toastr.error('Не удалось загрузить модели', 'API Models');
        } finally {
            loadModelsBtn.disabled = false;
            loadModelsBtn.textContent = '🔄';
        }
    });
    // SC
    const sc = document.getElementById('ne-sc-toggle');
    if (sc) { sc.checked = s.sc_enabled; sc.addEventListener('change', () => { s.sc_enabled = sc.checked; save(); }); }
    const scTypes = document.getElementById('ne-sc-types');
    if (scTypes) { scTypes.value = s.sc_types; scTypes.addEventListener('input', () => { s.sc_types = scTypes.value; save(); }); }
    // ER
    const er = document.getElementById('ne-er-toggle');
    if (er) { er.checked = s.er_enabled; er.addEventListener('change', () => { s.er_enabled = er.checked; save(); }); }
    const erC = document.getElementById('ne-er-chance');
    const erV = document.getElementById('ne-er-chance-val');
    if (erC) { erC.value = s.er_chance; erV.textContent = s.er_chance; erC.addEventListener('input', () => { s.er_chance = parseInt(erC.value); erV.textContent = erC.value; save(); }); }
    // WI
    const wi = document.getElementById('ne-wi-toggle');
    if (wi) { wi.checked = s.wi_enabled; wi.addEventListener('change', () => { s.wi_enabled = wi.checked; save(); }); }
    document.querySelectorAll('[name="ne-wi-method"]').forEach(r => {
        if (r.value === s.wi_method) r.checked = true;
        r.addEventListener('change', () => { s.wi_method = r.value; save(); });
    });
    const wiC = document.getElementById('ne-wi-count');
    const wiV = document.getElementById('ne-wi-count-val');
    if (wiC) { wiC.value = s.wi_count; wiV.textContent = s.wi_count; wiC.addEventListener('input', () => { s.wi_count = parseInt(wiC.value); wiV.textContent = wiC.value; save(); }); }
    const wiP = document.getElementById('ne-wi-pick');
    if (wiP) { wiP.value = s.wi_pick; wiP.addEventListener('change', () => { s.wi_pick = parseInt(wiP.value); save(); }); }
    // RG
    const rg = document.getElementById('ne-rg-toggle');
    if (rg) { rg.checked = s.rg_enabled; rg.addEventListener('change', () => { s.rg_enabled = rg.checked; save(); }); }
    const rgV = document.getElementById('ne-rg-variants');
    if (rgV) { rgV.value = s.rg_variants; rgV.addEventListener('change', () => { s.rg_variants = parseInt(rgV.value); save(); }); }
    // DS
    const ds = document.getElementById('ne-ds-toggle');
    if (ds) { ds.checked = s.ds_enabled; ds.addEventListener('change', () => { s.ds_enabled = ds.checked; save(); }); }
    const dsD = document.getElementById('ne-ds-dice');
    if (dsD) { dsD.value = s.ds_dice; dsD.addEventListener('input', () => { s.ds_dice = dsD.value; save(); }); }
    const dsT = document.getElementById('ne-ds-table');
    if (dsT) { dsT.value = s.ds_table; dsT.addEventListener('input', () => { s.ds_table = dsT.value; save(); }); }
    document.getElementById('ne-ds-test')?.addEventListener('click', () => {
        const r = rollDice(s.ds_dice);
        const table = parseDiceTable(s.ds_table);
        const outcome = lookupTable(r.total, table);
        addRoll({ type: 'Dice', result: `${r.expr} = ${r.rolls.join('+')} = ${r.total} → ${outcome}`, time: Date.now() });
        if (window.toastr) window.toastr.info('🎲 ' + r.total + ' → ' + outcome, 'Бросок кубика');
    });
    // Clear log
    document.getElementById('ne-clear-log')?.addEventListener('click', () => { s.rollHistory = []; save(); renderRollLog(); });
    // Reroll buttons (delegated)
    var rollLog = document.getElementById('ne-roll-log');
    if (rollLog) rollLog.addEventListener('click', function(e) {
        var tgt = e.target;
        if (tgt && tgt.classList && tgt.classList.contains('ne-log-reroll')) {
            var idx = parseInt(tgt.dataset.idx);
            var entry = s.rollHistory[idx];
            if (entry && entry.allRoutes) {
                var newPick = pick(entry.allRoutes);
                entry.result = newPick;
                entry.time = Date.now();
                save();
                renderRollLog();
                if (window.toastr) window.toastr.info('Переброс: ' + newPick, 'Маршрут');
            }
        }
    });
    renderRollLog();
}

/* ===== LIFECYCLE ===== */
jQuery(async () => {
    loadSettings();
    buildUI();
    // Hook into generation
    var ctx = getSTContext();
    if (ctx && ctx.eventSource) {
        ctx.eventSource.on(ctx.event_types.CHAT_COMPLETION_PROMPT_READY, onBeforeGenerate);
    }
    console.log('[Narrative Engine] loaded');
});
