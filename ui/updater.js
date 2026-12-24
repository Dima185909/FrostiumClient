(() => {
  const api = () => window.pywebview && window.pywebview.api;
  const lang = () => {
    const raw = (document.documentElement.lang || "ru").toLowerCase().slice(0, 2);
    return raw === "uk" || raw === "ru" || raw === "en" ? raw : "en";
  };
  const TEXT = {
    ru: {
      title: (v) => `Доступно обновление v${v}`,
      sub: (cur, next) => `Установлено v${cur} → новая v${next}`,
      btn: "Обновить",
      later: "Позже",
      loading: "Загрузка...",
      restarting: "Перезапуск...",
      err: "Не удалось обновить",
    },
    uk: {
      title: (v) => `Доступне оновлення v${v}`,
      sub: (cur, next) => `Встановлено v${cur} → нова v${next}`,
      btn: "Оновити",
      later: "Пізніше",
      loading: "Завантаження...",
      restarting: "Перезапуск...",
      err: "Не вдалося оновити",
    },
    en: {
      title: (v) => `Update available v${v}`,
      sub: (cur, next) => `Installed v${cur} → new v${next}`,
      btn: "Update",
      later: "Later",
      loading: "Downloading...",
      restarting: "Restarting...",
      err: "Update failed",
    },
  };

  const showBanner = (info) => {
    if (document.getElementById("frostiumUpdateBanner")) return;
    const t = TEXT[lang()];
    const box = document.createElement("div");
    box.id = "frostiumUpdateBanner";
    box.style.cssText = [
      "position:fixed",
      "right:20px",
      "bottom:20px",
      "z-index:9999",
      "background:rgba(15,23,42,0.96)",
      "border:1px solid rgba(56,189,248,0.45)",
      "border-radius:14px",
      "padding:14px 16px",
      "width:300px",
      "box-shadow:0 18px 40px rgba(0,0,0,0.45)",
      "backdrop-filter:blur(10px)",
      "color:#f8fafc",
      "font-family:inherit",
    ].join(";");

    const title = document.createElement("div");
    title.style.cssText = "font-size:14px;font-weight:700;margin-bottom:4px;";
    title.textContent = t.title(info.latest_version);

    const sub = document.createElement("div");
    sub.style.cssText = "font-size:12px;color:#94a3b8;margin-bottom:10px;";
    sub.textContent = t.sub(info.current_version, info.latest_version);

    const row = document.createElement("div");
    row.style.cssText = "display:flex;gap:8px;justify-content:flex-end;";

    const later = document.createElement("button");
    later.type = "button";
    later.className = "ghost-btn";
    later.textContent = t.later;
    later.onclick = () => box.remove();

    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "primary-btn";
    ok.textContent = t.btn;
    ok.onclick = async () => {
      ok.disabled = true;
      later.disabled = true;
      ok.textContent = t.loading;
      const r = await api().install_app_update(info.download_url);
      if (r && r.ok) {
        ok.textContent = t.restarting;
      } else {
        ok.disabled = false;
        later.disabled = false;
        ok.textContent = t.btn;
        if (typeof showToast === "function") showToast((r && r.error) || t.err);
      }
    };

    row.appendChild(later);
    row.appendChild(ok);
    box.appendChild(title);
    box.appendChild(sub);
    box.appendChild(row);
    document.body.appendChild(box);
  };

  const check = async () => {
    try {
      if (!api()?.check_app_update) return;
      const r = await api().check_app_update();
      if (r && r.ok && r.has_update && r.download_url && r.frozen) {
        showBanner(r);
      }
    } catch (_) {
    }
  };

  window.addEventListener("pywebviewready", () => setTimeout(check, 3000));
})();
