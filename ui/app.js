let state = {
  config: {},
  instances: [],
  accounts: [],
  activeInstance: null,
  activeAccount: null,
  versions: [],
  source: "Modrinth",
  page: 1,
  total: 0,
  running: false,
};

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.add("hidden"), 3000);
}

function fmtDownloads(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return String(n || 0);
}

function switchTab(name) {
  document.querySelectorAll(".tab-view").forEach((v) => v.classList.remove("active"));
  document.querySelectorAll(".rail-btn").forEach((b) => b.classList.remove("active"));
  const view = document.getElementById(`tab-${name}`);
  const btn = document.querySelector(`.rail-btn[data-tab="${name}"]`);
  if (view) view.classList.add("active");
  if (btn) btn.classList.add("active");
  if (name === "home") {
    const iv = document.getElementById("instanceView");
    if (iv && !iv.classList.contains("hidden")) {
      iv.classList.add("hidden");
      document.getElementById("homeOverview")?.classList.remove("hidden");
      window._returnTab = null;
      if (window._savedQuickLaunchId && state.instances.some((i) => i.id === window._savedQuickLaunchId)) {
        const rid = window._savedQuickLaunchId;
        window._savedQuickLaunchId = null;
        if (state.activeInstance?.id !== rid && typeof _origSelectInstance === "function") {
          _origSelectInstance(rid);
        }
      } else {
        window._savedQuickLaunchId = null;
      }
    }
    if (typeof refreshQuickServerPings === "function") refreshQuickServerPings();
  }
  if (name === "mods") loadInstalledMods();
  if (name === "skins" && typeof loadSkinLibrary === "function") loadSkinLibrary();
  if (name === "worlds" && typeof loadWorldsAndScreenshots === "function") loadWorldsAndScreenshots();
  if (name === "discover") {
    const grid = document.getElementById("discoverGrid");
    const key = `${state.source}|${document.getElementById("contentTypeSelect").value}|${state.activeInstance?.id}`;
    if (!grid.children.length || state._lastDiscoverKey !== key) {
      state._lastDiscoverKey = key;
      state.page = 1;
      searchContent(1);
    }
  }
  if (typeof _syncQuickPlayActive === "function") _syncQuickPlayActive();
}

function renderAccountsList() {
  const list = document.getElementById("accountsList");
  if (!list) return;
  const dict = typeof _currentDict === "function" ? _currentDict() : {};
  list.innerHTML = "";
  const activeId = state.activeAccount?.id;
  state.accounts.forEach((acc) => {
    const row = document.createElement("div");
    row.className = "account-row" + (acc.id === activeId ? " active" : "");
    const badgeCls = acc.kind === "microsoft" ? "acc-badge ms" : "acc-badge";
    const badgeTxt = acc.kind === "microsoft" ? "Microsoft" : (dict.offline_lbl || "Офлайн");
    row.innerHTML = `
      <div><strong>${esc(acc.username)}</strong><div><span class="${badgeCls}">${badgeTxt}</span></div></div>
      <button class="inst-del">✕</button>
    `;
    row.onclick = () => selectAccount(acc.id);
    row.querySelector(".inst-del").onclick = (e) => {
      e.stopPropagation();
      deleteAccount(acc.id);
    };
    list.appendChild(row);
  });
}

function renderAll() {
  const inst = state.activeInstance;
  const acc = state.activeAccount;
  const _dict = typeof _currentDict === "function" ? _currentDict() : {};
  if (acc) {
    document.getElementById("activeAccountName").textContent = acc.username;
    document.getElementById("activeAccountType").textContent = acc.kind === "microsoft" ? "Microsoft" : (_dict.offline_lbl || "Офлайн");
    document.getElementById("playerInitial").textContent = (acc.username[0] || "F").toUpperCase();
  }
  if (!inst) return;

  const _stageName = document.getElementById("heroStageName");
  if (_stageName) _stageName.textContent = inst.name;
  const _dtWrap = document.getElementById("discoverTargetWrap");
  const _dtBtn = document.getElementById("discoverTargetBtn");
  const _dtLabel = document.getElementById("discoverTargetLabel");
  const _dtPop = document.getElementById("discoverTargetPopover");
  const _dtList = document.getElementById("discoverTargetList");
  const _wtBtn = document.getElementById("worldsTargetBtn");
  const _wtLabel = document.getElementById("worldsTargetLabel");
  const _wtPop = document.getElementById("worldsTargetPopover");
  const _wtList = document.getElementById("worldsTargetList");
  const _ctypeEl = document.getElementById("contentTypeSelect");
  if (_dtWrap && _ctypeEl) {
    _dtWrap.classList.toggle("hidden", _ctypeEl.value === "modpack");
  }
  const _shortTarget = (nm) => {
    const s = String(nm || "").trim();
    return s.length > 22 ? s.slice(0, 21) + "…" : s;
  };
  if (_dtLabel) {
    _dtLabel.textContent = `${_shortTarget(inst.name)} (${inst.loader} ${inst.mc_version})`;
  }
  if (_wtLabel) {
    _wtLabel.textContent = `${_shortTarget(inst.name)} (${inst.loader} ${inst.mc_version})`;
  }
  const _renderTargetList = (listEl, popEl, afterSwitch) => {
    if (!listEl) return;
    listEl.innerHTML = (state.instances || []).map((i) => {
      const iconHtml = i.custom_icon
        ? `<img src="${esc(i.custom_icon)}" alt="" style="width:16px;height:16px;border-radius:4px;object-fit:cover" />`
        : (typeof getIconSvg === "function" ? getIconSvg(i.icon || "ice") : "");
      return `<button type="button" class="hero-inst-pop-item${i.id === inst.id ? " active" : ""}" data-inst-id="${esc(i.id)}">
        <span class="hero-inst-pop-left">
          <span class="hero-inst-pop-icon">${iconHtml}</span>
          <span class="hero-inst-pop-name">${esc(_shortTarget(i.name))}</span>
        </span>
        <span class="hero-inst-pop-meta">${esc(i.loader)} ${esc(i.mc_version)}</span>
      </button>`;
    }).join("");
    listEl.querySelectorAll("[data-inst-id]").forEach((btn) => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        popEl?.classList.add("hidden");
        const id = btn.getAttribute("data-inst-id");
        if (!id || id === inst.id) return;
        const r = await window.pywebview.api.select_instance(id);
        if (r && r.ok) {
          state.activeInstance = r.instance;
          renderAll();
          afterSwitch(r.instance);
        }
      });
    });
  };
  _renderTargetList(_dtList, _dtPop, (nextInst) => {
    if (typeof searchContent === "function") searchContent(1);
    showToast(_t("t_install_to", { name: nextInst.name }));
  });
  _renderTargetList(_wtList, _wtPop, () => {
    if (typeof loadWorldsAndScreenshots === "function") loadWorldsAndScreenshots();
  });
  const _bindTargetPop = (btn, pop) => {
    if (!btn || !pop || btn._bound) return;
    btn._bound = true;
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      pop.classList.toggle("hidden");
    });
    document.addEventListener("click", (e) => {
      if (!pop.classList.contains("hidden") && !pop.contains(e.target) && e.target !== btn) {
        pop.classList.add("hidden");
      }
    });
  };
  _bindTargetPop(_dtBtn, _dtPop);
  _bindTargetPop(_wtBtn, _wtPop);
  const heroIconBox = document.getElementById("heroIconBox");
  if (heroIconBox) {
    if (inst.custom_icon) {
      heroIconBox.innerHTML = `<img src="${inst.custom_icon}" alt="icon" />`;
    } else if (typeof getIconSvg === "function") {
      heroIconBox.innerHTML = getIconSvg(inst.icon || "ice");
    }
  }
  const heroBanner = document.getElementById("heroBanner");
  if (heroBanner) {
    if (inst.custom_banner) {
      heroBanner.style.backgroundImage = `url("${inst.custom_banner}")`;
      heroBanner.classList.add("has-custom-bg");
    } else {
      heroBanner.style.backgroundImage = "";
      heroBanner.classList.remove("has-custom-bg");
    }
  }
  const ptPill = document.getElementById("heroPlaytimePill");
  if (ptPill && typeof formatPlaytime === "function") {
    ptPill.textContent = formatPlaytime(inst.playtime_sec || 0);
  }
  document.getElementById("discoverFilterText").textContent = `${inst.loader} · ${inst.mc_version}`;
  document.getElementById("installedProfileText").textContent = `${inst.name} (${inst.loader} ${inst.mc_version})`;

  const qp = document.getElementById("quickPlayBar");
  const _ivOpen = !document.getElementById("instanceView")?.classList.contains("hidden");
  const _isHomeTab = document.getElementById("tab-home")?.classList.contains("active");
  qp.innerHTML = "";
  state.instances.forEach((item) => {
    const btn = document.createElement("button");
    btn.className = "qp-pill" + (item.id === inst.id && (!_isHomeTab || _ivOpen) ? " active" : "");
    btn.dataset.instId = item.id;
    const icInner = item.custom_icon ? `<img src="${item.custom_icon}" alt="" />` : (typeof getIconSvg === "function" ? getIconSvg(item.icon || "ice") : "");
    const ic = icInner ? `<span class="qp-icon">${icInner}</span>` : `<span class="dot" style="background:${esc(item.accent || "#38bdf8")}"></span>`;
    btn.innerHTML = `${ic}${esc(item.name)}`;
    btn.onclick = () => selectInstance(item.id);
    qp.appendChild(btn);
  });

  const grid = document.getElementById("instancesGrid");
  const grpBar = document.getElementById("groupFilterBar");
  const groups = Array.from(new Set(state.instances.map((i) => (i.group || "").trim()).filter(Boolean)));
  if (typeof window._activeGroupFilter === "undefined") window._activeGroupFilter = "ALL";
  if (window._activeGroupFilter !== "ALL" && !groups.includes(window._activeGroupFilter)) {
    window._activeGroupFilter = "ALL";
  }
  if (grpBar) {
    if (groups.length) {
      grpBar.classList.remove("hidden");
      grpBar.innerHTML = "";
      const mkPill = (val, label) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "group-pill" + (window._activeGroupFilter === val ? " active" : "");
        b.textContent = label;
        b.onclick = () => {
          window._activeGroupFilter = val;
          renderAll();
        };
        return b;
      };
      const _allLbl = state.config.language === "uk" ? "Усі" : state.config.language === "en" ? "All" : "Все";
      grpBar.appendChild(mkPill("ALL", `${_allLbl} (${state.instances.length})`));
      groups.forEach((g) => {
        const c = state.instances.filter((i) => (i.group || "").trim() === g).length;
        grpBar.appendChild(mkPill(g, `${g} (${c})`));
      });
    } else {
      grpBar.classList.add("hidden");
    }
  }
  const visibleInstances = window._activeGroupFilter === "ALL"
    ? state.instances
    : state.instances.filter((i) => (i.group || "").trim() === window._activeGroupFilter);

  document.getElementById("instancesCount").textContent = `${visibleInstances.length}`;
  grid.innerHTML = "";
  visibleInstances.forEach((item) => {
    const card = document.createElement("div");
    card.className = "inst-card";
    const itemRam = item.ram_mb || 4096;
    const ptShort = typeof formatPlaytime === "function" && item.playtime_sec ? ` · ${formatPlaytime(item.playtime_sec)}` : "";
    const icInner = item.custom_icon ? `<img src="${item.custom_icon}" alt="" />` : (typeof getIconSvg === "function" ? getIconSvg(item.icon || "ice") : "");
    const icHtml = icInner ? `<span class="inst-icon-mini">${icInner}</span>` : "";
    const grpTag = item.group && item.group.trim() ? ` · ${esc(item.group.trim())}` : "";
    card.innerHTML = `
      <div class="inst-top">
        <span class="inst-badge" style="color:${esc(item.accent || "#38bdf8")}; background:rgba(56,189,248,0.12)">${esc(item.loader)}</span>
        <button class="inst-del" type="button">✕</button>
      </div>
      <div class="inst-title-row">${icHtml}<h4>${esc(item.name)}</h4></div>
      <small>MC ${esc(item.mc_version)} · ${itemRam} МБ${ptShort}${grpTag}</small>
    `;
    card.onclick = () => selectInstance(item.id);
    card.querySelector(".inst-del").onclick = async (e) => {
      e.stopPropagation();
      const dict = _currentDict();
      let hasWorlds = false;
      try {
        const wr = await window.pywebview.api.has_instance_worlds(item.id);
        hasWorlds = Boolean(wr && wr.has_worlds);
      } catch (_) {}
      const res = await askConfirm(
        `${dict.delete_confirm_q || "Удалить сборку"} «${item.name}»?`,
        dict.delete_confirm_t || "Удаление сборки",
        dict.delete || "Удалить",
        hasWorlds ? { checkboxLabel: dict.backup_saves_lbl || "Сохранить миры (saves/)", checkboxDefault: true } : null
      );
      const ok = hasWorlds ? Boolean(res && res.ok) : Boolean(res);
      if (!ok) return;
      deleteProfile(item.id, hasWorlds ? Boolean(res.checked) : false);
    };
    grid.appendChild(card);
  });

  if (typeof applyTheme === "function") applyTheme(state.config.theme || "dark");
  if (typeof applyAccentColor === "function") applyAccentColor(state.config.accent_color || "ice");
  if (typeof applyAnimations === "function") applyAnimations(state.config.animations_enabled !== false);
  if (typeof applyLanguage === "function") applyLanguage(state.config.language || "ru");

  document.getElementById("setBaseDir").value = state.config.base_dir || "";
  document.getElementById("setJavaPath").value = state.config.java_path || "";
  document.getElementById("setJvmArgs").value = state.config.jvm_args || "-XX:+UseG1GC";
  document.getElementById("setWinW").value = state.config.window_width || 1280;
  document.getElementById("setWinH").value = state.config.window_height || 720;
  document.getElementById("setShareOptions").checked = Boolean(state.config.share_options);
  const syncOptEl = document.getElementById("setSyncOptions");
  if (syncOptEl) syncOptEl.checked = state.config.sync_options !== false;
  const syncSrvEl = document.getElementById("setSyncServers");
  if (syncSrvEl) syncSrvEl.checked = state.config.sync_servers !== false;
  const syncRpEl = document.getElementById("setSyncResourcepacks");
  if (syncRpEl) syncRpEl.checked = Boolean(state.config.sync_resourcepacks);
  const syncCmdEl = document.getElementById("setSyncCommands");
  if (syncCmdEl) syncCmdEl.checked = state.config.sync_command_history !== false;
  const syncHbEl = document.getElementById("setSyncHotbars");
  if (syncHbEl) syncHbEl.checked = state.config.sync_hotbars !== false;
  document.getElementById("setAutoUpdateMods").checked = Boolean(state.config.auto_update_mods);
  document.getElementById("setFullscreen").checked = Boolean(state.config.fullscreen);
  document.getElementById("setSnapshots").checked = Boolean(state.config.show_snapshots);
  document.getElementById("setShowConsole").checked = Boolean(state.config.show_console_on_launch);
  document.getElementById("setDiscordEnabled").checked = state.config.discord_rpc_enabled !== false;
  const minEl = document.getElementById("setMinimizeOnLaunch");
  if (minEl) minEl.checked = Boolean(state.config.minimize_on_launch);
  const clsEl = document.getElementById("setCloseOnLaunch");
  if (clsEl) clsEl.checked = Boolean(state.config.close_on_launch);
  const animEl = document.getElementById("setAnimationsEnabled");
  if (animEl) animEl.checked = state.config.animations_enabled !== false;
  const skipDelEl = document.getElementById("setSkipDeleteConfirm");
  if (skipDelEl) skipDelEl.checked = Boolean(state.config.skip_delete_confirm);
  if (typeof window._syncVisualSettingCards === "function") window._syncVisualSettingCards();
  renderAccountsList();
}

function populateVersionSelect(versions) {
  const sel = document.getElementById("newProfVersion");
  const list = versions && versions.length ? versions : ["1.21.4", "1.21.1", "1.20.4", "1.20.1", "1.19.4", "1.18.2", "1.16.5", "1.12.2"];
  sel.innerHTML = "";
  list.forEach((v) => {
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = v;
    sel.appendChild(opt);
  });
}

async function refreshLoaderVersions() {
  const loader = document.getElementById("newProfLoader").value;
  const mcVer = document.getElementById("newProfVersion").value;
  const sel = document.getElementById("newProfLoaderVer");
  const note = document.getElementById("loaderCompatNote");
  const createBtn = document.getElementById("createProfileBtn");
  const _d = (typeof _currentDict === "function") ? _currentDict() : {};
  const _autoLbl = _d.np_auto || "Auto (compatible)";
  sel.innerHTML = `<option value="">${esc(_autoLbl)}</option>`;
  if (note) { note.classList.add("hidden"); note.textContent = ""; }
  if (createBtn) createBtn.disabled = false;
  if (loader === "Vanilla" || !mcVer) return;
  const optLoading = document.createElement("option");
  optLoading.textContent = _d.loading_btn || "Loading...";
  optLoading.disabled = true;
  sel.appendChild(optLoading);

  const res = await window.pywebview.api.fetch_loader_versions(loader, mcVer);
  sel.innerHTML = `<option value="">${esc(_autoLbl)}</option>`;
  if (res.ok && res.versions && res.versions.length) {
    res.versions.forEach((v) => {
      const opt = document.createElement("option");
      opt.value = v;
      opt.textContent = v;
      sel.appendChild(opt);
    });
  } else {
    if (note) {
      note.textContent = `⚠ ${loader} не поддерживает Minecraft ${mcVer}. Выберите Vanilla или другую версию MC.`;
      note.classList.remove("hidden");
    }
    if (createBtn) createBtn.disabled = true;
  }
}

async function initApp() {
  const res = await window.pywebview.api.get_state();
  state.config = res.config;
  state.instances = res.instances || [];
  state.accounts = res.accounts || [];
  state.activeInstance = state.instances.find((i) => i.id === state.config.active_instance_id) || state.instances[0];
  state.activeAccount = state.accounts.find((a) => a.id === state.config.active_account_id) || state.accounts[0];
  populateVersionSelect(res.versions);
  renderAll();
  if (typeof loadActiveSkin === "function") loadActiveSkin();
  if (typeof loadQuickServers === "function") loadQuickServers();

  window.pywebview.api.fetch_versions(state.config.show_snapshots).then((vRes) => {
    if (vRes && vRes.versions && vRes.versions.length) {
      state.versions = vRes.versions;
      populateVersionSelect(vRes.versions);
    }
  });
}

async function selectAccount(id) {
  const res = await window.pywebview.api.select_account(id);
  if (res.ok) {
    state.activeAccount = res.account;
    state.config.active_account_id = id;
    renderAll();
    if (typeof loadActiveSkin === "function") loadActiveSkin();
    if (typeof renderQuickServers === "function") renderQuickServers();
    showToast(_t("t_acc_selected", { name: res.account.username }));
  }
}

async function deleteAccount(id) {
  const res = await window.pywebview.api.delete_account(id);
  if (!res.ok) return showToast(res.error || _t("t_err"));
  state.accounts = res.accounts;
  state.activeAccount = state.accounts.find((a) => a.id === res.active_id) || state.accounts[0];
  renderAll();
  if (typeof loadActiveSkin === "function") loadActiveSkin();
  if (typeof renderQuickServers === "function") renderQuickServers();
  showToast(_t("t_acc_deleted"));
}

async function selectInstance(id) {
  const res = await window.pywebview.api.select_instance(id);
  if (res.ok) {
    state.activeInstance = res.instance;
    state.config.active_instance_id = id;
    renderAll();
  }
}

async function deleteProfile(id, backupSaves = false) {
  const res = await window.pywebview.api.delete_profile(id, Boolean(backupSaves));
  if (!res.ok) return showToast(res.error || _t("t_err"));
  state.instances = res.instances;
  state.activeInstance = state.instances.find((i) => i.id === res.active_id) || state.instances[0];
  renderAll();
  showToast(res.backup_path ? _t("t_inst_deleted_bak") : _t("t_inst_deleted"));
}

function renderPagination(currentPage, total, limit) {
  const bar = document.getElementById("paginationBar");
  bar.innerHTML = "";
  const totalPages = Math.max(1, Math.ceil(total / limit));
  if (totalPages <= 1) return;

  const mkBtn = (label, pageNum, disabled = false, active = false) => {
    const b = document.createElement("button");
    b.className = "page-btn" + (active ? " active" : "");
    b.textContent = label;
    b.disabled = disabled;
    b.onclick = () => searchContent(pageNum);
    return b;
  };

  bar.appendChild(mkBtn("←", currentPage - 1, currentPage <= 1));
  const start = Math.max(1, currentPage - 2);
  const end = Math.min(totalPages, start + 4);
  for (let p = start; p <= end; p++) {
    bar.appendChild(mkBtn(String(p), p, false, p === currentPage));
  }
  bar.appendChild(mkBtn("→", currentPage + 1, currentPage >= totalPages));
}

const _searchCache = new Map();

async function searchContent(page = 1) {
  state.page = page;
  const query = document.getElementById("searchInput").value.trim();
  const ctype = document.getElementById("contentTypeSelect").value;
  const sortBy = document.getElementById("sortSelect").value;
  const limit = Number(document.getElementById("pageSizeSelect")?.value || 25);
  const dtWrap = document.getElementById("discoverTargetWrap");
  if (dtWrap) dtWrap.classList.toggle("hidden", ctype === "modpack");
  const statusEl = document.getElementById("discoverStatus");
  const grid = document.getElementById("discoverGrid");

  const instKey = ctype === "modpack" ? "all" : (state.activeInstance?.id || "");
  const cacheKey = `${state.source}|${ctype}|${query}|${page}|${sortBy}|${limit}|${instKey}`;
  let res = _searchCache.get(cacheKey);
  if (!res) {
    statusEl.textContent = `Поиск в ${state.source} (стр. ${page})...`;
    grid.innerHTML = "";
    res = await window.pywebview.api.search_content(state.source, ctype, query, page, sortBy, limit);
    if (res && res.ok) {
      if (_searchCache.size >= 12) _searchCache.delete(_searchCache.keys().next().value);
      _searchCache.set(cacheKey, res);
    }
  } else {
    grid.innerHTML = "";
  }
  if (!res.ok) {
    statusEl.textContent = res.error || "Ошибка поиска";
    document.getElementById("paginationBar").innerHTML = "";
    return;
  }
  const items = res.items || [];
  state.total = res.total || items.length;
  statusEl.textContent = items.length
    ? `Показано ${items.length} из ${state.total} · стр. ${page}`
    : "Ничего не найдено под выбранную сборку.";
  renderPagination(page, state.total, res.limit || limit);

  items.forEach((item) => {
    const card = document.createElement("div");
    card.className = "mod-card";
    const iconHtml = item.icon_url
      ? `<img class="mod-icon" src="${esc(item.icon_url)}" alt="" onerror="this.style.display='none'" />`
      : `<div class="mod-icon-fallback">${esc((item.title || "?")[0].toUpperCase())}</div>`;
    card.innerHTML = `
      <div class="mod-card-top">
        ${iconHtml}
        <div class="mod-meta">
          <h4>${esc(item.title)}</h4>
          <small>от ${esc(item.author)} · ${esc(item.source)}</small>
        </div>
      </div>
      <div class="mod-desc">${esc(item.description || "Без описания")}</div>
      <div class="mod-foot">
        <div class="mod-tags">⬇ ${fmtDownloads(item.downloads)}</div>
        <button class="install-btn${item.installed ? " done" : ""}"${item.installed ? " disabled" : ""}>${item.installed ? "✓ Установлен" : (item.project_type === "modpack" ? "📦 Установить сборку" : "Установить")}</button>
      </div>
    `;
    const btn = card.querySelector(".install-btn");
    btn.onclick = async (e) => {
      e.stopPropagation();
      btn.disabled = true;
      if (item.project_type === "modpack") {
        btn.textContent = "Скачивается...";
        showToast(_t("t_installing_pack", { name: item.title, src: item.source }));
        const mRes = await window.pywebview.api.install_modpack_from_catalog(item);
        if (!mRes.ok) {
          btn.disabled = false;
          btn.textContent = "📦 Установить сборку";
          showToast(mRes.error || _t("t_install_err"));
        }
        return;
      }
      btn.textContent = "Загрузка...";
      const iRes = await window.pywebview.api.install_content(item);
      if (iRes.ok) {
        btn.textContent = "✓ Готово";
        btn.classList.add("done");
        showToast(`${iRes.filename} → ${iRes.folder}/`);
      } else {
        btn.disabled = false;
        btn.textContent = "Установить";
        showToast(iRes.error || _t("t_install_err"));
      }
    };
    card.onmouseenter = () => {
      const ck = `${item.source}:${item.project_id}`;
      if (_projectDetailCache.has(ck) || card._prefetchTimer) return;
      card._prefetchTimer = setTimeout(async () => {
        card._prefetchTimer = null;
        if (_projectDetailCache.has(ck)) return;
        try {
          const r = await window.pywebview.api.get_project_details(item.source, item.project_id);
          if (r && r.ok) _projectDetailCache.set(ck, r);
        } catch {}
      }, 120);
    };
    card.onmouseleave = () => {
      if (card._prefetchTimer) { clearTimeout(card._prefetchTimer); card._prefetchTimer = null; }
    };
    card.onclick = () => openProjectDetail(item, btn);
    grid.appendChild(card);
  });
}

const _projectDetailCache = new Map();

function renderSimpleMarkdown(md) {
  let html = String(md || "").replace(/<(script|style|iframe|object|embed|form)\b[\s\S]*?(?:<\/\1>|\/?>)/gi, "");
  html = html.replace(/```[\s\S]*?```/g, (m) => `<pre><code>${esc(m.replace(/```[a-z]*\n?/i, "").replace(/```$/, ""))}</code></pre>`);
  html = html.replace(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, '<img src="$2" alt="$1" loading="lazy" />');
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  html = html.replace(/^### (.+)$/gm, "<h3>$1</h3>");
  html = html.replace(/^## (.+)$/gm, "<h2>$1</h2>");
  html = html.replace(/^# (.+)$/gm, "<h1>$1</h1>");
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/`([^`]+)`/g, (_, code) => `<code>${esc(code)}</code>`);
  html = html.replace(/^[-*] (.+)$/gm, "<li>$1</li>");
  html = html.replace(/(?:<li>.*<\/li>\s*)+/g, (m) => `<ul>${m}</ul>`);
  html = html.replace(/\n{2,}/g, "</p><p>");
  html = `<p>${html}</p>`
    .replace(/<p>\s*(<(?:h[1-6]|ul|ol|pre|div|center|details|table|blockquote|hr|p)\b)/gi, "$1")
    .replace(/(<\/(?:h[1-6]|ul|ol|pre|div|center|details|table|blockquote|p)>)\s*<\/p>/gi, "$1")
    .replace(/<p>\s*<\/p>/g, "");
  return sanitizeBasicHtml(html);
}

function sanitizeBasicHtml(raw) {
  const tpl = document.createElement("template");
  tpl.innerHTML = raw || "";
  tpl.content.querySelectorAll("script, style, iframe, object, embed, form").forEach((el) => el.remove());
  tpl.content.querySelectorAll("*").forEach((el) => {
    Array.from(el.attributes).forEach((attr) => {
      if (attr.name.toLowerCase().startsWith("on")) el.removeAttribute(attr.name);
    });
    if (el.tagName === "IMG") {
      el.removeAttribute("width");
      el.removeAttribute("height");
      el.setAttribute("loading", "lazy");
    }
    if (el.tagName === "A") {
      el.setAttribute("target", "_blank");
      el.setAttribute("rel", "noopener");
    }
  });
  return tpl.innerHTML;
}

async function openProjectDetail(item, cardInstallBtn) {
  const modal = document.getElementById("projectDetailModal");
  if (!modal) return;
  const iconBox = document.getElementById("pdIconBox");
  iconBox.innerHTML = item.icon_url
    ? `<img src="${esc(item.icon_url)}" alt="" />`
    : esc((item.title || "?")[0].toUpperCase());
  document.getElementById("pdTitle").textContent = item.title || "Проект";
  document.getElementById("pdSourceBadge").textContent = item.source || "Modrinth";
  document.getElementById("pdAuthor").textContent = item.author ? `от ${item.author}` : "";
  document.getElementById("pdDownloads").textContent = `⬇ ${fmtDownloads(item.downloads || 0)}`;
  document.getElementById("pdLikes").textContent = "";
  document.getElementById("pdSummary").textContent = item.description || "";
  document.getElementById("pdCategories").innerHTML = (item.categories || []).map((c) => `<span class="pd-cat-tag">${esc(c)}</span>`).join("");

  const galSec = document.getElementById("pdGallerySection");
  const galBox = document.getElementById("pdGallery");
  galSec.classList.add("hidden");
  galBox.innerHTML = "";
  const descBox = document.getElementById("pdDescription");
  descBox.textContent = "Загрузка описания...";

  const instBtn = document.getElementById("pdInstallBtn");
  instBtn.disabled = Boolean(item.installed);
  instBtn.textContent = item.installed ? "✓ Установлен" : (item.project_type === "modpack" ? "📦 Установить сборку" : "Установить");
  instBtn.onclick = () => {
    if (cardInstallBtn && !cardInstallBtn.disabled) {
      cardInstallBtn.click();
      instBtn.disabled = true;
      instBtn.textContent = item.project_type === "modpack" ? "Скачивается..." : "Загрузка...";
    }
  };

  let siteUrl = item.url || "";
  const siteBtn = document.getElementById("pdOpenSiteBtn");
  siteBtn.onclick = () => {
    if (siteUrl) window.pywebview.api.open_external_url(siteUrl);
  };

  const dict = _currentDict();
  const trBtn = document.getElementById("pdTranslateBtn");
  const sumEl = document.getElementById("pdSummary");
  let _origSummary = sumEl ? sumEl.textContent : "";
  let _origDescHtml = "";
  let _isTranslated = false;
  if (trBtn) {
    trBtn.classList.remove("active");
    trBtn.disabled = false;
    trBtn.textContent = dict.pd_translate || "🌐 Перевести";
    trBtn.onclick = async () => {
      if (_isTranslated) {
        if (sumEl) sumEl.textContent = _origSummary;
        if (_origDescHtml) descBox.innerHTML = _origDescHtml;
        descBox.querySelectorAll("img").forEach((img) => { img.onerror = () => { img.style.display = "none"; }; });
        _isTranslated = false;
        trBtn.classList.remove("active");
        trBtn.textContent = dict.pd_translate || "🌐 Перевести";
        return;
      }
      if (!window.pywebview?.api?.translate_text) return;
      const targetLang = (state?.config?.language || "ru");
      trBtn.disabled = true;
      trBtn.textContent = dict.pd_translating || "⏳ Перевод...";
      try {
        if (sumEl && _origSummary.trim()) {
          const sr = await window.pywebview.api.translate_text(_origSummary, targetLang);
          if (sr && sr.ok && sr.text) sumEl.textContent = sr.text;
        }
        const walker = document.createTreeWalker(descBox, NodeFilter.SHOW_TEXT, null);
        const textNodes = [];
        let node;
        while ((node = walker.nextNode())) {
          const parentTag = node.parentElement?.tagName || "";
          if (["SCRIPT", "STYLE", "CODE", "PRE"].includes(parentTag)) continue;
          const val = node.nodeValue || "";
          if (val.trim().length > 1) textNodes.push(node);
        }
        if (textNodes.length) {
          const SEP = "\n[[[FR_SPLIT]]]\n";
          let batch = [];
          let batchLen = 0;
          const flushBatch = async () => {
            if (!batch.length) return;
            const joined = batch.map((n) => n.nodeValue.trim()).join(SEP);
            const r = await window.pywebview.api.translate_text(joined, targetLang);
            if (r && r.ok && r.text) {
              const parts = r.text.split(/\[\[\[?\s*FR_SPLIT\s*\]?\]\]/i);
              if (parts.length === batch.length) {
                batch.forEach((n, idx) => { n.nodeValue = ` ${parts[idx].trim()} `; });
              } else {
                for (const n of batch) {
                  const single = await window.pywebview.api.translate_text(n.nodeValue.trim(), targetLang);
                  if (single && single.ok && single.text) n.nodeValue = ` ${single.text.trim()} `;
                }
              }
            }
            batch = [];
            batchLen = 0;
          };
          for (const n of textNodes) {
            const len = n.nodeValue.trim().length + SEP.length;
            if (batch.length && batchLen + len > 950) await flushBatch();
            batch.push(n);
            batchLen += len;
          }
          await flushBatch();
        }
        _isTranslated = true;
        trBtn.classList.add("active");
        trBtn.textContent = dict.pd_original || "↩ Оригинал";
      } catch {
        showToast(_t("t_translate_err"));
        trBtn.textContent = dict.pd_translate || "🌐 Перевести";
      } finally {
        trBtn.disabled = false;
      }
    };
  }

  modal.classList.remove("hidden");

  const cacheKey = `${item.source}:${item.project_id}`;
  let res = _projectDetailCache.get(cacheKey);
  if (!res) {
    res = await window.pywebview.api.get_project_details(item.source, item.project_id);
    if (res && res.ok) _projectDetailCache.set(cacheKey, res);
  }
  if (!res || !res.ok) {
    descBox.textContent = (res && res.error) ? `Не удалось загрузить описание: ${res.error}` : "Не удалось загрузить описание.";
    return;
  }
  if (res.url) siteUrl = res.url;
  if (res.followers) document.getElementById("pdLikes").textContent = `❤ ${fmtDownloads(res.followers)}`;
  if (res.categories && res.categories.length) {
    document.getElementById("pdCategories").innerHTML = res.categories.map((c) => `<span class="pd-cat-tag">${esc(c)}</span>`).join("");
  }
  const shots = res.gallery || [];
  if (shots.length) {
    galSec.classList.remove("hidden");
    galBox.innerHTML = "";
    shots.forEach((s) => {
      const img = document.createElement("img");
      img.className = "pd-shot";
      img.src = s.thumb || s.url;
      img.alt = s.title || "";
      img.title = s.title || s.description || "Нажмите для увеличения";
      img.loading = "lazy";
      img.onerror = () => { img.style.display = "none"; };
      img.onclick = () => {
        document.getElementById("imgPreviewEl").src = s.url || s.thumb;
        document.getElementById("imgPreviewModal").classList.remove("hidden");
      };
      galBox.appendChild(img);
    });
  }
  if (res.body_html) {
    descBox.innerHTML = sanitizeBasicHtml(res.body_html);
  } else if (res.body_md) {
    descBox.innerHTML = renderSimpleMarkdown(res.body_md);
  } else {
    descBox.textContent = res.description || "Описание отсутствует.";
  }
  _origDescHtml = descBox.innerHTML;
  descBox.querySelectorAll("img").forEach((img) => {
    img.onerror = () => { img.style.display = "none"; };
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const pdModal = document.getElementById("projectDetailModal");
  document.getElementById("pdCloseBtn")?.addEventListener("click", () => pdModal?.classList.add("hidden"));
  pdModal?.addEventListener("click", (e) => {
    if (e.target.id === "projectDetailModal") pdModal.classList.add("hidden");
  });
});

let _installedModsCache = [];
let _installedModsFilter = "all";
let _installedModsSort = "name";
let _installedModsSearch = "";

async function loadInstalledMods() {
  const res = await window.pywebview.api.get_installed_mods();
  _installedModsCache = res.mods || [];
  renderInstalledMods(_installedModsCache);
}

function renderInstalledMods(mods) {
  if (Array.isArray(mods)) _installedModsCache = mods;
  const source = _installedModsCache || [];
  const dict = _currentDict();
  const list = document.getElementById("installedList");
  if (!list) return;
  list.innerHTML = "";
  if (!source.length) {
    list.innerHTML = `<div class="muted" style="padding:18px;">${esc(dict.mods_empty || "В этой сборке пока нет модов. Найдите их в каталоге!")}</div>`;
    return;
  }
  const q = (_installedModsSearch || "").trim().toLowerCase();
  let filtered = source.filter((m) => {
    if (_installedModsFilter === "enabled" && !m.enabled) return false;
    if (_installedModsFilter === "disabled" && m.enabled) return false;
    if (q && !String(m.display_name || m.name || "").toLowerCase().includes(q)) return false;
    return true;
  });
  filtered = filtered.slice().sort((a, b) => {
    if (_installedModsSort === "size") return (Number(b.size_kb) || 0) - (Number(a.size_kb) || 0);
    return String(a.display_name || a.name || "").localeCompare(String(b.display_name || b.name || ""), undefined, { sensitivity: "base" });
  });
  if (!filtered.length) {
    list.innerHTML = `<div class="muted" style="padding:18px;">${esc(dict.mods_no_match || "По заданному фильтру моды не найдены.")}</div>`;
    return;
  }
  filtered.forEach((m) => {
    const row = document.createElement("div");
    row.className = "installed-row" + (m.enabled ? "" : " disabled");
    row.innerHTML = `
      <div><strong>${esc(m.display_name)}</strong><div class="muted" style="font-size:12px;">${m.size_kb} ${esc(dict.iv_kb || "КБ")} · ${esc(m.enabled ? (dict.iv_enabled || "Активен") : (dict.iv_disabled || "Отключён"))}</div></div>
      <div class="installed-actions">
        <button class="ghost-btn">${esc(m.enabled ? (dict.btn_disable_short || "Выкл") : (dict.btn_enable_short || "Вкл"))}</button>
        <button class="del-btn">${esc(dict.delete || "Удалить")}</button>
      </div>
    `;
    row.querySelector(".ghost-btn").onclick = async () => {
      const r = await window.pywebview.api.toggle_installed_mod(m.name);
      renderInstalledMods(r.mods || []);
    };
    row.querySelector(".del-btn").onclick = async () => {
      const r = await window.pywebview.api.delete_installed_mod(m.name);
      renderInstalledMods(r.mods || []);
      state._lastDiscoverKey = null;
      showToast(_t("t_deleted_item", { name: m.display_name }));
    };
    list.appendChild(row);
  });
}

function appendConsole(line) {
  const box = document.getElementById("consoleOutput");
  box.textContent += "\n" + line;
  box.scrollTop = box.scrollHeight;
}

window.onFrostiumEvent = (event, payload) => {
  if (event === "status") {
    const hs = document.getElementById("heroStatus"); if (hs) hs.textContent = payload.text;
    appendConsole(`[INFO] ${payload.text}`);
  } else if (event === "progress") {
    const wrap = document.getElementById("progressWrap");
    const bar = document.getElementById("progressBar");
    if (wrap) wrap.classList.add("show");
    const pct = payload.total > 0 ? Math.min(100, Math.round((payload.current / payload.total) * 100)) : 0;
    if (bar) bar.style.width = pct + "%";
  } else if (event === "log") {
    appendConsole(payload.line);
  } else if (event === "crash") {
    const ct = document.getElementById("crashTitle"); if (ct) ct.textContent = payload.title;
    const cd = document.getElementById("crashDetails"); if (cd) cd.textContent = payload.details;
    document.getElementById("crashBanner")?.classList.remove("hidden");
  } else if (event === "error") {
    const hs = document.getElementById("heroStatus"); if (hs) hs.textContent = `Ошибка: ${payload.text}`;
    appendConsole(`[ERROR] ${payload.text}`);
    showToast(`${_t("t_err")}: ${payload.text}`);
  } else if (event === "ms_login_done") {
    const msSt = document.getElementById("msLoginStatus") || document.getElementById("msStatusText");
    if (payload.ok) {
      state.accounts = payload.accounts;
      state.activeAccount = payload.account;
      state.config.active_account_id = payload.account.id;
      renderAll();
      if (msSt) {
        msSt.textContent = `✓ ${payload.account.username} (Microsoft)`;
        msSt.style.color = "#34d399";
      }
      showToast(_t("t_ms_ok", { name: payload.account.username }));
    } else {
      if (msSt) {
        msSt.textContent = payload.error || "Ошибка входа Microsoft";
        msSt.style.color = "#ef4444";
      }
      showToast(_t("t_ms_err", { err: payload.error || "?" }));
    }
  } else if (event === "game_state") {
    state.running = Boolean(payload && payload.running);
    state.launching = false;
    document.querySelectorAll(".qs-play-btn").forEach((b) => { b.disabled = state.running; });
    if (window._setLaunchBtnState) {
      window._setLaunchBtnState(state.running ? "playing" : "ready");
    } else {
      const btn = document.getElementById("launchBtn");
      const txt = document.getElementById("launchBtnText");
      if (btn) btn.disabled = state.running;
      if (txt) txt.textContent = state.running ? "В ИГРЕ" : "ИГРАТЬ";
    }
    const hs = document.getElementById("heroStatus"); if (hs) hs.textContent = payload.text;
    if (!state.running) {
      setTimeout(() => document.getElementById("progressWrap")?.classList.remove("show"), 1200);
    }
  }
};

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".rail-btn[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll(".source-switch .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".source-switch .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.source = btn.dataset.source;
      searchContent(1);
    });
  });

  document.querySelectorAll(".acc-tabs .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".acc-tabs .seg-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const isMs = btn.dataset.accTab === "ms";
      document.getElementById("accPanelMs").classList.toggle("hidden", !isMs);
      document.getElementById("accPanelOffline").classList.toggle("hidden", isMs);
    });
  });

  const _swBtn = document.getElementById("heroSwitchInstBtn");
  const _swPop = document.getElementById("heroInstPopover");
  const _swList = document.getElementById("heroInstPopoverList");
  const renderInstPopover = () => {
    if (!_swList) return;
    _swList.innerHTML = "";
    (state.instances || []).forEach((it) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "hero-inst-pop-item" + (state.activeInstance && it.id === state.activeInstance.id ? " active" : "");
      const iconHtml = it.custom_icon
        ? `<img src="${it.custom_icon}" alt="" style="width:20px;height:20px;border-radius:5px;object-fit:cover;" />`
        : (typeof getIconSvg === "function" ? getIconSvg(it.icon) : "❄️");
      btn.innerHTML = `
        <span class="hero-inst-pop-left">
          <span class="hero-inst-pop-icon">${iconHtml}</span>
          <span class="hero-inst-pop-name">${esc(it.name)}</span>
        </span>
        <span class="hero-inst-pop-meta">${esc(it.loader)} ${esc(it.mc_version)}</span>
      `;
      btn.onclick = async () => {
        if (_swPop) _swPop.classList.add("hidden");
        const r = await window.pywebview.api.select_instance(it.id);
        if (r && r.ok) {
          state.activeInstance = r.instance;
          renderAll();
          showToast(_t("t_inst_selected", { name: r.instance.name }));
        }
      };
      _swList.appendChild(btn);
    });
  };
  if (_swBtn && _swPop) {
    _swBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = _swPop.classList.contains("hidden");
      if (willOpen) renderInstPopover();
      _swPop.classList.toggle("hidden", !willOpen);
    });
    document.addEventListener("click", (e) => {
      if (!_swPop.classList.contains("hidden") && !_swPop.contains(e.target) && e.target !== _swBtn) {
        _swPop.classList.add("hidden");
      }
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !_swPop.classList.contains("hidden")) _swPop.classList.add("hidden");
    });
  }

  function _setLaunchBtnState(mode) {
    state.launching = mode === "loading";
    state.running = mode === "playing" ? true : (mode === "ready" ? false : state.running);
    const dict = (typeof _currentDict === "function") ? _currentDict() : {};
    const label = mode === "loading"
      ? (dict.loading_btn || "ЗАГРУЗКА...")
      : (mode === "playing" ? (dict.in_game_btn || "В ИГРЕ") : (dict.play || "ИГРАТЬ"));
    const dis = mode === "loading" || mode === "playing";
    [["launchBtn", "launchBtnText"], ["ivLaunchBtn", "ivLaunchBtnText"]].forEach(([bid, tid]) => {
      const b = document.getElementById(bid);
      const t = document.getElementById(tid);
      if (b) {
        b.disabled = dis;
        b.classList.toggle("loading", mode === "loading");
      }
      if (t) t.textContent = label;
    });
  }
  window._setLaunchBtnState = _setLaunchBtnState;

  document.getElementById("launchBtn").addEventListener("click", async () => {
    if (state.launching || state.running) return;
    document.getElementById("crashBanner")?.classList.add("hidden");
    const ram = Number(state.activeInstance?.ram_mb || state.config.ram_mb || 4096);
    _setLaunchBtnState("loading");
    document.getElementById("progressWrap")?.classList.add("show");
    document.getElementById("ivProgressWrap")?.classList.add("show");
    if (state.config.show_console_on_launch) switchTab("console");
    const res = await window.pywebview.api.start_game(ram);
    if (!res || !res.ok) {
      _setLaunchBtnState("ready");
      document.getElementById("progressWrap")?.classList.remove("show");
      document.getElementById("ivProgressWrap")?.classList.remove("show");
      showToast((res && res.error) || _t("t_launch_err"));
    }
  });

  document.getElementById("searchBtn").addEventListener("click", () => searchContent(1));
  document.getElementById("contentTypeSelect").addEventListener("change", (e) => {
    const dtWrap = document.getElementById("discoverTargetWrap");
    if (dtWrap) dtWrap.classList.toggle("hidden", e.target.value === "modpack");
    searchContent(1);
  });
  document.getElementById("sortSelect").addEventListener("change", () => searchContent(1));
  document.getElementById("pageSizeSelect")?.addEventListener("change", () => searchContent(1));
  document.getElementById("searchInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") searchContent(1);
  });

  document.getElementById("openModsDirBtn")?.addEventListener("click", () => window.pywebview.api.open_instance_folder("mods"));
  document.getElementById("openRpBtn")?.addEventListener("click", () => window.pywebview.api.open_instance_folder("resourcepacks"));
  document.getElementById("openShBtn")?.addEventListener("click", () => window.pywebview.api.open_instance_folder("shaderpacks"));
  document.getElementById("refreshModsBtn")?.addEventListener("click", loadInstalledMods);
  const _copyLast50Lines = async () => {
    const out = document.getElementById("consoleOutput");
    const raw = (out && out.textContent) || "";
    const lines = raw.split(/\r?\n/).slice(-50).join("\n");
    try {
      await navigator.clipboard.writeText(lines);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = lines;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch {}
      ta.remove();
    }
    showToast(_currentDict().t_copied_50 || "Последние 50 строк скопированы");
  };
  const _openCrashReportsDir = async () => {
    await window.pywebview.api.open_instance_folder("crash-reports");
  };
  document.getElementById("copyLast50Btn")?.addEventListener("click", _copyLast50Lines);
  document.getElementById("copyLast50BannerBtn")?.addEventListener("click", _copyLast50Lines);
  document.getElementById("openCrashDirBtn")?.addEventListener("click", _openCrashReportsDir);
  document.getElementById("openCrashDirBannerBtn")?.addEventListener("click", _openCrashReportsDir);

  document.getElementById("installedSearchInput")?.addEventListener("input", (e) => {
    _installedModsSearch = e.target.value || "";
    renderInstalledMods();
  });
  document.querySelectorAll("#installedFilterPills .chip-mini").forEach((btn) => {
    btn.addEventListener("click", () => {
      _installedModsFilter = btn.dataset.filter || "all";
      document.querySelectorAll("#installedFilterPills .chip-mini").forEach((b) => b.classList.toggle("active", b === btn));
      renderInstalledMods();
    });
  });
  document.getElementById("installedSortSelect")?.addEventListener("change", (e) => {
    _installedModsSort = e.target.value || "name";
    renderInstalledMods();
  });

  document.getElementById("clearConsoleBtn")?.addEventListener("click", () => (document.getElementById("consoleOutput").textContent = ""));
  document.getElementById("closeCrashBanner")?.addEventListener("click", () => document.getElementById("crashBanner").classList.add("hidden"));

  const runUpdateCheck = async () => {
    showToast(_t("t_checking_upd"));
    const res = await window.pywebview.api.check_mod_updates();
    if (!res.ok) return showToast(res.error || _t("t_upd_err"));
    showToast(res.updated.length ? _t("t_updated_mods", { n: res.updated.length }) : _t("t_mods_uptodate"));
    loadInstalledMods();
  };
  document.getElementById("checkModUpdatesBtn")?.addEventListener("click", runUpdateCheck);

  document.getElementById("analyzeCrashBtn").addEventListener("click", async () => {
    const d = await window.pywebview.api.analyze_last_crash();
    showToast(`${d.title}: ${d.details}`);
  });

  let _autoSaveTimer = null;
  let _prevSnapshots = null;
  const runAutoSaveSettings = async (immediate = false) => {
    const badge = document.getElementById("settingsAutoSaveBadge");
    const doSave = async () => {
      const payload = {
        base_dir: document.getElementById("setBaseDir")?.value.trim() || "",
        java_path: document.getElementById("setJavaPath")?.value.trim() || "",
        jvm_args: document.getElementById("setJvmArgs")?.value.trim() || "",
        window_width: Number(document.getElementById("setWinW")?.value) || 1280,
        window_height: Number(document.getElementById("setWinH")?.value) || 720,
        share_options: Boolean(document.getElementById("setShareOptions")?.checked),
        sync_options: Boolean(document.getElementById("setSyncOptions")?.checked),
        sync_servers: Boolean(document.getElementById("setSyncServers")?.checked),
        sync_resourcepacks: Boolean(document.getElementById("setSyncResourcepacks")?.checked),
        sync_command_history: Boolean(document.getElementById("setSyncCommands")?.checked),
        sync_hotbars: Boolean(document.getElementById("setSyncHotbars")?.checked),
        auto_update_mods: Boolean(document.getElementById("setAutoUpdateMods")?.checked),
        fullscreen: Boolean(document.getElementById("setFullscreen")?.checked),
        show_snapshots: Boolean(document.getElementById("setSnapshots")?.checked),
        show_console_on_launch: Boolean(document.getElementById("setShowConsole")?.checked),
        discord_rpc_enabled: Boolean(document.getElementById("setDiscordEnabled")?.checked),
        minimize_on_launch: Boolean(document.getElementById("setMinimizeOnLaunch")?.checked),
        close_on_launch: Boolean(document.getElementById("setCloseOnLaunch")?.checked),
        animations_enabled: document.getElementById("setAnimationsEnabled")?.checked !== false,
        skip_delete_confirm: Boolean(document.getElementById("setSkipDeleteConfirm")?.checked),
        accent_color: state.config.accent_color || "ice",
      };
      await window.pywebview.api.save_settings(payload);
      state.config = { ...state.config, ...payload };
      applyAnimations(payload.animations_enabled);
      applyAccentColor(payload.accent_color);
      if (badge) {
        const d = _currentDict();
        badge.textContent = d.autosave_saved || "Сохранено ✓";
        clearTimeout(badge._t);
        badge._t = setTimeout(() => { badge.textContent = d.autosave_on || "Автосохранение включено"; }, 1800);
      }
      if (_prevSnapshots !== null && payload.show_snapshots !== _prevSnapshots) {
        window.pywebview.api.fetch_versions(payload.show_snapshots).then((vRes) => {
          if (vRes && vRes.versions) populateVersionSelect(vRes.versions);
        });
      }
      _prevSnapshots = payload.show_snapshots;
    };
    clearTimeout(_autoSaveTimer);
    if (immediate) doSave();
    else _autoSaveTimer = setTimeout(doSave, 280);
  };

  const syncVisualSettingCards = () => {
    const isClose = Boolean(document.getElementById("setCloseOnLaunch")?.checked);
    const isMin = Boolean(document.getElementById("setMinimizeOnLaunch")?.checked);
    const mode = isClose ? "close" : isMin ? "minimize" : "keep";
    document.querySelectorAll("#launchBehaviorCards .pulse-choice-card").forEach((b) => {
      b.classList.toggle("active", b.dataset.launchMode === mode);
    });
    const isFs = Boolean(document.getElementById("setFullscreen")?.checked);
    document.querySelectorAll("#windowModeCards .pulse-choice-card").forEach((b) => {
      b.classList.toggle("active", b.dataset.winMode === (isFs ? "fullscreen" : "windowed"));
    });
  };
  document.querySelectorAll("#launchBehaviorCards .pulse-choice-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.dataset.launchMode;
      const minCb = document.getElementById("setMinimizeOnLaunch");
      const clCb = document.getElementById("setCloseOnLaunch");
      if (minCb) minCb.checked = (m === "minimize");
      if (clCb) clCb.checked = (m === "close");
      syncVisualSettingCards();
      runAutoSaveSettings(true);
    });
  });
  document.querySelectorAll("#windowModeCards .pulse-choice-card").forEach((btn) => {
    btn.addEventListener("click", () => {
      const fsCb = document.getElementById("setFullscreen");
      if (fsCb) fsCb.checked = (btn.dataset.winMode === "fullscreen");
      syncVisualSettingCards();
      runAutoSaveSettings(true);
    });
  });
  window._syncVisualSettingCards = syncVisualSettingCards;
  setTimeout(syncVisualSettingCards, 60);

  [
    "setBaseDir", "setJavaPath", "setJvmArgs", "setWinW", "setWinH"
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", () => runAutoSaveSettings(false));
      el.addEventListener("change", () => runAutoSaveSettings(true));
    }
  });
  [
    "setShareOptions", "setSyncOptions", "setSyncServers", "setSyncResourcepacks",
    "setSyncCommands", "setSyncHotbars", "setAutoUpdateMods", "setFullscreen", "setSnapshots",
    "setShowConsole", "setDiscordEnabled", "setMinimizeOnLaunch", "setCloseOnLaunch",
    "setAnimationsEnabled", "setSkipDeleteConfirm"
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("change", () => runAutoSaveSettings(true));
  });

  document.getElementById("createShortcutBtn").addEventListener("click", async () => {
    const res = await window.pywebview.api.create_desktop_shortcut();
    showToast(res.ok ? _t("t_shortcut_ok") : res.error || _t("t_err"));
  });

  const pModal = document.getElementById("profileModal");
  document.getElementById("openNewProfileBtn").addEventListener("click", () => {
    pModal.classList.remove("hidden");
    refreshLoaderVersions();
  });
  document.getElementById("cancelProfileBtn").addEventListener("click", () => pModal.classList.add("hidden"));
  document.getElementById("newProfLoader").addEventListener("change", refreshLoaderVersions);
  document.getElementById("newProfVersion").addEventListener("change", refreshLoaderVersions);
  document.getElementById("createProfileBtn").addEventListener("click", async () => {
    const name = document.getElementById("newProfName").value.trim();
    const loader = document.getElementById("newProfLoader").value;
    const mcVer = document.getElementById("newProfVersion").value;
    const lVer = document.getElementById("newProfLoaderVer").value;
    const ramMb = Math.max(512, Number(document.getElementById("newProfRam").value) || 4096);
    const icon = window._newProfIcon || "ice";
    const res = await window.pywebview.api.create_profile(name, mcVer, loader, lVer, ramMb, icon);
    if (res.ok) {
      state.instances = res.instances;
      state.activeInstance = res.instance;
      pModal.classList.add("hidden");
      document.getElementById("newProfName").value = "";
      renderAll();
      showToast(_t("t_inst_created", { name: res.instance.name }));
    } else {
      showToast(res.error || _t("t_create_err"));
    }
  });

  const aModal = document.getElementById("accountsModal");
  document.getElementById("openAccountsBtn").addEventListener("click", () => { aModal.classList.remove("hidden"); });
  document.getElementById("closeAccountsBtn").addEventListener("click", () => aModal.classList.add("hidden"));
  document.getElementById("addOfflineBtn").addEventListener("click", async () => {
    const nick = document.getElementById("offlineNickInput").value.trim();
    const res = await window.pywebview.api.add_offline_account(nick);
    if (res.ok) {
      state.accounts = res.accounts;
      state.activeAccount = res.account;
      document.getElementById("offlineNickInput").value = "";
      renderAll();
      showToast(_t("t_acc_added", { name: res.account.username }));
    } else {
      showToast(res.error || _t("t_err"));
    }
  });
  document.getElementById("msStartLoginBtn").addEventListener("click", async () => {
    const st = document.getElementById("msLoginStatus");
    st.textContent = "Открываем браузер для входа Microsoft...";
    const res = await window.pywebview.api.start_microsoft_login("");
    st.textContent = res.ok
      ? "Браузер открыт. Завершите вход — аккаунт подключится автоматически."
      : res.error || "Ошибка входа";
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      pModal.classList.add("hidden");
      aModal.classList.add("hidden");
    }
  });
});

window.addEventListener("pywebviewready", initApp);

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".set-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".set-tab").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".set-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      const panel = document.getElementById(`set-panel-${btn.dataset.setTab}`);
      if (panel) panel.classList.add("active");
    });
  });

  document.querySelectorAll("[data-res]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [w, h] = btn.dataset.res.split("x");
      const elW = document.getElementById("setWinW");
      const elH = document.getElementById("setWinH");
      if (elW) elW.value = w;
      if (elH) elH.value = h;
      runAutoSaveSettings(true);
      showToast(_t("t_res_set", { w, h }));
    });
  });

  document.querySelectorAll("[data-jvm]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const val = String(btn.dataset.jvm || "").trim();
      const el = document.getElementById("setJvmArgs");
      if (el) el.value = val;
      state.config.jvm_args = val;
      try {
        await window.pywebview.api.save_settings({ jvm_args: val });
        const badge = document.getElementById("settingsAutoSaveBadge");
        if (badge) {
          const d = _currentDict();
          badge.textContent = d.autosave_saved || "Сохранено ✓";
          clearTimeout(badge._t);
          badge._t = setTimeout(() => { badge.textContent = d.autosave_on || "Автосохранение включено"; }, 1800);
        }
        showToast(_t("t_jvm_saved"));
      } catch {
        showToast(_t("t_jvm_err"));
      }
    });
  });

  const detectJavaBtn = document.getElementById("detectJavaBtn");
  if (detectJavaBtn) {
    detectJavaBtn.addEventListener("click", async () => {
      const dict = _currentDict();
      const box = document.getElementById("javaFoundList");
      box.innerHTML = `<span class="muted" style="font-size:12px;">${esc(dict.java_searching || "Поиск Java...")}</span>`;
      const r = await window.pywebview.api.detect_java_paths();
      box.innerHTML = "";
      if (!r.ok || !r.paths || !r.paths.length) {
        box.innerHTML = `<span class="muted" style="font-size:12px;">${esc(dict.java_not_found || "Не найдено (оставьте пустым для автовыбора)")}</span>`;
        return;
      }
      r.paths.forEach((p) => {
        const c = document.createElement("button");
        c.className = "chip-mini";
        c.type = "button";
        c.textContent = p.length > 48 ? "..." + p.slice(-45) : p;
        c.title = p;
        c.onclick = () => {
          document.getElementById("setJavaPath").value = p;
          showToast(_t("t_java_picked"));
        };
        box.appendChild(c);
      });
    });
  }

  const openBase = document.getElementById("openBaseDirBtn");
  if (openBase) openBase.addEventListener("click", () => window.pywebview.api.open_base_dir());

  const openShared = document.getElementById("openSharedDirBtn");
  if (openShared) openShared.addEventListener("click", () => window.pywebview.api.open_shared_dir());

  const syncOpenShared = document.getElementById("syncOpenSharedBtn");
  if (syncOpenShared) syncOpenShared.addEventListener("click", () => window.pywebview.api.open_shared_dir());

  const clearCache = document.getElementById("clearCacheBtn");
  if (clearCache) {
    clearCache.addEventListener("click", async () => {
      const r = await window.pywebview.api.clear_cache();
      showToast(r.ok ? _t("t_cache_cleared", { n: r.removed }) : (r.error || _t("t_err")));
    });
  }
});

document.addEventListener("DOMContentLoaded", () => {
  const sNow = document.getElementById("syncSharedNowBtn");
  if (sNow) {
    sNow.addEventListener("click", async () => {
      const r = await window.pywebview.api.sync_shared_now(false);
      showToast(r.ok ? _t("t_synced", { n: r.copied }) : (r.error || _t("t_err")));
    });
  }
  const sNowTab = document.getElementById("syncNowBtn");
  if (sNowTab) {
    sNowTab.addEventListener("click", async () => {
      const r = await window.pywebview.api.sync_shared_now(false);
      showToast(r.ok ? _t("t_synced", { n: r.copied }) : (r.error || _t("t_err")));
    });
  }
  const sFrom = document.getElementById("syncFromActiveBtn");
  if (sFrom) {
    sFrom.addEventListener("click", async () => {
      const r = await window.pywebview.api.sync_shared_now(true);
      showToast(r.ok ? _t("t_synced_all", { n: r.copied }) : (r.error || _t("t_err")));
    });
  }
});

const INSTANCE_ICONS = {
  ice: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M4.9 6l14.2 12M19.1 6L4.9 18M9 4l3 3 3-3M9 20l3-3 3 3"/></svg>`,
  grass: `<svg viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="18" height="18" rx="3" fill="#7c5032"/><path d="M3 6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v4l-3 1-3-1-3 2-3-2-3 1-3-1V6z" fill="#4ade80"/></svg>`,
  diamond: `<svg viewBox="0 0 24 24" fill="none" stroke="#a78bfa" stroke-width="2"><polygon points="6 4 18 4 22 10 12 21 2 10 6 4"/></svg>`,
  sword: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14.5 17.5L3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2"/></svg>`,
  pickaxe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 4l6 6M4 20L15 9M7 6c4-3 8-2 11 1 3 3 4 7 1 11"/></svg>`,
  creeper: `<svg viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="3"/><rect x="7" y="7" width="3" height="3" fill="#4ade80"/><rect x="14" y="7" width="3" height="3" fill="#4ade80"/><path d="M9 17v-3h6v3M10 14v-2h4v2"/></svg>`,
  heart: `<svg viewBox="0 0 24 24" fill="none" stroke="#fb7185" stroke-width="2"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z"/></svg>`,
  bolt: `<svg viewBox="0 0 24 24" fill="none" stroke="#f87171" stroke-width="2" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  star: `<svg viewBox="0 0 24 24" fill="none" stroke="#fbbf24" stroke-width="2" stroke-linejoin="round"><polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.7 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"/></svg>`,
  flame: `<svg viewBox="0 0 24 24" fill="none" stroke="#fb923c" stroke-width="2"><path d="M12 2c1 4 6 6 6 11a6 6 0 1 1-12 0c0-3 2-5 4-7 0 2 2 2 2 0V2z"/></svg>`,
  anvil: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M3 8h18v3l-4 2v4h3v2H4v-2h3v-4l-4-2V8z"/></svg>`,
  shield: `<svg viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  cube: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2l8 4.5v11L12 22l-8-4.5v-11L12 2zM12 22V11M20 6.5L12 11 4 6.5"/></svg>`,
  compass: `<svg viewBox="0 0 24 24" fill="none" stroke="#2dd4bf" stroke-width="2"><circle cx="12" cy="12" r="9"/><polygon points="16.2 7.8 14.1 14.1 7.8 16.2 9.9 9.9 16.2 7.8"/></svg>`,
  cat: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3.1-9-7.56c0-1.2.43-2.37 1-3.44 0 0-1.82-6.42-.42-7 1.39-.58 4.64.26 6.42 2.26.65-.17 1.33-.26 2-.26z"/></svg>`,
  book: `<svg viewBox="0 0 24 24" fill="none" stroke="#c084fc" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20M4 19.5V5a2 2 0 0 1 2-2h14v18H6.5A2.5 2.5 0 0 1 4 19.5z"/></svg>`,
};

function getIconSvg(key) {
  return INSTANCE_ICONS[key] || INSTANCE_ICONS.ice;
}

window._newProfIcon = "ice";
window._editProfIcon = "ice";

function renderIconPicker(containerId, currentKey, onPick) {
  const box = document.getElementById(containerId);
  if (!box) return;
  box.innerHTML = "";
  Object.keys(INSTANCE_ICONS).forEach((k) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "icon-tile" + (k === currentKey ? " active" : "");
    btn.title = k;
    btn.innerHTML = INSTANCE_ICONS[k];
    btn.onclick = () => {
      box.querySelectorAll(".icon-tile").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      onPick(k);
    };
    box.appendChild(btn);
  });
}

function applyTheme(themeVal) {
  let effective = themeVal || "dark";
  if (effective === "system") {
    effective = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  document.body.setAttribute("data-theme", effective);
  document.querySelectorAll(".theme-card").forEach((c) => {
    c.classList.toggle("active", c.dataset.themeVal === (themeVal || "dark"));
  });
}

const LANGUAGES = [
  { code: "en", flag: "🇺🇸", name: "English (United States)", sub: "English (US)" },
  { code: "de-CH", flag: "🇨🇭", name: "Deutsch (Schweiz)", sub: "German (Switzerland)" },
  { code: "de", flag: "🇩🇪", name: "Deutsch (Deutschland)", sub: "German (Germany)" },
  { code: "es-419", flag: "🇲🇽", name: "Español (Latinoamérica)", sub: "Spanish (Latin America)" },
  { code: "es", flag: "🇪🇸", name: "Español (España)", sub: "Spanish (Spain)" },
  { code: "fr", flag: "🇫🇷", name: "Français", sub: "French" },
  { code: "it", flag: "🇮🇹", name: "Italiano (Italia)", sub: "Italian (Italy)" },
  { code: "ja", flag: "🇯🇵", name: "日本語", sub: "Japanese" },
  { code: "ko", flag: "🇰🇷", name: "한국어 (대한민국)", sub: "Korean" },
  { code: "pl", flag: "🇵🇱", name: "Polski", sub: "Polish" },
  { code: "pt", flag: "🇧🇷", name: "Português (Brasil)", sub: "Portuguese (Brazil)" },
  { code: "ru", flag: "🇷🇺", name: "Русский", sub: "Russian" },
  { code: "uk", flag: "🇺🇦", name: "Українська", sub: "Ukrainian" },
  { code: "zh", flag: "🇨🇳", name: "简体中文 (中国大陆)", sub: "Chinese (Simplified)" },
  { code: "zh-TW", flag: "🇹🇼", name: "正體中文 (臺灣)", sub: "Chinese (Traditional)" },
  { code: "hu", flag: "🇭🇺", name: "Magyar (Magyarország)", sub: "Hungarian" },
  { code: "nl", flag: "🇳🇱", name: "Nederlands", sub: "Dutch" },
  { code: "sv", flag: "🇸🇪", name: "Svenska", sub: "Swedish" },
  { code: "tr", flag: "🇹🇷", name: "Türkçe", sub: "Turkish" },
  { code: "vi", flag: "🇻🇳", name: "Tiếng Việt", sub: "Vietnamese" },
  { code: "cs", flag: "🇨🇿", name: "Čeština", sub: "Czech" },
  { code: "sr", flag: "🇷🇸", name: "Srpski (Latinica)", sub: "Serbian (Latin)" },
  { code: "he", flag: "🇮🇱", name: "עברית (ישראל)", sub: "Hebrew" },
  { code: "ms", flag: "🇲🇾", name: "Bahasa Melayu", sub: "Malay" },
  { code: "pt-PT", flag: "🇵🇹", name: "Português (Portugal)", sub: "Portuguese (Portugal)" },
  { code: "ro", flag: "🇷🇴", name: "Română (România)", sub: "Romanian" },
  { code: "id", flag: "🇮🇩", name: "Bahasa Indonesia", sub: "Indonesian" },
  { code: "nb", flag: "🇳🇴", name: "Norsk (Bokmål)", sub: "Norwegian (Bokmål)" },
  { code: "da", flag: "🇩🇰", name: "Dansk", sub: "Danish" },
  { code: "fil", flag: "🇵🇭", name: "Filipino", sub: "Filipino" },
  { code: "fi", flag: "🇫🇮", name: "Suomi", sub: "Finnish" },
  { code: "th", flag: "🇹🇭", name: "ไทย", sub: "Thai" },
];

const LANG_INTL_TAGS = {
  en: "en-US", "de-CH": "de-CH", de: "de-DE", "es-419": "es-419", es: "es-ES",
  fr: "fr", it: "it-IT", ja: "ja", ko: "ko", pl: "pl", pt: "pt-BR",
  ru: "ru", uk: "uk", zh: "zh-Hans", "zh-TW": "zh-Hant", hu: "hu",
  nl: "nl", sv: "sv", tr: "tr", vi: "vi", cs: "cs", sr: "sr-Latn",
  he: "he", ms: "ms", "pt-PT": "pt-PT", ro: "ro", id: "id",
  nb: "nb", da: "da", fil: "fil", fi: "fi", th: "th",
};

const LANG_SUB_NAMES = {
  ru: {
    en: "Английский (США)", "de-CH": "Немецкий (Швейцария)", de: "Немецкий (Германия)",
    "es-419": "Испанский (Латинская Америка)", es: "Испанский (Испания)", fr: "Французский",
    it: "Итальянский (Италия)", ja: "Японский", ko: "Корейский", pl: "Польский",
    pt: "Португальский (Бразилия)", ru: "Русский", uk: "Украинский",
    zh: "Китайский (упрощённый)", "zh-TW": "Китайский (традиционный)",
    hu: "Венгерский", nl: "Нидерландский", sv: "Шведский", tr: "Турецкий",
    vi: "Вьетнамский", cs: "Чешский", sr: "Сербский (латиница)", he: "Иврит",
    ms: "Малайский", "pt-PT": "Португальский (Португалия)", ro: "Румынский",
    id: "Индонезийский", nb: "Норвежский (букмол)", da: "Датский",
    fil: "Филиппинский", fi: "Финский", th: "Тайский",
  },
  uk: {
    en: "Англійська (США)", "de-CH": "Німецька (Швейцарія)", de: "Німецька (Німеччина)",
    "es-419": "Іспанська (Латинська Америка)", es: "Іспанська (Іспанія)", fr: "Французька",
    it: "Італійська (Італія)", ja: "Японська", ko: "Корейська", pl: "Польська",
    pt: "Португальська (Бразилія)", ru: "Російська", uk: "Українська",
    zh: "Китайська (спрощена)", "zh-TW": "Китайська (традиційна)",
    hu: "Угорська", nl: "Нідерландська", sv: "Шведська", tr: "Турецька",
    vi: "В'єтнамська", cs: "Чеська", sr: "Сербська (латиниця)", he: "Іврит",
    ms: "Малайська", "pt-PT": "Португальська (Португалія)", ro: "Румунська",
    id: "Індонезійська", nb: "Норвезька (букмол)", da: "Данська",
    fil: "Філіппінська", fi: "Фінська", th: "Тайська",
  },
  en: {
    en: "English (US)", "de-CH": "German (Switzerland)", de: "German (Germany)",
    "es-419": "Spanish (Latin America)", es: "Spanish (Spain)", fr: "French",
    it: "Italian (Italy)", ja: "Japanese", ko: "Korean", pl: "Polish",
    pt: "Portuguese (Brazil)", ru: "Russian", uk: "Ukrainian",
    zh: "Chinese (Simplified)", "zh-TW": "Chinese (Traditional)",
    hu: "Hungarian", nl: "Dutch", sv: "Swedish", tr: "Turkish",
    vi: "Vietnamese", cs: "Czech", sr: "Serbian (Latin)", he: "Hebrew",
    ms: "Malay", "pt-PT": "Portuguese (Portugal)", ro: "Romanian",
    id: "Indonesian", nb: "Norwegian (Bokmål)", da: "Danish",
    fil: "Filipino", fi: "Finnish", th: "Thai",
  },
};

function getLocalizedLangName(targetCode, uiLang) {
  const map = LANG_SUB_NAMES[uiLang];
  if (map && map[targetCode]) return map[targetCode];
  try {
    if (typeof Intl !== "undefined" && typeof Intl.DisplayNames === "function") {
      const uiTag = LANG_INTL_TAGS[uiLang] || uiLang || "en";
      const tgtTag = LANG_INTL_TAGS[targetCode] || targetCode;
      const dn = new Intl.DisplayNames([uiTag], { type: "language" });
      const label = dn.of(tgtTag);
      if (label && label.toLowerCase() !== tgtTag.toLowerCase()) {
        return label.charAt(0).toUpperCase() + label.slice(1);
      }
    }
  } catch (_) {}
  const meta = LANGUAGES.find((x) => x.code === targetCode);
  return meta ? meta.sub : targetCode;
}

const I18N = {
  ru: {
    play: "ИГРАТЬ", edit: "✏️ Изменить", new_inst: "+ Сборка", imp_btn: "📥 Импорт", exp_btn: "📤 Экспорт",
    upd_btn: "🔄 Обновить моды", dup_btn: "📋 Дублировать", ready: "Готово к запуску",
    set_game: "🎮 Игра", set_java: "☕ Java и память", set_appearance: "🎨 Внешний вид", set_language: "🌐 Язык", set_data: "📁 Папки и данные",
    save_settings: "Сохранить настройки", ram_title: "Выделенная память",
    settings_title: "Настройки", settings_desc: "Управление игрой, Java, Discord и данными лаунчера",
    q_mods: "📦 Моды", q_rp: "🎨 Ресурспаки", q_sh: "✨ Шейдеры", q_installed: "🧩 Установленные", q_diag: "🛠 Диагностика", q_settings: "⚙ Настройки",
    discover_title: "Каталог контента", opt_mod: "Моды", opt_shader: "Шейдеры", opt_rp: "Ресурспаки", opt_modpack: "Модпаки",
    sort_dl: "По скачиваниям", sort_rel: "По популярности", sort_upd: "По обновлениям", sort_new: "Сначала новые",
    search_ph: "Поиск (Sodium, JEI, Create, Iris...)", btn_search: "Найти",
    mods_title: "Установленные моды", btn_check_upd: "🔄 Проверить обновления", btn_refresh_list: "Обновить список", btn_open_mods: "Открыть mods/",
    worlds_title: "Миры и скриншоты", btn_refresh: "Обновить", worlds_panel: "Миры (saves)", shots_panel: "Скриншоты",
    console_title: "Диагностика и лог запуска", console_desc: "Нужна, чтобы видеть загрузку и сразу понимать, какой мод вызвал ошибку",
    btn_analyze: "🩺 Найти причину сбоя", btn_clear: "Очистить", console_ready: "FrostiumClient v1.0 готов к работе...",
    win_params_title: "Параметры окна Minecraft", win_w: "Ширина окна", win_h: "Высота окна",
    sync_now: "🔄 Синхронизировать настройки сейчас", sync_from_active: "📤 Взять из текущей сборки для всех",
    tog_share: "Общие настройки Minecraft", tog_share_d: "Синхронизирует options.txt и список серверов между всеми сборками",
    tog_autoupd: "Автообновление модов при запуске", tog_autoupd_d: "Проверяет обновления по SHA-1 через Modrinth перед стартом игры",
    tog_fs: "Полноэкранный режим", tog_fs_d: "Открывать Minecraft сразу на весь экран",
    tog_console: "Открывать лог при запуске", tog_console_d: "Автоматически переключаться на вкладку «Консоль»",
    tog_discord: "Показывать статус в Discord", tog_discord_d: "Отображает лаунчер, активную сборку, версию и время игры",
    tog_min: "Сворачивать при запуске игры", tog_min_d: "Освобождает ресурсы и восстанавливает окно после выхода",
    tog_close: "Закрывать лаунчер после запуска", tog_close_d: "Полностью выгружает окно после старта Minecraft",
    tog_anim: "Плавные анимации", tog_anim_d: "Отключите для максимальной скорости на слабых ПК",
    java_title: "Java и JVM-аргументы", java_path_lbl: "Путь к java.exe (пусто = автоопределение)", java_path_ph: "Авто (из PATH)",
    btn_find_java: "Найти Java", jvm_lbl: "Дополнительные JVM-аргументы",
    jvm_g1: "G1GC (Базовый)", jvm_aikar: "Aikar (Рекомендуемый)", jvm_zgc: "ZGC (Новые Java 21+)",
    java_ram_hint: "ОЗУ настраивается в МБ для каждой сборки на главном экране или в окне редактирования.",
    theme_title: "Тема оформления", theme_desc: "Выберите цветовую тему FrostiumClient.",
    theme_dark: "🌙 Тёмная", theme_light: "☀️ Светлая", theme_sys: "💻 Системная",
    accent_title: "Акцентный цвет", accent_desc: "Подсветка кнопок, вкладок и активных элементов.",
    ac_ice: "Лёд", ac_mint: "Мята", ac_violet: "Аметист", ac_amber: "Янтарь", ac_rose: "Роза",
    lang_title: "Язык интерфейса", lang_desc: "Выберите основной язык меню и кнопок лаунчера.", lang_search_ph: "Поиск языка...",
    data_title: "Папки и обслуживание", base_dir_lbl: "Папка сборок и Minecraft",
    btn_open_base: "📂 Папка лаунчера", btn_open_shared: "⚙️ Общие настройки",
    btn_shortcut: "📌 Ярлык на Рабочем столе", btn_clear_cache: "🧹 Очистить кэш",
    cache_hint: "Очистка кэша удаляет только временные файлы загрузки — сборки, миры и моды остаются нетронутыми.",
    your_instances: "Ваши сборки", ram_and_actions: "Память и быстрые действия", btn_open_inst: "📂 Открыть сборку", btn_folder: "📁 Папка", quick_launch: "▶ Быстрый запуск",
    quick_actions_title: "Быстрые действия", after_launch_title: "После запуска игры", autosave_on: "Автосохранение включено", autosave_saved: "Сохранено ✓",
    after_launch_sub: "Что делать с окном лаунчера, когда Minecraft открылся",
    lm_keep: "Оставить открытым", lm_keep_d: "Окно останется на экране",
    lm_min: "Свернуть", lm_min_d: "Уйдёт в панель задач",
    lm_close: "Закрыть", lm_close_d: "Полностью выгрузится",
    win_params_sub: "Обычный размер окна или сразу на весь экран",
    wm_win: "В окне", wm_win_d: "Удобно переключаться между окнами",
    wm_fs: "На весь экран", wm_fs_d: "Максимум погружения без рамок",
    convenience_title: "Удобства и запуск",
    crash_title: "Обнаружена ошибка запуска", show_in_mods: "Показать в модах", open_log: "Открыть лог",
    install_dep: "Докачать", skipped_title: "Не удалось скачать моды",
    skipped_sub: "Часть модов пропущена (чаще всего автор запретил скачивание через API). Открой ссылки и докинь .jar в папку mods/",
    open_page: "Открыть", cancel: "Отмена", delete: "Удалить",
    delete_confirm_t: "Удаление сборки", delete_confirm_q: "Удалить сборку",
    backup_saves_lbl: "Сохранить миры (saves/)",
    confirm_title: "Подтверждение",
    del_server_t: "Удаление сервера", del_server_q: "Удалить сервер «{name}» из быстрого входа?",
    del_shot_t: "Удаление скриншота", del_shot_q: "Удалить скриншот «{name}»?",
    del_worlds_t: "Удаление миров", del_worlds_q: "Удалить выбранные миры ({n} шт.)? Это действие необратимо.",
    del_shots_t: "Удаление скриншотов", del_shots_q: "Удалить выбранные скриншоты ({n} шт.)? Это действие необратимо.",
    skin_del_t: "Удаление скина", skin_del_q: "Удалить скин «{name}» из библиотеки?",
    select_all: "Выбрать все", deselect_all: "Снять выделение",
    delete_selected: "Удалить выбранные ({n})", backup_btn: "💾 Бэкап",
    tog_skip_del: "Быстрое удаление (без подтверждения)",
    tog_skip_del_d: "Удаляет миры, скриншоты, скины и быстрые серверы сразу без окна подтверждения",
    worlds_empty: "В этой сборке пока нет миров (saves/).",
    shots_empty: "Скриншотов пока нет (нажмите F2 в Minecraft).",
    deleted_worlds_n: "Удалено миров: {n}",
    deleted_shots_n: "Удалено скриншотов: {n}",
    deleted_skin: "Удалён скин: {name}",
    deleted_srv: "Удалён: {name}",
    mods_empty: "В этой сборке пока нет модов. Найдите их в каталоге!",
    mods_search_ph: "Поиск по модам...",
    mods_filter_all: "Все",
    mods_filter_on: "Включённые",
    mods_filter_off: "Выключенные",
    mods_sort_name: "По имени",
    mods_sort_size: "По размеру",
    mods_no_match: "По заданному фильтру моды не найдены.",
    btn_copy_last50: "📋 Скопировать 50 строк",
    btn_open_crash_dir: "📁 crash-reports/",
    t_copied_50: "Последние 50 строк лога скопированы",
    iv_auto_backup: "Авто-бэкап миров перед запуском",
    iv_auto_backup_d: "Тихо копирует saves/ в backups/ перед запуском и хранит последние 3 копии.",
    java_searching: "Поиск Java...",
    java_not_found: "Не найдено (оставьте пустым для автовыбора)",
    btn_disable_short: "Выкл", btn_enable_short: "Вкл",
    quick_pick_inst: "Быстрый выбор сборки", pick_inst_title: "Выбрать сборку для запуска",
    refresh_skin: "Обновить скин",
    quick_play_title: "⚔ Быстрая игра", add_server: "+ Добавить сервер",
    add_server_title: "Добавить сервер", server_name_lbl: "Название",
    server_addr_lbl: "Адрес (IP)", license_only_lbl: "Только лицензия (Microsoft)",
    add_btn: "Добавить", quick_play_empty: "Добавь сервер, чтобы заходить на него в один клик с выбранной сборкой.",
    license_required_msg: "Этот сервер доступен только с лицензионного аккаунта Microsoft.",
    add_server_sub: "Выберите сборку для быстрого входа на сервер",
    server_inst_lbl: "Сборка для входа",
    license_only_sub: "Заблокировать вход с офлайн-аккаунта",
    offline_lbl: "Офлайн", inst_fallback: "Сборка", pick_inst_first: "Сначала выберите сборку",
    emote_title: "Анимация",
    np_title: "Новая сборка", np_sub: "Выберите значок, загрузчик, версию и объём памяти",
    np_icon: "Значок", np_name: "Название сборки", np_name_ph: "Например: Ice Create Modpack",
    np_loader: "Загрузчик", np_mc_ver: "Версия Minecraft", np_loader_ver: "Версия загрузчика",
    np_auto: "Авто (подходящая)", np_snap: "Показывать снапшоты",
    np_snap_d: "Включает тестовые и пре-релизные версии Minecraft",
    np_ram: "Выделенная память (МБ)", np_create: "Создать сборку",
    pd_install: "Установить", pd_translate: "🌐 Перевести", pd_original: "↩ Оригинал",
    pd_translating: "⏳ Перевод...", pd_site: "🌐 Сайт", pd_shots: "Скриншоты автора",
    pd_desc: "Описание", pd_loading: "Загрузка описания...",
    server_name_ph: "Мой сервер", server_addr_ph: "play.example.com", loading_btn: "ЗАГРУЗКА...", in_game_btn: "В ИГРЕ",
    skins_tab: "Скины", skins_current: "Текущий", skins_library: "Библиотека",
    skin_new_btn: "+ Новый скин", skin_new_title: "Новый скин", skin_edit_title: "Редактировать скин",
    skin_form_sub: "Задайте название, модель рук и выберите PNG-файл", skin_name_lbl: "Название скина",
    skin_name_ph: "Например: Боевой скин", skin_model_lbl: "Модель рук", skin_file_lbl: "Файл скина (.png)",
    skin_pick_file: "Выбрать .png", skin_save_btn: "Сохранить", skin_use_btn: "Использовать",
    skin_dup_btn: "Дублировать", skin_edit_btn: "Редактировать", skin_keep_file: "Текущий файл",
    skin_preview_empty: "3D-превью появится после выбора .png",
    skin_src_lbl: "Или по нику / ссылке (.png)", skin_src_ph: "Ник игрока или https://...png", skin_fetch_btn: "Подтянуть", skin_view_front: "Фронт", skin_view_back: "Спина", skin_view_reset: "Сброс", skin_toggle_outer: "2-й слой", skin_toggle_cape: "Плащ", skin_editor_open: "Редактор", skin_ed_title: "Редактор скина", skin_ed_sub: "Рисуйте по пикселям — 3D-превью обновляется сразу", skin_part_head: "Голова", skin_part_torso: "Торс", skin_part_rarm: "Пр. рука", skin_part_larm: "Л. рука", skin_part_rleg: "Пр. нога", skin_part_lleg: "Л. нога", skin_part_full: "64×64", skin_ed_layer: "Слой", skin_layer_base: "Основной", skin_layer_outer: "2-й слой", skin_ed_tools: "Инструменты", skin_tool_brush: "Кисть", skin_tool_eraser: "Ластик", skin_tool_picker: "Пипетка", skin_tool_fill: "Заливка", skin_ed_color: "Цвет", skin_ed_grid: "Сетка", skin_ed_undo: "Отмена", skin_ed_save_new: "Сохранить как новый", skin_ed_open_card: "Рисовать в редакторе",
    set_sync: "🔄 Синхронизация", sync_title: "Общие данные для всех сборок", sync_sub: "Выберите, что сохранять общим при переключении между сборками", sync_opts_t: "Настройки игры", sync_opts_d: "Одинаковая графика, звук и управление во всех сборках", sync_srv_t: "Серверы", sync_srv_d: "Один общий список серверов в сетевой игре", sync_rp_t: "Текстурпаки", sync_rp_d: "Одни и те же текстурпаки во всех сборках", sync_cmd_t: "История команд", sync_cmd_d: "Стрелка вверх в чате помнит команды из других сборок", sync_hb_t: "Панели креатива", sync_hb_d: "Сохранённые наборы предметов общие для всех сборок",
    sync_open_shared: "📂 Открыть папку shared/",
    shots_search_ph: "Поиск по названию или дате...", shots_date_all: "Все даты", shots_date_today: "Сегодня", shots_date_7d: "За 7 дней", shots_date_30d: "За 30 дней", shots_no_match: "По фильтру скриншоты не найдены.",
    shot_copy_btn: "📋 Копировать", shot_copy_short: "Копировать", shot_copy_title: "Скопировать картинку в буфер", shot_copied: "Картинка скопирована — можно вставить в Discord или Telegram ✓",
    set_mc: "⛏ Настройки Minecraft", mc_opt_title: "Настройки Minecraft прямо в лаунчере", mc_opt_sub: "Меняют options.txt выбранной сборки (и общую папку, если включена синхронизация).", mc_sec_gfx: "Графика и экран", mc_sec_sound: "Звук и управление",
    mc_rd: "Дальность прорисовки", mc_sd: "Дальность симуляции", mc_chunks: "чанков", mc_fps: "Лимит FPS", mc_fps_unlim: "Без лимита", mc_fov: "Поле зрения (FOV)", mc_gamma: "Яркость", mc_gui: "Размер интерфейса", mc_gui_auto: "Авто",
    mc_gfx: "Качество графики", mc_gfx_fast: "Быстрая", mc_gfx_fancy: "Красивая", mc_gfx_fab: "Потрясающая", mc_clouds: "Облака", mc_off: "Выкл.", mc_particles: "Частицы", mc_part_all: "Все", mc_part_dec: "Меньше", mc_part_min: "Минимум", mc_lang: "Язык в игре",
    mc_snd_master: "Общая громкость", mc_snd_music: "Музыка", mc_snd_hostile: "Враждебные мобы", mc_sens: "Чувствительность мыши",
    mc_vsync: "Вертикальная синхронизация (VSync)", mc_vsync_d: "Убирает разрывы картинки, подстраивая FPS под монитор", mc_bob: "Покачивание камеры", mc_bob_d: "Плавное движение экрана при ходьбе и беге", mc_autojump: "Автопрыжок", mc_autojump_d: "Персонаж сам запрыгивает на блоки впереди",
    mc_save_btn: "Сохранить настройки", mc_save_all_btn: "Применить ко всем сборкам", mc_saved: "Настройки Minecraft сохранены ✓", mc_saved_all: "Применено ко всем сборкам ✓",
  },
  uk: {
    play: "ГРАТИ", edit: "✏️ Змінити", new_inst: "+ Збірка", imp_btn: "📥 Імпорт", exp_btn: "📤 Експорт",
    upd_btn: "🔄 Оновити моди", dup_btn: "📋 Дублювати", ready: "Готово до запуску",
    set_game: "🎮 Гра", set_java: "☕ Java та пам'ять", set_appearance: "🎨 Зовнішній вигляд", set_language: "🌐 Мова", set_data: "📁 Папки та дані",
    save_settings: "Зберегти налаштування", ram_title: "Виділена пам'ять",
    settings_title: "Налаштування", settings_desc: "Керування грою, Java, Discord та даними лаунчера",
    q_mods: "📦 Моди", q_rp: "🎨 Ресурспаки", q_sh: "✨ Шейдери", q_installed: "🧩 Встановлені", q_diag: "🛠 Діагностика", q_settings: "⚙ Налаштування",
    discover_title: "Каталог контенту", opt_mod: "Моди", opt_shader: "Шейдери", opt_rp: "Ресурспаки", opt_modpack: "Модпаки",
    sort_dl: "За завантаженнями", sort_rel: "За популярністю", sort_upd: "За оновленнями", sort_new: "Спочатку нові",
    search_ph: "Пошук (Sodium, JEI, Create, Iris...)", btn_search: "Знайти",
    mods_title: "Встановлені моди", btn_check_upd: "🔄 Перевірити оновлення", btn_refresh_list: "Оновити список", btn_open_mods: "Відкрити mods/",
    worlds_title: "Світи та скріншоти", btn_refresh: "Оновити", worlds_panel: "Світи (saves)", shots_panel: "Скріншоти",
    console_title: "Діагностика та лог запуску", console_desc: "Потрібна, щоб бачити завантаження і одразу розуміти, який мод викликав помилку",
    btn_analyze: "🩺 Знайти причину збою", btn_clear: "Очистити", console_ready: "FrostiumClient v1.0 готовий до роботи...",
    win_params_title: "Параметри вікна Minecraft", win_w: "Ширина вікна", win_h: "Висота вікна",
    sync_now: "🔄 Синхронізувати налаштування зараз", sync_from_active: "📤 Взяти з поточної збірки для всіх",
    tog_share: "Спільні налаштування Minecraft", tog_share_d: "Синхронізує options.txt та список серверів між усіма збірками",
    tog_autoupd: "Автооновлення модів при запуску", tog_autoupd_d: "Перевіряє оновлення за SHA-1 через Modrinth перед стартом гри",
    tog_fs: "Повноекранний режим", tog_fs_d: "Відкривати Minecraft одразу на весь екран",
    tog_console: "Відкривати лог при запуску", tog_console_d: "Автоматично перемикатись на вкладку «Консоль»",
    tog_discord: "Показувати статус у Discord", tog_discord_d: "Відображає лаунчер, активну збірку, версію та час гри",
    tog_min: "Згортати при запуску гри", tog_min_d: "Звільняє ресурси та відновлює вікно після виходу",
    tog_close: "Закривати лаунчер після запуску", tog_close_d: "Повністю вивантажує вікно після старту Minecraft",
    tog_anim: "Плавні анімації", tog_anim_d: "Вимкніть для максимальної швидкості на слабких ПК",
    java_title: "Java та JVM-аргументи", java_path_lbl: "Шлях до java.exe (порожньо = автовизначення)", java_path_ph: "Авто (з PATH)",
    btn_find_java: "Знайти Java", jvm_lbl: "Додаткові JVM-аргументи",
    jvm_g1: "G1GC (Базовий)", jvm_aikar: "Aikar (Рекомендований)", jvm_zgc: "ZGC (Нові Java 21+)",
    java_ram_hint: "ОЗП налаштовується в МБ для кожної збірки на головному екрані або у вікні редагування.",
    theme_title: "Тема оформлення", theme_desc: "Виберіть кольорову тему FrostiumClient.",
    theme_dark: "🌙 Темна", theme_light: "☀️ Світла", theme_sys: "💻 Системна",
    accent_title: "Акцентний колір", accent_desc: "Підсвітка кнопок, вкладок і активних елементів.",
    ac_ice: "Лід", ac_mint: "М'ята", ac_violet: "Аметист", ac_amber: "Бурштин", ac_rose: "Троянда",
    lang_title: "Мова інтерфейсу", lang_desc: "Виберіть основну мову меню та кнопок лаунчера.", lang_search_ph: "Пошук мови...",
    data_title: "Папки та обслуговування", base_dir_lbl: "Папка збірок і Minecraft",
    btn_open_base: "📂 Папка лаунчера", btn_open_shared: "⚙️ Спільні налаштування",
    btn_shortcut: "📌 Ярлик на Робочому столі", btn_clear_cache: "🧹 Очистити кеш",
    cache_hint: "Очищення кешу видаляє лише тимчасові файли — збірки, світи та моди залишаються на місці.",
    your_instances: "Ваші збірки", ram_and_actions: "Пам'ять і швидкі дії", btn_open_inst: "📂 Відкрити збірку", btn_folder: "📁 Папка", quick_launch: "▶ Швидкий запуск",
    quick_actions_title: "Швидкі дії", after_launch_title: "Після запуску гри", autosave_on: "Автозбереження увімкнено", autosave_saved: "Збережено ✓",
    after_launch_sub: "Що робити з вікном лаунчера, коли Minecraft відкрився",
    lm_keep: "Залишити відкритим", lm_keep_d: "Вікно залишиться на екрані",
    lm_min: "Згорнути", lm_min_d: "Піде в панель завдань",
    lm_close: "Закрити", lm_close_d: "Повністю вивантажиться",
    win_params_sub: "Звичайний розмір вікна або одразу на весь екран",
    wm_win: "У вікні", wm_win_d: "Зручно перемикатись між вікнами",
    wm_fs: "На весь екран", wm_fs_d: "Максимум занурення без рамок",
    convenience_title: "Зручності та запуск",
    crash_title: "Виявлено помилку запуску", show_in_mods: "Показати в модах", open_log: "Відкрити лог",
    install_dep: "Докачати", skipped_title: "Не вдалося завантажити моди",
    skipped_sub: "Частину модів пропущено (часто автор забороняє завантаження через API). Відкрий посилання та додай .jar у папку mods/",
    open_page: "Відкрити", cancel: "Скасувати", delete: "Видалити",
    delete_confirm_t: "Видалення збірки", delete_confirm_q: "Видалити збірку",
    backup_saves_lbl: "Зберегти світи (saves/)",
    confirm_title: "Підтвердження",
    del_server_t: "Видалення сервера", del_server_q: "Видалити сервер «{name}» зі швидкого входу?",
    del_shot_t: "Видалення скріншота", del_shot_q: "Видалити скріншот «{name}»?",
    del_worlds_t: "Видалення світів", del_worlds_q: "Видалити вибрані світи ({n} шт.)? Ця дія незворотна.",
    del_shots_t: "Видалення скріншотів", del_shots_q: "Видалити вибрані скріншоти ({n} шт.)? Ця дія незворотна.",
    skin_del_t: "Видалення скіна", skin_del_q: "Видалити скін «{name}» з бібліотеки?",
    select_all: "Вибрати все", deselect_all: "Зняти виділення",
    delete_selected: "Видалити вибрані ({n})", backup_btn: "💾 Бекап",
    tog_skip_del: "Швидке видалення (без підтвердження)",
    tog_skip_del_d: "Видаляє світи, скріншоти, скіни та швидкі сервери одразу без вікна підтвердження",
    worlds_empty: "У цій збірці поки немає світів (saves/).",
    shots_empty: "Скріншотів поки немає (натисніть F2 у Minecraft).",
    deleted_worlds_n: "Видалено світів: {n}",
    deleted_shots_n: "Видалено скріншотів: {n}",
    deleted_skin: "Видалено скін: {name}",
    deleted_srv: "Видалено: {name}",
    mods_empty: "У цій збірці поки немає модів. Знайдіть їх у каталозі!",
    mods_search_ph: "Пошук за модами...",
    mods_filter_all: "Усі",
    mods_filter_on: "Увімкнені",
    mods_filter_off: "Вимкнені",
    mods_sort_name: "За назвою",
    mods_sort_size: "За розміром",
    mods_no_match: "За заданим фільтром модів не знайдено.",
    btn_copy_last50: "📋 Скопіювати 50 рядків",
    btn_open_crash_dir: "📁 crash-reports/",
    t_copied_50: "Останні 50 рядків логу скопійовано",
    iv_auto_backup: "Авто-бекап світів перед запуском",
    iv_auto_backup_d: "Тихо копіює saves/ у backups/ перед запуском і зберігає останні 3 копії.",
    java_searching: "Пошук Java...",
    java_not_found: "Не знайдено (залиште порожнім для автовибору)",
    btn_disable_short: "Вимк", btn_enable_short: "Увімк",
    quick_pick_inst: "Швидкий вибір збірки", pick_inst_title: "Вибрати збірку для запуску",
    refresh_skin: "Оновити скін",
    quick_play_title: "⚔ Швидка гра", add_server: "+ Додати сервер",
    add_server_title: "Додати сервер", server_name_lbl: "Назва",
    server_addr_lbl: "Адреса (IP)", license_only_lbl: "Тільки ліцензія (Microsoft)",
    add_btn: "Додати", quick_play_empty: "Додай сервер, щоб заходити на нього в один клік із вибраною збіркою.",
    license_required_msg: "Цей сервер доступний лише з ліцензійного акаунта Microsoft.",
    add_server_sub: "Виберіть збірку для швидкого входу на сервер",
    server_inst_lbl: "Збірка для входу",
    license_only_sub: "Заблокувати вхід з офлайн-акаунта",
    offline_lbl: "Офлайн", inst_fallback: "Збірка", pick_inst_first: "Спочатку виберіть збірку",
    emote_title: "Анімація",
    np_title: "Нова збірка", np_sub: "Виберіть значок, завантажувач, версію та обсяг пам'яті",
    np_icon: "Значок", np_name: "Назва збірки", np_name_ph: "Наприклад: Ice Create Modpack",
    np_loader: "Завантажувач", np_mc_ver: "Версія Minecraft", np_loader_ver: "Версія завантажувача",
    np_auto: "Авто (підходяща)", np_snap: "Показувати снапшоти",
    np_snap_d: "Вмикає тестові та пре-релізні версії Minecraft",
    np_ram: "Виділена пам'ять (МБ)", np_create: "Створити збірку",
    pd_install: "Встановити", pd_translate: "🌐 Перекласти", pd_original: "↩ Оригінал",
    pd_translating: "⏳ Переклад...", pd_site: "🌐 Сайт", pd_shots: "Скріншоти автора",
    pd_desc: "Опис", pd_loading: "Завантаження опису...",
    server_name_ph: "Мій сервер", server_addr_ph: "play.example.com", loading_btn: "ЗАВАНТАЖЕННЯ...", in_game_btn: "У ГРІ",
    skins_tab: "Скіни", skins_current: "Поточний", skins_library: "Бібліотека",
    skin_new_btn: "+ Новий скін", skin_new_title: "Новий скін", skin_edit_title: "Редагувати скін",
    skin_form_sub: "Вкажіть назву, модель рук і виберіть PNG-файл", skin_name_lbl: "Назва скіна",
    skin_name_ph: "Наприклад: Бойовий скін", skin_model_lbl: "Модель рук", skin_file_lbl: "Файл скіна (.png)",
    skin_pick_file: "Вибрати .png", skin_save_btn: "Зберегти", skin_use_btn: "Використати",
    skin_dup_btn: "Дублювати", skin_edit_btn: "Редагувати", skin_keep_file: "Поточний файл",
    skin_preview_empty: "3D-прев'ю з'явиться після вибору .png",
    skin_src_lbl: "Або за ніком / посиланням (.png)", skin_src_ph: "Нік гравця або https://...png", skin_fetch_btn: "Підтягнути", skin_view_front: "Фронт", skin_view_back: "Спина", skin_view_reset: "Скинути", skin_toggle_outer: "2-й шар", skin_toggle_cape: "Плащ", skin_editor_open: "Редактор", skin_ed_title: "Редактор скіна", skin_ed_sub: "Малюйте по пікселях — 3D-прев'ю оновлюється одразу", skin_part_head: "Голова", skin_part_torso: "Торс", skin_part_rarm: "Пр. рука", skin_part_larm: "Л. рука", skin_part_rleg: "Пр. нога", skin_part_lleg: "Л. нога", skin_part_full: "64×64", skin_ed_layer: "Шар", skin_layer_base: "Основний", skin_layer_outer: "2-й шар", skin_ed_tools: "Інструменти", skin_tool_brush: "Пензель", skin_tool_eraser: "Гумка", skin_tool_picker: "Піпетка", skin_tool_fill: "Заливка", skin_ed_color: "Колір", skin_ed_grid: "Сітка", skin_ed_undo: "Назад", skin_ed_save_new: "Зберегти як новий", skin_ed_open_card: "Малювати в редакторі",
    set_sync: "🔄 Синхронізація", sync_title: "Спільні дані для всіх збірок", sync_sub: "Оберіть, що залишати спільним при перемиканні між збірками", sync_opts_t: "Налаштування гри", sync_opts_d: "Однакова графіка, звук і керування в усіх збірках", sync_srv_t: "Сервери", sync_srv_d: "Один спільний список серверів у мережевій грі", sync_rp_t: "Текстурпаки", sync_rp_d: "Одні й ті самі текстурпаки в усіх збірках", sync_cmd_t: "Історія команд", sync_cmd_d: "Стрілка вгору в чаті пам'ятає команди з інших збірок", sync_hb_t: "Панелі креативу", sync_hb_d: "Збережені набори предметів спільні для всіх збірок",
    sync_open_shared: "📂 Відкрити папку shared/",
    shots_search_ph: "Пошук за назвою або датою...", shots_date_all: "Усі дати", shots_date_today: "Сьогодні", shots_date_7d: "За 7 днів", shots_date_30d: "За 30 днів", shots_no_match: "За фільтром скріншоти не знайдено.",
    shot_copy_btn: "📋 Копіювати", shot_copy_short: "Копіювати", shot_copy_title: "Скопіювати картинку в буфер", shot_copied: "Картинку скопійовано — можна вставити в Discord або Telegram ✓",
    set_mc: "⛏ Налаштування Minecraft", mc_opt_title: "Налаштування Minecraft прямо в лаунчері", mc_opt_sub: "Змінюють options.txt вибраної збірки (і спільну папку, якщо увімкнена синхронізація).", mc_sec_gfx: "Графіка та екран", mc_sec_sound: "Звук і керування",
    mc_rd: "Дальність промальовки", mc_sd: "Дальність симуляції", mc_chunks: "чанків", mc_fps: "Ліміт FPS", mc_fps_unlim: "Без ліміту", mc_fov: "Поле зору (FOV)", mc_gamma: "Яскравість", mc_gui: "Розмір інтерфейсу", mc_gui_auto: "Авто",
    mc_gfx: "Якість графіки", mc_gfx_fast: "Швидка", mc_gfx_fancy: "Красива", mc_gfx_fab: "Приголомшлива", mc_clouds: "Хмари", mc_off: "Вимк.", mc_particles: "Частинки", mc_part_all: "Усі", mc_part_dec: "Менше", mc_part_min: "Мінімум", mc_lang: "Мова у грі",
    mc_snd_master: "Загальна гучність", mc_snd_music: "Музика", mc_snd_hostile: "Ворожі моби", mc_sens: "Чутливість миші",
    mc_vsync: "Вертикальна синхронізація (VSync)", mc_vsync_d: "Прибирає розриви картинки, підлаштовуючи FPS під монітор", mc_bob: "Похитування камери", mc_bob_d: "Плавний рух екрана під час ходьби та бігу", mc_autojump: "Автострибок", mc_autojump_d: "Персонаж сам застрибує на блоки попереду",
    mc_save_btn: "Зберегти налаштування", mc_save_all_btn: "Застосувати до всіх збірок", mc_saved: "Налаштування Minecraft збережено ✓", mc_saved_all: "Застосовано до всіх збірок ✓",
  },
  en: {
    play: "PLAY", edit: "✏️ Edit", new_inst: "+ Instance", imp_btn: "📥 Import", exp_btn: "📤 Export",
    upd_btn: "🔄 Update mods", dup_btn: "📋 Duplicate", ready: "Ready to launch",
    set_game: "🎮 Game", set_java: "☕ Java & Memory", set_appearance: "🎨 Appearance", set_language: "🌐 Language", set_data: "📁 Folders & Data",
    save_settings: "Save settings", ram_title: "Allocated memory",
    settings_title: "Settings", settings_desc: "Manage game, Java, Discord, and launcher data",
    q_mods: "📦 Mods", q_rp: "🎨 Resource Packs", q_sh: "✨ Shaders", q_installed: "🧩 Installed", q_diag: "🛠 Diagnostics", q_settings: "⚙ Settings",
    discover_title: "Discover content", opt_mod: "Mods", opt_shader: "Shaders", opt_rp: "Resource Packs", opt_modpack: "Modpacks",
    sort_dl: "Downloads", sort_rel: "Relevance", sort_upd: "Updated", sort_new: "Newest",
    search_ph: "Search (Sodium, JEI, Create, Iris...)", btn_search: "Search",
    mods_title: "Installed mods", btn_check_upd: "🔄 Check updates", btn_refresh_list: "Refresh list", btn_open_mods: "Open mods/",
    worlds_title: "Worlds & Screenshots", btn_refresh: "Refresh", worlds_panel: "Worlds (saves)", shots_panel: "Screenshots",
    console_title: "Diagnostics & Launch Log", console_desc: "Shows startup progress and helps identify which mod caused a crash",
    btn_analyze: "🩺 Find crash cause", btn_clear: "Clear", console_ready: "FrostiumClient v1.0 ready...",
    win_params_title: "Minecraft Window", win_w: "Window width", win_h: "Window height",
    sync_now: "🔄 Sync settings now", sync_from_active: "📤 Copy from active instance to all",
    tog_share: "Shared Minecraft settings", tog_share_d: "Syncs options.txt and server list across all instances",
    tog_autoupd: "Auto-update mods on launch", tog_autoupd_d: "Checks SHA-1 updates on Modrinth before starting",
    tog_fs: "Fullscreen mode", tog_fs_d: "Launch Minecraft in fullscreen",
    tog_console: "Open log on launch", tog_console_d: "Automatically switch to the Console tab",
    tog_discord: "Discord Rich Presence", tog_discord_d: "Shows launcher, active instance, version, and playtime",
    tog_min: "Minimize on launch", tog_min_d: "Frees resources and restores window on exit",
    tog_close: "Close launcher on launch", tog_close_d: "Fully closes the window after starting Minecraft",
    tog_anim: "Smooth animations", tog_anim_d: "Disable for maximum speed on low-end PCs",
    java_title: "Java & JVM Arguments", java_path_lbl: "Path to java.exe (empty = auto)", java_path_ph: "Auto (from PATH)",
    btn_find_java: "Find Java", jvm_lbl: "Extra JVM arguments",
    jvm_g1: "G1GC (Basic)", jvm_aikar: "Aikar (Recommended)", jvm_zgc: "ZGC (Java 21+)",
    java_ram_hint: "RAM is configured in MB per instance on the home screen or edit modal.",
    theme_title: "Theme", theme_desc: "Choose the color theme for FrostiumClient.",
    theme_dark: "🌙 Dark", theme_light: "☀️ Light", theme_sys: "💻 System",
    accent_title: "Accent color", accent_desc: "Highlight for buttons, tabs, and active elements.",
    ac_ice: "Ice", ac_mint: "Mint", ac_violet: "Amethyst", ac_amber: "Amber", ac_rose: "Rose",
    lang_title: "Interface language", lang_desc: "Choose the primary language for menus and buttons.", lang_search_ph: "Search language...",
    data_title: "Folders & Maintenance", base_dir_lbl: "Instances & Minecraft folder",
    btn_open_base: "📂 Launcher folder", btn_open_shared: "⚙️ Shared settings",
    btn_shortcut: "📌 Desktop shortcut", btn_clear_cache: "🧹 Clear cache",
    cache_hint: "Clearing cache removes only temporary downloads — instances, worlds, and mods stay intact.",
    your_instances: "Your instances", ram_and_actions: "Memory & quick actions", btn_open_inst: "📂 Open instance", btn_folder: "📁 Folder", quick_launch: "▶ Quick launch",
    quick_actions_title: "Quick actions", after_launch_title: "After game launch", autosave_on: "Autosave enabled", autosave_saved: "Saved ✓",
    after_launch_sub: "What to do with the launcher window when Minecraft opens",
    lm_keep: "Keep open", lm_keep_d: "Window stays on screen",
    lm_min: "Minimize", lm_min_d: "Moves to the taskbar",
    lm_close: "Close", lm_close_d: "Exits completely",
    win_params_sub: "Windowed mode or straight to fullscreen",
    wm_win: "Windowed", wm_win_d: "Easy to switch between windows",
    wm_fs: "Fullscreen", wm_fs_d: "Maximum immersion without borders",
    convenience_title: "Launch & convenience",
    crash_title: "Launch error detected", show_in_mods: "Show in mods", open_log: "Open log",
    install_dep: "Download", skipped_title: "Failed to download mods",
    skipped_sub: "Some mods were skipped (usually blocked by author on API). Open the links and drop .jar files into mods/",
    open_page: "Open", cancel: "Cancel", delete: "Delete",
    delete_confirm_t: "Delete instance", delete_confirm_q: "Delete instance",
    backup_saves_lbl: "Keep worlds (saves/)",
    confirm_title: "Confirmation",
    del_server_t: "Delete server", del_server_q: "Remove server “{name}” from Quick Play?",
    del_shot_t: "Delete screenshot", del_shot_q: "Delete screenshot “{name}”?",
    del_worlds_t: "Delete worlds", del_worlds_q: "Delete selected worlds ({n})? This cannot be undone.",
    del_shots_t: "Delete screenshots", del_shots_q: "Delete selected screenshots ({n})? This cannot be undone.",
    skin_del_t: "Delete skin", skin_del_q: "Remove skin “{name}” from your library?",
    select_all: "Select all", deselect_all: "Deselect all",
    delete_selected: "Delete selected ({n})", backup_btn: "💾 Backup",
    tog_skip_del: "Fast delete (skip confirmation)",
    tog_skip_del_d: "Deletes worlds, screenshots, skins, and quick servers immediately without asking",
    worlds_empty: "No worlds in this instance yet (saves/).",
    shots_empty: "No screenshots yet (press F2 in Minecraft).",
    deleted_worlds_n: "Worlds deleted: {n}",
    deleted_shots_n: "Screenshots deleted: {n}",
    deleted_skin: "Skin deleted: {name}",
    deleted_srv: "Deleted: {name}",
    mods_empty: "No mods in this instance yet. Find some in the catalog!",
    mods_search_ph: "Search mods...",
    mods_filter_all: "All",
    mods_filter_on: "Enabled",
    mods_filter_off: "Disabled",
    mods_sort_name: "By name",
    mods_sort_size: "By size",
    mods_no_match: "No mods match the current filter.",
    btn_copy_last50: "📋 Copy last 50 lines",
    btn_open_crash_dir: "📁 crash-reports/",
    t_copied_50: "Last 50 log lines copied",
    iv_auto_backup: "Auto-backup worlds before launch",
    iv_auto_backup_d: "Silently copies saves/ into backups/ before launch and keeps the latest 3 copies.",
    java_searching: "Searching for Java...",
    java_not_found: "Not found (leave blank for auto-select)",
    btn_disable_short: "Off", btn_enable_short: "On",
    quick_pick_inst: "Quick switch instance", pick_inst_title: "Choose instance to launch",
    refresh_skin: "Refresh skin",
    quick_play_title: "⚔ Quick Play", add_server: "+ Add server",
    add_server_title: "Add server", server_name_lbl: "Name",
    server_addr_lbl: "Address (IP)", license_only_lbl: "License only (Microsoft)",
    add_btn: "Add", quick_play_empty: "Add a server to join it in one click with your selected instance.",
    license_required_msg: "This server requires a licensed Microsoft account.",
    add_server_sub: "Choose an instance to join this server",
    server_inst_lbl: "Instance to launch",
    license_only_sub: "Block offline accounts from joining",
    offline_lbl: "Offline", inst_fallback: "Instance", pick_inst_first: "Select an instance first",
    emote_title: "Animation",
    np_title: "New instance", np_sub: "Choose an icon, loader, version, and memory",
    np_icon: "Icon", np_name: "Instance name", np_name_ph: "e.g. Ice Create Modpack",
    np_loader: "Loader", np_mc_ver: "Minecraft version", np_loader_ver: "Loader version",
    np_auto: "Auto (compatible)", np_snap: "Show snapshots",
    np_snap_d: "Includes Minecraft snapshot and pre-release versions",
    np_ram: "Allocated memory (MB)", np_create: "Create instance",
    pd_install: "Install", pd_translate: "🌐 Translate", pd_original: "↩ Original",
    pd_translating: "⏳ Translating...", pd_site: "🌐 Site", pd_shots: "Author screenshots",
    pd_desc: "Description", pd_loading: "Loading description...",
    server_name_ph: "My Server", server_addr_ph: "play.example.com", loading_btn: "LOADING...", in_game_btn: "IN GAME",
    skins_tab: "Skins", skins_current: "Current", skins_library: "Library",
    skin_new_btn: "+ New skin", skin_new_title: "New skin", skin_edit_title: "Edit skin",
    skin_form_sub: "Set a name, arm model, and choose a PNG file", skin_name_lbl: "Skin name",
    skin_name_ph: "e.g. Battle skin", skin_model_lbl: "Arm model", skin_file_lbl: "Skin file (.png)",
    skin_pick_file: "Choose .png", skin_save_btn: "Save", skin_use_btn: "Use",
    skin_dup_btn: "Duplicate", skin_edit_btn: "Edit", skin_keep_file: "Current file",
    skin_preview_empty: "3D preview will appear after picking a .png",
    skin_src_lbl: "Or by username / URL (.png)", skin_src_ph: "Player name or https://...png", skin_fetch_btn: "Fetch", skin_view_front: "Front", skin_view_back: "Back", skin_view_reset: "Reset", skin_toggle_outer: "2nd layer", skin_toggle_cape: "Cape", skin_editor_open: "Editor", skin_ed_title: "Skin Editor", skin_ed_sub: "Paint pixel by pixel — 3D preview updates live", skin_part_head: "Head", skin_part_torso: "Torso", skin_part_rarm: "R. Arm", skin_part_larm: "L. Arm", skin_part_rleg: "R. Leg", skin_part_lleg: "L. Leg", skin_part_full: "64×64", skin_ed_layer: "Layer", skin_layer_base: "Base", skin_layer_outer: "2nd layer", skin_ed_tools: "Tools", skin_tool_brush: "Brush", skin_tool_eraser: "Eraser", skin_tool_picker: "Picker", skin_tool_fill: "Fill", skin_ed_color: "Color", skin_ed_grid: "Grid", skin_ed_undo: "Undo", skin_ed_save_new: "Save as copy", skin_ed_open_card: "Edit in Painter",
    set_sync: "🔄 Sync", sync_title: "Shared data across instances", sync_sub: "Choose what stays shared when switching between instances", sync_opts_t: "Game settings", sync_opts_d: "Same graphics, sound, and controls in every instance", sync_srv_t: "Servers", sync_srv_d: "One shared server list in multiplayer", sync_rp_t: "Resource packs", sync_rp_d: "Same resource packs in every instance", sync_cmd_t: "Command history", sync_cmd_d: "Up arrow in chat remembers commands from other instances", sync_hb_t: "Creative hotbars", sync_hb_d: "Saved item sets shared across all instances",
    sync_open_shared: "📂 Open shared/ folder",
    shots_search_ph: "Search by name or date...", shots_date_all: "All dates", shots_date_today: "Today", shots_date_7d: "Last 7 days", shots_date_30d: "Last 30 days", shots_no_match: "No screenshots match this filter.",
    shot_copy_btn: "📋 Copy", shot_copy_short: "Copy", shot_copy_title: "Copy image to clipboard", shot_copied: "Image copied — paste it into Discord or Telegram ✓",
    set_mc: "⛏ Minecraft Settings", mc_opt_title: "Minecraft settings in launcher", mc_opt_sub: "Updates options.txt for the active instance (and shared/ when sync is enabled).", mc_sec_gfx: "Graphics & Display", mc_sec_sound: "Sound & Controls",
    mc_rd: "Render distance", mc_sd: "Simulation distance", mc_chunks: "chunks", mc_fps: "Max FPS", mc_fps_unlim: "Unlimited", mc_fov: "Field of View (FOV)", mc_gamma: "Brightness", mc_gui: "GUI scale", mc_gui_auto: "Auto",
    mc_gfx: "Graphics quality", mc_gfx_fast: "Fast", mc_gfx_fancy: "Fancy", mc_gfx_fab: "Fabulous!", mc_clouds: "Clouds", mc_off: "Off", mc_particles: "Particles", mc_part_all: "All", mc_part_dec: "Decreased", mc_part_min: "Minimal", mc_lang: "Game language",
    mc_snd_master: "Master volume", mc_snd_music: "Music", mc_snd_hostile: "Hostile creatures", mc_sens: "Mouse sensitivity",
    mc_vsync: "VSync", mc_vsync_d: "Prevents screen tearing by matching FPS to your monitor", mc_bob: "View bobbing", mc_bob_d: "Subtle camera sway while walking and sprinting", mc_autojump: "Auto-jump", mc_autojump_d: "Automatically jump onto blocks ahead",
    mc_save_btn: "Save settings", mc_save_all_btn: "Apply to all instances", mc_saved: "Minecraft settings saved ✓", mc_saved_all: "Applied to all instances ✓",
  },
  de: { play: "SPIELEN", edit: "✏️ Bearbeiten", new_inst: "+ Instanz", imp_btn: "📥 Import", exp_btn: "📤 Export", upd_btn: "🔄 Updates", dup_btn: "📋 Duplizieren", ready: "Bereit", set_game: "🎮 Spiel", set_java: "☕ Java & RAM", set_appearance: "🎨 Darstellung", set_language: "🌐 Sprache", set_data: "📁 Ordner & Daten", save_settings: "Speichern", ram_title: "Zugewiesener RAM", console_title: "Diagnose & Log", console_ready: "FrostiumClient v1.0 bereit...", settings_title: "Einstellungen", settings_desc: "Spiel, Java, Discord und Launcher-Daten", your_instances: "Deine Instanzen", ram_and_actions: "RAM & Schnellaktionen", btn_open_inst: "📂 Instanz öffnen", btn_folder: "📁 Ordner", quick_launch: "▶ Schnellstart", quick_actions_title: "Schnellaktionen", after_launch_title: "Nach dem Spielstart", q_mods: "📦 Mods", q_rp: "🎨 Ressourcenpakete", q_sh: "✨ Shader", q_installed: "🧩 Installiert", q_diag: "🛠 Diagnose", q_settings: "⚙ Einstellungen", discover_title: "Inhalte entdecken", opt_mod: "Mods", opt_shader: "Shader", opt_rp: "Ressourcenpakete", opt_modpack: "Modpacks", btn_search: "Suchen", btn_refresh: "Aktualisieren", btn_clear: "Leeren", mods_title: "Installierte Mods", worlds_title: "Welten & Screenshots", lang_title: "Sprache", lang_desc: "Wähle die Hauptsprache der Oberfläche.", theme_title: "Design", accent_title: "Akzentfarbe", win_params_title: "Minecraft-Fenster", java_title: "Java & JVM", data_title: "Ordner & Wartung", autosave_on: "Automatisches Speichern aktiv", autosave_saved: "Gespeichert ✓", sort_dl: "Downloads", sort_rel: "Relevanz", sort_upd: "Aktualisiert", sort_new: "Neueste", search_ph: "Suche (Sodium, JEI, Create, Iris...)", btn_check_upd: "🔄 Updates prüfen", btn_refresh_list: "Liste aktualisieren", btn_open_mods: "mods/ öffnen", worlds_panel: "Welten (saves)", shots_panel: "Screenshots", console_desc: "Zeigt den Startfortschritt und hilft, fehlerhafte Mods zu finden", btn_analyze: "🩺 Absturzursache finden", win_w: "Fensterbreite", win_h: "Fensterhöhe", sync_now: "🔄 Jetzt synchronisieren", sync_from_active: "📤 Aus aktiver Instanz übernehmen", tog_share: "Geteilte Minecraft-Einstellungen", tog_share_d: "Synchronisiert options.txt und Serverliste in allen Instanzen", tog_autoupd: "Mods beim Start aktualisieren", tog_autoupd_d: "Prüft SHA-1-Updates auf Modrinth vor dem Start", tog_fs: "Vollbildmodus", tog_fs_d: "Minecraft im Vollbild starten", tog_console: "Log beim Start öffnen", tog_console_d: "Automatisch zur Konsolen-Ansicht wechseln", tog_discord: "Discord Rich Presence", tog_discord_d: "Zeigt Launcher, aktive Instanz, Version und Spielzeit", tog_min: "Beim Start minimieren", tog_min_d: "Spart Ressourcen und stellt das Fenster danach wieder her", tog_close: "Launcher nach Start schließen", tog_close_d: "Schließt das Fenster nach dem Start von Minecraft", tog_anim: "Flüssige Animationen", tog_anim_d: "Für maximale Geschwindigkeit auf schwachen PCs deaktivieren", java_path_lbl: "Pfad zu java.exe (leer = auto)", java_path_ph: "Auto (aus PATH)", btn_find_java: "Java finden", jvm_lbl: "Zusätzliche JVM-Argumente", jvm_g1: "G1GC (Basis)", jvm_aikar: "Aikar (Empfohlen)", jvm_zgc: "ZGC (Java 21+)", java_ram_hint: "RAM wird in MB pro Instanz auf der Startseite oder beim Bearbeiten eingestellt.", theme_desc: "Wähle das Farbschema für FrostiumClient.", theme_dark: "🌙 Dunkel", theme_light: "☀️ Hell", theme_sys: "💻 System", accent_desc: "Akzentfarbe für Buttons, Tabs und aktive Elemente.", ac_ice: "Eis", ac_mint: "Minze", ac_violet: "Amethyst", ac_amber: "Bernstein", ac_rose: "Rose", lang_search_ph: "Sprache suchen...", base_dir_lbl: "Instanzen- & Minecraft-Ordner", btn_open_base: "📂 Launcher-Ordner", btn_open_shared: "⚙️ Geteilte Einstellungen", btn_shortcut: "📌 Desktop-Verknüpfung", btn_clear_cache: "🧹 Cache leeren", cache_hint: "Leert nur temporäre Downloads — Instanzen, Welten und Mods bleiben erhalten.", after_launch_sub: "Verhalten des Launchers, sobald Minecraft geöffnet ist", lm_keep: "Offen lassen", lm_keep_d: "Fenster bleibt sichtbar", lm_min: "Minimieren", lm_min_d: "In die Taskleiste verschieben", lm_close: "Schließen", lm_close_d: "Vollständig beenden", win_params_sub: "Fenstermodus oder direkt im Vollbild", wm_win: "Im Fenster", wm_win_d: "Einfaches Wechseln zwischen Fenstern", wm_fs: "Vollbild", wm_fs_d: "Maximale Immersion ohne Rahmen", convenience_title: "Start & Komfort", crash_title: "Startfehler erkannt", show_in_mods: "In Mods zeigen", open_log: "Log öffnen", install_dep: "Herunterladen", skipped_title: "Mods konnten nicht geladen werden", skipped_sub: "Einige Mods wurden übersprungen (vom Autor per API gesperrt). Öffne die Links und lege die .jar-Dateien in mods/ ab.", open_page: "Öffnen", cancel: "Abbrechen", delete: "Löschen", delete_confirm_t: "Instanz löschen", delete_confirm_q: "Instanz löschen", backup_saves_lbl: "Welten behalten (saves/)", quick_pick_inst: "Instanz wechseln", pick_inst_title: "Instanz zum Starten wählen", refresh_skin: "Skin aktualisieren", quick_play_title: "⚔ Schnellspiel", add_server: "+ Server hinzufügen", add_server_title: "Server hinzufügen", server_name_lbl: "Name", server_addr_lbl: "Adresse (IP)", license_only_lbl: "Nur Lizenz (Microsoft)", add_btn: "Hinzufügen", quick_play_empty: "Füge einen Server hinzu, um ihn mit einem Klick zu betreten.", license_required_msg: "Dieser Server erfordert ein lizenziertes Microsoft-Konto.", add_server_sub: "Wähle eine Instanz für diesen Server", server_inst_lbl: "Instanz zum Starten", license_only_sub: "Offline-Konten blockieren", offline_lbl: "Offline", inst_fallback: "Instanz", pick_inst_first: "Zuerst eine Instanz wählen", emote_title: "Animation", np_title: "Neue Instanz", np_sub: "Wähle Symbol, Loader, Version und RAM", np_icon: "Symbol", np_name: "Instanzname", np_name_ph: "z.B. Ice Create Modpack", np_loader: "Loader", np_mc_ver: "Minecraft-Version", np_loader_ver: "Loader-Version", np_auto: "Auto (kompatibel)", np_snap: "Snapshots anzeigen", np_snap_d: "Schließt Test- und Vorabversionen ein", np_ram: "Zugewiesener RAM (MB)", np_create: "Instanz erstellen", pd_install: "Installieren", pd_translate: "🌐 Übersetzen", pd_original: "↩ Original", pd_translating: "⏳ Übersetze...", pd_site: "🌐 Website", pd_shots: "Screenshots des Autors", pd_desc: "Beschreibung", pd_loading: "Beschreibung wird geladen...", server_name_ph: "Mein Server", server_addr_ph: "play.example.com", loading_btn: "LÄDT...", in_game_btn: "IM SPIEL", skins_tab: "Skins", skins_current: "Aktuell", skins_library: "Bibliothek", skin_new_btn: "+ Neuer Skin", skin_new_title: "Neuer Skin", skin_edit_title: "Skin bearbeiten", skin_form_sub: "Name, Armmodell und PNG-Datei festlegen", skin_name_lbl: "Skin-Name", skin_name_ph: "z.B. Kampf-Skin", skin_model_lbl: "Armmodell", skin_file_lbl: "Skin-Datei (.png)", skin_pick_file: ".png wählen", skin_save_btn: "Speichern", skin_use_btn: "Verwenden", skin_dup_btn: "Duplizieren", skin_edit_btn: "Bearbeiten", skin_keep_file: "Aktuelle Datei", set_sync: "🔄 Sync", sync_title: "Gemeinsame Daten für alle Instanzen", sync_sub: "Wähle aus, was beim Wechseln zwischen Instanzen gleich bleibt", sync_opts_t: "Spieleinstellungen", sync_opts_d: "Gleiche Grafik, Ton und Steuerung in allen Instanzen", sync_srv_t: "Server", sync_srv_d: "Eine gemeinsame Serverliste im Mehrspieler", sync_rp_t: "Ressourcenpakete", sync_rp_d: "Dieselben Ressourcenpakete in allen Instanzen", sync_cmd_t: "Befehlsverlauf", sync_cmd_d: "Pfeil nach oben im Chat merkt sich Befehle aus anderen Instanzen", sync_hb_t: "Kreativ-Leisten", sync_hb_d: "Gespeicherte Item-Sets in allen Instanzen teilen" },
  es: { play: "JUGAR", edit: "✏️ Editar", new_inst: "+ Instancia", imp_btn: "📥 Importar", exp_btn: "📤 Exportar", upd_btn: "🔄 Actualizar", dup_btn: "📋 Duplicar", ready: "Listo", set_game: "🎮 Juego", set_java: "☕ Java y RAM", set_appearance: "🎨 Apariencia", set_language: "🌐 Idioma", set_data: "📁 Carpetas", save_settings: "Guardar", ram_title: "Memoria asignada", console_title: "Diagnóstico y registro", console_ready: "FrostiumClient v1.0 listo...", settings_title: "Ajustes", settings_desc: "Juego, Java, Discord y datos del launcher", your_instances: "Tus instancias", ram_and_actions: "RAM y acciones rápidas", btn_open_inst: "📂 Abrir instancia", btn_folder: "📁 Carpeta", quick_launch: "▶ Inicio rápido", quick_actions_title: "Acciones rápidas", after_launch_title: "Después de iniciar", q_mods: "📦 Mods", q_rp: "🎨 Paquetes", q_sh: "✨ Shaders", q_installed: "🧩 Instalados", q_diag: "🛠 Diagnóstico", q_settings: "⚙ Ajustes", discover_title: "Descubrir contenido", opt_mod: "Mods", opt_shader: "Shaders", opt_rp: "Paquetes de recursos", opt_modpack: "Modpacks", btn_search: "Buscar", btn_refresh: "Actualizar", btn_clear: "Limpiar", mods_title: "Mods instalados", worlds_title: "Mundos y capturas", lang_title: "Idioma", lang_desc: "Elige el idioma principal de la interfaz.", theme_title: "Tema", accent_title: "Color de acento", win_params_title: "Ventana de Minecraft", java_title: "Java y JVM", data_title: "Carpetas y datos", autosave_on: "Autoguardado activo", autosave_saved: "Guardado ✓", sort_dl: "Descargas", sort_rel: "Relevancia", sort_upd: "Actualizado", sort_new: "Más recientes", search_ph: "Buscar (Sodium, JEI, Create, Iris...)", btn_check_upd: "🔄 Buscar actualizaciones", btn_refresh_list: "Actualizar lista", btn_open_mods: "Abrir mods/", worlds_panel: "Mundos (saves)", shots_panel: "Capturas", console_desc: "Muestra el progreso de inicio y ayuda a detectar el mod causante del fallo", btn_analyze: "🩺 Buscar causa del fallo", win_w: "Ancho de ventana", win_h: "Alto de ventana", sync_now: "🔄 Sincronizar ahora", sync_from_active: "📤 Copiar de la instancia activa a todas", tog_share: "Ajustes compartidos de Minecraft", tog_share_d: "Sincroniza options.txt y servidores en todas las instancias", tog_autoupd: "Actualizar mods al iniciar", tog_autoupd_d: "Comprueba actualizaciones SHA-1 en Modrinth antes de jugar", tog_fs: "Pantalla completa", tog_fs_d: "Abrir Minecraft en pantalla completa", tog_console: "Abrir registro al iniciar", tog_console_d: "Cambiar automáticamente a la pestaña Consola", tog_discord: "Discord Rich Presence", tog_discord_d: "Muestra launcher, instancia activa, versión y tiempo de juego", tog_min: "Minimizar al iniciar", tog_min_d: "Libera recursos y restaura la ventana al salir", tog_close: "Cerrar launcher al iniciar", tog_close_d: "Cierra la ventana por completo tras iniciar Minecraft", tog_anim: "Animaciones fluidas", tog_anim_d: "Desactivar para mayor velocidad en PC modestos", java_path_lbl: "Ruta a java.exe (vacío = auto)", java_path_ph: "Auto (desde PATH)", btn_find_java: "Buscar Java", jvm_lbl: "Argumentos JVM extra", jvm_g1: "G1GC (Básico)", jvm_aikar: "Aikar (Recomendado)", jvm_zgc: "ZGC (Java 21+)", java_ram_hint: "La RAM se ajusta en MB por instancia en el inicio o al editar.", theme_desc: "Elige el tema de color para FrostiumClient.", theme_dark: "🌙 Oscuro", theme_light: "☀️ Claro", theme_sys: "💻 Sistema", accent_desc: "Resalta botones, pestañas y elementos activos.", ac_ice: "Hielo", ac_mint: "Menta", ac_violet: "Amatista", ac_amber: "Ámbar", ac_rose: "Rosa", lang_search_ph: "Buscar idioma...", base_dir_lbl: "Carpeta de instancias y Minecraft", btn_open_base: "📂 Carpeta del launcher", btn_open_shared: "⚙️ Ajustes compartidos", btn_shortcut: "📌 Acceso directo en escritorio", btn_clear_cache: "🧹 Limpiar caché", cache_hint: "Solo borra descargas temporales: instancias, mundos y mods siguen intactos.", after_launch_sub: "Qué hacer con el launcher al abrirse Minecraft", lm_keep: "Dejar abierto", lm_keep_d: "La ventana permanece visible", lm_min: "Minimizar", lm_min_d: "Se mueve a la barra de tareas", lm_close: "Cerrar", lm_close_d: "Se cierra por completo", win_params_sub: "Modo ventana o directo a pantalla completa", wm_win: "En ventana", wm_win_d: "Fácil cambiar entre ventanas", wm_fs: "Pantalla completa", wm_fs_d: "Inmersión total sin bordes", convenience_title: "Inicio y comodidad", crash_title: "Error de inicio detectado", show_in_mods: "Mostrar en mods", open_log: "Abrir registro", install_dep: "Descargar", skipped_title: "No se pudieron descargar mods", skipped_sub: "Algunos mods se omitieron (bloqueados por el autor en la API). Abre los enlaces y copia los .jar en mods/.", open_page: "Abrir", cancel: "Cancelar", delete: "Eliminar", delete_confirm_t: "Eliminar instancia", delete_confirm_q: "Eliminar instancia", backup_saves_lbl: "Conservar mundos (saves/)", quick_pick_inst: "Cambiar instancia", pick_inst_title: "Elige instancia para iniciar", refresh_skin: "Actualizar skin", quick_play_title: "⚔ Juego rápido", add_server: "+ Añadir servidor", add_server_title: "Añadir servidor", server_name_lbl: "Nombre", server_addr_lbl: "Dirección (IP)", license_only_lbl: "Solo licencia (Microsoft)", add_btn: "Añadir", quick_play_empty: "Añade un servidor para entrar en un clic con tu instancia elegida.", license_required_msg: "Este servidor requiere una cuenta Microsoft con licencia.", add_server_sub: "Elige una instancia para entrar al servidor", server_inst_lbl: "Instancia para iniciar", license_only_sub: "Bloquear cuentas offline", offline_lbl: "Offline", inst_fallback: "Instancia", pick_inst_first: "Selecciona una instancia primero", emote_title: "Animación", np_title: "Nueva instancia", np_sub: "Elige icono, cargador, versión y memoria", np_icon: "Icono", np_name: "Nombre de la instancia", np_name_ph: "ej. Ice Create Modpack", np_loader: "Cargador", np_mc_ver: "Versión de Minecraft", np_loader_ver: "Versión del cargador", np_auto: "Auto (compatible)", np_snap: "Mostrar snapshots", np_snap_d: "Incluye versiones de prueba y pre-lanzamientos", np_ram: "Memoria asignada (MB)", np_create: "Crear instancia", pd_install: "Instalar", pd_translate: "🌐 Traducir", pd_original: "↩ Original", pd_translating: "⏳ Traduciendo...", pd_site: "🌐 Sitio", pd_shots: "Capturas del autor", pd_desc: "Descripción", pd_loading: "Cargando descripción...", server_name_ph: "Mi servidor", server_addr_ph: "play.example.com", loading_btn: "CARGANDO...", in_game_btn: "EN JUEGO", skins_tab: "Skins", skins_current: "Actual", skins_library: "Biblioteca", skin_new_btn: "+ Nueva skin", skin_new_title: "Nueva skin", skin_edit_title: "Editar skin", skin_form_sub: "Define nombre, modelo de brazos y archivo PNG", skin_name_lbl: "Nombre de la skin", skin_name_ph: "ej. Skin de batalla", skin_model_lbl: "Modelo de brazos", skin_file_lbl: "Archivo de skin (.png)", skin_pick_file: "Elegir .png", skin_save_btn: "Guardar", skin_use_btn: "Usar", skin_dup_btn: "Duplicar", skin_edit_btn: "Editar", skin_keep_file: "Archivo actual", set_sync: "🔄 Sincronizar", sync_title: "Datos compartidos entre instancias", sync_sub: "Elige qué se mantiene igual al cambiar de instancia", sync_opts_t: "Ajustes del juego", sync_opts_d: "Mismos gráficos, sonido y controles en todas las instancias", sync_srv_t: "Servidores", sync_srv_d: "Una sola lista de servidores compartida en multijugador", sync_rp_t: "Paquetes de texturas", sync_rp_d: "Los mismos paquetes de texturas en todas las instancias", sync_cmd_t: "Historial de comandos", sync_cmd_d: "La flecha arriba en el chat recuerda comandos de otras instancias", sync_hb_t: "Barras de creativo", sync_hb_d: "Conjuntos de objetos guardados compartidos en todas las instancias" },
  fr: { play: "JOUER", edit: "✏️ Modifier", new_inst: "+ Instance", imp_btn: "📥 Importer", exp_btn: "📤 Exporter", upd_btn: "🔄 Mettre à jour", dup_btn: "📋 Dupliquer", ready: "Prêt", set_game: "🎮 Jeu", set_java: "☕ Java et RAM", set_appearance: "🎨 Apparence", set_language: "🌐 Langue", set_data: "📁 Dossiers", save_settings: "Enregistrer", ram_title: "Mémoire allouée", console_title: "Diagnostic et journal", console_ready: "FrostiumClient v1.0 prêt...", settings_title: "Paramètres", settings_desc: "Jeu, Java, Discord et données du launcher", your_instances: "Vos instances", ram_and_actions: "RAM et actions rapides", btn_open_inst: "📂 Ouvrir l'instance", btn_folder: "📁 Dossier", quick_launch: "▶ Lancement rapide", quick_actions_title: "Actions rapides", after_launch_title: "Après le lancement", q_mods: "📦 Mods", q_rp: "🎨 Packs", q_sh: "✨ Shaders", q_installed: "🧩 Installés", q_diag: "🛠 Diagnostic", q_settings: "⚙ Paramètres", discover_title: "Découvrir", opt_mod: "Mods", opt_shader: "Shaders", opt_rp: "Packs de ressources", opt_modpack: "Modpacks", btn_search: "Rechercher", btn_refresh: "Actualiser", btn_clear: "Effacer", mods_title: "Mods installés", worlds_title: "Mondes et captures", lang_title: "Langue", lang_desc: "Choisissez la langue principale.", theme_title: "Thème", accent_title: "Couleur d'accent", win_params_title: "Fenêtre Minecraft", java_title: "Java et JVM", data_title: "Dossiers et maintenance", autosave_on: "Sauvegarde auto active", autosave_saved: "Enregistré ✓", sort_dl: "Téléchargements", sort_rel: "Pertinence", sort_upd: "Mis à jour", sort_new: "Plus récents", search_ph: "Rechercher (Sodium, JEI, Create, Iris...)", btn_check_upd: "🔄 Vérifier les mises à jour", btn_refresh_list: "Actualiser la liste", btn_open_mods: "Ouvrir mods/", worlds_panel: "Mondes (saves)", shots_panel: "Captures d'écran", console_desc: "Affiche la progression du démarrage et aide à identifier le mod en cause", btn_analyze: "🩺 Trouver la cause du crash", win_w: "Largeur de la fenêtre", win_h: "Hauteur de la fenêtre", sync_now: "🔄 Synchroniser maintenant", sync_from_active: "📤 Copier de l'instance active", tog_share: "Paramètres Minecraft partagés", tog_share_d: "Synchronise options.txt et les serveurs entre les instances", tog_autoupd: "Mettre à jour les mods au lancement", tog_autoupd_d: "Vérifie les mises à jour SHA-1 sur Modrinth avant de jouer", tog_fs: "Plein écran", tog_fs_d: "Lancer Minecraft en plein écran", tog_console: "Ouvrir le journal au lancement", tog_console_d: "Passer automatiquement à l'onglet Console", tog_discord: "Discord Rich Presence", tog_discord_d: "Affiche le launcher, l'instance active, la version et le temps de jeu", tog_min: "Réduire au lancement", tog_min_d: "Libère les ressources et restaure la fenêtre à la sortie", tog_close: "Fermer au lancement", tog_close_d: "Ferme complètement la fenêtre après le démarrage de Minecraft", tog_anim: "Animations fluides", tog_anim_d: "Désactiver pour plus de vitesse sur les PC modestes", java_path_lbl: "Chemin vers java.exe (vide = auto)", java_path_ph: "Auto (depuis PATH)", btn_find_java: "Trouver Java", jvm_lbl: "Arguments JVM supplémentaires", jvm_g1: "G1GC (Basique)", jvm_aikar: "Aikar (Recommandé)", jvm_zgc: "ZGC (Java 21+)", java_ram_hint: "La RAM est réglée en Mo par instance sur l'accueil ou en édition.", theme_desc: "Choisissez le thème de couleur pour FrostiumClient.", theme_dark: "🌙 Sombre", theme_light: "☀️ Clair", theme_sys: "💻 Système", accent_desc: "Couleur des boutons, onglets et éléments actifs.", ac_ice: "Glace", ac_mint: "Menthe", ac_violet: "Améthyste", ac_amber: "Ambre", ac_rose: "Rose", lang_search_ph: "Rechercher une langue...", base_dir_lbl: "Dossier des instances et de Minecraft", btn_open_base: "📂 Dossier du launcher", btn_open_shared: "⚙️ Paramètres partagés", btn_shortcut: "📌 Raccourci sur le bureau", btn_clear_cache: "🧹 Vider le cache", cache_hint: "Vider le cache supprime uniquement les téléchargements temporaires : les instances, les mondes et les mods restent intacts.", after_launch_sub: "Comportement du launcher à l'ouverture de Minecraft", lm_keep: "Laisser ouvert", lm_keep_d: "La fenêtre reste visible", lm_min: "Réduire", lm_min_d: "Va dans la barre des tâches", lm_close: "Fermer", lm_close_d: "Quitte complètement", win_params_sub: "Mode fenêtré ou plein écran direct", wm_win: "Fenêtré", wm_win_d: "Facile de changer de fenêtre", wm_fs: "Plein écran", wm_fs_d: "Immersion totale sans bordures", convenience_title: "Lancement et confort", crash_title: "Erreur de lancement détectée", show_in_mods: "Afficher dans les mods", open_log: "Ouvrir le journal", install_dep: "Télécharger", skipped_title: "Échec du téléchargement de mods", skipped_sub: "Certains mods ont été ignorés (bloqués par l'auteur sur l'API). Ouvrez les liens et placez les .jar dans mods/.", open_page: "Ouvrir", cancel: "Annuler", delete: "Supprimer", delete_confirm_t: "Supprimer l'instance", delete_confirm_q: "Supprimer l'instance", backup_saves_lbl: "Conserver les mondes (saves/)", quick_pick_inst: "Changer d'instance", pick_inst_title: "Choisir l'instance à lancer", refresh_skin: "Actualiser le skin", quick_play_title: "⚔ Jeu rapide", add_server: "+ Ajouter un serveur", add_server_title: "Ajouter un serveur", server_name_lbl: "Nom", server_addr_lbl: "Adresse (IP)", license_only_lbl: "Licence uniquement (Microsoft)", add_btn: "Ajouter", quick_play_empty: "Ajoutez un serveur pour le rejoindre en un clic.", license_required_msg: "Ce serveur nécessite un compte Microsoft officiel.", add_server_sub: "Choisissez une instance pour ce serveur", server_inst_lbl: "Instance à lancer", license_only_sub: "Bloquer les comptes hors ligne", offline_lbl: "Hors ligne", inst_fallback: "Instance", pick_inst_first: "Sélectionnez d'abord une instance", emote_title: "Animation", np_title: "Nouvelle instance", np_sub: "Choisissez icône, loader, version et mémoire", np_icon: "Icône", np_name: "Nom de l'instance", np_name_ph: "ex. Ice Create Modpack", np_loader: "Loader", np_mc_ver: "Version de Minecraft", np_loader_ver: "Version du loader", np_auto: "Auto (compatible)", np_snap: "Afficher les snapshots", np_snap_d: "Inclut les versions de test et pré-versions", np_ram: "Mémoire allouée (Mo)", np_create: "Créer l'instance", pd_install: "Installer", pd_translate: "🌐 Traduire", pd_original: "↩ Original", pd_translating: "⏳ Traduction...", pd_site: "🌐 Site", pd_shots: "Captures de l'auteur", pd_desc: "Description", pd_loading: "Chargement de la description...", server_name_ph: "Mon serveur", server_addr_ph: "play.example.com", loading_btn: "CHARGEMENT...", in_game_btn: "EN JEU", skins_tab: "Skins", skins_current: "Actuel", skins_library: "Bibliothèque", skin_new_btn: "+ Nouveau skin", skin_new_title: "Nouveau skin", skin_edit_title: "Modifier le skin", skin_form_sub: "Définir le nom, le modèle de bras et le fichier PNG", skin_name_lbl: "Nom du skin", skin_name_ph: "ex. Skin de combat", skin_model_lbl: "Modèle de bras", skin_file_lbl: "Fichier skin (.png)", skin_pick_file: "Choisir .png", skin_save_btn: "Enregistrer", skin_use_btn: "Utiliser", skin_dup_btn: "Dupliquer", skin_edit_btn: "Modifier", skin_keep_file: "Fichier actuel", set_sync: "🔄 Sync", sync_title: "Données partagées entre instances", sync_sub: "Choisissez ce qui reste commun en changeant d'instance", sync_opts_t: "Paramètres du jeu", sync_opts_d: "Mêmes graphismes, son et commandes dans toutes les instances", sync_srv_t: "Serveurs", sync_srv_d: "Une seule liste de serveurs partagée en multijoueur", sync_rp_t: "Packs de textures", sync_rp_d: "Les mêmes packs de textures dans toutes les instances", sync_cmd_t: "Historique des commandes", sync_cmd_d: "La flèche haut du chat retient les commandes des autres instances", sync_hb_t: "Barres de créatif", sync_hb_d: "Ensembles d'objets sauvegardés partagés entre les instances" },
  it: { play: "GIOCA", edit: "✏️ Modifica", new_inst: "+ Istanza", imp_btn: "📥 Importa", exp_btn: "📤 Esporta", upd_btn: "🔄 Aggiorna", dup_btn: "📋 Duplica", ready: "Pronto", set_game: "🎮 Gioco", set_java: "☕ Java e RAM", set_appearance: "🎨 Aspetto", set_language: "🌐 Lingua", set_data: "📁 Cartelle", save_settings: "Salva", ram_title: "Memoria allocata", console_title: "Diagnostica e log", console_ready: "FrostiumClient v1.0 pronto...", settings_title: "Impostazioni", settings_desc: "Gioco, Java, Discord e dati del launcher", your_instances: "Le tue istanze", ram_and_actions: "RAM e azioni rapide", btn_open_inst: "📂 Apri istanza", btn_folder: "📁 Cartella", quick_launch: "▶ Avvio rapido", quick_actions_title: "Azioni rapide", after_launch_title: "Dopo l'avvio", q_mods: "📦 Mod", q_rp: "🎨 Pacchetti", q_sh: "✨ Shader", q_installed: "🧩 Installate", q_diag: "🛠 Diagnostica", q_settings: "⚙ Impostazioni", discover_title: "Scopri contenuti", opt_mod: "Mod", opt_shader: "Shader", opt_rp: "Pacchetti risorse", opt_modpack: "Modpack", btn_search: "Cerca", btn_refresh: "Aggiorna", btn_clear: "Pulisci", mods_title: "Mod installate", worlds_title: "Mondi e screenshot", lang_title: "Lingua", lang_desc: "Scegli la lingua principale.", theme_title: "Tema", accent_title: "Colore principale", win_params_title: "Finestra Minecraft", java_title: "Java e JVM", data_title: "Cartelle e dati", autosave_on: "Salvataggio auto attivo", autosave_saved: "Salvato ✓", sort_dl: "Download", sort_rel: "Rilevanza", sort_upd: "Aggiornato", sort_new: "Più recenti", search_ph: "Cerca (Sodium, JEI, Create, Iris...)", btn_check_upd: "🔄 Controlla aggiornamenti", btn_refresh_list: "Aggiorna elenco", btn_open_mods: "Apri mods/", worlds_panel: "Mondi (saves)", shots_panel: "Screenshot", console_desc: "Mostra l'avanzamento dell'avvio e individua eventuali mod in errore", btn_analyze: "🩺 Trova causa del crash", win_w: "Larghezza finestra", win_h: "Altezza finestra", sync_now: "🔄 Sincronizza ora", sync_from_active: "📤 Copia dall'istanza attiva", tog_share: "Impostazioni condivise Minecraft", tog_share_d: "Sincronizza options.txt e server tra le istanze", tog_autoupd: "Aggiorna mod all'avvio", tog_autoupd_d: "Controlla gli aggiornamenti SHA-1 su Modrinth", tog_fs: "Schermo intero", tog_fs_d: "Avvia Minecraft a schermo intero", tog_console: "Apri log all'avvio", tog_console_d: "Passa automaticamente alla scheda Console", tog_discord: "Discord Rich Presence", tog_discord_d: "Mostra launcher, istanza, versione e tempo di gioco", tog_min: "Riduci a icona all'avvio", tog_min_d: "Libera risorse e ripristina la finestra all'uscita", tog_close: "Chiudi all'avvio", tog_close_d: "Chiude il launcher dopo l'avvio di Minecraft", tog_anim: "Animazioni fluide", tog_anim_d: "Disattiva per massima velocità su PC lenti", java_path_lbl: "Percorso java.exe (vuoto = auto)", java_path_ph: "Auto (da PATH)", btn_find_java: "Trova Java", jvm_lbl: "Argomenti JVM extra", jvm_g1: "G1GC (Base)", jvm_aikar: "Aikar (Consigliato)", jvm_zgc: "ZGC (Java 21+)", java_ram_hint: "La RAM si imposta in MB per istanza nella home o in modifica.", theme_desc: "Scegli il tema colori per FrostiumClient.", theme_dark: "🌙 Scuro", theme_light: "☀️ Chiaro", theme_sys: "💻 Sistema", accent_desc: "Colore di pulsanti, schede ed elementi attivi.", ac_ice: "Ghiaccio", ac_mint: "Menta", ac_violet: "Ametista", ac_amber: "Ambra", ac_rose: "Rosa", lang_search_ph: "Cerca lingua...", base_dir_lbl: "Cartella istanze e Minecraft", btn_open_base: "📂 Cartella launcher", btn_open_shared: "⚙️ Impostazioni condivise", btn_shortcut: "📌 Collegamento desktop", btn_clear_cache: "🧹 Svuota cache", cache_hint: "Rimuove solo file temporanei: istanze, mondi e mod restano intatti.", after_launch_sub: "Cosa fare col launcher quando si apre Minecraft", lm_keep: "Lascia aperto", lm_keep_d: "La finestra resta visibile", lm_min: "Riduci a icona", lm_min_d: "Va nella barra delle applicazioni", lm_close: "Chiudi", lm_close_d: "Si chiude completamente", win_params_sub: "Modalità finestra o schermo intero diretto", wm_win: "In finestra", wm_win_d: "Comodo per cambiare finestra", wm_fs: "Schermo intero", wm_fs_d: "Massima immersione senza bordi", convenience_title: "Avvio e comodità", crash_title: "Errore di avvio rilevato", show_in_mods: "Mostra nelle mod", open_log: "Apri log", install_dep: "Scarica", skipped_title: "Download mod non riuscito", skipped_sub: "Alcune mod sono state saltate (bloccate via API). Apri i link e copia i .jar in mods/.", open_page: "Apri", cancel: "Annulla", delete: "Elimina", delete_confirm_t: "Elimina istanza", delete_confirm_q: "Elimina istanza", backup_saves_lbl: "Conserva mondi (saves/)", quick_pick_inst: "Cambia istanza", pick_inst_title: "Scegli istanza da avviare", refresh_skin: "Aggiorna skin", quick_play_title: "⚔ Gioco rapido", add_server: "+ Aggiungi server", add_server_title: "Aggiungi server", server_name_lbl: "Nome", server_addr_lbl: "Indirizzo (IP)", license_only_lbl: "Solo licenza (Microsoft)", add_btn: "Aggiungi", quick_play_empty: "Aggiungi un server per entrarci in un clic.", license_required_msg: "Questo server richiede un account Microsoft ufficiale.", add_server_sub: "Scegli un'istanza per questo server", server_inst_lbl: "Istanza da avviare", license_only_sub: "Blocca account offline", offline_lbl: "Offline", inst_fallback: "Istanza", pick_inst_first: "Seleziona prima un'istanza", emote_title: "Animazione", np_title: "Nuova istanza", np_sub: "Scegli icona, loader, versione e memoria", np_icon: "Icona", np_name: "Nome istanza", np_name_ph: "es. Ice Create Modpack", np_loader: "Loader", np_mc_ver: "Versione Minecraft", np_loader_ver: "Versione loader", np_auto: "Auto (compatibile)", np_snap: "Mostra snapshot", np_snap_d: "Include versioni snapshot e pre-release", np_ram: "Memoria allocata (MB)", np_create: "Crea istanza", pd_install: "Installa", pd_translate: "🌐 Traduci", pd_original: "↩ Originale", pd_translating: "⏳ Traduzione...", pd_site: "🌐 Sito", pd_shots: "Screenshot dell'autore", pd_desc: "Descrizione", pd_loading: "Caricamento descrizione...", server_name_ph: "Il mio server", server_addr_ph: "play.example.com", loading_btn: "CARICAMENTO...", in_game_btn: "NEL GIOCO", skins_tab: "Skin", skins_current: "Attuale", skins_library: "Libreria", skin_new_btn: "+ Nuova skin", skin_new_title: "Nuova skin", skin_edit_title: "Modifica skin", skin_form_sub: "Imposta nome, modello braccia e file PNG", skin_name_lbl: "Nome skin", skin_name_ph: "es. Skin da battaglia", skin_model_lbl: "Modello braccia", skin_file_lbl: "File skin (.png)", skin_pick_file: "Scegli .png", skin_save_btn: "Salva", skin_use_btn: "Usa", skin_dup_btn: "Duplica", skin_edit_btn: "Modifica", skin_keep_file: "File attuale", set_sync: "🔄 Sincronizza", sync_title: "Dati condivisi tra istanze", sync_sub: "Scegli cosa resta uguale quando cambi istanza", sync_opts_t: "Impostazioni di gioco", sync_opts_d: "Stessa grafica, audio e comandi in tutte le istanze", sync_srv_t: "Server", sync_srv_d: "Una sola lista di server condivisa nel multigiocatore", sync_rp_t: "Pacchetti texture", sync_rp_d: "Gli stessi pacchetti texture in tutte le istanze", sync_cmd_t: "Cronologia comandi", sync_cmd_d: "La freccia su in chat ricorda i comandi delle altre istanze", sync_hb_t: "Barre creativa", sync_hb_d: "Set di oggetti salvati condivisi in tutte le istanze" },
  pl: { play: "GRAJ", edit: "✏️ Edytuj", new_inst: "+ Paczka", imp_btn: "📥 Importuj", exp_btn: "📤 Eksportuj", upd_btn: "🔄 Aktualizuj", dup_btn: "📋 Duplikuj", ready: "Gotowy", set_game: "🎮 Gra", set_java: "☕ Java i RAM", set_appearance: "🎨 Wygląd", set_language: "🌐 Język", set_data: "📁 Foldery", save_settings: "Zapisz", ram_title: "Przydzielona pamięć", console_title: "Diagnostyka i logi", console_ready: "FrostiumClient v1.0 gotowy...", settings_title: "Ustawienia", settings_desc: "Gra, Java, Discord i dane launchera", your_instances: "Twoje paczki", ram_and_actions: "RAM i szybkie akcje", btn_open_inst: "📂 Otwórz paczkę", btn_folder: "📁 Folder", quick_launch: "▶ Szybki start", quick_actions_title: "Szybkie akcje", after_launch_title: "Po uruchomieniu gry", q_mods: "📦 Mody", q_rp: "🎨 Paczki zasobów", q_sh: "✨ Shadery", q_installed: "🧩 Zainstalowane", q_diag: "🛠 Diagnostyka", q_settings: "⚙ Ustawienia", discover_title: "Katalog treści", opt_mod: "Mody", opt_shader: "Shadery", opt_rp: "Paczki zasobów", opt_modpack: "Modpacki", btn_search: "Szukaj", btn_refresh: "Odśwież", btn_clear: "Wyczyść", mods_title: "Zainstalowane mody", worlds_title: "Światy i zrzuty", lang_title: "Język interfejsu", lang_desc: "Wybierz główny język menu.", theme_title: "Motyw", accent_title: "Kolor akcentu", win_params_title: "Okno Minecraft", java_title: "Java i JVM", data_title: "Foldery i dane", autosave_on: "Autozapis włączony", autosave_saved: "Zapisano ✓", sort_dl: "Pobrania", sort_rel: "Trafność", sort_upd: "Zaktualizowane", sort_new: "Najnowsze", search_ph: "Szukaj (Sodium, JEI, Create, Iris...)", btn_check_upd: "🔄 Sprawdź aktualizacje", btn_refresh_list: "Odśwież listę", btn_open_mods: "Otwórz mods/", worlds_panel: "Światy (saves)", shots_panel: "Zrzuty ekranu", console_desc: "Pokazuje postęp uruchamiania i pomaga wskazać mod powodujący błąd", btn_analyze: "🩺 Znajdź przyczynę awarii", win_w: "Szerokość okna", win_h: "Wysokość okna", sync_now: "🔄 Synchronizuj teraz", sync_from_active: "📤 Kopiuj z aktywnej paczki", tog_share: "Wspólne ustawienia Minecraft", tog_share_d: "Synchronizuje options.txt i listę serwerów", tog_autoupd: "Autoaktualizacja modów", tog_autoupd_d: "Sprawdza aktualizacje SHA-1 w Modrinth przed startem", tog_fs: "Tryb pełnoekranowy", tog_fs_d: "Uruchamiaj Minecraft na pełnym ekranie", tog_console: "Otwórz log przy starcie", tog_console_d: "Automatycznie przełączaj na kartę Konsola", tog_discord: "Discord Rich Presence", tog_discord_d: "Pokazuje launcher, paczkę, wersję i czas gry", tog_min: "Minimalizuj przy starcie", tog_min_d: "Zwalnia zasoby i przywraca okno po wyjściu", tog_close: "Zamknij po uruchomieniu", tog_close_d: "Zamyka launcher po uruchomieniu Minecraft", tog_anim: "Płynne animacje", tog_anim_d: "Wyłącz dla większej szybkości na słabszych PC", java_path_lbl: "Ścieżka do java.exe (pusta = auto)", java_path_ph: "Auto (z PATH)", btn_find_java: "Znajdź Javę", jvm_lbl: "Dodatkowe argumenty JVM", jvm_g1: "G1GC (Podstawowy)", jvm_aikar: "Aikar (Zalecany)", jvm_zgc: "ZGC (Java 21+)", java_ram_hint: "RAM ustawia się w MB na paczkę na ekranie głównym lub w edycji.", theme_desc: "Wybierz motyw kolorystyczny FrostiumClient.", theme_dark: "🌙 Ciemny", theme_light: "☀️ Jasny", theme_sys: "💻 System", accent_desc: "Podświetlenie przycisków, zakładek i aktywnych elementów.", ac_ice: "Lód", ac_mint: "Mięta", ac_violet: "Ametyst", ac_amber: "Bursztyn", ac_rose: "Róża", lang_search_ph: "Szukaj języka...", base_dir_lbl: "Folder paczek i Minecraft", btn_open_base: "📂 Folder launchera", btn_open_shared: "⚙️ Wspólne ustawienia", btn_shortcut: "📌 Skrót na pulpicie", btn_clear_cache: "🧹 Wyczyść pamięć podręczną", cache_hint: "Usuwa tylko pliki tymczasowe — paczki, światy i mody pozostają nietknięte.", after_launch_sub: "Co zrobić z oknem launchera po starcie Minecraft", lm_keep: "Zostaw otwarte", lm_keep_d: "Okno zostaje na ekranie", lm_min: "Minimalizuj", lm_min_d: "Trafia na pasek zadań", lm_close: "Zamknij", lm_close_d: "Zamyka się całkowicie", win_params_sub: "Tryb okienkowy lub od razu pełny ekran", wm_win: "W oknie", wm_win_d: "Wygodne przełączanie między oknami", wm_fs: "Pełny ekran", wm_fs_d: "Maksymalna immersja bez ramek", convenience_title: "Start i wygoda", crash_title: "Wykryto błąd uruchamiania", show_in_mods: "Pokaż w modach", open_log: "Otwórz log", install_dep: "Pobierz", skipped_title: "Nie udało się pobrać modów", skipped_sub: "Część modów pominięto (blokada API autora). Otwórz linki i wrzuć pliki .jar do mods/.", open_page: "Otwórz", cancel: "Anuluj", delete: "Usuń", delete_confirm_t: "Usuń paczkę", delete_confirm_q: "Usuń paczkę", backup_saves_lbl: "Zachowaj światy (saves/)", quick_pick_inst: "Zmień paczkę", pick_inst_title: "Wybierz paczkę do startu", refresh_skin: "Odśwież skin", quick_play_title: "⚔ Szybka gra", add_server: "+ Dodaj serwer", add_server_title: "Dodaj serwer", server_name_lbl: "Nazwa", server_addr_lbl: "Adres (IP)", license_only_lbl: "Tylko licencja (Microsoft)", add_btn: "Dodaj", quick_play_empty: "Dodaj serwer, aby dołączyć jednym kliknięciem.", license_required_msg: "Ten serwer wymaga licencjonowanego konta Microsoft.", add_server_sub: "Wybierz paczkę dla tego serwera", server_inst_lbl: "Paczka do uruchomienia", license_only_sub: "Zablokuj konta offline", offline_lbl: "Offline", inst_fallback: "Paczka", pick_inst_first: "Najpierw wybierz paczkę", emote_title: "Animacja", np_title: "Nowa paczka", np_sub: "Wybierz ikonę, loader, wersję i pamięć", np_icon: "Ikona", np_name: "Nazwa paczki", np_name_ph: "np. Ice Create Modpack", np_loader: "Loader", np_mc_ver: "Wersja Minecraft", np_loader_ver: "Wersja loadera", np_auto: "Auto (kompatybilna)", np_snap: "Pokaż snapshoty", np_snap_d: "Obejmuje wersje testowe i pre-release", np_ram: "Przydzielona pamięć (MB)", np_create: "Utwórz paczkę", pd_install: "Zainstaluj", pd_translate: "🌐 Tłumacz", pd_original: "↩ Oryginał", pd_translating: "⏳ Tłumaczenie...", pd_site: "🌐 Strona", pd_shots: "Zrzuty autora", pd_desc: "Opis", pd_loading: "Ładowanie opisu...", server_name_ph: "Mój serwer", server_addr_ph: "play.example.com", loading_btn: "ŁADOWANIE...", in_game_btn: "W GRZE", skins_tab: "Skiny", skins_current: "Obecny", skins_library: "Biblioteka", skin_new_btn: "+ Nowy skin", skin_new_title: "Nowy skin", skin_edit_title: "Edytuj skin", skin_form_sub: "Ustaw nazwę, model rąk i plik PNG", skin_name_lbl: "Nazwa skina", skin_name_ph: "np. Skin bojowy", skin_model_lbl: "Model rąk", skin_file_lbl: "Plik skina (.png)", skin_pick_file: "Wybierz .png", skin_save_btn: "Zapisz", skin_use_btn: "Użyj", skin_dup_btn: "Duplikuj", skin_edit_btn: "Edytuj", skin_keep_file: "Obecny plik", set_sync: "🔄 Synchronizacja", sync_title: "Wspólne dane dla wszystkich paczek", sync_sub: "Wybierz, co ma być wspólne po przełączeniu paczki", sync_opts_t: "Ustawienia gry", sync_opts_d: "Taka sama grafika, dźwięk i sterowanie we wszystkich paczkach", sync_srv_t: "Serwery", sync_srv_d: "Jedna wspólna lista serwerów w trybie wieloosobowym", sync_rp_t: "Paczki tekstur", sync_rp_d: "Te same paczki tekstur we wszystkich paczkach", sync_cmd_t: "Historia komend", sync_cmd_d: "Strzałka w górę na czacie pamięta komendy z innych paczek", sync_hb_t: "Paski kreatywne", sync_hb_d: "Zapisane zestawy przedmiotów wspólne dla wszystkich paczek" },
  pt: { play: "JOGAR", edit: "✏️ Editar", new_inst: "+ Instância", imp_btn: "📥 Importar", exp_btn: "📤 Exportar", upd_btn: "🔄 Atualizar", dup_btn: "📋 Duplicar", ready: "Pronto", set_game: "🎮 Jogo", set_java: "☕ Java e RAM", set_appearance: "🎨 Aparência", set_language: "🌐 Idioma", set_data: "📁 Pastas", save_settings: "Salvar", ram_title: "Memória alocada", console_title: "Diagnóstico e log", console_ready: "FrostiumClient v1.0 pronto...", settings_title: "Configurações", settings_desc: "Jogo, Java, Discord e dados do launcher", your_instances: "Suas instâncias", ram_and_actions: "RAM e ações rápidas", btn_open_inst: "📂 Abrir instância", btn_folder: "📁 Pasta", quick_launch: "▶ Início rápido", quick_actions_title: "Ações rápidas", after_launch_title: "Após iniciar o jogo", q_mods: "📦 Mods", q_rp: "🎨 Pacotes", q_sh: "✨ Shaders", q_installed: "🧩 Instalados", q_diag: "🛠 Diagnóstico", q_settings: "⚙ Configurações", discover_title: "Descobrir conteúdo", opt_mod: "Mods", opt_shader: "Shaders", opt_rp: "Pacotes de recursos", opt_modpack: "Modpacks", btn_search: "Buscar", btn_refresh: "Atualizar", btn_clear: "Limpar", mods_title: "Mods instalados", worlds_title: "Mundos e capturas", lang_title: "Idioma", lang_desc: "Escolha o idioma principal.", theme_title: "Tema", accent_title: "Cor de destaque", win_params_title: "Janela do Minecraft", java_title: "Java e JVM", data_title: "Pastas e dados", autosave_on: "Salvamento auto ativo", autosave_saved: "Salvo ✓", sort_dl: "Downloads", sort_rel: "Relevância", sort_upd: "Atualizado", sort_new: "Mais recentes", search_ph: "Buscar (Sodium, JEI, Create, Iris...)", btn_check_upd: "🔄 Verificar atualizações", btn_refresh_list: "Atualizar lista", btn_open_mods: "Abrir mods/", worlds_panel: "Mundos (saves)", shots_panel: "Capturas", console_desc: "Mostra o progresso da inicialização e ajuda a achar mods com erro", btn_analyze: "🩺 Achar causa do erro", win_w: "Largura da janela", win_h: "Altura da janela", sync_now: "🔄 Sincronizar agora", sync_from_active: "📤 Copiar da instância ativa", tog_share: "Configurações compartilhadas", tog_share_d: "Sincroniza options.txt e servidores entre instâncias", tog_autoupd: "Atualizar mods ao iniciar", tog_autoupd_d: "Verifica atualizações SHA-1 no Modrinth", tog_fs: "Tela cheia", tog_fs_d: "Abrir Minecraft em tela cheia", tog_console: "Abrir log ao iniciar", tog_console_d: "Mudar automaticamente para a aba Console", tog_discord: "Discord Rich Presence", tog_discord_d: "Mostra launcher, instância, versão e tempo de jogo", tog_min: "Minimizar ao iniciar", tog_min_d: "Libera recursos e restaura a janela ao sair", tog_close: "Fechar ao iniciar", tog_close_d: "Fecha o launcher após iniciar o Minecraft", tog_anim: "Animações suaves", tog_anim_d: "Desative para mais desempenho em PCs fracos", java_path_lbl: "Caminho para java.exe (vazio = auto)", java_path_ph: "Auto (do PATH)", btn_find_java: "Encontrar Java", jvm_lbl: "Argumentos JVM extras", jvm_g1: "G1GC (Básico)", jvm_aikar: "Aikar (Recomendado)", jvm_zgc: "ZGC (Java 21+)", java_ram_hint: "A RAM é configurada em MB por instância no início ou na edição.", theme_desc: "Escolha o tema de cores do FrostiumClient.", theme_dark: "🌙 Escuro", theme_light: "☀️ Claro", theme_sys: "💻 Sistema", accent_desc: "Destaque para botões, abas e elementos ativos.", ac_ice: "Gelo", ac_mint: "Menta", ac_violet: "Ametista", ac_amber: "Âmbar", ac_rose: "Rosa", lang_search_ph: "Buscar idioma...", base_dir_lbl: "Pasta de instâncias e Minecraft", btn_open_base: "📂 Pasta do launcher", btn_open_shared: "⚙️ Config. compartilhadas", btn_shortcut: "📌 Atalho na área de trabalho", btn_clear_cache: "🧹 Limpar cache", cache_hint: "Remove apenas arquivos temporários — instâncias, mundos e mods ficam intactos.", after_launch_sub: "O que fazer com o launcher quando o Minecraft abrir", lm_keep: "Manter aberto", lm_keep_d: "A janela permanece na tela", lm_min: "Minimizar", lm_min_d: "Vai para a barra de tarefas", lm_close: "Fechar", lm_close_d: "Fecha completamente", win_params_sub: "Modo janela ou direto em tela cheia", wm_win: "Em janela", wm_win_d: "Fácil alternar entre janelas", wm_fs: "Tela cheia", wm_fs_d: "Imersão máxima sem bordas", convenience_title: "Início e conveniência", crash_title: "Erro de inicialização detectado", show_in_mods: "Mostrar em mods", open_log: "Abrir log", install_dep: "Baixar", skipped_title: "Falha ao baixar mods", skipped_sub: "Alguns mods foram ignorados (bloqueados na API). Abra os links e coloque os .jar em mods/.", open_page: "Abrir", cancel: "Cancelar", delete: "Excluir", delete_confirm_t: "Excluir instância", delete_confirm_q: "Excluir instância", backup_saves_lbl: "Manter mundos (saves/)", quick_pick_inst: "Trocar instância", pick_inst_title: "Escolha a instância para iniciar", refresh_skin: "Atualizar skin", quick_play_title: "⚔ Jogo rápido", add_server: "+ Adicionar servidor", add_server_title: "Adicionar servidor", server_name_lbl: "Nome", server_addr_lbl: "Endereço (IP)", license_only_lbl: "Somente licença (Microsoft)", add_btn: "Adicionar", quick_play_empty: "Adicione um servidor para entrar com um clique.", license_required_msg: "Este servidor exige uma conta Microsoft oficial.", add_server_sub: "Escolha uma instância para este servidor", server_inst_lbl: "Instância para iniciar", license_only_sub: "Bloquear contas offline", offline_lbl: "Offline", inst_fallback: "Instância", pick_inst_first: "Selecione uma instância primeiro", emote_title: "Animação", np_title: "Nova instância", np_sub: "Escolha ícone, loader, versão e memória", np_icon: "Ícone", np_name: "Nome da instância", np_name_ph: "ex. Ice Create Modpack", np_loader: "Loader", np_mc_ver: "Versão do Minecraft", np_loader_ver: "Versão do loader", np_auto: "Auto (compatível)", np_snap: "Mostrar snapshots", np_snap_d: "Inclui versões de teste e pré-lançamentos", np_ram: "Memória alocada (MB)", np_create: "Criar instância", pd_install: "Instalar", pd_translate: "🌐 Traduzir", pd_original: "↩ Original", pd_translating: "⏳ Traduzindo...", pd_site: "🌐 Site", pd_shots: "Capturas do autor", pd_desc: "Descrição", pd_loading: "Carregando descrição...", server_name_ph: "Meu servidor", server_addr_ph: "play.example.com", loading_btn: "CARREGANDO...", in_game_btn: "NO JOGO", skins_tab: "Skins", skins_current: "Atual", skins_library: "Biblioteca", skin_new_btn: "+ Nova skin", skin_new_title: "Nova skin", skin_edit_title: "Editar skin", skin_form_sub: "Defina nome, modelo de braços e arquivo PNG", skin_name_lbl: "Nome da skin", skin_name_ph: "ex. Skin de batalha", skin_model_lbl: "Modelo de braços", skin_file_lbl: "Arquivo de skin (.png)", skin_pick_file: "Escolher .png", skin_save_btn: "Salvar", skin_use_btn: "Usar", skin_dup_btn: "Duplicar", skin_edit_btn: "Editar", skin_keep_file: "Arquivo atual", set_sync: "🔄 Sincronizar", sync_title: "Dados compartilhados entre instâncias", sync_sub: "Escolha o que continua igual ao trocar de instância", sync_opts_t: "Configurações do jogo", sync_opts_d: "Mesmos gráficos, som e controles em todas as instâncias", sync_srv_t: "Servidores", sync_srv_d: "Uma lista de servidores compartilhada no multijogador", sync_rp_t: "Pacotes de textura", sync_rp_d: "Os mesmos pacotes de textura em todas as instâncias", sync_cmd_t: "Histórico de comandos", sync_cmd_d: "Seta para cima no chat lembra comandos de outras instâncias", sync_hb_t: "Barras do criativo", sync_hb_d: "Conjuntos de itens salvos compartilhados em todas as instâncias" },
  ja: { play: "プレイ", edit: "✏️ 編集", new_inst: "+ インスタンス", imp_btn: "📥 インポート", exp_btn: "📤 エクスポート", upd_btn: "🔄 更新", dup_btn: "📋 複製", ready: "準備完了", set_game: "🎮 ゲーム", set_java: "☕ Java・メモリ", set_appearance: "🎨 外観", set_language: "🌐 言語", set_data: "📁 フォルダ", save_settings: "設定を保存", ram_title: "割り当てメモリ", console_title: "診断・ログ", console_ready: "FrostiumClient v1.0 準備完了...", settings_title: "設定", settings_desc: "ゲーム・Java・Discord・データの管理", your_instances: "インスタンス一覧", ram_and_actions: "メモリとクイック操作", btn_open_inst: "📂 開く", btn_folder: "📁 フォルダ", quick_launch: "▶ クイック起動", quick_actions_title: "クイック操作", after_launch_title: "ゲーム起動後", q_mods: "📦 MOD", q_rp: "🎨 リソース", q_sh: "✨ シェーダー", q_installed: "🧩 導入済み", q_diag: "🛠 診断", q_settings: "⚙ 設定", discover_title: "コンテンツ検索", opt_mod: "MOD", opt_shader: "シェーダー", opt_rp: "リソースパック", opt_modpack: "MODパック", btn_search: "検索", btn_refresh: "更新", btn_clear: "クリア", mods_title: "導入済みMOD", worlds_title: "ワールドとスクショ", lang_title: "表示言語", lang_desc: "メニューとボタンの言語を選択してください。", theme_title: "テーマ", accent_title: "アクセントカラー", win_params_title: "Minecraft ウィンドウ", java_title: "Java と JVM", data_title: "フォルダとメンテナンス", autosave_on: "自動保存オン", autosave_saved: "保存済み ✓", sort_dl: "ダウンロード数", sort_rel: "関連度", sort_upd: "更新日", sort_new: "新着", search_ph: "検索 (Sodium, JEI, Create, Iris...)", btn_check_upd: "🔄 更新を確認", btn_refresh_list: "リストを更新", btn_open_mods: "mods/ を開く", worlds_panel: "ワールド (saves)", shots_panel: "スクリーンショット", console_desc: "起動の進行状況を表示し、クラッシュ原因のMOD特定に役立ちます", btn_analyze: "🩺 クラッシュ原因を調査", win_w: "ウィンドウ幅", win_h: "ウィンドウ高さ", sync_now: "🔄 今すぐ同期", sync_from_active: "📤 現在のインスタンスからコピー", tog_share: "Minecraft 設定を共有", tog_share_d: "全インスタンス間で options.txt とサーバーリストを同期", tog_autoupd: "起動時にMODを自動更新", tog_autoupd_d: "開始前に Modrinth で SHA-1 更新を確認", tog_fs: "フルスクリーン", tog_fs_d: "Minecraft をフルスクリーンで起動", tog_console: "起動時にログを開く", tog_console_d: "自動的にコンソールタブへ切り替え", tog_discord: "Discord Rich Presence", tog_discord_d: "ランチャー・インスタンス・バージョン・プレイ時間を表示", tog_min: "起動時に最小化", tog_min_d: "リソースを節約し終了後に復元", tog_close: "起動後に閉じる", tog_close_d: "Minecraft 起動後にランチャーを完全に終了", tog_anim: "滑らかなアニメーション", tog_anim_d: "低スペックPCではオフにすると高速化", java_path_lbl: "java.exe のパス (空欄 = 自動)", java_path_ph: "自動 (PATHから)", btn_find_java: "Java を探す", jvm_lbl: "追加 JVM 引数", jvm_g1: "G1GC (基本)", jvm_aikar: "Aikar (推奨)", jvm_zgc: "ZGC (Java 21+)", java_ram_hint: "メモリはホーム画面または編集画面でインスタンスごとにMB単位で設定します。", theme_desc: "FrostiumClient のカラーテーマを選択します。", theme_dark: "🌙 ダーク", theme_light: "☀️ ライト", theme_sys: "💻 システム", accent_desc: "ボタン・タブ・選択項目のアクセントカラー。", ac_ice: "アイス", ac_mint: "ミント", ac_violet: "アメジスト", ac_amber: "アンバー", ac_rose: "ローズ", lang_search_ph: "言語を検索...", base_dir_lbl: "インスタンス・Minecraft フォルダ", btn_open_base: "📂 ランチャーフォルダ", btn_open_shared: "⚙️ 共有設定", btn_shortcut: "📌 デスクトップショートカット", btn_clear_cache: "🧹 キャッシュ削除", cache_hint: "一時ダウンロードのみ削除します。インスタンス・ワールド・MODは保持されます。", after_launch_sub: "Minecraft 起動後のランチャーの動作", lm_keep: "開いたままにする", lm_keep_d: "ウィンドウを表示し続けます", lm_min: "最小化", lm_min_d: "タスクバーに格納します", lm_close: "閉じる", lm_close_d: "完全に終了します", win_params_sub: "ウィンドウ表示かフルスクリーン起動を選択", wm_win: "ウィンドウ", wm_win_d: "他ウィンドウとの切替が簡単", wm_fs: "フルスクリーン", wm_fs_d: "枠なしで高い没入感", convenience_title: "起動と快適さ", crash_title: "起動エラーを検出", show_in_mods: "MOD一覧で表示", open_log: "ログを開く", install_dep: "ダウンロード", skipped_title: "MODのダウンロード失敗", skipped_sub: "一部のMODがスキップされました（作者によるAPI制限）。リンクを開き .jar を mods/ に入れてください。", open_page: "開く", cancel: "キャンセル", delete: "削除", delete_confirm_t: "インスタンスを削除", delete_confirm_q: "インスタンスを削除", backup_saves_lbl: "ワールドを保持 (saves/)", quick_pick_inst: "インスタンス切替", pick_inst_title: "起動するインスタンスを選択", refresh_skin: "スキンを更新", quick_play_title: "⚔ クイックプレイ", add_server: "+ サーバー追加", add_server_title: "サーバーを追加", server_name_lbl: "名前", server_addr_lbl: "アドレス (IP)", license_only_lbl: "正規アカウントのみ (Microsoft)", add_btn: "追加", quick_play_empty: "サーバーを追加すると、選択したインスタンスで1クリック参加できます。", license_required_msg: "このサーバーには正規の Microsoft アカウントが必要です。", add_server_sub: "参加に使うインスタンスを選択", server_inst_lbl: "起動するインスタンス", license_only_sub: "オフラインアカウントをブロック", offline_lbl: "オフライン", inst_fallback: "インスタンス", pick_inst_first: "先にインスタンスを選択してください", emote_title: "アニメーション", np_title: "新規インスタンス", np_sub: "アイコン・ローダー・バージョン・メモリを選択", np_icon: "アイコン", np_name: "インスタンス名", np_name_ph: "例: Ice Create Modpack", np_loader: "ローダー", np_mc_ver: "Minecraft バージョン", np_loader_ver: "ローダーバージョン", np_auto: "自動 (互換)", np_snap: "スナップショットを表示", np_snap_d: "テスト版・プレリリースを含める", np_ram: "割り当てメモリ (MB)", np_create: "作成する", pd_install: "インストール", pd_translate: "🌐 翻訳", pd_original: "↩ 原文", pd_translating: "⏳ 翻訳中...", pd_site: "🌐 サイト", pd_shots: "作者のスクリーンショット", pd_desc: "説明", pd_loading: "説明を読み込み中...", server_name_ph: "マイサーバー", server_addr_ph: "play.example.com", loading_btn: "読み込み中...", in_game_btn: "プレイ中", skins_tab: "スキン", skins_current: "現在", skins_library: "ライブラリ", skin_new_btn: "+ 新規スキン", skin_new_title: "新規スキン", skin_edit_title: "スキン編集", skin_form_sub: "名前・腕モデル・PNGファイルを設定", skin_name_lbl: "スキン名", skin_name_ph: "例: バトルスキン", skin_model_lbl: "腕モデル", skin_file_lbl: "スキンファイル (.png)", skin_pick_file: ".png を選択", skin_save_btn: "保存", skin_use_btn: "使用", skin_dup_btn: "複製", skin_edit_btn: "編集", skin_keep_file: "現在のファイル", set_sync: "🔄 同期", sync_title: "全インスタンスで共有するデータ", sync_sub: "インスタンスを切り替えても共通のままにする項目を選択", sync_opts_t: "ゲーム設定", sync_opts_d: "すべてのインスタンスで同じグラフィック・音量・操作設定を使用", sync_srv_t: "サーバー", sync_srv_d: "マルチプレイのサーバーリストを共通化", sync_rp_t: "リソースパック", sync_rp_d: "すべてのインスタンスで同じリソースパックを共有", sync_cmd_t: "コマンド履歴", sync_cmd_d: "チャットの上矢印で別インスタンスのコマンドも呼び出せる", sync_hb_t: "クリエイティブのホットバー", sync_hb_d: "保存したアイテムセットを全インスタンスで共有" },
  zh: { play: "开始游戏", edit: "✏️ 编辑", new_inst: "+ 新建整合包", imp_btn: "📥 导入", exp_btn: "📤 导出", upd_btn: "🔄 更新模组", dup_btn: "📋 复制", ready: "准备就绪", set_game: "🎮 游戏", set_java: "☕ Java 与内存", set_appearance: "🎨 外观", set_language: "🌐 语言", set_data: "📁 文件夹与数据", save_settings: "保存设置", ram_title: "分配内存", console_title: "诊断与日志", console_ready: "FrostiumClient v1.0 已就绪...", settings_title: "设置", settings_desc: "管理游戏、Java、Discord 与启动器数据", your_instances: "你的整合包", ram_and_actions: "内存与快捷操作", btn_open_inst: "📂 打开整合包", btn_folder: "📁 文件夹", quick_launch: "▶ 快速启动", quick_actions_title: "快捷操作", after_launch_title: "启动游戏后", q_mods: "📦 模组", q_rp: "🎨 资源包", q_sh: "✨ 光影", q_installed: "🧩 已安装", q_diag: "🛠 诊断", q_settings: "⚙ 设置", discover_title: "发现内容", opt_mod: "模组", opt_shader: "光影", opt_rp: "资源包", opt_modpack: "整合包", btn_search: "搜索", btn_refresh: "刷新", btn_clear: "清空", mods_title: "已安装模组", worlds_title: "存档与截图", lang_title: "界面语言", lang_desc: "选择菜单和按钮的主要语言。", theme_title: "主题", accent_title: "强调色", win_params_title: "Minecraft 窗口", java_title: "Java 与 JVM", data_title: "文件夹与维护", autosave_on: "自动保存已开启", autosave_saved: "已保存 ✓", sort_dl: "下载量", sort_rel: "相关性", sort_upd: "最近更新", sort_new: "最新发布", search_ph: "搜索 (Sodium, JEI, Create, Iris...)", btn_check_upd: "🔄 检查更新", btn_refresh_list: "刷新列表", btn_open_mods: "打开 mods/", worlds_panel: "存档 (saves)", shots_panel: "截图", console_desc: "显示启动进度并帮助排查导致崩溃的模组", btn_analyze: "🩺 查找崩溃原因", win_w: "窗口宽度", win_h: "窗口高度", sync_now: "🔄 立即同步", sync_from_active: "📤 从当前整合包复制", tog_share: "共享 Minecraft 设置", tog_share_d: "在所有整合包间同步 options.txt 和服务器列表", tog_autoupd: "启动时自动更新模组", tog_autoupd_d: "启动前在 Modrinth 检查 SHA-1 更新", tog_fs: "全屏模式", tog_fs_d: "以全屏模式启动 Minecraft", tog_console: "启动时打开日志", tog_console_d: "自动切换到控制台标签页", tog_discord: "Discord Rich Presence", tog_discord_d: "显示启动器、当前整合包、版本和游玩时间", tog_min: "启动后最小化", tog_min_d: "释放资源并在退出后恢复窗口", tog_close: "启动后关闭", tog_close_d: "启动 Minecraft 后完全关闭启动器", tog_anim: "流畅动画", tog_anim_d: "在低配电脑上关闭以提升速度", java_path_lbl: "java.exe 路径 (留空 = 自动)", java_path_ph: "自动 (从 PATH 查找)", btn_find_java: "查找 Java", jvm_lbl: "额外 JVM 参数", jvm_g1: "G1GC (基础)", jvm_aikar: "Aikar (推荐)", jvm_zgc: "ZGC (Java 21+)", java_ram_hint: "可在主页或编辑窗口中按整合包单独设置内存 (MB)。", theme_desc: "选择 FrostiumClient 的配色主题。", theme_dark: "🌙 深色", theme_light: "☀️ 浅色", theme_sys: "💻 跟随系统", accent_desc: "用于按钮、标签页与激活元素的强调色。", ac_ice: "冰蓝", ac_mint: "薄荷", ac_violet: "紫水晶", ac_amber: "琥珀", ac_rose: "玫瑰", lang_search_ph: "搜索语言...", base_dir_lbl: "整合包与 Minecraft 文件夹", btn_open_base: "📂 启动器文件夹", btn_open_shared: "⚙️ 共享设置", btn_shortcut: "📌 桌面快捷方式", btn_clear_cache: "🧹 清理缓存", cache_hint: "仅删除临时下载文件，整合包、存档与模组不受影响。", after_launch_sub: "Minecraft 打开后启动器的操作", lm_keep: "保持打开", lm_keep_d: "窗口保持在屏幕上", lm_min: "最小化", lm_min_d: "收起到任务栏", lm_close: "关闭", lm_close_d: "完全退出程序", win_params_sub: "窗口模式或直接全屏启动", wm_win: "窗口模式", wm_win_d: "方便在窗口间切换", wm_fs: "全屏模式", wm_fs_d: "无边框沉浸体验", convenience_title: "启动与便捷", crash_title: "检测到启动错误", show_in_mods: "在模组中查看", open_log: "打开日志", install_dep: "下载", skipped_title: "部分模组下载失败", skipped_sub: "部分模组已跳过（通常被作者在 API 上限制）。请打开链接并将 .jar 放入 mods/。", open_page: "打开", cancel: "取消", delete: "删除", delete_confirm_t: "删除整合包", delete_confirm_q: "删除整合包", backup_saves_lbl: "保留存档 (saves/)", quick_pick_inst: "切换整合包", pick_inst_title: "选择要启动的整合包", refresh_skin: "刷新皮肤", quick_play_title: "⚔ 快速游玩", add_server: "+ 添加服务器", add_server_title: "添加服务器", server_name_lbl: "名称", server_addr_lbl: "地址 (IP)", license_only_lbl: "仅正版 (Microsoft)", add_btn: "添加", quick_play_empty: "添加服务器后可使用所选整合包一键加入。", license_required_msg: "此服务器需要正版 Microsoft 账号。", add_server_sub: "选择用于加入此服务器的整合包", server_inst_lbl: "启动整合包", license_only_sub: "禁止离线账号加入", offline_lbl: "离线", inst_fallback: "整合包", pick_inst_first: "请先选择一个整合包", emote_title: "动画", np_title: "新建整合包", np_sub: "选择图标、加载器、版本与内存", np_icon: "图标", np_name: "整合包名称", np_name_ph: "例如: Ice Create Modpack", np_loader: "加载器", np_mc_ver: "Minecraft 版本", np_loader_ver: "加载器版本", np_auto: "自动 (兼容)", np_snap: "显示快照", np_snap_d: "包含测试版与预发布版本", np_ram: "分配内存 (MB)", np_create: "创建整合包", pd_install: "安装", pd_translate: "🌐 翻译", pd_original: "↩ 原文", pd_translating: "⏳ 翻译中...", pd_site: "🌐 官网", pd_shots: "作者截图", pd_desc: "简介", pd_loading: "正在加载简介...", server_name_ph: "我的服务器", server_addr_ph: "play.example.com", loading_btn: "加载中...", in_game_btn: "游戏中", skins_tab: "皮肤", skins_current: "当前", skins_library: "皮肤库", skin_new_btn: "+ 新建皮肤", skin_new_title: "新建皮肤", skin_edit_title: "编辑皮肤", skin_form_sub: "设置名称、手臂模型与 PNG 文件", skin_name_lbl: "皮肤名称", skin_name_ph: "例如: 战斗皮肤", skin_model_lbl: "手臂模型", skin_file_lbl: "皮肤文件 (.png)", skin_pick_file: "选择 .png", skin_save_btn: "保存", skin_use_btn: "使用", skin_dup_btn: "复制", skin_edit_btn: "编辑", skin_keep_file: "当前文件", set_sync: "🔄 同步", sync_title: "所有整合包共享的数据", sync_sub: "选择在切换整合包时保持通用的内容", sync_opts_t: "游戏设置", sync_opts_d: "所有整合包使用相同的画面、声音和操作设置", sync_srv_t: "服务器", sync_srv_d: "多人游戏使用同一个共享服务器列表", sync_rp_t: "材质包", sync_rp_d: "所有整合包共用同一套材质包", sync_cmd_t: "命令历史", sync_cmd_d: "在聊天栏按上方向键可记住其他整合包的命令", sync_hb_t: "创造模式快捷栏", sync_hb_d: "在所有整合包之间共享保存的物品栏" },
};

const IV_I18N = {
  ru: {
    iv_mods: "Моды", iv_rp: "Ресурспаки", iv_sh: "Шейдеры", iv_worlds: "Миры", iv_shots: "Скриншоты", iv_logs: "Логи", iv_settings: "Настройки",
    iv_playtime: "Время в игре", iv_last_played: "Играли",
    iv_search_mods: "Поиск по модам...", iv_search_rp: "Поиск по ресурспакам...", iv_search_sh: "Поиск по шейдерам...",
    iv_enabled_of: "Включено {a} из {b}", iv_add_workshop: "+ Добавить из мастерской", iv_refresh: "Обновить", iv_refresh_upd: "🔄 Обновить",
    iv_worlds_cnt: "Миров: {n}", iv_shots_cnt: "Скриншотов: {n}", iv_open_saves: "📂 Открыть saves/", iv_open_shots: "🖼 Открыть screenshots/",
    iv_logs_hint: "Лог текущей / последней сессии", iv_enabled: "Включён", iv_disabled: "Отключён",
    iv_toggle_off: "Отключить", iv_toggle_on: "Включить", iv_conflict: "⚠ Конфликт / сбой", iv_deleted: "Удалено",
    iv_no_mods_t: "В этой сборке пока нет модов", iv_no_mods_d: "Установите их из мастерской или перетащите .jar файл прямо в окно лаунчера.",
    iv_no_rp_t: "Ресурспаки не добавлены", iv_no_rp_d: "Добавьте текстуры из мастерской или перетащите .zip файл в лаунчер.",
    iv_no_sh_t: "Шейдеры не добавлены", iv_no_sh_d: "Добавьте шейдеры из мастерской (Complementary, BSL, Solas и другие).",
    iv_no_worlds_t: "Миров пока нет", iv_no_worlds_d: "Создайте мир в Minecraft, и он появится здесь для быстрого бэкапа.",
    iv_settings_main: "Основное", iv_settings_sub: "Название, группа, значок и заметки. Папка и id сборки не меняются.",
    iv_offline: "Офлайн", iv_mb: "МБ", iv_kb: "КБ", iv_min: "мин", iv_hr: "ч"
  },
  uk: {
    iv_mods: "Моди", iv_rp: "Ресурспаки", iv_sh: "Шейдери", iv_worlds: "Світи", iv_shots: "Скріншоти", iv_logs: "Логи", iv_settings: "Налаштування",
    iv_playtime: "Час у грі", iv_last_played: "Грали",
    iv_search_mods: "Пошук по модах...", iv_search_rp: "Пошук по ресурспаках...", iv_search_sh: "Пошук по шейдерах...",
    iv_enabled_of: "Увімкнено {a} з {b}", iv_add_workshop: "+ Додати з майстерні", iv_refresh: "Оновити", iv_refresh_upd: "🔄 Оновити",
    iv_worlds_cnt: "Світів: {n}", iv_shots_cnt: "Скріншотів: {n}", iv_open_saves: "📂 Відкрити saves/", iv_open_shots: "🖼 Відкрити screenshots/",
    iv_logs_hint: "Лог поточної / останньої сесії", iv_enabled: "Увімкнено", iv_disabled: "Вимкнено",
    iv_toggle_off: "Вимкнути", iv_toggle_on: "Увімкнути", iv_conflict: "⚠ Конфлікт / збій", iv_deleted: "Видалено",
    iv_no_mods_t: "У цій збірці поки немає модів", iv_no_mods_d: "Встановіть їх з майстерні або перетягніть .jar файл прямо у вікно лаунчера.",
    iv_no_rp_t: "Ресурспаки не додано", iv_no_rp_d: "Додайте текстури з майстерні або перетягніть .zip файл у лаунчер.",
    iv_no_sh_t: "Шейдери не додано", iv_no_sh_d: "Додайте шейдери з майстерні (Complementary, BSL, Solas та інші).",
    iv_no_worlds_t: "Світів поки немає", iv_no_worlds_d: "Створіть світ у Minecraft, і він з'явиться тут для швидкого бекапу.",
    iv_settings_main: "Основне", iv_settings_sub: "Назва, група, значок і нотатки. Папка та id збірки не змінюються.",
    iv_offline: "Офлайн", iv_mb: "МБ", iv_kb: "КБ", iv_min: "хв", iv_hr: "год"
  },
  en: {
    iv_mods: "Mods", iv_rp: "Resource Packs", iv_sh: "Shaders", iv_worlds: "Worlds", iv_shots: "Screenshots", iv_logs: "Logs", iv_settings: "Settings",
    iv_playtime: "Playtime", iv_last_played: "Last played",
    iv_search_mods: "Search mods...", iv_search_rp: "Search resource packs...", iv_search_sh: "Search shaders...",
    iv_enabled_of: "Enabled {a} of {b}", iv_add_workshop: "+ Add from Workshop", iv_refresh: "Refresh", iv_refresh_upd: "🔄 Refresh",
    iv_worlds_cnt: "Worlds: {n}", iv_shots_cnt: "Screenshots: {n}", iv_open_saves: "📂 Open saves/", iv_open_shots: "🖼 Open screenshots/",
    iv_logs_hint: "Current / last session log", iv_enabled: "Enabled", iv_disabled: "Disabled",
    iv_toggle_off: "Disable", iv_toggle_on: "Enable", iv_conflict: "⚠ Conflict / crash", iv_deleted: "Deleted",
    iv_no_mods_t: "No mods installed yet", iv_no_mods_d: "Install mods from the workshop or drag a .jar file directly into the launcher.",
    iv_no_rp_t: "No resource packs added", iv_no_rp_d: "Add textures from the workshop or drag a .zip file into the launcher.",
    iv_no_sh_t: "No shaders added", iv_no_sh_d: "Add shaders from the workshop (Complementary, BSL, Solas, etc.).",
    iv_no_worlds_t: "No worlds yet", iv_no_worlds_d: "Create a world in Minecraft and it will appear here for quick backups.",
    iv_settings_main: "General", iv_settings_sub: "Name, group, icon and notes. Folder and instance id remain unchanged.",
    iv_offline: "Offline", iv_mb: "MB", iv_kb: "KB", iv_min: "min", iv_hr: "h"
  },
  de: {
    iv_mods: "Mods", iv_rp: "Ressourcenpakete", iv_sh: "Shader", iv_worlds: "Welten", iv_shots: "Screenshots", iv_logs: "Logs", iv_settings: "Einstellungen",
    iv_playtime: "Spielzeit", iv_last_played: "Zuletzt gespielt",
    iv_search_mods: "Mods suchen...", iv_search_rp: "Ressourcenpakete suchen...", iv_search_sh: "Shader suchen...",
    iv_enabled_of: "{a} von {b} aktiv", iv_add_workshop: "+ Aus Workshop", iv_refresh: "Aktualisieren", iv_refresh_upd: "🔄 Aktualisieren",
    iv_worlds_cnt: "Welten: {n}", iv_shots_cnt: "Screenshots: {n}", iv_open_saves: "📂 saves/ öffnen", iv_open_shots: "🖼 screenshots/ öffnen",
    iv_logs_hint: "Aktuelles / letztes Sitzungsprotokoll", iv_enabled: "Aktiv", iv_disabled: "Deaktiviert",
    iv_toggle_off: "Deaktivieren", iv_toggle_on: "Aktivieren", iv_conflict: "⚠ Konflikt / Absturz", iv_deleted: "Gelöscht",
    iv_no_mods_t: "Noch keine Mods installiert", iv_no_mods_d: "Installiere Mods aus dem Workshop oder ziehe eine .jar-Datei hierher.",
    iv_no_rp_t: "Keine Ressourcenpakete", iv_no_rp_d: "Füge Texturen aus dem Workshop hinzu oder ziehe eine .zip-Datei hierher.",
    iv_no_sh_t: "Keine Shader", iv_no_sh_d: "Füge Shader aus dem Workshop hinzu (Complementary, BSL, Solas usw.).",
    iv_no_worlds_t: "Noch keine Welten", iv_no_worlds_d: "Erstelle eine Welt in Minecraft für schnelle Backups.",
    iv_settings_main: "Allgemein", iv_settings_sub: "Name, Gruppe, Symbol und Notizen.",
    iv_offline: "Offline", iv_mb: "MB", iv_kb: "KB", iv_min: "min", iv_hr: "h"
  },
  es: {
    iv_mods: "Mods", iv_rp: "Paquetes", iv_sh: "Shaders", iv_worlds: "Mundos", iv_shots: "Capturas", iv_logs: "Registros", iv_settings: "Ajustes",
    iv_playtime: "Tiempo jugado", iv_last_played: "Última vez",
    iv_search_mods: "Buscar mods...", iv_search_rp: "Buscar paquetes...", iv_search_sh: "Buscar shaders...",
    iv_enabled_of: "Activos {a} de {b}", iv_add_workshop: "+ Añadir del catálogo", iv_refresh: "Actualizar", iv_refresh_upd: "🔄 Actualizar",
    iv_worlds_cnt: "Mundos: {n}", iv_shots_cnt: "Capturas: {n}", iv_open_saves: "📂 Abrir saves/", iv_open_shots: "🖼 Abrir screenshots/",
    iv_logs_hint: "Registro de la sesión actual / última", iv_enabled: "Activo", iv_disabled: "Desactivado",
    iv_toggle_off: "Desactivar", iv_toggle_on: "Activar", iv_conflict: "⚠ Conflicto / fallo", iv_deleted: "Eliminado",
    iv_no_mods_t: "Sin mods todavía", iv_no_mods_d: "Instala mods desde el catálogo o arrastra un .jar aquí.",
    iv_no_rp_t: "Sin paquetes de recursos", iv_no_rp_d: "Añade texturas desde el catálogo o arrastra un .zip aquí.",
    iv_no_sh_t: "Sin shaders", iv_no_sh_d: "Añade shaders desde el catálogo (Complementary, BSL, Solas, etc.).",
    iv_no_worlds_t: "Sin mundos aún", iv_no_worlds_d: "Crea un mundo en Minecraft para hacer copias rápidas.",
    iv_settings_main: "General", iv_settings_sub: "Nombre, grupo, icono y notas.",
    iv_offline: "Offline", iv_mb: "MB", iv_kb: "KB", iv_min: "min", iv_hr: "h"
  },
  fr: {
    iv_mods: "Mods", iv_rp: "Packs", iv_sh: "Shaders", iv_worlds: "Mondes", iv_shots: "Captures", iv_logs: "Journaux", iv_settings: "Paramètres",
    iv_playtime: "Temps de jeu", iv_last_played: "Dernière session",
    iv_search_mods: "Rechercher des mods...", iv_search_rp: "Rechercher des packs...", iv_search_sh: "Rechercher des shaders...",
    iv_enabled_of: "Actifs {a} sur {b}", iv_add_workshop: "+ Ajouter depuis le catalogue", iv_refresh: "Actualiser", iv_refresh_upd: "🔄 Actualiser",
    iv_worlds_cnt: "Mondes : {n}", iv_shots_cnt: "Captures : {n}", iv_open_saves: "📂 Ouvrir saves/", iv_open_shots: "🖼 Ouvrir screenshots/",
    iv_logs_hint: "Journal de la session actuelle / précédente", iv_enabled: "Activé", iv_disabled: "Désactivé",
    iv_toggle_off: "Désactiver", iv_toggle_on: "Activer", iv_conflict: "⚠ Conflit / crash", iv_deleted: "Supprimé",
    iv_no_mods_t: "Aucun mod installé", iv_no_mods_d: "Installez des mods depuis le catalogue ou glissez un .jar ici.",
    iv_no_rp_t: "Aucun pack de ressources", iv_no_rp_d: "Ajoutez des textures ou glissez un .zip ici.",
    iv_no_sh_t: "Aucun shader", iv_no_sh_d: "Ajoutez des shaders depuis le catalogue.",
    iv_no_worlds_t: "Aucun monde", iv_no_worlds_d: "Créez un monde dans Minecraft pour des sauvegardes rapides.",
    iv_settings_main: "Général", iv_settings_sub: "Nom, groupe, icône et notes.",
    iv_offline: "Hors ligne", iv_mb: "Mo", iv_kb: "Ko", iv_min: "min", iv_hr: "h"
  },
  it: {
    iv_mods: "Mod", iv_rp: "Pacchetti", iv_sh: "Shader", iv_worlds: "Mondi", iv_shots: "Screenshot", iv_logs: "Log", iv_settings: "Impostazioni",
    iv_playtime: "Tempo di gioco", iv_last_played: "Ultima partita",
    iv_search_mods: "Cerca mod...", iv_search_rp: "Cerca pacchetti...", iv_search_sh: "Cerca shader...",
    iv_enabled_of: "Attive {a} di {b}", iv_add_workshop: "+ Aggiungi dal catalogo", iv_refresh: "Aggiorna", iv_refresh_upd: "🔄 Aggiorna",
    iv_worlds_cnt: "Mondi: {n}", iv_shots_cnt: "Screenshot: {n}", iv_open_saves: "📂 Apri saves/", iv_open_shots: "🖼 Apri screenshots/",
    iv_logs_hint: "Log della sessione corrente / ultima", iv_enabled: "Attiva", iv_disabled: "Disattiva",
    iv_toggle_off: "Disattiva", iv_toggle_on: "Attiva", iv_conflict: "⚠ Conflitto / crash", iv_deleted: "Eliminato",
    iv_no_mods_t: "Nessuna mod installata", iv_no_mods_d: "Installa mod dal catalogo o trascina un file .jar qui.",
    iv_no_rp_t: "Nessun pacchetto risorse", iv_no_rp_d: "Aggiungi texture o trascina un file .zip qui.",
    iv_no_sh_t: "Nessuno shader", iv_no_sh_d: "Aggiungi shader dal catalogo.",
    iv_no_worlds_t: "Nessun mondo", iv_no_worlds_d: "Crea un mondo in Minecraft per backup rapidi.",
    iv_settings_main: "Generale", iv_settings_sub: "Nome, gruppo, icona e note.",
    iv_offline: "Offline", iv_mb: "MB", iv_kb: "KB", iv_min: "min", iv_hr: "h"
  },
  pl: {
    iv_mods: "Mody", iv_rp: "Paczki zasobów", iv_sh: "Shadery", iv_worlds: "Światy", iv_shots: "Zrzuty", iv_logs: "Logi", iv_settings: "Ustawienia",
    iv_playtime: "Czas gry", iv_last_played: "Ostatnio grano",
    iv_search_mods: "Szukaj modów...", iv_search_rp: "Szukaj paczek...", iv_search_sh: "Szukaj shaderów...",
    iv_enabled_of: "Włączono {a} z {b}", iv_add_workshop: "+ Dodaj z katalogu", iv_refresh: "Odśwież", iv_refresh_upd: "🔄 Odśwież",
    iv_worlds_cnt: "Światów: {n}", iv_shots_cnt: "Zrzutów: {n}", iv_open_saves: "📂 Otwórz saves/", iv_open_shots: "🖼 Otwórz screenshots/",
    iv_logs_hint: "Log bieżącej / ostatniej sesji", iv_enabled: "Włączony", iv_disabled: "Wyłączony",
    iv_toggle_off: "Wyłącz", iv_toggle_on: "Włącz", iv_conflict: "⚠ Konflikt / awaria", iv_deleted: "Usunięto",
    iv_no_mods_t: "Brak zainstalowanych modów", iv_no_mods_d: "Zainstaluj mody z katalogu lub przeciągnij plik .jar.",
    iv_no_rp_t: "Brak paczek zasobów", iv_no_rp_d: "Dodaj tekstury lub przeciągnij plik .zip.",
    iv_no_sh_t: "Brak shaderów", iv_no_sh_d: "Dodaj shadery z katalogu.",
    iv_no_worlds_t: "Brak światów", iv_no_worlds_d: "Utwórz świat w Minecraft, aby robić szybkie kopie.",
    iv_settings_main: "Ogólne", iv_settings_sub: "Nazwa, grupa, ikona i notatki.",
    iv_offline: "Offline", iv_mb: "MB", iv_kb: "KB", iv_min: "min", iv_hr: "godz"
  },
  pt: {
    iv_mods: "Mods", iv_rp: "Pacotes", iv_sh: "Shaders", iv_worlds: "Mundos", iv_shots: "Capturas", iv_logs: "Logs", iv_settings: "Configurações",
    iv_playtime: "Tempo de jogo", iv_last_played: "Última vez",
    iv_search_mods: "Buscar mods...", iv_search_rp: "Buscar pacotes...", iv_search_sh: "Buscar shaders...",
    iv_enabled_of: "Ativos {a} de {b}", iv_add_workshop: "+ Adicionar do catálogo", iv_refresh: "Atualizar", iv_refresh_upd: "🔄 Atualizar",
    iv_worlds_cnt: "Mundos: {n}", iv_shots_cnt: "Capturas: {n}", iv_open_saves: "📂 Abrir saves/", iv_open_shots: "🖼 Abrir screenshots/",
    iv_logs_hint: "Log da sessão atual / última", iv_enabled: "Ativado", iv_disabled: "Desativado",
    iv_toggle_off: "Desativar", iv_toggle_on: "Ativar", iv_conflict: "⚠ Conflito / falha", iv_deleted: "Excluído",
    iv_no_mods_t: "Nenhum mod instalado", iv_no_mods_d: "Instale mods do catálogo ou arraste um arquivo .jar aqui.",
    iv_no_rp_t: "Nenhum pacote de recursos", iv_no_rp_d: "Adicione texturas ou arraste um .zip aqui.",
    iv_no_sh_t: "Nenhum shader", iv_no_sh_d: "Adicione shaders do catálogo.",
    iv_no_worlds_t: "Nenhum mundo ainda", iv_no_worlds_d: "Crie um mundo no Minecraft para backups rápidos.",
    iv_settings_main: "Geral", iv_settings_sub: "Nome, grupo, ícone e notas.",
    iv_offline: "Offline", iv_mb: "MB", iv_kb: "KB", iv_min: "min", iv_hr: "h"
  },
  ja: {
    iv_mods: "MOD", iv_rp: "リソースパック", iv_sh: "シェーダー", iv_worlds: "ワールド", iv_shots: "スクショ", iv_logs: "ログ", iv_settings: "設定",
    iv_playtime: "プレイ時間", iv_last_played: "最終プレイ",
    iv_search_mods: "MODを検索...", iv_search_rp: "リソースパックを検索...", iv_search_sh: "シェーダーを検索...",
    iv_enabled_of: "{b}個中 {a}個有効", iv_add_workshop: "+ ワークショップから追加", iv_refresh: "更新", iv_refresh_upd: "🔄 更新",
    iv_worlds_cnt: "ワールド: {n}", iv_shots_cnt: "スクショ: {n}", iv_open_saves: "📂 saves/ を開く", iv_open_shots: "🖼 screenshots/ を開く",
    iv_logs_hint: "現在 / 前回のセッションログ", iv_enabled: "有効", iv_disabled: "無効",
    iv_toggle_off: "無効にする", iv_toggle_on: "有効にする", iv_conflict: "⚠ 競合 / クラッシュ", iv_deleted: "削除済み",
    iv_no_mods_t: "MODはまだありません", iv_no_mods_d: "ワークショップから追加するか .jar をドラッグしてください。",
    iv_no_rp_t: "リソースパックがありません", iv_no_rp_d: "ワークショップから追加するか .zip をドラッグしてください。",
    iv_no_sh_t: "シェーダーがありません", iv_no_sh_d: "ワークショップからシェーダーを追加してください。",
    iv_no_worlds_t: "ワールドがありません", iv_no_worlds_d: "Minecraftでワールドを作成するとここに表示されます。",
    iv_settings_main: "基本設定", iv_settings_sub: "名前・グループ・アイコン・メモ。",
    iv_offline: "オフライン", iv_mb: "MB", iv_kb: "KB", iv_min: "分", iv_hr: "時間"
  },
  zh: {
    iv_mods: "模组", iv_rp: "资源包", iv_sh: "光影", iv_worlds: "存档", iv_shots: "截图", iv_logs: "日志", iv_settings: "设置",
    iv_playtime: "游玩时间", iv_last_played: "上次游玩",
    iv_search_mods: "搜索模组...", iv_search_rp: "搜索资源包...", iv_search_sh: "搜索光影...",
    iv_enabled_of: "已启用 {a} / {b}", iv_add_workshop: "+ 从工坊添加", iv_refresh: "刷新", iv_refresh_upd: "🔄 刷新",
    iv_worlds_cnt: "存档: {n}", iv_shots_cnt: "截图: {n}", iv_open_saves: "📂 打开 saves/", iv_open_shots: "🖼 打开 screenshots/",
    iv_logs_hint: "当前 / 上次会话日志", iv_enabled: "已启用", iv_disabled: "已禁用",
    iv_toggle_off: "禁用", iv_toggle_on: "启用", iv_conflict: "⚠ 冲突 / 崩溃", iv_deleted: "已删除",
    iv_no_mods_t: "暂无模组", iv_no_mods_d: "从工坊安装或直接将 .jar 文件拖入窗口。",
    iv_no_rp_t: "暂无资源包", iv_no_rp_d: "从工坊添加或拖入 .zip 文件。",
    iv_no_sh_t: "暂无光影", iv_no_sh_d: "从工坊添加光影 (Complementary, BSL, Solas 等)。",
    iv_no_worlds_t: "暂无存档", iv_no_worlds_d: "在 Minecraft 中创建存档后将显示在此处。",
    iv_settings_main: "常规", iv_settings_sub: "名称、分组、图标和备注。",
    iv_offline: "离线", iv_mb: "MB", iv_kb: "KB", iv_min: "分钟", iv_hr: "小时"
  }
};

const EXTRA_I18N = {
  ru: {
    java_sub: "Если не знаешь, что выбрать — оставь поле пустым, лаунчер сам подберёт подходящую Java под версию игры.",
    discover_install_to: "Установка в:",
    iv_name_lbl: "Название", iv_name_ph: "Название сборки",
    iv_group_lbl: "Группа", iv_group_ph: "Без группы (напр. Выживание)",
    iv_custom_icon_btn: "🖼 Свой значок...", iv_reset_icon_btn: "Сбросить значок",
    iv_custom_banner_btn: "🌄 Свой фон...", iv_reset_banner_btn: "Сбросить фон",
    iv_notes_lbl: "Заметки", iv_notes_ph: "IP сервера, список нужных модов, команды...",
    iv_ver_loader_lbl: "Версия и загрузчик", iv_save_btn: "Сохранить настройки сборки",
    iv_delete_inst_btn: "🗑 Удалить сборку",
    ep_title: "Редактировать сборку", ep_sub: "Измените название, значок или объём памяти прямо в лаунчере",
    ep_custom_media: "Своя иконка и фон (баннер)", ep_upload_icon: "🖼 Загрузить иконку",
    ep_upload_banner: "🌄 Загрузить фон баннера", ep_reset: "Сбросить",
    acc_title: "Аккаунты", acc_tab_offline: "Офлайн-ник", acc_tab_ms: "Microsoft (лицензия)",
    acc_nick_lbl: "Никнейм для игры (без пароля)", acc_nick_ph: "Например: FrostSteve",
    acc_add_btn: "Добавить аккаунт", acc_ms_desc: "Официальный вход через браузер для лицензионного аккаунта Minecraft: Java Edition.",
    acc_ms_btn: "Войти через Microsoft",
    drop_title: "Перетащите файлы сюда", drop_sub: ".jar → установится в mods/ · .mrpack / .zip → импорт сборки",
    confirm_title: "Подтверждение", btn_ok: "Понятно", online_lbl: "онлайн", skin_fallback: "Скин"
  },
  uk: {
    java_sub: "Якщо не знаєш, що обрати — залиш поле порожнім, лаунчер сам підбере потрібну Java під версію гри.",
    discover_install_to: "Встановлення в:",
    iv_name_lbl: "Назва", iv_name_ph: "Назва збірки",
    iv_group_lbl: "Група", iv_group_ph: "Без групи (напр. Виживання)",
    iv_custom_icon_btn: "🖼 Свій значок...", iv_reset_icon_btn: "Скинути значок",
    iv_custom_banner_btn: "🌄 Свій фон...", iv_reset_banner_btn: "Скинути фон",
    iv_notes_lbl: "Нотатки", iv_notes_ph: "IP сервера, список потрібних модів, команди...",
    iv_ver_loader_lbl: "Версія та завантажувач", iv_save_btn: "Зберегти налаштування збірки",
    iv_delete_inst_btn: "🗑 Видалити збірку",
    ep_title: "Редагувати збірку", ep_sub: "Змініть назву, значок або обсяг пам'яті прямо в лаунчері",
    ep_custom_media: "Власна іконка та фон (банер)", ep_upload_icon: "🖼 Завантажити іконку",
    ep_upload_banner: "🌄 Завантажити фон банера", ep_reset: "Скинути",
    acc_title: "Акаунти", acc_tab_offline: "Офлайн-нік", acc_tab_ms: "Microsoft (ліцензія)",
    acc_nick_lbl: "Нікнейм для гри (без пароля)", acc_nick_ph: "Наприклад: FrostSteve",
    acc_add_btn: "Додати акаунт", acc_ms_desc: "Офіційний вхід через браузер для ліцензійного акаунта Minecraft: Java Edition.",
    acc_ms_btn: "Увійти через Microsoft",
    drop_title: "Перетягніть файли сюди", drop_sub: ".jar → встановиться в mods/ · .mrpack / .zip → імпорт збірки",
    confirm_title: "Підтвердження", btn_ok: "Зрозуміло", online_lbl: "онлайн", skin_fallback: "Скін"
  },
  en: {
    java_sub: "Not sure what to pick? Leave empty and the launcher will choose the right Java automatically.",
    discover_install_to: "Install to:",
    iv_name_lbl: "Name", iv_name_ph: "Instance name",
    iv_group_lbl: "Group", iv_group_ph: "No group (e.g. Survival)",
    iv_custom_icon_btn: "🖼 Custom icon...", iv_reset_icon_btn: "Reset icon",
    iv_custom_banner_btn: "🌄 Custom banner...", iv_reset_banner_btn: "Reset banner",
    iv_notes_lbl: "Notes", iv_notes_ph: "Server IP, mod list, commands...",
    iv_ver_loader_lbl: "Version & loader", iv_save_btn: "Save instance settings",
    iv_delete_inst_btn: "🗑 Delete instance",
    ep_title: "Edit instance", ep_sub: "Change name, icon, or memory directly in the launcher",
    ep_custom_media: "Custom icon & banner", ep_upload_icon: "🖼 Upload icon",
    ep_upload_banner: "🌄 Upload banner", ep_reset: "Reset",
    acc_title: "Accounts", acc_tab_offline: "Offline nick", acc_tab_ms: "Microsoft (license)",
    acc_nick_lbl: "In-game nickname (no password)", acc_nick_ph: "e.g. FrostSteve",
    acc_add_btn: "Add account", acc_ms_desc: "Official browser sign-in for a licensed Minecraft: Java Edition account.",
    acc_ms_btn: "Sign in with Microsoft",
    drop_title: "Drop files here", drop_sub: ".jar → install to mods/ · .mrpack / .zip → import instance",
    confirm_title: "Confirmation", btn_ok: "Got it", online_lbl: "online", skin_fallback: "Skin"
  },
  de: {
    java_sub: "Nicht sicher? Lass das Feld leer — der Launcher wählt automatisch die passende Java-Version.",
    discover_install_to: "Installieren in:",
    iv_name_lbl: "Name", iv_name_ph: "Instanzname",
    iv_group_lbl: "Gruppe", iv_group_ph: "Keine Gruppe (z.B. Survival)",
    iv_custom_icon_btn: "🖼 Eigenes Symbol...", iv_reset_icon_btn: "Symbol zurücksetzen",
    iv_custom_banner_btn: "🌄 Eigenes Banner...", iv_reset_banner_btn: "Banner zurücksetzen",
    iv_notes_lbl: "Notizen", iv_notes_ph: "Server-IP, Mod-Liste, Befehle...",
    iv_ver_loader_lbl: "Version & Loader", iv_save_btn: "Instanz-Einstellungen speichern",
    iv_delete_inst_btn: "🗑 Instanz löschen",
    ep_title: "Instanz bearbeiten", ep_sub: "Name, Symbol oder RAM direkt im Launcher ändern",
    ep_custom_media: "Eigenes Symbol & Banner", ep_upload_icon: "🖼 Symbol hochladen",
    ep_upload_banner: "🌄 Banner hochladen", ep_reset: "Zurücksetzen",
    acc_title: "Konten", acc_tab_offline: "Offline-Nick", acc_tab_ms: "Microsoft (Lizenz)",
    acc_nick_lbl: "Spielername (ohne Passwort)", acc_nick_ph: "z.B. FrostSteve",
    acc_add_btn: "Konto hinzufügen", acc_ms_desc: "Offizielle Browser-Anmeldung für Minecraft: Java Edition.",
    acc_ms_btn: "Mit Microsoft anmelden",
    drop_title: "Dateien hier ablegen", drop_sub: ".jar → in mods/ installieren · .mrpack / .zip → Instanz importieren",
    confirm_title: "Bestätigung", btn_ok: "Verstanden", online_lbl: "online", skin_fallback: "Skin"
  },
  es: {
    java_sub: "¿No sabes qué elegir? Déjalo vacío y el launcher elegirá la Java adecuada automáticamente.",
    discover_install_to: "Instalar en:",
    iv_name_lbl: "Nombre", iv_name_ph: "Nombre de la instancia",
    iv_group_lbl: "Grupo", iv_group_ph: "Sin grupo (ej. Supervivencia)",
    iv_custom_icon_btn: "🖼 Icono propio...", iv_reset_icon_btn: "Restablecer icono",
    iv_custom_banner_btn: "🌄 Banner propio...", iv_reset_banner_btn: "Restablecer banner",
    iv_notes_lbl: "Notas", iv_notes_ph: "IP del servidor, mods, comandos...",
    iv_ver_loader_lbl: "Versión y cargador", iv_save_btn: "Guardar ajustes de instancia",
    iv_delete_inst_btn: "🗑 Eliminar instancia",
    ep_title: "Editar instancia", ep_sub: "Cambia nombre, icono o memoria desde el launcher",
    ep_custom_media: "Icono y banner propios", ep_upload_icon: "🖼 Subir icono",
    ep_upload_banner: "🌄 Subir banner", ep_reset: "Restablecer",
    acc_title: "Cuentas", acc_tab_offline: "Nick offline", acc_tab_ms: "Microsoft (licencia)",
    acc_nick_lbl: "Apodo en el juego (sin contraseña)", acc_nick_ph: "ej. FrostSteve",
    acc_add_btn: "Añadir cuenta", acc_ms_desc: "Inicio de sesión oficial en el navegador para Minecraft: Java Edition.",
    acc_ms_btn: "Iniciar sesión con Microsoft",
    drop_title: "Suelta los archivos aquí", drop_sub: ".jar → instalar en mods/ · .mrpack / .zip → importar instancia",
    confirm_title: "Confirmación", btn_ok: "Entendido", online_lbl: "en línea", skin_fallback: "Skin"
  },
  fr: {
    java_sub: "Vous hésitez ? Laissez vide et le launcher choisira automatiquement la bonne version de Java.",
    discover_install_to: "Installer dans :",
    iv_name_lbl: "Nom", iv_name_ph: "Nom de l'instance",
    iv_group_lbl: "Groupe", iv_group_ph: "Sans groupe (ex. Survie)",
    iv_custom_icon_btn: "🖼 Icône perso...", iv_reset_icon_btn: "Réinitialiser l'icône",
    iv_custom_banner_btn: "🌄 Bannière perso...", iv_reset_banner_btn: "Réinitialiser la bannière",
    iv_notes_lbl: "Notes", iv_notes_ph: "IP du serveur, liste de mods, commandes...",
    iv_ver_loader_lbl: "Version & loader", iv_save_btn: "Enregistrer l'instance",
    iv_delete_inst_btn: "🗑 Supprimer l'instance",
    ep_title: "Modifier l'instance", ep_sub: "Changez nom, icône ou RAM directement dans le launcher",
    ep_custom_media: "Icône et bannière personnalisées", ep_upload_icon: "🖼 Importer une icône",
    ep_upload_banner: "🌄 Importer une bannière", ep_reset: "Réinitialiser",
    acc_title: "Comptes", acc_tab_offline: "Pseudo hors ligne", acc_tab_ms: "Microsoft (licence)",
    acc_nick_lbl: "Pseudo en jeu (sans mot de passe)", acc_nick_ph: "ex. FrostSteve",
    acc_add_btn: "Ajouter un compte", acc_ms_desc: "Connexion officielle via navigateur pour Minecraft: Java Edition.",
    acc_ms_btn: "Se connecter avec Microsoft",
    drop_title: "Déposez les fichiers ici", drop_sub: ".jar → installer dans mods/ · .mrpack / .zip → importer une instance",
    confirm_title: "Confirmation", btn_ok: "Compris", online_lbl: "en ligne", skin_fallback: "Skin"
  },
  it: {
    java_sub: "Non sai cosa scegliere? Lascia vuoto e il launcher sceglierà Java automaticamente.",
    discover_install_to: "Installa in:",
    iv_name_lbl: "Nome", iv_name_ph: "Nome istanza",
    iv_group_lbl: "Gruppo", iv_group_ph: "Nessun gruppo (es. Survival)",
    iv_custom_icon_btn: "🖼 Icona personalizzata...", iv_reset_icon_btn: "Ripristina icona",
    iv_custom_banner_btn: "🌄 Banner personalizzato...", iv_reset_banner_btn: "Ripristina banner",
    iv_notes_lbl: "Note", iv_notes_ph: "IP server, lista mod, comandi...",
    iv_ver_loader_lbl: "Versione e loader", iv_save_btn: "Salva impostazioni istanza",
    iv_delete_inst_btn: "🗑 Elimina istanza",
    ep_title: "Modifica istanza", ep_sub: "Cambia nome, icona o RAM direttamente nel launcher",
    ep_custom_media: "Icona e banner personalizzati", ep_upload_icon: "🖼 Carica icona",
    ep_upload_banner: "🌄 Carica banner", ep_reset: "Ripristina",
    acc_title: "Account", acc_tab_offline: "Nick offline", acc_tab_ms: "Microsoft (licenza)",
    acc_nick_lbl: "Nickname di gioco (senza password)", acc_nick_ph: "es. FrostSteve",
    acc_add_btn: "Aggiungi account", acc_ms_desc: "Accesso ufficiale via browser per Minecraft: Java Edition.",
    acc_ms_btn: "Accedi con Microsoft",
    drop_title: "Trascina qui i file", drop_sub: ".jar → installa in mods/ · .mrpack / .zip → importa istanza",
    confirm_title: "Conferma", btn_ok: "Capito", online_lbl: "online", skin_fallback: "Skin"
  },
  pl: {
    java_sub: "Nie wiesz co wybrać? Zostaw puste pole, a launcher sam dobierze odpowiednią Javę.",
    discover_install_to: "Instaluj w:",
    iv_name_lbl: "Nazwa", iv_name_ph: "Nazwa paczki",
    iv_group_lbl: "Grupa", iv_group_ph: "Bez grupy (np. Survival)",
    iv_custom_icon_btn: "🖼 Własna ikona...", iv_reset_icon_btn: "Resetuj ikonę",
    iv_custom_banner_btn: "🌄 Własny baner...", iv_reset_banner_btn: "Resetuj baner",
    iv_notes_lbl: "Notatki", iv_notes_ph: "IP serwera, lista modów, komendy...",
    iv_ver_loader_lbl: "Wersja i loader", iv_save_btn: "Zapisz ustawienia paczki",
    iv_delete_inst_btn: "🗑 Usuń paczkę",
    ep_title: "Edytuj paczkę", ep_sub: "Zmień nazwę, ikonę lub RAM bezpośrednio w launcherze",
    ep_custom_media: "Własna ikona i baner", ep_upload_icon: "🖼 Wgraj ikonę",
    ep_upload_banner: "🌄 Wgraj baner", ep_reset: "Resetuj",
    acc_title: "Konta", acc_tab_offline: "Nick offline", acc_tab_ms: "Microsoft (licencja)",
    acc_nick_lbl: "Nick w grze (bez hasła)", acc_nick_ph: "np. FrostSteve",
    acc_add_btn: "Dodaj konto", acc_ms_desc: "Oficjalne logowanie w przeglądarce dla Minecraft: Java Edition.",
    acc_ms_btn: "Zaloguj przez Microsoft",
    drop_title: "Przeciągnij pliki tutaj", drop_sub: ".jar → instalacja w mods/ · .mrpack / .zip → import paczki",
    confirm_title: "Potwierdzenie", btn_ok: "Rozumiem", online_lbl: "online", skin_fallback: "Skin"
  },
  pt: {
    java_sub: "Não sabe qual escolher? Deixe em branco e o launcher escolherá o Java ideal automaticamente.",
    discover_install_to: "Instalar em:",
    iv_name_lbl: "Nome", iv_name_ph: "Nome da instância",
    iv_group_lbl: "Grupo", iv_group_ph: "Sem grupo (ex. Sobrevivência)",
    iv_custom_icon_btn: "🖼 Ícone próprio...", iv_reset_icon_btn: "Redefinir ícone",
    iv_custom_banner_btn: "🌄 Banner próprio...", iv_reset_banner_btn: "Redefinir banner",
    iv_notes_lbl: "Notas", iv_notes_ph: "IP do servidor, mods, comandos...",
    iv_ver_loader_lbl: "Versão e loader", iv_save_btn: "Salvar configurações da instância",
    iv_delete_inst_btn: "🗑 Excluir instância",
    ep_title: "Editar instância", ep_sub: "Altere nome, ícone ou memória diretamente no launcher",
    ep_custom_media: "Ícone e banner personalizados", ep_upload_icon: "🖼 Enviar ícone",
    ep_upload_banner: "🌄 Enviar banner", ep_reset: "Redefinir",
    acc_title: "Contas", acc_tab_offline: "Nick offline", acc_tab_ms: "Microsoft (licença)",
    acc_nick_lbl: "Apelido no jogo (sem senha)", acc_nick_ph: "ex. FrostSteve",
    acc_add_btn: "Adicionar conta", acc_ms_desc: "Login oficial pelo navegador para Minecraft: Java Edition.",
    acc_ms_btn: "Entrar com Microsoft",
    drop_title: "Solte os arquivos aqui", drop_sub: ".jar → instalar em mods/ · .mrpack / .zip → importar instância",
    confirm_title: "Confirmação", btn_ok: "Entendi", online_lbl: "online", skin_fallback: "Skin"
  },
  ja: {
    java_sub: "迷ったら空欄のままにしてください。ゲームバージョンに合った Java を自動選択します。",
    discover_install_to: "インストール先:",
    iv_name_lbl: "名前", iv_name_ph: "インスタンス名",
    iv_group_lbl: "グループ", iv_group_ph: "グループなし (例: サバイバル)",
    iv_custom_icon_btn: "🖼 カスタムアイコン...", iv_reset_icon_btn: "アイコンを戻す",
    iv_custom_banner_btn: "🌄 カスタム背景...", iv_reset_banner_btn: "背景を戻す",
    iv_notes_lbl: "メモ", iv_notes_ph: "サーバーIP・MOD一覧・コマンドなど...",
    iv_ver_loader_lbl: "バージョン・ローダー", iv_save_btn: "インスタンス設定を保存",
    iv_delete_inst_btn: "🗑 インスタンスを削除",
    ep_title: "インスタンス編集", ep_sub: "名前・アイコン・メモリをランチャー内で変更",
    ep_custom_media: "カスタムアイコンとバナー", ep_upload_icon: "🖼 アイコンをアップロード",
    ep_upload_banner: "🌄 バナーをアップロード", ep_reset: "リセット",
    acc_title: "アカウント", acc_tab_offline: "オフライン名", acc_tab_ms: "Microsoft (正規版)",
    acc_nick_lbl: "ゲーム内ニックネーム (パスワード不要)", acc_nick_ph: "例: FrostSteve",
    acc_add_btn: "アカウントを追加", acc_ms_desc: "正規 Minecraft: Java Edition アカウントのブラウザログイン。",
    acc_ms_btn: "Microsoft でサインイン",
    drop_title: "ここにファイルをドロップ", drop_sub: ".jar → mods/ に導入 · .mrpack / .zip → インスタンス読込",
    confirm_title: "確認", btn_ok: "了解", online_lbl: "オンライン", skin_fallback: "スキン"
  },
  zh: {
    java_sub: "不确定选哪个？留空即可，启动器会自动匹配适合该游戏版本的 Java。",
    discover_install_to: "安装到:",
    iv_name_lbl: "名称", iv_name_ph: "整合包名称",
    iv_group_lbl: "分组", iv_group_ph: "无分组 (例如: 生存)",
    iv_custom_icon_btn: "🖼 自定义图标...", iv_reset_icon_btn: "重置图标",
    iv_custom_banner_btn: "🌄 自定义背景...", iv_reset_banner_btn: "重置背景",
    iv_notes_lbl: "备注", iv_notes_ph: "服务器IP、模组列表、指令等...",
    iv_ver_loader_lbl: "版本与加载器", iv_save_btn: "保存整合包设置",
    iv_delete_inst_btn: "🗑 删除整合包",
    ep_title: "编辑整合包", ep_sub: "直接在启动器中修改名称、图标或内存",
    ep_custom_media: "自定义图标与横幅", ep_upload_icon: "🖼 上传图标",
    ep_upload_banner: "🌄 上传横幅", ep_reset: "重置",
    acc_title: "账号", acc_tab_offline: "离线昵称", acc_tab_ms: "Microsoft (正版)",
    acc_nick_lbl: "游戏昵称 (无需密码)", acc_nick_ph: "例如: FrostSteve",
    acc_add_btn: "添加账号", acc_ms_desc: "通过浏览器官方登录正版 Minecraft: Java Edition 账号。",
    acc_ms_btn: "使用 Microsoft 登录",
    drop_title: "将文件拖放到此处", drop_sub: ".jar → 安装到 mods/ · .mrpack / .zip → 导入整合包",
    confirm_title: "确认", btn_ok: "知道了", online_lbl: "在线", skin_fallback: "皮肤"
  }
};
Object.keys(EXTRA_I18N).forEach((code) => {
  I18N[code] = { ...(I18N[code] || {}), ...EXTRA_I18N[code] };
});

I18N["de-CH"] = { ...I18N.de, lm_close: "Schliessen", tog_close: "Launcher nach Start schliessen", tog_close_d: "Schliesst das Fenster nach dem Start von Minecraft" };
IV_I18N["de-CH"] = { ...IV_I18N.de, iv_settings_sub: "Name, Gruppe, Symbol und Notizen." };

I18N["es-419"] = { ...I18N.es, settings_title: "Configuración", q_settings: "⚙ Configuración", btn_open_mods: "Abrir mods/", btn_clear_cache: "🧹 Limpiar caché", add_server: "+ Agregar servidor", add_server_title: "Agregar servidor", add_btn: "Agregar", np_create: "Crear instancia", skin_pick_file: "Elegir .png" };
IV_I18N["es-419"] = { ...IV_I18N.es, iv_settings: "Configuración" };

I18N["pt-PT"] = { ...I18N.pt, settings_title: "Definições", q_settings: "⚙ Definições", save_settings: "Guardar", autosave_saved: "Guardado ✓", skin_save_btn: "Guardar", btn_clear_cache: "🧹 Limpar cache", np_name_ph: "ex. Ice Create Modpack", skin_file_lbl: "Ficheiro de skin (.png)", skin_keep_file: "Ficheiro atual", iv_save_btn: "Guardar definições" };
IV_I18N["pt-PT"] = { ...IV_I18N.pt, iv_settings: "Definições" };

I18N["zh-TW"] = {
  ...I18N.zh,
  play: "開始遊戲", edit: "✏️ 編輯", new_inst: "+ 新增整合包", imp_btn: "📥 匯入", exp_btn: "📤 匯出", upd_btn: "🔄 更新模組", dup_btn: "📋 複製", ready: "準備就緒",
  set_game: "🎮 遊戲", set_java: "☕ Java 與記憶體", set_appearance: "🎨 外觀", set_language: "🌐 語言", set_data: "📁 資料夾與資料",
  save_settings: "儲存設定", ram_title: "分配記憶體", console_title: "診斷與日誌", console_ready: "FrostiumClient v1.0 已就緒...",
  settings_title: "設定", settings_desc: "管理遊戲、Java、Discord 與啟動器資料", your_instances: "你的整合包",
  ram_and_actions: "記憶體與快捷操作", btn_open_inst: "📂 開啟整合包", btn_folder: "📁 資料夾", quick_launch: "▶ 快速啟動",
  quick_actions_title: "快捷操作", after_launch_title: "啟動遊戲後", q_mods: "📦 模組", q_rp: "🎨 資源包", q_sh: "✨ 光影",
  q_installed: "🧩 已安裝", q_diag: "🛠 診斷", q_settings: "⚙ 設定", discover_title: "探索內容",
  opt_mod: "模組", opt_shader: "光影", opt_rp: "資源包", opt_modpack: "整合包", btn_search: "搜尋", btn_refresh: "重新整理", btn_clear: "清除",
  mods_title: "已安裝模組", worlds_title: "存檔與截圖", lang_title: "介面語言", lang_desc: "選擇選單與按鈕的主要語言。",
  theme_title: "主題", accent_title: "強調色", win_params_title: "Minecraft 視窗", java_title: "Java 與 JVM", data_title: "資料夾與維護",
  autosave_on: "自動儲存已開啟", autosave_saved: "已儲存 ✓", sort_dl: "下載量", sort_rel: "相關性", sort_upd: "最近更新", sort_new: "最新發布",
  search_ph: "搜尋 (Sodium, JEI, Create, Iris...)", btn_check_upd: "🔄 檢查更新", btn_refresh_list: "重新整理清單", btn_open_mods: "開啟 mods/",
  worlds_panel: "存檔 (saves)", shots_panel: "截圖", console_desc: "顯示啟動進度並協助排查導致當機的模組", btn_analyze: "🩺 查找當機原因",
  win_w: "視窗寬度", win_h: "視窗高度", sync_now: "🔄 立即同步", sync_from_active: "📤 從目前整合包複製",
  tog_share: "共用 Minecraft 設定", tog_share_d: "在所有整合包間同步 options.txt 與伺服器清單",
  tog_autoupd: "啟動時自動更新模組", tog_autoupd_d: "啟動前在 Modrinth 檢查 SHA-1 更新",
  tog_fs: "全螢幕模式", tog_fs_d: "以全螢幕模式啟動 Minecraft",
  tog_console: "啟動時開啟日誌", tog_console_d: "自動切換到主控台分頁",
  tog_discord: "Discord Rich Presence", tog_discord_d: "顯示啟動器、目前整合包、版本與遊玩時間",
  tog_min: "啟動後最小化", tog_min_d: "釋放資源並在結束後還原視窗",
  tog_close: "啟動後關閉", tog_close_d: "啟動 Minecraft 後完全關閉啟動器",
  tog_anim: "流暢動畫", tog_anim_d: "在低配電腦上關閉以提升速度",
  java_path_lbl: "java.exe 路徑 (留空 = 自動)", java_path_ph: "自動 (從 PATH 尋找)", btn_find_java: "尋找 Java",
  jvm_lbl: "額外 JVM 參數", jvm_g1: "G1GC (基礎)", jvm_aikar: "Aikar (推薦)", jvm_zgc: "ZGC (Java 21+)",
  java_ram_hint: "可在首頁或編輯視窗中依整合包單獨設定記憶體 (MB)。",
  theme_desc: "選擇 FrostiumClient 的配色主題。", theme_dark: "🌙 深色", theme_light: "☀️ 淺色", theme_sys: "💻 跟隨系統",
  accent_desc: "用於按鈕、分頁與選取項目的強調色。", ac_ice: "冰藍", ac_mint: "薄荷", ac_violet: "紫水晶", ac_amber: "琥珀", ac_rose: "玫瑰",
  lang_search_ph: "搜尋語言...", base_dir_lbl: "整合包與 Minecraft 資料夾", btn_open_base: "📂 啟動器資料夾",
  btn_open_shared: "⚙️ 共用設定", btn_shortcut: "📌 桌面捷徑", btn_clear_cache: "🧹 清理快取",
  cache_hint: "僅刪除暫存下載檔案，整合包、存檔與模組不受影響。",
  after_launch_sub: "Minecraft 開啟後啟動器的操作", lm_keep: "保持開啟", lm_keep_d: "視窗保持在螢幕上",
  lm_min: "最小化", lm_min_d: "收起到工作列", lm_close: "關閉", lm_close_d: "完全結束程式",
  win_params_sub: "視窗模式或直接全螢幕啟動", wm_win: "視窗模式", wm_win_d: "方便在視窗間切換",
  wm_fs: "全螢幕模式", wm_fs_d: "無邊框沉浸體驗", convenience_title: "啟動與便捷",
  crash_title: "偵測到啟動錯誤", show_in_mods: "在模組中檢視", open_log: "開啟日誌", install_dep: "下載",
  skipped_title: "部分模組下載失敗", skipped_sub: "部分模組已略過（通常被作者在 API 上限制）。請開啟連結並將 .jar 放入 mods/。",
  open_page: "開啟", cancel: "取消", delete: "刪除", delete_confirm_t: "刪除整合包", delete_confirm_q: "刪除整合包",
  backup_saves_lbl: "保留存檔 (saves/)", quick_pick_inst: "切換整合包", pick_inst_title: "選擇要啟動的整合包",
  refresh_skin: "重新整理外觀", quick_play_title: "⚔ 快速遊玩", add_server: "+ 新增伺服器", add_server_title: "新增伺服器",
  server_name_lbl: "名稱", server_addr_lbl: "位址 (IP)", license_only_lbl: "僅正版 (Microsoft)", add_btn: "新增",
  quick_play_empty: "新增伺服器後可使用所選整合包一鍵加入。", license_required_msg: "此伺服器需要正版 Microsoft 帳號。",
  add_server_sub: "選擇用於加入此伺服器的整合包", server_inst_lbl: "啟動整合包", license_only_sub: "禁止離線帳號加入",
  offline_lbl: "離線", inst_fallback: "整合包", pick_inst_first: "請先選擇一個整合包", emote_title: "動畫",
  np_title: "新增整合包", np_sub: "選擇圖示、載入器、版本與記憶體", np_icon: "圖示", np_name: "整合包名稱",
  np_name_ph: "例如: Ice Create Modpack", np_loader: "載入器", np_mc_ver: "Minecraft 版本", np_loader_ver: "載入器版本",
  np_auto: "自動 (相容)", np_snap: "顯示快照", np_snap_d: "包含測試版與預先發布版本", np_ram: "分配記憶體 (MB)",
  np_create: "建立整合包", pd_install: "安裝", pd_translate: "🌐 翻譯", pd_original: "↩ 原文", pd_translating: "⏳ 翻譯中...",
  pd_site: "🌐 官網", pd_shots: "作者截圖", pd_desc: "簡介", pd_loading: "正在載入簡介...",
  server_name_ph: "我的伺服器", server_addr_ph: "play.example.com", loading_btn: "載入中...", in_game_btn: "遊戲中",
  skins_tab: "外觀", skins_current: "目前", skins_library: "外觀庫", skin_new_btn: "+ 新增外觀",
  skin_new_title: "新增外觀", skin_edit_title: "編輯外觀", skin_form_sub: "設定名稱、手臂模型與 PNG 檔案",
  skin_name_lbl: "外觀名稱", skin_name_ph: "例如: 戰鬥外觀", skin_model_lbl: "手臂模型", skin_file_lbl: "外觀檔案 (.png)",
  skin_pick_file: "選擇 .png", skin_save_btn: "儲存", skin_use_btn: "使用", skin_dup_btn: "複製", skin_edit_btn: "編輯",
  skin_keep_file: "目前檔案",
  java_sub: "不確定選哪個？留空即可，啟動器會自動匹配適合該遊戲版本的 Java。",
  discover_install_to: "安裝到:", iv_name_lbl: "名稱", iv_name_ph: "整合包名稱", iv_group_lbl: "分組",
  iv_group_ph: "無分組 (例如: 生存)", iv_custom_icon_btn: "🖼 自訂圖示...", iv_reset_icon_btn: "重設圖示",
  iv_custom_banner_btn: "🌄 自訂背景...", iv_reset_banner_btn: "重設背景", iv_notes_lbl: "備註",
  iv_notes_ph: "伺服器IP、模組清單、指令等...", iv_ver_loader_lbl: "版本與載入器", iv_save_btn: "儲存整合包設定",
  iv_delete_inst_btn: "🗑 刪除整合包", ep_title: "編輯整合包", ep_sub: "直接在啟動器中修改名稱、圖示或記憶體",
  ep_custom_media: "自訂圖示與橫幅", ep_upload_icon: "🖼 上傳圖示", ep_upload_banner: "🌄 上傳橫幅", ep_reset: "重設",
  acc_title: "帳號", acc_tab_offline: "離線暱稱", acc_tab_ms: "Microsoft (正版)",
  acc_nick_lbl: "遊戲暱稱 (無需密碼)", acc_nick_ph: "例如: FrostSteve", acc_add_btn: "新增帳號",
  acc_ms_desc: "透過瀏覽器官方登入正版 Minecraft: Java Edition 帳號。", acc_ms_btn: "使用 Microsoft 登入",
  drop_title: "將檔案拖放到此處", drop_sub: ".jar → 安裝到 mods/ · .mrpack / .zip → 匯入整合包",
  confirm_title: "確認", btn_ok: "知道了", online_lbl: "線上", skin_fallback: "外觀"
};
IV_I18N["zh-TW"] = {
  ...IV_I18N.zh,
  iv_mods: "模組", iv_rp: "資源包", iv_sh: "光影", iv_worlds: "存檔", iv_shots: "截圖", iv_logs: "日誌", iv_settings: "設定",
  iv_playtime: "遊玩時間", iv_last_played: "上次遊玩",
  iv_search_mods: "搜尋模組...", iv_search_rp: "搜尋資源包...", iv_search_sh: "搜尋光影...",
  iv_enabled_of: "已啟用 {a} / {b}", iv_add_workshop: "+ 從工坊新增", iv_refresh: "重新整理", iv_refresh_upd: "🔄 更新",
  iv_worlds_cnt: "存檔：{n}", iv_shots_cnt: "截圖：{n}", iv_open_saves: "📂 開啟 saves/", iv_open_shots: "🖼 開啟 screenshots/",
  iv_logs_hint: "目前 / 上次工作階段日誌", iv_enabled: "已啟用", iv_disabled: "已停用",
  iv_toggle_off: "停用", iv_toggle_on: "啟用", iv_conflict: "⚠ 衝突 / 錯誤", iv_deleted: "已刪除",
  iv_no_mods_t: "暫無模組", iv_no_mods_d: "從工坊安裝或直接將 .jar 檔案拖入視窗。",
  iv_no_rp_t: "暫無資源包", iv_no_rp_d: "從工坊新增或拖入 .zip 檔案。",
  iv_no_sh_t: "暫無光影", iv_no_sh_d: "從工坊新增光影 (Complementary, BSL, Solas 等)。",
  iv_no_worlds_t: "暫無存檔", iv_no_worlds_d: "在 Minecraft 中建立存檔後將顯示在此處。",
  iv_settings_main: "一般", iv_settings_sub: "名稱、分組、圖示與備註。",
  iv_offline: "離線", iv_mb: "MB", iv_kb: "KB", iv_min: "分鐘", iv_hr: "小時"
};

const EXTRA_LANG_CORE = {
  ko: {
    play: "플레이", edit: "✏️ 편집", new_inst: "+ 인스턴스", imp_btn: "📥 가져오기", exp_btn: "📤 내보내기", upd_btn: "🔄 업데이트", dup_btn: "📋 복제", ready: "준비 완료",
    set_game: "🎮 게임", set_java: "☕ Java 및 RAM", set_appearance: "🎨 외관", set_language: "🌐 언어", set_data: "📁 폴더 및 데이터",
    save_settings: "설정 저장", ram_title: "할당된 메모리", settings_title: "설정", settings_desc: "게임, Java, Discord 및 런처 데이터 관리",
    your_instances: "내 인스턴스", q_mods: "📦 모드", q_rp: "🎨 리소스 팩", q_sh: "✨ 셰이더", q_installed: "🧩 설치됨", q_diag: "🛠 진단", q_settings: "⚙ 설정",
    discover_title: "콘텐츠 탐색", opt_mod: "모드", opt_shader: "셰이더", opt_rp: "리소스 팩", opt_modpack: "모드팩", btn_search: "검색", btn_refresh: "새로고침", btn_clear: "지우기",
    mods_title: "설치된 모드", worlds_title: "월드 및 스크린샷", lang_title: "언어", lang_desc: "인터페이스 언어를 선택하세요.", lang_search_ph: "언어 검색...",
    theme_title: "테마", theme_dark: "🌙 다크", theme_light: "☀️ 라이트", theme_sys: "💻 시스템", accent_title: "강조 색상",
    console_title: "진단 및 로그", console_ready: "FrostiumClient v1.0 준비 완료...", cancel: "취소", delete: "삭제", loading_btn: "로딩 중...", in_game_btn: "게임 중",
    skins_tab: "스킨", skins_current: "현재", skins_library: "라이브러리", skin_save_btn: "저장", offline_lbl: "오프라인", online_lbl: "온라인",
    quick_play_title: "⚔ 빠른 플레이", add_server: "+ 서버 추가", add_btn: "추가", autosave_on: "자동 저장 켜짐", autosave_saved: "저장됨 ✓",
    iv: { iv_mods: "모드", iv_rp: "리소스 팩", iv_sh: "셰이더", iv_worlds: "월드", iv_shots: "스크린샷", iv_logs: "로그", iv_settings: "설정", iv_refresh: "새로고침", iv_offline: "오프라인" },
  },
  hu: {
    play: "JÁTÉK", edit: "✏️ Szerkesztés", new_inst: "+ Példány", imp_btn: "📥 Importálás", exp_btn: "📤 Exportálás", upd_btn: "🔄 Frissítés", dup_btn: "📋 Duplikálás", ready: "Kész",
    set_game: "🎮 Játék", set_java: "☕ Java és RAM", set_appearance: "🎨 Megjelenés", set_language: "🌐 Nyelv", set_data: "📁 Mappák",
    save_settings: "Mentés", ram_title: "Lefoglalt memória", settings_title: "Beállítások", settings_desc: "Játék, Java, Discord és indító adatok",
    your_instances: "Példányaid", q_mods: "📦 Modok", q_rp: "🎨 Forráscsomagok", q_sh: "✨ Shaderek", q_installed: "🧩 Telepítve", q_diag: "🛠 Diagnosztika", q_settings: "⚙ Beállítások",
    discover_title: "Felfedezés", opt_mod: "Modok", opt_shader: "Shaderek", opt_rp: "Forráscsomagok", opt_modpack: "Modcsomagok", btn_search: "Keresés", btn_refresh: "Frissítés", btn_clear: "Törlés",
    lang_title: "Nyelv", lang_desc: "Válaszd ki a felület nyelvét.", lang_search_ph: "Nyelv keresése...",
    theme_title: "Téma", theme_dark: "🌙 Sötét", theme_light: "☀️ Világos", theme_sys: "💻 Rendszer", accent_title: "Kiemelőszín",
    cancel: "Mégse", delete: "Törlés", loading_btn: "BETÖLTÉS...", in_game_btn: "JÁTÉKBAN", skins_tab: "Skinek", offline_lbl: "Offline", online_lbl: "online",
    quick_play_title: "⚔ Gyors játék", add_server: "+ Szerver hozzáadása", add_btn: "Hozzáadás", autosave_on: "Automatikus mentés aktív", autosave_saved: "Mentve ✓",
    iv: { iv_mods: "Modok", iv_rp: "Forráscsomagok", iv_sh: "Shaderek", iv_worlds: "Világok", iv_shots: "Képernyőképek", iv_logs: "Naplók", iv_settings: "Beállítások", iv_refresh: "Frissítés", iv_offline: "Offline" },
  },
  nl: {
    play: "SPELEN", edit: "✏️ Bewerken", new_inst: "+ Instantie", imp_btn: "📥 Importeren", exp_btn: "📤 Exporteren", upd_btn: "🔄 Bijwerken", dup_btn: "📋 Dupliceren", ready: "Klaar",
    set_game: "🎮 Spel", set_java: "☕ Java & RAM", set_appearance: "🎨 Uiterlijk", set_language: "🌐 Taal", set_data: "📁 Mappen",
    save_settings: "Opslaan", ram_title: "Toegewezen geheugen", settings_title: "Instellingen", settings_desc: "Spel, Java, Discord en launcher-gegevens",
    your_instances: "Jouw instanties", q_mods: "📦 Mods", q_rp: "🎨 Resourcepacks", q_sh: "✨ Shaders", q_installed: "🧩 Geïnstalleerd", q_diag: "🛠 Diagnose", q_settings: "⚙ Instellingen",
    discover_title: "Ontdekken", opt_mod: "Mods", opt_shader: "Shaders", opt_rp: "Resourcepacks", opt_modpack: "Modpacks", btn_search: "Zoeken", btn_refresh: "Vernieuwen", btn_clear: "Wissen",
    lang_title: "Taal", lang_desc: "Kies de taal van de interface.", lang_search_ph: "Taal zoeken...",
    theme_title: "Thema", theme_dark: "🌙 Donker", theme_light: "☀️ Licht", theme_sys: "💻 Systeem", accent_title: "Accentkleur",
    cancel: "Annuleren", delete: "Verwijderen", loading_btn: "LADEN...", in_game_btn: "IN SPEL", skins_tab: "Skins", offline_lbl: "Offline", online_lbl: "online",
    quick_play_title: "⚔ Snel spelen", add_server: "+ Server toevoegen", add_btn: "Toevoegen", autosave_on: "Automatisch opslaan aan", autosave_saved: "Opgeslagen ✓",
    iv: { iv_mods: "Mods", iv_rp: "Resourcepacks", iv_sh: "Shaders", iv_worlds: "Werelden", iv_shots: "Screenshots", iv_logs: "Logs", iv_settings: "Instellingen", iv_refresh: "Vernieuwen", iv_offline: "Offline" },
  },
  sv: {
    play: "SPELA", edit: "✏️ Redigera", new_inst: "+ Instans", imp_btn: "📥 Importera", exp_btn: "📤 Exportera", upd_btn: "🔄 Uppdatera", dup_btn: "📋 Duplicera", ready: "Redo",
    set_game: "🎮 Spel", set_java: "☕ Java & RAM", set_appearance: "🎨 Utseende", set_language: "🌐 Språk", set_data: "📁 Mappar",
    save_settings: "Spara", ram_title: "Tilldelat minne", settings_title: "Inställningar", settings_desc: "Spel, Java, Discord och launcher-data",
    your_instances: "Dina instanser", q_mods: "📦 Moddar", q_rp: "🎨 Resurspaket", q_sh: "✨ Shaders", q_installed: "🧩 Installerade", q_diag: "🛠 Diagnostik", q_settings: "⚙ Inställningar",
    discover_title: "Upptäck", opt_mod: "Moddar", opt_shader: "Shaders", opt_rp: "Resurspaket", opt_modpack: "Modpaket", btn_search: "Sök", btn_refresh: "Uppdatera", btn_clear: "Rensa",
    lang_title: "Språk", lang_desc: "Välj språk för gränssnittet.", lang_search_ph: "Sök språk...",
    theme_title: "Tema", theme_dark: "🌙 Mörkt", theme_light: "☀️ Ljust", theme_sys: "💻 System", accent_title: "Accentfärg",
    cancel: "Avbryt", delete: "Ta bort", loading_btn: "LADDAR...", in_game_btn: "I SPEL", skins_tab: "Skins", offline_lbl: "Offline", online_lbl: "online",
    quick_play_title: "⚔ Snabbspel", add_server: "+ Lägg till server", add_btn: "Lägg till", autosave_on: "Autospara aktivt", autosave_saved: "Sparat ✓",
    iv: { iv_mods: "Moddar", iv_rp: "Resurspaket", iv_sh: "Shaders", iv_worlds: "Världar", iv_shots: "Skärmdumpar", iv_logs: "Loggar", iv_settings: "Inställningar", iv_refresh: "Uppdatera", iv_offline: "Offline" },
  },
  tr: {
    play: "OYNA", edit: "✏️ Düzenle", new_inst: "+ Örnek", imp_btn: "📥 İçe aktar", exp_btn: "📤 Dışa aktar", upd_btn: "🔄 Güncelle", dup_btn: "📋 Çoğalt", ready: "Hazır",
    set_game: "🎮 Oyun", set_java: "☕ Java ve RAM", set_appearance: "🎨 Görünüm", set_language: "🌐 Dil", set_data: "📁 Klasörler",
    save_settings: "Kaydet", ram_title: "Ayrılan bellek", settings_title: "Ayarlar", settings_desc: "Oyun, Java, Discord ve başlatıcı verileri",
    your_instances: "Örneklerin", q_mods: "📦 Modlar", q_rp: "🎨 Kaynak paketleri", q_sh: "✨ Gölgelendiriciler", q_installed: "🧩 Yüklü", q_diag: "🛠 Tanılama", q_settings: "⚙ Ayarlar",
    discover_title: "Keşfet", opt_mod: "Modlar", opt_shader: "Gölgelendiriciler", opt_rp: "Kaynak paketleri", opt_modpack: "Mod paketleri", btn_search: "Ara", btn_refresh: "Yenile", btn_clear: "Temizle",
    lang_title: "Dil", lang_desc: "Arayüz dilini seçin.", lang_search_ph: "Dil ara...",
    theme_title: "Tema", theme_dark: "🌙 Koyu", theme_light: "☀️ Açık", theme_sys: "💻 Sistem", accent_title: "Vurgu rengi",
    cancel: "İptal", delete: "Sil", loading_btn: "YÜKLENİYOR...", in_game_btn: "OYUNDA", skins_tab: "Görünümler", offline_lbl: "Çevrimdışı", online_lbl: "çevrimiçi",
    quick_play_title: "⚔ Hızlı oyun", add_server: "+ Sunucu ekle", add_btn: "Ekle", autosave_on: "Otomatik kayıt açık", autosave_saved: "Kaydedildi ✓",
    iv: { iv_mods: "Modlar", iv_rp: "Kaynak paketleri", iv_sh: "Gölgelendiriciler", iv_worlds: "Dünyalar", iv_shots: "Ekran görüntüleri", iv_logs: "Günlükler", iv_settings: "Ayarlar", iv_refresh: "Yenile", iv_offline: "Çevrimdışı" },
  },
  vi: {
    play: "CHƠI", edit: "✏️ Sửa", new_inst: "+ Phiên bản", imp_btn: "📥 Nhập", exp_btn: "📤 Xuất", upd_btn: "🔄 Cập nhật", dup_btn: "📋 Nhân bản", ready: "Sẵn sàng",
    set_game: "🎮 Trò chơi", set_java: "☕ Java & RAM", set_appearance: "🎨 Giao diện", set_language: "🌐 Ngôn ngữ", set_data: "📁 Thư mục",
    save_settings: "Lưu", ram_title: "Bộ nhớ cấp phát", settings_title: "Cài đặt", settings_desc: "Trò chơi, Java, Discord và dữ liệu launcher",
    your_instances: "Phiên bản của bạn", q_mods: "📦 Mod", q_rp: "🎨 Gói tài nguyên", q_sh: "✨ Shader", q_installed: "🧩 Đã cài", q_diag: "🛠 Chẩn đoán", q_settings: "⚙ Cài đặt",
    discover_title: "Khám phá", opt_mod: "Mod", opt_shader: "Shader", opt_rp: "Gói tài nguyên", opt_modpack: "Gói mod", btn_search: "Tìm kiếm", btn_refresh: "Làm mới", btn_clear: "Xóa",
    lang_title: "Ngôn ngữ", lang_desc: "Chọn ngôn ngữ hiển thị.", lang_search_ph: "Tìm ngôn ngữ...",
    theme_title: "Chủ đề", theme_dark: "🌙 Tối", theme_light: "☀️ Sáng", theme_sys: "💻 Hệ thống", accent_title: "Màu nhấn",
    cancel: "Hủy", delete: "Xóa", loading_btn: "ĐANG TẢI...", in_game_btn: "ĐANG CHƠI", skins_tab: "Skin", offline_lbl: "Ngoại tuyến", online_lbl: "trực tuyến",
    quick_play_title: "⚔ Chơi nhanh", add_server: "+ Thêm máy chủ", add_btn: "Thêm", autosave_on: "Tự lưu đang bật", autosave_saved: "Đã lưu ✓",
    iv: { iv_mods: "Mod", iv_rp: "Gói tài nguyên", iv_sh: "Shader", iv_worlds: "Thế giới", iv_shots: "Ảnh chụp", iv_logs: "Nhật ký", iv_settings: "Cài đặt", iv_refresh: "Làm mới", iv_offline: "Ngoại tuyến" },
  },
  cs: {
    play: "HRÁT", edit: "✏️ Upravit", new_inst: "+ Instance", imp_btn: "📥 Import", exp_btn: "📤 Export", upd_btn: "🔄 Aktualizovat", dup_btn: "📋 Duplikovat", ready: "Připraveno",
    set_game: "🎮 Hra", set_java: "☕ Java a RAM", set_appearance: "🎨 Vzhled", set_language: "🌐 Jazyk", set_data: "📁 Složky",
    save_settings: "Uložit", ram_title: "Přidělená paměť", settings_title: "Nastavení", settings_desc: "Hra, Java, Discord a data launcheru",
    your_instances: "Vaše instance", q_mods: "📦 Módy", q_rp: "🎨 Zdrojové balíčky", q_sh: "✨ Shadery", q_installed: "🧩 Nainstalováno", q_diag: "🛠 Diagnostika", q_settings: "⚙ Nastavení",
    discover_title: "Objevovat", opt_mod: "Módy", opt_shader: "Shadery", opt_rp: "Zdrojové balíčky", opt_modpack: "Modpacky", btn_search: "Hledat", btn_refresh: "Obnovit", btn_clear: "Vymazat",
    lang_title: "Jazyk", lang_desc: "Vyberte jazyk rozhraní.", lang_search_ph: "Hledat jazyk...",
    theme_title: "Motiv", theme_dark: "🌙 Tmavý", theme_light: "☀️ Světlý", theme_sys: "💻 Systém", accent_title: "Barva zvýraznění",
    cancel: "Zrušit", delete: "Smazat", loading_btn: "NAČÍTÁNÍ...", in_game_btn: "VE HŘE", skins_tab: "Skiny", offline_lbl: "Offline", online_lbl: "online",
    quick_play_title: "⚔ Rychlá hra", add_server: "+ Přidat server", add_btn: "Přidat", autosave_on: "Automatické ukládání zapnuto", autosave_saved: "Uloženo ✓",
    iv: { iv_mods: "Módy", iv_rp: "Zdrojové balíčky", iv_sh: "Shadery", iv_worlds: "Světy", iv_shots: "Snímky obrazovky", iv_logs: "Logy", iv_settings: "Nastavení", iv_refresh: "Obnovit", iv_offline: "Offline" },
  },
  sr: {
    play: "IGRAJ", edit: "✏️ Izmeni", new_inst: "+ Instanca", imp_btn: "📥 Uvezi", exp_btn: "📤 Izvezi", upd_btn: "🔄 Ažuriraj", dup_btn: "📋 Dupliraj", ready: "Spremno",
    set_game: "🎮 Igra", set_java: "☕ Java i RAM", set_appearance: "🎨 Izgled", set_language: "🌐 Jezik", set_data: "📁 Fascikle",
    save_settings: "Sačuvaj", ram_title: "Dodeljena memorija", settings_title: "Podešavanja", settings_desc: "Igra, Java, Discord i podaci pokretača",
    your_instances: "Vaše instance", q_mods: "📦 Modovi", q_rp: "🎨 Paketi resursa", q_sh: "✨ Šejderi", q_installed: "🧩 Instalirano", q_diag: "🛠 Dijagnostika", q_settings: "⚙ Podešavanja",
    discover_title: "Otkrij", opt_mod: "Modovi", opt_shader: "Šejderi", opt_rp: "Paketi resursa", opt_modpack: "Modpakovi", btn_search: "Pretraga", btn_refresh: "Osveži", btn_clear: "Obriši",
    lang_title: "Jezik", lang_desc: "Izaberite jezik interfejsa.", lang_search_ph: "Pretraži jezik...",
    theme_title: "Tema", theme_dark: "🌙 Tamna", theme_light: "☀️ Svetla", theme_sys: "💻 Sistem", accent_title: "Boja akcenta",
    cancel: "Otkaži", delete: "Obriši", loading_btn: "UČITAVANJE...", in_game_btn: "U IGRI", skins_tab: "Skinovi", offline_lbl: "Oflajn", online_lbl: "onlajn",
    quick_play_title: "⚔ Brza igra", add_server: "+ Dodaj server", add_btn: "Dodaj", autosave_on: "Automatsko čuvanje aktivno", autosave_saved: "Sačuvano ✓",
    iv: { iv_mods: "Modovi", iv_rp: "Paketi resursa", iv_sh: "Šejderi", iv_worlds: "Svetovi", iv_shots: "Snimci ekrana", iv_logs: "Logovi", iv_settings: "Podešavanja", iv_refresh: "Osveži", iv_offline: "Oflajn" },
  },
  he: {
    play: "שחק", edit: "✏️ ערוך", new_inst: "+ פרופיל", imp_btn: "📥 ייבוא", exp_btn: "📤 ייצוא", upd_btn: "🔄 עדכון", dup_btn: "📋 שכפול", ready: "מוכן",
    set_game: "🎮 משחק", set_java: "☕ Java ו-RAM", set_appearance: "🎨 מראה", set_language: "🌐 שפה", set_data: "📁 תיקיות",
    save_settings: "שמור", ram_title: "זיכרון מוקצה", settings_title: "הגדרות", settings_desc: "ניהול משחק, Java, Discord ונתוני הלאנצ'ר",
    your_instances: "הפרופילים שלך", q_mods: "📦 מודים", q_rp: "🎨 חבילות משאבים", q_sh: "✨ שיידרים", q_installed: "🧩 מותקנים", q_diag: "🛠 אבחון", q_settings: "⚙ הגדרות",
    discover_title: "גלה תוכן", opt_mod: "מודים", opt_shader: "שיידרים", opt_rp: "חבילות משאבים", opt_modpack: "חבילות מודים", btn_search: "חיפוש", btn_refresh: "רענן", btn_clear: "נקה",
    lang_title: "שפה", lang_desc: "בחר את שפת הממשק.", lang_search_ph: "חפש שפה...",
    theme_title: "ערכת נושא", theme_dark: "🌙 כהה", theme_light: "☀️ בהיר", theme_sys: "💻 מערכת", accent_title: "צבע הדגשה",
    cancel: "ביטול", delete: "מחק", loading_btn: "טוען...", in_game_btn: "במשחק", skins_tab: "סקינים", offline_lbl: "לא מקוון", online_lbl: "מקוון",
    quick_play_title: "⚔ משחק מהיר", add_server: "+ הוסף שרת", add_btn: "הוסף", autosave_on: "שמירה אוטומטית פעילה", autosave_saved: "נשמר ✓",
    iv: { iv_mods: "מודים", iv_rp: "חבילות משאבים", iv_sh: "שיידרים", iv_worlds: "עולמות", iv_shots: "צילומי מסך", iv_logs: "יומנים", iv_settings: "הגדרות", iv_refresh: "רענן", iv_offline: "לא מקוון" },
  },
  ms: {
    play: "MAIN", edit: "✏️ Sunting", new_inst: "+ Instans", imp_btn: "📥 Import", exp_btn: "📤 Eksport", upd_btn: "🔄 Kemas kini", dup_btn: "📋 Duplikat", ready: "Sedia",
    set_game: "🎮 Permainan", set_java: "☕ Java & RAM", set_appearance: "🎨 Penampilan", set_language: "🌐 Bahasa", set_data: "📁 Folder",
    save_settings: "Simpan", ram_title: "Memori diperuntukkan", settings_title: "Tetapan", settings_desc: "Permainan, Java, Discord dan data pelancar",
    your_instances: "Instans anda", q_mods: "📦 Mod", q_rp: "🎨 Pek sumber", q_sh: "✨ Shader", q_installed: "🧩 Dipasang", q_diag: "🛠 Diagnostik", q_settings: "⚙ Tetapan",
    discover_title: "Teroka", opt_mod: "Mod", opt_shader: "Shader", opt_rp: "Pek sumber", opt_modpack: "Pek mod", btn_search: "Cari", btn_refresh: "Muat semula", btn_clear: "Kosongkan",
    lang_title: "Bahasa", lang_desc: "Pilih bahasa antara muka.", lang_search_ph: "Cari bahasa...",
    theme_title: "Tema", theme_dark: "🌙 Gelap", theme_light: "☀️ Cerah", theme_sys: "💻 Sistem", accent_title: "Warna aksen",
    cancel: "Batal", delete: "Padam", loading_btn: "MEMUATKAN...", in_game_btn: "DALAM PERMAINAN", skins_tab: "Kulit", offline_lbl: "Luar talian", online_lbl: "dalam talian",
    quick_play_title: "⚔ Main pantas", add_server: "+ Tambah pelayan", add_btn: "Tambah", autosave_on: "Auto-simpan aktif", autosave_saved: "Disimpan ✓",
    iv: { iv_mods: "Mod", iv_rp: "Pek sumber", iv_sh: "Shader", iv_worlds: "Dunia", iv_shots: "Tangkapan skrin", iv_logs: "Log", iv_settings: "Tetapan", iv_refresh: "Muat semula", iv_offline: "Luar talian" },
  },
  ro: {
    play: "JOACĂ", edit: "✏️ Editează", new_inst: "+ Instanță", imp_btn: "📥 Importă", exp_btn: "📤 Exportă", upd_btn: "🔄 Actualizează", dup_btn: "📋 Duplică", ready: "Gata",
    set_game: "🎮 Joc", set_java: "☕ Java și RAM", set_appearance: "🎨 Aspect", set_language: "🌐 Limbă", set_data: "📁 Foldere",
    save_settings: "Salvează", ram_title: "Memorie alocată", settings_title: "Setări", settings_desc: "Joc, Java, Discord și datele launcherului",
    your_instances: "Instanțele tale", q_mods: "📦 Moduri", q_rp: "🎨 Pachete resurse", q_sh: "✨ Shadere", q_installed: "🧩 Instalate", q_diag: "🛠 Diagnosticare", q_settings: "⚙ Setări",
    discover_title: "Descoperă", opt_mod: "Moduri", opt_shader: "Shadere", opt_rp: "Pachete resurse", opt_modpack: "Modpack-uri", btn_search: "Caută", btn_refresh: "Reîmprospătează", btn_clear: "Curăță",
    lang_title: "Limbă", lang_desc: "Alege limba interfeței.", lang_search_ph: "Caută limbă...",
    theme_title: "Temă", theme_dark: "🌙 Întunecat", theme_light: "☀️ Luminos", theme_sys: "💻 Sistem", accent_title: "Culoare de accent",
    cancel: "Anulează", delete: "Șterge", loading_btn: "SE ÎNCARCĂ...", in_game_btn: "ÎN JOC", skins_tab: "Skin-uri", offline_lbl: "Offline", online_lbl: "online",
    quick_play_title: "⚔ Joc rapid", add_server: "+ Adaugă server", add_btn: "Adaugă", autosave_on: "Salvare automată activă", autosave_saved: "Salvat ✓",
    iv: { iv_mods: "Moduri", iv_rp: "Pachete resurse", iv_sh: "Shadere", iv_worlds: "Lumi", iv_shots: "Capturi", iv_logs: "Jurnale", iv_settings: "Setări", iv_refresh: "Reîmprospătează", iv_offline: "Offline" },
  },
  id: {
    play: "MAIN", edit: "✏️ Edit", new_inst: "+ Instans", imp_btn: "📥 Impor", exp_btn: "📤 Ekspor", upd_btn: "🔄 Perbarui", dup_btn: "📋 Duplikat", ready: "Siap",
    set_game: "🎮 Game", set_java: "☕ Java & RAM", set_appearance: "🎨 Tampilan", set_language: "🌐 Bahasa", set_data: "📁 Folder",
    save_settings: "Simpan", ram_title: "Memori dialokasikan", settings_title: "Pengaturan", settings_desc: "Game, Java, Discord, dan data launcher",
    your_instances: "Instans kamu", q_mods: "📦 Mod", q_rp: "🎨 Paket sumber daya", q_sh: "✨ Shader", q_installed: "🧩 Terpasang", q_diag: "🛠 Diagnostik", q_settings: "⚙ Pengaturan",
    discover_title: "Jelajahi", opt_mod: "Mod", opt_shader: "Shader", opt_rp: "Paket sumber daya", opt_modpack: "Modpack", btn_search: "Cari", btn_refresh: "Segarkan", btn_clear: "Bersihkan",
    lang_title: "Bahasa", lang_desc: "Pilih bahasa antarmuka.", lang_search_ph: "Cari bahasa...",
    theme_title: "Tema", theme_dark: "🌙 Gelap", theme_light: "☀️ Terang", theme_sys: "💻 Sistem", accent_title: "Warna aksen",
    cancel: "Batal", delete: "Hapus", loading_btn: "MEMUAT...", in_game_btn: "DI DALAM GAME", skins_tab: "Skin", offline_lbl: "Offline", online_lbl: "online",
    quick_play_title: "⚔ Main cepat", add_server: "+ Tambah server", add_btn: "Tambah", autosave_on: "Simpan otomatis aktif", autosave_saved: "Tersimpan ✓",
    iv: { iv_mods: "Mod", iv_rp: "Paket sumber daya", iv_sh: "Shader", iv_worlds: "Dunia", iv_shots: "Tangkapan layar", iv_logs: "Log", iv_settings: "Pengaturan", iv_refresh: "Segarkan", iv_offline: "Offline" },
  },
  nb: {
    play: "SPILL", edit: "✏️ Rediger", new_inst: "+ Instans", imp_btn: "📥 Importer", exp_btn: "📤 Eksporter", upd_btn: "🔄 Oppdater", dup_btn: "📋 Dupliser", ready: "Klar",
    set_game: "🎮 Spill", set_java: "☕ Java og RAM", set_appearance: "🎨 Utseende", set_language: "🌐 Språk", set_data: "📁 Mapper",
    save_settings: "Lagre", ram_title: "Tildelt minne", settings_title: "Innstillinger", settings_desc: "Spill, Java, Discord og launcher-data",
    your_instances: "Dine instanser", q_mods: "📦 Modder", q_rp: "🎨 Ressurspakker", q_sh: "✨ Shadere", q_installed: "🧩 Installert", q_diag: "🛠 Diagnostikk", q_settings: "⚙ Innstillinger",
    discover_title: "Utforsk", opt_mod: "Modder", opt_shader: "Shadere", opt_rp: "Ressurspakker", opt_modpack: "Modpakker", btn_search: "Søk", btn_refresh: "Oppdater", btn_clear: "Tøm",
    lang_title: "Språk", lang_desc: "Velg språk for grensesnittet.", lang_search_ph: "Søk etter språk...",
    theme_title: "Tema", theme_dark: "🌙 Mørk", theme_light: "☀️ Lys", theme_sys: "💻 System", accent_title: "Aksentfarge",
    cancel: "Avbryt", delete: "Slett", loading_btn: "LASTER...", in_game_btn: "I SPILL", skins_tab: "Skins", offline_lbl: "Frakoblet", online_lbl: "pålogget",
    quick_play_title: "⚔ Raskt spill", add_server: "+ Legg til server", add_btn: "Legg til", autosave_on: "Autolagring på", autosave_saved: "Lagret ✓",
    iv: { iv_mods: "Modder", iv_rp: "Ressurspakker", iv_sh: "Shadere", iv_worlds: "Verdener", iv_shots: "Skjermbilder", iv_logs: "Logger", iv_settings: "Innstillinger", iv_refresh: "Oppdater", iv_offline: "Frakoblet" },
  },
  da: {
    play: "SPIL", edit: "✏️ Rediger", new_inst: "+ Instans", imp_btn: "📥 Importer", exp_btn: "📤 Eksporter", upd_btn: "🔄 Opdater", dup_btn: "📋 Dupliker", ready: "Klar",
    set_game: "🎮 Spil", set_java: "☕ Java og RAM", set_appearance: "🎨 Udseende", set_language: "🌐 Sprog", set_data: "📁 Mapper",
    save_settings: "Gem", ram_title: "Tildelt hukommelse", settings_title: "Indstillinger", settings_desc: "Spil, Java, Discord og launcher-data",
    your_instances: "Dine instanser", q_mods: "📦 Mods", q_rp: "🎨 Ressourcepakker", q_sh: "✨ Shadere", q_installed: "🧩 Installeret", q_diag: "🛠 Diagnostik", q_settings: "⚙ Indstillinger",
    discover_title: "Udforsk", opt_mod: "Mods", opt_shader: "Shadere", opt_rp: "Ressourcepakker", opt_modpack: "Modpakker", btn_search: "Søg", btn_refresh: "Opdater", btn_clear: "Ryd",
    lang_title: "Sprog", lang_desc: "Vælg sprog til brugerfladen.", lang_search_ph: "Søg efter sprog...",
    theme_title: "Tema", theme_dark: "🌙 Mørk", theme_light: "☀️ Lys", theme_sys: "💻 System", accent_title: "Accentfarve",
    cancel: "Annuller", delete: "Slet", loading_btn: "INDLÆSER...", in_game_btn: "I SPIL", skins_tab: "Skins", offline_lbl: "Offline", online_lbl: "online",
    quick_play_title: "⚔ Hurtigt spil", add_server: "+ Tilføj server", add_btn: "Tilføj", autosave_on: "Autogem aktiv", autosave_saved: "Gemt ✓",
    iv: { iv_mods: "Mods", iv_rp: "Ressourcepakker", iv_sh: "Shadere", iv_worlds: "Verdener", iv_shots: "Skærmbilleder", iv_logs: "Logs", iv_settings: "Indstillinger", iv_refresh: "Opdater", iv_offline: "Offline" },
  },
  fil: {
    play: "LARO", edit: "✏️ I-edit", new_inst: "+ Instance", imp_btn: "📥 I-import", exp_btn: "📤 I-export", upd_btn: "🔄 I-update", dup_btn: "📋 I-duplicate", ready: "Handa na",
    set_game: "🎮 Laro", set_java: "☕ Java at RAM", set_appearance: "🎨 Hitsura", set_language: "🌐 Wika", set_data: "📁 Mga Folder",
    save_settings: "I-save", ram_title: "Nakalaang memorya", settings_title: "Mga Setting", settings_desc: "Laro, Java, Discord, at data ng launcher",
    your_instances: "Mga instance mo", q_mods: "📦 Mga Mod", q_rp: "🎨 Resource pack", q_sh: "✨ Mga Shader", q_installed: "🧩 Naka-install", q_diag: "🛠 Diagnostic", q_settings: "⚙ Mga Setting",
    discover_title: "Tuklasin", opt_mod: "Mga Mod", opt_shader: "Mga Shader", opt_rp: "Resource pack", opt_modpack: "Mga Modpack", btn_search: "Hanapin", btn_refresh: "I-refresh", btn_clear: "I-clear",
    lang_title: "Wika", lang_desc: "Piliin ang wika ng interface.", lang_search_ph: "Maghanap ng wika...",
    theme_title: "Tema", theme_dark: "🌙 Madilim", theme_light: "☀️ Maliwanag", theme_sys: "💻 System", accent_title: "Kulay ng accent",
    cancel: "Kanselahin", delete: "Burahin", loading_btn: "NILO-LOAD...", in_game_btn: "NASA LARO", skins_tab: "Mga Skin", offline_lbl: "Offline", online_lbl: "online",
    quick_play_title: "⚔ Mabilisang laro", add_server: "+ Magdagdag ng server", add_btn: "Idagdag", autosave_on: "Naka-on ang auto-save", autosave_saved: "Na-save ✓",
    iv: { iv_mods: "Mga Mod", iv_rp: "Resource pack", iv_sh: "Mga Shader", iv_worlds: "Mga Mundo", iv_shots: "Screenshot", iv_logs: "Mga Log", iv_settings: "Mga Setting", iv_refresh: "I-refresh", iv_offline: "Offline" },
  },
  fi: {
    play: "PELAA", edit: "✏️ Muokkaa", new_inst: "+ Instanssi", imp_btn: "📥 Tuo", exp_btn: "📤 Vie", upd_btn: "🔄 Päivitä", dup_btn: "📋 Kopioi", ready: "Valmis",
    set_game: "🎮 Peli", set_java: "☕ Java ja RAM", set_appearance: "🎨 Ulkoasu", set_language: "🌐 Kieli", set_data: "📁 Kansiot",
    save_settings: "Tallenna", ram_title: "Varattu muisti", settings_title: "Asetukset", settings_desc: "Peli, Java, Discord ja käynnistimen tiedot",
    your_instances: "Instanssisi", q_mods: "📦 Modit", q_rp: "🎨 Resurssipaketit", q_sh: "✨ Varjostimet", q_installed: "🧩 Asennetut", q_diag: "🛠 Diagnostiikka", q_settings: "⚙ Asetukset",
    discover_title: "Löydä", opt_mod: "Modit", opt_shader: "Varjostimet", opt_rp: "Resurssipaketit", opt_modpack: "Modipaketit", btn_search: "Hae", btn_refresh: "Päivitä", btn_clear: "Tyhjennä",
    lang_title: "Kieli", lang_desc: "Valitse käyttöliittymän kieli.", lang_search_ph: "Etsi kieltä...",
    theme_title: "Teema", theme_dark: "🌙 Tumma", theme_light: "☀️ Vaalea", theme_sys: "💻 Järjestelmä", accent_title: "Korostusväri",
    cancel: "Peruuta", delete: "Poista", loading_btn: "LADATAAN...", in_game_btn: "PELISSÄ", skins_tab: "Skinit", offline_lbl: "Offline", online_lbl: "online",
    quick_play_title: "⚔ Pikapeli", add_server: "+ Lisää palvelin", add_btn: "Lisää", autosave_on: "Automaattitallennus päällä", autosave_saved: "Tallennettu ✓",
    iv: { iv_mods: "Modit", iv_rp: "Resurssipaketit", iv_sh: "Varjostimet", iv_worlds: "Maailmat", iv_shots: "Kuvakaappaukset", iv_logs: "Lokit", iv_settings: "Asetukset", iv_refresh: "Päivitä", iv_offline: "Offline" },
  },
  th: {
    play: "เล่น", edit: "✏️ แก้ไข", new_inst: "+ อินสแตนซ์", imp_btn: "📥 นำเข้า", exp_btn: "📤 ส่งออก", upd_btn: "🔄 อัปเดต", dup_btn: "📋 ทำสำเนา", ready: "พร้อมใช้งาน",
    set_game: "🎮 เกม", set_java: "☕ Java และ RAM", set_appearance: "🎨 รูปลักษณ์", set_language: "🌐 ภาษา", set_data: "📁 โฟลเดอร์",
    save_settings: "บันทึก", ram_title: "หน่วยความจำที่จัดสรร", settings_title: "การตั้งค่า", settings_desc: "จัดการเกม Java Discord และข้อมูลตัวเปิด",
    your_instances: "อินสแตนซ์ของคุณ", q_mods: "📦 มอด", q_rp: "🎨 รีซอร์ซแพ็ก", q_sh: "✨ เชดเดอร์", q_installed: "🧩 ที่ติดตั้งแล้ว", q_diag: "🛠 วินิจฉัย", q_settings: "⚙ การตั้งค่า",
    discover_title: "ค้นพบเนื้อหา", opt_mod: "มอด", opt_shader: "เชดเดอร์", opt_rp: "รีซอร์ซแพ็ก", opt_modpack: "มอดแพ็ก", btn_search: "ค้นหา", btn_refresh: "รีเฟรช", btn_clear: "ล้าง",
    lang_title: "ภาษา", lang_desc: "เลือกภาษาของส่วนติดต่อผู้ใช้", lang_search_ph: "ค้นหาภาษา...",
    theme_title: "ธีม", theme_dark: "🌙 มืด", theme_light: "☀️ สว่าง", theme_sys: "💻 ระบบ", accent_title: "สีเน้น",
    cancel: "ยกเลิก", delete: "ลบ", loading_btn: "กำลังโหลด...", in_game_btn: "กำลังเล่น", skins_tab: "สกิน", offline_lbl: "ออฟไลน์", online_lbl: "ออนไลน์",
    quick_play_title: "⚔ เล่นด่วน", add_server: "+ เพิ่มเซิร์ฟเวอร์", add_btn: "เพิ่ม", autosave_on: "บันทึกอัตโนมัติเปิดอยู่", autosave_saved: "บันทึกแล้ว ✓",
    iv: { iv_mods: "มอด", iv_rp: "รีซอร์ซแพ็ก", iv_sh: "เชดเดอร์", iv_worlds: "โลก", iv_shots: "ภาพหน้าจอ", iv_logs: "บันทึก", iv_settings: "การตั้งค่า", iv_refresh: "รีเฟรช", iv_offline: "ออฟไลน์" },
  },
};
Object.keys(EXTRA_LANG_CORE).forEach((code) => {
  const { iv, ...rest } = EXTRA_LANG_CORE[code];
  I18N[code] = { ...(I18N[code] || {}), ...rest };
  if (iv) IV_I18N[code] = { ...(IV_I18N[code] || {}), ...iv };
});

const EXTRA_LANG_EXT = {
  ko: {
    after_launch_title: "실행 후 동작", lm_keep: "열어 두기", lm_min: "최소화", lm_close: "닫기",
    win_params_title: "Minecraft 창", wm_win: "창 모드", wm_fs: "전체 화면", win_w: "너비", win_h: "높이",
    java_title: "Java 및 JVM", btn_find_java: "Java 찾기", data_title: "폴더 및 데이터",
    btn_open_base: "📂 런처 폴더", btn_open_shared: "⚙️ 공유 설정", btn_shortcut: "📌 바탕 화면 바로가기", btn_clear_cache: "🧹 캐시 지우기",
    np_title: "새 인스턴스", np_name: "이름", np_loader: "로더", np_mc_ver: "Minecraft 버전", np_ram: "메모리 (MB)", np_create: "만들기",
    ep_title: "인스턴스 편집", acc_title: "계정", acc_tab_offline: "오프라인 닉네임", acc_tab_ms: "Microsoft (정품)",
    acc_add_btn: "계정 추가", acc_ms_btn: "Microsoft로 로그인", confirm_title: "확인", btn_ok: "확인",
    drop_title: "여기에 파일 놓기", skin_new_btn: "+ 새 스킨", skin_model_lbl: "팔 모델",
    btn_analyze: "🩺 충돌 원인 찾기", btn_check_upd: "🔄 업데이트 확인", btn_open_mods: "mods/ 열기",
    sort_dl: "다운로드", sort_rel: "관련성", sort_upd: "업데이트순", sort_new: "최신순",
    pd_install: "설치", pd_translate: "🌐 번역", pd_original: "↩ 원문", pd_site: "🌐 사이트", pd_desc: "설명",
    iv: { iv_add_workshop: "+ 워크샵에서 추가", iv_playtime: "플레이 시간", iv_last_played: "최근 플레이", iv_enabled: "활성화됨", iv_disabled: "비활성화됨", iv_deleted: "삭제됨" },
  },
  hu: {
    after_launch_title: "Indítás után", lm_keep: "Nyitva hagyás", lm_min: "Kis méret", lm_close: "Bezárás",
    win_params_title: "Minecraft ablak", wm_win: "Ablakos", wm_fs: "Teljes képernyő", win_w: "Szélesség", win_h: "Magasság",
    java_title: "Java és JVM", btn_find_java: "Java keresése", data_title: "Mappák és adatok",
    btn_open_base: "📂 Indító mappa", btn_open_shared: "⚙️ Közös beállítások", btn_shortcut: "📌 Asztali parancsikon", btn_clear_cache: "🧹 Gyorsítótár törlése",
    np_title: "Új példány", np_name: "Név", np_loader: "Betöltő", np_mc_ver: "Minecraft verzió", np_ram: "Memória (MB)", np_create: "Létrehozás",
    ep_title: "Példány szerkesztése", acc_title: "Fiókok", acc_tab_offline: "Offline név", acc_tab_ms: "Microsoft (eredeti)",
    acc_add_btn: "Fiók hozzáadása", acc_ms_btn: "Bejelentkezés Microsofttal", confirm_title: "Megerősítés", btn_ok: "Rendben",
    drop_title: "Húzd ide a fájlokat", skin_new_btn: "+ Új skin", skin_model_lbl: "Kar modell",
    btn_analyze: "🩺 Hiba okának keresése", btn_check_upd: "🔄 Frissítések ellenőrzése", btn_open_mods: "mods/ megnyitása",
    sort_dl: "Letöltések", sort_rel: "Relevancia", sort_upd: "Frissítve", sort_new: "Legújabb",
    pd_install: "Telepítés", pd_translate: "🌐 Fordítás", pd_original: "↩ Eredeti", pd_site: "🌐 Weboldal", pd_desc: "Leírás",
    iv: { iv_add_workshop: "+ Hozzáadás a műhelyből", iv_playtime: "Játékidő", iv_last_played: "Utoljára játszva", iv_enabled: "Engedélyezve", iv_disabled: "Letiltva", iv_deleted: "Törölve" },
  },
  nl: {
    after_launch_title: "Na het starten", lm_keep: "Open laten", lm_min: "Minimaliseren", lm_close: "Sluiten",
    win_params_title: "Minecraft-venster", wm_win: "Venster", wm_fs: "Volledig scherm", win_w: "Breedte", win_h: "Hoogte",
    java_title: "Java & JVM", btn_find_java: "Java zoeken", data_title: "Mappen & gegevens",
    btn_open_base: "📂 Launcher-map", btn_open_shared: "⚙️ Gedeelde instellingen", btn_shortcut: "📌 Bureaubladsnelkoppeling", btn_clear_cache: "🧹 Cache legen",
    np_title: "Nieuwe instantie", np_name: "Naam", np_loader: "Loader", np_mc_ver: "Minecraft-versie", np_ram: "Geheugen (MB)", np_create: "Aanmaken",
    ep_title: "Instantie bewerken", acc_title: "Accounts", acc_tab_offline: "Offline naam", acc_tab_ms: "Microsoft (licentie)",
    acc_add_btn: "Account toevoegen", acc_ms_btn: "Inloggen met Microsoft", confirm_title: "Bevestiging", btn_ok: "Begrepen",
    drop_title: "Sleep bestanden hierheen", skin_new_btn: "+ Nieuwe skin", skin_model_lbl: "Armmodel",
    btn_analyze: "🩺 Crashoorzaak zoeken", btn_check_upd: "🔄 Updates controleren", btn_open_mods: "mods/ openen",
    sort_dl: "Downloads", sort_rel: "Relevantie", sort_upd: "Bijgewerkt", sort_new: "Nieuwste",
    pd_install: "Installeren", pd_translate: "🌐 Vertalen", pd_original: "↩ Origineel", pd_site: "🌐 Website", pd_desc: "Beschrijving",
    iv: { iv_add_workshop: "+ Toevoegen uit workshop", iv_playtime: "Speeltijd", iv_last_played: "Laatst gespeeld", iv_enabled: "Ingeschakeld", iv_disabled: "Uitgeschakeld", iv_deleted: "Verwijderd" },
  },
  sv: {
    after_launch_title: "Efter start", lm_keep: "Lämna öppen", lm_min: "Minimera", lm_close: "Stäng",
    win_params_title: "Minecraft-fönster", wm_win: "Fönster", wm_fs: "Helskärm", win_w: "Bredd", win_h: "Höjd",
    java_title: "Java & JVM", btn_find_java: "Hitta Java", data_title: "Mappar & data",
    btn_open_base: "📂 Launcher-mapp", btn_open_shared: "⚙️ Delade inställningar", btn_shortcut: "📌 Skrivbordsgenväg", btn_clear_cache: "🧹 Rensa cache",
    np_title: "Ny instans", np_name: "Namn", np_loader: "Laddare", np_mc_ver: "Minecraft-version", np_ram: "Minne (MB)", np_create: "Skapa",
    ep_title: "Redigera instans", acc_title: "Konton", acc_tab_offline: "Offline-namn", acc_tab_ms: "Microsoft (licens)",
    acc_add_btn: "Lägg till konto", acc_ms_btn: "Logga in med Microsoft", confirm_title: "Bekräftelse", btn_ok: "Uppfattat",
    drop_title: "Släpp filer här", skin_new_btn: "+ Nytt skin", skin_model_lbl: "Armmodell",
    btn_analyze: "🩺 Hitta kraschorsak", btn_check_upd: "🔄 Sök uppdateringar", btn_open_mods: "Öppna mods/",
    sort_dl: "Nedladdningar", sort_rel: "Relevans", sort_upd: "Uppdaterad", sort_new: "Senaste",
    pd_install: "Installera", pd_translate: "🌐 Översätt", pd_original: "↩ Original", pd_site: "🌐 Webbplats", pd_desc: "Beskrivning",
    iv: { iv_add_workshop: "+ Lägg till från workshop", iv_playtime: "Speltid", iv_last_played: "Senast spelad", iv_enabled: "Aktiverad", iv_disabled: "Inaktiverad", iv_deleted: "Borttagen" },
  },
  tr: {
    after_launch_title: "Başlatmadan sonra", lm_keep: "Açık bırak", lm_min: "Küçült", lm_close: "Kapat",
    win_params_title: "Minecraft penceresi", wm_win: "Pencereli", wm_fs: "Tam ekran", win_w: "Genişlik", win_h: "Yükseklik",
    java_title: "Java ve JVM", btn_find_java: "Java bul", data_title: "Klasörler ve veriler",
    btn_open_base: "📂 Başlatıcı klasörü", btn_open_shared: "⚙️ Paylaşılan ayarlar", btn_shortcut: "📌 Masaüstü kısayolu", btn_clear_cache: "🧹 Önbelleği temizle",
    np_title: "Yeni örnek", np_name: "Ad", np_loader: "Yükleyici", np_mc_ver: "Minecraft sürümü", np_ram: "Bellek (MB)", np_create: "Oluştur",
    ep_title: "Örneği düzenle", acc_title: "Hesaplar", acc_tab_offline: "Çevrimdışı ad", acc_tab_ms: "Microsoft (lisanslı)",
    acc_add_btn: "Hesap ekle", acc_ms_btn: "Microsoft ile giriş yap", confirm_title: "Onay", btn_ok: "Tamam",
    drop_title: "Dosyaları buraya bırakın", skin_new_btn: "+ Yeni görünüm", skin_model_lbl: "Kol modeli",
    btn_analyze: "🩺 Çökme nedenini bul", btn_check_upd: "🔄 Güncellemeleri kontrol et", btn_open_mods: "mods/ aç",
    sort_dl: "İndirmeler", sort_rel: "İlgililik", sort_upd: "Güncellendi", sort_new: "En yeni",
    pd_install: "Kur", pd_translate: "🌐 Çevir", pd_original: "↩ Orijinal", pd_site: "🌐 Site", pd_desc: "Açıklama",
    iv: { iv_add_workshop: "+ Atölyeden ekle", iv_playtime: "Oynama süresi", iv_last_played: "Son oynanma", iv_enabled: "Etkin", iv_disabled: "Devre dışı", iv_deleted: "Silindi" },
  },
  vi: {
    after_launch_title: "Sau khi khởi chạy", lm_keep: "Giữ mở", lm_min: "Thu nhỏ", lm_close: "Đóng",
    win_params_title: "Cửa sổ Minecraft", wm_win: "Cửa sổ", wm_fs: "Toàn màn hình", win_w: "Chiều rộng", win_h: "Chiều cao",
    java_title: "Java & JVM", btn_find_java: "Tìm Java", data_title: "Thư mục & dữ liệu",
    btn_open_base: "📂 Thư mục launcher", btn_open_shared: "⚙️ Cài đặt chung", btn_shortcut: "📌 Lối tắt màn hình", btn_clear_cache: "🧹 Xóa bộ nhớ đệm",
    np_title: "Phiên bản mới", np_name: "Tên", np_loader: "Trình tải", np_mc_ver: "Phiên bản Minecraft", np_ram: "Bộ nhớ (MB)", np_create: "Tạo",
    ep_title: "Sửa phiên bản", acc_title: "Tài khoản", acc_tab_offline: "Tên ngoại tuyến", acc_tab_ms: "Microsoft (bản quyền)",
    acc_add_btn: "Thêm tài khoản", acc_ms_btn: "Đăng nhập Microsoft", confirm_title: "Xác nhận", btn_ok: "Đã hiểu",
    drop_title: "Thả tệp vào đây", skin_new_btn: "+ Skin mới", skin_model_lbl: "Kiểu tay",
    btn_analyze: "🩺 Tìm nguyên nhân lỗi", btn_check_upd: "🔄 Kiểm tra cập nhật", btn_open_mods: "Mở mods/",
    sort_dl: "Lượt tải", sort_rel: "Liên quan", sort_upd: "Mới cập nhật", sort_new: "Mới nhất",
    pd_install: "Cài đặt", pd_translate: "🌐 Dịch", pd_original: "↩ Bản gốc", pd_site: "🌐 Trang web", pd_desc: "Mô tả",
    iv: { iv_add_workshop: "+ Thêm từ kho", iv_playtime: "Thời gian chơi", iv_last_played: "Chơi gần đây", iv_enabled: "Đang bật", iv_disabled: "Đang tắt", iv_deleted: "Đã xóa" },
  },
  cs: {
    after_launch_title: "Po spuštění", lm_keep: "Nechat otevřené", lm_min: "Minimalizovat", lm_close: "Zavřít",
    win_params_title: "Okno Minecraft", wm_win: "V okně", wm_fs: "Celá obrazovka", win_w: "Šířka", win_h: "Výška",
    java_title: "Java a JVM", btn_find_java: "Najít Javu", data_title: "Složky a data",
    btn_open_base: "📂 Složka launcheru", btn_open_shared: "⚙️ Sdílené nastavení", btn_shortcut: "📌 Zástupce na ploše", btn_clear_cache: "🧹 Vymazat mezipaměť",
    np_title: "Nová instance", np_name: "Název", np_loader: "Loader", np_mc_ver: "Verze Minecraft", np_ram: "Paměť (MB)", np_create: "Vytvořit",
    ep_title: "Upravit instanci", acc_title: "Účty", acc_tab_offline: "Offline jméno", acc_tab_ms: "Microsoft (licence)",
    acc_add_btn: "Přidat účet", acc_ms_btn: "Přihlásit se přes Microsoft", confirm_title: "Potvrzení", btn_ok: "Rozumím",
    drop_title: "Přetáhněte soubory sem", skin_new_btn: "+ Nový skin", skin_model_lbl: "Model rukou",
    btn_analyze: "🩺 Najít příčinu pádu", btn_check_upd: "🔄 Zkontrolovat aktualizace", btn_open_mods: "Otevřít mods/",
    sort_dl: "Stažení", sort_rel: "Relevance", sort_upd: "Aktualizováno", sort_new: "Nejnovější",
    pd_install: "Instalovat", pd_translate: "🌐 Přeložit", pd_original: "↩ Originál", pd_site: "🌐 Web", pd_desc: "Popis",
    iv: { iv_add_workshop: "+ Přidat z dílny", iv_playtime: "Čas ve hře", iv_last_played: "Naposledy hráno", iv_enabled: "Zapnuto", iv_disabled: "Vypnuto", iv_deleted: "Smazáno" },
  },
  sr: {
    after_launch_title: "Posle pokretanja", lm_keep: "Ostavi otvoreno", lm_min: "Minimizuj", lm_close: "Zatvori",
    win_params_title: "Minecraft prozor", wm_win: "U prozoru", wm_fs: "Ceo ekran", win_w: "Širina", win_h: "Visina",
    java_title: "Java i JVM", btn_find_java: "Pronađi Javu", data_title: "Fascikle i podaci",
    btn_open_base: "📂 Fascikla pokretača", btn_open_shared: "⚙️ Zajednička podešavanja", btn_shortcut: "📌 Prečica na radnoj površini", btn_clear_cache: "🧹 Očisti keš",
    np_title: "Nova instanca", np_name: "Naziv", np_loader: "Loader", np_mc_ver: "Minecraft verzija", np_ram: "Memorija (MB)", np_create: "Kreiraj",
    ep_title: "Izmeni instancu", acc_title: "Nalozi", acc_tab_offline: "Oflajn ime", acc_tab_ms: "Microsoft (licenca)",
    acc_add_btn: "Dodaj nalog", acc_ms_btn: "Prijava preko Microsoft-a", confirm_title: "Potvrda", btn_ok: "Razumem",
    drop_title: "Prevucite datoteke ovde", skin_new_btn: "+ Novi skin", skin_model_lbl: "Model ruku",
    btn_analyze: "🩺 Pronađi uzrok pada", btn_check_upd: "🔄 Proveri ažuriranja", btn_open_mods: "Otvori mods/",
    sort_dl: "Preuzimanja", sort_rel: "Relevantnost", sort_upd: "Ažurirano", sort_new: "Najnovije",
    pd_install: "Instaliraj", pd_translate: "🌐 Prevedi", pd_original: "↩ Original", pd_site: "🌐 Sajt", pd_desc: "Opis",
    iv: { iv_add_workshop: "+ Dodaj iz radionice", iv_playtime: "Vreme u igri", iv_last_played: "Poslednji put", iv_enabled: "Uključeno", iv_disabled: "Isključeno", iv_deleted: "Obrisano" },
  },
  he: {
    after_launch_title: "לאחר ההפעלה", lm_keep: "השאר פתוח", lm_min: "מזער", lm_close: "סגור",
    win_params_title: "חלון Minecraft", wm_win: "בחלון", wm_fs: "מסך מלא", win_w: "רוחב", win_h: "גובה",
    java_title: "Java ו-JVM", btn_find_java: "מצא Java", data_title: "תיקיות ונתונים",
    btn_open_base: "📂 תיקיית הלאנצ'ר", btn_open_shared: "⚙️ הגדרות משותפות", btn_shortcut: "📌 קיצור דרך לשולחן העבודה", btn_clear_cache: "🧹 נקה מטמון",
    np_title: "פרופיל חדש", np_name: "שם", np_loader: "טוען", np_mc_ver: "גרסת Minecraft", np_ram: "זיכרון (MB)", np_create: "צור",
    ep_title: "עריכת פרופיל", acc_title: "חשבונות", acc_tab_offline: "שם לא מקוון", acc_tab_ms: "Microsoft (מקורי)",
    acc_add_btn: "הוסף חשבון", acc_ms_btn: "התחבר עם Microsoft", confirm_title: "אישור", btn_ok: "הבנתי",
    drop_title: "גרור קבצים לכאן", skin_new_btn: "+ סקין חדש", skin_model_lbl: "דגם זרועות",
    btn_analyze: "🩺 מצא סיבת קריסה", btn_check_upd: "🔄 בדוק עדכונים", btn_open_mods: "פתח mods/",
    sort_dl: "הורדות", sort_rel: "רלוונטיות", sort_upd: "עודכן", sort_new: "חדש ביותר",
    pd_install: "התקן", pd_translate: "🌐 תרגם", pd_original: "↩ מקור", pd_site: "🌐 אתר", pd_desc: "תיאור",
    iv: { iv_add_workshop: "+ הוסף מהסדנה", iv_playtime: "זמן משחק", iv_last_played: "שוחק לאחרונה", iv_enabled: "פעיל", iv_disabled: "מושבת", iv_deleted: "נמחק" },
  },
  ms: {
    after_launch_title: "Selepas dilancarkan", lm_keep: "Biarkan terbuka", lm_min: "Minimumkan", lm_close: "Tutup",
    win_params_title: "Tetingkap Minecraft", wm_win: "Tetingkap", wm_fs: "Skrin penuh", win_w: "Lebar", win_h: "Tinggi",
    java_title: "Java & JVM", btn_find_java: "Cari Java", data_title: "Folder & data",
    btn_open_base: "📂 Folder pelancar", btn_open_shared: "⚙️ Tetapan dikongsi", btn_shortcut: "📌 Pintasan desktop", btn_clear_cache: "🧹 Kosongkan cache",
    np_title: "Instans baharu", np_name: "Nama", np_loader: "Pemuat", np_mc_ver: "Versi Minecraft", np_ram: "Memori (MB)", np_create: "Cipta",
    ep_title: "Sunting instans", acc_title: "Akaun", acc_tab_offline: "Nama luar talian", acc_tab_ms: "Microsoft (lesen)",
    acc_add_btn: "Tambah akaun", acc_ms_btn: "Log masuk dengan Microsoft", confirm_title: "Pengesahan", btn_ok: "Faham",
    drop_title: "Letakkan fail di sini", skin_new_btn: "+ Kulit baharu", skin_model_lbl: "Model lengan",
    btn_analyze: "🩺 Cari punca ralat", btn_check_upd: "🔄 Semak kemas kini", btn_open_mods: "Buka mods/",
    sort_dl: "Muat turun", sort_rel: "Berkaitan", sort_upd: "Dikemas kini", sort_new: "Terbaharu",
    pd_install: "Pasang", pd_translate: "🌐 Terjemah", pd_original: "↩ Asal", pd_site: "🌐 Laman web", pd_desc: "Penerangan",
    iv: { iv_add_workshop: "+ Tambah dari bengkel", iv_playtime: "Masa bermain", iv_last_played: "Terakhir dimain", iv_enabled: "Diaktifkan", iv_disabled: "Dilumpuhkan", iv_deleted: "Dipadam" },
  },
  ro: {
    after_launch_title: "După lansare", lm_keep: "Lasă deschis", lm_min: "Minimizează", lm_close: "Închide",
    win_params_title: "Fereastră Minecraft", wm_win: "În fereastră", wm_fs: "Ecran complet", win_w: "Lățime", win_h: "Înălțime",
    java_title: "Java și JVM", btn_find_java: "Găsește Java", data_title: "Foldere și date",
    btn_open_base: "📂 Folder launcher", btn_open_shared: "⚙️ Setări partajate", btn_shortcut: "📌 Scurtătură desktop", btn_clear_cache: "🧹 Golește cache-ul",
    np_title: "Instanță nouă", np_name: "Nume", np_loader: "Loader", np_mc_ver: "Versiune Minecraft", np_ram: "Memorie (MB)", np_create: "Creează",
    ep_title: "Editează instanța", acc_title: "Conturi", acc_tab_offline: "Nume offline", acc_tab_ms: "Microsoft (licență)",
    acc_add_btn: "Adaugă cont", acc_ms_btn: "Conectare cu Microsoft", confirm_title: "Confirmare", btn_ok: "Am înțeles",
    drop_title: "Trage fișierele aici", skin_new_btn: "+ Skin nou", skin_model_lbl: "Model brațe",
    btn_analyze: "🩺 Găsește cauza erorii", btn_check_upd: "🔄 Verifică actualizări", btn_open_mods: "Deschide mods/",
    sort_dl: "Descărcări", sort_rel: "Relevanță", sort_upd: "Actualizat", sort_new: "Cele mai noi",
    pd_install: "Instalează", pd_translate: "🌐 Tradu", pd_original: "↩ Original", pd_site: "🌐 Site", pd_desc: "Descriere",
    iv: { iv_add_workshop: "+ Adaugă din atelier", iv_playtime: "Timp jucat", iv_last_played: "Ultima dată", iv_enabled: "Activat", iv_disabled: "Dezactivat", iv_deleted: "Șters" },
  },
  id: {
    after_launch_title: "Setelah diluncurkan", lm_keep: "Biarkan terbuka", lm_min: "Minimalkan", lm_close: "Tutup",
    win_params_title: "Jendela Minecraft", wm_win: "Berjendela", wm_fs: "Layar penuh", win_w: "Lebar", win_h: "Tinggi",
    java_title: "Java & JVM", btn_find_java: "Cari Java", data_title: "Folder & data",
    btn_open_base: "📂 Folder launcher", btn_open_shared: "⚙️ Pengaturan bersama", btn_shortcut: "📌 Pintasan desktop", btn_clear_cache: "🧹 Bersihkan cache",
    np_title: "Instans baru", np_name: "Nama", np_loader: "Loader", np_mc_ver: "Versi Minecraft", np_ram: "Memori (MB)", np_create: "Buat",
    ep_title: "Edit instans", acc_title: "Akun", acc_tab_offline: "Nama offline", acc_tab_ms: "Microsoft (resmi)",
    acc_add_btn: "Tambah akun", acc_ms_btn: "Masuk dengan Microsoft", confirm_title: "Konfirmasi", btn_ok: "Mengerti",
    drop_title: "Letakkan file di sini", skin_new_btn: "+ Skin baru", skin_model_lbl: "Model lengan",
    btn_analyze: "🩺 Cari penyebab crash", btn_check_upd: "🔄 Cek pembaruan", btn_open_mods: "Buka mods/",
    sort_dl: "Unduhan", sort_rel: "Relevansi", sort_upd: "Diperbarui", sort_new: "Terbaru",
    pd_install: "Pasang", pd_translate: "🌐 Terjemahkan", pd_original: "↩ Asli", pd_site: "🌐 Situs", pd_desc: "Deskripsi",
    iv: { iv_add_workshop: "+ Tambah dari bengkel", iv_playtime: "Waktu main", iv_last_played: "Terakhir dimainkan", iv_enabled: "Aktif", iv_disabled: "Nonaktif", iv_deleted: "Dihapus" },
  },
  nb: {
    after_launch_title: "Etter oppstart", lm_keep: "Hold åpen", lm_min: "Minimer", lm_close: "Lukk",
    win_params_title: "Minecraft-vindu", wm_win: "Vindu", wm_fs: "Fullskjerm", win_w: "Bredde", win_h: "Høyde",
    java_title: "Java og JVM", btn_find_java: "Finn Java", data_title: "Mapper og data",
    btn_open_base: "📂 Launcher-mappe", btn_open_shared: "⚙️ Delte innstillinger", btn_shortcut: "📌 Skrivebordssnarvei", btn_clear_cache: "🧹 Tøm buffer",
    np_title: "Ny instans", np_name: "Navn", np_loader: "Laster", np_mc_ver: "Minecraft-versjon", np_ram: "Minne (MB)", np_create: "Opprett",
    ep_title: "Rediger instans", acc_title: "Kontoer", acc_tab_offline: "Frakoblet navn", acc_tab_ms: "Microsoft (lisens)",
    acc_add_btn: "Legg til konto", acc_ms_btn: "Logg inn med Microsoft", confirm_title: "Bekreftelse", btn_ok: "Forstått",
    drop_title: "Slipp filer her", skin_new_btn: "+ Nytt skin", skin_model_lbl: "Armmodell",
    btn_analyze: "🩺 Finn krasjårsak", btn_check_upd: "🔄 Se etter oppdateringer", btn_open_mods: "Åpne mods/",
    sort_dl: "Nedlastinger", sort_rel: "Relevans", sort_upd: "Oppdatert", sort_new: "Nyeste",
    pd_install: "Installer", pd_translate: "🌐 Oversett", pd_original: "↩ Original", pd_site: "🌐 Nettside", pd_desc: "Beskrivelse",
    iv: { iv_add_workshop: "+ Legg til fra verksted", iv_playtime: "Spilletid", iv_last_played: "Sist spilt", iv_enabled: "Aktivert", iv_disabled: "Deaktivert", iv_deleted: "Slettet" },
  },
  da: {
    after_launch_title: "Efter start", lm_keep: "Hold åben", lm_min: "Minimer", lm_close: "Luk",
    win_params_title: "Minecraft-vindue", wm_win: "Vindue", wm_fs: "Fuld skærm", win_w: "Bredde", win_h: "Højde",
    java_title: "Java og JVM", btn_find_java: "Find Java", data_title: "Mapper og data",
    btn_open_base: "📂 Launcher-mappe", btn_open_shared: "⚙️ Delte indstillinger", btn_shortcut: "📌 Skrivebordsgenvej", btn_clear_cache: "🧹 Ryd cache",
    np_title: "Ny instans", np_name: "Navn", np_loader: "Loader", np_mc_ver: "Minecraft-version", np_ram: "Hukommelse (MB)", np_create: "Opret",
    ep_title: "Rediger instans", acc_title: "Konti", acc_tab_offline: "Offline navn", acc_tab_ms: "Microsoft (licens)",
    acc_add_btn: "Tilføj konto", acc_ms_btn: "Log ind med Microsoft", confirm_title: "Bekræftelse", btn_ok: "Forstået",
    drop_title: "Slip filer her", skin_new_btn: "+ Nyt skin", skin_model_lbl: "Armmodel",
    btn_analyze: "🩺 Find årsag til nedbrud", btn_check_upd: "🔄 Tjek opdateringer", btn_open_mods: "Åbn mods/",
    sort_dl: "Downloads", sort_rel: "Relevans", sort_upd: "Opdateret", sort_new: "Nyeste",
    pd_install: "Installer", pd_translate: "🌐 Oversæt", pd_original: "↩ Original", pd_site: "🌐 Websted", pd_desc: "Beskrivelse",
    iv: { iv_add_workshop: "+ Tilføj fra værksted", iv_playtime: "Spilletid", iv_last_played: "Sidst spillet", iv_enabled: "Aktiveret", iv_disabled: "Deaktiveret", iv_deleted: "Slettet" },
  },
  fil: {
    after_launch_title: "Pagkatapos ilunsad", lm_keep: "Panatilihing bukas", lm_min: "I-minimize", lm_close: "Isara",
    win_params_title: "Window ng Minecraft", wm_win: "Naka-window", wm_fs: "Full screen", win_w: "Lapad", win_h: "Taas",
    java_title: "Java at JVM", btn_find_java: "Hanapin ang Java", data_title: "Mga folder at data",
    btn_open_base: "📂 Folder ng launcher", btn_open_shared: "⚙️ Shared settings", btn_shortcut: "📌 Desktop shortcut", btn_clear_cache: "🧹 I-clear ang cache",
    np_title: "Bagong instance", np_name: "Pangalan", np_loader: "Loader", np_mc_ver: "Bersyon ng Minecraft", np_ram: "Memorya (MB)", np_create: "Gumawa",
    ep_title: "I-edit ang instance", acc_title: "Mga Account", acc_tab_offline: "Offline na pangalan", acc_tab_ms: "Microsoft (lisensyado)",
    acc_add_btn: "Magdagdag ng account", acc_ms_btn: "Mag-sign in sa Microsoft", confirm_title: "Kumpirmasyon", btn_ok: "Nakuha",
    drop_title: "I-drop ang mga file dito", skin_new_btn: "+ Bagong skin", skin_model_lbl: "Modelo ng braso",
    btn_analyze: "🩺 Hanapin ang dahilan ng crash", btn_check_upd: "🔄 Suriin ang mga update", btn_open_mods: "Buksan ang mods/",
    sort_dl: "Mga Download", sort_rel: "Kaugnayan", sort_upd: "Na-update", sort_new: "Pinakabago",
    pd_install: "I-install", pd_translate: "🌐 Isalin", pd_original: "↩ Orihinal", pd_site: "🌐 Site", pd_desc: "Paglalarawan",
    iv: { iv_add_workshop: "+ Idagdag mula sa workshop", iv_playtime: "Oras ng laro", iv_last_played: "Huling nilaro", iv_enabled: "Naka-enable", iv_disabled: "Naka-disable", iv_deleted: "Nabura" },
  },
  fi: {
    after_launch_title: "Käynnistyksen jälkeen", lm_keep: "Jätä auki", lm_min: "Pienennä", lm_close: "Sulje",
    win_params_title: "Minecraft-ikkuna", wm_win: "Ikkunassa", wm_fs: "Koko näyttö", win_w: "Leveys", win_h: "Korkeus",
    java_title: "Java ja JVM", btn_find_java: "Etsi Java", data_title: "Kansiot ja tiedot",
    btn_open_base: "📂 Käynnistimen kansio", btn_open_shared: "⚙️ Jaetut asetukset", btn_shortcut: "📌 Työpöydän pikakuvake", btn_clear_cache: "🧹 Tyhjennä välimuisti",
    np_title: "Uusi instanssi", np_name: "Nimi", np_loader: "Lataaja", np_mc_ver: "Minecraft-versio", np_ram: "Muisti (MB)", np_create: "Luo",
    ep_title: "Muokkaa instanssia", acc_title: "Tilit", acc_tab_offline: "Offline-nimi", acc_tab_ms: "Microsoft (lisenssi)",
    acc_add_btn: "Lisää tili", acc_ms_btn: "Kirjaudu Microsoftilla", confirm_title: "Vahvistus", btn_ok: "Selvä",
    drop_title: "Pudota tiedostot tähän", skin_new_btn: "+ Uusi skini", skin_model_lbl: "Käsivarsimalli",
    btn_analyze: "🩺 Etsi kaatumisen syy", btn_check_upd: "🔄 Tarkista päivitykset", btn_open_mods: "Avaa mods/",
    sort_dl: "Lataukset", sort_rel: "Osuvuus", sort_upd: "Päivitetty", sort_new: "Uusimmat",
    pd_install: "Asenna", pd_translate: "🌐 Käännä", pd_original: "↩ Alkuperäinen", pd_site: "🌐 Sivusto", pd_desc: "Kuvaus",
    iv: { iv_add_workshop: "+ Lisää työpajasta", iv_playtime: "Peliaika", iv_last_played: "Viimeksi pelattu", iv_enabled: "Käytössä", iv_disabled: "Pois käytöstä", iv_deleted: "Poistettu" },
  },
  th: {
    after_launch_title: "หลังเปิดเกม", lm_keep: "เปิดค้างไว้", lm_min: "ย่อหน้าต่าง", lm_close: "ปิด",
    win_params_title: "หน้าต่าง Minecraft", wm_win: "หน้าต่าง", wm_fs: "เต็มหน้าจอ", win_w: "ความกว้าง", win_h: "ความสูง",
    java_title: "Java และ JVM", btn_find_java: "ค้นหา Java", data_title: "โฟลเดอร์และข้อมูล",
    btn_open_base: "📂 โฟลเดอร์ตัวเปิด", btn_open_shared: "⚙️ การตั้งค่าร่วม", btn_shortcut: "📌 ทางลัดบนเดสก์ท็อป", btn_clear_cache: "🧹 ล้างแคช",
    np_title: "อินสแตนซ์ใหม่", np_name: "ชื่อ", np_loader: "ตัวโหลด", np_mc_ver: "เวอร์ชัน Minecraft", np_ram: "หน่วยความจำ (MB)", np_create: "สร้าง",
    ep_title: "แก้ไขอินสแตนซ์", acc_title: "บัญชี", acc_tab_offline: "ชื่อออฟไลน์", acc_tab_ms: "Microsoft (ลิขสิทธิ์)",
    acc_add_btn: "เพิ่มบัญชี", acc_ms_btn: "เข้าสู่ระบบด้วย Microsoft", confirm_title: "ยืนยัน", btn_ok: "ตกลง",
    drop_title: "วางไฟล์ที่นี่", skin_new_btn: "+ สกินใหม่", skin_model_lbl: "โมเดลแขน",
    btn_analyze: "🩺 หาสาเหตุการแครช", btn_check_upd: "🔄 ตรวจสอบอัปเดต", btn_open_mods: "เปิด mods/",
    sort_dl: "ดาวน์โหลด", sort_rel: "ความเกี่ยวข้อง", sort_upd: "อัปเดตล่าสุด", sort_new: "ใหม่สุด",
    pd_install: "ติดตั้ง", pd_translate: "🌐 แปล", pd_original: "↩ ต้นฉบับ", pd_site: "🌐 เว็บไซต์", pd_desc: "คำอธิบาย",
    iv: { iv_add_workshop: "+ เพิ่มจากเวิร์กชอป", iv_playtime: "เวลาเล่น", iv_last_played: "เล่นล่าสุด", iv_enabled: "เปิดใช้งาน", iv_disabled: "ปิดใช้งาน", iv_deleted: "ลบแล้ว" },
  },
};
Object.keys(EXTRA_LANG_EXT).forEach((code) => {
  const { iv, ...rest } = EXTRA_LANG_EXT[code];
  I18N[code] = { ...(I18N[code] || {}), ...rest };
  if (iv) IV_I18N[code] = { ...(IV_I18N[code] || {}), ...iv };
});

function _currentDict() {
  const code = (state && state.config && state.config.language) || "ru";
  return { ...I18N.en, ...IV_I18N.en, ...(I18N[code] || I18N.ru), ...(IV_I18N[code] || IV_I18N.ru) };
}

const TOAST_I18N = {
  ru: {
    t_err: "Ошибка", t_acc_selected: "Аккаунт: {name}", t_acc_deleted: "Аккаунт удалён", t_acc_added: "Добавлен аккаунт: {name}",
    t_inst_deleted: "Сборка удалена", t_inst_deleted_bak: "Сборка удалена (миры сохранены в backups/)",
    t_inst_created: "Создана сборка: {name}", t_inst_updated: "Сборка обновлена: {name}", t_inst_selected: "Выбрана сборка: {name}",
    t_install_to: "Установка в: {name}", t_installing_pack: "Устанавливаем модпак «{name}» ({src})...",
    t_install_err: "Ошибка установки", t_launch_err: "Ошибка запуска", t_translate_err: "Не удалось перевести описание",
    t_deleted_item: "Удалено: {name}", t_ms_ok: "✓ Лицензия подключена: {name}", t_ms_err: "Ошибка Microsoft: {err}",
    t_checking_upd: "Проверяю обновления модов...", t_upd_err: "Ошибка проверки",
    t_updated_mods: "Обновлено модов: {n}", t_mods_uptodate: "Все моды актуальны!",
    t_shortcut_ok: "Ярлык создан на Рабочем столе!", t_create_err: "Ошибка создания сборки",
    t_res_set: "Разрешение: {w}×{h}", t_jvm_saved: "Применён и сохранён пресет JVM", t_jvm_err: "Ошибка сохранения JVM",
    t_java_picked: "Путь к Java выбран", t_cache_cleared: "Кэш очищен (файлов: {n})",
    t_synced: "Настройки синхронизированы (обновлено файлов: {n})", t_synced_all: "Настройки текущей сборки применены ко всем (файлов: {n})",
    t_icon_loaded: "Своя иконка загружена (нажмите «Сохранить»)", t_icon_reset: "Своя иконка сброшена (нажмите «Сохранить»)",
    t_banner_loaded: "Свой фон загружен (нажмите «Сохранить»)", t_banner_reset: "Свой фон сброшен (нажмите «Сохранить»)",
    t_save_err: "Ошибка сохранения", t_backup_start: "Создаём бэкап «{name}»...", t_backup_ok: "Бэкап сохранён: {name}",
    t_world_deleted: "Мир удалён: {name}", t_export_start: "Экспортируем сборку в .zip...",
    t_export_ok: "Экспорт готов на Рабочем столе: {name}", t_export_err: "Ошибка экспорта",
    t_import_start: "Импортируем {name}...", t_import_ok: "Импортирована сборка: {name}", t_import_err: "Ошибка импорта",
    t_dropped_ok: "Установлен: {name} → {folder}/", t_confirm_del_world: "Удалить мир «{name}»?",
  },
  uk: {
    t_err: "Помилка", t_acc_selected: "Акаунт: {name}", t_acc_deleted: "Акаунт видалено", t_acc_added: "Додано акаунт: {name}",
    t_inst_deleted: "Збірку видалено", t_inst_deleted_bak: "Збірку видалено (світи збережено в backups/)",
    t_inst_created: "Створено збірку: {name}", t_inst_updated: "Збірку оновлено: {name}", t_inst_selected: "Обрано збірку: {name}",
    t_install_to: "Встановлення в: {name}", t_installing_pack: "Встановлюємо модпак «{name}» ({src})...",
    t_install_err: "Помилка встановлення", t_launch_err: "Помилка запуску", t_translate_err: "Не вдалося перекласти опис",
    t_deleted_item: "Видалено: {name}", t_ms_ok: "✓ Ліцензію підключено: {name}", t_ms_err: "Помилка Microsoft: {err}",
    t_checking_upd: "Перевіряю оновлення модів...", t_upd_err: "Помилка перевірки",
    t_updated_mods: "Оновлено модів: {n}", t_mods_uptodate: "Усі моди актуальні!",
    t_shortcut_ok: "Ярлик створено на Робочому столі!", t_create_err: "Помилка створення збірки",
    t_res_set: "Роздільна здатність: {w}×{h}", t_jvm_saved: "Пресет JVM застосовано та збережено", t_jvm_err: "Помилка збереження JVM",
    t_java_picked: "Шлях до Java обрано", t_cache_cleared: "Кеш очищено (файлів: {n})",
    t_synced: "Налаштування синхронізовано (оновлено файлів: {n})", t_synced_all: "Налаштування поточної збірки застосовано до всіх (файлів: {n})",
    t_icon_loaded: "Власну іконку завантажено (натисніть «Зберегти»)", t_icon_reset: "Власну іконку скинуто (натисніть «Зберегти»)",
    t_banner_loaded: "Власний фон завантажено (натисніть «Зберегти»)", t_banner_reset: "Власний фон скинуто (натисніть «Зберегти»)",
    t_save_err: "Помилка збереження", t_backup_start: "Створюємо бекап «{name}»...", t_backup_ok: "Бекап збережено: {name}",
    t_world_deleted: "Світ видалено: {name}", t_export_start: "Експортуємо збірку в .zip...",
    t_export_ok: "Експорт готовий на Робочому столі: {name}", t_export_err: "Помилка експорту",
    t_import_start: "Імпортуємо {name}...", t_import_ok: "Імпортовано збірку: {name}", t_import_err: "Помилка імпорту",
    t_dropped_ok: "Встановлено: {name} → {folder}/", t_confirm_del_world: "Видалити світ «{name}»?",
  },
  en: {
    t_err: "Error", t_acc_selected: "Account: {name}", t_acc_deleted: "Account removed", t_acc_added: "Added account: {name}",
    t_inst_deleted: "Instance deleted", t_inst_deleted_bak: "Instance deleted (worlds saved to backups/)",
    t_inst_created: "Created instance: {name}", t_inst_updated: "Instance updated: {name}", t_inst_selected: "Selected instance: {name}",
    t_install_to: "Installing to: {name}", t_installing_pack: "Installing modpack “{name}” ({src})...",
    t_install_err: "Install failed", t_launch_err: "Launch failed", t_translate_err: "Could not translate description",
    t_deleted_item: "Deleted: {name}", t_ms_ok: "✓ Microsoft connected: {name}", t_ms_err: "Microsoft error: {err}",
    t_checking_upd: "Checking mod updates...", t_upd_err: "Check failed",
    t_updated_mods: "Updated mods: {n}", t_mods_uptodate: "All mods are up to date!",
    t_shortcut_ok: "Desktop shortcut created!", t_create_err: "Failed to create instance",
    t_res_set: "Resolution: {w}×{h}", t_jvm_saved: "JVM preset applied & saved", t_jvm_err: "Failed to save JVM preset",
    t_java_picked: "Java path selected", t_cache_cleared: "Cache cleared ({n} files)",
    t_synced: "Settings synced ({n} files updated)", t_synced_all: "Applied current settings to all ({n} files)",
    t_icon_loaded: "Custom icon loaded (click Save)", t_icon_reset: "Custom icon reset (click Save)",
    t_banner_loaded: "Custom banner loaded (click Save)", t_banner_reset: "Custom banner reset (click Save)",
    t_save_err: "Save failed", t_backup_start: "Creating backup “{name}”...", t_backup_ok: "Backup saved: {name}",
    t_world_deleted: "World deleted: {name}", t_export_start: "Exporting instance to .zip...",
    t_export_ok: "Export ready on Desktop: {name}", t_export_err: "Export failed",
    t_import_start: "Importing {name}...", t_import_ok: "Imported instance: {name}", t_import_err: "Import failed",
    t_dropped_ok: "Installed: {name} → {folder}/", t_confirm_del_world: "Delete world “{name}”?",
  },
  "zh-TW": {
    t_err: "錯誤", t_acc_selected: "帳號：{name}", t_acc_deleted: "已刪除帳號", t_acc_added: "已新增帳號：{name}",
    t_inst_deleted: "已刪除整合包", t_inst_deleted_bak: "已刪除整合包（存檔已備份至 backups/）",
    t_inst_created: "已建立整合包：{name}", t_inst_updated: "已更新整合包：{name}", t_inst_selected: "已選擇整合包：{name}",
    t_install_to: "安裝至：{name}", t_installing_pack: "正在安裝整合包「{name}」({src})...",
    t_install_err: "安裝失敗", t_launch_err: "啟動失敗", t_translate_err: "無法翻譯簡介",
    t_deleted_item: "已刪除：{name}", t_ms_ok: "✓ 已連線 Microsoft：{name}", t_ms_err: "Microsoft 錯誤：{err}",
    t_checking_upd: "正在檢查模組更新...", t_upd_err: "檢查失敗",
    t_updated_mods: "已更新模組：{n}", t_mods_uptodate: "所有模組皆為最新！",
    t_shortcut_ok: "已建立桌面捷徑！", t_create_err: "建立整合包失敗",
    t_res_set: "解析度：{w}×{h}", t_jvm_saved: "已套用並儲存 JVM 預設", t_jvm_err: "儲存 JVM 失敗",
    t_java_picked: "已選擇 Java 路徑", t_cache_cleared: "已清理快取（{n} 個檔案）",
    t_synced: "已同步設定（更新 {n} 個檔案）", t_synced_all: "已將目前設定套用至全部（{n} 個檔案）",
    t_icon_loaded: "已載入自訂圖示（請按「儲存」）", t_icon_reset: "已重設圖示（請按「儲存」）",
    t_banner_loaded: "已載入自訂橫幅（請按「儲存」）", t_banner_reset: "已重設橫幅（請按「儲存」）",
    t_save_err: "儲存失敗", t_backup_start: "正在備份「{name}」...", t_backup_ok: "備份已儲存：{name}",
    t_world_deleted: "已刪除存檔：{name}", t_export_start: "正在匯出整合包為 .zip...",
    t_export_ok: "已匯出至桌面：{name}", t_export_err: "匯出失敗",
    t_import_start: "正在匯入 {name}...", t_import_ok: "已匯入整合包：{name}", t_import_err: "匯入失敗",
    t_dropped_ok: "已安裝：{name} → {folder}/", t_confirm_del_world: "確定要刪除存檔「{name}」嗎？",
  },
  zh: {
    t_err: "错误", t_acc_selected: "账号：{name}", t_acc_deleted: "已删除账号", t_acc_added: "已添加账号：{name}",
    t_inst_deleted: "已删除整合包", t_inst_deleted_bak: "已删除整合包（存档已备份至 backups/）",
    t_inst_created: "已创建整合包：{name}", t_inst_updated: "已更新整合包：{name}", t_inst_selected: "已选择整合包：{name}",
    t_install_to: "安装至：{name}", t_installing_pack: "正在安装整合包「{name}」({src})...",
    t_install_err: "安装失败", t_launch_err: "启动失败", t_translate_err: "无法翻译简介",
    t_deleted_item: "已删除：{name}", t_ms_ok: "✓ 已连接 Microsoft：{name}", t_ms_err: "Microsoft 错误：{err}",
    t_checking_upd: "正在检查模组更新...", t_upd_err: "检查失败",
    t_updated_mods: "已更新模组：{n}", t_mods_uptodate: "所有模组均为最新！",
    t_shortcut_ok: "已创建桌面快捷方式！", t_create_err: "创建整合包失败",
    t_res_set: "分辨率：{w}×{h}", t_jvm_saved: "已应用并保存 JVM 预设", t_jvm_err: "保存 JVM 失败",
    t_java_picked: "已选择 Java 路径", t_cache_cleared: "已清理缓存（{n} 个文件）",
    t_synced: "已同步设置（更新 {n} 个文件）", t_synced_all: "已将当前设置应用到全部（{n} 个文件）",
    t_icon_loaded: "已加载自定义图标（请点击「保存」）", t_icon_reset: "已重置图标（请点击「保存」）",
    t_banner_loaded: "已加载自定义横幅（请点击「保存」）", t_banner_reset: "已重置横幅（请点击「保存」）",
    t_save_err: "保存失败", t_backup_start: "正在备份「{name}」...", t_backup_ok: "备份已保存：{name}",
    t_world_deleted: "已删除存档：{name}", t_export_start: "正在导出整合包为 .zip...",
    t_export_ok: "已导出至桌面：{name}", t_export_err: "导出失败",
    t_import_start: "正在导入 {name}...", t_import_ok: "已导入整合包：{name}", t_import_err: "导入失败",
    t_dropped_ok: "已安装：{name} → {folder}/", t_confirm_del_world: "确定要删除存档「{name}」吗？",
  },
};
function _t(key, vars = null) {
  const code = (state && state.config && state.config.language) || "ru";
  const d = _currentDict();
  const td = TOAST_I18N[code] || (code === "de-CH" ? TOAST_I18N.de : code === "es-419" ? TOAST_I18N.es : code === "pt-PT" ? TOAST_I18N.pt : null) || TOAST_I18N.en;
  let s = d[key] !== undefined ? String(d[key])
    : td && td[key] !== undefined ? String(td[key])
    : TOAST_I18N.en[key] !== undefined ? String(TOAST_I18N.en[key])
    : String((I18N.en && I18N.en[key]) || (I18N.ru && I18N.ru[key]) || key);
  if (vars) {
    Object.keys(vars).forEach((k) => { s = s.replaceAll(`{${k}}`, String(vars[k])); });
  }
  return s;
}

function getLanguageCoveragePct(code) {
  if (code === "ru") return 100;
  const ruMain = Object.keys(I18N.ru);
  const ruIv = Object.keys(IV_I18N.ru);
  const total = (ruMain.length + ruIv.length) || 1;
  const dMain = I18N[code] || {};
  const dIv = IV_I18N[code] || {};
  const cMain = ruMain.filter((k) => dMain[k] !== undefined && dMain[k] !== "").length;
  const cIv = ruIv.filter((k) => dIv[k] !== undefined && dIv[k] !== "").length;
  return Math.min(100, Math.round(((cMain + cIv) / total) * 100));
}

function applyLanguage(code) {
  const lang = code || "ru";
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "he" ? "rtl" : "ltr";
  const dict = { ...I18N.en, ...IV_I18N.en, ...(I18N[lang] || I18N.ru), ...(IV_I18N[lang] || IV_I18N.ru) };
  const setText = (id, text) => { const el = document.getElementById(id); if (el && text) el.textContent = text; };
  if (!state.running) {
    setText("launchBtnText", dict.play);
    setText("ivLaunchBtnText", dict.play);
  } else {
    setText("ivLaunchBtnText", dict.in_game_btn || dict.play);
  }
  setText("openNewProfileBtn", dict.new_inst);
  setText("importInstanceBtn", dict.imp_btn);
  setText("saveSettingsBtn", dict.save_settings);
  document.querySelectorAll("[data-i18n-title], [title]").forEach((el) => {
    el.removeAttribute("title");
  });
  const sInp = document.getElementById("searchInput");
  if (sInp && dict.search_ph) sInp.placeholder = dict.search_ph;
  ["consoleOutput", "ivConsoleOutput"].forEach((cid) => {
    const con = document.getElementById(cid);
    if (con && (!con.textContent.trim() || con.textContent.includes("FrostiumClient v3.5") || con.textContent.includes("FrostiumClient v4.0") || con.textContent.includes("FrostiumClient v1.0"))) {
      con.textContent = dict.console_ready;
    }
  });
  const autoBadge = document.getElementById("settingsAutoSaveBadge");
  if (autoBadge && dict.autosave_on) autoBadge.textContent = dict.autosave_on;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const k = el.dataset.i18n;
    if (dict[k]) el.textContent = dict[k];
  });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => {
    const k = el.dataset.i18nPh;
    if (dict[k]) el.placeholder = dict[k];
  });
  document.querySelectorAll(".lang-row").forEach((r) => {
    r.classList.toggle("active", r.dataset.langCode === lang);
  });
  if (typeof renderLanguageList === "function") {
    const langSearch = document.getElementById("langSearchInput");
    renderLanguageList(langSearch ? langSearch.value : "");
  }
  if (typeof renderInstanceViewHeader === "function" && state && state.activeInstance) {
    try { renderInstanceViewHeader(); renderIvMods(); renderIvRp(); renderIvSh(); } catch (_) {}
  }
  if (typeof renderAccountsList === "function") {
    try { renderAccountsList(); } catch (_) {}
  }
  if (typeof renderQuickServers === "function") {
    try { renderQuickServers(); } catch (_) {}
  }
}

function renderLanguageList(filterText = "") {
  const list = document.getElementById("languageList");
  if (!list) return;
  const q = filterText.trim().toLowerCase();
  const active = (state && state.config && state.config.language) || "ru";
  list.innerHTML = "";
  LANGUAGES.filter((l) => {
    if (!q) return true;
    const locSub = getLocalizedLangName(l.code, active).toLowerCase();
    return l.name.toLowerCase().includes(q) || locSub.includes(q) || l.sub.toLowerCase().includes(q) || l.code.includes(q);
  }).forEach((l) => {
    const pct = getLanguageCoveragePct(l.code);
    const cls = pct >= 90 ? "full" : pct >= 35 ? "mid" : "low";
    const locSub = getLocalizedLangName(l.code, active);
    const subHtml = l.code === active ? "" : `<span class="lang-sub">${locSub}</span>`;
    const row = document.createElement("button");
    row.type = "button";
    row.className = "lang-row" + (l.code === active ? " active" : "");
    row.dataset.langCode = l.code;
    row.innerHTML = `<span class="lang-row-left"><span class="lang-flag">${l.flag}</span><span><strong>${l.name}</strong>${subHtml}</span></span><span class="lang-row-right"><span class="lang-pct ${cls}">${pct}%</span><span class="lang-radio"></span></span>`;
    row.onclick = async () => {
      state.config.language = l.code;
      applyLanguage(l.code);
      renderAll();
      await window.pywebview.api.save_settings({ language: l.code });
      showToast(`${l.flag} ${l.name} (${pct}%)`);
    };
    list.appendChild(row);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  renderIconPicker("newProfIconGrid", window._newProfIcon, (k) => (window._newProfIcon = k));
  renderLanguageList();

  const langSearch = document.getElementById("langSearchInput");
  if (langSearch) langSearch.addEventListener("input", (e) => renderLanguageList(e.target.value));

  document.querySelectorAll(".theme-card").forEach((card) => {
    card.addEventListener("click", async () => {
      const t = card.dataset.themeVal || "dark";
      state.config.theme = t;
      applyTheme(t);
      await window.pywebview.api.save_settings({ theme: t });
    });
  });

  document.querySelectorAll("#newProfLoaderPills .loader-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#newProfLoaderPills .loader-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const sel = document.getElementById("newProfLoader");
      sel.value = btn.dataset.loader;
      sel.dispatchEvent(new Event("change"));
    });
  });

  const bindRamPair = (sliderId, inputId, hintId) => {
    const sl = document.getElementById(sliderId);
    const inp = document.getElementById(inputId);
    const hint = document.getElementById(hintId);
    if (!sl || !inp) return;
    const sync = (val) => {
      const mb = Math.max(512, Math.min(32768, Number(val) || 4096));
      sl.value = Math.min(16384, mb);
      inp.value = mb;
      if (hint) hint.textContent = `${mb} МБ`;
    };
    sl.addEventListener("input", () => sync(sl.value));
    inp.addEventListener("input", () => sync(inp.value));
  };
  bindRamPair("newProfRamSlider", "newProfRam", "newProfRamHint");
  bindRamPair("editProfRamSlider", "editProfRam", "editProfRamHint");

  const cancelX = document.getElementById("cancelProfileXBtn");
  if (cancelX) cancelX.addEventListener("click", () => document.getElementById("profileModal").classList.add("hidden"));

  window._editCustomIcon = null;
  window._editCustomBanner = null;
  const editModal = document.getElementById("editProfileModal");
  const openEdit = () => {
    const inst = state.activeInstance;
    if (!inst) return;
    window._editProfIcon = inst.icon || "ice";
    window._editCustomIcon = null;
    window._editCustomBanner = null;
    renderIconPicker("editProfIconGrid", window._editProfIcon, (k) => {
      window._editProfIcon = k;
      window._editCustomIcon = "";
    });
    document.getElementById("editProfName").value = inst.name;
    const mb = inst.ram_mb || 4096;
    document.getElementById("editProfRam").value = mb;
    document.getElementById("editProfRamSlider").value = Math.min(16384, mb);
    document.getElementById("editProfRamHint").textContent = `${mb} МБ`;
    editModal.classList.remove("hidden");
  };
  const editHeroBtn = document.getElementById("editHeroBtn");
  if (editHeroBtn) editHeroBtn.addEventListener("click", openEdit);
  const closeEdit = () => editModal.classList.add("hidden");
  document.getElementById("cancelEditProfileBtn")?.addEventListener("click", closeEdit);
  document.getElementById("cancelEditProfileXBtn")?.addEventListener("click", closeEdit);

  const readImageFile = (file, cb) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => cb(String(reader.result || ""));
    reader.readAsDataURL(file);
  };
  document.getElementById("uploadCustomIconBtn")?.addEventListener("click", () => document.getElementById("customIconFile").click());
  document.getElementById("customIconFile")?.addEventListener("change", (e) => {
    readImageFile(e.target.files[0], (dataUrl) => {
      window._editCustomIcon = dataUrl;
      showToast(_t("t_icon_loaded"));
    });
    e.target.value = "";
  });
  document.getElementById("clearCustomIconBtn")?.addEventListener("click", () => {
    window._editCustomIcon = "";
    showToast(_t("t_icon_reset"));
  });
  document.getElementById("uploadCustomBannerBtn")?.addEventListener("click", () => document.getElementById("customBannerFile").click());
  document.getElementById("customBannerFile")?.addEventListener("change", (e) => {
    readImageFile(e.target.files[0], (dataUrl) => {
      window._editCustomBanner = dataUrl;
      showToast(_t("t_banner_loaded"));
    });
    e.target.value = "";
  });
  document.getElementById("clearCustomBannerBtn")?.addEventListener("click", () => {
    window._editCustomBanner = "";
    showToast(_t("t_banner_reset"));
  });

  document.getElementById("saveEditProfileBtn")?.addEventListener("click", async () => {
    if (!state.activeInstance) return;
    const name = document.getElementById("editProfName").value.trim();
    const ramMb = Math.max(512, Number(document.getElementById("editProfRam").value) || 4096);
    const icon = window._editProfIcon || "ice";
    const res = await window.pywebview.api.update_profile(
      state.activeInstance.id, name, ramMb, icon, window._editCustomIcon, window._editCustomBanner
    );
    if (res.ok) {
      state.instances = res.instances;
      state.activeInstance = res.instance;
      closeEdit();
      renderAll();
      showToast(_t("t_inst_updated", { name: res.instance.name }));
    } else {
      showToast(res.error || _t("t_save_err"));
    }
  });
});

function formatPlaytime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(s / 60);
  const lang = (state.config && state.config.language) || "ru";
  if (lang === "uk") {
    if (mins < 60) return `${mins} хв`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h} год ${m} хв` : `${h} год`;
  }
  if (lang === "en") {
    if (mins < 60) return `${mins} min`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  if (mins < 60) return `${mins} мин`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h} ч ${m} м` : `${h} ч`;
}

async function loadWorldsAndScreenshots() {
  if (!state.activeInstance) return;
  const dict = _currentDict();
  const pt = document.getElementById("worldsProfileText");
  if (pt) pt.textContent = `${state.activeInstance.name} (${state.activeInstance.loader} ${state.activeInstance.mc_version})`;

  const wSelAllBtn = document.getElementById("worldsSelectAllBtn");
  const wBulkDelBtn = document.getElementById("worldsBulkDelBtn");
  const sSelAllBtn = document.getElementById("shotsSelectAllBtn");
  const sBulkDelBtn = document.getElementById("shotsBulkDelBtn");

  const selectedWorlds = new Set();
  const selectedShots = new Set();

  const wRes = await window.pywebview.api.get_worlds();
  const wList = document.getElementById("worldsList");
  const wCnt = document.getElementById("worldsCount");
  if (wList) {
    wList.innerHTML = "";
    const worlds = (wRes && wRes.worlds) || [];
    if (wCnt) wCnt.textContent = `${worlds.length}`;

    const syncWorldBulkUi = () => {
      if (wSelAllBtn) {
        wSelAllBtn.classList.toggle("hidden", worlds.length === 0);
        wSelAllBtn.textContent = selectedWorlds.size === worlds.length && worlds.length > 0
          ? (dict.deselect_all || "Снять выделение")
          : (dict.select_all || "Выбрать все");
      }
      if (wBulkDelBtn) {
        wBulkDelBtn.classList.toggle("hidden", selectedWorlds.size === 0);
        wBulkDelBtn.textContent = _t("delete_selected", { n: selectedWorlds.size });
      }
    };

    if (wSelAllBtn) {
      wSelAllBtn.onclick = () => {
        const selectAll = selectedWorlds.size < worlds.length;
        selectedWorlds.clear();
        if (selectAll) worlds.forEach((w) => selectedWorlds.add(w.name));
        wList.querySelectorAll(".installed-row").forEach((r) => {
          const nm = r.dataset.worldName;
          const cb = r.querySelector(".bulk-check");
          const on = selectedWorlds.has(nm);
          if (cb) cb.checked = on;
          r.classList.toggle("selected", on);
        });
        syncWorldBulkUi();
      };
    }

    if (wBulkDelBtn) {
      wBulkDelBtn.onclick = async () => {
        const names = Array.from(selectedWorlds);
        if (!names.length) return;
        const msg = names.length === 1
          ? _t("t_confirm_del_world", { name: names[0] })
          : _t("del_worlds_q", { n: names.length });
        if (!(await askConfirm(msg, dict.del_worlds_t || "Удаление миров", dict.delete || "Удалить"))) return;
        let deleted = 0;
        for (const nm of names) {
          const dr = await window.pywebview.api.delete_world(nm);
          if (dr && dr.ok) deleted++;
        }
        showToast(deleted > 0 ? _t("deleted_worlds_n", { n: deleted }) : _t("t_err"));
        loadWorldsAndScreenshots();
      };
    }

    if (!worlds.length) {
      wList.innerHTML = `<p class="muted" style="font-size:13px;">${esc(dict.worlds_empty || "В этой сборке пока нет миров (saves/).")}</p>`;
    } else {
      worlds.forEach((w) => {
        const row = document.createElement("div");
        row.className = "installed-row";
        row.dataset.worldName = w.name;
        row.innerHTML = `
          <div class="world-row-left">
            <input type="checkbox" class="bulk-check" />
            <div><strong>${esc(w.name)}</strong><div><small class="muted">${w.size_mb} МБ · ${esc(w.modified)}</small></div></div>
          </div>
          <div class="installed-actions">
            <button class="ghost-btn btn-bkp">${esc(dict.backup_btn || "💾 Бэкап")}</button>
            <button class="del-btn btn-del">${esc(dict.delete || "Удалить")}</button>
          </div>
        `;
        const cb = row.querySelector(".bulk-check");
        cb.onchange = () => {
          if (cb.checked) selectedWorlds.add(w.name);
          else selectedWorlds.delete(w.name);
          row.classList.toggle("selected", cb.checked);
          syncWorldBulkUi();
        };
        row.querySelector(".btn-bkp").onclick = async () => {
          showToast(_t("t_backup_start", { name: w.name }));
          const br = await window.pywebview.api.backup_world(w.name);
          showToast(br.ok ? _t("t_backup_ok", { name: br.filename }) : (br.error || _t("t_err")));
        };
        row.querySelector(".btn-del").onclick = async () => {
          if (!(await askConfirm(_t("t_confirm_del_world", { name: w.name }), dict.del_worlds_t || dict.confirm_title, dict.delete))) return;
          const dr = await window.pywebview.api.delete_world(w.name);
          if (dr.ok) {
            showToast(_t("t_world_deleted", { name: w.name }));
            loadWorldsAndScreenshots();
          }
        };
        wList.appendChild(row);
      });
    }
    syncWorldBulkUi();
  }

  const sRes = await window.pywebview.api.get_screenshots();
  const sGrid = document.getElementById("screenshotsGrid");
  const sCnt = document.getElementById("screenshotsCount");
  if (sGrid) {
    const allShots = (sRes && sRes.screenshots) || [];
    window._allLoadedShots = allShots;

    const _parseShotDate = (s) => {

      const m = String(s.name || "").match(/(\d{4})-(\d{2})-(\d{2})/);
      if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      const d = String(s.date || "").match(/(\d{2})\.(\d{2})\.(\d{4})/);
      if (d) return new Date(Number(d[3]), Number(d[2]) - 1, Number(d[1]));
      return null;
    };

    const renderFilteredShots = () => {
      sGrid.innerHTML = "";
      const q = (document.getElementById("shotsSearchInput")?.value || "").trim().toLowerCase();
      const df = document.getElementById("shotsDateFilter")?.value || "all";
      const now = new Date();
      const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const shots = allShots.filter((s) => {
        if (q && !`${s.name || ""} ${s.date || ""}`.toLowerCase().includes(q)) return false;
        if (df !== "all") {
          const dt = _parseShotDate(s);
          if (!dt) return false;
          const diffDays = (startToday - dt.getTime()) / 86400000;
          if (df === "today" && diffDays > 0) return false;
          if (df === "7d" && diffDays > 7) return false;
          if (df === "30d" && diffDays > 30) return false;
        }
        return true;
      });
      if (sCnt) sCnt.textContent = allShots.length === shots.length ? `${shots.length}` : `${shots.length} / ${allShots.length}`;

      const syncShotBulkUi = () => {
        if (sSelAllBtn) {
          sSelAllBtn.classList.toggle("hidden", shots.length === 0);
          sSelAllBtn.textContent = selectedShots.size === shots.length && shots.length > 0
            ? (dict.deselect_all || "Снять выделение")
            : (dict.select_all || "Выбрать все");
        }
        if (sBulkDelBtn) {
          sBulkDelBtn.classList.toggle("hidden", selectedShots.size === 0);
          sBulkDelBtn.textContent = _t("delete_selected", { n: selectedShots.size });
        }
      };

      if (sSelAllBtn) {
        sSelAllBtn.onclick = () => {
          const selectAll = selectedShots.size < shots.length;
          selectedShots.clear();
          if (selectAll) shots.forEach((s) => selectedShots.add(s.name));
          sGrid.querySelectorAll(".shot-card").forEach((c) => {
            const nm = c.dataset.shotName;
            const cb = c.querySelector(".shot-select-check");
            const on = selectedShots.has(nm);
            if (cb) cb.checked = on;
            c.classList.toggle("selected", on);
          });
          syncShotBulkUi();
        };
      }

      if (sBulkDelBtn) {
        sBulkDelBtn.onclick = async () => {
          const names = Array.from(selectedShots);
          if (!names.length) return;
          const msg = names.length === 1
            ? _t("del_shot_q", { name: names[0] })
            : _t("del_shots_q", { n: names.length });
          if (!(await askConfirm(msg, dict.del_shots_t || "Удаление скриншотов", dict.delete || "Удалить"))) return;
          let deleted = 0;
          for (const nm of names) {
            const dr = await window.pywebview.api.delete_screenshot(nm);
            if (dr && dr.ok) deleted++;
          }
          showToast(deleted > 0 ? _t("deleted_shots_n", { n: deleted }) : _t("t_err"));
          loadWorldsAndScreenshots();
        };
      }

      if (!shots.length) {
        sGrid.innerHTML = `<p class="muted" style="font-size:13px;">${esc(allShots.length ? (dict.shots_no_match || "По фильтру скриншоты не найдены.") : (dict.shots_empty || "Скриншотов пока нет (нажмите F2 в Minecraft)."))}</p>`;
      } else {
        shots.forEach((s) => {
          const card = document.createElement("div");
          card.className = "shot-card";
          card.dataset.shotName = s.name;
          card.innerHTML = `
            <input type="checkbox" class="shot-select-check" />
            <img class="shot-thumb" src="${s.data_url}" alt="${esc(s.name)}" />
            <div class="shot-meta">
              <small title="${esc(s.name)}">${esc(s.date)}</small>
              <div class="shot-meta-actions">
                <button class="shot-copy-btn" type="button" title="${esc(dict.shot_copy_title || "Скопировать картинку в буфер")}">${esc(dict.shot_copy_short || "Копировать")}</button>
                <button class="inst-del" type="button">✕</button>
              </div>
            </div>
          `;
          const cb = card.querySelector(".shot-select-check");
          cb.onclick = (e) => e.stopPropagation();
          cb.onchange = () => {
            if (cb.checked) selectedShots.add(s.name);
            else selectedShots.delete(s.name);
            card.classList.toggle("selected", cb.checked);
            syncShotBulkUi();
          };
          card.querySelector(".shot-copy-btn").onclick = async (e) => {
            e.stopPropagation();
            const r = await window.pywebview.api.copy_screenshot_to_clipboard(s.name);
            showToast(r && r.ok ? (dict.shot_copied || "Картинка скопирована — можно вставить в Discord или Telegram ✓") : (r?.error || _t("t_err")));
          };
          card.querySelector(".shot-thumb").onclick = async () => {
            window._currentPreviewShot = s.name;
            const previewEl = document.getElementById("imgPreviewEl");
            previewEl.src = s.data_url;
            document.getElementById("imgPreviewModal").classList.remove("hidden");
            try {
              const full = await window.pywebview.api.get_screenshot_full(s.name);
              if (full && full.ok && full.data_url) previewEl.src = full.data_url;
            } catch (_) {}
          };
          card.querySelector(".inst-del").onclick = async () => {
            if (!(await askConfirm(_t("del_shot_q", { name: s.name }), dict.del_shot_t || "Удаление скриншота", dict.delete || "Удалить"))) return;
            const dr = await window.pywebview.api.delete_screenshot(s.name);
            if (dr.ok) loadWorldsAndScreenshots();
          };
          sGrid.appendChild(card);
        });
      }
      syncShotBulkUi();
    };

    window._renderFilteredShots = renderFilteredShots;
    const sSearch = document.getElementById("shotsSearchInput");
    const sDate = document.getElementById("shotsDateFilter");
    if (sSearch && !sSearch._boundShotFilter) {
      sSearch._boundShotFilter = true;
      sSearch.addEventListener("input", () => window._renderFilteredShots && window._renderFilteredShots());
    }
    if (sDate && !sDate._boundShotFilter) {
      sDate._boundShotFilter = true;
      sDate.addEventListener("change", () => window._renderFilteredShots && window._renderFilteredShots());
    }
    renderFilteredShots();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("refreshWorldsBtn")?.addEventListener("click", loadWorldsAndScreenshots);
  document.getElementById("openSavesDirBtn")?.addEventListener("click", () => window.pywebview.api.open_instance_folder("saves"));
  document.getElementById("openScreenshotsDirBtn")?.addEventListener("click", () => window.pywebview.api.open_instance_folder("screenshots"));

  const _closeImportShots = () => document.getElementById("importShotsModal")?.classList.add("hidden");
  document.getElementById("closeImportShotsBtn")?.addEventListener("click", _closeImportShots);
  document.getElementById("cancelImportShotsBtn")?.addEventListener("click", _closeImportShots);
  document.getElementById("importShotsModal")?.addEventListener("click", (e) => {
    if (e.target.id === "importShotsModal") _closeImportShots();
  });
  document.getElementById("importShotsBtn")?.addEventListener("click", async () => {
    const modal = document.getElementById("importShotsModal");
    const list = document.getElementById("importShotsList");
    if (!modal || !list) return;
    list.innerHTML = `<div class="muted" style="padding:14px;">Сканирую папки других лаунчеров...</div>`;
    modal.classList.remove("hidden");
    try {
      const res = await window.pywebview.api.scan_external_screenshots();
      const sources = (res && res.ok && Array.isArray(res.sources)) ? res.sources : [];
      if (!sources.length) {
        list.innerHTML = `<div class="muted" style="padding:14px;">Скриншоты из других лаунчеров (.minecraft, Modrinth, Prism, CurseForge, Legacy, ATLauncher) не найдены.</div>`;
        return;
      }
      list.innerHTML = "";
      sources.forEach((src) => {
        const row = document.createElement("div");
        row.className = "import-shots-row";
        row.innerHTML = `
          <div style="min-width:0;flex:1;">
            <strong>${esc(src.label)}</strong>
            <div class="muted" style="font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${src.count} скрин. · ${esc(src.path)}</div>
          </div>
          <button type="button" class="primary-btn" style="padding:6px 12px;font-size:12px;flex-shrink:0;">Перенести</button>
        `;
        const btn = row.querySelector("button");
        btn.onclick = async () => {
          btn.disabled = true;
          btn.textContent = "...";
          const r = await window.pywebview.api.import_external_screenshots(src.path);
          if (r && r.ok) {
            btn.textContent = `✓ +${r.copied}`;
            showToast(`Перенесено скриншотов: ${r.copied}${r.skipped ? ` (пропущено дублей: ${r.skipped})` : ""}`);
            if (typeof loadWorldsAndScreenshots === "function") loadWorldsAndScreenshots();
          } else {
            btn.disabled = false;
            btn.textContent = "Перенести";
            showToast((r && r.error) || "Ошибка переноса скриншотов");
          }
        };
        list.appendChild(row);
      });
    } catch {
      list.innerHTML = `<div class="muted" style="padding:14px;">Не удалось просканировать папки.</div>`;
    }
  });
  (() => {
    const modal = document.getElementById("imgPreviewModal");
    const stage = document.getElementById("imgPreviewStage");
    const img = document.getElementById("imgPreviewEl");
    const resetBtn = document.getElementById("imgZoomResetBtn");
    let scale = 1;
    let tx = 0;
    let ty = 0;
    let drag = false;
    let sx = 0;
    let sy = 0;
    const apply = () => {
      if (!img) return;
      if (scale <= 1) { scale = 1; tx = 0; ty = 0; }
      img.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
      if (resetBtn) resetBtn.textContent = `${Math.round(scale * 100)}%`;
    };
    const reset = () => { scale = 1; tx = 0; ty = 0; apply(); };
    document.getElementById("closeImgPreviewBtn")?.addEventListener("click", () => { modal?.classList.add("hidden"); reset(); });
    document.getElementById("imgCopyBtn")?.addEventListener("click", async () => {
      if (!window._currentPreviewShot) return;
      const d = _currentDict();
      const r = await window.pywebview.api.copy_screenshot_to_clipboard(window._currentPreviewShot);
      showToast(r && r.ok ? (d.shot_copied || "Картинка скопирована — можно вставить в Discord или Telegram ✓") : (r?.error || _t("t_err")));
    });
    modal?.addEventListener("click", (e) => {
      if (e.target.id === "imgPreviewModal") { modal.classList.add("hidden"); reset(); }
    });
    document.getElementById("imgZoomInBtn")?.addEventListener("click", (e) => { e.stopPropagation(); scale = Math.min(4, scale + 0.5); apply(); });
    document.getElementById("imgZoomOutBtn")?.addEventListener("click", (e) => { e.stopPropagation(); scale = Math.max(1, scale - 0.5); apply(); });
    resetBtn?.addEventListener("click", (e) => { e.stopPropagation(); reset(); });
    stage?.addEventListener("wheel", (e) => {
      e.preventDefault();
      scale = Math.min(4, Math.max(1, scale + (e.deltaY < 0 ? 0.25 : -0.25)));
      apply();
    }, { passive: false });
    stage?.addEventListener("mousedown", (e) => {
      if (scale <= 1) return;
      drag = true;
      sx = e.clientX - tx;
      sy = e.clientY - ty;
    });
    window.addEventListener("mousemove", (e) => {
      if (!drag) return;
      tx = e.clientX - sx;
      ty = e.clientY - sy;
      apply();
    });
    window.addEventListener("mouseup", () => { drag = false; });
    if (modal) {
      new MutationObserver(() => {
        if (!modal.classList.contains("hidden")) reset();
      }).observe(modal, { attributes: true, attributeFilter: ["class"] });
    }
  })();

  document.getElementById("exportHeroBtn")?.addEventListener("click", async () => {
    showToast(_t("t_export_start"));
    const r = await window.pywebview.api.export_active_instance();
    showToast(r.ok ? _t("t_export_ok", { name: r.filename }) : (r.error || _t("t_export_err")));
  });

  const handleImportFile = (file) => {
    if (!file) return;
    showToast(_t("t_import_start", { name: file.name }));
    const reader = new FileReader();
    reader.onload = async () => {
      const r = await window.pywebview.api.import_instance_file(file.name, String(reader.result || ""));
      if (r.ok) {
        state.instances = r.instances;
        state.activeInstance = r.instance;
        renderAll();
        showToast(_t("t_import_ok", { name: r.instance.name }) + (r.downloaded ? ` (${r.downloaded})` : ""));
      } else {
        showToast(r.error || _t("t_import_err"));
      }
    };
    reader.readAsDataURL(file);
  };
  document.getElementById("importInstanceBtn")?.addEventListener("click", () => document.getElementById("importFileInput").click());
  document.getElementById("importFileInput")?.addEventListener("change", (e) => {
    handleImportFile(e.target.files[0]);
    e.target.value = "";
  });

  const overlay = document.getElementById("dropOverlay");
  let dragDepth = 0;
  const _isFileDrag = (e) => Array.from(e.dataTransfer?.types || []).includes("Files");
  window.addEventListener("dragenter", (e) => {
    if (!_isFileDrag(e)) return;
    e.preventDefault();
    dragDepth++;
    overlay?.classList.remove("hidden");
  });
  window.addEventListener("dragover", (e) => {
    if (!_isFileDrag(e)) return;
    e.preventDefault();
  });
  window.addEventListener("dragleave", (e) => {
    if (!_isFileDrag(e)) return;
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) overlay?.classList.add("hidden");
  });
  window.addEventListener("drop", (e) => {
    if (!_isFileDrag(e)) return;
    e.preventDefault();
    dragDepth = 0;
    overlay?.classList.add("hidden");
    const files = Array.from(e.dataTransfer?.files || []);
    if (!files.length) return;
    files.forEach((file) => {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".mrpack")) {
        handleImportFile(file);
      } else if (lower.endsWith(".jar") || lower.endsWith(".zip")) {
        const reader = new FileReader();
        reader.onload = async () => {
          const r = await window.pywebview.api.add_dropped_mod(file.name, String(reader.result || ""));
          if (r.ok) {
            showToast(_t("t_dropped_ok", { name: r.filename, folder: r.folder }));
            if (typeof loadIvMods === "function" && !document.getElementById("instanceView")?.classList.contains("hidden")) {
              loadIvMods();
              if (typeof loadIvContent === "function") loadIvContent("resourcepacks");
            }
          } else {
            showToast(r.error || "Ошибка установки");
          }
        };
        reader.readAsDataURL(file);
      }
    });
  });
});

const _origFrostiumEvent = window.onFrostiumEvent;
function _hideAllProgressBars() {
  ["progressWrap", "ivProgressWrap"].forEach((id) => {
    const w = document.getElementById(id);
    if (w) w.classList.remove("show");
  });
  ["progressBar", "ivProgressBar"].forEach((id) => {
    const b = document.getElementById(id);
    if (b) b.style.width = "0%";
  });
}

window._culpritMods = window._culpritMods || {};

function _renderCrashCulprits(instId, culprits) {
  const box = document.getElementById("crashCulprits");
  if (!box) return;
  const list = Array.isArray(culprits) ? culprits : [];
  if (instId) window._culpritMods[instId] = list;
  if (!list.length) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  box.classList.remove("hidden");
  box.innerHTML = "";
  list.forEach((fname) => {
    const chip = document.createElement("span");
    chip.className = "crash-chip";
    chip.innerHTML = `<span>⚠ ${esc(fname)}</span><button type="button">${esc((_currentDict().btn_disable_short) || "Выкл")}</button>`;
    chip.querySelector("button").onclick = async () => {
      const r = await window.pywebview.api.toggle_installed_mod(fname);
      if (r && r.ok) {
        if (instId && window._culpritMods[instId]) {
          window._culpritMods[instId] = window._culpritMods[instId].filter((x) => x !== fname);
        }
        chip.remove();
        if (!box.children.length) box.classList.add("hidden");
        showToast(`Отключён: ${fname}`);
        if (typeof loadIvMods === "function") loadIvMods();
      }
    };
    box.appendChild(chip);
  });
}

function _renderCrashMissingDeps(missingDeps) {
  const box = document.getElementById("crashMissingDeps");
  if (!box) return;
  const list = Array.isArray(missingDeps) ? missingDeps : [];
  if (!list.length) {
    box.classList.add("hidden");
    box.innerHTML = "";
    return;
  }
  const dict = _currentDict();
  box.classList.remove("hidden");
  box.innerHTML = "";
  list.forEach((dep) => {
    const modId = (dep && dep.mod_id) ? String(dep.mod_id) : "";
    if (!modId) return;
    const ver = dep.min_version ? ` ≥ ${dep.min_version}` : "";
    const chip = document.createElement("span");
    chip.className = "crash-chip dep-chip";
    chip.innerHTML = `<span>⬇ ${esc(modId + ver)}</span><button type="button">${esc(dict.install_dep || "Докачать")}</button>`;
    const btn = chip.querySelector("button");
    btn.onclick = async () => {
      btn.disabled = true;
      btn.textContent = "…";
      try {
        const r = await window.pywebview.api.install_missing_dependency(modId);
        if (r && r.ok) {
          showToast(`✓ ${r.title || modId} (${r.source || "Modrinth"})`);
          chip.remove();
          if (!box.children.length) box.classList.add("hidden");
          if (typeof loadIvMods === "function") loadIvMods();
        } else {
          btn.disabled = false;
          btn.textContent = dict.install_dep || "Докачать";
          showToast((r && r.error) || `Не удалось скачать ${modId}`);
        }
      } catch {
        btn.disabled = false;
        btn.textContent = dict.install_dep || "Докачать";
        showToast(`Ошибка при скачивании ${modId}`);
      }
    };
    box.appendChild(chip);
  });
}

function showSkippedModsReport(skippedMods, packName) {
  const modal = document.getElementById("skippedModsModal");
  const titleEl = document.getElementById("skippedModsTitle");
  const subEl = document.getElementById("skippedModsSubtitle");
  const listEl = document.getElementById("skippedModsList");
  const closeBtn = document.getElementById("closeSkippedModsBtn");
  const okBtn = document.getElementById("okSkippedModsBtn");
  if (!modal || !listEl || !Array.isArray(skippedMods) || !skippedMods.length) return;
  const dict = _currentDict();
  if (titleEl) titleEl.textContent = `${dict.skipped_title || "Не удалось скачать моды"}: ${skippedMods.length}`;
  if (subEl) subEl.textContent = packName
    ? `${dict.skipped_sub || "Часть модов пропущена (чаще всего автор запретил скачивание через API). Открой ссылки и докинь .jar в папку mods/"} — «${packName}»`
    : (dict.skipped_sub || "Часть модов пропущена. Открой ссылки и докинь .jar в папку mods/");
  listEl.innerHTML = "";
  skippedMods.forEach((m) => {
    const row = document.createElement("div");
    row.className = "skipped-mod-row";
    const left = document.createElement("div");
    left.style.minWidth = "0";
    left.innerHTML = `<strong>${esc(m.filename || "mod.jar")}</strong><small>${esc(m.reason || "Пропущен")}</small>`;
    row.appendChild(left);
    if (m.url) {
      const btn = document.createElement("button");
      btn.className = "ghost-btn";
      btn.type = "button";
      btn.textContent = dict.open_page || "Открыть";
      btn.onclick = () => window.pywebview.api.open_external_url(m.url);
      row.appendChild(btn);
    }
    listEl.appendChild(row);
  });
  const hide = () => modal.classList.add("hidden");
  if (closeBtn) closeBtn.onclick = hide;
  if (okBtn) okBtn.onclick = hide;
  modal.onclick = (e) => { if (e.target === modal) hide(); };
  modal.classList.remove("hidden");
}

window.onFrostiumEvent = function(name, payload) {
  if (name === "crash" && payload) {
    const instId = payload.instance_id || (state.activeInstance && state.activeInstance.id) || "";
    window._lastCrashInstanceId = instId;
    _renderCrashCulprits(instId, payload.culprits || []);
    _renderCrashMissingDeps(payload.missing_deps || []);
    if (typeof loadIvMods === "function") loadIvMods();
  }
  if (name === "crash_clear" && payload) {
    if (payload.instance_id) delete window._culpritMods[payload.instance_id];
    const box = document.getElementById("crashCulprits");
    if (box) { box.classList.add("hidden"); box.innerHTML = ""; }
    const dbox = document.getElementById("crashMissingDeps");
    if (dbox) { dbox.classList.add("hidden"); dbox.innerHTML = ""; }
    if (typeof loadIvMods === "function") loadIvMods();
    return;
  }
  if (name === "modpack_installed" && payload && payload.ok) {
    _hideAllProgressBars();
    state.instances = payload.instances || state.instances;
    if (payload.instance) state.activeInstance = payload.instance;
    renderAll();
    const info = payload.total ? ` (${payload.downloaded}/${payload.total} модов)` : "";
    showToast(`✓ Модпак «${payload.instance.name}» установлен${info}!`);
    switchTab("home");
    if (typeof openInstanceView === "function") openInstanceView("mods");
    if (Array.isArray(payload.skipped_mods) && payload.skipped_mods.length) {
      showSkippedModsReport(payload.skipped_mods, payload.instance?.name);
    }
    return;
  }
  if (name === "error") {
    _hideAllProgressBars();
  }
  if (name === "instance_updated" && payload && payload.instances) {
    state.instances = payload.instances;
    if (payload.instance) state.activeInstance = payload.instance;
    renderAll();
    if (typeof renderInstanceViewHeader === "function") renderInstanceViewHeader();
    return;
  }
  if (name === "game_state") {
    if (window._setLaunchBtnState) {
      window._setLaunchBtnState(payload && payload.running ? "playing" : "ready");
    } else {
      const ivBtn = document.getElementById("ivLaunchBtn");
      const ivTxt = document.getElementById("ivLaunchBtnText");
      if (ivBtn) ivBtn.disabled = Boolean(payload && payload.running);
      if (ivTxt) ivTxt.textContent = payload && payload.running ? "В ИГРЕ" : "ИГРАТЬ";
    }
    if (payload && payload.running) {
      ["progressBar", "ivProgressBar"].forEach((id) => {
        const b = document.getElementById(id);
        if (b) b.style.width = "100%";
      });
      setTimeout(_hideAllProgressBars, 4500);
    } else if (payload && !payload.running) {
      setTimeout(_hideAllProgressBars, 600);
    }
  }
  if (name === "progress") {
    const wrap = document.getElementById("ivProgressWrap");
    const bar = document.getElementById("ivProgressBar");
    if (wrap && bar && payload) {
      wrap.classList.add("show");
      const pct = payload.total > 0 ? Math.min(100, Math.round((payload.current / payload.total) * 100)) : 0;
      bar.style.width = pct + "%";
    }
  }
  if (name === "log" && payload && payload.line) {
    const ivCon = document.getElementById("ivConsoleOutput");
    if (ivCon) {
      ivCon.textContent += "\n" + payload.line;
      ivCon.scrollTop = ivCon.scrollHeight;
    }
  }
  if (typeof _origFrostiumEvent === "function") return _origFrostiumEvent(name, payload);
};

let _ivModsCache = [];
let _ivRpCache = [];
let _ivShCache = [];
let _ivIcon = "ice";
let _ivCustomIcon = null;
let _ivCustomBanner = null;

function renderInstanceViewHeader() {
  const inst = state.activeInstance;
  if (!inst) return;
  const icBox = document.getElementById("ivIconBox");
  if (icBox) {
    icBox.innerHTML = inst.custom_icon
      ? `<img src="${inst.custom_icon}" alt="" />`
      : getIconSvg(inst.icon || "ice");
  }
  const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
  setTxt("ivTitle", inst.name || "Сборка");
  setTxt("ivLoaderPill", inst.loader || "Fabric");
  setTxt("ivVersionPill", inst.mc_version || "");
  setTxt("ivRamPill", `${inst.ram_mb || 4096} МБ`);
  const gPill = document.getElementById("ivGroupPill");
  if (gPill) {
    if (inst.group && inst.group.trim()) {
      gPill.textContent = inst.group.trim();
      gPill.classList.remove("hidden");
    } else {
      gPill.classList.add("hidden");
    }
  }
  const d = _currentDict();
  setTxt("ivPlaytimeText", `${d.iv_playtime}: ${formatPlaytime(inst.playtime_sec || 0)}`);
  setTxt("ivLastPlayedText", inst.last_played ? `${d.iv_last_played}: ${inst.last_played}` : "");
  const ivBtn = document.getElementById("ivLaunchBtn");
  const ivTxt = document.getElementById("ivLaunchBtnText");
  if (ivBtn) ivBtn.disabled = Boolean(state.running);
  if (ivTxt) ivTxt.textContent = state.running ? (d.in_game_btn || d.play) : d.play;

  const jPill = document.getElementById("ivJavaPill");
  if (jPill && window.pywebview && window.pywebview.api.check_java_for_active) {
    jPill.textContent = "☕ Java...";
    jPill.classList.remove("java-ok", "java-warn");
    window.pywebview.api.check_java_for_active().then((jr) => {
      if (!jr) return;
      if (jr.ok) {
        jPill.textContent = `☕ Java ${jr.found_version || jr.required} OK`;
        jPill.classList.add("java-ok");
        jPill.title = jr.found_path || `Java ${jr.required} OK`;
      } else {
        jPill.textContent = jr.found_version ? `⚠ Java ${jr.required} (${jr.found_version})` : `⚠ Java ${jr.required}`;
        jPill.classList.add("java-warn");
        jPill.title = `Minecraft ${inst.mc_version} -> Java ${jr.required}`;
      }
    }).catch(() => {});
  }
}

function renderIvItemList(listEl, statEl, cntEl, items, query, emptyTitle, emptyDesc, addLabel, onAdd, onToggle, onDelete) {
  if (!listEl) return;
  const d = _currentDict();
  const q = (query || "").trim().toLowerCase();
  const enabledCount = items.filter((i) => i.enabled).length;
  if (statEl) statEl.textContent = (d.iv_enabled_of || "Enabled {a} of {b}").replace("{a}", enabledCount).replace("{b}", items.length);
  if (cntEl) cntEl.textContent = String(items.length);

  const curInstId = (state.activeInstance && state.activeInstance.id) || "";
  const culprits = (listEl.id === "ivModsList" && curInstId && window._culpritMods && window._culpritMods[curInstId]) || [];
  const isCulprit = (m) => culprits.includes(m.name) || (m.filename && culprits.includes(m.filename));

  const filtered = items
    .filter((i) => !q || (i.display_name || "").toLowerCase().includes(q) || (i.name || "").toLowerCase().includes(q))
    .sort((a, b) => Number(isCulprit(b)) - Number(isCulprit(a)));

  listEl.innerHTML = "";
  if (!filtered.length) {
    const empty = document.createElement("div");
    empty.className = "iv-empty";
    empty.innerHTML = `<h4>${esc(emptyTitle)}</h4><p>${esc(emptyDesc)}</p><button class="primary-btn" type="button">${esc(addLabel)}</button>`;
    empty.querySelector("button").onclick = onAdd;
    listEl.appendChild(empty);
    return;
  }
  filtered.forEach((m) => {
    const bad = isCulprit(m);
    const row = document.createElement("div");
    row.className = "iv-item-row" + (m.enabled ? "" : " disabled") + (bad ? " culprit" : "");
    const verHtml = m.version ? `<span class="iv-item-ver">${esc(m.version)}</span>` : "";
    const badBadge = bad ? `<span class="iv-culprit-badge">${esc(d.iv_conflict)}</span>` : "";
    const subFile = m.filename && m.filename !== m.display_name ? `${esc(m.filename)} · ` : "";
    const iconHtml = m.icon_url
      ? `<img class="iv-item-icon" src="${esc(m.icon_url)}" alt="" loading="lazy" />`
      : `<div class="iv-item-icon">${esc((m.display_name || m.name || "?")[0].toUpperCase())}</div>`;
    row.innerHTML = `
      <div class="iv-item-left">
        ${iconHtml}
        <div class="iv-item-info">
          <strong>${esc(m.display_name || m.name)}${verHtml}${badBadge}</strong>
          <small>${subFile}${m.size_kb || 1} ${esc(d.iv_kb)} · ${esc(m.enabled ? d.iv_enabled : d.iv_disabled)}</small>
        </div>
      </div>
      <div class="iv-item-actions">
        <label class="iv-switch">
          <input type="checkbox" ${m.enabled ? "checked" : ""} />
          <span class="iv-switch-slider"></span>
        </label>
        <button class="iv-icon-del" type="button">🗑</button>
      </div>
    `;
    row.querySelector("input").onchange = () => onToggle(m.name);
    row.querySelector(".iv-icon-del").onclick = () => onDelete(m.name, m.display_name || m.name);
    listEl.appendChild(row);
  });
}

function goDiscoverType(ctype) {
  switchTab("discover");
  const sel = document.getElementById("contentTypeSelect");
  if (sel) sel.value = ctype;
  searchContent(1);
}

async function loadIvMods() {
  const res = await window.pywebview.api.get_installed_mods();
  _ivModsCache = (res && res.mods) || [];
  renderIvMods();
}
function renderIvMods() {
  const d = _currentDict();
  renderIvItemList(
    document.getElementById("ivModsList"),
    document.getElementById("ivModsStat"),
    document.getElementById("ivModsCnt"),
    _ivModsCache,
    document.getElementById("ivModsSearch")?.value || "",
    d.iv_no_mods_t,
    d.iv_no_mods_d,
    d.iv_add_workshop,
    () => goDiscoverType("mod"),
    async (fname) => {
      const r = await window.pywebview.api.toggle_installed_mod(fname);
      _ivModsCache = (r && r.mods) || [];
      renderIvMods();
    },
    async (fname, dname) => {
      const r = await window.pywebview.api.delete_installed_mod(fname);
      _ivModsCache = (r && r.mods) || [];
      renderIvMods();
      state._lastDiscoverKey = null;
      showToast(`${d.iv_deleted}: ${dname}`);
    }
  );
}

async function loadIvContent(folder) {
  const res = await window.pywebview.api.get_content_files(folder);
  const items = (res && res.items) || [];
  if (folder === "resourcepacks") {
    _ivRpCache = items;
    renderIvRp();
  } else {
    _ivShCache = items;
    renderIvSh();
  }
}
function renderIvRp() {
  const d = _currentDict();
  renderIvItemList(
    document.getElementById("ivRpList"),
    document.getElementById("ivRpStat"),
    document.getElementById("ivRpCnt"),
    _ivRpCache,
    document.getElementById("ivRpSearch")?.value || "",
    d.iv_no_rp_t,
    d.iv_no_rp_d,
    d.iv_add_workshop,
    () => goDiscoverType("resourcepack"),
    async (fname) => {
      const r = await window.pywebview.api.toggle_content_file("resourcepacks", fname);
      _ivRpCache = (r && r.items) || [];
      renderIvRp();
    },
    async (fname, dname) => {
      const r = await window.pywebview.api.delete_content_file("resourcepacks", fname);
      _ivRpCache = (r && r.items) || [];
      renderIvRp();
      showToast(`${d.iv_deleted}: ${dname}`);
    }
  );
}
function renderIvSh() {
  const d = _currentDict();
  renderIvItemList(
    document.getElementById("ivShList"),
    document.getElementById("ivShStat"),
    document.getElementById("ivShCnt"),
    _ivShCache,
    document.getElementById("ivShSearch")?.value || "",
    d.iv_no_sh_t,
    d.iv_no_sh_d,
    d.iv_add_workshop,
    () => goDiscoverType("shader"),
    async (fname) => {
      const r = await window.pywebview.api.toggle_content_file("shaderpacks", fname);
      _ivShCache = (r && r.items) || [];
      renderIvSh();
    },
    async (fname, dname) => {
      const r = await window.pywebview.api.delete_content_file("shaderpacks", fname);
      _ivShCache = (r && r.items) || [];
      renderIvSh();
      showToast(`${d.iv_deleted}: ${dname}`);
    }
  );
}

async function loadIvWorlds() {
  const d = _currentDict();
  const wRes = await window.pywebview.api.get_worlds();
  const worlds = (wRes && wRes.worlds) || [];
  const stat = document.getElementById("ivWorldsStat");
  if (stat) stat.textContent = (d.iv_worlds_cnt || "Worlds: {n}").replace("{n}", worlds.length);
  const list = document.getElementById("ivWorldsList");
  if (!list) return;
  list.innerHTML = "";
  if (!worlds.length) {
    list.innerHTML = `<div class="iv-empty"><h4>${esc(d.iv_no_worlds_t)}</h4><p>${esc(d.iv_no_worlds_d)}</p></div>`;
    return;
  }
  const dict = _currentDict();
  worlds.forEach((w) => {
    const row = document.createElement("div");
    row.className = "iv-item-row";
    row.innerHTML = `
      <div class="iv-item-info"><strong>${esc(w.name)}</strong><small>${w.size_mb} МБ · ${esc(w.modified)}</small></div>
      <div class="iv-item-actions">
        <button class="ghost-btn btn-bkp" type="button">${esc(dict.backup_btn || "💾 Бэкап")}</button>
        <button class="iv-icon-del" type="button">🗑</button>
      </div>
    `;
    row.querySelector(".btn-bkp").onclick = async () => {
      showToast(_t("t_backup_start", { name: w.name }));
      const br = await window.pywebview.api.backup_world(w.name);
      showToast(br.ok ? _t("t_backup_ok", { name: br.filename }) : (br.error || _t("t_err")));
    };
    row.querySelector(".iv-icon-del").onclick = async () => {
      if (!(await askConfirm(_t("t_confirm_del_world", { name: w.name }), dict.del_worlds_t || dict.confirm_title, dict.delete))) return;
      const dr = await window.pywebview.api.delete_world(w.name);
      if (dr.ok) { showToast(_t("t_world_deleted", { name: w.name })); loadIvWorlds(); }
    };
    list.appendChild(row);
  });
}

async function loadIvScreenshots() {
  const dict = _currentDict();
  const sRes = await window.pywebview.api.get_screenshots();
  const shots = (sRes && sRes.screenshots) || [];
  const stat = document.getElementById("ivShotsStat");
  if (stat) stat.textContent = `${dict.shots_panel || "Скриншоты"}: ${shots.length}`;
  const grid = document.getElementById("ivShotsGrid");
  if (!grid) return;
  grid.innerHTML = "";
  if (!shots.length) {
    grid.innerHTML = `<div class="iv-empty" style="grid-column:1/-1;"><h4>${esc(dict.shots_empty || "Скриншотов пока нет")}</h4></div>`;
    return;
  }
  shots.forEach((s) => {
    const card = document.createElement("div");
    card.className = "shot-card";
    card.innerHTML = `<img class="shot-thumb" src="${s.data_url}" alt="${esc(s.name)}" /><div class="shot-meta"><small>${esc(s.date)}</small><button class="inst-del" type="button">✕</button></div>`;
    card.querySelector(".shot-thumb").onclick = async () => {
      const previewEl = document.getElementById("imgPreviewEl");
      previewEl.src = s.data_url;
      document.getElementById("imgPreviewModal").classList.remove("hidden");
      try {
        const full = await window.pywebview.api.get_screenshot_full(s.name);
        if (full && full.ok && full.data_url) previewEl.src = full.data_url;
      } catch (_) {}
    };
    card.querySelector(".inst-del").onclick = async () => {
      if (!(await askConfirm(_t("del_shot_q", { name: s.name }), dict.del_shot_t || dict.confirm_title, dict.delete))) return;
      const dr = await window.pywebview.api.delete_screenshot(s.name);
      if (dr.ok) loadIvScreenshots();
    };
    grid.appendChild(card);
  });
}

function populateIvSettings() {
  const inst = state.activeInstance;
  if (!inst) return;
  _ivIcon = inst.icon || "ice";
  _ivCustomIcon = null;
  _ivCustomBanner = null;
  document.getElementById("ivSetName").value = inst.name || "";
  document.getElementById("ivSetGroup").value = inst.group || "";
  document.getElementById("ivSetNotes").value = inst.notes || "";
  const _abEl = document.getElementById("ivSetAutoBackup");
  if (_abEl) _abEl.checked = !!inst.auto_backup_worlds;
  document.getElementById("ivSetVersionInfo").textContent = `${inst.loader || "Fabric"} · ${inst.mc_version || ""}`;
  const mb = inst.ram_mb || 4096;
  document.getElementById("ivSetRam").value = mb;
  document.getElementById("ivSetRamSlider").value = Math.min(16384, mb);
  document.getElementById("ivSetRamHint").textContent = `${mb} МБ`;
  renderIconPicker("ivSetIconGrid", _ivIcon, (k) => { _ivIcon = k; _ivCustomIcon = ""; });
}

function switchIvTab(tabKey) {
  document.querySelectorAll("#ivTabs .iv-tab").forEach((t) => t.classList.toggle("active", t.dataset.ivTab === tabKey));
  document.querySelectorAll(".iv-panel").forEach((p) => p.classList.toggle("active", p.id === `iv-panel-${tabKey}`));
  if (tabKey === "mods") loadIvMods();
  if (tabKey === "resourcepacks") loadIvContent("resourcepacks");
  if (tabKey === "shaderpacks") loadIvContent("shaderpacks");
  if (tabKey === "worlds") loadIvWorlds();
  if (tabKey === "screenshots") loadIvScreenshots();
  if (tabKey === "logs") {
    const mainCon = document.getElementById("consoleOutput");
    const ivCon = document.getElementById("ivConsoleOutput");
    if (mainCon && ivCon) ivCon.textContent = mainCon.textContent;
  }
  if (tabKey === "settings") populateIvSettings();
}

function _syncQuickPlayActive() {
  const ivOpen = !document.getElementById("instanceView")?.classList.contains("hidden");
  const activeId = state.activeInstance?.id;
  document.querySelectorAll("#quickPlayBar .qp-pill").forEach((btn) => {
    btn.classList.toggle("active", Boolean(activeId && btn.dataset.instId === activeId && ivOpen));
  });
}

function openInstanceView(tabKey = "mods") {
  if (!state.activeInstance) return;
  const activeTab = document.querySelector(".rail-btn.active")?.dataset?.tab;
  if (activeTab && activeTab !== "home") {
    window._returnTab = activeTab;

    document.querySelectorAll(".tab-view").forEach((v) => v.classList.remove("active"));
    document.getElementById("tab-home")?.classList.add("active");
  }
  document.getElementById("homeOverview")?.classList.add("hidden");
  document.getElementById("instanceView")?.classList.remove("hidden");

  document.querySelectorAll(".rail-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === "instances"));
  _syncQuickPlayActive();
  renderInstanceViewHeader();
  if (tabKey !== "mods") loadIvMods();
  loadIvContent("resourcepacks");
  loadIvContent("shaderpacks");
  switchIvTab(tabKey);
}

function closeInstanceView() {
  document.getElementById("instanceView")?.classList.add("hidden");
  document.getElementById("homeOverview")?.classList.remove("hidden");
  const backTab = window._returnTab;
  window._returnTab = null;
  const restoreId = window._savedQuickLaunchId;
  window._savedQuickLaunchId = null;
  if (restoreId && state.instances.some((i) => i.id === restoreId) && state.activeInstance?.id !== restoreId) {
    _origSelectInstance(restoreId);
  } else {
    _syncQuickPlayActive();
  }
  if (backTab && backTab !== "home") {
    switchTab(backTab);
  } else {
    document.querySelectorAll(".rail-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === "home"));
  }
}

const _origSelectInstance = selectInstance;
selectInstance = async function(id) {
  if (!window._savedQuickLaunchId && state.activeInstance && state.activeInstance.id !== id) {
    window._savedQuickLaunchId = state.activeInstance.id;
  }
  await _origSelectInstance(id);
  openInstanceView("mods");
};

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("brandHomeBtn")?.addEventListener("click", () => {
    if (typeof closeInstanceView === "function") closeInstanceView();
    if (typeof switchTab === "function") switchTab("home");
  });
  document.getElementById("ivBackBtn")?.addEventListener("click", closeInstanceView);
  document.getElementById("ivEditNameBtn")?.addEventListener("click", () => switchIvTab("settings"));
  document.getElementById("ivOpenFolderBtn")?.addEventListener("click", () => window.pywebview.api.open_instance_folder(""));
  document.getElementById("ivLaunchBtn")?.addEventListener("click", () => document.getElementById("launchBtn")?.click());

  document.querySelectorAll("#ivTabs .iv-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchIvTab(btn.dataset.ivTab));
  });

  document.getElementById("ivModsSearch")?.addEventListener("input", renderIvMods);
  document.getElementById("ivRpSearch")?.addEventListener("input", renderIvRp);
  document.getElementById("ivShSearch")?.addEventListener("input", renderIvSh);

  document.getElementById("ivAddModBtn")?.addEventListener("click", () => goDiscoverType("mod"));
  document.getElementById("ivAddRpBtn")?.addEventListener("click", () => goDiscoverType("resourcepack"));
  document.getElementById("ivAddShBtn")?.addEventListener("click", () => goDiscoverType("shader"));
  document.getElementById("ivModsCheckUpdBtn")?.addEventListener("click", async () => {
    showToast("Проверяем обновления модов...");
    const r = await window.pywebview.api.check_mod_updates();
    if (r.ok) {
      const cnt = (r.updated || []).length;
      showToast(cnt ? `Обновлено модов: ${cnt}` : "Все моды актуальны");
      loadIvMods();
    } else {
      showToast(r.error || "Ошибка проверки");
    }
  });

  document.getElementById("ivRefreshWorldsBtn")?.addEventListener("click", loadIvWorlds);
  document.getElementById("ivOpenSavesBtn")?.addEventListener("click", () => window.pywebview.api.open_instance_folder("saves"));
  document.getElementById("ivRefreshShotsBtn")?.addEventListener("click", loadIvScreenshots);
  document.getElementById("ivOpenShotsBtn")?.addEventListener("click", () => window.pywebview.api.open_instance_folder("screenshots"));

  document.getElementById("ivAnalyzeCrashBtn")?.addEventListener("click", () => document.getElementById("analyzeCrashBtn")?.click());
  document.getElementById("ivClearLogsBtn")?.addEventListener("click", () => {
    const ivCon = document.getElementById("ivConsoleOutput");
    const mCon = document.getElementById("consoleOutput");
    if (ivCon) ivCon.textContent = "FrostiumClient v1.0 готов к работе...";
    if (mCon) mCon.textContent = "FrostiumClient v1.0 готов к работе...";
  });

  const sl = document.getElementById("ivSetRamSlider");
  const inp = document.getElementById("ivSetRam");
  const hint = document.getElementById("ivSetRamHint");
  if (sl && inp) {
    const syncIv = (v) => {
      const mb = Math.max(512, Math.min(32768, Number(v) || 4096));
      sl.value = Math.min(16384, mb);
      inp.value = mb;
      if (hint) hint.textContent = `${mb} МБ`;
    };
    sl.addEventListener("input", () => syncIv(sl.value));
    inp.addEventListener("input", () => syncIv(inp.value));
  }

  document.getElementById("ivUploadIconBtn")?.addEventListener("click", () => {
    const f = document.createElement("input");
    f.type = "file"; f.accept = "image/*";
    f.onchange = () => {
      if (!f.files[0]) return;
      const r = new FileReader();
      r.onload = () => { _ivCustomIcon = String(r.result || ""); showToast("Свой значок загружен (нажмите «Сохранить»)"); };
      r.readAsDataURL(f.files[0]);
    };
    f.click();
  });
  document.getElementById("ivClearIconBtn")?.addEventListener("click", () => { _ivCustomIcon = ""; showToast("Свой значок сброшен"); });
  document.getElementById("ivUploadBannerBtn")?.addEventListener("click", () => {
    const f = document.createElement("input");
    f.type = "file"; f.accept = "image/*";
    f.onchange = () => {
      if (!f.files[0]) return;
      const r = new FileReader();
      r.onload = () => { _ivCustomBanner = String(r.result || ""); showToast("Свой фон загружен (нажмите «Сохранить»)"); };
      r.readAsDataURL(f.files[0]);
    };
    f.click();
  });
  document.getElementById("ivClearBannerBtn")?.addEventListener("click", () => { _ivCustomBanner = ""; showToast("Свой фон сброшен"); });

  document.getElementById("ivSaveSettingsBtn")?.addEventListener("click", async () => {
    if (!state.activeInstance) return;
    const name = document.getElementById("ivSetName").value.trim();
    const group = document.getElementById("ivSetGroup").value.trim();
    const notes = document.getElementById("ivSetNotes").value;
    const ramMb = Math.max(512, Number(document.getElementById("ivSetRam").value) || 4096);
    const autoBackup = !!document.getElementById("ivSetAutoBackup")?.checked;
    const res = await window.pywebview.api.update_profile(
      state.activeInstance.id, name, ramMb, _ivIcon, _ivCustomIcon, _ivCustomBanner, group, notes, autoBackup
    );
    if (res.ok) {
      state.instances = res.instances;
      state.activeInstance = res.instance;
      renderAll();
      renderInstanceViewHeader();
      showToast(`Сохранено: ${res.instance.name}`);
    } else {
      showToast(res.error || "Ошибка сохранения");
    }
  });

  document.getElementById("ivDuplicateBtn")?.addEventListener("click", async () => {
    const res = await window.pywebview.api.duplicate_active_profile();
    if (res && res.ok) {
      state.instances = res.instances;
      state.activeInstance = res.instance;
      renderAll();
      showToast(`Создана копия: ${res.instance.name}`);
    }
  });
  document.getElementById("ivExportBtn")?.addEventListener("click", async () => {
    showToast("Экспортируем сборку в .zip...");
    const r = await window.pywebview.api.export_active_instance();
    showToast(r && r.ok ? `Экспорт готов на Рабочем столе: ${r.filename}` : ((r && r.error) || "Ошибка экспорта"));
  });
  document.getElementById("ivDeleteBtn")?.addEventListener("click", async () => {
    if (!state.activeInstance) return;
    const dict = _currentDict();
    let hasWorlds = false;
    try {
      const wr = await window.pywebview.api.has_instance_worlds(state.activeInstance.id);
      hasWorlds = Boolean(wr && wr.has_worlds);
    } catch (_) {}
    const res = await askConfirm(
      `${dict.delete_confirm_q || "Удалить сборку"} «${state.activeInstance.name}»?`,
      dict.delete_confirm_t || "Удаление сборки",
      dict.delete || "Удалить",
      hasWorlds ? { checkboxLabel: dict.backup_saves_lbl || "Сохранить миры (saves/)", checkboxDefault: true } : null
    );
    const ok = hasWorlds ? Boolean(res && res.ok) : Boolean(res);
    if (!ok) return;
    await deleteProfile(state.activeInstance.id, hasWorlds ? Boolean(res.checked) : false);
    closeInstanceView();
  });
});

function askConfirm(message, title = null, okText = null, opts = null) {
  const dict = typeof _currentDict === "function" ? _currentDict() : {};
  title = title || dict.confirm_title || "Подтверждение";
  okText = okText || dict.delete || "Удалить";
  return new Promise((resolve) => {
    const useCb = Boolean(opts && opts.checkboxLabel);
    if (state && state.config && state.config.skip_delete_confirm === true && !useCb && !(opts && opts.forcePrompt)) {
      resolve(true);
      return;
    }
    const modal = document.getElementById("confirmModal");
    const tEl = document.getElementById("confirmTitle");
    const mEl = document.getElementById("confirmMessage");
    const okBtn = document.getElementById("confirmOkBtn");
    const cancelBtn = document.getElementById("confirmCancelBtn");
    const cbWrap = document.getElementById("confirmCheckboxWrap");
    const cb = document.getElementById("confirmCheckbox");
    const cbLbl = document.getElementById("confirmCheckboxLabel");
    if (!modal || !okBtn || !cancelBtn) {
      const ok = window.confirm(message);
      resolve(useCb ? { ok, checked: Boolean(opts.checkboxDefault) } : ok);
      return;
    }
    if (tEl) tEl.textContent = title;
    if (mEl) mEl.textContent = message;
    okBtn.textContent = okText;
    if (useCb) {
      cbWrap.classList.remove("hidden");
      cb.checked = opts.checkboxDefault !== false;
      if (cbLbl) cbLbl.textContent = opts.checkboxLabel;
    } else if (cbWrap) {
      cbWrap.classList.add("hidden");
    }
    modal.classList.remove("hidden");

    const cleanup = (result) => {
      modal.classList.add("hidden");
      if (cbWrap) cbWrap.classList.add("hidden");
      okBtn.removeEventListener("click", onOk);
      cancelBtn.removeEventListener("click", onCancel);
      modal.removeEventListener("click", onBackdrop);
      document.removeEventListener("keydown", onKey);
      resolve(useCb ? { ok: result, checked: Boolean(cb && cb.checked) } : result);
    };
    const onOk = () => cleanup(true);
    const onCancel = () => cleanup(false);
    const onBackdrop = (e) => { if (e.target === modal) cleanup(false); };
    const onKey = (e) => {
      if (e.key === "Escape") cleanup(false);
      else if (e.key === "Enter") cleanup(true);
    };
    okBtn.addEventListener("click", onOk);
    cancelBtn.addEventListener("click", onCancel);
    modal.addEventListener("click", onBackdrop);
    document.addEventListener("keydown", onKey);
  });
}

const ACCENT_PRESETS = {
  ice:    { accent: "#38bdf8", strong: "#0ea5e9", glow: "rgba(56, 189, 248, 0.35)" },
  mint:   { accent: "#34d399", strong: "#10b981", glow: "rgba(52, 211, 153, 0.35)" },
  violet: { accent: "#a78bfa", strong: "#8b5cf6", glow: "rgba(167, 139, 250, 0.35)" },
  amber:  { accent: "#fbbf24", strong: "#f59e0b", glow: "rgba(251, 191, 36, 0.35)" },
  rose:   { accent: "#fb7185", strong: "#f43f5e", glow: "rgba(251, 113, 133, 0.35)" },
};

function applyAccentColor(key) {
  const k = ACCENT_PRESETS[key] ? key : "ice";
  const p = ACCENT_PRESETS[k];
  document.documentElement.style.setProperty("--accent", p.accent);
  document.documentElement.style.setProperty("--accent-strong", p.strong);
  document.documentElement.style.setProperty("--accent-glow", p.glow);
  document.querySelectorAll("#accentPickerGrid .accent-swatch").forEach((b) => {
    b.classList.toggle("active", b.dataset.accent === k);
  });
}

function applyAnimations(enabled) {
  document.body.classList.toggle("no-anim", enabled === false);
}

let _skinYaw = 0;
var _skinZoom = 1;
const _SKIN_PITCH = -6;
let _skinHeadPivots = [];

function _cropFaceDataUrl(img, sx, sy, sw, sh, flipX = false) {
  const c = document.createElement("canvas");
  c.width = sw; c.height = sh;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  if (flipX) {
    ctx.translate(sw, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  return c.toDataURL();
}

function _defaultSteveFaceUrl(kind) {
  const c = document.createElement("canvas");
  const isHead = kind === "head_front";
  c.width = 8; c.height = isHead ? 8 : 12;
  const x = c.getContext("2d");
  if (kind === "head_front") {
    x.fillStyle = "#c69274"; x.fillRect(0, 0, 8, 8);
    x.fillStyle = "#4a2f1d"; x.fillRect(0, 0, 8, 2); x.fillRect(0, 2, 1, 1); x.fillRect(7, 2, 1, 1);
    x.fillStyle = "#f8fafc"; x.fillRect(1, 4, 2, 1); x.fillRect(5, 4, 2, 1);
    x.fillStyle = "#2563eb"; x.fillRect(2, 4, 1, 1); x.fillRect(5, 4, 1, 1);
    x.fillStyle = "#8c5d41"; x.fillRect(3, 5, 2, 1);
    x.fillStyle = "#5c3b24"; x.fillRect(2, 6, 4, 1); x.fillRect(2, 7, 1, 1); x.fillRect(5, 7, 1, 1);
  } else if (kind === "body_front") {
    x.fillStyle = "#0ea5e9"; x.fillRect(0, 0, 8, 12);
    x.fillStyle = "#c69274"; x.fillRect(2, 0, 4, 1); x.fillRect(3, 1, 2, 1);
    x.fillStyle = "#0284c7"; x.fillRect(0, 9, 8, 3);
  } else {
    x.fillStyle = "#334155"; x.fillRect(0, 0, 8, 12);
    x.fillStyle = "#1e293b"; x.fillRect(0, 10, 8, 2);
  }
  return c.toDataURL();
}

function _makeBox(w, h, d, leftPx, topPx, faces, extraClass = "") {
  w = Math.round(w); h = Math.round(h); d = Math.round(d);
  leftPx = Math.round(leftPx); topPx = Math.round(topPx);
  const box = document.createElement("div");
  box.className = "mc-part" + (extraClass ? " " + extraClass : "");
  box.style.width = w + "px";
  box.style.height = h + "px";
  box.style.left = leftPx + "px";
  box.style.top = topPx + "px";
  const defs = [
    { k: "front",  bw: w, bh: h, t: `translateZ(${d / 2}px)`,                        sh: 0.00 },
    { k: "back",   bw: w, bh: h, t: `rotateY(180deg) translateZ(${d / 2}px)`,        sh: 0.14 },
    { k: "right",  bw: d, bh: h, t: `rotateY(-90deg) translateZ(${w / 2}px)`,        sh: 0.22 },
    { k: "left",   bw: d, bh: h, t: `rotateY(90deg) translateZ(${w / 2}px)`,         sh: 0.18 },
    { k: "top",    bw: w, bh: d, t: `rotateX(90deg) translateZ(${h / 2}px)`,         sh: 0.06 },
    { k: "bottom", bw: w, bh: d, t: `rotateX(-90deg) translateZ(${h / 2}px)`,        sh: 0.36 },
  ];
  defs.forEach((f) => {
    const src = faces[f.k];
    if (!src) return;
    const el = document.createElement("div");
    el.className = "mc-face" + (extraClass === "mc-hat" ? " mc-hat-face" : "");
    el.style.width = f.bw + "px";
    el.style.height = f.bh + "px";
    el.style.left = ((w - f.bw) / 2) + "px";
    el.style.top = ((h - f.bh) / 2) + "px";
    el.style.transform = f.t;
    if (f.sh > 0 && extraClass !== "mc-hat") {
      el.style.boxShadow = `inset 0 0 0 999px rgba(0, 0, 0, ${f.sh})`;
    }
    if (src.startsWith("data:") || src.startsWith("http")) {
      el.style.backgroundImage = `url("${src}")`;
    } else {
      el.style.background = src;
    }
    box.appendChild(el);
  });
  return box;
}

function _buildRig(rig, getFace, isSlim, scale) {
  rig.innerHTML = "";
  const s = scale;
  const armW = (isSlim ? 3 : 4) * s;
  rig.style.width = (16 * s) + "px";
  rig.style.height = (32 * s) + "px";

  const headPivot = document.createElement("div");
  headPivot.className = "mc-head-pivot";
  headPivot.style.left = (4 * s) + "px";
  headPivot.style.top = "0px";
  headPivot.style.width = (8 * s) + "px";
  headPivot.style.height = (8 * s) + "px";
  headPivot.style.transformOrigin = `${4 * s}px ${7 * s}px 0px`;
  headPivot.appendChild(_makeBox(8 * s, 8 * s, 8 * s, 0, 0, getFace("head")));
  const hat = getFace("hat");
  if (hat) headPivot.appendChild(_makeBox(9 * s, 9 * s, 9 * s, -s / 2, -s / 2, hat, "mc-hat"));
  rig.appendChild(headPivot);

  rig.appendChild(_makeBox(8 * s, 12 * s, 4 * s, 4 * s, 8 * s, getFace("body")));
  rig.appendChild(_makeBox(armW, 12 * s, 4 * s, 4 * s - armW, 8 * s, getFace("rarm")));
  rig.appendChild(_makeBox(armW, 12 * s, 4 * s, 12 * s, 8 * s, getFace("larm")));
  rig.appendChild(_makeBox(4 * s, 12 * s, 4 * s, 4 * s, 20 * s, getFace("rleg")));
  rig.appendChild(_makeBox(4 * s, 12 * s, 4 * s, 8 * s, 20 * s, getFace("lleg")));
  rig.style.transform = `rotateX(${_SKIN_PITCH}deg) rotateY(${_skinYaw}deg)`;
  return headPivot;
}

let _DEFAULT_STEVE_DATA_URL = "";
function _createDefaultSteveSkinDataUrl() {
  if (_DEFAULT_STEVE_DATA_URL) return _DEFAULT_STEVE_DATA_URL;
  const c = document.createElement("canvas");
  c.width = 64; c.height = 64;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const px = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };

  const H1 = "#2e1f14", H2 = "#3b2618", H3 = "#462f1d";
  const S1 = "#b88766", S2 = "#c49474", S3 = "#a87758", S4 = "#9a6b4e";
  const C1 = "#009ea0", C2 = "#00aead", C3 = "#008f91", C4 = "#007c7e";
  const P1 = "#383b7a", P2 = "#41458c", P3 = "#2e3066";
  const B1 = "#525257", B2 = "#66666c", B3 = "#3f3f44";

  px(8, 0, 8, 8, H2);
  px(9, 1, 3, 2, H3); px(13, 2, 2, 2, H1); px(10, 5, 3, 2, H3);
  px(8, 0, 2, 1, H1); px(14, 7, 2, 1, H1);

  px(16, 0, 8, 8, S3);

  px(0, 8, 8, 8, S2);
  px(0, 8, 8, 2, H2); px(0, 10, 3, 1, H2); px(0, 11, 2, 2, H1);
  px(0, 10, 2, 1, H3); px(3, 10, 1, 1, H3);
  px(1, 13, 1, 1, S3); px(5, 14, 2, 1, S1);

  px(16, 8, 8, 8, S2);
  px(16, 8, 8, 2, H2); px(21, 10, 3, 1, H2); px(22, 11, 2, 2, H1);
  px(22, 10, 2, 1, H3); px(20, 10, 1, 1, H3);
  px(22, 13, 1, 1, S3); px(17, 14, 2, 1, S1);

  px(24, 8, 8, 8, H2);
  px(24, 14, 8, 2, H1); px(26, 10, 2, 2, H3); px(29, 11, 2, 2, H1);

  px(8, 8, 8, 8, S2);
  px(8, 8, 8, 2, H2);
  px(8, 10, 1, 1, H2); px(15, 10, 1, 1, H2);
  px(9, 8, 2, 1, H3); px(13, 9, 2, 1, H1);

  px(8, 11, 8, 1, S1); px(8, 13, 1, 1, S1); px(15, 13, 1, 1, S1);

  px(9, 12, 1, 1, "#ffffff"); px(10, 12, 1, 1, "#4947a6");
  px(13, 12, 1, 1, "#4947a6"); px(14, 12, 1, 1, "#ffffff");

  px(11, 13, 2, 1, S4);

  px(10, 14, 4, 1, "#6b432a");
  px(10, 15, 1, 1, "#5c3822"); px(13, 15, 1, 1, "#5c3822");
  px(11, 15, 2, 1, S3);

  px(20, 16, 8, 4, C2);
  px(28, 16, 8, 4, C4);
  px(16, 20, 4, 12, C3);
  px(28, 20, 4, 12, C3);
  px(20, 20, 8, 12, C1);
  px(32, 20, 8, 12, C1);

  px(20, 20, 8, 1, C2); px(32, 20, 8, 1, C2);
  px(21, 22, 2, 4, C2); px(25, 23, 2, 3, C2);
  px(20, 29, 8, 3, C3); px(22, 31, 4, 1, C4);
  px(32, 29, 8, 3, C3); px(34, 31, 4, 1, C4);
  px(20, 27, 1, 4, C4); px(27, 27, 1, 4, C4);

  px(22, 20, 4, 1, S2); px(23, 21, 2, 1, S1);
  px(21, 20, 1, 1, C3); px(26, 20, 1, 1, C3);
  px(22, 21, 1, 1, C3); px(25, 21, 1, 1, C3);

  const paintArm = (ox, oy) => {
    px(ox + 4, oy, 4, 4, C2);
    px(ox + 8, oy, 4, 4, S3);
    px(ox, oy + 4, 16, 4, C1);
    px(ox, oy + 4, 16, 1, C2);
    px(ox, oy + 7, 16, 1, C4);
    px(ox, oy + 8, 16, 8, S2);
    px(ox, oy + 8, 16, 1, S3);
    px(ox + 1, oy + 11, 2, 2, S1);
    px(ox + 5, oy + 14, 2, 2, S1);
    px(ox + 13, oy + 14, 2, 2, S1);
  };
  paintArm(40, 16);
  paintArm(32, 48);

  const paintLeg = (ox, oy) => {
    px(ox + 4, oy, 4, 4, P3);
    px(ox + 8, oy, 4, 4, B3);
    px(ox, oy + 4, 16, 10, P1);
    px(ox, oy + 4, 16, 1, P3);
    px(ox + 1, oy + 6, 2, 5, P2);
    px(ox + 5, oy + 6, 2, 6, P2);
    px(ox + 9, oy + 7, 2, 4, P2);
    px(ox, oy + 13, 16, 1, P3);
    px(ox, oy + 14, 16, 2, B1);
    px(ox + 4, oy + 14, 4, 1, B2);
    px(ox, oy + 15, 16, 1, B3);
  };
  paintLeg(0, 16);
  paintLeg(16, 48);

  _DEFAULT_STEVE_DATA_URL = c.toDataURL();
  return _DEFAULT_STEVE_DATA_URL;
}

let _skinImageObj = null;
let _skinHeadYaw = 0;
let _skinHeadPitch = 0;
let _skinHeadYawTarget = 0;
let _skinHeadPitchTarget = 0;
let _skinCanvasRaf = 0;
let _skinIdleRaf = 0;
let _skinAnimStartTs = performance.now();
let _skinAction = "idle";
let _skinActionStart = 0;
let _skinNextActionAt = performance.now() + 5000 + Math.random() * 2000;
let _skinDragging = false;

function _readSkinPixels(img) {
  const c = document.createElement("canvas");
  c.width = img.width || 64;
  c.height = img.height || 64;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  return { w: c.width, h: c.height, data };
}

function _shadeHex(r, g, b, a, shade) {
  if (a < 10) return null;
  const rr = Math.round(r * shade);
  const gg = Math.round(g * shade);
  const bb = Math.round(b * shade);
  return a >= 250 ? `rgb(${rr},${gg},${bb})` : `rgba(${rr},${gg},${bb},${(a / 255).toFixed(2)})`;
}

function _rotPoint(x, y, z, yawRad, pitchRad, rollRad = 0) {

  let x0 = x, y0 = y;
  if (rollRad) {
    const cr = Math.cos(rollRad), sr = Math.sin(rollRad);
    x0 = x * cr - y * sr;
    y0 = x * sr + y * cr;
  }
  const cy = Math.cos(yawRad), sy = Math.sin(yawRad);
  const x1 = x0 * cy + z * sy;
  const z1 = -x0 * sy + z * cy;
  const cp = Math.cos(pitchRad), sp = Math.sin(pitchRad);
  const y2 = y0 * cp - z1 * sp;
  const z2 = y0 * sp + z1 * cp;
  return [x1, y2, z2];
}

function _buildBoxFaces(x0, y0, z0, bw, bh, bd, uvs, px, partRot, baseRot, camDist, isOverlay = false, bodyOffsetY = 0) {
  const x1 = x0 + bw, y1 = y0 + bh, z1 = z0 + bd;
  const faceDefs = [
    ["front",  [[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]], [0,0,1],  1.00],
    ["back",   [[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]], [0,0,-1], 0.88],
    ["right",  [[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0]], [-1,0,0], 0.82],
    ["left",   [[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]], [1,0,0],  0.86],
    ["top",    [[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1]], [0,-1,0], 0.94],
    ["bottom", [[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0]], [0,1,0],  0.68],
  ];
  const out = [];
  for (const [k, corners, norm, shade] of faceDefs) {
    const uv = uvs[k];
    if (!uv) continue;
    let [nx, ny, nz] = norm;
    let rCorners = corners.map(([cx, cy, cz]) => [cx, cy, cz]);
    if (partRot) {
      const [px0, py0, pz0, pYaw, pPitch, pRoll = 0] = partRot;
      rCorners = rCorners.map(([cx, cy, cz]) => {
        const [rx, ry, rz] = _rotPoint(cx - px0, cy - py0, cz - pz0, pYaw, pPitch, pRoll);
        return [rx + px0, ry + py0, rz + pz0];
      });
      [nx, ny, nz] = _rotPoint(nx, ny, nz, pYaw, pPitch, pRoll);
    }
    if (bodyOffsetY) {
      rCorners = rCorners.map(([cx, cy, cz]) => [cx, cy + bodyOffsetY, cz]);
    }
    const [bYaw, bPitch] = baseRot;
    rCorners = rCorners.map(([cx, cy, cz]) => _rotPoint(cx, cy, cz, bYaw, bPitch));
    const [rnx, rny, rnz] = _rotPoint(nx, ny, nz, bYaw, bPitch);
    const fcx = (rCorners[0][0] + rCorners[1][0] + rCorners[2][0] + rCorners[3][0]) / 4;
    const fcy = (rCorners[0][1] + rCorners[1][1] + rCorners[2][1] + rCorners[3][1]) / 4;
    const fcz = (rCorners[0][2] + rCorners[1][2] + rCorners[2][2] + rCorners[3][2]) / 4;
    const viewDot = (0 - fcx) * rnx + (0 - fcy) * rny + (camDist - fcz) * rnz;
    if (viewDot <= 0) continue;
    const avgZ = fcz + (isOverlay ? 0.05 : 0);
    out.push({ corners: rCorners, uv, shade, avgZ, px });
  }
  return out;
}

function _computeSkinPose(now) {
  const animOn = state?.config?.animations_enabled !== false;
  const pose = {
    bodyY: 0,
    bodyYaw: 0,
    headYaw: 0,
    headPitch: 0,
    rArmPitch: 0,
    rArmRoll: 0,
    lArmPitch: 0,
    lArmRoll: 0,
    rLegPitch: 0,
    lLegPitch: 0,
  };
  if (!animOn) return pose;

  const t = (now - _skinAnimStartTs) / 1000;

  pose.bodyY = Math.sin(t * 2.1) * 0.16;
  pose.rArmRoll = 0.05 + Math.sin(t * 1.9) * 0.03;
  pose.lArmRoll = -(0.05 + Math.sin(t * 1.9) * 0.03);
  pose.rArmPitch = Math.sin(t * 1.25) * 0.04;
  pose.lArmPitch = -Math.sin(t * 1.25) * 0.04;

  if (_skinAction === "idle" && now >= _skinNextActionAt) {
    const roll = Math.random();
    _skinAction = roll < 0.36 ? "wave" : (roll < 0.62 ? "look" : (roll < 0.84 ? "hop" : "spin"));
    _skinActionStart = now;
  }

  const dt = (now - _skinActionStart) / 1000;
  if (_skinAction === "wave") {
    const dur = 2.6;
    if (dt >= dur) {
      _skinAction = "idle";
      _skinNextActionAt = now + 5000 + Math.random() * 2000;
    } else {
      const env = dt < 0.35 ? dt / 0.35 : (dt > dur - 0.4 ? (dur - dt) / 0.4 : 1);
      const smooth = env * env * (3 - 2 * env);
      pose.rArmPitch += smooth * 0.25;
      pose.rArmRoll = 0.06 + smooth * (2.35 + Math.sin(dt * 10.5) * 0.28);
      pose.headYaw += smooth * 0.12;
      pose.headPitch += smooth * -0.06;
    }
  } else if (_skinAction === "look") {
    const dur = 2.8;
    if (dt >= dur) {
      _skinAction = "idle";
      _skinNextActionAt = now + 5000 + Math.random() * 2000;
    } else {
      pose.headYaw += Math.sin((dt / dur) * Math.PI * 2) * 0.42;
      pose.headPitch += Math.sin((dt / dur) * Math.PI) * -0.08;
    }
  } else if (_skinAction === "hop") {
    const dur = 0.9;
    if (dt >= dur) {
      _skinAction = "idle";
      _skinNextActionAt = now + 5000 + Math.random() * 2000;
    } else {
      const p = dt / dur;
      const bounce = Math.sin(p * Math.PI);
      pose.bodyY -= bounce * 2.2;
      pose.rArmRoll += bounce * 0.45;
      pose.lArmRoll -= bounce * 0.45;
      pose.rLegPitch = bounce * 0.22;
      pose.lLegPitch = -bounce * 0.22;
    }
  } else if (_skinAction === "spin") {
    const dur = 1.25;
    if (dt >= dur) {
      _skinAction = "idle";
      _skinNextActionAt = now + 5000 + Math.random() * 2000;
    } else {
      const p = dt / dur;
      const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      pose.bodyYaw = ease * 360;
      pose.bodyY -= Math.sin(p * Math.PI) * 1.1;
      pose.rArmRoll += Math.sin(p * Math.PI) * 0.65;
      pose.lArmRoll -= Math.sin(p * Math.PI) * 0.65;
    }
  }
  return pose;
}

function _drawSkinToCanvas(canvas, px, isSlim, yawDeg, pitchDeg, headYawDeg, headPitchDeg) {
  if (!canvas || !px || !canvas.offsetParent) return;
  const host = canvas.parentElement;
  const rect = canvas.getBoundingClientRect();
  const hRect = host ? host.getBoundingClientRect() : null;
  const cw = Math.max(120, Math.round((rect && rect.width) || (hRect && hRect.width) || 160));
  const ch = Math.max(160, Math.round((rect && rect.height) || (hRect && hRect.height) || 260));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const bw = Math.round(cw * dpr);
  const bh = Math.round(ch * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.imageSmoothingEnabled = false;

  const isHero = host?.id === "heroSkinRig";
  const baseScale = isHero ? (ch * 0.58) / 32.75 : (ch * 0.70) / 32;
  const scale = baseScale * (window._skinZoom || 1);
  const cx = cw / 2;
  const cy = isHero ? ch * 0.46 : ch / 2 - 0.8 * scale;
  const camDist = 96;

  const pose = _computeSkinPose(performance.now());
  const baseRot = [((yawDeg + (pose.bodyYaw || 0)) * Math.PI) / 180, (pitchDeg * Math.PI) / 180];
  const headRot = [0, -8, 0, ((headYawDeg * Math.PI) / 180) + pose.headYaw, ((-headPitchDeg * Math.PI) / 180) + pose.headPitch];
  const isModern = px.h >= 64;
  const aw = isSlim ? 3 : 4;
  const rArmRot = [-4 - aw / 2, -7.5, 0, 0, pose.rArmPitch, pose.rArmRoll];
  const lArmRot = [4 + aw / 2, -7.5, 0, 0, pose.lArmPitch, pose.lArmRoll];
  const rLegRot = [-2, 4, 0, 0, pose.rLegPitch, 0];
  const lLegRot = [2, 4, 0, 0, pose.lLegPitch, 0];
  const by = pose.bodyY;

  const uv = (x, y, w, h, flipX = false) => ({ x, y, w, h, flipX });
  const parts = [];
  parts.push(..._buildBoxFaces(-4, -16, -4, 8, 8, 8, {
    front: uv(8,8,8,8), back: uv(24,8,8,8), right: uv(0,8,8,8), left: uv(16,8,8,8), top: uv(8,0,8,8), bottom: uv(16,0,8,8)
  }, px, headRot, baseRot, camDist, false, by));
  if (window._skinShowOuter !== false) {
    parts.push(..._buildBoxFaces(-4.5, -16.5, -4.5, 9, 9, 9, {
      front: uv(40,8,8,8), back: uv(56,8,8,8), right: uv(32,8,8,8), left: uv(48,8,8,8), top: uv(40,0,8,8), bottom: uv(48,0,8,8)
    }, px, headRot, baseRot, camDist, true, by));
  }
  parts.push(..._buildBoxFaces(-4, -8, -2, 8, 12, 4, {
    front: uv(20,20,8,12), back: uv(32,20,8,12), right: uv(16,20,4,12), left: uv(28,20,4,12), top: uv(20,16,8,4), bottom: uv(28,16,8,4)
  }, px, null, baseRot, camDist, false, by));
  parts.push(..._buildBoxFaces(-4 - aw, -8, -2, aw, 12, 4, {
    front: uv(44,20,aw,12), back: uv(44+aw+4,20,aw,12), right: uv(40,20,4,12), left: uv(44+aw,20,4,12), top: uv(44,16,aw,4), bottom: uv(44+aw,16,aw,4)
  }, px, rArmRot, baseRot, camDist, false, by));
  parts.push(..._buildBoxFaces(4, -8, -2, aw, 12, 4, isModern ? {
    front: uv(36,52,aw,12), back: uv(36+aw+4,52,aw,12), right: uv(32,52,4,12), left: uv(36+aw,52,4,12), top: uv(36,48,aw,4), bottom: uv(36+aw,48,aw,4)
  } : {
    front: uv(44,20,aw,12,true), back: uv(44+aw+4,20,aw,12,true), right: uv(44+aw,20,4,12,true), left: uv(40,20,4,12,true), top: uv(44,16,aw,4,true), bottom: uv(44+aw,16,aw,4,true)
  }, px, lArmRot, baseRot, camDist, false, by));
  parts.push(..._buildBoxFaces(-4, 4, -2, 4, 12, 4, isModern ? {
    front: uv(4,20,4,12), back: uv(12,20,4,12), right: uv(0,20,4,12), left: uv(8,20,4,12), top: uv(4,16,4,4), bottom: uv(8,16,4,4)
  } : {
    front: uv(4,20,4,12), back: uv(12,20,4,12), right: uv(0,20,4,12), left: uv(8,20,4,12), top: uv(4,16,4,4), bottom: uv(8,16,4,4)
  }, px, rLegRot, baseRot, camDist, false, by));
  parts.push(..._buildBoxFaces(0, 4, -2, 4, 12, 4, isModern ? {
    front: uv(20,52,4,12), back: uv(28,52,4,12), right: uv(16,52,4,12), left: uv(24,52,4,12), top: uv(20,48,4,4), bottom: uv(24,48,4,4)
  } : {
    front: uv(4,20,4,12,true), back: uv(12,20,4,12,true), right: uv(8,20,4,12,true), left: uv(0,20,4,12,true), top: uv(4,16,4,4,true), bottom: uv(8,16,4,4,true)
  }, px, lLegRot, baseRot, camDist, false, by));

  if (isModern && window._skinShowOuter !== false) {

    parts.push(..._buildBoxFaces(-4.25, -8.25, -2.25, 8.5, 12.5, 4.5, {
      front: uv(20,36,8,12), back: uv(32,36,8,12), right: uv(16,36,4,12), left: uv(28,36,4,12), top: uv(20,32,8,4), bottom: uv(28,32,8,4)
    }, px, null, baseRot, camDist, true, by));

    parts.push(..._buildBoxFaces(-4 - aw - 0.25, -8.25, -2.25, aw + 0.5, 12.5, 4.5, {
      front: uv(44,36,aw,12), back: uv(44+aw+4,36,aw,12), right: uv(40,36,4,12), left: uv(44+aw,36,4,12), top: uv(44,32,aw,4), bottom: uv(44+aw,32,aw,4)
    }, px, rArmRot, baseRot, camDist, true, by));

    parts.push(..._buildBoxFaces(3.75, -8.25, -2.25, aw + 0.5, 12.5, 4.5, {
      front: uv(52,52,aw,12), back: uv(52+aw+4,52,aw,12), right: uv(48,52,4,12), left: uv(52+aw,52,4,12), top: uv(52,48,aw,4), bottom: uv(52+aw,48,aw,4)
    }, px, lArmRot, baseRot, camDist, true, by));

    parts.push(..._buildBoxFaces(-4.25, 3.75, -2.25, 4.5, 12.5, 4.5, {
      front: uv(4,36,4,12), back: uv(12,36,4,12), right: uv(0,36,4,12), left: uv(8,36,4,12), top: uv(4,32,4,4), bottom: uv(8,32,4,4)
    }, px, rLegRot, baseRot, camDist, true, by));

    parts.push(..._buildBoxFaces(-0.25, 3.75, -2.25, 4.5, 12.5, 4.5, {
      front: uv(4,52,4,12), back: uv(12,52,4,12), right: uv(0,52,4,12), left: uv(8,52,4,12), top: uv(4,48,4,4), bottom: uv(8,48,4,4)
    }, px, lLegRot, baseRot, camDist, true, by));
  }

  if (window._activeCapePx && window._skinShowCape !== false) {
    const capeSway = (state?.config?.animations_enabled !== false)
      ? Math.sin((performance.now() - _skinAnimStartTs) / 1000 * 2.1) * 0.045
      : 0;
    const capeRot = [0, -7.8, -2.1, 0, -(0.16 + capeSway), 0];
    parts.push(..._buildBoxFaces(-5, -8, -3.1, 10, 16, 1, {
      front: uv(12, 1, 10, 16),
      back: uv(1, 1, 10, 16),
      right: uv(0, 1, 1, 16),
      left: uv(11, 1, 1, 16),
      top: uv(1, 0, 10, 1),
      bottom: uv(11, 0, 10, 1),
    }, window._activeCapePx, capeRot, baseRot, camDist, false, by));
  }

  parts.sort((a, b) => a.avgZ - b.avgZ);

  const proj = (pt) => {
    const k = camDist / (camDist - pt[2]);
    return [cx + pt[0] * scale * k, cy + pt[1] * scale * k];
  };
  const bilerp = (c0, c1, c2, c3, u, v) => {
    const tx = c0[0] + (c1[0] - c0[0]) * u;
    const ty = c0[1] + (c1[1] - c0[1]) * u;
    const tz = c0[2] + (c1[2] - c0[2]) * u;
    const bx = c3[0] + (c2[0] - c3[0]) * u;
    const by = c3[1] + (c2[1] - c3[1]) * u;
    const bz = c3[2] + (c2[2] - c3[2]) * u;
    return [tx + (bx - tx) * v, ty + (by - ty) * v, tz + (bz - tz) * v];
  };

  let lastCol = "";
  for (const f of parts) {
    const fpx = f.px || px;
    const [c0, c1, c2, c3] = f.corners;
    const { x: ux, y: uy, w: uw, h: uh, flipX } = f.uv;
    for (let j = 0; j < uh; j++) {
      const v0 = j / uh, v1 = (j + 1) / uh;
      for (let i = 0; i < uw; i++) {
        const sx = flipX ? ux + (uw - 1 - i) : ux + i;
        const sy = uy + j;
        if (sx < 0 || sy < 0 || sx >= fpx.w || sy >= fpx.h) continue;
        const idx = (sy * fpx.w + sx) * 4;
        const col = _shadeHex(fpx.data[idx], fpx.data[idx + 1], fpx.data[idx + 2], fpx.data[idx + 3], f.shade);
        if (!col) continue;
        const u0 = i / uw, u1 = (i + 1) / uw;
        const p0 = proj(bilerp(c0, c1, c2, c3, u0, v0));
        const p1 = proj(bilerp(c0, c1, c2, c3, u1, v0));
        const p2 = proj(bilerp(c0, c1, c2, c3, u1, v1));
        const p3 = proj(bilerp(c0, c1, c2, c3, u0, v1));
        if (col !== lastCol) {
          ctx.fillStyle = col;
          ctx.strokeStyle = col;
          lastCol = col;
        }
        ctx.lineWidth = 0.55;
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }
}

function _ensureSkinCanvas(containerId) {
  const el = document.getElementById(containerId);
  if (!el) return null;
  let canvas = el.querySelector("canvas.mc-skin-canvas");
  if (!canvas) {
    el.innerHTML = "";
    el.style.width = "100%";
    el.style.height = "100%";
    el.style.transform = "none";
    el.style.display = "flex";
    el.style.alignItems = "center";
    el.style.justifyContent = "center";
    canvas = document.createElement("canvas");
    canvas.className = "mc-skin-canvas";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.pointerEvents = "none";
    el.appendChild(canvas);
  }
  return canvas;
}

function _scheduleSkinRedraw() {
  if (_skinCanvasRaf || !_skinImageObj) return;
  _skinCanvasRaf = requestAnimationFrame(() => {
    _skinCanvasRaf = 0;
    const isSlim = (document.getElementById("skinModelSelect")?.value || "classic") === "slim";
    const c1 = _ensureSkinCanvas("heroSkinRig");
    const c2 = _ensureSkinCanvas("skin3dRig");
    if (c1) _drawSkinToCanvas(c1, _skinImageObj, isSlim, _skinYaw, _SKIN_PITCH, _skinHeadYaw, _skinHeadPitch);
    if (c2) _drawSkinToCanvas(c2, _skinImageObj, isSlim, _skinYaw, _SKIN_PITCH, _skinHeadYaw, _skinHeadPitch);
  });
}

function _startSkinIdleLoop() {
  if (_skinIdleRaf) return;
  let lastDraw = 0;
  const tick = (ts) => {
    _skinIdleRaf = requestAnimationFrame(tick);
    if (document.hidden || _skinDragging || !_skinImageObj) return;
    if (state?.config?.animations_enabled === false) return;
    if (ts - lastDraw < 16) return;
    const homeActive = document.getElementById("tab-home")?.classList.contains("active") && document.getElementById("instanceView")?.classList.contains("hidden");
    const skinsActive = document.getElementById("tab-skins")?.classList.contains("active");
    if (!homeActive && !skinsActive) return;
    const dYaw = _skinHeadYawTarget - _skinHeadYaw;
    const dPitch = _skinHeadPitchTarget - _skinHeadPitch;
    if (Math.abs(dYaw) >= 0.002) _skinHeadYaw += dYaw * 0.34;
    if (Math.abs(dPitch) >= 0.002) _skinHeadPitch += dPitch * 0.34;
    const heroCanvas = homeActive ? document.querySelector("#heroSkinRig canvas.mc-skin-canvas") : null;
    const sideCanvas = skinsActive ? document.querySelector("#skin3dRig canvas.mc-skin-canvas") : null;
    if (heroCanvas || sideCanvas) {
      lastDraw = ts;
      _scheduleSkinRedraw();
    }
  };
  _skinIdleRaf = requestAnimationFrame(tick);
}

function renderSkinPreview(dataUrl) {
  const srcUrl = dataUrl || _createDefaultSteveSkinDataUrl();
  const img = new Image();
  let _triedFallback = false;
  img.onerror = () => {
    if (!_triedFallback) {
      _triedFallback = true;
      img.src = _createDefaultSteveSkinDataUrl();
    }
  };
  img.onload = () => {
    if (!img.width || !img.height) {
      if (!_triedFallback) {
        _triedFallback = true;
        img.src = _createDefaultSteveSkinDataUrl();
      }
      return;
    }
    _skinImageObj = _readSkinPixels(img);
    _scheduleSkinRedraw();
    _startSkinIdleLoop();
  };
  img.src = srcUrl;
}

let _currentSkinDataUrl = "";
async function loadActiveSkin() {
  const acc = state.activeAccount;
  const badge = document.getElementById("skinAccBadge");
  const status = document.getElementById("skinStatus");
  const modelSel = document.getElementById("skinModelSelect");
  if (!acc) { renderSkinPreview(""); return; }
  if (badge) badge.textContent = acc.kind === "microsoft" ? "Microsoft" : (_currentDict().offline_lbl || "Offline");
  if (status) status.textContent = "";
  try {
    const res = await window.pywebview.api.get_account_skin(acc.id);
    if (res && res.ok && res.data_url) {
      _currentSkinDataUrl = res.data_url;
      if (modelSel && res.model) modelSel.value = res.model;
      renderSkinPreview(res.data_url);
    } else {
      _currentSkinDataUrl = "";
      renderSkinPreview("");
    }
  } catch {
    renderSkinPreview("");
  }
  if (typeof loadOfficialCapes === "function") loadOfficialCapes();
}

document.addEventListener("DOMContentLoaded", () => {
  if (state.activeAccount) loadActiveSkin();

  document.querySelectorAll("#accentPickerGrid .accent-swatch").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const a = btn.dataset.accent || "ice";
      state.config.accent_color = a;
      applyAccentColor(a);
      await window.pywebview.api.save_settings({ accent_color: a });
    });
  });

  document.getElementById("setAnimationsEnabled")?.addEventListener("change", async (e) => {
    const enabled = e.target.checked;
    state.config.animations_enabled = enabled;
    applyAnimations(enabled);
    await window.pywebview.api.save_settings({ animations_enabled: enabled });
  });

  document.getElementById("setSkipDeleteConfirm")?.addEventListener("change", async (e) => {
    const skip = e.target.checked;
    state.config.skip_delete_confirm = skip;
    await window.pywebview.api.save_settings({ skip_delete_confirm: skip });
  });

  const bindStage = (stageId) => {
    const stage = document.getElementById(stageId);
    if (!stage) return;
    let dragging = false, lx = 0;
    stage.addEventListener("mousedown", (e) => {
      if (e.target.closest("button, .hero-stage-cta, .hero-stage-skin-tools, .hero-inst-popover")) return;
      dragging = true; _skinDragging = true; lx = e.clientX;
      stage.classList.add("dragging");
    });
    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.08 : 0.08;
      _skinZoom = Math.max(0.75, Math.min(1.6, _skinZoom + delta));
      _scheduleSkinRedraw();
    }, { passive: false });
    window.addEventListener("mousemove", (e) => {
      if (dragging) {
        const dx = e.clientX - lx;
        lx = e.clientX;
        _skinYaw += dx * 0.9;
        _scheduleSkinRedraw();
      }
      const r = stage.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height * 0.34;
      const nx = Math.max(-28, Math.min(28, (e.clientX - cx) * 0.14));
      const ny = Math.max(-18, Math.min(18, (e.clientY - cy) * 0.1));
      _skinHeadYawTarget = Math.abs(nx) < 1.8 ? 0 : nx;
      _skinHeadPitchTarget = Math.abs(ny) < 1.8 ? 0 : ny;
      if (Math.abs(_skinHeadYawTarget - _skinHeadYaw) > 0.2 || Math.abs(_skinHeadPitchTarget - _skinHeadPitch) > 0.2) {
        _scheduleSkinRedraw();
      }
    });
    document.addEventListener("mouseleave", () => {
      _skinHeadYawTarget = 0;
      _skinHeadPitchTarget = 0;
      _scheduleSkinRedraw();
    });
    window.addEventListener("mouseup", () => {
      dragging = false;
      _skinDragging = false;
      stage.classList.remove("dragging");
    });
    stage.addEventListener("dblclick", (e) => {
      if (e.target.closest("button, .hero-stage-cta, .hero-stage-skin-tools")) return;
      _skinYaw = 0;
      _skinHeadYaw = 0;
      _skinHeadPitch = 0;
      _skinHeadYawTarget = 0;
      _skinHeadPitchTarget = 0;
      _skinZoom = 1;
      _scheduleSkinRedraw();
    });
  };
  bindStage("skin3dStage");
  bindStage("heroSkinStage");
  window.addEventListener("resize", _scheduleSkinRedraw);

  const skinInput = document.getElementById("skinFileInput");
  const modelSelEl = document.getElementById("skinModelSelect");
  const heroModelBtn = document.getElementById("heroSkinModelBtn");
  const syncHeroModelBtn = () => {
    if (!heroModelBtn) return;
    heroModelBtn.textContent = (modelSelEl?.value || "classic") === "slim" ? "Slim" : "Classic";
  };
  syncHeroModelBtn();
  heroModelBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (modelSelEl) {
      modelSelEl.value = modelSelEl.value === "slim" ? "classic" : "slim";
    }
    syncHeroModelBtn();
    renderSkinPreview(_currentSkinDataUrl);
  });
  document.getElementById("heroSkinRefreshBtn")?.addEventListener("click", async (e) => {
    e.stopPropagation();
    await loadActiveSkin();
    syncHeroModelBtn();
    showToast("Скин обновлён");
  });
  document.getElementById("uploadSkinBtn")?.addEventListener("click", () => { if (window.openSkinFormModal) window.openSkinFormModal(null); });
  modelSelEl?.addEventListener("change", () => {
    syncHeroModelBtn();
    renderSkinPreview(_currentSkinDataUrl);
  });
  skinInput?.addEventListener("change", () => {
    const file = skinInput.files && skinInput.files[0];
    if (!file || !state.activeAccount) return;
    const status = document.getElementById("skinStatus");
    if (status) status.textContent = "Загружаем скин...";
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || "");
      const model = document.getElementById("skinModelSelect")?.value || "classic";
      const skinName = (file.name || "Скин").replace(/\.png$/i, "");
      const res = await window.pywebview.api.save_account_skin(state.activeAccount.id, dataUrl, model);
      if (res && res.ok) {
        if (window.pywebview.api.add_skin_to_library) {
          await window.pywebview.api.add_skin_to_library(skinName, dataUrl, model);
        }
        _currentSkinDataUrl = dataUrl;
        renderSkinPreview(dataUrl);
        loadSkinLibrary(true);
        if (status) status.textContent = res.uploaded ? "Скин загружен в профиль Microsoft!" : "Скин сохранён в библиотеку!";
        showToast(res.uploaded ? "Скин обновлён в Microsoft!" : "Скин сохранён!");
      } else {
        if (status) status.textContent = (res && res.error) || "Не удалось сохранить скин";
        showToast((res && res.error) || "Ошибка загрузки скина");
      }
      skinInput.value = "";
    };
    reader.readAsDataURL(file);
  });
});

function _renderSkin3DCardCanvas(dataUrl, model) {
  const wrap = document.createElement("div");
  wrap.className = "skin-lib-3d-wrap";
  const c = document.createElement("canvas");
  c.width = 112;
  c.height = 148;
  wrap.appendChild(c);
  const img = new Image();
  img.onload = () => {
    try {
      const px = _readSkinPixels(img);
      const isSlim = String(model || "classic").toLowerCase() === "slim";

      const ctx = c.getContext("2d");
      const cw = 112, ch = 148;
      ctx.clearRect(0, 0, cw, ch);
      ctx.imageSmoothingEnabled = false;
      const scale = (ch * 0.72) / 32;
      const cx = cw / 2;
      const cy = ch / 2 - 0.6 * scale;
      const camDist = 96;
      const baseRot = [(-22 * Math.PI) / 180, (-6 * Math.PI) / 180];
      const headRot = [0, -8, 0, 0, 0];
      const isModern = px.h >= 64;
      const aw = isSlim ? 3 : 4;
      const rArmRot = [-4 - aw / 2, -7.5, 0, 0, 0, 0.05];
      const lArmRot = [4 + aw / 2, -7.5, 0, 0, 0, -0.05];
      const uv = (x, y, w, h, flipX = false) => ({ x, y, w, h, flipX });
      const parts = [];
      parts.push(..._buildBoxFaces(-4, -16, -4, 8, 8, 8, { front: uv(8,8,8,8), back: uv(24,8,8,8), right: uv(0,8,8,8), left: uv(16,8,8,8), top: uv(8,0,8,8), bottom: uv(16,0,8,8) }, px, headRot, baseRot, camDist, false, 0));
      parts.push(..._buildBoxFaces(-4.5, -16.5, -4.5, 9, 9, 9, { front: uv(40,8,8,8), back: uv(56,8,8,8), right: uv(32,8,8,8), left: uv(48,8,8,8), top: uv(40,0,8,8), bottom: uv(48,0,8,8) }, px, headRot, baseRot, camDist, true, 0));
      parts.push(..._buildBoxFaces(-4, -8, -2, 8, 12, 4, { front: uv(20,20,8,12), back: uv(32,20,8,12), right: uv(16,20,4,12), left: uv(28,20,4,12), top: uv(20,16,8,4), bottom: uv(28,16,8,4) }, px, null, baseRot, camDist, false, 0));
      parts.push(..._buildBoxFaces(-4 - aw, -8, -2, aw, 12, 4, { front: uv(44,20,aw,12), back: uv(44+aw+4,20,aw,12), right: uv(40,20,4,12), left: uv(44+aw,20,4,12), top: uv(44,16,aw,4), bottom: uv(44+aw,16,aw,4) }, px, rArmRot, baseRot, camDist, false, 0));
      parts.push(..._buildBoxFaces(4, -8, -2, aw, 12, 4, isModern ? { front: uv(36,52,aw,12), back: uv(36+aw+4,52,aw,12), right: uv(32,52,4,12), left: uv(36+aw,52,4,12), top: uv(36,48,aw,4), bottom: uv(36+aw,48,aw,4) } : { front: uv(44,20,aw,12,true), back: uv(44+aw+4,20,aw,12,true), right: uv(44+aw,20,4,12,true), left: uv(40,20,4,12,true), top: uv(44,16,aw,4,true), bottom: uv(44+aw,16,aw,4,true) }, px, lArmRot, baseRot, camDist, false, 0));
      parts.push(..._buildBoxFaces(-4, 4, -2, 4, 12, 4, { front: uv(4,20,4,12), back: uv(12,20,4,12), right: uv(0,20,4,12), left: uv(8,20,4,12), top: uv(4,16,4,4), bottom: uv(8,16,4,4) }, px, null, baseRot, camDist, false, 0));
      parts.push(..._buildBoxFaces(0, 4, -2, 4, 12, 4, isModern ? { front: uv(20,52,4,12), back: uv(28,52,4,12), right: uv(16,52,4,12), left: uv(24,52,4,12), top: uv(20,48,4,4), bottom: uv(24,48,4,4) } : { front: uv(4,20,4,12,true), back: uv(12,20,4,12,true), right: uv(8,20,4,12,true), left: uv(0,20,4,12,true), top: uv(4,16,4,4,true), bottom: uv(8,16,4,4,true) }, px, null, baseRot, camDist, false, 0));
      if (isModern) {
        parts.push(..._buildBoxFaces(-4.25, -8.25, -2.25, 8.5, 12.5, 4.5, { front: uv(20,36,8,12), back: uv(32,36,8,12), right: uv(16,36,4,12), left: uv(28,36,4,12), top: uv(20,32,8,4), bottom: uv(28,32,8,4) }, px, null, baseRot, camDist, true, 0));
        parts.push(..._buildBoxFaces(-4 - aw - 0.25, -8.25, -2.25, aw + 0.5, 12.5, 4.5, { front: uv(44,36,aw,12), back: uv(44+aw+4,36,aw,12), right: uv(40,36,4,12), left: uv(44+aw,36,4,12), top: uv(44,32,aw,4), bottom: uv(44+aw,32,aw,4) }, px, rArmRot, baseRot, camDist, true, 0));
        parts.push(..._buildBoxFaces(3.75, -8.25, -2.25, aw + 0.5, 12.5, 4.5, { front: uv(52,52,aw,12), back: uv(52+aw+4,52,aw,12), right: uv(48,52,4,12), left: uv(52+aw,52,4,12), top: uv(52,48,aw,4), bottom: uv(52+aw,48,aw,4) }, px, lArmRot, baseRot, camDist, true, 0));
        parts.push(..._buildBoxFaces(-4.25, 3.75, -2.25, 4.5, 12.5, 4.5, { front: uv(4,36,4,12), back: uv(12,36,4,12), right: uv(0,36,4,12), left: uv(8,36,4,12), top: uv(4,32,4,4), bottom: uv(8,32,4,4) }, px, null, baseRot, camDist, true, 0));
        parts.push(..._buildBoxFaces(-0.25, 3.75, -2.25, 4.5, 12.5, 4.5, { front: uv(4,52,4,12), back: uv(12,52,4,12), right: uv(0,52,4,12), left: uv(8,52,4,12), top: uv(4,48,4,4), bottom: uv(8,48,4,4) }, px, null, baseRot, camDist, true, 0));
      }
      parts.sort((a, b) => a.avgZ - b.avgZ);
      const proj = (pt) => { const k = camDist / (camDist - pt[2]); return [cx + pt[0] * scale * k, cy + pt[1] * scale * k]; };
      const bilerp = (c0, c1, c2, c3, u, v) => [
        c0[0] + (c1[0] - c0[0]) * u + (c3[0] + (c2[0] - c3[0]) * u - (c0[0] + (c1[0] - c0[0]) * u)) * v,
        c0[1] + (c1[1] - c0[1]) * u + (c3[1] + (c2[1] - c3[1]) * u - (c0[1] + (c1[1] - c0[1]) * u)) * v,
        c0[2] + (c1[2] - c0[2]) * u + (c3[2] + (c2[2] - c3[2]) * u - (c0[2] + (c1[2] - c0[2]) * u)) * v,
      ];
      for (const f of parts) {
        const [c0, c1, c2, c3] = f.corners;
        const { x: ux, y: uy, w: uw, h: uh, flipX } = f.uv;
        for (let j = 0; j < uh; j++) {
          const v0 = j / uh, v1 = (j + 1) / uh;
          for (let i = 0; i < uw; i++) {
            const sx = flipX ? ux + (uw - 1 - i) : ux + i;
            const sy = uy + j;
            if (sx < 0 || sy < 0 || sx >= px.w || sy >= px.h) continue;
            const idx = (sy * px.w + sx) * 4;
            const col = _shadeHex(px.data[idx], px.data[idx + 1], px.data[idx + 2], px.data[idx + 3], f.shade);
            if (!col) continue;
            const u0 = i / uw, u1 = (i + 1) / uw;
            const p0 = proj(bilerp(c0, c1, c2, c3, u0, v0));
            const p1 = proj(bilerp(c0, c1, c2, c3, u1, v0));
            const p2 = proj(bilerp(c0, c1, c2, c3, u1, v1));
            const p3 = proj(bilerp(c0, c1, c2, c3, u0, v1));
            ctx.fillStyle = col;
            ctx.strokeStyle = col;
            ctx.lineWidth = 0.6;
            ctx.beginPath();
            ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]);
            ctx.closePath(); ctx.fill(); ctx.stroke();
          }
        }
      }
    } catch {  }
  };
  img.src = dataUrl;
  return wrap;
}

function _closeAllSkinMenus() {
  document.querySelectorAll(".skin-act-menu").forEach((m) => m.classList.add("hidden"));
  document.querySelectorAll(".skin-lib-card-v2.menu-open").forEach((c) => c.classList.remove("menu-open"));
}

async function _applySkinFromCard(s) {
  if (!state.activeAccount || window._applyingSkin) return;
  const status = document.getElementById("skinStatus");
  const modelSel = document.getElementById("skinModelSelect");
  window._applyingSkin = true;
  if (status) status.textContent = "Загружаю скин...";
  try {
    const r = await window.pywebview.api.apply_library_skin(state.activeAccount.id, s.id);
    if (r && r.ok) {
      _currentSkinDataUrl = r.data_url || s.data_url || "";
      if (modelSel && r.model) modelSel.value = r.model;
      const heroModelBtn = document.getElementById("heroSkinModelBtn");
      if (heroModelBtn) heroModelBtn.textContent = (r.model === "slim" ? "Slim" : "Classic");
      renderSkinPreview(_currentSkinDataUrl);
      const msg = r.uploaded ? "Скин применён и загружен в Microsoft!" : (r.message || "Скин применён локально!");
      if (status) status.textContent = msg;
      showToast(r.uploaded ? `Применён и загружен: ${s.name}` : msg);
      document.querySelectorAll("#skinLibraryGrid .skin-lib-card-v2[data-skin-id]").forEach((el) => {
        el.classList.toggle("active", el.dataset.skinId === s.id);
      });
    } else if (r && r.error) {
      if (status) status.textContent = r.error;
      showToast(r.error);
    }
  } finally {
    window._applyingSkin = false;
  }
}

let _skinLibLoadedOnce = false;

window._activeCapePx = null;

function _loadCapePixels(srcUrl) {
  return new Promise((resolve) => {
    if (!srcUrl) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        resolve(_readSkinPixels(img));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = srcUrl;
  });
}

function _drawCapePreviewCanvas(canvas, capePx, yawDeg = 202, pitchDeg = -8) {
  if (!canvas || !capePx) return;
  const rect = canvas.parentElement?.getBoundingClientRect();
  const cw = Math.max(120, Math.round((rect && rect.width) || 180));
  const ch = Math.max(100, Math.round((rect && rect.height) || 136));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);
  ctx.imageSmoothingEnabled = false;

  const scale = (ch * 0.66) / 16;
  const cx = cw / 2;
  const cy = ch / 2;
  const camDist = 72;
  const baseRot = [(yawDeg * Math.PI) / 180, (pitchDeg * Math.PI) / 180];
  const uv = (x, y, w, h) => ({ x, y, w, h, flipX: false });
  const parts = _buildBoxFaces(-5, -8, -0.5, 10, 16, 1, {
    front: uv(12, 1, 10, 16),
    back: uv(1, 1, 10, 16),
    right: uv(0, 1, 1, 16),
    left: uv(11, 1, 1, 16),
    top: uv(1, 0, 10, 1),
    bottom: uv(11, 0, 10, 1),
  }, capePx, null, baseRot, camDist, false, 0);
  parts.sort((a, b) => a.avgZ - b.avgZ);

  const proj = (pt) => {
    const k = camDist / (camDist - pt[2]);
    return [cx + pt[0] * scale * k, cy + pt[1] * scale * k];
  };
  const bilerp = (c0, c1, c2, c3, u, v) => [
    (c0[0] + (c1[0] - c0[0]) * u) + ((c3[0] + (c2[0] - c3[0]) * u) - (c0[0] + (c1[0] - c0[0]) * u)) * v,
    (c0[1] + (c1[1] - c0[1]) * u) + ((c3[1] + (c2[1] - c3[1]) * u) - (c0[1] + (c1[1] - c0[1]) * u)) * v,
    (c0[2] + (c1[2] - c0[2]) * u) + ((c3[2] + (c2[2] - c3[2]) * u) - (c0[2] + (c1[2] - c0[2]) * u)) * v,
  ];
  for (const f of parts) {
    const [c0, c1, c2, c3] = f.corners;
    const { x: ux, y: uy, w: uw, h: uh } = f.uv;
    for (let j = 0; j < uh; j++) {
      const v0 = j / uh, v1 = (j + 1) / uh;
      for (let i = 0; i < uw; i++) {
        const sx = ux + i;
        const sy = uy + j;
        if (sx < 0 || sy < 0 || sx >= capePx.w || sy >= capePx.h) continue;
        const idx = (sy * capePx.w + sx) * 4;
        const col = _shadeHex(capePx.data[idx], capePx.data[idx + 1], capePx.data[idx + 2], capePx.data[idx + 3], f.shade);
        if (!col) continue;
        const u0 = i / uw, u1 = (i + 1) / uw;
        const p0 = proj(bilerp(c0, c1, c2, c3, u0, v0));
        const p1 = proj(bilerp(c0, c1, c2, c3, u1, v0));
        const p2 = proj(bilerp(c0, c1, c2, c3, u1, v1));
        const p3 = proj(bilerp(c0, c1, c2, c3, u0, v1));
        ctx.fillStyle = col;
        ctx.strokeStyle = col;
        ctx.lineWidth = 0.6;
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }
}

let _capesLoadedAccId = "";

async function loadOfficialCapes(force = false) {
  const grid = document.getElementById("officialCapesGrid");
  const unequipBtn = document.getElementById("unequipCapeBtn");
  if (!window.pywebview?.api?.get_official_capes) return;
  const accId = state.activeAccount?.id || "";
  if (!force && _capesLoadedAccId === accId && grid && grid.querySelectorAll(".cape-card").length > 0) {
    return;
  }
  try {
    const res = await window.pywebview.api.get_official_capes(Boolean(force));
    _capesLoadedAccId = accId;
    if (!res || !res.is_microsoft) {
      window._activeCapePx = null;
      _scheduleSkinRedraw();
      if (unequipBtn) unequipBtn.classList.add("hidden");
      if (grid) grid.innerHTML = `<div class="muted" style="font-size:12.5px;">Официальные плащи Mojang (видные всем игрокам) доступны только на лицензионном аккаунте Microsoft.</div>`;
      return;
    }
    const capes = Array.isArray(res.capes) ? res.capes : [];
    const activeCape = capes.find((c) => c.state === "ACTIVE");
    if (activeCape) {
      window._activeCapePx = await _loadCapePixels(activeCape.data_url || activeCape.url);
    } else {
      window._activeCapePx = null;
    }
    _scheduleSkinRedraw();
    if (!grid) return;
    if (!capes.length) {
      if (unequipBtn) unequipBtn.classList.add("hidden");
      grid.innerHTML = `<div class="muted" style="font-size:12.5px;">${esc(res.error || "На этом аккаунте Microsoft пока нет полученных официальных плащей.")}</div>`;
      return;
    }
    if (unequipBtn) {
      unequipBtn.classList.toggle("hidden", !activeCape);
      unequipBtn.onclick = async () => {
        unequipBtn.disabled = true;
        unequipBtn.textContent = "...";
        const r = await window.pywebview.api.set_official_cape("");
        unequipBtn.disabled = false;
        unequipBtn.textContent = _currentDict().cape_remove || "Снять плащ";
        if (r && r.ok) {
          window._activeCapePx = null;
          _scheduleSkinRedraw();
          showToast(r.message || "Плащ снят.");
          loadOfficialCapes(true);
        } else {
          showToast((r && r.error) || "Не удалось снять плащ");
        }
      };
    }
    grid.innerHTML = "";
    capes.forEach((c) => {
      const active = c.state === "ACTIVE";
      const src = c.data_url || c.url || "";
      const card = document.createElement("div");
      card.className = "cape-card" + (active ? " active" : "");
      card.innerHTML = `
        <div class="cape-preview"><canvas></canvas></div>
        <div class="cape-meta">
          <strong>${esc(c.alias)}</strong>
          <button type="button" class="${active ? "ghost-btn" : "primary-btn"}" style="padding:5px 10px;font-size:11.5px;">${active ? "Надет ✓" : "Надеть"}</button>
        </div>
      `;
      const prev = card.querySelector(".cape-preview");
      const cv = card.querySelector("canvas");
      const actBtn = card.querySelector("button");
      let cYaw = 202;
      _loadCapePixels(src).then((cpx) => {
        if (!cpx) {
          if (src) prev.innerHTML = `<img src="${esc(src)}" alt="${esc(c.alias)}" />`;
          return;
        }
        _drawCapePreviewCanvas(cv, cpx, cYaw);
        prev.addEventListener("mousedown", (e) => {
          let lx = e.clientX;
          e.preventDefault();
          const onMove = (ev) => {
            cYaw += (ev.clientX - lx) * 1.1;
            lx = ev.clientX;
            _drawCapePreviewCanvas(cv, cpx, cYaw);
          };
          const onUp = () => {
            window.removeEventListener("mousemove", onMove);
            window.removeEventListener("mouseup", onUp);
          };
          window.addEventListener("mousemove", onMove);
          window.addEventListener("mouseup", onUp);
        });
      });
      actBtn.onclick = async () => {
        if (active) return;
        actBtn.disabled = true;
        actBtn.textContent = "...";
        const r = await window.pywebview.api.set_official_cape(c.id);
        if (r && r.ok) {
          showToast(r.message || "Плащ надет!");
          loadOfficialCapes(true);
        } else {
          actBtn.disabled = false;
          actBtn.textContent = "Надеть";
          showToast((r && r.error) || "Не удалось надеть плащ");
        }
      };
      grid.appendChild(card);
    });
  } catch {
    if (unequipBtn) unequipBtn.classList.add("hidden");
    if (grid) grid.innerHTML = `<div class="muted" style="font-size:12.5px;">Не удалось загрузить плащи.</div>`;
  }
}

async function loadSkinLibrary(force = false) {
  loadOfficialCapes();
  const grid = document.getElementById("skinLibraryGrid");
  const countEl = document.getElementById("skinLibraryCount");
  if (!grid || !window.pywebview?.api?.get_skin_library) return;
  if (!force && _skinLibLoadedOnce && grid.querySelectorAll(".skin-lib-card-v2[data-skin-id]").length > 0) {
    grid.querySelectorAll(".skin-lib-card-v2[data-skin-id]").forEach((el) => {
      el.classList.toggle("active", !!(_currentSkinDataUrl && el.dataset.dataUrl && el.dataset.dataUrl === _currentSkinDataUrl));
    });
    return;
  }
  const dict = _currentDict();
  try {
    const res = await window.pywebview.api.get_skin_library();
    const skins = (res && res.ok && Array.isArray(res.skins)) ? res.skins : [];
    if (countEl) countEl.textContent = String(skins.length);
    grid.innerHTML = "";
    _skinLibLoadedOnce = true;

    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "skin-lib-card-v2 skin-lib-add-v2";
    addBtn.innerHTML = `<span class="add-circle">+</span><span class="skin-lib-name-v2">${esc(dict.skin_new_btn ? dict.skin_new_btn.replace(/^\+\s*/, "") : "Новый скин")}</span>`;
    addBtn.onclick = () => { if (window.openSkinFormModal) window.openSkinFormModal(null); };
    grid.appendChild(addBtn);

    skins.forEach((s) => {
      const card = document.createElement("div");
      card.dataset.skinId = s.id;
      card.dataset.dataUrl = s.data_url || "";
      const isActive = _currentSkinDataUrl && s.data_url && _currentSkinDataUrl === s.data_url;
      card.className = "skin-lib-card-v2" + (isActive ? " active" : "");

      const nm = document.createElement("div");
      nm.className = "skin-lib-name-v2";
      nm.textContent = s.name || (dict.skin_fallback || "Скин");
      card.appendChild(nm);

      card.appendChild(_renderSkin3DCardCanvas(s.data_url, s.model));

      const actions = document.createElement("div");
      actions.className = "skin-card-actions";

      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "skin-act-more";
      moreBtn.textContent = "···";
      actions.appendChild(moreBtn);

      const menu = document.createElement("div");
      menu.className = "skin-act-menu hidden";

      if (!s.builtin) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "danger";
        delBtn.textContent = dict.delete || "Удалить";
        delBtn.onclick = async (e) => {
          e.stopPropagation();
          _closeAllSkinMenus();
          const ok = await askConfirm(
            _t("skin_del_q", { name: s.name }),
            dict.skin_del_t || "Удаление скина",
            dict.delete || "Удалить"
          );
          if (!ok) return;
          await window.pywebview.api.delete_skin_from_library(s.id);
          showToast(_t("deleted_skin", { name: s.name }));
          loadSkinLibrary(true);
        };
        menu.appendChild(delBtn);
      }

      const dupBtn = document.createElement("button");
      dupBtn.type = "button";
      dupBtn.textContent = dict.skin_dup_btn || "Дублировать";
      dupBtn.onclick = async (e) => {
        e.stopPropagation();
        _closeAllSkinMenus();
        const dr = await window.pywebview.api.duplicate_skin_in_library(s.id);
        if (dr && dr.ok) { showToast(`Создана копия: ${s.name}`); loadSkinLibrary(true); }
        else showToast((dr && dr.error) || "Не удалось дублировать скин");
      };
      menu.appendChild(dupBtn);

      const paintBtn = document.createElement("button");
      paintBtn.type = "button";
      paintBtn.textContent = dict.skin_ed_open_card || "Рисовать в редакторе";
      paintBtn.onclick = (e) => { e.stopPropagation(); _closeAllSkinMenus(); if (window.openSkinEditorModal) window.openSkinEditorModal(s); };
      menu.appendChild(paintBtn);

      if (!s.builtin) {
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.textContent = dict.skin_edit_btn || "Редактировать";
        editBtn.onclick = (e) => {
          e.stopPropagation();
          _closeAllSkinMenus();
          if (window.openSkinFormModal) window.openSkinFormModal(s);
        };
        menu.appendChild(editBtn);
      }

      moreBtn.onclick = (e) => {
        e.stopPropagation();
        const wasHidden = menu.classList.contains("hidden");
        _closeAllSkinMenus();
        if (wasHidden) {
          menu.classList.remove("hidden");
          card.classList.add("menu-open");
        }
      };

      actions.appendChild(menu);
      card.appendChild(actions);

      card.onclick = () => _applySkinFromCard(s);

      if (!s.builtin) {
        card.draggable = true;
        card.addEventListener("dragstart", (e) => {
          window._dragSkinCard = card;
          card.classList.add("skin-dragging");
          try { e.dataTransfer.setData("text/plain", s.id); e.dataTransfer.effectAllowed = "move"; } catch {}
        });
        card.addEventListener("dragend", () => {
          card.classList.remove("skin-dragging");
          grid.querySelectorAll(".skin-drag-over").forEach((el) => el.classList.remove("skin-drag-over"));
          window._dragSkinCard = null;
        });
        card.addEventListener("dragover", (e) => {
          if (!window._dragSkinCard || window._dragSkinCard === card) return;
          e.preventDefault();
        });
        card.addEventListener("drop", async (e) => {
          e.preventDefault();
          grid.querySelectorAll(".skin-drag-over").forEach((el) => el.classList.remove("skin-drag-over"));
          const dragged = window._dragSkinCard;
          if (!dragged || dragged === card) return;
          const allCards = Array.from(grid.querySelectorAll(".skin-lib-card-v2[data-skin-id]"));
          const fromIdx = allCards.indexOf(dragged);
          const toIdx = allCards.indexOf(card);
          if (fromIdx < 0 || toIdx < 0) return;
          if (fromIdx < toIdx) {
            grid.insertBefore(dragged, card.nextSibling);
          } else {
            grid.insertBefore(dragged, card);
          }
          const orderedIds = Array.from(grid.querySelectorAll(".skin-lib-card-v2[data-skin-id]"))
            .map((el) => el.dataset.skinId)
            .filter((id) => id && !id.startsWith("_"));
          if (window.pywebview?.api?.reorder_skin_library) {
            await window.pywebview.api.reorder_skin_library(orderedIds);
          }
        });
      }

      grid.appendChild(card);
    });
  } catch {

  }
}

document.addEventListener("click", () => _closeAllSkinMenus());

document.addEventListener("DOMContentLoaded", () => {
  const modal = document.getElementById("skinFormModal");
  const titleEl = document.getElementById("skinFormTitle");
  const nameInp = document.getElementById("skinFormName");
  const modelSel = document.getElementById("skinFormModel");
  const pickBtn = document.getElementById("skinFormPickBtn");
  const fileInp = document.getElementById("skinFormFileInput");
  const fileNameEl = document.getElementById("skinFormFileName");
  const srcInp = document.getElementById("skinFormSourceInput");
  const fetchBtn = document.getElementById("skinFormFetchBtn");
  const previewBox = document.getElementById("skinFormPreviewBox");
  const saveBtn = document.getElementById("saveSkinFormBtn");
  const closeBtn = document.getElementById("closeSkinFormBtn");
  const cancelBtn = document.getElementById("cancelSkinFormBtn");

  let _editingSkin = null;
  let _pickedDataUrl = "";
  let _formPreviewYaw = -22;
  let _formPreviewPx = null;

  const _drawFormPreview = () => {
    if (!previewBox) return;
    if (!_formPreviewPx) {
      const emptyTxt = _currentDict().skin_preview_empty || "3D-превью появится после выбора .png";
      previewBox.innerHTML = `<span class="muted">${emptyTxt}</span>`;
      return;
    }
    let cv = previewBox.querySelector("canvas");
    if (!cv) {
      previewBox.innerHTML = "";
      cv = document.createElement("canvas");
      previewBox.appendChild(cv);
    }
    const rect = previewBox.getBoundingClientRect();
    const cw = Math.max(150, Math.round(rect.width || 170));
    const ch = Math.max(190, Math.round(rect.height || 210));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) {
      cv.width = Math.round(cw * dpr);
      cv.height = Math.round(ch * dpr);
    }
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = false;
    const isSlim = (modelSel?.value || "classic") === "slim";
    const scale = (ch * 0.72) / 32;
    const cx = cw / 2, cy = ch / 2 - 0.5 * scale, camDist = 96;
    const baseRot = [(_formPreviewYaw * Math.PI) / 180, (-6 * Math.PI) / 180];
    const px = _formPreviewPx;
    const isModern = px.h >= 64;
    const aw = isSlim ? 3 : 4;
    const uv = (x, y, w, h, flipX = false) => ({ x, y, w, h, flipX });
    const parts = [];
    parts.push(..._buildBoxFaces(-4, -16, -4, 8, 8, 8, { front: uv(8,8,8,8), back: uv(24,8,8,8), right: uv(0,8,8,8), left: uv(16,8,8,8), top: uv(8,0,8,8), bottom: uv(16,0,8,8) }, px, null, baseRot, camDist, false, 0));
    parts.push(..._buildBoxFaces(-4.5, -16.5, -4.5, 9, 9, 9, { front: uv(40,8,8,8), back: uv(56,8,8,8), right: uv(32,8,8,8), left: uv(48,8,8,8), top: uv(40,0,8,8), bottom: uv(48,0,8,8) }, px, null, baseRot, camDist, true, 0));
    parts.push(..._buildBoxFaces(-4, -8, -2, 8, 12, 4, { front: uv(20,20,8,12), back: uv(32,20,8,12), right: uv(16,20,4,12), left: uv(28,20,4,12), top: uv(20,16,8,4), bottom: uv(28,16,8,4) }, px, null, baseRot, camDist, false, 0));
    parts.push(..._buildBoxFaces(-4 - aw, -8, -2, aw, 12, 4, { front: uv(44,20,aw,12), back: uv(44+aw+4,20,aw,12), right: uv(40,20,4,12), left: uv(44+aw,20,4,12), top: uv(44,16,aw,4), bottom: uv(44+aw,16,aw,4) }, px, null, baseRot, camDist, false, 0));
    parts.push(..._buildBoxFaces(4, -8, -2, aw, 12, 4, isModern ? { front: uv(36,52,aw,12), back: uv(36+aw+4,52,aw,12), right: uv(32,52,4,12), left: uv(36+aw,52,4,12), top: uv(36,48,aw,4), bottom: uv(36+aw,48,aw,4) } : { front: uv(44,20,aw,12,true), back: uv(44+aw+4,20,aw,12,true), right: uv(44+aw,20,4,12,true), left: uv(40,20,4,12,true), top: uv(44,16,aw,4,true), bottom: uv(44+aw,16,aw,4,true) }, px, null, baseRot, camDist, false, 0));
    parts.push(..._buildBoxFaces(-4, 4, -2, 4, 12, 4, { front: uv(4,20,4,12), back: uv(12,20,4,12), right: uv(0,20,4,12), left: uv(8,20,4,12), top: uv(4,16,4,4), bottom: uv(8,16,4,4) }, px, null, baseRot, camDist, false, 0));
    parts.push(..._buildBoxFaces(0, 4, -2, 4, 12, 4, isModern ? { front: uv(20,52,4,12), back: uv(28,52,4,12), right: uv(16,52,4,12), left: uv(24,52,4,12), top: uv(20,48,4,4), bottom: uv(24,48,4,4) } : { front: uv(4,20,4,12,true), back: uv(12,20,4,12,true), right: uv(8,20,4,12,true), left: uv(0,20,4,12,true), top: uv(4,16,4,4,true), bottom: uv(8,16,4,4,true) }, px, null, baseRot, camDist, false, 0));
    if (isModern) {
      parts.push(..._buildBoxFaces(-4.25, -8.25, -2.25, 8.5, 12.5, 4.5, { front: uv(20,36,8,12), back: uv(32,36,8,12), right: uv(16,36,4,12), left: uv(28,36,4,12), top: uv(20,32,8,4), bottom: uv(28,32,8,4) }, px, null, baseRot, camDist, true, 0));
      parts.push(..._buildBoxFaces(-4 - aw - 0.25, -8.25, -2.25, aw + 0.5, 12.5, 4.5, { front: uv(44,36,aw,12), back: uv(44+aw+4,36,aw,12), right: uv(40,36,4,12), left: uv(44+aw,36,4,12), top: uv(44,32,aw,4), bottom: uv(44+aw,32,aw,4) }, px, null, baseRot, camDist, true, 0));
      parts.push(..._buildBoxFaces(3.75, -8.25, -2.25, aw + 0.5, 12.5, 4.5, { front: uv(52,52,aw,12), back: uv(52+aw+4,52,aw,12), right: uv(48,52,4,12), left: uv(52+aw,52,4,12), top: uv(52,48,aw,4), bottom: uv(52+aw,48,aw,4) }, px, null, baseRot, camDist, true, 0));
      parts.push(..._buildBoxFaces(-4.25, 3.75, -2.25, 4.5, 12.5, 4.5, { front: uv(4,36,4,12), back: uv(12,36,4,12), right: uv(0,36,4,12), left: uv(8,36,4,12), top: uv(4,32,4,4), bottom: uv(8,32,4,4) }, px, null, baseRot, camDist, true, 0));
      parts.push(..._buildBoxFaces(-0.25, 3.75, -2.25, 4.5, 12.5, 4.5, { front: uv(4,52,4,12), back: uv(12,52,4,12), right: uv(0,52,4,12), left: uv(8,52,4,12), top: uv(4,48,4,4), bottom: uv(8,48,4,4) }, px, null, baseRot, camDist, true, 0));
    }
    parts.sort((a, b) => a.avgZ - b.avgZ);
    const proj = (pt) => { const k = camDist / (camDist - pt[2]); return [cx + pt[0] * scale * k, cy + pt[1] * scale * k]; };
    const bilerp = (c0, c1, c2, c3, u, v) => [
      (c0[0] + (c1[0] - c0[0]) * u) + ((c3[0] + (c2[0] - c3[0]) * u) - (c0[0] + (c1[0] - c0[0]) * u)) * v,
      (c0[1] + (c1[1] - c0[1]) * u) + ((c3[1] + (c2[1] - c3[1]) * u) - (c0[1] + (c1[1] - c0[1]) * u)) * v,
      (c0[2] + (c1[2] - c0[2]) * u) + ((c3[2] + (c2[2] - c3[2]) * u) - (c0[2] + (c1[2] - c0[2]) * u)) * v,
    ];
    for (const f of parts) {
      const [c0, c1, c2, c3] = f.corners;
      const { x: ux, y: uy, w: uw, h: uh, flipX } = f.uv;
      for (let j = 0; j < uh; j++) {
        const v0 = j / uh, v1 = (j + 1) / uh;
        for (let i = 0; i < uw; i++) {
          const sx = flipX ? ux + (uw - 1 - i) : ux + i;
          const sy = uy + j;
          if (sx < 0 || sy < 0 || sx >= px.w || sy >= px.h) continue;
          const idx = (sy * px.w + sx) * 4;
          const col = _shadeHex(px.data[idx], px.data[idx + 1], px.data[idx + 2], px.data[idx + 3], f.shade);
          if (!col) continue;
          const u0 = i / uw, u1 = (i + 1) / uw;
          const p0 = proj(bilerp(c0, c1, c2, c3, u0, v0));
          const p1 = proj(bilerp(c0, c1, c2, c3, u1, v0));
          const p2 = proj(bilerp(c0, c1, c2, c3, u1, v1));
          const p3 = proj(bilerp(c0, c1, c2, c3, u0, v1));
          ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = 0.55;
          ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]); ctx.closePath();
          ctx.fill(); ctx.stroke();
        }
      }
    }
  };

  const _loadFormPreviewUrl = (url) => {
    if (!url) { _formPreviewPx = null; _drawFormPreview(); return; }
    const im = new Image();
    im.onload = () => {
      try { _formPreviewPx = _readSkinPixels(im); } catch { _formPreviewPx = null; }
      _drawFormPreview();
    };
    im.onerror = () => { _formPreviewPx = null; _drawFormPreview(); };
    im.src = url;
  };

  previewBox?.addEventListener("mousedown", (e) => {
    if (!_formPreviewPx) return;
    let lx = e.clientX;
    e.preventDefault();
    const onMove = (ev) => {
      _formPreviewYaw += (ev.clientX - lx) * 1.1;
      lx = ev.clientX;
      _drawFormPreview();
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  });
  modelSel?.addEventListener("change", _drawFormPreview);

  const hide = () => modal?.classList.add("hidden");
  window.openSkinFormModal = (skinObj) => {
    const dict = _currentDict();
    _editingSkin = skinObj || null;
    _pickedDataUrl = "";
    _formPreviewYaw = -22;
    if (titleEl) titleEl.textContent = skinObj ? (dict.skin_edit_title || "Редактировать скин") : (dict.skin_new_title || "Новый скин");
    if (nameInp) nameInp.value = skinObj ? (skinObj.name || "") : "";
    if (modelSel) {
      modelSel.value = skinObj ? (skinObj.model || "classic") : "classic";
      modelSel.disabled = false;
      modelSel.style.opacity = "";
      modelSel.style.cursor = "";
      modelSel.title = "";
    }
    if (fileNameEl) fileNameEl.textContent = skinObj ? (dict.skin_keep_file || "Текущий файл") : "—";
    if (fileInp) fileInp.value = "";
    if (srcInp) srcInp.value = "";
    modal?.classList.remove("hidden");
    _loadFormPreviewUrl(skinObj ? (skinObj.data_url || "") : "");
    setTimeout(() => nameInp?.focus(), 50);
  };

  pickBtn?.addEventListener("click", () => fileInp?.click());
  fileInp?.addEventListener("change", () => {
    const file = fileInp.files && fileInp.files[0];
    if (!file) return;
    if (modelSel) {
      modelSel.disabled = false;
      modelSel.style.opacity = "";
      modelSel.style.cursor = "";
      modelSel.title = "";
    }
    if (fileNameEl) fileNameEl.textContent = file.name;
    const reader = new FileReader();
    reader.onload = () => {
      _pickedDataUrl = String(reader.result || "");
      _loadFormPreviewUrl(_pickedDataUrl);
    };
    reader.readAsDataURL(file);
  });

  const _fetchSkinSource = async () => {
    const src = (srcInp?.value || "").trim();
    if (!src) {
      showToast("Введите ник игрока или ссылку на .png");
      srcInp?.focus();
      return;
    }
    const prevText = fetchBtn ? fetchBtn.textContent : "";
    if (fetchBtn) {
      fetchBtn.disabled = true;
      fetchBtn.textContent = "...";
    }
    try {
      const r = await window.pywebview.api.fetch_skin_from_source(src);
      if (!r || !r.ok) {
        showToast((r && r.error) || "Не удалось загрузить скин");
        return;
      }
      _pickedDataUrl = r.data_url || "";
      if (modelSel && r.model) {
        modelSel.value = r.model;
        modelSel.disabled = true;
        modelSel.style.opacity = "0.65";
        modelSel.style.cursor = "not-allowed";
        modelSel.title = r.model === "slim"
          ? "Фиксировано для этого скина (Slim — 3px)"
          : "Фиксировано для этого скина (Classic — 4px)";
      }
      if (nameInp && !nameInp.value.trim() && r.name) nameInp.value = r.name;
      if (fileNameEl) fileNameEl.textContent = r.name ? `${r.name}.png` : "URL .png";
      _loadFormPreviewUrl(_pickedDataUrl);
    } catch (err) {
      showToast("Ошибка загрузки скина");
    } finally {
      if (fetchBtn) {
        fetchBtn.disabled = false;
        fetchBtn.textContent = prevText || "Подтянуть";
      }
    }
  };
  fetchBtn?.addEventListener("click", _fetchSkinSource);
  srcInp?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      _fetchSkinSource();
    }
  });

  saveBtn?.addEventListener("click", async () => {
    const cleanName = (nameInp?.value || "").trim() || "Скин";
    const model = modelSel?.value || "classic";
    if (_editingSkin) {
      const r = await window.pywebview.api.update_skin_in_library(_editingSkin.id, cleanName, model, _pickedDataUrl);
      if (!r || !r.ok) { showToast((r && r.error) || "Ошибка сохранения"); return; }
      hide();
      showToast(`Скин обновлён: ${cleanName}`);
      await loadSkinLibrary(true);
      return;
    }
    if (!_pickedDataUrl) {
      showToast("Сначала выберите файл скина (.png)");
      return;
    }
    const r = await window.pywebview.api.add_skin_to_library(cleanName, _pickedDataUrl, model);
    if (!r || !r.ok) { showToast((r && r.error) || "Ошибка сохранения"); return; }
    if (state.activeAccount) {
      await window.pywebview.api.save_account_skin(state.activeAccount.id, _pickedDataUrl, model);
      _currentSkinDataUrl = _pickedDataUrl;
      renderSkinPreview(_pickedDataUrl);
    }
    hide();
    showToast(`Скин сохранён: ${cleanName}`);
    await loadSkinLibrary(true);
  });

  closeBtn?.addEventListener("click", hide);
  cancelBtn?.addEventListener("click", hide);
  modal?.addEventListener("click", (e) => { if (e.target === modal) hide(); });
});

let _quickServersCache = [];
const _quickServerPings = {};

let _quickPingTimer = null;

function _qsKey(addr) {
  return String(addr || "").trim().toLowerCase();
}

function refreshQuickServerPings() {
  if (!window.pywebview?.api?.ping_quick_server || !_quickServersCache.length) return;
  const now = Date.now();
  _quickServersCache.forEach((srv) => {
    const key = _qsKey(srv.address);
    if (!key) return;
    const prev = _quickServerPings[key];
    if (prev?.loading && prev.loadingAt && now - prev.loadingAt < 12000) return;
    _quickServerPings[key] = { ...(prev || {}), loading: true, loadingAt: now };
    window.pywebview.api.ping_quick_server(srv.address).then((p) => {
      const merged = (p && p.ok)
        ? { ...(p || {}), loading: false, loadingAt: 0 }
        : { ...(prev || {}), ok: Boolean(p && p.ok), online: Boolean(p && p.online), loading: false, loadingAt: 0 };
      _quickServerPings[key] = merged;
      renderQuickServers();
    }).catch(() => {
      _quickServerPings[key] = { ...(prev || {}), loading: false, loadingAt: 0 };
    });
  });
}

function _startQuickPingLoop() {
  if (_quickPingTimer) return;
  _quickPingTimer = setInterval(() => {
    const home = document.getElementById("tab-home");
    if (document.hidden || !home || !home.classList.contains("active")) return;
    refreshQuickServerPings();
  }, 25000);
  window.addEventListener("focus", () => {
    const home = document.getElementById("tab-home");
    if (home && home.classList.contains("active")) refreshQuickServerPings();
  });
}

async function loadQuickServers() {
  if (!window.pywebview?.api?.get_quick_servers) return;
  try {
    const res = await window.pywebview.api.get_quick_servers();
    _quickServersCache = (res && res.ok && Array.isArray(res.servers)) ? res.servers : [];
    renderQuickServers();
    refreshQuickServerPings();
    _startQuickPingLoop();
  } catch {

  }
}

function renderQuickServers() {
  const box = document.getElementById("quickServersList");
  if (!box) return;
  const dict = _currentDict();
  box.innerHTML = "";
  if (!_quickServersCache.length) {
    const empty = document.createElement("div");
    empty.className = "quick-servers-empty";
    empty.textContent = dict.quick_play_empty || "Добавь сервер, чтобы заходить на него в один клик с выбранной сборкой.";
    box.appendChild(empty);
    return;
  }
  const isMicrosoft = state.activeAccount?.kind === "microsoft";
  const allInstances = state.instances || [];
  _quickServersCache.forEach((srv) => {
    const locked = Boolean(srv.online_only && !isMicrosoft);
    const ping = _quickServerPings[_qsKey(srv.address)];
    const initials = String(srv.name || "S").replace(/[^a-zA-Zа-яА-ЯёЁіІїЇєЄ0-9]/g, "").slice(0, 2).toUpperCase() || "MC";
    const targetInst = allInstances.find((i) => i.id === srv.instance_id) || state.activeInstance;
    const isOnline = Boolean(ping && ping.online);
    const card = document.createElement("div");
    card.className = "quick-server-card";
    const iconHtml = (ping && ping.icon)
      ? `<img src="${ping.icon}" alt="" />`
      : esc(initials);
    let subText = srv.address;
    if (isOnline) {
      subText = `${Number(ping.players_online || 0).toLocaleString()} ${dict.online_lbl || "онлайн"}`;
    } else if (ping && !ping.loading && ping.ok) {
      subText = dict.offline_lbl || "Офлайн";
    }
    if (srv.online_only) subText += " · 🔒";

    const _shortName = (nm) => {
      const s = String(nm || "").trim();
      return s.length > 20 ? s.slice(0, 19) + "…" : s;
    };
    const optsHtml = allInstances.map((inst) => {
      const selected = targetInst && inst.id === targetInst.id ? " selected" : "";
      return `<option value="${esc(inst.id)}"${selected}>⚡ ${esc(_shortName(inst.name))}</option>`;
    }).join("");

    card.innerHTML = `
      <div class="qs-icon">${iconHtml}</div>
      <div class="qs-meta">
        <strong>${esc(srv.name)}</strong>
        <div class="qs-status-line">
          <span class="qs-dot${isOnline ? " online" : ""}"></span>
          <span>${esc(subText)}</span>
        </div>
        <select class="qs-inst-select">${optsHtml}</select>
      </div>
      <button class="qs-play-btn${locked ? " locked" : ""}" type="button" ${state.running || state.launching ? "disabled" : ""}>${locked ? "🔒" : "▶"}</button>
      <button class="qs-del-btn" type="button">✕</button>
    `;

    const instSel = card.querySelector(".qs-inst-select");
    if (instSel) {
      const _fitSelWidth = () => {
        const opt = instSel.options[instSel.selectedIndex];
        const txt = opt ? opt.textContent : "";
        const mCanvas = window._qsMeasureCanvas || (window._qsMeasureCanvas = document.createElement("canvas"));
        const mCtx = mCanvas.getContext("2d");
        mCtx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
        const w = Math.ceil(mCtx.measureText(txt).width) + 34;
        instSel.style.width = `${Math.min(180, Math.max(66, w))}px`;
      };
      _fitSelWidth();
      instSel.onclick = (e) => e.stopPropagation();
      instSel.onchange = async (e) => {
        e.stopPropagation();
        _fitSelWidth();
        const nextId = instSel.value;
        srv.instance_id = nextId;
        const cached = _quickServersCache.find((x) => x.id === srv.id);
        if (cached) cached.instance_id = nextId;
        if (window.pywebview?.api?.update_quick_server_instance) {
          const ur = await window.pywebview.api.update_quick_server_instance(srv.id, nextId);
          if (ur && ur.ok && Array.isArray(ur.servers)) {
            _quickServersCache = ur.servers;
          }
        }
      };
    }

    card.querySelector(".qs-play-btn").onclick = async () => {
      if (state.running || state.launching) return;
      if (locked) {
        showToast(dict.license_required_msg || "Этот сервер доступен только с лицензионного аккаунта Microsoft.");
        return;
      }
      const pickedId = instSel ? instSel.value : srv.instance_id;
      const liveInst = (state.instances || []).find((i) => i.id === pickedId) || state.activeInstance;
      if (!liveInst) {
        showToast(dict.pick_inst_first || "Сначала выберите сборку");
        return;
      }
      state.launching = true;
      document.querySelectorAll(".qs-play-btn").forEach((b) => { b.disabled = true; });
      const ram = Number(liveInst.ram_mb || state.config.ram_mb || 4096);
      const launchBtn = document.getElementById("launchBtn");
      const launchTxt = document.getElementById("launchBtnText");
      if (launchBtn) launchBtn.disabled = true;
      if (launchTxt) launchTxt.textContent = dict.loading_btn || "ЗАГРУЗКА...";
      showToast(`Запуск «${liveInst.name}» → ${srv.name}...`);
      const res = await window.pywebview.api.start_game(ram, srv.address, liveInst.id);
      if (!res || !res.ok) {
        state.launching = false;
        document.querySelectorAll(".qs-play-btn").forEach((b) => { b.disabled = false; });
        if (launchBtn) launchBtn.disabled = false;
        if (launchTxt) launchTxt.textContent = dict.play || "ИГРАТЬ";
        showToast((res && res.error) || "Не удалось запустить игру");
      }
    };

    card.querySelector(".qs-del-btn").onclick = async (e) => {
      e.stopPropagation();
      const ok = await askConfirm(
        _t("del_server_q", { name: srv.name }),
        dict.del_server_t || "Удаление сервера",
        dict.delete || "Удалить"
      );
      if (!ok) return;
      const r = await window.pywebview.api.delete_quick_server(srv.id);
      if (r && r.ok) {
        _quickServersCache = r.servers || [];
        renderQuickServers();
        showToast(_t("deleted_srv", { name: srv.name }));
      }
    };

    box.appendChild(card);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const modal = document.getElementById("addServerModal");
  const openBtn = document.getElementById("addQuickServerBtn");
  const closeBtn = document.getElementById("closeAddServerBtn");
  const cancelBtn = document.getElementById("cancelAddServerBtn");
  const saveBtn = document.getElementById("saveAddServerBtn");
  const nameInp = document.getElementById("qsNameInput");
  const addrInp = document.getElementById("qsAddrInput");
  const instSel = document.getElementById("qsInstanceSelect");

  const hide = () => modal?.classList.add("hidden");
  openBtn?.addEventListener("click", () => {
    if (nameInp) nameInp.value = "";
    if (addrInp) addrInp.value = "";
    if (instSel) {
      instSel.innerHTML = "";
      (state.instances || []).forEach((inst) => {
        const opt = document.createElement("option");
        opt.value = inst.id;
        opt.textContent = `${inst.name} (${inst.loader} ${inst.mc_version})`;
        if (state.activeInstance && inst.id === state.activeInstance.id) opt.selected = true;
        instSel.appendChild(opt);
      });
    }
    modal?.classList.remove("hidden");
    setTimeout(() => addrInp?.focus(), 50);
  });
  closeBtn?.addEventListener("click", hide);
  cancelBtn?.addEventListener("click", hide);
  modal?.addEventListener("click", (e) => { if (e.target === modal) hide(); });

  const doSave = async () => {
    const addr = (addrInp?.value || "").trim();
    const name = (nameInp?.value || "").trim();
    const instanceId = (instSel?.value || state.activeInstance?.id || "");
    const r = await window.pywebview.api.add_quick_server(name, addr, false, instanceId);
    if (!r || !r.ok) {
      showToast((r && r.error) || "Не удалось добавить сервер");
      return;
    }
    hide();
    if (r.auto_license) {
      showToast("Сервер добавлен (автоматически помечен как лицензионный 🔒)");
    } else {
      showToast("Сервер добавлен в «Быструю игру»");
    }
    await loadQuickServers();
  };
  saveBtn?.addEventListener("click", doSave);
  addrInp?.addEventListener("keydown", (e) => { if (e.key === "Enter") doSave(); });
  nameInp?.addEventListener("keydown", (e) => { if (e.key === "Enter") doSave(); });
});

