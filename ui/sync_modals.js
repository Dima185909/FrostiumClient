
(() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toast = (m) => { if (typeof showToast === "function") showToast(m); };
  const api = () => window.pywebview && window.pywebview.api;

  const _syncLang = () => {
    const raw = (document.documentElement.lang || "ru").toLowerCase().slice(0, 2);
    if (raw === "uk" || raw === "ru" || raw === "en") return raw;
    return "en";
  };
  const _tr = (key, ...args) => {
    const S = window.SYNC_I18N;
    if (!S) return key;
    const l = _syncLang();
    const v = (S.ui[l] && S.ui[l][key]) ?? S.ui.en[key] ?? S.ui.ru[key] ?? key;
    return typeof v === "function" ? v(...args) : v;
  };
  const _trOpt = (o) => {
    const S = window.SYNC_I18N;
    const l = _syncLang();
    if (!S || l === "ru") return { title: o.title, desc: o.desc };
    const hit = (S.opts[l] && S.opts[l][o.key]) || (S.opts.en && S.opts.en[o.key]);
    if (hit) return { title: hit[0], desc: hit[1] };
    return { title: o.title, desc: o.desc };
  };
  const _trSel = (lbl) => {
    const S = window.SYNC_I18N;
    const l = _syncLang();
    if (!S || l === "ru") return lbl;
    return (S.sel[l] && S.sel[l][lbl]) || (S.sel.en && S.sel.en[lbl]) || lbl;
  };

  const applySyncStaticLang = () => {
    const setText = (sel, val) => { const el = document.querySelector(sel); if (el) el.textContent = val; };
    const setPh = (sel, val) => { const el = document.querySelector(sel); if (el) el.placeholder = val; };
    setText("#syncOptionsModal .modal-head h3", _tr("m_opts_title"));
    setText("#syncOptionsModal .modal-head p", _tr("m_opts_sub"));
    setPh("#syncOptsSearch", _tr("opts_search"));
    ["skin", "graphics", "language", "sound", "controls", "chat", "accessibility", "network", "custom"].forEach((c) => {
      setText(`[data-sync-cat="${c}"]`, _tr(`cat_${c}`));
    });
    setText("#cancelSyncOptionsBtn", _tr("cancel"));
    setText("#saveSyncOptionsBtn", _tr("save"));

    setText("#syncServersModal .modal-head h3", _tr("m_srv_title"));
    setText("#syncServersModal .modal-head p", _tr("m_srv_sub"));
    setPh("#syncSrvSearch", _tr("srv_search"));
    setText('[data-srv-filter="all"]', _tr("f_all"));
    setText('[data-srv-filter="online"]', _tr("f_online"));
    setText('[data-srv-filter="offline"]', _tr("f_offline"));
    setText("#syncSrvRefreshBtn", _tr("srv_refresh"));
    const srvCols = document.querySelectorAll("#syncServersModal .sync-table-head span");
    if (srvCols.length >= 3) {
      srvCols[0].textContent = _tr("srv_col_srv");
      srvCols[1].textContent = _tr("srv_col_st");
      srvCols[2].textContent = _tr("srv_col_act");
    }

    setText("#syncRpModalTitle", _tr("m_rp_title"));
    setText("#syncRpModalSub", _tr("m_rp_sub"));
    setPh("#syncRpSearch", _tr("rp_search"));
    setText('[data-rp-filter="all"]', _tr("f_all"));
    setText('[data-rp-filter="on"]', _tr("f_on"));
    setText('[data-rp-filter="off"]', _tr("f_off"));
    setText("#syncRpPickSourceBtn", _tr("rp_import"));
    setText("#cancelSyncRpSourceBtn", _tr("cancel"));
    setText("#seedSyncRpBtn", _tr("rp_sync_btn"));

    setText("#syncCmdModal .modal-head h3", _tr("m_cmd_title"));
    setText("#syncCmdModal .modal-head p", _tr("m_cmd_sub"));
    setText("#cancelSyncCmdBtn", _tr("cancel"));
    setText("#saveSyncCmdBtn", _tr("save"));

    document.querySelectorAll(".sync-edit-btn").forEach((b) => { b.title = _tr("edit_title"); });
  };

  const MC_LANGS = [
    ["ru_ru", "Русский (Россия)"],
    ["uk_ua", "Українська (Україна)"],
    ["en_us", "English (US)"],
    ["en_gb", "English (UK)"],
    ["af_za", "Afrikaans (Suid-Afrika)"],
    ["ar_sa", "العربية (العالم العربي)"],
    ["ast_es", "Asturianu (Asturies)"],
    ["az_az", "Azərbaycanca (Azərbaycan)"],
    ["ba_ru", "Башҡортса (Башҡортостан)"],
    ["bar", "Boarisch (Bayern)"],
    ["be_by", "Беларуская (Беларусь)"],
    ["bg_bg", "Български (България)"],
    ["br_fr", "Brezhoneg (Breizh)"],
    ["brb", "Braobans (Braobant)"],
    ["bs_ba", "Bosanski (Bosna i Hercegovina)"],
    ["ca_es", "Català (Catalunya)"],
    ["cs_cz", "Čeština (Česko)"],
    ["cy_gb", "Cymraeg (Cymru)"],
    ["da_dk", "Dansk (Danmark)"],
    ["de_at", "Österreichisches Deitsch (Österreich)"],
    ["de_ch", "Schwiizerdutsch (Schwiiz)"],
    ["de_de", "Deutsch (Deutschland)"],
    ["el_gr", "Ελληνικά (Ελλάδα)"],
    ["en_au", "English (Australia)"],
    ["en_ca", "English (Canada)"],
    ["en_nz", "English (New Zealand)"],
    ["en_pt", "Pirate Speak (The Seven Seas)"],
    ["en_ud", "ɥsᴉꞁᵷuƎ (uʍoᗡ ǝpᴉsd∩)"],
    ["enp", "Anglish (Foroned Kingdom)"],
    ["enws", "Shakespearean English (Kingdom of England)"],
    ["eo_uy", "Esperanto"],
    ["es_ar", "Español (Argentina)"],
    ["es_cl", "Español (Chile)"],
    ["es_ec", "Español (Ecuador)"],
    ["es_es", "Español (España)"],
    ["es_mx", "Español (México)"],
    ["es_uy", "Español (Uruguay)"],
    ["es_ve", "Español (Venezuela)"],
    ["esan", "Andalûh (Andalucía)"],
    ["et_ee", "Eesti (Eesti)"],
    ["eu_es", "Euskara (Euskal Herria)"],
    ["fa_ir", "فارسی (ایران)"],
    ["fi_fi", "Suomi (Suomi)"],
    ["fil_ph", "Filipino (Pilipinas)"],
    ["fo_fo", "Føroyskt (Føroyar)"],
    ["fr_ca", "Français (Canada)"],
    ["fr_fr", "Français (France)"],
    ["fra_de", "Fränggisch (Franggn)"],
    ["fur_it", "Furlan (Friûl)"],
    ["fy_nl", "Frysk (Fryslân)"],
    ["ga_ie", "Gaeilge (Éire)"],
    ["gd_gb", "Gàidhlig (Alba)"],
    ["gl_es", "Galego (Galicia)"],
    ["hal_ua", "Галицька (Україна)"],
    ["haw_us", "ʻŌlelo Hawaiʻi (Hawaiʻi)"],
    ["he_il", "עברית (ישראל)"],
    ["hi_in", "हिन्दी (भारत)"],
    ["hr_hr", "Hrvatski (Hrvatska)"],
    ["hu_hu", "Magyar (Magyarország)"],
    ["hy_am", "Հայերեն (Հայաստան)"],
    ["id_id", "Bahasa Indonesia (Indonesia)"],
    ["ig_ng", "Igbo (Naịjịrịa)"],
    ["io_en", "Ido"],
    ["is_is", "Íslenska (Ísland)"],
    ["isv", "Medžuslovjansky"],
    ["it_it", "Italiano (Italia)"],
    ["ja_jp", "日本語 (日本)"],
    ["jbo_en", "la .lojban."],
    ["ka_ge", "ქართული (საქართველო)"],
    ["kk_kz", "Қазақша (Қазақстан)"],
    ["kn_in", "ಕನ್ನಡ (ಭಾರತ)"],
    ["ko_kr", "한국어 (대한민국)"],
    ["ksh", "Kölsch/Ripoarisch"],
    ["kw_gb", "Kernewek (Kernow)"],
    ["la_la", "Latina (Latium)"],
    ["lb_lu", "Lëtzebuergesch (Lëtzebuerg)"],
    ["li_li", "Limburgs (Limburg)"],
    ["lmo", "Lombard (Lombardia)"],
    ["lo_la", "ລາວ (ປະເທດລາວ)"],
    ["lol_us", "LOLCAT (Kingdom of Cats)"],
    ["lt_lt", "Lietuvių (Lietuva)"],
    ["lv_lv", "Latviešu (Latvija)"],
    ["lzh", "文言（華夏）"],
    ["mk_mk", "Македонски (Северна Македонија)"],
    ["mn_mn", "Монгол (Монгол)"],
    ["ms_my", "Bahasa Melayu (Malaysia)"],
    ["mt_mt", "Malti (Malta)"],
    ["nah", "Mēxikatlahtōlli (Mēxiko)"],
    ["nds_de", "Platdüütsk"],
    ["nl_be", "Vlaams (België)"],
    ["nl_nl", "Nederlands (Nederland)"],
    ["nn_no", "Norsk nynorsk (Noreg)"],
    ["no_no", "Norsk bokmål (Norge)"],
    ["oc_fr", "Occitan"],
    ["ovd", "Övdalsk (Sverige)"],
    ["pl_pl", "Polski (Polska)"],
    ["pt_br", "Português (Brasil)"],
    ["pt_pt", "Português (Portugal)"],
    ["qya_aa", "Quenya (Arda)"],
    ["ro_ro", "Română (România)"],
    ["rpr", "Дореформенный русскiй"],
    ["ry_ua", "Руснацькый (Пудкарпатя, Украина)"],
    ["sah_sah", "Сахалыы (Саха Сирэ)"],
    ["se_no", "Davvisámegiella"],
    ["sk_sk", "Slovenčina (Slovensko)"],
    ["sl_si", "Slovenščina (Slovenija)"],
    ["so_so", "Af-Soomaali (Soomaaliya)"],
    ["sq_al", "Shqip (Shqipëria)"],
    ["sr_cs", "Srpski (Srbija)"],
    ["sr_sp", "Српски (Србија)"],
    ["sv_se", "Svenska (Sverige)"],
    ["sxu", "Säggs'sch"],
    ["szl", "Ślōnskŏ (Gōrny Ślōnsk)"],
    ["ta_in", "தமிழ் (இந்தியா)"],
    ["th_th", "ไทย (ประเทศไทย)"],
    ["tl_ph", "Tagalog (Pilipinas)"],
    ["tlh_aa", "tlhIngan Hol (tlhIngan wo')"],
    ["tok", "toki pona"],
    ["tr_tr", "Türkçe (Türkiye)"],
    ["tt_ru", "Татарча (Татарстан)"],
    ["val_es", "Valencià (País Valencià)"],
    ["vec_it", "Vèneto (Veneto)"],
    ["vi_vn", "Tiếng Việt (Việt Nam)"],
    ["vp_vl", "Viossa"],
    ["yi_de", "ייִדיש (אשכנזיש יידן)"],
    ["yo_ng", "Yorùbá (Nàìjíríà)"],
    ["zh_cn", "简体中文 (中国)"],
    ["zh_hk", "繁體中文 (香港特別行政區)"],
    ["zh_tw", "繁體中文 (台灣)"],
    ["zlm_arab", "بهاس ملايو (جاوي)"],
  ];

  const OPT_SCHEMA = [

    { key: "mainHand", cat: "skin", type: "select", title: "Ведущая рука", desc: "Основная рука персонажа", opts: [["left", "Левая"], ["right", "Правая"]], def: "right" },
    { key: "modelPart_cape", cat: "skin", type: "bool", title: "Плащ", desc: "Показывать плащ и текстуру элитр", def: "true" },
    { key: "modelPart_hat", cat: "skin", type: "bool", title: "Шляпа / шлем (2-й слой)", desc: "Показывать внешний слой головы", def: "true" },
    { key: "modelPart_jacket", cat: "skin", type: "bool", title: "Куртка (2-й слой)", desc: "Показывать внешний слой торса", def: "true" },
    { key: "modelPart_left_sleeve", cat: "skin", type: "bool", title: "Левый рукав", desc: "Внешний слой левой руки", def: "true" },
    { key: "modelPart_right_sleeve", cat: "skin", type: "bool", title: "Правый рукав", desc: "Внешний слой правой руки", def: "true" },
    { key: "modelPart_left_pants_leg", cat: "skin", type: "bool", title: "Левая штанина", desc: "Внешний слой левой ноги", def: "true" },
    { key: "modelPart_right_pants_leg", cat: "skin", type: "bool", title: "Правая штанина", desc: "Внешний слой правой ноги", def: "true" },

    { key: "fov", cat: "graphics", type: "range", title: "Поле зрения", desc: "Угол обзора камеры (FOV)", min: 30, max: 110, step: 1, minLbl: "30", maxLbl: "110", def: "0.0", toUi: (v) => Math.round(70 + Number(v) * 40), fromUi: (v) => ((Number(v) - 70) / 40).toFixed(4) },
    { key: "graphicsMode", cat: "graphics", type: "select", title: "Графика", desc: "Баланс качества картинки и FPS", opts: [["0", "Быстрая"], ["1", "Красивая"], ["2", "Потрясающая"]], def: "1" },
    { key: "ao", cat: "graphics", type: "select", title: "Мягкое освещение", desc: "Плавные тени на блоках", opts: [["false", "Выкл."], ["true", "Вкл."]], def: "true" },
    { key: "gamma", cat: "graphics", type: "range", title: "Яркость", desc: "Освещённость тёмных мест", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "0.5", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "renderDistance", cat: "graphics", type: "range", title: "Дальность прорисовки", desc: "Сколько чанков видно вокруг", min: 2, max: 64, step: 1, minLbl: "2", maxLbl: "64", def: "12" },
    { key: "simulationDistance", cat: "graphics", type: "range", title: "Дистанция симуляции", desc: "На каком расстоянии работают мобы и механизмы", min: 2, max: 64, step: 1, minLbl: "2", maxLbl: "64", def: "10" },
    { key: "entityDistanceScaling", cat: "graphics", type: "range", title: "Расстояние до сущностей", desc: "Множитель дальности видимости мобов", min: 0.5, max: 5, step: 0.25, minLbl: "0.5", maxLbl: "5", def: "1" },
    { key: "guiScale", cat: "graphics", type: "range", title: "Масштаб интерфейса", desc: "Размер меню и хотбара (0 = авто)", min: 0, max: 8, step: 1, minLbl: "0", maxLbl: "8", def: "0" },
    { key: "particles", cat: "graphics", type: "select", title: "Частицы", desc: "Количество визуальных эффектов", opts: [["0", "Все"], ["1", "Меньше"], ["2", "Минимум"]], def: "0" },
    { key: "renderClouds", cat: "graphics", type: "select", title: "Облака", desc: "Отображение облаков в небе", opts: [["false", "Выкл."], ["fast", "Быстро"], ["true", "Красиво"]], def: "true" },
    { key: "cloudRange", cat: "graphics", type: "number", title: "Дальность облаков", desc: "Радиус прорисовки облаков", def: "128" },
    { key: "entityShadows", cat: "graphics", type: "bool", title: "Тени сущностей", desc: "Тени под игроками и мобами", def: "true" },
    { key: "bobView", cat: "graphics", type: "bool", title: "Покачивание камеры", desc: "Движение камеры при ходьбе", def: "true" },
    { key: "enableVsync", cat: "graphics", type: "bool", title: "Вертикальная синхронизация", desc: "Ограничивает FPS под герцовку монитора", def: "true" },
    { key: "fullscreen", cat: "graphics", type: "bool", title: "Полноэкранный режим", desc: "Запускать игру на весь экран", def: "false" },
    { key: "maxFps", cat: "graphics", type: "range", title: "Максимум FPS", desc: "260 = без ограничения", min: 10, max: 260, step: 10, minLbl: "10", maxLbl: "260", def: "120" },
    { key: "inactivityFpsLimit", cat: "graphics", type: "select", title: "Снижение FPS при простое", desc: "Экономит ресурсы в простое или свернутом окне", opts: [["afk", "При бездействии"], ["minimized", "Когда свёрнуто"]], def: "afk" },
    { key: "mipmapLevels", cat: "graphics", type: "range", title: "MIP-текстурирование", desc: "Сглаживание текстур на расстоянии", min: 0, max: 4, step: 1, minLbl: "0", maxLbl: "4", def: "4" },
    { key: "biomeBlendRadius", cat: "graphics", type: "range", title: "Смешивание биомов", desc: "Плавность переходов цвета травы и воды", min: 0, max: 7, step: 1, minLbl: "0", maxLbl: "7", def: "2" },
    { key: "prioritizeChunkUpdates", cat: "graphics", type: "select", title: "Приоритет обновления чанков", desc: "Как быстро прогружаются изменения", opts: [["0", "Нет"], ["1", "Ближние"], ["2", "Игрок"]], def: "0" },
    { key: "attackIndicator", cat: "graphics", type: "select", title: "Индикатор атаки", desc: "Где показывать перезарядку удара", opts: [["0", "Выкл."], ["1", "Под прицелом"], ["2", "Сбоку хотбара"]], def: "1" },
    { key: "reducedDebugInfo", cat: "graphics", type: "bool", title: "Уменьшенный экран F3", desc: "Скрывает лишние строки отладки", def: "false" },
    { key: "cutoutLeaves", cat: "graphics", type: "bool", title: "Прозрачная листва", desc: "Просвечивающие листья деревьев", def: "true" },
    { key: "improvedTransparency", cat: "graphics", type: "bool", title: "Улучшенная прозрачность", desc: "Корректный рендер стекла и воды", def: "false" },
    { key: "vignette", cat: "graphics", type: "bool", title: "Виньетка", desc: "Затемнение краёв экрана", def: "true" },
    { key: "weatherRadius", cat: "graphics", type: "number", title: "Радиус погоды", desc: "Дальность отображения дождя и снега", def: "10" },
    { key: "heldItemTooltips", cat: "graphics", type: "bool", title: "Подсказки предмета в руке", desc: "Название предмета над хотбаром", def: "true" },

    { key: "lang", cat: "language", type: "lang_search", title: "Язык", desc: "Язык интерфейса и предметов в Minecraft", opts: MC_LANGS, def: "ru_ru" },
    { key: "forceUnicodeFont", cat: "language", type: "bool", title: "Принудительный шрифт Unicode", desc: "Использовать тонкий системный шрифт", def: "false" },
    { key: "japaneseGlyphVariants", cat: "language", type: "bool", title: "Японские варианты глифов", desc: "Отображение символов для японского языка", def: "false" },

    { key: "directionalAudio", cat: "sound", type: "bool", title: "Направленный звук", desc: "Объёмное позиционирование звуков (HRTF)", def: "false" },
    { key: "musicToast", cat: "sound", type: "select", title: "Уведомления о музыке", desc: "Показывать название трека в углу", opts: [["never", "Никогда"], ["pause", "В паузе"], ["always", "Всегда"]], def: "never" },
    { key: "musicFrequency", cat: "sound", type: "select", title: "Частота музыки", desc: "Как часто запускается фоновая музыка", opts: [["default", "По умолчанию"], ["frequent", "Часто"], ["constant", "Постоянно"]], def: "default" },
    { key: "soundCategory_master", cat: "sound", type: "range", title: "Общая громкость", desc: "Главный регулятор звука", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "soundCategory_music", cat: "sound", type: "range", title: "Музыка", desc: "Фоновая музыка", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "soundCategory_record", cat: "sound", type: "range", title: "Проигрыватель / нотные блоки", desc: "Пластинки и музыкальные блоки", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "soundCategory_weather", cat: "sound", type: "range", title: "Погода", desc: "Дождь и гром", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "soundCategory_block", cat: "sound", type: "range", title: "Блоки", desc: "Шаги и разрушение блоков", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "soundCategory_hostile", cat: "sound", type: "range", title: "Враждебные мобы", desc: "Зомби, криперы, скелеты", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "soundCategory_neutral", cat: "sound", type: "range", title: "Мирные мобы", desc: "Животные и жители", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "soundCategory_player", cat: "sound", type: "range", title: "Игроки", desc: "Действия игроков", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "soundCategory_ambient", cat: "sound", type: "range", title: "Окружение / атмосфера", desc: "Пещеры и звуки мира", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "soundCategory_voice", cat: "sound", type: "range", title: "Голос и речь", desc: "Голосовой чат и озвучка", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "soundCategory_ui", cat: "sound", type: "range", title: "Интерфейс", desc: "Клики по кнопкам в меню", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },

    { key: "mouseSensitivity", cat: "controls", type: "range", title: "Чувствительность мыши", desc: "Скорость поворота камеры", min: 0, max: 200, step: 1, minLbl: "0", maxLbl: "200 %", def: "0.5", toUi: (v) => Math.round(Number(v) * 200), fromUi: (v) => (Number(v) / 200).toFixed(4) },
    { key: "invertYMouse", cat: "controls", type: "bool", title: "Инверсия мыши по Y", desc: "Инвертирует вертикальное движение мыши", def: "false" },
    { key: "invertXMouse", cat: "controls", type: "bool", title: "Инверсия мыши по X", desc: "Инвертирует горизонтальное движение мыши", def: "false" },
    { key: "autoJump", cat: "controls", type: "bool", title: "Автопрыжок", desc: "Автоматически прыгать на блоки высотой 1", def: "false" },
    { key: "toggleCrouch", cat: "controls", type: "bool", title: "Присед по нажатию", desc: "Не нужно держать Shift", def: "false" },
    { key: "toggleSprint", cat: "controls", type: "bool", title: "Бег по нажатию", desc: "Не нужно держать Ctrl", def: "false" },
    { key: "toggleAttack", cat: "controls", type: "bool", title: "Переключение атаки", desc: "Нажатие включает/выключает атаку", def: "false" },
    { key: "toggleUse", cat: "controls", type: "bool", title: "Переключение использования", desc: "Нажатие включает/выключает ПКМ", def: "false" },
    { key: "discrete_mouse_scroll", cat: "controls", type: "bool", title: "Дискретная прокрутка", desc: "Каждый щелчок колёсика = один шаг", def: "false" },
    { key: "mouseWheelSensitivity", cat: "controls", type: "number", title: "Чувствительность колёсика", desc: "Множитель прокрутки", def: "1" },
    { key: "rawMouseInput", cat: "controls", type: "bool", title: "Прямой ввод мыши", desc: "Без ускорения Windows", def: "true" },
    { key: "touchscreen", cat: "controls", type: "bool", title: "Режим сенсорного экрана", desc: "Для планшетов и тачскринов", def: "false" },
    { key: "allowCursorChanges", cat: "controls", type: "bool", title: "Разрешить смену курсора", desc: "Игра меняет форму указателя", def: "true" },
    { key: "sprintWindow", cat: "controls", type: "number", title: "Интервал бега", desc: "Окно двойного нажатия W (в тиках)", def: "7" },
    { key: "operatorItemsTab", cat: "controls", type: "bool", title: "Вкладка предметов оператора", desc: "Командные блоки в креативе", def: "false" },

    { key: "key_key.forward", cat: "controls", type: "keybind", title: "Движение вперёд", desc: "Клавиша", def: "key.keyboard.w" },
    { key: "key_key.left", cat: "controls", type: "keybind", title: "Движение влево", desc: "Клавиша", def: "key.keyboard.a" },
    { key: "key_key.back", cat: "controls", type: "keybind", title: "Движение назад", desc: "Клавиша", def: "key.keyboard.s" },
    { key: "key_key.right", cat: "controls", type: "keybind", title: "Движение вправо", desc: "Клавиша", def: "key.keyboard.d" },
    { key: "key_key.jump", cat: "controls", type: "keybind", title: "Прыжок", desc: "Клавиша", def: "key.keyboard.space" },
    { key: "key_key.sneak", cat: "controls", type: "keybind", title: "Красться", desc: "Клавиша", def: "key.keyboard.left.shift" },
    { key: "key_key.sprint", cat: "controls", type: "keybind", title: "Бег", desc: "Клавиша", def: "key.keyboard.left.control" },
    { key: "key_key.inventory", cat: "controls", type: "keybind", title: "Инвентарь", desc: "Клавиша", def: "key.keyboard.e" },
    { key: "key_key.swapOffhand", cat: "controls", type: "keybind", title: "Поменять предметы в руках", desc: "Клавиша", def: "key.keyboard.f" },
    { key: "key_key.drop", cat: "controls", type: "keybind", title: "Выбросить предмет", desc: "Клавиша", def: "key.keyboard.q" },
    { key: "key_key.use", cat: "controls", type: "keybind", title: "Использовать предмет", desc: "Кнопка / клавиша", def: "key.mouse.right" },
    { key: "key_key.attack", cat: "controls", type: "keybind", title: "Атака", desc: "Кнопка / клавиша", def: "key.mouse.left" },
    { key: "key_key.pickItem", cat: "controls", type: "keybind", title: "Выбрать блок", desc: "Кнопка / клавиша", def: "key.mouse.middle" },
    { key: "key_key.chat", cat: "controls", type: "keybind", title: "Открыть чат", desc: "Клавиша", def: "key.keyboard.t" },
    { key: "key_key.playerlist", cat: "controls", type: "keybind", title: "Список игроков", desc: "Клавиша", def: "key.keyboard.tab" },
    { key: "key_key.command", cat: "controls", type: "keybind", title: "Команда", desc: "Клавиша", def: "key.keyboard.slash" },
    { key: "key_key.screenshot", cat: "controls", type: "keybind", title: "Снимок экрана", desc: "Клавиша", def: "key.keyboard.f2" },
    { key: "key_key.togglePerspective", cat: "controls", type: "keybind", title: "Переключить перспективу", desc: "Клавиша", def: "key.keyboard.f5" },
    { key: "key_key.fullscreen", cat: "controls", type: "keybind", title: "Полный экран", desc: "Клавиша", def: "key.keyboard.f11" },
    { key: "key_key.advancements", cat: "controls", type: "keybind", title: "Достижения", desc: "Клавиша", def: "key.keyboard.l" },
    { key: "key_key.smoothCamera", cat: "controls", type: "keybind", title: "Режим кинокамеры", desc: "Клавиша", def: "key.keyboard.unknown" },
    { key: "key_key.spectatorOutlines", cat: "controls", type: "keybind", title: "Подсветка наблюдателей", desc: "Клавиша", def: "key.keyboard.unknown" },
    { key: "key_key.saveToolbarActivator", cat: "controls", type: "keybind", title: "Сохранить панель креатива", desc: "Клавиша", def: "key.keyboard.c" },
    { key: "key_key.loadToolbarActivator", cat: "controls", type: "keybind", title: "Загрузить панель креатива", desc: "Клавиша", def: "key.keyboard.x" },
    { key: "key_key.socialInteractions", cat: "controls", type: "keybind", title: "Социальные взаимодействия", desc: "Клавиша", def: "key.keyboard.p" },
    { key: "key_key.quickActions", cat: "controls", type: "keybind", title: "Быстрые действия", desc: "Клавиша", def: "key.keyboard.g" },
    { key: "key_key.toggleGui", cat: "controls", type: "keybind", title: "Скрыть/показать интерфейс", desc: "Клавиша", def: "key.keyboard.f1" },
    { key: "key_key.toggleSpectatorShaderEffects", cat: "controls", type: "keybind", title: "Шейдеры наблюдателя", desc: "Клавиша", def: "key.keyboard.f4" },

    { key: "key_key.hotbar.1", cat: "controls", type: "keybind", title: "Слот быстрого доступа 1", desc: "Клавиша", def: "key.keyboard.1" },
    { key: "key_key.hotbar.2", cat: "controls", type: "keybind", title: "Слот быстрого доступа 2", desc: "Клавиша", def: "key.keyboard.2" },
    { key: "key_key.hotbar.3", cat: "controls", type: "keybind", title: "Слот быстрого доступа 3", desc: "Клавиша", def: "key.keyboard.3" },
    { key: "key_key.hotbar.4", cat: "controls", type: "keybind", title: "Слот быстрого доступа 4", desc: "Клавиша", def: "key.keyboard.4" },
    { key: "key_key.hotbar.5", cat: "controls", type: "keybind", title: "Слот быстрого доступа 5", desc: "Клавиша", def: "key.keyboard.5" },
    { key: "key_key.hotbar.6", cat: "controls", type: "keybind", title: "Слот быстрого доступа 6", desc: "Клавиша", def: "key.keyboard.6" },
    { key: "key_key.hotbar.7", cat: "controls", type: "keybind", title: "Слот быстрого доступа 7", desc: "Клавиша", def: "key.keyboard.7" },
    { key: "key_key.hotbar.8", cat: "controls", type: "keybind", title: "Слот быстрого доступа 8", desc: "Клавиша", def: "key.keyboard.8" },
    { key: "key_key.hotbar.9", cat: "controls", type: "keybind", title: "Слот быстрого доступа 9", desc: "Клавиша", def: "key.keyboard.9" },

    { key: "key_key.debug.overlay", cat: "controls", type: "keybind", title: "Наложение отладки", desc: "F3", def: "key.keyboard.f3" },
    { key: "key_key.debug.modifier", cat: "controls", type: "keybind", title: "Модификатор отладки", desc: "F3", def: "key.keyboard.f3" },
    { key: "key_key.debug.reloadChunk", cat: "controls", type: "keybind", title: "Перезагрузить чанки", desc: "F3 + клавиша", def: "key.keyboard.a" },
    { key: "key_key.debug.showHitboxes", cat: "controls", type: "keybind", title: "Показывать хитбоксы", desc: "F3 + клавиша", def: "key.keyboard.b" },
    { key: "key_key.debug.clearChat", cat: "controls", type: "keybind", title: "Очистить чат", desc: "F3 + клавиша", def: "key.keyboard.d" },
    { key: "key_key.debug.crash", cat: "controls", type: "keybind", title: "Спровоцировать сбой", desc: "F3 + клавиша", def: "key.keyboard.c" },
    { key: "key_key.debug.showChunkBorders", cat: "controls", type: "keybind", title: "Границы чанков", desc: "F3 + клавиша", def: "key.keyboard.g" },
    { key: "key_key.debug.showAdvancedTooltips", cat: "controls", type: "keybind", title: "Дополнительные подсказки", desc: "F3 + клавиша", def: "key.keyboard.h" },
    { key: "key_key.debug.copyRecreateCommand", cat: "controls", type: "keybind", title: "Копировать команду создания", desc: "F3 + клавиша", def: "key.keyboard.i" },
    { key: "key_key.debug.spectate", cat: "controls", type: "keybind", title: "Наблюдать за сущностью", desc: "F3 + клавиша", def: "key.keyboard.n" },
    { key: "key_key.debug.switchGameMode", cat: "controls", type: "keybind", title: "Переключить режим игры", desc: "F3 + клавиша", def: "key.keyboard.f4" },
    { key: "key_key.debug.debugOptions", cat: "controls", type: "keybind", title: "Опции отладки", desc: "F3 + клавиша", def: "key.keyboard.f6" },
    { key: "key_key.debug.focusPause", cat: "controls", type: "keybind", title: "Пауза при потере фокуса", desc: "F3 + клавиша", def: "key.keyboard.p" },
    { key: "key_key.debug.dumpDynamicTextures", cat: "controls", type: "keybind", title: "Dump динамических текстур", desc: "F3 + клавиша", def: "key.keyboard.s" },
    { key: "key_key.debug.reloadResourcePacks", cat: "controls", type: "keybind", title: "Перезагрузить текстурпаки", desc: "F3 + клавиша", def: "key.keyboard.t" },
    { key: "key_key.debug.profiling", cat: "controls", type: "keybind", title: "Начать профилирование", desc: "F3 + клавиша", def: "key.keyboard.l" },
    { key: "key_key.debug.copyLocation", cat: "controls", type: "keybind", title: "Копировать координаты", desc: "F3 + клавиша", def: "key.keyboard.c" },
    { key: "key_key.debug.dumpVersion", cat: "controls", type: "keybind", title: "Dump версии", desc: "F3 + клавиша", def: "key.keyboard.v" },
    { key: "key_key.debug.profilingChart", cat: "controls", type: "keybind", title: "График профилирования", desc: "F3 + клавиша", def: "key.keyboard.1" },
    { key: "key_key.debug.fpsCharts", cat: "controls", type: "keybind", title: "Графики FPS", desc: "F3 + клавиша", def: "key.keyboard.2" },
    { key: "key_key.debug.networkCharts", cat: "controls", type: "keybind", title: "Графики сети", desc: "F3 + клавиша", def: "key.keyboard.3" },
    { key: "key_key.debug.lightmapTexture", cat: "controls", type: "keybind", title: "Текстура карты освещения", desc: "F3 + клавиша", def: "key.keyboard.4" },

    { key: "chatVisibility", cat: "chat", type: "select", title: "Видимость чата", desc: "Какие сообщения показывать", opts: [["0", "Показано"], ["1", "Только команды"], ["2", "Скрыт"]], def: "0" },
    { key: "chatColors", cat: "chat", type: "bool", title: "Цвета чата", desc: "Цветной текст от серверов", def: "true" },
    { key: "chatLinks", cat: "chat", type: "bool", title: "Веб-ссылки", desc: "Разрешать открывать ссылки из чата", def: "true" },
    { key: "chatLinksPrompt", cat: "chat", type: "bool", title: "Запрос перехода по ссылкам", desc: "Спрашивать перед открытием ссылок из чата", def: "true" },
    { key: "chatOpacity", cat: "chat", type: "range", title: "Непрозрачность чата", desc: "Непрозрачность текста чата", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "chatScale", cat: "chat", type: "range", title: "Масштаб чата", desc: "Размер строк чата", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "chatWidth", cat: "chat", type: "range", title: "Ширина чата", desc: "Ширина окна сообщений", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "chatHeightFocused", cat: "chat", type: "range", title: "Высота в фокусе", desc: "Высота открытого чата", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "chatHeightUnfocused", cat: "chat", type: "range", title: "Высота чата без фокуса", desc: "Высота свёрнутого чата", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "0.44", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "chatLineSpacing", cat: "chat", type: "range", title: "Межстрочный интервал", desc: "Отступ между строками", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "0.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "chatDelay", cat: "chat", type: "range", title: "Задержка чата", desc: "Задержка перед появлением сообщений (сек.)", min: 0, max: 6, step: 0.1, minLbl: "0", maxLbl: "6", def: "0.0", toUi: (v) => Number(v), fromUi: (v) => Number(v).toFixed(1) },
    { key: "textBackgroundOpacity", cat: "chat", type: "range", title: "Непрозрачность фона текста", desc: "Тёмная подложка под строками", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "0.5", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "backgroundForChatOnly", cat: "chat", type: "bool", title: "Только фон чата", desc: "Не применять фон текста к другим элементам", def: "true" },
    { key: "autoSuggestions", cat: "chat", type: "bool", title: "Подсказки к командам", desc: "Показывать автодополнение", def: "true" },
    { key: "onlyShowSecureChat", cat: "chat", type: "bool", title: "Только защищённый чат", desc: "Скрывать неподписанные сообщения", def: "false" },
    { key: "saveChatDrafts", cat: "chat", type: "bool", title: "Сохранять черновики чата", desc: "Не сбрасывать введённый текст при закрытии", def: "false" },
    { key: "hideMatchedNames", cat: "chat", type: "bool", title: "Скрывать по именам", desc: "Скрывать сообщения от скрытых игроков", def: "true" },

    { key: "narrator", cat: "accessibility", type: "select", title: "Диктор", desc: "Выберите, что будет читать диктор", opts: [["0", "Выкл."], ["1", "Полностью"], ["2", "Чат"], ["3", "Как в системе"]], def: "0" },
    { key: "showSubtitles", cat: "accessibility", type: "bool", title: "Субтитры", desc: "Показывать подписи звуков в игре", def: "false" },
    { key: "highContrast", cat: "accessibility", type: "bool", title: "Высокая контрастность", desc: "Повышает контраст элементов интерфейса", def: "false" },
    { key: "darkMojangStudiosBackground", cat: "accessibility", type: "bool", title: "Монохромный логотип", desc: "Меняет экран загрузки с красного на чёрный", def: "false" },
    { key: "notificationDisplayTime", cat: "accessibility", type: "range", title: "Время уведомлений", desc: "Длительность показа уведомлений (сек.)", min: 0.5, max: 10, step: 0.5, minLbl: "0.5", maxLbl: "10", def: "1.0", toUi: (v) => Number(v), fromUi: (v) => Number(v).toFixed(1) },
    { key: "fovEffectScale", cat: "accessibility", type: "range", title: "Эффекты поля зрения", desc: "Изменение FOV от бега и зелий", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "screenEffectScale", cat: "accessibility", type: "range", title: "Экранные эффекты", desc: "Искажения от портала и тошноты", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "darknessEffectScale", cat: "accessibility", type: "range", title: "Пульсация темноты", desc: "Сила пульсации эффекта тьмы", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "damageTiltStrength", cat: "accessibility", type: "range", title: "Наклон от урона", desc: "Сила покачивания камеры при ударе", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "glintSpeed", cat: "accessibility", type: "range", title: "Скорость блеска", desc: "Скорость переливания зачарований", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "0.5", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "glintStrength", cat: "accessibility", type: "range", title: "Интенсивность блеска", desc: "Яркость переливания зачарований", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "0.75", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "hideLightningFlashes", cat: "accessibility", type: "bool", title: "Скрыть вспышки молнии", desc: "Убирать яркие вспышки неба", def: "false" },
    { key: "hideSplashTexts", cat: "accessibility", type: "bool", title: "Скрыть сплеши", desc: "Убирать жёлтый текст в главном меню", def: "false" },
    { key: "highContrastBlockOutline", cat: "accessibility", type: "bool", title: "Контрастный контур блоков", desc: "Утолщённая рамка наведённого блока", def: "false" },
    { key: "narratorHotkey", cat: "accessibility", type: "bool", title: "Горячая клавиша диктора", desc: "Разрешать переключение Ctrl+B", def: "true" },
    { key: "showAutosaveIndicator", cat: "accessibility", type: "bool", title: "Индикатор автосохранения", desc: "Показывать значок сохранения мира", def: "true" },
    { key: "panoramaSpeed", cat: "accessibility", type: "range", title: "Скорость панорамы", desc: "Скорость вращения фона меню", min: 0, max: 100, step: 1, minLbl: "0", maxLbl: "100 %", def: "1.0", toUi: (v) => Math.round(Number(v) * 100), fromUi: (v) => (Number(v) / 100).toFixed(2) },
    { key: "menuBackgroundBlurriness", cat: "accessibility", type: "range", title: "Размытие фона меню", desc: "Сила размытия заднего плана", min: 0, max: 10, step: 1, minLbl: "0", maxLbl: "10", def: "5" },
    { key: "rotateWithMinecart", cat: "accessibility", type: "bool", title: "Поворачивать за вагонеткой", desc: "Камера следует за поворотами путей", def: "false" },

    { key: "allowServerListings", cat: "network", type: "bool", title: "Список серверов", desc: "Разрешать показ имени игрока в списке серверов", def: "true" },
    { key: "realmsNotifications", cat: "network", type: "bool", title: "Уведомления Realms", desc: "Оповещения о приглашениях и событиях", def: "true" },
    { key: "hideServerAddress", cat: "network", type: "bool", title: "Скрывать адрес сервера", desc: "Не показывать IP при подключении", def: "false" },
    { key: "telemetryOptIn", cat: "network", type: "bool", title: "Телеметрия", desc: "Отправка технических данных разработчикам", def: "false" },
    { key: "telemetryOptInExtra", cat: "network", type: "select", title: "Необязательная телеметрия", desc: "Уровень дополнительных данных", opts: [["all", "Полностью"], ["limited", "Ограничено"], ["none", "Нет"]], def: "none" },
    { key: "inGameNotifications", cat: "network", type: "bool", title: "Уведомления в игре", desc: "Показывать сетевые уведомления во время игры", def: "true" },
    { key: "showPresence", cat: "network", type: "select", title: "Показывать присутствие", desc: "Видимость вашего статуса в сети", opts: [["all", "Полностью"], ["limited", "Ограничено"], ["none", "Нет"]], def: "all" },
  ];
  const KNOWN_KEYS = new Set(OPT_SCHEMA.map((o) => o.key));

  let _optsData = {};
  let _optsPending = {};
  let _optsCat = "skin";

  const paintTrack = (el) => {
    const min = Number(el.min), max = Number(el.max), val = Number(el.value);
    const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
    el.style.background = `linear-gradient(90deg, var(--accent) 0%, var(--accent) ${pct}%, rgba(71, 85, 105, 0.55) ${pct}%)`;
  };

  const _fmtKeybind = (mcKey) => {
    const k = String(mcKey || "").trim();
    if (!k || k === "key.keyboard.unknown") return _tr("kb_none");
    const mouseMap = {
      "key.mouse.left": _tr("kb_lmb"),
      "key.mouse.right": _tr("kb_rmb"),
      "key.mouse.middle": _tr("kb_mmb"),
    };
    if (mouseMap[k]) return mouseMap[k];
    if (k.startsWith("key.mouse.")) {
      return `${_tr("kb_mouse")} ${k.slice("key.mouse.".length)}`;
    }
    const raw = k.startsWith("key.keyboard.") ? k.slice("key.keyboard.".length) : k;
    const kbMap = {
      "left.shift": "LShift", "right.shift": "RShift",
      "left.control": "LCtrl", "right.control": "RCtrl",
      "left.alt": "LAlt", "right.alt": "RAlt",
      "left.win": "LWin", "right.win": "RWin",
      "space": _tr("kb_space"), "tab": "Tab", "enter": "Enter",
      "escape": "Esc", "backspace": "Backspace",
      "caps.lock": "Caps Lock", "num.lock": "Num Lock", "scroll.lock": "Scroll Lock",
      "grave.accent": "`", "minus": "-", "equal": "=",
      "left.bracket": "[", "right.bracket": "]", "backslash": "\\",
      "semicolon": ";", "apostrophe": "'", "comma": ",", "period": ".", "slash": "/",
      "up": "↑", "down": "↓", "left": "←", "right": "→",
      "page.up": "PgUp", "page.down": "PgDn", "home": "Home", "end": "End",
      "insert": "Insert", "delete": "Delete", "print.screen": "PrtSc", "pause": "Pause",
      "keypad.enter": "Num Enter", "keypad.add": "Num +", "keypad.subtract": "Num -",
      "keypad.multiply": "Num *", "keypad.divide": "Num /", "keypad.decimal": "Num .",
    };
    if (kbMap[raw]) return kbMap[raw];
    if (raw.startsWith("keypad.")) return `Num ${raw.slice("keypad.".length)}`;
    if (/^f\d+$/i.test(raw)) return raw.toUpperCase();
    if (raw.length === 1) return raw.toUpperCase();
    return raw.replace(/\./g, " ").toUpperCase();
  };

  const _eventToMcKey = (e) => {
    const code = e.code || "";
    if (/^Key[A-Z]$/.test(code)) return `key.keyboard.${code.slice(3).toLowerCase()}`;
    if (/^Digit[0-9]$/.test(code)) return `key.keyboard.${code.slice(5)}`;
    if (/^Numpad[0-9]$/.test(code)) return `key.keyboard.keypad.${code.slice(6)}`;
    if (/^F\d+$/.test(code)) return `key.keyboard.${code.toLowerCase()}`;
    const map = {
      ShiftLeft: "key.keyboard.left.shift", ShiftRight: "key.keyboard.right.shift",
      ControlLeft: "key.keyboard.left.control", ControlRight: "key.keyboard.right.control",
      AltLeft: "key.keyboard.left.alt", AltRight: "key.keyboard.right.alt",
      MetaLeft: "key.keyboard.left.win", MetaRight: "key.keyboard.right.win",
      Space: "key.keyboard.space", Tab: "key.keyboard.tab", Enter: "key.keyboard.enter",
      Backspace: "key.keyboard.backspace", CapsLock: "key.keyboard.caps.lock",
      NumLock: "key.keyboard.num.lock", ScrollLock: "key.keyboard.scroll.lock",
      Backquote: "key.keyboard.grave.accent", Minus: "key.keyboard.minus", Equal: "key.keyboard.equal",
      BracketLeft: "key.keyboard.left.bracket", BracketRight: "key.keyboard.right.bracket",
      Backslash: "key.keyboard.backslash", Semicolon: "key.keyboard.semicolon",
      Quote: "key.keyboard.apostrophe", Comma: "key.keyboard.comma",
      Period: "key.keyboard.period", Slash: "key.keyboard.slash",
      ArrowUp: "key.keyboard.up", ArrowDown: "key.keyboard.down",
      ArrowLeft: "key.keyboard.left", ArrowRight: "key.keyboard.right",
      PageUp: "key.keyboard.page.up", PageDown: "key.keyboard.page.down",
      Home: "key.keyboard.home", End: "key.keyboard.end",
      Insert: "key.keyboard.insert", Delete: "key.keyboard.delete",
      PrintScreen: "key.keyboard.print.screen", Pause: "key.keyboard.pause",
      NumpadEnter: "key.keyboard.keypad.enter", NumpadAdd: "key.keyboard.keypad.add",
      NumpadSubtract: "key.keyboard.keypad.subtract", NumpadMultiply: "key.keyboard.keypad.multiply",
      NumpadDivide: "key.keyboard.keypad.divide", NumpadDecimal: "key.keyboard.keypad.decimal",
    };
    return map[code] || null;
  };

  let _stopKeyListen = null;

  const renderSyncOptionsList = () => {
    const list = document.getElementById("syncOptsList");
    if (!list) return;
    if (_stopKeyListen) { _stopKeyListen(); _stopKeyListen = null; }
    const q = (document.getElementById("syncOptsSearch")?.value || "").trim().toLowerCase();
    list.innerHTML = "";

    const _makeCustomItem = (k) => {
      if (k.startsWith("key_")) {
        const clean = k.replace(/^key_key\./, "").replace(/^key_/, "").replace(/[._]+/g, " ").trim();
        const nice = clean ? clean.charAt(0).toUpperCase() + clean.slice(1) : k;
        return { key: k, cat: "custom", type: "keybind", title: nice, desc: _tr("mod_key_desc", k), def: _optsData[k] };
      }
      return { key: k, cat: "custom", type: "text", title: k, desc: _tr("custom_desc"), def: _optsData[k] };
    };

    let items = [];
    if (q) {
      items = OPT_SCHEMA.filter((o) => {
        const t = _trOpt(o);
        return `${t.title} ${t.desc} ${o.title} ${o.key}`.toLowerCase().includes(q);
      });
      Object.keys(_optsData).forEach((k) => {
        if (!KNOWN_KEYS.has(k) && k.toLowerCase().includes(q)) {
          items.push(_makeCustomItem(k));
        }
      });
    } else if (_optsCat === "custom") {
      const extraKeys = Object.keys(_optsData).filter((k) => !KNOWN_KEYS.has(k));
      const modKeybinds = extraKeys.filter((k) => k.startsWith("key_")).sort();
      const otherOpts = extraKeys.filter((k) => !k.startsWith("key_")).sort();
      modKeybinds.forEach((k) => items.push(_makeCustomItem(k)));
      otherOpts.forEach((k) => items.push(_makeCustomItem(k)));
    } else {
      items = OPT_SCHEMA.filter((o) => o.cat === _optsCat);
    }

    if (!items.length) {
      list.innerHTML = `<p class="muted" style="font-size:13px;padding:12px;">${esc(_tr("nothing"))}</p>`;
      return;
    }

    const normalOwners = {};
    const debugOwners = {};
    const f3Pair = new Set(["key_key.debug.overlay", "key_key.debug.modifier"]);
    const _allKeyItems = [
      ...OPT_SCHEMA.filter((it) => it.type === "keybind"),
      ...Object.keys(_optsData).filter((k) => !KNOWN_KEYS.has(k) && k.startsWith("key_")).map((k) => _makeCustomItem(k)),
    ];
    _allKeyItems.forEach((item) => {
      if (item.key === "key_key.debug.modifier") return;
      const val = String(item.key in _optsPending ? _optsPending[item.key] : (item.key in _optsData ? _optsData[item.key] : item.def) || "").trim();
      if (!val || val === "key.keyboard.unknown") return;
      const isDebugChord = item.key.startsWith("key_key.debug.") && !f3Pair.has(item.key);
      const bucket = isDebugChord ? debugOwners : normalOwners;
      if (!bucket[val]) bucket[val] = [];
      bucket[val].push({ key: item.key, title: _trOpt(item).title });
    });

    items.forEach((o) => {
      const rawCur = o.key in _optsPending ? _optsPending[o.key] : (o.key in _optsData ? _optsData[o.key] : o.def);
      const tOpt = _trOpt(o);
      const row = document.createElement("div");
      row.className = "sync-opt-row";
      const info = document.createElement("div");
      info.className = "sync-opt-info";
      info.innerHTML = `<strong>${esc(tOpt.title)}</strong><small>${esc(tOpt.desc)}</small>`;
      const ctrl = document.createElement("div");
      ctrl.className = "sync-opt-ctrl";

      if (o.type === "bool") {
        const inp = document.createElement("input");
        inp.type = "checkbox";
        inp.className = "sync-pill-switch";
        inp.checked = String(rawCur).toLowerCase() === "true";
        inp.onchange = () => { _optsPending[o.key] = inp.checked ? "true" : "false"; };
        ctrl.appendChild(inp);
      } else if (o.type === "select") {
        const sel = document.createElement("select");
        o.opts.forEach(([val, lbl]) => {
          const opt = document.createElement("option");
          opt.value = val;
          opt.textContent = _trSel(lbl);
          if (String(rawCur).toLowerCase() === String(val).toLowerCase()) opt.selected = true;
          sel.appendChild(opt);
        });
        sel.onchange = () => { _optsPending[o.key] = sel.value; };
        ctrl.appendChild(sel);
      } else if (o.type === "lang_search") {
        const wrap = document.createElement("div");
        wrap.className = "sync-lang-picker";
        const curCode = String(rawCur || "ru_ru").toLowerCase();
        const curObj = o.opts.find(([v]) => v === curCode);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sync-lang-btn";
        btn.innerHTML = `<span>${esc(curObj ? curObj[1] : curCode)}</span><span>▾</span>`;
        const pop = document.createElement("div");
        pop.className = "sync-lang-pop hidden";
        const sInp = document.createElement("input");
        sInp.type = "text";
        sInp.placeholder = _tr("lang_search");
        const lBox = document.createElement("div");
        lBox.className = "sync-lang-list";
        const renderLangs = () => {
          const lq = sInp.value.trim().toLowerCase();
          lBox.innerHTML = "";
          o.opts.filter(([v, l]) => !lq || `${v} ${l}`.toLowerCase().includes(lq)).forEach(([v, l]) => {
            const it = document.createElement("button");
            it.type = "button";
            it.className = "sync-lang-opt" + (v === curCode ? " active" : "");
            it.textContent = l;
            it.onclick = () => {
              _optsPending[o.key] = v;
              btn.innerHTML = `<span>${esc(l)}</span><span>▾</span>`;
              pop.classList.add("hidden");
            };
            lBox.appendChild(it);
          });
        };
        btn.onclick = (e) => {
          e.stopPropagation();
          const willOpen = pop.classList.contains("hidden");
          document.querySelectorAll(".sync-lang-pop").forEach((p) => p.classList.add("hidden"));
          if (willOpen) {
            renderLangs();
            pop.classList.remove("hidden");
            setTimeout(() => sInp.focus(), 10);
          }
        };
        sInp.oninput = renderLangs;
        pop.onclick = (e) => e.stopPropagation();
        pop.appendChild(sInp);
        pop.appendChild(lBox);
        wrap.appendChild(btn);
        wrap.appendChild(pop);
        ctrl.appendChild(wrap);
      } else if (o.type === "range") {

        const uiVal = o.toUi ? o.toUi(rawCur) : Number(rawCur);
        const safeVal = Number.isFinite(uiVal) ? Math.max(o.min, Math.min(o.max, uiVal)) : Number(o.toUi ? o.toUi(o.def) : o.def);
        const wrap = document.createElement("div");
        wrap.className = "sync-range-modrinth";
        const minEl = document.createElement("span");
        minEl.className = "sync-range-bound";
        minEl.textContent = o.minLbl ?? String(o.min);
        const inp = document.createElement("input");
        inp.type = "range";
        inp.min = o.min; inp.max = o.max; inp.step = o.step;
        inp.value = safeVal;
        const maxEl = document.createElement("span");
        maxEl.className = "sync-range-bound";
        maxEl.textContent = o.maxLbl ?? String(o.max);
        const numBox = document.createElement("input");
        numBox.type = "number";
        numBox.className = "sync-range-num";
        numBox.min = o.min; numBox.max = o.max; numBox.step = o.step;
        numBox.value = safeVal;

        const syncVal = (v) => {
          const clamped = Math.max(o.min, Math.min(o.max, Number(v)));
          if (!Number.isFinite(clamped)) return;
          inp.value = clamped;
          numBox.value = o.step < 1 ? clamped : Math.round(clamped);
          paintTrack(inp);
          _optsPending[o.key] = o.fromUi ? String(o.fromUi(clamped)) : String(clamped);
        };
        paintTrack(inp);
        inp.oninput = () => syncVal(inp.value);
        numBox.oninput = () => syncVal(numBox.value);

        wrap.appendChild(minEl);
        wrap.appendChild(inp);
        wrap.appendChild(maxEl);
        wrap.appendChild(numBox);
        ctrl.appendChild(wrap);
      } else if (o.type === "keybind") {
        const curVal = String(rawCur || "").trim();
        const isDebugChord = o.key.startsWith("key_key.debug.") && !f3Pair.has(o.key);
        const bucket = isDebugChord ? debugOwners : normalOwners;
        const others = (curVal && curVal !== "key.keyboard.unknown" && bucket[curVal])
          ? bucket[curVal].filter((x) => x.key !== o.key).map((x) => x.title)
          : [];
        const isConflict = others.length > 0;
        const conflictText = isConflict ? _tr("kb_conflict_with", others.join(", ")) : "";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "sync-keybind-btn" + (isConflict ? " conflict" : "");
        btn.textContent = (isConflict ? "⚠ " : "") + _fmtKeybind(curVal);
        if (isConflict) {
          btn.title = conflictText;
          const note = document.createElement("small");
          note.className = "sync-conflict-note";
          note.textContent = `⚠ ${conflictText}`;
          info.appendChild(note);
        }

        btn.onclick = (ev) => {
          ev.stopPropagation();
          if (_stopKeyListen) { _stopKeyListen(); _stopKeyListen = null; }
          btn.classList.add("listening");
          btn.textContent = _tr("kb_listen");

          const cleanup = () => {
            window.removeEventListener("keydown", onKey, true);
            window.removeEventListener("mousedown", onMouse, true);
            btn.classList.remove("listening");
          };
          const apply = (newMcKey) => {
            cleanup();
            _stopKeyListen = null;
            _optsPending[o.key] = newMcKey;
            renderSyncOptionsList();
          };
          const onKey = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.code === "Escape") {
              apply("key.keyboard.unknown");
              return;
            }
            const mc = _eventToMcKey(e);
            if (mc) apply(mc);
          };
          const onMouse = (e) => {
            if (e.target === btn) return;
            e.preventDefault();
            e.stopPropagation();
            const map = { 0: "key.mouse.left", 1: "key.mouse.middle", 2: "key.mouse.right", 3: "key.mouse.4", 4: "key.mouse.5" };
            apply(map[e.button] || `key.mouse.${e.button + 1}`);
          };

          window.addEventListener("keydown", onKey, true);
          window.addEventListener("mousedown", onMouse, true);
          _stopKeyListen = () => {
            cleanup();
            btn.textContent = (isConflict ? "⚠ " : "") + _fmtKeybind(curVal);
          };
        };
        ctrl.appendChild(btn);
      } else if (o.type === "number") {
        const inp = document.createElement("input");
        inp.type = "number";
        inp.className = "sync-range-num wide";
        inp.value = rawCur;
        inp.oninput = () => { _optsPending[o.key] = inp.value; };
        ctrl.appendChild(inp);
      } else {
        const inp = document.createElement("input");
        inp.type = "text";
        inp.value = rawCur;
        inp.oninput = () => { _optsPending[o.key] = inp.value; };
        ctrl.appendChild(inp);
      }

      row.appendChild(info);
      row.appendChild(ctrl);
      list.appendChild(row);
    });
  };

  document.addEventListener("click", () => {
    document.querySelectorAll(".sync-lang-pop").forEach((p) => p.classList.add("hidden"));
  });

  const openSyncOptionsModal = async () => {
    const modal = document.getElementById("syncOptionsModal");
    if (!modal || !api()?.get_sync_options_full) return;
    _optsPending = {};
    const r = await api().get_sync_options_full();
    _optsData = (r && r.options) || {};
    renderSyncOptionsList();
    modal.classList.remove("hidden");
  };

  let _srvItems = [];
  let _srvFilter = "all";
  let _srvStatusMap = {};

  const renderSyncServers = () => {
    const list = document.getElementById("syncSrvList");
    const cnt = document.getElementById("syncSrvCount");
    if (!list) return;
    const q = (document.getElementById("syncSrvSearch")?.value || "").trim().toLowerCase();
    const filtered = _srvItems
      .map((s, idx) => ({ ...s, _idx: idx, _st: _srvStatusMap[s.ip] }))
      .filter((s) => {
        if (q && !`${s.name} ${s.ip}`.toLowerCase().includes(q)) return false;
        if (_srvFilter === "online") return s._st && s._st.online;
        if (_srvFilter === "offline") return s._st && !s._st.online;
        return true;
      });
    if (cnt) cnt.textContent = _tr("srv_count", filtered.length);
    if (!filtered.length) {
      list.innerHTML = `<p class="muted" style="font-size:13px;padding:12px;">${esc(_tr("srv_empty"))}</p>`;
      return;
    }
    list.innerHTML = "";
    filtered.forEach((s) => {
      const row = document.createElement("div");
      row.className = "sync-srv-row";
      const iconHtml = s.icon
        ? `<img src="data:image/png;base64,${esc(s.icon)}" alt="" class="sync-srv-icon" />`
        : `<div class="sync-srv-icon placeholder">MC</div>`;
      let stHtml = `<span class="muted" style="font-size:12px;">${esc(_tr("srv_checking"))}</span>`;
      if (s._st) {
        stHtml = s._st.online
          ? `<span class="sync-online-badge">${esc(_tr("srv_online", s._st.players_online ?? 0))}</span>`
          : `<span class="sync-offline-badge">${esc(_tr("srv_offline"))}</span>`;
      }
      const delIdx = s.raw_index !== undefined ? s.raw_index : s._idx;
      row.innerHTML = `
        <div class="sync-srv-main">${iconHtml}<div><strong>${esc(s.name)}</strong><small class="muted">${esc(s.ip)}</small></div></div>
        <div class="sync-srv-status">${stHtml}</div>
        <div class="sync-srv-acts"><button type="button" class="del-btn" data-srv-del="${delIdx}">${esc(_tr("srv_del"))}</button></div>
      `;
      row.querySelector("[data-srv-del]")?.addEventListener("click", async () => {
        const dr = await api().delete_sync_server(delIdx);
        if (dr && dr.ok) {
          _srvItems = dr.servers || [];
          renderSyncServers();
          toast(_tr("srv_deleted"));
        }
      });
      list.appendChild(row);
    });
  };

  const pingAllSyncServers = async () => {
    _srvStatusMap = {};
    renderSyncServers();
    await Promise.all(_srvItems.map(async (s) => {
      try {
        const pr = await api().ping_quick_server(s.ip);
        _srvStatusMap[s.ip] = pr && pr.online ? { online: true, players_online: pr.players_online } : { online: false };
      } catch (_) {
        _srvStatusMap[s.ip] = { online: false };
      }
      renderSyncServers();
    }));
  };

  const openSyncServersModal = async () => {
    const modal = document.getElementById("syncServersModal");
    if (!modal || !api()?.get_sync_servers) return;
    const r = await api().get_sync_servers();
    _srvItems = (r && r.servers) || [];
    modal.classList.remove("hidden");
    pingAllSyncServers();
  };

  let _rpPacks = [];
  let _rpInstances = [];
  let _rpFilter = "all";
  let _rpSelectedSource = "";

  const _showRpSourceView = (show) => {
    const srcV = document.getElementById("syncRpSourceView");
    const listV = document.getElementById("syncRpListView");
    const title = document.getElementById("syncRpModalTitle");
    const sub = document.getElementById("syncRpModalSub");
    if (srcV) srcV.classList.toggle("hidden", !show);
    if (listV) listV.classList.toggle("hidden", show);
    if (title) title.textContent = show ? "Выберите источник текстурпаков" : "Синхронизированные текстурпаки";
    if (sub) sub.textContent = show ? "Выберите сборку, из которой скопировать текстурпаки в общую папку shared/" : "Общая папка shared/resourcepacks/";
  };

  const renderSyncRpSources = () => {
    const box = document.getElementById("syncRpInstList");
    if (!box) return;
    box.innerHTML = "";
    if (!_rpSelectedSource && _rpInstances.length) _rpSelectedSource = _rpInstances[0].id;
    _rpInstances.forEach((inst) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sync-inst-row" + (inst.id === _rpSelectedSource ? " active" : "");
      btn.innerHTML = `<div><strong>${esc(inst.name)}</strong><small class="muted">${esc(inst.version || "")}</small></div><span class="sync-radio-dot">${inst.id === _rpSelectedSource ? "✓" : ""}</span>`;
      btn.onclick = () => { _rpSelectedSource = inst.id; renderSyncRpSources(); };
      box.appendChild(btn);
    });
  };

  const renderSyncRpList = () => {
    const list = document.getElementById("syncRpList");
    const cnt = document.getElementById("syncRpCount");
    if (!list) return;
    const q = (document.getElementById("syncRpSearch")?.value || "").trim().toLowerCase();
    const filtered = _rpPacks.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (_rpFilter === "on") return p.enabled;
      if (_rpFilter === "off") return !p.enabled;
      return true;
    });
    if (cnt) cnt.textContent = `${filtered.length} текстурпаков`;
    if (!filtered.length) {
      list.innerHTML = `<p class="muted" style="font-size:13px;padding:12px;">Текстурпаки не найдены.</p>`;
      return;
    }
    list.innerHTML = "";
    filtered.forEach((p) => {
      const row = document.createElement("div");
      row.className = "sync-rp-row";
      const mb = p.size ? `${(p.size / 1048576).toFixed(1)} МБ` : (p.is_dir ? "Папка" : "");
      row.innerHTML = `
        <div class="sync-rp-info"><strong>${esc(p.name)}</strong><small class="muted">${esc(mb)}</small></div>
        <div class="sync-row-controls">
          <input type="checkbox" class="sync-pill-switch" ${p.enabled ? "checked" : ""} />
          <button type="button" class="del-btn">Удалить</button>
        </div>
      `;
      row.querySelector("input").onchange = async () => {
        const tr = await api().toggle_sync_resourcepack(p.filename);
        if (tr && tr.ok) { p.filename = tr.filename; p.enabled = tr.enabled; renderSyncRpList(); }
      };
      row.querySelector(".del-btn").onclick = async () => {
        const dr = await api().delete_sync_resourcepack(p.filename);
        if (dr && dr.ok) {
          _rpPacks = _rpPacks.filter((x) => x.filename !== p.filename);
          renderSyncRpList();
          toast("Текстурпак удалён");
        }
      };
      list.appendChild(row);
    });
  };

  const openSyncRpModal = async () => {
    const modal = document.getElementById("syncRpModal");
    if (!modal || !api()?.get_sync_resourcepacks) return;
    const r = await api().get_sync_resourcepacks();
    _rpPacks = (r && r.packs) || [];
    _rpInstances = (r && r.instances) || [];
    if (!_rpPacks.length) {
      renderSyncRpSources();
      _showRpSourceView(true);
    } else {
      renderSyncRpList();
      _showRpSourceView(false);
    }
    modal.classList.remove("hidden");
  };

  const _updateCmdLineNums = () => {
    const ta = document.getElementById("syncCmdTextarea");
    const ln = document.getElementById("syncCmdLineNums");
    if (!ta || !ln) return;
    const count = Math.max(1, ta.value.split("\n").length);
    ln.textContent = Array.from({ length: count }, (_, i) => i + 1).join("\n");
  };

  const openSyncCmdModal = async () => {
    const modal = document.getElementById("syncCmdModal");
    const ta = document.getElementById("syncCmdTextarea");
    if (!modal || !ta || !api()?.get_sync_command_history) return;
    const r = await api().get_sync_command_history();
    ta.value = (r && r.text) || "";
    _updateCmdLineNums();
    modal.classList.remove("hidden");
  };

  document.addEventListener("DOMContentLoaded", () => {
    const _syncPairs = [
      ["setSyncOptions", "syncEditOptionsBtn", openSyncOptionsModal],
      ["setSyncServers", "syncEditServersBtn", openSyncServersModal],
      ["setSyncResourcepacks", "syncEditRpBtn", openSyncRpModal],
      ["setSyncCommands", "syncEditCmdBtn", openSyncCmdModal],
    ];
    const _updateSyncEditBtns = () => {
      _syncPairs.forEach(([chkId, btnId]) => {
        const chk = document.getElementById(chkId);
        const btn = document.getElementById(btnId);
        if (chk && btn) btn.disabled = !chk.checked;
      });
    };
    _syncPairs.forEach(([chkId, btnId, handler]) => {
      const chk = document.getElementById(chkId);
      const btn = document.getElementById(btnId);
      chk?.addEventListener("change", _updateSyncEditBtns);
      btn?.addEventListener("click", () => {
        if (btn.disabled || (chk && !chk.checked)) return;
        handler();
      });
    });
    _updateSyncEditBtns();
    window.addEventListener("pywebviewready", () => setTimeout(_updateSyncEditBtns, 300));
    document.querySelector('[data-set-tab="sync"]')?.addEventListener("click", () => setTimeout(_updateSyncEditBtns, 50));

    const closeOpts = () => document.getElementById("syncOptionsModal")?.classList.add("hidden");
    document.getElementById("closeSyncOptionsBtn")?.addEventListener("click", closeOpts);
    document.getElementById("cancelSyncOptionsBtn")?.addEventListener("click", closeOpts);
    document.getElementById("syncOptsSearch")?.addEventListener("input", renderSyncOptionsList);
    document.querySelectorAll("[data-sync-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-sync-cat]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        _optsCat = btn.dataset.syncCat;
        const s = document.getElementById("syncOptsSearch");
        if (s) s.value = "";
        renderSyncOptionsList();
      });
    });
    document.getElementById("saveSyncOptionsBtn")?.addEventListener("click", async () => {
      if (!Object.keys(_optsPending).length) { closeOpts(); return; }
      const r = await api().save_sync_options_full(_optsPending);
      if (r && r.ok) { toast(_tr("toast_opts_saved")); closeOpts(); }
      else toast((r && r.error) || _tr("toast_save_err"));
    });
    applySyncStaticLang();
    const _langObs = new MutationObserver(() => {
      applySyncStaticLang();
      if (!document.getElementById("syncOptionsModal")?.classList.contains("hidden")) {
        renderSyncOptionsList();
      }
    });
    _langObs.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

    const closeSrv = () => document.getElementById("syncServersModal")?.classList.add("hidden");
    document.getElementById("closeSyncServersBtn")?.addEventListener("click", closeSrv);
    document.getElementById("syncSrvSearch")?.addEventListener("input", renderSyncServers);
    document.getElementById("syncSrvRefreshBtn")?.addEventListener("click", pingAllSyncServers);
    document.querySelectorAll("[data-srv-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-srv-filter]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        _srvFilter = btn.dataset.srvFilter;
        renderSyncServers();
      });
    });

    const closeRp = () => document.getElementById("syncRpModal")?.classList.add("hidden");
    document.getElementById("closeSyncRpBtn")?.addEventListener("click", closeRp);
    document.getElementById("cancelSyncRpSourceBtn")?.addEventListener("click", () => {
      if (_rpPacks.length) _showRpSourceView(false);
      else closeRp();
    });
    document.getElementById("syncRpPickSourceBtn")?.addEventListener("click", () => {
      renderSyncRpSources();
      _showRpSourceView(true);
    });
    document.getElementById("seedSyncRpBtn")?.addEventListener("click", async () => {
      if (!_rpSelectedSource) return;
      const r = await api().seed_sync_resourcepacks(_rpSelectedSource);
      if (r && r.ok) {
        toast(`Скопировано текстурпаков: ${r.copied}`);
        openSyncRpModal();
      } else {
        toast((r && r.error) || "Ошибка копирования");
      }
    });
    document.getElementById("syncRpSearch")?.addEventListener("input", renderSyncRpList);
    document.querySelectorAll("[data-rp-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-rp-filter]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        _rpFilter = btn.dataset.rpFilter;
        renderSyncRpList();
      });
    });

    const closeCmd = () => document.getElementById("syncCmdModal")?.classList.add("hidden");
    document.getElementById("closeSyncCmdBtn")?.addEventListener("click", closeCmd);
    document.getElementById("cancelSyncCmdBtn")?.addEventListener("click", closeCmd);
    const ta = document.getElementById("syncCmdTextarea");
    const ln = document.getElementById("syncCmdLineNums");
    ta?.addEventListener("input", _updateCmdLineNums);
    ta?.addEventListener("scroll", () => { if (ln) ln.scrollTop = ta.scrollTop; });
    document.getElementById("saveSyncCmdBtn")?.addEventListener("click", async () => {
      const r = await api().save_sync_command_history(ta?.value || "");
      if (r && r.ok) { toast("История команд сохранена ✓"); closeCmd(); }
      else toast((r && r.error) || "Ошибка сохранения");
    });
  });
})();
