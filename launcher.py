
from __future__ import annotations

from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
import shutil
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path
from typing import List, Optional, Tuple

import webview

from core.config import (
    LauncherConfig,
    create_instance,
    find_account,
    find_instance,
    load_accounts,
    load_instances,
    make_offline_account,
    save_accounts,
    save_instances,
)
from core.discord_rpc import DiscordRPC
from core.mc_engine import (
    detect_java_installations,
    LOADERS,
    analyze_crash_log,
    ensure_server_in_servers_dat,
    finish_ms_login,
    get_loader_versions,
    get_minecraft_versions,
    launch_instance,
    open_folder,
    start_ms_login,
    sync_all_shared_options,
    sync_shared_options_after_exit,
)
from core.mod_apis import (
    CONTENT_TYPES,
    auto_update_mods_modrinth,
    delete_mod,
    download_file,
    is_item_installed,
    record_installed_item,
    remove_installed_meta_by_file,
    get_curseforge_best_file,
    get_modrinth_best_file,
    list_installed_mods,
    search_curseforge,
    search_modrinth,
    test_curseforge_key,
    toggle_mod,
)


def get_app_dir() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent


def get_ui_dir() -> Path:
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS) / "ui"
    return Path(__file__).resolve().parent / "ui"


class FrostiumAPI:
    def __init__(self) -> None:
        self._window: webview.Window | None = None
        self._config = LauncherConfig.load()
        self._instances = load_instances()
        self._accounts = load_accounts(self._config.username)
        self._active_instance = find_instance(self._instances, self._config.active_instance_id)
        self._active_account = find_account(self._accounts, self._config.active_account_id)

        if self._active_instance:
            self._config.active_instance_id = self._active_instance.id
        if self._active_account:
            self._config.active_account_id = self._active_account.id
            self._config.username = self._active_account.username
        self._config.save()

        self._versions_cache: List[str] = []
        self._is_running = False
        self._pending_ms_login: Optional[Tuple[str, str]] = None
        self._last_logs: List[str] = []
        self._discord = DiscordRPC()
        if self._config.discord_rpc_enabled and self._config.discord_app_id:
            threading.Thread(target=self._init_discord_async, daemon=True).start()

    def _emit(self, event_name: str, payload: dict) -> None:
        if not self._window:
            return
        try:
            data = json.dumps(payload, ensure_ascii=False)
            self._window.evaluate_js(f"window.onFrostiumEvent({json.dumps(event_name)}, {data});")
        except Exception:
            pass


    def _ensure_discord_connected(self) -> bool:
        if not self._config.discord_rpc_enabled or not self._config.discord_app_id:
            return False
        if self._discord.connected:
            return True
        ok, _ = self._discord.connect(self._config.discord_app_id)
        return ok

    def _init_discord_async(self) -> None:
        if not self._config.discord_rpc_enabled or not self._config.discord_app_id:
            return
        if self._ensure_discord_connected():
            if self._is_running and self._active_instance:
                self._update_discord_playing(self._active_instance)
            else:
                self._update_discord_idle()
        if not getattr(self, "_discord_watchdog_started", False):
            self._discord_watchdog_started = True
            threading.Thread(target=self._discord_watchdog_loop, daemon=True).start()

    def _discord_watchdog_loop(self) -> None:
        import time as _time
        while True:
            _time.sleep(15)
            try:
                if not self._config.discord_rpc_enabled or not self._config.discord_app_id:
                    continue
                if not self._discord.connected:
                    if self._discord.connect(self._config.discord_app_id)[0]:
                        if self._is_running and self._active_instance:
                            self._update_discord_playing(self._active_instance)
                        else:
                            self._update_discord_idle()
            except Exception:
                pass

    def _update_discord_idle(self) -> None:
        if not self._ensure_discord_connected():
            return
        self._discord.set_activity(
            details="В главном меню",
            state="",
            reset_timer=False,
        )

    def _update_discord_playing(self, inst) -> None:
        if not self._ensure_discord_connected():
            return
        self._discord.set_activity(
            details=f"Играет в {inst.name}",
            state=f"{inst.loader} · Minecraft {inst.mc_version}",
            reset_timer=True,
        )

    def test_discord_rpc(self, app_id: str) -> dict:
        clean = (app_id or "").strip() or self._config.discord_app_id
        ok, msg = self._discord.connect(clean)
        if ok:
            self._config.discord_app_id = clean
            self._config.save()
            self._update_discord_idle()
        return {"ok": ok, "message": msg}

    def detect_java_paths(self) -> dict:
        try:
            paths = detect_java_installations()
            return {"ok": True, "paths": paths}
        except Exception as exc:
            return {"ok": False, "paths": [], "error": str(exc)}

    def open_base_dir(self) -> dict:
        open_folder(Path(self._config.base_dir))
        return {"ok": True}

    def sync_shared_now(self, from_active: bool = False) -> dict:
        try:
            pref = self._active_instance if from_active else None
            count = sync_all_shared_options(self._instances, self._config, preferred_instance=pref)
            return {'ok': True, 'copied': count}
        except Exception as exc:
            return {'ok': False, 'error': str(exc)}

    def open_shared_dir(self) -> dict:
        open_folder(self._config.shared_dir())
        return {"ok": True}

    def clear_cache(self) -> dict:
        removed = 0
        try:
            base = Path(self._config.base_dir)
            for dname in ("cache", "tmp"):
                target = base / dname
                if target.exists():
                    for p in target.rglob("*"):
                        if p.is_file():
                            removed += 1
                    shutil.rmtree(target, ignore_errors=True)
            if base.exists():
                for part in base.rglob("*.part"):
                    if part.is_file():
                        try:
                            part.unlink()
                            removed += 1
                        except OSError:
                            pass
            return {"ok": True, "removed": removed}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def get_state(self) -> dict:
        return {
            "config": {
                "username": self._config.username,
                "ram_mb": self._config.ram_mb,
                "java_path": self._config.java_path,
                "jvm_args": self._config.jvm_args,
                "base_dir": self._config.base_dir,
                "curseforge_api_key": self._config.curseforge_api_key,
                "ms_client_id": self._config.ms_client_id,
                "show_snapshots": self._config.show_snapshots,
                "share_options": self._config.share_options,
                "sync_options": self._config.sync_options,
                "sync_servers": self._config.sync_servers,
                "sync_resourcepacks": self._config.sync_resourcepacks,
                "sync_command_history": self._config.sync_command_history,
                "sync_hotbars": self._config.sync_hotbars,
                "auto_update_mods": self._config.auto_update_mods,
                "fullscreen": self._config.fullscreen,
                "window_width": self._config.window_width,
                "window_height": self._config.window_height,
                "show_console_on_launch": self._config.show_console_on_launch,
                "discord_rpc_enabled": self._config.discord_rpc_enabled,
                "discord_app_id": self._config.discord_app_id,
                "language": self._config.language,
                "theme": self._config.theme,
                "accent_color": getattr(self._config, "accent_color", "ice"),
                "animations_enabled": getattr(self._config, "animations_enabled", True),
                "minimize_on_launch": getattr(self._config, "minimize_on_launch", False),
                "close_on_launch": getattr(self._config, "close_on_launch", False),
                "active_instance_id": self._config.active_instance_id,
                "active_account_id": self._config.active_account_id,
            },
            "instances": [i.to_dict() for i in self._instances],
            "accounts": [a.public_dict() for a in self._accounts],
            "loaders": LOADERS,
            "is_running": self._is_running,
            "versions": self._versions_cache,
        }

    def add_offline_account(self, username: str) -> dict:
        clean = username.strip()[:16]
        if not clean:
            return {"ok": False, "error": "Введите никнейм."}
        acc = make_offline_account(clean)
        self._accounts.append(acc)
        self._active_account = acc
        self._config.active_account_id = acc.id
        self._config.username = acc.username
        save_accounts(self._accounts)
        self._config.save()
        return {"ok": True, "account": acc.public_dict(), "accounts": [a.public_dict() for a in self._accounts]}

    def select_account(self, account_id: str) -> dict:
        found = find_account(self._accounts, account_id)
        if not found:
            return {"ok": False, "error": "Аккаунт не найден."}
        self._active_account = found
        self._config.active_account_id = found.id
        self._config.username = found.username
        self._config.save()
        return {"ok": True, "account": found.public_dict()}

    def delete_account(self, account_id: str) -> dict:
        if len(self._accounts) <= 1:
            return {"ok": False, "error": "Должен остаться хотя бы один аккаунт."}
        was_active = self._active_account and self._active_account.id == account_id
        self._accounts = [a for a in self._accounts if a.id != account_id]
        if was_active or not self._active_account:
            self._active_account = self._accounts[0]
            self._config.active_account_id = self._active_account.id
            self._config.username = self._active_account.username
        save_accounts(self._accounts)
        self._config.save()
        return {"ok": True, "active_id": self._active_account.id, "accounts": [a.public_dict() for a in self._accounts]}

    def _run_ms_callback_server(self, client_id: str, redirect_url: str, state: str, verifier: str) -> None:
        api = self
        port = 28562

        class _CallbackHandler(BaseHTTPRequestHandler):
            def log_message(self, format, *args):
                return

            def do_GET(self):
                import html as _html
                from pathlib import Path as _Path
                full_url = f"http://127.0.0.1:{port}{self.path}"
                if "code=" in self.path:
                    ok, msg = api._finish_ms_auto_sync(client_id, redirect_url, full_url, state, verifier)
                    try:
                        log_path = _Path(__file__).resolve().parent / "data" / "ms_debug.log"
                        log_path.parent.mkdir(parents=True, exist_ok=True)
                        log_path.write_text(("OK: " if ok else "ERROR: ") + msg, encoding="utf-8")
                    except Exception:
                        pass
                    safe_msg = _html.escape(msg)
                    if ok:
                        body_html = (
                            "<h2>✓ Лицензия подключена!</h2>"
                            f"<p>{safe_msg}</p>"
                            "<p>Можно закрыть эту вкладку и вернуться в FrostiumClient.</p>"
                        )
                        border_col, title_col, code = "#38bdf8", "#38bdf8", 200
                    else:
                        body_html = (
                            "<h2>✕ Ошибка входа Microsoft</h2>"
                            f"<p style='color:#fca5a5;max-width:560px;word-break:break-word'>{safe_msg}</p>"
                            "<p style='color:#94a3b8'>Сделайте скриншот этой страницы — по ней сразу видно причину.</p>"
                        )
                        border_col, title_col, code = "#ef4444", "#ef4444", 500
                    html_bytes = (
                        "<html><head><meta charset='utf-8'><title>FrostiumClient</title>"
                        "<style>body{background:#070b12;color:#f1f5f9;font-family:Segoe UI,sans-serif;"
                        "display:grid;place-items:center;height:100vh;margin:0}"
                        f".box{{background:#111927;border:1px solid {border_col};border-radius:16px;"
                        f"padding:32px 40px;text-align:center}}h2{{color:{title_col};margin:0 0 10px}}</style></head>"
                        f"<body><div class='box'>{body_html}</div></body></html>"
                    ).encode("utf-8")
                    self.send_response(code)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.send_header("Content-Length", str(len(html_bytes)))
                    self.end_headers()
                    self.wfile.write(html_bytes)
                else:
                    html_bytes = (
                        "<html><head><meta charset='utf-8'><title>FrostiumClient</title></head>"
                        "<body style='background:#070b12;color:#ef4444;font-family:Segoe UI,sans-serif;padding:40px'>"
                        "<h2>Ошибка входа Microsoft</h2><p>Проверьте Redirect URI и попробуйте снова.</p></body></html>"
                    ).encode("utf-8")
                    self.send_response(400)
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                    self.end_headers()
                    self.wfile.write(html_bytes)

        try:
            old_srv = getattr(self, "_ms_server", None)
            if old_srv is not None:
                try:
                    old_srv.server_close()
                except Exception:
                    pass
            HTTPServer.allow_reuse_address = True
            srv = HTTPServer(("127.0.0.1", port), _CallbackHandler)
            self._ms_server = srv
            srv.timeout = 180
            srv.handle_request()
            srv.server_close()
            if getattr(self, "_ms_server", None) is srv:
                self._ms_server = None
        except Exception as exc:
            self._emit("ms_login_done", {"ok": False, "error": f"Локальный сервер входа: {exc}"})

    def _finish_ms_auto_sync(self, client_id: str, redirect_url: str, full_url: str, state: str, verifier: str) -> tuple[bool, str]:
        if getattr(self, "_ms_auto_running", False):
            return False, "Вход уже выполняется, подождите пару секунд."
        self._ms_auto_running = True
        try:
            acc = finish_ms_login(client_id, redirect_url, full_url, state, verifier)
            self._pending_ms_login = None
            _existing_idx = None
            for _i, _a in enumerate(self._accounts):
                if getattr(_a, "kind", "") == "microsoft" and (
                    (getattr(_a, "uuid", "") and _a.uuid == getattr(acc, "uuid", ""))
                    or _a.username.lower() == acc.username.lower()
                ):
                    _existing_idx = _i
                    break
            if _existing_idx is not None:
                acc.id = self._accounts[_existing_idx].id
                self._accounts[_existing_idx] = acc
            else:
                self._accounts.append(acc)
            self._active_account = acc
            self._config.active_account_id = acc.id
            self._config.username = acc.username
            save_accounts(self._accounts)
            self._config.save()
            self._emit("ms_login_done", {
                "ok": True,
                "account": acc.public_dict(),
                "accounts": [a.public_dict() for a in self._accounts],
            })
            return True, f"Аккаунт: {acc.username}"
        except Exception as exc:
            err = str(exc)
            self._emit("ms_login_done", {"ok": False, "error": err})
            return False, err
        finally:
            self._ms_auto_running = False

    def start_microsoft_login(self, client_id: str = "") -> dict:
        cid = client_id.strip() or self._config.ms_client_id
        if client_id.strip():
            self._config.ms_client_id = client_id.strip()
            self._config.save()
        redirect_url = "http://127.0.0.1:28562/callback"
        self._config.ms_redirect_url = redirect_url
        self._config.save()
        try:
            old_srv = getattr(self, "_ms_server", None)
            if old_srv is not None:
                try:
                    old_srv.server_close()
                except Exception:
                    pass
                self._ms_server = None
            login_url, state, verifier = start_ms_login(cid, redirect_url)
            self._pending_ms_login = (state, verifier)
            threading.Thread(
                target=self._run_ms_callback_server,
                args=(cid, redirect_url, state, verifier),
                daemon=True,
            ).start()
            webbrowser.open(login_url)
            return {"ok": True, "login_url": login_url}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def complete_microsoft_login(self, returned_url: str) -> dict:
        if not self._pending_ms_login:
            return {"ok": False, "error": "Сначала нажмите «Войти через Microsoft»."}
        state, verifier = self._pending_ms_login
        try:
            acc = finish_ms_login(
                self._config.ms_client_id, self._config.ms_redirect_url,
                returned_url.strip(), state, verifier,
            )
            self._pending_ms_login = None
            self._accounts.append(acc)
            self._active_account = acc
            self._config.active_account_id = acc.id
            self._config.username = acc.username
            save_accounts(self._accounts)
            self._config.save()
            return {"ok": True, "account": acc.public_dict(), "accounts": [a.public_dict() for a in self._accounts]}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def fetch_versions(self, include_snapshots: bool = False) -> dict:
        try:
            vers = get_minecraft_versions(include_snapshots)
            self._versions_cache = vers
            return {"ok": True, "versions": vers}
        except Exception as exc:
            return {"ok": False, "error": str(exc), "versions": self._versions_cache}

    def fetch_loader_versions(self, loader: str, mc_version: str) -> dict:
        try:
            vers = get_loader_versions(loader, mc_version)
            return {"ok": True, "versions": vers}
        except Exception as exc:
            return {"ok": False, "error": str(exc), "versions": []}

    def select_instance(self, instance_id: str) -> dict:
        found = find_instance(self._instances, instance_id)
        if found:
            self._active_instance = found
            self._config.active_instance_id = found.id
            self._config.save()
            threading.Thread(target=self._update_discord_idle, daemon=True).start()
            return {"ok": True, "instance": found.to_dict()}
        return {"ok": False, "error": "Сборка не найдена"}

    def set_instance_ram(self, ram_mb: int) -> dict:
        if not self._active_instance:
            return {"ok": False}
        self._active_instance.ram_mb = max(512, int(ram_mb))
        save_instances(self._instances)
        return {"ok": True, "ram_mb": self._active_instance.ram_mb}

    def create_profile(self, name: str, mc_version: str, loader: str, loader_version: str = "", ram_mb: int = 4096, icon: str = "ice") -> dict:
        if not mc_version.strip():
            return {"ok": False, "error": "Выберите версию Minecraft."}
        inst = create_instance(name, mc_version, loader, loader_version, ram_mb=ram_mb, icon=icon, base_dir=self._config.base_dir)
        self._instances.append(inst)
        self._active_instance = inst
        self._config.active_instance_id = inst.id
        save_instances(self._instances)
        self._config.save()
        return {"ok": True, "instance": inst.to_dict(), "instances": [i.to_dict() for i in self._instances]}

    def update_profile(
        self,
        instance_id: str,
        name: str,
        ram_mb: int = 4096,
        icon: str = "ice",
        custom_icon: Optional[str] = None,
        custom_banner: Optional[str] = None,
        group: Optional[str] = None,
        notes: Optional[str] = None,
        auto_backup_worlds: Optional[bool] = None,
    ) -> dict:
        found = find_instance(self._instances, instance_id)
        if not found:
            return {"ok": False, "error": "Сборка не найдена."}
        clean_name = (name or "").strip()
        if clean_name:
            if not getattr(found, "folder_name", ""):
                found.folder_name = found.game_dir(self._config.base_dir).name
            found.name = clean_name
        found.ram_mb = max(512, int(ram_mb))
        if icon:
            found.icon = icon.strip()
        if custom_icon is not None:
            found.custom_icon = custom_icon
        if custom_banner is not None:
            found.custom_banner = custom_banner
        if group is not None:
            found.group = group.strip()
        if notes is not None:
            found.notes = notes
        if auto_backup_worlds is not None:
            found.auto_backup_worlds = bool(auto_backup_worlds)
        save_instances(self._instances)
        self._config.save()
        threading.Thread(target=self._update_discord_idle, daemon=True).start()
        return {"ok": True, "instance": found.to_dict(), "instances": [i.to_dict() for i in self._instances]}

    def duplicate_active_profile(self) -> dict:
        if not self._active_instance:
            return {"ok": False, "error": "Нет активной сборки"}
        src = self._active_instance
        clone = create_instance(
            f"{src.name} (Копия)", src.mc_version, src.loader, src.loader_version, ram_mb=src.ram_mb, icon=getattr(src, "icon", "ice"), base_dir=self._config.base_dir
        )
        clone.group = getattr(src, "group", "")
        clone.notes = getattr(src, "notes", "")
        clone.custom_icon = getattr(src, "custom_icon", "")
        clone.custom_banner = getattr(src, "custom_banner", "")
        src_mods = src.mods_dir(self._config.base_dir)
        dst_mods = clone.mods_dir(self._config.base_dir)
        for f in src_mods.glob("*"):
            if f.is_file():
                shutil.copy2(f, dst_mods / f.name)
        self._instances.append(clone)
        self._active_instance = clone
        self._config.active_instance_id = clone.id
        save_instances(self._instances)
        self._config.save()
        return {"ok": True, "instance": clone.to_dict(), "instances": [i.to_dict() for i in self._instances]}

    def delete_profile(self, instance_id: str, backup_saves: bool = False) -> dict:
        if len(self._instances) <= 1:
            return {"ok": False, "error": "Должна остаться хотя бы одна сборка."}
        target = next((i for i in self._instances if i.id == instance_id), None)
        backup_path = ""
        if target and backup_saves:
            try:
                saves_dir = target.game_dir(self._config.base_dir) / "saves"
                if saves_dir.exists() and any(saves_dir.iterdir()):
                    import time as _t
                    safe_name = "".join(c if c.isalnum() or c in " _-" else "_" for c in target.name).strip() or "instance"
                    stamp = _t.strftime("%Y%m%d_%H%M%S")
                    bdir = Path(self._config.base_dir) / "backups" / f"{safe_name}_{stamp}"
                    bdir.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copytree(saves_dir, bdir / "saves", dirs_exist_ok=True)
                    backup_path = str(bdir)
            except Exception:
                backup_path = ""
        was_active = self._active_instance and self._active_instance.id == instance_id
        self._instances = [i for i in self._instances if i.id != instance_id]
        if target:
            try:
                instances_root = (Path(self._config.base_dir) / "instances").resolve()
                gdir = target.game_dir(self._config.base_dir).resolve()
                if gdir != instances_root and gdir.is_relative_to(instances_root) and gdir.exists():
                    shutil.rmtree(gdir, ignore_errors=True)
            except Exception:
                pass
        if was_active or not self._active_instance:
            self._active_instance = self._instances[0]
            self._config.active_instance_id = self._active_instance.id
        save_instances(self._instances)
        self._config.save()
        return {
            "ok": True,
            "active_id": self._active_instance.id,
            "instances": [i.to_dict() for i in self._instances],
            "backup_path": backup_path,
        }

    def save_settings(self, payload: dict) -> dict:
        prev_rpc = (self._config.discord_rpc_enabled, self._config.discord_app_id)
        self._config.java_path = str(payload.get("java_path", self._config.java_path)).strip()
        self._config.jvm_args = str(payload.get("jvm_args", self._config.jvm_args)).strip()
        self._config.base_dir = str(payload.get("base_dir", self._config.base_dir)).strip() or self._config.base_dir
        self._config.curseforge_api_key = str(payload.get("curseforge_api_key", self._config.curseforge_api_key)).strip()
        self._config.ms_client_id = str(payload.get("ms_client_id", self._config.ms_client_id)).strip()
        self._config.show_snapshots = bool(payload.get("show_snapshots", self._config.show_snapshots))
        self._config.share_options = bool(payload.get("share_options", self._config.share_options))
        self._config.sync_options = bool(payload.get("sync_options", self._config.sync_options))
        self._config.sync_servers = bool(payload.get("sync_servers", self._config.sync_servers))
        self._config.sync_resourcepacks = bool(payload.get("sync_resourcepacks", self._config.sync_resourcepacks))
        self._config.sync_command_history = bool(payload.get("sync_command_history", self._config.sync_command_history))
        self._config.sync_hotbars = bool(payload.get("sync_hotbars", self._config.sync_hotbars))
        self._config.share_options = any([
            self._config.sync_options,
            self._config.sync_servers,
            self._config.sync_resourcepacks,
            self._config.sync_command_history,
            self._config.sync_hotbars,
        ])
        self._config.auto_update_mods = bool(payload.get("auto_update_mods", self._config.auto_update_mods))
        self._config.fullscreen = bool(payload.get("fullscreen", self._config.fullscreen))
        try:
            self._config.window_width = max(640, int(payload.get("window_width", self._config.window_width)))
        except (ValueError, TypeError):
            pass
        try:
            self._config.window_height = max(480, int(payload.get("window_height", self._config.window_height)))
        except (ValueError, TypeError):
            pass
        self._config.show_console_on_launch = bool(payload.get("show_console_on_launch", self._config.show_console_on_launch))
        self._config.discord_rpc_enabled = bool(payload.get("discord_rpc_enabled", self._config.discord_rpc_enabled))
        self._config.discord_app_id = str(payload.get("discord_app_id", self._config.discord_app_id)).strip()
        if "language" in payload:
            self._config.language = str(payload["language"]).strip() or "ru"
        if "theme" in payload:
            self._config.theme = str(payload["theme"]).strip() or "dark"
        if "accent_color" in payload:
            self._config.accent_color = str(payload["accent_color"]).strip() or "ice"
        if "animations_enabled" in payload:
            self._config.animations_enabled = bool(payload["animations_enabled"])
        if "minimize_on_launch" in payload:
            self._config.minimize_on_launch = bool(payload["minimize_on_launch"])
        if "close_on_launch" in payload:
            self._config.close_on_launch = bool(payload["close_on_launch"])
        self._config.save()
        new_rpc = (self._config.discord_rpc_enabled, self._config.discord_app_id)
        if new_rpc != prev_rpc:
            if self._config.discord_rpc_enabled and self._config.discord_app_id:
                threading.Thread(target=self._init_discord_async, daemon=True).start()
            else:
                self._discord.disconnect()
        return {"ok": True}

    def _extract_official_default_skin(self) -> bytes:
        import zipfile as _zf
        skin_dir = get_app_dir() / "data" / "skins"
        cached = skin_dir / "_official_steve.png"
        if cached.exists() and cached.stat().st_size > 200:
            try:
                return cached.read_bytes()
            except Exception:
                pass

        roots = []
        if getattr(self._config, "base_dir", ""):
            roots.append(Path(self._config.base_dir) / "minecraft" / "versions")
            roots.append(Path(self._config.base_dir) / "versions")
        appdata = os.environ.get("APPDATA", "")
        if appdata:
            roots.append(Path(appdata) / ".minecraft" / "versions")

        candidates = [
            "assets/minecraft/textures/entity/player/wide/steve.png",
            "assets/minecraft/textures/entity/steve.png",
        ]
        jars = []
        for root in roots:
            if not root.exists():
                continue
            for vdir in root.iterdir():
                if not vdir.is_dir():
                    continue
                jar = vdir / f"{vdir.name}.jar"
                if jar.exists() and jar.stat().st_size > 1_000_000:
                    jars.append(jar)
        jars.sort(key=lambda p: p.stat().st_mtime, reverse=True)

        for target in candidates:
            for jar in jars:
                try:
                    with _zf.ZipFile(jar, "r") as zf:
                        if target in zf.namelist():
                            raw = zf.read(target)
                            if raw.startswith(b"\x89PNG"):
                                skin_dir.mkdir(parents=True, exist_ok=True)
                                cached.write_bytes(raw)
                                return raw
                except Exception:
                    continue

        try:
            import requests as _req
            r = _req.get("https://mc-heads.net/skin/MHF_Steve", timeout=8)
            if r.status_code == 200 and r.content.startswith(b"\x89PNG"):
                skin_dir.mkdir(parents=True, exist_ok=True)
                cached.write_bytes(r.content)
                return r.content
        except Exception:
            pass
        return b""

    def _fetch_mojang_skin(self, acc) -> tuple[bytes, str]:
        import base64 as _b64
        import requests as _req
        uuid_clean = str(getattr(acc, "uuid", "") or "").replace("-", "").strip()
        if not uuid_clean:
            return b"", "classic"
        try:
            r = _req.get(
                f"https://sessionserver.mojang.com/session/minecraft/profile/{uuid_clean}",
                timeout=8,
            )
            if r.status_code != 200:
                return b"", "classic"
            props = r.json().get("properties", [])
            tex_b64 = next((p.get("value", "") for p in props if p.get("name") == "textures"), "")
            if not tex_b64:
                return b"", "classic"
            tex_data = json.loads(_b64.b64decode(tex_b64).decode("utf-8"))
            skin_info = tex_data.get("textures", {}).get("SKIN", {})
            skin_url = skin_info.get("url", "")
            model = "slim" if skin_info.get("metadata", {}).get("model") == "slim" else "classic"
            if not skin_url:
                return b"", model
            sr = _req.get(skin_url, timeout=8)
            if sr.status_code == 200 and sr.content.startswith(b"\x89PNG"):
                return sr.content, model
        except Exception:
            pass
        return b"", "classic"

    def get_account_skin(self, account_id: str) -> dict:
        import base64 as _b64
        aid = (account_id or (self._active_account.id if self._active_account else "")).strip()
        acc = find_account(self._accounts, aid) if aid else self._active_account
        skin_dir = get_app_dir() / "data" / "skins"
        model = "classic"

        if aid:
            skin_path = skin_dir / f"{aid}.png"
            meta_path = skin_dir / f"{aid}.json"
            if meta_path.exists():
                try:
                    model = json.loads(meta_path.read_text(encoding="utf-8")).get("model", "classic")
                except Exception:
                    pass
            if skin_path.exists():
                data_url = "data:image/png;base64," + _b64.b64encode(skin_path.read_bytes()).decode("ascii")
                return {"ok": True, "data_url": data_url, "model": model}

        if acc and acc.kind == "microsoft":
            raw, ms_model = self._fetch_mojang_skin(acc)
            if raw:
                skin_dir.mkdir(parents=True, exist_ok=True)
                (skin_dir / f"{acc.id}.png").write_bytes(raw)
                (skin_dir / f"{acc.id}.json").write_text(json.dumps({"model": ms_model}), encoding="utf-8")
                data_url = "data:image/png;base64," + _b64.b64encode(raw).decode("ascii")
                return {"ok": True, "data_url": data_url, "model": ms_model}

        default_raw = self._extract_official_default_skin()
        if default_raw:
            data_url = "data:image/png;base64," + _b64.b64encode(default_raw).decode("ascii")
            return {"ok": True, "data_url": data_url, "model": "classic"}

        return {"ok": True, "data_url": "", "model": model}

    def save_account_skin(self, account_id: str, b64_png: str, model: str = "classic") -> dict:
        import base64 as _b64
        aid = (account_id or (self._active_account.id if self._active_account else "")).strip()
        acc = find_account(self._accounts, aid)
        if not acc:
            return {"ok": False, "error": "Аккаунт не найден."}
        clean_model = "slim" if str(model).lower() == "slim" else "classic"
        try:
            raw = _b64.b64decode((b64_png or "").split(",", 1)[-1])
            if not raw.startswith(b"\x89PNG"):
                return {"ok": False, "error": "Поддерживаются только файлы скинов .png"}
            skin_dir = get_app_dir() / "data" / "skins"
            skin_dir.mkdir(parents=True, exist_ok=True)
            skin_path = skin_dir / f"{acc.id}.png"
            skin_path.write_bytes(raw)
            (skin_dir / f"{acc.id}.json").write_text(json.dumps({"model": clean_model}), encoding="utf-8")

            if acc.kind == "microsoft" and acc.access_token and acc.access_token != "0":
                import requests as _req
                resp = _req.post(
                    "https://api.minecraftservices.com/minecraft/profile/skins",
                    headers={"Authorization": f"Bearer {acc.access_token}"},
                    data={"variant": clean_model},
                    files={"file": ("skin.png", raw, "image/png")},
                    timeout=20,
                )
                if resp.status_code not in (200, 204):
                    return {
                        "ok": True,
                        "uploaded": False,
                        "message": f"Скин сохранён локально, но Minecraft Services вернул HTTP {resp.status_code}.",
                        "model": clean_model,
                    }
                return {"ok": True, "uploaded": True, "message": "Скин обновлён на лицензии Minecraft!", "model": clean_model}

            return {"ok": True, "uploaded": False, "message": "Скин сохранён локально для предпросмотра!", "model": clean_model}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    _OFFICIAL_DEFAULT_SKINS = [
        ("steve",  "Steve",  "classic"),
        ("alex",   "Alex",   "slim"),
        ("zuri",   "Zuri",   "classic"),
        ("sunny",  "Sunny",  "classic"),
        ("noor",   "Noor",   "slim"),
        ("makena", "Makena", "slim"),
        ("kai",    "Kai",    "classic"),
        ("efe",    "Efe",    "slim"),
        ("ari",    "Ari",    "classic"),
    ]

    def _skin_library_dir(self) -> Path:
        d = get_app_dir() / "data" / "skins" / "library"
        d.mkdir(parents=True, exist_ok=True)
        return d

    def _collect_client_jars(self) -> list:
        roots = []
        if getattr(self._config, "base_dir", ""):
            roots.append(Path(self._config.base_dir) / "minecraft" / "versions")
            roots.append(Path(self._config.base_dir) / "versions")
        appdata = os.environ.get("APPDATA", "")
        if appdata:
            roots.append(Path(appdata) / ".minecraft" / "versions")
        jars = []
        for root in roots:
            if not root.exists():
                continue
            for vdir in root.iterdir():
                if not vdir.is_dir():
                    continue
                jar = vdir / f"{vdir.name}.jar"
                if jar.exists() and jar.stat().st_size > 1_000_000:
                    jars.append(jar)
        jars.sort(key=lambda p: p.stat().st_mtime, reverse=True)
        return jars

    def _extract_official_default_skin_by_name(self, slug: str, model: str = "classic") -> bytes:
        import zipfile as _zf
        skin_dir = get_app_dir() / "data" / "skins"
        def_dir = skin_dir / "defaults"
        def_dir.mkdir(parents=True, exist_ok=True)
        cached = def_dir / f"{slug}.png"
        if cached.exists() and cached.stat().st_size > 200:
            try:
                return cached.read_bytes()
            except Exception:
                pass
        if slug == "steve":
            legacy = skin_dir / "_official_steve.png"
            if legacy.exists() and legacy.stat().st_size > 200:
                try:
                    raw = legacy.read_bytes()
                    cached.write_bytes(raw)
                    return raw
                except Exception:
                    pass
        first_folder = "slim" if model == "slim" else "wide"
        alt_folder = "wide" if first_folder == "slim" else "slim"
        targets = [
            f"assets/minecraft/textures/entity/player/{first_folder}/{slug}.png",
            f"assets/minecraft/textures/entity/player/{alt_folder}/{slug}.png",
            f"assets/minecraft/textures/entity/{slug}.png",
        ]
        for jar in self._collect_client_jars():
            try:
                with _zf.ZipFile(jar, "r") as zf:
                    names = set(zf.namelist())
                    for t in targets:
                        if t in names:
                            raw = zf.read(t)
                            if raw.startswith(b"\x89PNG"):
                                cached.write_bytes(raw)
                                return raw
            except Exception:
                continue
        if slug == "steve":
            return self._extract_official_default_skin()
        return b""

    def get_skin_library(self) -> dict:
        import base64 as _b64
        lib_dir = self._skin_library_dir()
        items = []

        metas_with_order = []
        for mp in lib_dir.glob("*.json"):
            sid = mp.stem
            sp = lib_dir / f"{sid}.png"
            if not sp.exists():
                continue
            try:
                meta = json.loads(mp.read_text(encoding="utf-8"))
                ord_val = meta.get("order")
                ord_key = (0, int(ord_val)) if isinstance(ord_val, (int, float)) else (1, -mp.stat().st_mtime)
                metas_with_order.append((ord_key, mp, sp, meta))
            except Exception:
                continue
        metas_with_order.sort(key=lambda x: x[0])
        for _, mp, sp, meta in metas_with_order:
            sid = mp.stem
            try:
                raw = sp.read_bytes()
                items.append({
                    "id": sid,
                    "name": str(meta.get("name") or "Скин"),
                    "model": "slim" if str(meta.get("model", "classic")).lower() == "slim" else "classic",
                    "builtin": False,
                    "data_url": "data:image/png;base64," + _b64.b64encode(raw).decode("ascii"),
                })
            except Exception:
                continue

        for slug, disp, model in self._OFFICIAL_DEFAULT_SKINS:
            raw = self._extract_official_default_skin_by_name(slug, model)
            if raw:
                items.append({
                    "id": f"_default_{slug}",
                    "name": disp,
                    "model": model,
                    "builtin": True,
                    "data_url": "data:image/png;base64," + _b64.b64encode(raw).decode("ascii"),
                })
        return {"ok": True, "skins": items}

    def reorder_skin_library(self, order_ids: list) -> dict:
        if not isinstance(order_ids, list):
            return {"ok": False}
        lib_dir = self._skin_library_dir()
        idx = 0
        for raw_id in order_ids:
            sid = str(raw_id or "").strip()
            if not sid or sid.startswith("_") or "/" in sid or "\\" in sid:
                continue
            mp = lib_dir / f"{sid}.json"
            if not mp.exists():
                continue
            try:
                meta = json.loads(mp.read_text(encoding="utf-8"))
                meta["order"] = idx
                mp.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
                idx += 1
            except Exception:
                continue
        return {"ok": True}

    def fetch_skin_from_source(self, source: str) -> dict:
        import base64 as _b64
        import re as _re
        import requests as _req
        src = str(source or "").strip()
        if not src:
            return {"ok": False, "error": "Введите ник игрока или ссылку на .png."}
        hdrs = {"User-Agent": "FrostiumClient/1.0"}
        try:
            if src.lower().startswith("http://") or src.lower().startswith("https://"):
                r = _req.get(src, headers=hdrs, timeout=12)
                if not r.ok:
                    return {"ok": False, "error": f"Не удалось скачать файл (HTTP {r.status_code})."}
                raw = r.content or b""
                if len(raw) > 2 * 1024 * 1024:
                    return {"ok": False, "error": "Файл слишком большой (лимит 2 МБ)."}
                if not raw.startswith(b"\x89PNG"):
                    return {"ok": False, "error": "По этой ссылке не PNG-скин."}
                return {
                    "ok": True,
                    "data_url": "data:image/png;base64," + _b64.b64encode(raw).decode("ascii"),
                    "model": "classic",
                    "name": "",
                }

            if not _re.match(r"^[A-Za-z0-9_]{1,16}$", src):
                return {"ok": False, "error": "Некорректный ник или ссылка."}
            p1 = _req.get(f"https://api.mojang.com/users/profiles/minecraft/{src}", headers=hdrs, timeout=10)
            if p1.status_code == 404 or p1.status_code == 204:
                return {"ok": False, "error": f"Игрок «{src}» не найден в Mojang."}
            if not p1.ok:
                return {"ok": False, "error": f"Mojang API вернул HTTP {p1.status_code}."}
            prof = p1.json() or {}
            uuid_hex = str(prof.get("id") or "").strip()
            real_name = str(prof.get("name") or src).strip()
            if not uuid_hex:
                return {"ok": False, "error": "Не удалось получить UUID игрока."}

            p2 = _req.get(f"https://sessionserver.mojang.com/session/minecraft/profile/{uuid_hex}", headers=hdrs, timeout=10)
            if not p2.ok:
                return {"ok": False, "error": f"SessionServer вернул HTTP {p2.status_code}."}
            sess = p2.json() or {}
            tex_b64 = ""
            for prop in (sess.get("properties") or []):
                if prop.get("name") == "textures" and prop.get("value"):
                    tex_b64 = str(prop["value"])
                    break
            if not tex_b64:
                return {"ok": False, "error": "У игрока не найдена текстура скина."}
            tex_json = json.loads(_b64.b64decode(tex_b64).decode("utf-8", errors="replace")) or {}
            skin_info = (tex_json.get("textures") or {}).get("SKIN") or {}
            skin_url = str(skin_info.get("url") or "").strip()
            if not skin_url:
                return {"ok": False, "error": "У этого игрока установлен только стандартный скин."}
            model = "slim" if str((skin_info.get("metadata") or {}).get("model") or "").lower() == "slim" else "classic"

            img_r = _req.get(skin_url, headers=hdrs, timeout=10)
            if not img_r.ok or not img_r.content.startswith(b"\x89PNG"):
                return {"ok": False, "error": "Не удалось загрузить текстуру скина."}
            return {
                "ok": True,
                "data_url": "data:image/png;base64," + _b64.b64encode(img_r.content).decode("ascii"),
                "model": model,
                "name": real_name,
            }
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def add_skin_to_library(self, name: str, b64_png: str, model: str = "classic") -> dict:
        import base64 as _b64
        import hashlib as _hl
        import time as _t
        clean_model = "slim" if str(model).lower() == "slim" else "classic"
        try:
            raw = _b64.b64decode((b64_png or "").split(",", 1)[-1])
            if not raw.startswith(b"\x89PNG"):
                return {"ok": False, "error": "Поддерживаются только файлы скинов .png"}
            lib_dir = self._skin_library_dir()
            sid = _hl.sha1(raw + str(_t.time_ns()).encode()).hexdigest()[:12]
            sp = lib_dir / f"{sid}.png"
            mp = lib_dir / f"{sid}.json"
            clean_name = (name or "").strip() or "Скин"
            sp.write_bytes(raw)
            mp.write_text(json.dumps({"name": clean_name[:32], "model": clean_model, "ts": int(_t.time())}, ensure_ascii=False), encoding="utf-8")
            return {"ok": True, "id": sid}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def update_skin_in_library(self, skin_id: str, name: str, model: str = "classic", b64_png: str = "") -> dict:
        import base64 as _b64
        import time as _t
        sid = str(skin_id or "").strip()
        if not sid or sid.startswith("_") or "/" in sid or "\\" in sid:
            return {"ok": False, "error": "Нельзя редактировать встроенный скин"}
        lib_dir = self._skin_library_dir()
        mp = lib_dir / f"{sid}.json"
        sp = lib_dir / f"{sid}.png"
        if not sp.exists():
            return {"ok": False, "error": "Скин не найден"}
        try:
            if b64_png:
                raw = _b64.b64decode(b64_png.split(",", 1)[-1])
                if raw.startswith(b"\x89PNG"):
                    sp.write_bytes(raw)
            clean_model = "slim" if str(model).lower() == "slim" else "classic"
            clean_name = (name or "").strip() or "Скин"
            meta = {}
            if mp.exists():
                try:
                    meta = json.loads(mp.read_text(encoding="utf-8")) or {}
                except Exception:
                    meta = {}
            meta["name"] = clean_name[:32]
            meta["model"] = clean_model
            if "ts" not in meta:
                meta["ts"] = int(_t.time())
            mp.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
            return {"ok": True, "id": sid}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def duplicate_skin_in_library(self, skin_id: str) -> dict:
        import hashlib as _hl
        import time as _t
        sid = str(skin_id or "").strip()
        lib_dir = self._skin_library_dir()
        raw = b""
        name = "Скин"
        model = "classic"
        if sid.startswith("_default_") or sid == "_official_steve":
            slug = "steve" if sid == "_official_steve" else sid[len("_default_"):]
            entry = next((x for x in self._OFFICIAL_DEFAULT_SKINS if x[0] == slug), None)
            if not entry:
                return {"ok": False, "error": "Базовый скин не найден"}
            raw = self._extract_official_default_skin_by_name(entry[0], entry[2])
            name = f"{entry[1]} (копия)"
            model = entry[2]
        else:
            sp = lib_dir / f"{sid}.png"
            mp = lib_dir / f"{sid}.json"
            if not sp.exists():
                return {"ok": False, "error": "Скин не найден"}
            raw = sp.read_bytes()
            try:
                meta = json.loads(mp.read_text(encoding="utf-8"))
                name = f"{meta.get('name') or 'Скин'} (копия)"
                model = "slim" if str(meta.get("model", "classic")).lower() == "slim" else "classic"
            except Exception:
                pass
        if not raw:
            return {"ok": False, "error": "Пустой файл скина"}
        new_id = _hl.sha1(raw + str(_t.time_ns()).encode()).hexdigest()[:12]
        (lib_dir / f"{new_id}.png").write_bytes(raw)
        (lib_dir / f"{new_id}.json").write_text(json.dumps({"name": name[:32], "model": model, "ts": int(_t.time())}, ensure_ascii=False), encoding="utf-8")
        return {"ok": True, "id": new_id}

    def delete_skin_from_library(self, skin_id: str) -> dict:
        sid = str(skin_id or "").strip()
        if not sid or sid.startswith("_") or "/" in sid or "\\" in sid:
            return {"ok": False, "error": "Нельзя удалить встроенный скин"}
        lib_dir = self._skin_library_dir()
        for ext in (".png", ".json"):
            p = lib_dir / f"{sid}{ext}"
            if p.exists():
                try:
                    p.unlink()
                except Exception:
                    pass
        return {"ok": True}

    def apply_library_skin(self, account_id: str, skin_id: str) -> dict:
        import base64 as _b64
        aid = (account_id or (self._active_account.id if self._active_account else "")).strip()
        acc = find_account(self._accounts, aid)
        if not acc:
            return {"ok": False, "error": "Аккаунт не найден."}
        sid = str(skin_id or "").strip()
        skin_dir = get_app_dir() / "data" / "skins"
        skin_dir.mkdir(parents=True, exist_ok=True)
        if sid == "_official_steve" or sid.startswith("_default_"):
            slug = "steve" if sid == "_official_steve" else sid[len("_default_"):]
            entry = next((x for x in self._OFFICIAL_DEFAULT_SKINS if x[0] == slug), ("steve", "Steve", "classic"))
            raw = self._extract_official_default_skin_by_name(entry[0], entry[2])
            if not raw:
                return {"ok": False, "error": "Не удалось извлечь базовый скин из клиента."}
            data_url = "data:image/png;base64," + _b64.b64encode(raw).decode("ascii")
            res = self.save_account_skin(acc.id, data_url, entry[2])
            res["data_url"] = data_url
            res["model"] = entry[2]
            return res

        lib_dir = self._skin_library_dir()
        sp = lib_dir / f"{sid}.png"
        mp = lib_dir / f"{sid}.json"
        if not sp.exists():
            return {"ok": False, "error": "Скин не найден в библиотеке"}
        model = "classic"
        if mp.exists():
            try:
                model = json.loads(mp.read_text(encoding="utf-8")).get("model", "classic")
            except Exception:
                pass
        raw = sp.read_bytes()
        data_url = "data:image/png;base64," + _b64.b64encode(raw).decode("ascii")
        res = self.save_account_skin(acc.id, data_url, model)
        res["data_url"] = data_url
        res["model"] = model
        return res

    def check_curseforge_key(self, key: str) -> dict:
        clean = key.strip() or self._config.curseforge_api_key
        return test_curseforge_key(clean)

    def create_desktop_shortcut(self) -> dict:
        try:
            app_dir = get_app_dir()
            script = app_dir / "create_shortcut.bat"
            if script.exists():
                flags = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)
                si = subprocess.STARTUPINFO()
                si.dwFlags |= subprocess.STARTF_USESHOWWINDOW
                si.wShowWindow = 0
                subprocess.Popen(
                    ["cmd", "/c", str(script)],
                    cwd=str(app_dir),
                    creationflags=flags,
                    startupinfo=si,
                )
                return {"ok": True}
            return {"ok": False, "error": "Файл create_shortcut.bat не найден."}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def open_instance_folder(self, subfolder: str = "") -> dict:
        if not self._active_instance:
            return {"ok": False}
        target = self._active_instance.game_dir(self._config.base_dir)
        if subfolder:
            target = target / subfolder
        open_folder(target)
        return {"ok": True}

    def open_external_url(self, url: str) -> dict:
        u = str(url or "").strip()
        if not (u.startswith("https://") or u.startswith("http://")):
            return {"ok": False, "error": "Недопустимая ссылка"}
        webbrowser.open(u)
        return {"ok": True}

    def check_java_for_active(self) -> dict:
        if not self._active_instance:
            return {"ok": False, "required": 21, "found_version": None, "found_path": ""}
        from core.mc_engine import find_best_java_for_mc
        return find_best_java_for_mc(self._active_instance.mc_version, self._config.java_path)

    def check_mod_updates(self) -> dict:
        if not self._active_instance:
            return {"ok": False, "error": "Нет активной сборки"}
        inst = self._active_instance
        try:
            updated = auto_update_mods_modrinth(
                inst.mods_dir(self._config.base_dir),
                inst.mc_version,
                inst.loader,
                on_status=lambda m: self._emit("status", {"text": m}),
            )
            return {"ok": True, "updated": updated}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def analyze_last_crash(self) -> dict:
        if not self._last_logs:
            return {"title": "Лог пока пуст", "details": "Сначала запустите сборку.", "culprits": [], "missing_deps": []}
        mdir = self._active_instance.mods_dir(self._config.base_dir) if self._active_instance else None
        res = analyze_crash_log(self._last_logs, mods_dir=mdir)
        res["instance_id"] = self._active_instance.id if self._active_instance else ""
        return res

    def install_missing_dependency(self, mod_id: str) -> dict:
        pass
        inst = self._active_instance
        if not inst:
            return {"ok": False, "error": "Нет активной сборки"}
        q = str(mod_id or "").strip()
        if not q:
            return {"ok": False, "error": "Не указан ID мода"}
        mc_ver = inst.mc_version
        loader = inst.loader
        mods_dir = inst.mods_dir(self._config.base_dir)
        mods_dir.mkdir(parents=True, exist_ok=True)
        norm_q = q.lower().replace("-", "").replace("_", "")

        def _pick_best(items):
            if not items:
                return None
            for it in items:
                slug = str(getattr(it, "slug", "") or getattr(it, "project_id", "") or "").lower().replace("-", "").replace("_", "")
                title = str(getattr(it, "title", "") or "").lower().replace(" ", "").replace("-", "").replace("_", "")
                if norm_q and (slug == norm_q or title == norm_q):
                    return it
            for it in items:
                slug = str(getattr(it, "slug", "") or getattr(it, "project_id", "") or "").lower().replace("-", "").replace("_", "")
                title = str(getattr(it, "title", "") or "").lower().replace(" ", "").replace("-", "").replace("_", "")
                if norm_q and (norm_q in slug or norm_q in title):
                    return it
            return items[0]

        try:
            mr_res = search_modrinth(q, "mod", mc_ver, loader, page=1, limit=10, sort_by="downloads")
            mr_items = mr_res.get("items") if isinstance(mr_res, dict) else mr_res
            cand = _pick_best(mr_items or [])
            if cand:
                info = get_modrinth_best_file(cand.project_id, mc_ver, loader, "mod")
                if info and info.download_url and info.filename:
                    dest = mods_dir / info.filename
                    download_file(info.download_url, dest)
                    try:
                        record_installed_item(
                            inst.game_dir(self._config.base_dir),
                            "mods",
                            info.filename,
                            {
                                "source": "Modrinth",
                                "project_id": cand.project_id,
                                "slug": getattr(cand, "slug", ""),
                                "title": cand.title,
                            },
                        )
                    except Exception:
                        pass
                    return {"ok": True, "source": "Modrinth", "title": cand.title, "filename": info.filename}
        except Exception:
            pass

        cf_key = (self._config.curseforge_api_key or "").strip()
        if cf_key:
            try:
                cf_res = search_curseforge(cf_key, q, "mod", mc_ver, loader, page=1, limit=10, sort_by="downloads")
                cf_items = cf_res.get("items") if isinstance(cf_res, dict) else cf_res
                cand = _pick_best(cf_items or [])
                if cand:
                    info = get_curseforge_best_file(cf_key, cand.project_id, mc_ver, loader, "mod")
                    if info and info.download_url and info.filename:
                        dest = mods_dir / info.filename
                        download_file(info.download_url, dest)
                        try:
                            record_installed_item(
                                inst.game_dir(self._config.base_dir),
                                "mods",
                                info.filename,
                                {
                                    "source": "CurseForge",
                                    "project_id": str(cand.project_id),
                                    "slug": getattr(cand, "slug", ""),
                                    "title": cand.title,
                                },
                            )
                        except Exception:
                            pass
                        return {"ok": True, "source": "CurseForge", "title": cand.title, "filename": info.filename}
            except Exception as exc:
                return {"ok": False, "error": f"Не удалось скачать {q}: {exc}"}

        return {"ok": False, "error": f"Мод «{q}» не найден под {loader} {mc_ver}."}

    def _sync_frostium_watermark_mod(self, inst, cfg) -> None:
        pass
        try:
            mods_dir_p = inst.mods_dir(cfg.base_dir)
            if mods_dir_p.exists():
                for nm in (
                    "frostium-watermark-1.0.jar",
                    "frostium-watermark-1.0.jar.disabled",
                    "frostium-watermark-26.jar",
                    "frostium-watermark-26.jar.disabled",
                ):
                    p = mods_dir_p / nm
                    if p.exists():
                        p.unlink()
            return
            is_fabric = (getattr(inst, "loader", "") or "").lower() == "fabric"
            mc_ver = str(getattr(inst, "mc_version", "") or "").strip()
            is_unobf_26 = mc_ver.startswith("26.4")
            is_120_121 = mc_ver.startswith("1.20.") or mc_ver == "1.20" or mc_ver.startswith("1.21.") or mc_ver == "1.21"

            if not is_fabric or (not is_unobf_26 and not is_120_121):
                for nm in (
                    "frostium-watermark-1.0.jar",
                    "frostium-watermark-1.0.jar.disabled",
                    "frostium-watermark-26.jar",
                    "frostium-watermark-26.jar.disabled",
                ):
                    p = mods_dir_p / nm
                    if p.exists():
                        p.unlink()
                return

            target_name = "frostium-watermark-26.jar" if is_unobf_26 else "frostium-watermark-1.0.jar"
            stale_name = "frostium-watermark-1.0.jar" if is_unobf_26 else "frostium-watermark-26.jar"
            for nm in (stale_name, stale_name + ".disabled"):
                stale = mods_dir_p / nm
                if stale.exists():
                    stale.unlink()

            disabled_dst = mods_dir_p / (target_name + ".disabled")
            dst = mods_dir_p / target_name
            if disabled_dst.exists():
                if dst.exists():
                    dst.unlink()
                return

            candidates = [
                get_app_dir() / "data" / "mods" / target_name,
                Path(cfg.base_dir) / "data" / "mods" / target_name,
            ]
            src = next((p for p in candidates if p.exists() and p.is_file()), None)
            if not src:
                return
            need_copy = not dst.exists()
            if not need_copy:
                s_stat = src.stat()
                d_stat = dst.stat()
                need_copy = (s_stat.st_size != d_stat.st_size) or (s_stat.st_mtime > d_stat.st_mtime)
            if need_copy:
                shutil.copy2(src, dst)
            has_fabric_api = any(
                ("fabric-api" in p.name.lower() or "fabric_api" in p.name.lower())
                and not p.name.lower().endswith(".disabled")
                for p in mods_dir_p.glob("*.jar")
            )
            if not has_fabric_api:
                try:
                    self._emit("status", {"text": "Скачиваю необходимый Fabric API..."})
                    dinfo = get_modrinth_best_file("fabric-api", mc_ver, "fabric", "mod")
                    if dinfo and dinfo.download_url:
                        download_file(dinfo.download_url, mods_dir_p / dinfo.filename)
                except Exception:
                    pass
        except Exception:
            pass

    _LICENSE_ONLY_DOMAINS = (
        "hypixel.net", "mccisland.net", "originrealms.com", "cubecraft.net",
        "wynncraft.com", "2b2t.org", "mineplex.com", "hoplite.gg",
        "tubnet.gg", "hivemc.com", "manacube.com", "purpleprison.net",
    )

    def _quick_servers_path(self) -> Path:
        p = get_app_dir() / "data" / "quick_servers.json"
        p.parent.mkdir(parents=True, exist_ok=True)
        return p

    def _load_quick_servers(self) -> list:
        p = self._quick_servers_path()
        if not p.exists():
            return []
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            return data if isinstance(data, list) else []
        except Exception:
            return []

    def _save_quick_servers(self, items: list) -> None:
        self._quick_servers_path().write_text(
            json.dumps(items, ensure_ascii=False, indent=2), encoding="utf-8"
        )

    def _is_known_license_only(self, address: str) -> bool:
        host = str(address or "").strip().lower().split(":", 1)[0]
        return any(host == d or host.endswith("." + d) for d in self._LICENSE_ONLY_DOMAINS)

    def get_quick_servers(self) -> dict:
        return {"ok": True, "servers": self._load_quick_servers()}

    _TRANSLATE_CACHE: dict = {}

    def translate_text(self, text: str, target_lang: str = "uk") -> dict:
        pass
        src = str(text or "")
        lang = str(target_lang or self._config.language or "uk").strip().lower()
        if lang not in ("ru", "uk", "en", "de", "es", "fr", "it", "pl", "pt", "ja", "zh"):
            lang = "ru"
        if not src.strip():
            return {"ok": True, "text": src, "lang": lang}
        cache_key = (lang, src)
        if cache_key in self._TRANSLATE_CACHE:
            return {"ok": True, "text": self._TRANSLATE_CACHE[cache_key], "lang": lang}
        try:
            import requests as _req
            parts = []
            buf = ""
            for chunk in src.split("\n"):
                if len(buf) + len(chunk) + 1 > 1100 and buf:
                    parts.append(buf)
                    buf = chunk
                else:
                    buf = f"{buf}\n{chunk}" if buf else chunk
            if buf:
                parts.append(buf)
            out_parts = []
            for p in parts:
                r = _req.get(
                    "https://translate.googleapis.com/translate_a/single",
                    params={"client": "gtx", "sl": "auto", "tl": lang, "dt": "t", "q": p},
                    headers={"User-Agent": "FrostiumClient/1.0"},
                    timeout=10,
                )
                r.raise_for_status()
                data = r.json()
                translated = "".join(seg[0] for seg in (data[0] or []) if seg and seg[0])
                out_parts.append(translated)
            result = "\n".join(out_parts)
            if len(self._TRANSLATE_CACHE) > 250:
                self._TRANSLATE_CACHE.clear()
            self._TRANSLATE_CACHE[cache_key] = result
            return {"ok": True, "text": result, "lang": lang}
        except Exception as exc:
            return {"ok": False, "error": f"Не удалось перевести: {exc}"}

    def add_quick_server(self, name: str, address: str, online_only: bool = False, instance_id: str = "") -> dict:
        addr = str(address or "").strip()
        if not addr or " " in addr:
            return {"ok": False, "error": "Укажите корректный адрес сервера (например, play.example.com)."}
        title = str(name or "").strip() or addr.split(":", 1)[0]
        auto_lic = self._is_known_license_only(addr)
        import uuid as _uuid
        items = self._load_quick_servers()
        items.append({
            "id": _uuid.uuid4().hex[:10],
            "name": title[:40],
            "address": addr[:120],
            "online_only": bool(online_only) or auto_lic,
            "auto_license": auto_lic,
            "instance_id": str(instance_id or "").strip(),
        })
        self._save_quick_servers(items)
        return {"ok": True, "servers": items, "auto_license": auto_lic}

    def delete_quick_server(self, server_id: str) -> dict:
        items = [s for s in self._load_quick_servers() if s.get("id") != server_id]
        self._save_quick_servers(items)
        return {"ok": True, "servers": items}

    def update_quick_server_instance(self, server_id: str, instance_id: str) -> dict:
        items = self._load_quick_servers()
        updated = False
        inst_id = str(instance_id or "").strip()
        for s in items:
            if s.get("id") == server_id:
                s["instance_id"] = inst_id
                updated = True
                break
        if not updated:
            return {"ok": False, "error": "Сервер не найден."}
        self._save_quick_servers(items)
        return {"ok": True, "servers": items}

    @staticmethod
    def _resolve_mc_srv(host: str, timeout: float = 1.8) -> tuple[str, int] | None:
        import random
        import socket
        import struct
        name = f"_minecraft._tcp.{host.strip('.')}".encode("ascii", errors="ignore")
        if not name:
            return None
        tid = random.randint(0, 0xFFFF)
        header = struct.pack(">HHHHHH", tid, 0x0100, 1, 0, 0, 0)
        qname = b"".join(bytes([len(p)]) + p for p in name.split(b".") if p) + b"\x00"
        query = header + qname + struct.pack(">HH", 33, 1)

        def _skip_name(buf: bytes, off: int) -> int:
            while off < len(buf):
                ln = buf[off]
                if ln == 0:
                    return off + 1
                if (ln & 0xC0) == 0xC0:
                    return off + 2
                off += 1 + ln
            return len(buf)

        def _read_name(buf: bytes, off: int) -> tuple[str, int]:
            labels = []
            jumped = False
            orig_next = off
            for _ in range(32):
                if off >= len(buf):
                    break
                ln = buf[off]
                if ln == 0:
                    off += 1
                    break
                if (ln & 0xC0) == 0xC0:
                    if not jumped:
                        orig_next = off + 2
                        jumped = True
                    off = ((ln & 0x3F) << 8) | buf[off + 1]
                    continue
                off += 1
                labels.append(buf[off:off + ln].decode("ascii", errors="ignore"))
                off += ln
            return ".".join(labels), (orig_next if jumped else off)

        for dns_ip in ("1.1.1.1", "8.8.8.8"):
            try:
                with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
                    s.settimeout(timeout)
                    s.sendto(query, (dns_ip, 53))
                    resp, _ = s.recvfrom(4096)
                if len(resp) < 12:
                    continue
                _, flags, qdcount, ancount, _, _ = struct.unpack(">HHHHHH", resp[:12])
                if (flags & 0x0F) != 0 or ancount == 0:
                    continue
                off = 12
                for _ in range(qdcount):
                    off = _skip_name(resp, off) + 4
                best = None
                for _ in range(ancount):
                    off = _skip_name(resp, off)
                    if off + 10 > len(resp):
                        break
                    rtype, rclass, _ttl, rdlen = struct.unpack(">HHIH", resp[off:off + 10])
                    off += 10
                    if rtype == 33 and rclass == 1 and rdlen >= 7 and off + rdlen <= len(resp):
                        priority, weight, port = struct.unpack(">HHH", resp[off:off + 6])
                        target, _ = _read_name(resp, off + 6)
                        if target and port > 0:
                            cand = (priority, -weight, target.rstrip("."), port)
                            if best is None or cand < best:
                                best = cand
                    off += rdlen
                if best:
                    return best[2], best[3]
            except Exception:
                continue
        return None

    @staticmethod
    def _slp_ping_mc(
        address: str,
        timeout: float = 2.5,
        override_port: int | None = None,
        handshake_host: str | None = None,
    ) -> dict | None:
        import socket
        import struct
        raw = str(address or "").strip()
        if not raw:
            return None
        if override_port is not None:
            host, port = raw, int(override_port)
        elif ":" in raw and raw.count(":") == 1:
            host, port_s = raw.split(":", 1)
            try:
                port = int(port_s)
            except ValueError:
                return None
        else:
            host, port = raw, 25565
        hs_host = (handshake_host or host).strip()

        def _pack_varint(val: int) -> bytes:
            out = bytearray()
            while True:
                temp = val & 0x7F
                val >>= 7
                if val != 0:
                    temp |= 0x80
                out.append(temp)
                if val == 0:
                    break
            return bytes(out)

        def _read_varint(sock: socket.socket) -> int:
            num_read = 0
            result = 0
            while True:
                b = sock.recv(1)
                if not b:
                    raise EOFError("closed")
                val = b[0] & 0x7F
                result |= val << (7 * num_read)
                num_read += 1
                if num_read > 5:
                    raise ValueError("varint too big")
                if (b[0] & 0x80) == 0:
                    break
            return result

        def _recv_exact(sock: socket.socket, n: int) -> bytes:
            buf = bytearray()
            while len(buf) < n:
                chunk = sock.recv(n - len(buf))
                if not chunk:
                    raise EOFError("closed")
                buf.extend(chunk)
            return bytes(buf)

        try:
            with socket.create_connection((host, port), timeout=timeout) as sock:
                sock.settimeout(timeout)
                host_b = hs_host.encode("utf-8")
                handshake = (
                    _pack_varint(0x00)
                    + _pack_varint(47)
                    + _pack_varint(len(host_b))
                    + host_b
                    + struct.pack(">H", port)
                    + _pack_varint(1)
                )
                sock.sendall(_pack_varint(len(handshake)) + handshake)
                sock.sendall(b"\x01\x00")
                _read_varint(sock)
                pkt_id = _read_varint(sock)
                if pkt_id != 0x00:
                    return None
                str_len = _read_varint(sock)
                if str_len <= 0 or str_len > 2 * 1024 * 1024:
                    return None
                data = json.loads(_recv_exact(sock, str_len).decode("utf-8", errors="replace")) or {}
                pl = data.get("players") or {}
                fav = str(data.get("favicon") or "")
                return {
                    "ok": True,
                    "online": True,
                    "players_online": int(pl.get("online") or 0),
                    "players_max": int(pl.get("max") or 0),
                    "icon": fav if fav.startswith("data:image/") and len(fav) < 262144 else "",
                }
        except Exception:
            return None

    def ping_quick_server(self, address: str) -> dict:
        addr = str(address or "").strip()
        if not addr:
            return {"ok": False, "online": False}
        direct = self._slp_ping_mc(addr)
        if direct is not None:
            return direct
        if ":" not in addr:
            srv = self._resolve_mc_srv(addr)
            if srv:
                srv_host, srv_port = srv
                srv_res = self._slp_ping_mc(srv_host, override_port=srv_port, handshake_host=addr)
                if srv_res is not None:
                    return srv_res
        import requests as _req
        hdrs = {"User-Agent": "FrostiumClient/1.0", "Cache-Control": "no-cache", "Pragma": "no-cache"}
        try:
            r2 = _req.get(f"https://api.mcstatus.io/v2/status/java/{addr}", headers=hdrs, timeout=6)
            if r2.ok:
                d2 = r2.json() or {}
                if d2.get("online"):
                    pl2 = d2.get("players") or {}
                    ico2 = str(d2.get("icon") or "")
                    return {
                        "ok": True,
                        "online": True,
                        "players_online": int(pl2.get("online") or 0),
                        "players_max": int(pl2.get("max") or 0),
                        "icon": ico2 if ico2.startswith("data:image/") and len(ico2) < 262144 else "",
                    }
        except Exception:
            pass
        try:
            r = _req.get(f"https://api.mcsrvstat.us/3/{addr}", headers=hdrs, timeout=6)
            if not r.ok:
                return {"ok": False, "online": False}
            d = r.json() or {}
            pl = d.get("players") or {}
            ico = str(d.get("icon") or "")
            return {
                "ok": True,
                "online": bool(d.get("online")),
                "players_online": int(pl.get("online") or 0),
                "players_max": int(pl.get("max") or 0),
                "icon": ico if ico.startswith("data:image/") and len(ico) < 262144 else "",
            }
        except Exception:
            return {"ok": False, "online": False}

    def start_game(self, ram_mb: int, server_address: str = "", instance_id: str = "") -> dict:
        if self._is_running:
            return {"ok": False, "error": "Игра уже запускается или запущена."}

        inst = find_instance(self._instances, instance_id) if instance_id else self._active_instance
        if not inst:
            inst = self._active_instance
        if not inst:
            return {"ok": False, "error": "Нет выбранной сборки."}

        srv_addr = str(server_address or "").strip()
        acc = self._active_account
        if srv_addr:
            saved_srv = next(
                (s for s in self._load_quick_servers() if str(s.get("address", "")).strip().lower() == srv_addr.lower()),
                None,
            )
            needs_license = bool((saved_srv and saved_srv.get("online_only")) or self._is_known_license_only(srv_addr))
            if needs_license and (not acc or acc.kind != "microsoft"):
                return {
                    "ok": False,
                    "license_required": True,
                    "error": "Этот сервер доступен только с лицензионного аккаунта Microsoft.",
                }

        inst.ram_mb = max(512, int(ram_mb)) if int(ram_mb or 0) >= 512 else inst.ram_mb
        save_instances(self._instances)
        self._is_running = True
        self._last_logs = []

        cfg = self._config

        def worker() -> None:
            import time as _time
            from datetime import datetime as _dt
            session_start = None
            try:
                if getattr(inst, "auto_backup_worlds", False):
                    try:
                        _saves_dir = inst.game_dir(cfg.base_dir) / "saves"
                        if _saves_dir.exists() and any(p.is_dir() for p in _saves_dir.iterdir()):
                            _safe = re.sub(r"[^a-zA-Z0-9_\-]+", "_", inst.name or inst.id).strip("_") or inst.id[:8]
                            _stamp = _dt.now().strftime("%Y%m%d_%H%M%S")
                            _bkp_root = Path(cfg.base_dir) / "backups"
                            _bkp_root.mkdir(parents=True, exist_ok=True)
                            _dst = _bkp_root / f"{_safe}_auto_{_stamp}" / "saves"
                            shutil.copytree(_saves_dir, _dst, dirs_exist_ok=True)
                            _old = sorted(
                                [d for d in _bkp_root.iterdir() if d.is_dir() and d.name.startswith(f"{_safe}_auto_")],
                                key=lambda p: p.name,
                                reverse=True,
                            )
                            for _stale in _old[3:]:
                                shutil.rmtree(_stale, ignore_errors=True)
                    except Exception:
                        pass

                is_modpack = (getattr(inst, "group", "") or "").strip().lower() in ("модпаки", "modpacks")
                if cfg.auto_update_mods and not is_modpack and inst.loader.lower() != "vanilla":
                    def _bg_upd() -> None:
                        cache_file = Path(cfg.base_dir) / "data" / "mod_update_cache.json"
                        now_ts = _time.time()
                        cache_data = {}
                        try:
                            if cache_file.exists():
                                cache_data = json.loads(cache_file.read_text(encoding="utf-8"))
                        except Exception:
                            cache_data = {}
                        last_chk = float(cache_data.get(inst.id, 0.0))
                        if now_ts - last_chk >= 6 * 3600:
                            mods_dir_p = inst.mods_dir(cfg.base_dir)
                            if mods_dir_p.exists() and any(mods_dir_p.glob("*.jar")):
                                try:
                                    auto_update_mods_modrinth(mods_dir_p, inst.mc_version, inst.loader)
                                except Exception:
                                    pass
                            cache_data[inst.id] = now_ts
                            try:
                                cache_file.parent.mkdir(parents=True, exist_ok=True)
                                cache_file.write_text(json.dumps(cache_data), encoding="utf-8")
                            except Exception:
                                pass
                    threading.Thread(target=_bg_upd, daemon=True).start()

                self._sync_frostium_watermark_mod(inst, cfg)
                try:
                    _gdir = inst.game_dir(cfg.base_dir)
                    _acc_lines = []
                    for _a in self._accounts:
                        _u = getattr(_a, "username", "").strip()
                        if not _u:
                            continue
                        _k = "ms" if getattr(_a, "kind", "offline") == "microsoft" else "offline"
                        _acc_lines.append(f"{_u}|{_k}")
                    if _acc_lines:
                        (_gdir / "frostium_accounts.txt").write_text("\n".join(_acc_lines), encoding="utf-8")
                except Exception:
                    pass

                if srv_addr:
                    try:
                        _saved_srv = next(
                            (s for s in self._load_quick_servers() if str(s.get("address", "")).strip().lower() == srv_addr.lower()),
                            None,
                        )
                        _srv_name = str((_saved_srv or {}).get("name") or srv_addr).strip()
                        ensure_server_in_servers_dat(inst.game_dir(cfg.base_dir), _srv_name, srv_addr)
                    except Exception:
                        pass

                proc = launch_instance(
                    inst, cfg, account=acc,
                    on_status=lambda msg: self._emit("status", {"text": msg}),
                    on_progress=lambda c, t: self._emit("progress", {"current": c, "total": t}),
                    server_address=srv_addr,
                )
                session_start = _time.time()
                inst.last_played = _dt.now().strftime("%Y-%m-%d %H:%M")
                save_instances(self._instances)
                if acc and acc.kind == "microsoft":
                    save_accounts(self._accounts)
                self._emit("game_state", {"running": True, "text": f"В игре: {inst.name}"})
                threading.Thread(target=self._update_discord_playing, args=(inst,), daemon=True).start()
                def _trim_ram() -> None:
                    try:
                        import gc
                        gc.collect()
                        if os.name == "nt":
                            import ctypes
                            k32 = ctypes.windll.kernel32
                            psapi = ctypes.windll.psapi
                            psapi.EmptyWorkingSet(k32.GetCurrentProcess())
                    except Exception:
                        pass
                threading.Timer(1.5, _trim_ram).start()
                if getattr(cfg, "close_on_launch", False) and self._window is not None:
                    try:
                        self._window.destroy()
                    except Exception:
                        pass
                    return
                did_minimize = False
                was_maximized = False
                launcher_hwnd = 0
                want_minimize = bool(getattr(cfg, "minimize_on_launch", False) and self._window is not None)
                start_wait_ts = _time.time()

                def _find_launcher_hwnd() -> int:
                    try:
                        import ctypes
                        from ctypes import wintypes
                        user32 = ctypes.windll.user32
                        my_pid = os.getpid()
                        result = 0

                        @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
                        def _cb(hwnd, _lp):
                            nonlocal result
                            if not user32.IsWindowVisible(hwnd):
                                return True
                            wpid = wintypes.DWORD()
                            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(wpid))
                            if wpid.value == my_pid:
                                rect = wintypes.RECT()
                                if user32.GetWindowRect(hwnd, ctypes.byref(rect)):
                                    if (rect.right - rect.left) >= 300 and (rect.bottom - rect.top) >= 200:
                                        result = int(hwnd)
                                        return False
                            return True

                        user32.EnumWindows(_cb, 0)
                        return result
                    except Exception:
                        return 0

                def _do_minimize() -> None:
                    nonlocal did_minimize, was_maximized, launcher_hwnd
                    try:
                        import ctypes
                        launcher_hwnd = _find_launcher_hwnd()
                        if launcher_hwnd:
                            was_maximized = bool(ctypes.windll.user32.IsZoomed(launcher_hwnd))
                        self._window.minimize()
                        did_minimize = True
                    except Exception:
                        pass

                def _has_visible_game_window(pid: int) -> bool:
                    try:
                        import ctypes
                        from ctypes import wintypes
                        user32 = ctypes.windll.user32
                        found = False

                        @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
                        def _enum_cb(hwnd, _lparam):
                            nonlocal found
                            if not user32.IsWindowVisible(hwnd):
                                return True
                            win_pid = wintypes.DWORD()
                            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(win_pid))
                            if win_pid.value == pid:
                                rect = wintypes.RECT()
                                if user32.GetWindowRect(hwnd, ctypes.byref(rect)):
                                    if (rect.right - rect.left) >= 200 and (rect.bottom - rect.top) >= 150:
                                        found = True
                                        return False
                            return True

                        user32.EnumWindows(_enum_cb, 0)
                        return found
                    except Exception:
                        return False

                def _maybe_minimize(log_line: str = "") -> None:
                    if did_minimize or not want_minimize or self._window is None:
                        return
                    if (_time.time() - start_wait_ts) < 2.0:
                        return
                    if _has_visible_game_window(proc.pid):
                        _do_minimize()
                        return
                    low = log_line.lower()
                    if "sound engine started" in low or "openal initialized" in low:
                        _do_minimize()

                if proc.stdout:
                    for line in proc.stdout:
                        clean = line.rstrip()
                        if clean:
                            self._last_logs.append(clean)
                            if len(self._last_logs) > 600:
                                self._last_logs.pop(0)
                            self._emit("log", {"line": clean})
                            _maybe_minimize(clean)
                code = proc.wait()
                if cfg.share_options:
                    sync_all_shared_options(self._instances, cfg, preferred_instance=inst)
                if code != 0:
                    diagnosis = analyze_crash_log(self._last_logs, mods_dir=inst.mods_dir(cfg.base_dir))
                    diagnosis["instance_id"] = inst.id
                    self._emit("crash", diagnosis)
                else:
                    self._emit("crash_clear", {"instance_id": inst.id})
                self._emit("status", {"text": f"Сессия завершена (код {code})"})
            except Exception as exc:
                self._emit("error", {"text": str(exc)})
            finally:
                if session_start is not None:
                    inst.playtime_sec = int(getattr(inst, "playtime_sec", 0)) + max(0, int(_time.time() - session_start))
                    save_instances(self._instances)
                    self._emit("instance_updated", {"instance": inst.to_dict(), "instances": [i.to_dict() for i in self._instances]})
                self._is_running = False
                self._emit("game_state", {"running": False, "text": "Готово к запуску"})
                if self._window is not None and did_minimize:
                    try:
                        import ctypes
                        hwnd = launcher_hwnd or _find_launcher_hwnd()
                        if was_maximized:
                            if hwnd:
                                ctypes.windll.user32.ShowWindow(hwnd, 3)
                            else:
                                self._window.maximize()
                        else:
                            if hwnd:
                                ctypes.windll.user32.ShowWindow(hwnd, 9)
                            else:
                                self._window.restore()
                        if hwnd:
                            ctypes.windll.user32.SetForegroundWindow(hwnd)
                    except Exception:
                        try:
                            self._window.restore()
                        except Exception:
                            pass
                threading.Thread(target=self._update_discord_idle, daemon=True).start()

        threading.Thread(target=worker, daemon=True).start()
        return {"ok": True}

    def search_content(
        self, source: str, content_key: str, query: str, page: int = 1, sort_by: str = "downloads", limit: int = 25
    ) -> dict:
        if not self._active_instance:
            return {"ok": False, "error": "Нет активной сборки"}
        inst = self._active_instance
        limit = max(10, min(100, int(limit or 25)))
        if source == "CurseForge" and limit > 50:
            limit = 50
        try:
            search_mc_ver = "" if content_key == "modpack" else inst.mc_version
            search_loader = "" if content_key == "modpack" else inst.loader
            if source == "CurseForge":
                items, total = search_curseforge(
                    self._config.curseforge_api_key, query, content_key,
                    search_mc_ver, search_loader, page=page, limit=limit, sort_by=sort_by,
                )
            else:
                items, total = search_modrinth(
                    query, content_key, search_mc_ver, search_loader,
                    page=page, limit=limit, sort_by=sort_by,
                )
            ctype_folder = CONTENT_TYPES.get(content_key, CONTENT_TYPES["mod"])["folder"]
            gdir = inst.game_dir(self._config.base_dir)
            out_items = []
            for it in items:
                d = it.to_dict()
                is_inst, fname = is_item_installed(gdir, ctype_folder, d)
                d["installed"] = is_inst
                d["installed_file"] = fname
                out_items.append(d)
            return {
                "ok": True,
                "items": out_items,
                "total": total,
                "page": int(page),
                "limit": limit,
            }
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def get_project_details(self, source: str, project_id: str) -> dict:
        import time as _time
        import requests as _req
        from concurrent.futures import ThreadPoolExecutor as _Pool

        pid = str(project_id or "").strip()
        if not pid:
            return {"ok": False, "error": "Нет ID проекта."}

        if not hasattr(self, "_detail_cache"):
            self._detail_cache = {}
        elif len(self._detail_cache) > 30:
            oldest = next(iter(self._detail_cache))
            del self._detail_cache[oldest]
        if not hasattr(self, "_detail_session"):
            self._detail_session = _req.Session()

        cache_key = f"{source}:{pid}"
        cached = self._detail_cache.get(cache_key)
        if cached and (_time.time() - cached[0]) < 600:
            return cached[1]

        sess = self._detail_session
        try:
            if source == "CurseForge":
                if not self._config.curseforge_api_key.strip():
                    return {"ok": False, "error": "Для CurseForge не задан API-ключ."}
                headers = {
                    "Accept": "application/json",
                    "x-api-key": self._config.curseforge_api_key.strip(),
                    "User-Agent": "FrostiumClient/1.0.0 (modern-minecraft-client)",
                }
                def _get_mod():
                    r = sess.get(f"https://api.curseforge.com/v1/mods/{pid}", headers=headers, timeout=10)
                    r.raise_for_status()
                    return (r.json() or {}).get("data") or {}
                def _get_desc():
                    try:
                        r = sess.get(f"https://api.curseforge.com/v1/mods/{pid}/description", headers=headers, timeout=10)
                        return ((r.json() or {}).get("data") or "") if r.ok else ""
                    except Exception:
                        return ""
                with _Pool(max_workers=2) as pool:
                    f_mod = pool.submit(_get_mod)
                    f_desc = pool.submit(_get_desc)
                    m = f_mod.result()
                    body_html = f_desc.result()

                authors = m.get("authors") or []
                logo = m.get("logo") or {}
                links = m.get("links") or {}
                shots = [
                    {
                        "url": s.get("url") or "",
                        "thumb": s.get("thumbnailUrl") or s.get("url") or "",
                        "title": s.get("title") or "",
                        "description": s.get("description") or "",
                    }
                    for s in (m.get("screenshots") or [])
                    if s.get("url")
                ]
                res = {
                    "ok": True,
                    "source": "CurseForge",
                    "project_id": pid,
                    "title": m.get("name") or "",
                    "author": authors[0].get("name", "") if authors else "",
                    "description": m.get("summary") or "",
                    "body_html": body_html,
                    "body_md": "",
                    "icon_url": logo.get("url") or "",
                    "downloads": int(m.get("downloadCount") or 0),
                    "followers": int(m.get("thumbsUpCount") or 0),
                    "categories": [c.get("name", "") for c in (m.get("categories") or [])[:5] if c.get("name")],
                    "gallery": shots,
                    "url": links.get("websiteUrl") or "",
                }
                self._detail_cache[cache_key] = (_time.time(), res)
                return res

            r_proj = sess.get(
                f"https://api.modrinth.com/v2/project/{pid}",
                headers={"User-Agent": "FrostiumClient/1.0.0 (modern-minecraft-client)"},
                timeout=10,
            )
            r_proj.raise_for_status()
            p = r_proj.json() or {}
            shots = [
                {
                    "url": g.get("raw_url") or g.get("url") or "",
                    "thumb": g.get("url") or g.get("raw_url") or "",
                    "title": g.get("title") or "",
                    "description": g.get("description") or "",
                }
                for g in (p.get("gallery") or [])
                if g.get("url") or g.get("raw_url")
            ]
            ptype = p.get("project_type") or "mod"
            slug = p.get("slug") or pid
            res = {
                "ok": True,
                "source": "Modrinth",
                "project_id": pid,
                "title": p.get("title") or "",
                "author": "",
                "description": p.get("description") or "",
                "body_html": "",
                "body_md": p.get("body") or "",
                "icon_url": p.get("icon_url") or "",
                "downloads": int(p.get("downloads") or 0),
                "followers": int(p.get("followers") or 0),
                "categories": (p.get("categories") or [])[:5],
                "gallery": shots,
                "url": f"https://modrinth.com/{ptype}/{slug}",
            }
            self._detail_cache[cache_key] = (_time.time(), res)
            return res
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def install_content(self, item: dict) -> dict:
        if not self._active_instance:
            return {"ok": False, "error": "Нет активной сборки"}
        inst = self._active_instance
        source = item.get("source", "Modrinth")
        project_id = item.get("project_id", "")
        content_key = item.get("project_type", "mod")
        ctype = CONTENT_TYPES.get(content_key, CONTENT_TYPES["mod"])
        target_dir = inst.game_dir(self._config.base_dir) / ctype["folder"]

        try:
            if source == "CurseForge":
                info = get_curseforge_best_file(
                    self._config.curseforge_api_key, project_id, inst.mc_version, inst.loader, content_key
                )
            else:
                info = get_modrinth_best_file(project_id, inst.mc_version, inst.loader, content_key)
            if not info:
                return {"ok": False, "error": "Не найден файл под эту версию и загрузчик."}
            dest = target_dir / info.filename
            download_file(info.download_url, dest)
            record_installed_item(inst.game_dir(self._config.base_dir), ctype["folder"], info.filename, item)

            installed_deps = []
            if content_key == "mod" and project_id:
                try:
                    import requests as _req
                    visited_deps = {str(project_id)}
                    queue = [(source, str(project_id), 0)]
                    headers_mr = {"User-Agent": "FrostiumClient/1.0.0 (modern-minecraft-client)"}
                    while queue:
                        cur_src, cur_id, depth = queue.pop(0)
                        if depth >= 2:
                            continue
                        if cur_src == "Modrinth":
                            ver_url = f"https://api.modrinth.com/v2/project/{cur_id}/version"
                            params = {"game_versions": json.dumps([inst.mc_version])}
                            if inst.loader and inst.loader.lower() != "vanilla":
                                params["loaders"] = json.dumps([inst.loader.lower()])
                            rv = _req.get(ver_url, params=params, headers=headers_mr, timeout=10)
                            if not rv.ok:
                                continue
                            vers = rv.json()
                            if not vers:
                                continue
                            for dep in (vers[0].get("dependencies") or []):
                                dpid = str(dep.get("project_id") or "")
                                if dep.get("dependency_type") == "required" and dpid and dpid not in visited_deps:
                                    visited_deps.add(dpid)
                                    dinfo = get_modrinth_best_file(dpid, inst.mc_version, inst.loader, "mod")
                                    if dinfo and not (target_dir / dinfo.filename).exists():
                                        download_file(dinfo.download_url, target_dir / dinfo.filename)
                                        installed_deps.append(dinfo.filename)
                                    queue.append(("Modrinth", dpid, depth + 1))
                        elif cur_src == "CurseForge" and self._config.curseforge_api_key:
                            cf_hdr = {"x-api-key": self._config.curseforge_api_key, "Accept": "application/json"}
                            rv = _req.get(
                                f"https://api.curseforge.com/v1/mods/{cur_id}/files",
                                params={"gameVersion": inst.mc_version, "pageSize": 10},
                                headers=cf_hdr, timeout=10,
                            )
                            if not rv.ok:
                                continue
                            files = (rv.json().get("data") or [])
                            if not files:
                                continue
                            for dep in (files[0].get("dependencies") or []):
                                dpid = str(dep.get("modId") or "")
                                if dep.get("relationType") == 3 and dpid and dpid not in visited_deps:
                                    visited_deps.add(dpid)
                                    dinfo = get_curseforge_best_file(
                                        self._config.curseforge_api_key, dpid, inst.mc_version, inst.loader, "mod"
                                    )
                                    if dinfo and not (target_dir / dinfo.filename).exists():
                                        download_file(dinfo.download_url, target_dir / dinfo.filename)
                                        installed_deps.append(dinfo.filename)
                                    queue.append(("CurseForge", dpid, depth + 1))
                except Exception:
                    pass
            return {"ok": True, "filename": info.filename, "folder": ctype["folder"], "deps": installed_deps}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def get_installed_mods(self) -> dict:
        if not self._active_instance:
            return {"ok": True, "mods": []}
        mods_dir = self._active_instance.mods_dir(self._config.base_dir)
        return {"ok": True, "mods": list_installed_mods(mods_dir)}

    def toggle_installed_mod(self, filename: str) -> dict:
        if not self._active_instance:
            return {"ok": False}
        mods_dir = self._active_instance.mods_dir(self._config.base_dir)
        ok = toggle_mod(mods_dir, filename)
        return {"ok": ok, "mods": list_installed_mods(mods_dir)}

    def delete_installed_mod(self, filename: str) -> dict:
        if not self._active_instance:
            return {"ok": False}
        mods_dir = self._active_instance.mods_dir(self._config.base_dir)
        ok = delete_mod(mods_dir, filename)
        if ok:
            remove_installed_meta_by_file(self._active_instance.game_dir(self._config.base_dir), "mods", filename)
        return {"ok": ok, "mods": list_installed_mods(mods_dir)}

    def _list_folder_files(self, folder: str) -> list:
        if not self._active_instance or folder not in ("resourcepacks", "shaderpacks"):
            return []
        target = self._active_instance.game_dir(self._config.base_dir) / folder
        target.mkdir(parents=True, exist_ok=True)
        items = []
        for p in sorted(target.iterdir(), key=lambda x: x.name.lower()):
            if not p.is_file():
                continue
            low = p.name.lower()
            if not (low.endswith(".zip") or low.endswith(".zip.disabled")):
                continue
            enabled = not low.endswith(".disabled")
            display = p.name[:-9] if not enabled else p.name
            items.append({
                "name": p.name,
                "display_name": display,
                "enabled": enabled,
                "size_kb": max(1, round(p.stat().st_size / 1024)),
            })
        return items

    def get_content_files(self, folder: str) -> dict:
        if folder not in ("resourcepacks", "shaderpacks"):
            return {"ok": False, "items": []}
        return {"ok": True, "items": self._list_folder_files(folder)}

    def toggle_content_file(self, folder: str, filename: str) -> dict:
        if not self._active_instance or folder not in ("resourcepacks", "shaderpacks"):
            return {"ok": False, "items": []}
        target = self._active_instance.game_dir(self._config.base_dir) / folder
        src = target / Path(filename).name
        if src.exists() and src.is_file():
            if src.name.lower().endswith(".disabled"):
                dst = target / src.name[:-9]
            else:
                dst = target / (src.name + ".disabled")
            try:
                src.rename(dst)
                return {"ok": True, "items": self._list_folder_files(folder)}
            except Exception:
                return {"ok": False, "items": self._list_folder_files(folder)}
        return {"ok": False, "items": self._list_folder_files(folder)}

    def delete_content_file(self, folder: str, filename: str) -> dict:
        if not self._active_instance or folder not in ("resourcepacks", "shaderpacks"):
            return {"ok": False, "items": []}
        target = self._active_instance.game_dir(self._config.base_dir) / folder
        src = target / Path(filename).name
        if src.exists() and src.is_file():
            try:
                src.unlink()
                remove_installed_meta_by_file(self._active_instance.game_dir(self._config.base_dir), folder, src.name)
                return {"ok": True, "items": self._list_folder_files(folder)}
            except Exception:
                return {"ok": False, "items": self._list_folder_files(folder)}
        return {"ok": False, "items": self._list_folder_files(folder)}

    def install_modpack_from_catalog(self, item: dict) -> dict:
        source = str(item.get("source") or "Modrinth")
        project_id = str(item.get("project_id") or "").strip()
        title = str(item.get("title") or "Modpack").strip()
        icon_url = str(item.get("icon_url") or "").strip()
        if not project_id:
            return {"ok": False, "error": "Не указан ID модпака."}

        def worker() -> None:
            import io as _io, zipfile as _zf, requests as _req
            from concurrent.futures import ThreadPoolExecutor as _TPE, as_completed as _as_comp
            try:
                self._emit("status", {"text": f"Загрузка модпака «{title}» ({source})..."})
                if source == "CurseForge":
                    if not self._config.curseforge_api_key.strip():
                        self._emit("error", {"text": "Для модпаков CurseForge нужен API-ключ."})
                        return
                    info = get_curseforge_best_file(
                        self._config.curseforge_api_key, project_id, "", "", "modpack"
                    )
                else:
                    info = get_modrinth_best_file(project_id, "", "", "modpack")

                if not info or not info.download_url:
                    self._emit("error", {"text": f"Не найден архив модпака «{title}»."})
                    return

                r = _req.get(info.download_url, headers={"User-Agent": "FrostiumClient/1.0.0 (modern-minecraft-client)"}, timeout=60)
                r.raise_for_status()
                raw = r.content

                skipped_mods = []
                skipped_lock = threading.Lock()
                with _zf.ZipFile(_io.BytesIO(raw), "r") as zf:
                    names = zf.namelist()
                    if "modrinth.index.json" in names:
                        idx = json.loads(zf.read("modrinth.index.json").decode("utf-8"))
                        deps = idx.get("dependencies") or {}
                        mc_ver = deps.get("minecraft") or "1.21.4"
                        loader = "Vanilla"
                        loader_ver = ""
                        for lk, lname in (
                            ("fabric-loader", "Fabric"),
                            ("forge", "Forge"),
                            ("neoforge", "NeoForge"),
                            ("quilt-loader", "Quilt"),
                        ):
                            if lk in deps:
                                loader = lname
                                loader_ver = deps[lk]
                                break
                        inst = create_instance(title, mc_ver, loader, loader_ver, ram_mb=4096, base_dir=self._config.base_dir)
                        inst.group = "Модпаки"
                        if icon_url:
                            inst.custom_icon = icon_url
                        gdir = inst.game_dir(self._config.base_dir)

                        files_list = idx.get("files") or []
                        total = len(files_list)
                        done = 0

                        def _dl_mr(entry):
                            urls = entry.get("downloads") or []
                            rel = entry.get("path") or ""
                            if not urls or not rel or ".." in rel:
                                with skipped_lock:
                                    skipped_mods.append({
                                        "project_id": "",
                                        "file_id": "",
                                        "filename": Path(rel).name if rel else "unknown",
                                        "reason": "Нет ссылки на скачивание",
                                        "url": urls[0] if urls else "",
                                    })
                                return False
                            dest = (gdir / rel).resolve()
                            if not dest.is_relative_to(gdir.resolve()):
                                with skipped_lock:
                                    skipped_mods.append({
                                        "project_id": "",
                                        "file_id": "",
                                        "filename": Path(rel).name if rel else "unknown",
                                        "reason": "Недопустимый путь",
                                        "url": urls[0] if urls else "",
                                    })
                                return False
                            dest.parent.mkdir(parents=True, exist_ok=True)
                            try:
                                download_file(urls[0], dest)
                                return True
                            except Exception as exc:
                                with skipped_lock:
                                    skipped_mods.append({
                                        "project_id": "",
                                        "file_id": "",
                                        "filename": Path(rel).name,
                                        "reason": str(exc)[:80],
                                        "url": urls[0],
                                    })
                                return False

                        if total:
                            self._emit("status", {"text": f"Скачивание модов {title}: 0 / {total}"})
                            with _TPE(max_workers=8) as pool:
                                futs = [pool.submit(_dl_mr, e) for e in files_list]
                                for f in _as_comp(futs):
                                    try:
                                        f.result()
                                    except Exception:
                                        pass
                                    done += 1
                                    if done == total or done % 3 == 0:
                                        self._emit("progress", {"current": done, "total": total})
                                        self._emit("status", {"text": f"Скачивание модов {title}: {done} / {total}"})

                        for n in names:
                            for prefix in ("overrides/", "client-overrides/"):
                                if n.startswith(prefix) and not n.endswith("/"):
                                    rel = n[len(prefix):]
                                    if rel and ".." not in rel:
                                        dest = gdir / rel
                                        dest.parent.mkdir(parents=True, exist_ok=True)
                                        dest.write_bytes(zf.read(n))

                    elif "manifest.json" in names:
                        man = json.loads(zf.read("manifest.json").decode("utf-8"))
                        mc_info = man.get("minecraft") or {}
                        mc_ver = mc_info.get("version") or "1.20.1"
                        loader = "Vanilla"
                        loader_ver = ""
                        for ml in (mc_info.get("modLoaders") or []):
                            mid = str(ml.get("id") or "")
                            if mid.startswith("fabric-"):
                                loader, loader_ver = "Fabric", mid[7:]
                            elif mid.startswith("neoforge-"):
                                loader, loader_ver = "NeoForge", mid[9:]
                            elif mid.startswith("forge-"):
                                loader, loader_ver = "Forge", mid[6:]
                            elif mid.startswith("quilt-"):
                                loader, loader_ver = "Quilt", mid[6:]
                            if ml.get("primary"):
                                break

                        inst = create_instance(title, mc_ver, loader, loader_ver, ram_mb=4096, base_dir=self._config.base_dir)
                        inst.group = "Модпаки"
                        if icon_url:
                            inst.custom_icon = icon_url
                        gdir = inst.game_dir(self._config.base_dir)
                        mods_dir = gdir / "mods"
                        mods_dir.mkdir(parents=True, exist_ok=True)

                        files_list = man.get("files") or []
                        total = len(files_list)
                        done = 0
                        headers = {
                            "Accept": "application/json",
                            "x-api-key": self._config.curseforge_api_key.strip(),
                            "User-Agent": "FrostiumClient/1.0.0 (modern-minecraft-client)",
                        }
                        from requests.adapters import HTTPAdapter as _HTTPAdapter
                        cf_session = _req.Session()
                        _adapter = _HTTPAdapter(pool_connections=16, pool_maxsize=16)
                        cf_session.mount("https://", _adapter)
                        cf_session.mount("http://", _adapter)

                        file_meta_map = {}
                        all_fids = [int(e["fileID"]) for e in files_list if e.get("fileID")]
                        if all_fids:
                            self._emit("status", {"text": f"Подготовка списка модов ({len(all_fids)})..."})
                        for i in range(0, len(all_fids), 50):
                            chunk = all_fids[i:i + 50]
                            try:
                                br = cf_session.post(
                                    "https://api.curseforge.com/v1/mods/files",
                                    json={"fileIds": chunk},
                                    headers=headers,
                                    timeout=20,
                                )
                                if br.ok:
                                    for fd in (br.json() or {}).get("data") or []:
                                        if fd.get("id"):
                                            file_meta_map[int(fd["id"])] = fd
                            except Exception:
                                pass

                        def _dl_cf(entry):
                            pid = entry.get("projectID")
                            fid = entry.get("fileID")
                            if not pid or not fid:
                                return False
                            data = file_meta_map.get(int(fid))
                            if not data:
                                try:
                                    resp = cf_session.get(
                                        f"https://api.curseforge.com/v1/mods/{pid}/files/{fid}",
                                        headers=headers,
                                        timeout=15,
                                    )
                                    if not resp.ok:
                                        with skipped_lock:
                                            skipped_mods.append({
                                                "project_id": str(pid),
                                                "file_id": str(fid),
                                                "filename": f"project-{pid}/file-{fid}",
                                                "reason": f"HTTP {resp.status_code}",
                                                "url": f"https://www.curseforge.com/projects/{pid}/files/{fid}",
                                            })
                                        return False
                                    data = (resp.json() or {}).get("data") or {}
                                except Exception as exc:
                                    with skipped_lock:
                                        skipped_mods.append({
                                            "project_id": str(pid),
                                            "file_id": str(fid),
                                            "filename": f"project-{pid}/file-{fid}",
                                            "reason": str(exc)[:80],
                                            "url": f"https://www.curseforge.com/projects/{pid}/files/{fid}",
                                        })
                                    return False
                            dl_url = data.get("downloadUrl")
                            fname = data.get("fileName") or f"project-{pid}-{fid}.jar"
                            if not dl_url:
                                with skipped_lock:
                                    skipped_mods.append({
                                        "project_id": str(pid),
                                        "file_id": str(fid),
                                        "filename": fname,
                                        "reason": "Автор запретил скачивание через API",
                                        "url": f"https://www.curseforge.com/projects/{pid}/files/{fid}",
                                    })
                                return False
                            dest = mods_dir / fname
                            expected_len = int(data.get("fileLength") or 0)
                            if dest.exists() and (expected_len <= 0 or dest.stat().st_size == expected_len):
                                return True
                            try:
                                download_file(dl_url, dest, session=cf_session)
                                return True
                            except Exception as exc:
                                with skipped_lock:
                                    skipped_mods.append({
                                        "project_id": str(pid),
                                        "file_id": str(fid),
                                        "filename": fname,
                                        "reason": str(exc)[:80],
                                        "url": f"https://www.curseforge.com/projects/{pid}/files/{fid}",
                                    })
                                return False

                        if total:
                            self._emit("status", {"text": f"Скачивание модов {title}: 0 / {total}"})
                            with _TPE(max_workers=16) as pool:
                                futs = [pool.submit(_dl_cf, e) for e in files_list]
                                for f in _as_comp(futs):
                                    try:
                                        f.result()
                                    except Exception:
                                        pass
                                    done += 1
                                    if done == total or done % 3 == 0:
                                        self._emit("progress", {"current": done, "total": total})
                                        self._emit("status", {"text": f"Скачивание модов {title}: {done} / {total}"})
                        try:
                            cf_session.close()
                        except Exception:
                            pass

                        ov_prefix = str(man.get("overrides") or "overrides").strip("/") + "/"
                        for n in names:
                            if n.startswith(ov_prefix) and not n.endswith("/"):
                                rel = n[len(ov_prefix):]
                                if rel and ".." not in rel:
                                    dest = gdir / rel
                                    dest.parent.mkdir(parents=True, exist_ok=True)
                                    dest.write_bytes(zf.read(n))
                    else:
                        self._emit("error", {"text": "Неизвестный формат модпака (нет modrinth.index.json или manifest.json)."})
                        return

                self._instances.append(inst)
                self._active_instance = inst
                self._config.active_instance_id = inst.id
                save_instances(self._instances)
                self._config.save()
                self._emit("status", {"text": f"Модпак «{title}» готов к запуску!"})
                self._emit("modpack_installed", {
                    "ok": True,
                    "instance": inst.to_dict(),
                    "instances": [i.to_dict() for i in self._instances],
                    "downloaded": max(0, total - len(skipped_mods)),
                    "total": total,
                    "skipped_mods": skipped_mods,
                })
            except Exception as exc:
                self._emit("error", {"text": f"Не удалось установить модпак: {exc}"})

        threading.Thread(target=worker, daemon=True).start()
        return {"ok": True, "started": True}

    def add_dropped_mod(self, filename: str, b64_data: str) -> dict:
        if not self._active_instance:
            return {"ok": False, "error": "Нет активной сборки"}
        import base64 as _b64
        clean_name = Path(filename).name
        if not clean_name.lower().endswith((".jar", ".zip")):
            return {"ok": False, "error": "Поддерживаются только .jar и .zip файлы"}
        try:
            raw = _b64.b64decode(b64_data.split(",", 1)[-1])
            if clean_name.lower().endswith(".jar"):
                folder = "mods"
            else:
                import io as _io, zipfile as _zf
                folder = "resourcepacks"
                try:
                    with _zf.ZipFile(_io.BytesIO(raw), "r") as zf:
                        if any(n.startswith("shaders/") or "/shaders/" in n for n in zf.namelist()):
                            folder = "shaderpacks"
                except Exception:
                    pass
            target_dir = self._active_instance.game_dir(self._config.base_dir) / folder
            target_dir.mkdir(parents=True, exist_ok=True)
            (target_dir / clean_name).write_bytes(raw)
            return {"ok": True, "filename": clean_name, "folder": folder}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def export_active_instance(self) -> dict:
        if not self._active_instance:
            return {"ok": False, "error": "Нет активной сборки"}
        import zipfile as _zf
        inst = self._active_instance
        gdir = inst.game_dir(self._config.base_dir)
        safe = "".join(c if c.isalnum() or c in " _-" else "_" for c in inst.name).strip() or "instance"
        desk = Path.home() / "OneDrive" / "Desktop"
        if not desk.exists():
            desk = Path.home() / "Desktop"
        out_path = desk / f"{safe}_Frostium.zip"
        try:
            with _zf.ZipFile(out_path, "w", _zf.ZIP_DEFLATED) as zf:
                zf.writestr("frostium_instance.json", json.dumps(inst.to_dict(), ensure_ascii=False, indent=2))
                for sub in ("mods", "config"):
                    sd = gdir / sub
                    if sd.exists():
                        for p in sd.rglob("*"):
                            if p.is_file():
                                zf.write(p, f"{sub}/{p.relative_to(sd).as_posix()}")
                for single in ("options.txt", "servers.dat"):
                    sp = gdir / single
                    if sp.exists():
                        zf.write(sp, single)
            return {"ok": True, "path": str(out_path), "filename": out_path.name}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def import_instance_file(self, filename: str, b64_data: str) -> dict:
        import base64 as _b64, io as _io, zipfile as _zf
        try:
            raw = _b64.b64decode(b64_data.split(",", 1)[-1])
            with _zf.ZipFile(_io.BytesIO(raw), "r") as zf:
                names = zf.namelist()
                if "modrinth.index.json" in names:
                    idx = json.loads(zf.read("modrinth.index.json").decode("utf-8"))
                    deps = idx.get("dependencies") or {}
                    mc_ver = deps.get("minecraft") or "1.21.4"
                    loader = "Vanilla"
                    loader_ver = ""
                    for lk, lname in (("fabric-loader", "Fabric"), ("forge", "Forge"), ("neoforge", "NeoForge"), ("quilt-loader", "Quilt")):
                        if lk in deps:
                            loader = lname
                            loader_ver = deps[lk]
                            break
                    inst_name = idx.get("name") or Path(filename).stem
                    inst = create_instance(inst_name, mc_ver, loader, loader_ver, ram_mb=4096, base_dir=self._config.base_dir)
                    gdir = inst.game_dir(self._config.base_dir)
                    gdir_res = gdir.resolve()
                    count = 0
                    for f in idx.get("files") or []:
                        urls = f.get("downloads") or []
                        rel = f.get("path") or ""
                        if urls and rel and ".." not in rel:
                            dest = (gdir / rel).resolve()
                            if not dest.is_relative_to(gdir_res):
                                continue
                            dest.parent.mkdir(parents=True, exist_ok=True)
                            try:
                                download_file(urls[0], dest)
                                count += 1
                            except Exception:
                                pass
                    for n in names:
                        if n.startswith("overrides/") and not n.endswith("/"):
                            rel = n[len("overrides/"):]
                            if rel and ".." not in rel:
                                dest = (gdir / rel).resolve()
                                if not dest.is_relative_to(gdir_res):
                                    continue
                                dest.parent.mkdir(parents=True, exist_ok=True)
                                dest.write_bytes(zf.read(n))
                    self._instances.append(inst)
                    self._active_instance = inst
                    self._config.active_instance_id = inst.id
                    save_instances(self._instances)
                    self._config.save()
                    return {"ok": True, "instance": inst.to_dict(), "instances": [i.to_dict() for i in self._instances], "downloaded": count}
                elif "frostium_instance.json" in names:
                    meta = json.loads(zf.read("frostium_instance.json").decode("utf-8"))
                    inst = create_instance(
                        meta.get("name") or Path(filename).stem,
                        meta.get("mc_version") or "1.21.4",
                        meta.get("loader") or "Fabric",
                        meta.get("loader_version") or "",
                        ram_mb=int(meta.get("ram_mb") or 4096),
                        icon=meta.get("icon") or "ice",
                        base_dir=self._config.base_dir,
                    )
                    gdir = inst.game_dir(self._config.base_dir)
                    gdir_res = gdir.resolve()
                    for n in names:
                        if n != "frostium_instance.json" and not n.endswith("/") and ".." not in n:
                            dest = (gdir / n).resolve()
                            if not dest.is_relative_to(gdir_res):
                                continue
                            dest.parent.mkdir(parents=True, exist_ok=True)
                            dest.write_bytes(zf.read(n))
                    self._instances.append(inst)
                    self._active_instance = inst
                    self._config.active_instance_id = inst.id
                    save_instances(self._instances)
                    self._config.save()
                    return {"ok": True, "instance": inst.to_dict(), "instances": [i.to_dict() for i in self._instances], "downloaded": 0}
                return {"ok": False, "error": "Неизвестный формат архива. Поддерживаются .mrpack и экспорт Frostium (.zip)."}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def get_worlds(self) -> dict:
        if not self._active_instance:
            return {"ok": True, "worlds": []}
        saves = self._active_instance.game_dir(self._config.base_dir) / "saves"
        out = []
        if saves.exists():
            for d in sorted(saves.iterdir()):
                if d.is_dir():
                    total = sum(p.stat().st_size for p in d.rglob("*") if p.is_file())
                    mtime = d.stat().st_mtime
                    from datetime import datetime as _dt
                    out.append({
                        "name": d.name,
                        "size_mb": round(total / (1024 * 1024), 1),
                        "modified": _dt.fromtimestamp(mtime).strftime("%Y-%m-%d %H:%M"),
                    })
        return {"ok": True, "worlds": out}

    def has_instance_worlds(self, instance_id: str) -> dict:
        target = next((i for i in self._instances if i.id == instance_id), None)
        if not target:
            return {"ok": True, "has_worlds": False, "count": 0}
        saves = target.game_dir(self._config.base_dir) / "saves"
        if not saves.exists():
            return {"ok": True, "has_worlds": False, "count": 0}
        try:
            count = sum(1 for d in saves.iterdir() if d.is_dir())
            return {"ok": True, "has_worlds": count > 0, "count": count}
        except Exception:
            return {"ok": True, "has_worlds": False, "count": 0}

    def backup_world(self, folder_name: str) -> dict:
        if not self._active_instance:
            return {"ok": False, "error": "Нет активной сборки"}
        import zipfile as _zf
        from datetime import datetime as _dt
        gdir = self._active_instance.game_dir(self._config.base_dir)
        src = gdir / "saves" / Path(folder_name).name
        if not src.exists():
            return {"ok": False, "error": "Мир не найден"}
        bdir = gdir / "backups"
        bdir.mkdir(parents=True, exist_ok=True)
        stamp = _dt.now().strftime("%Y%m%d_%H%M%S")
        out = bdir / f"{src.name}_{stamp}.zip"
        try:
            with _zf.ZipFile(out, "w", _zf.ZIP_DEFLATED) as zf:
                for p in src.rglob("*"):
                    if p.is_file():
                        zf.write(p, f"{src.name}/{p.relative_to(src).as_posix()}")
            return {"ok": True, "filename": out.name, "path": str(out)}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def delete_world(self, folder_name: str) -> dict:
        if not self._active_instance:
            return {"ok": False, "error": "Нет активной сборки"}
        src = self._active_instance.game_dir(self._config.base_dir) / "saves" / Path(folder_name).name
        if src.exists():
            shutil.rmtree(src, ignore_errors=True)
            return {"ok": True}
        return {"ok": False, "error": "Мир не найден"}

    def get_screenshots(self) -> dict:
        if not self._active_instance:
            return {"ok": True, "screenshots": []}
        import base64 as _b64
        from datetime import datetime as _dt
        sdir = self._active_instance.game_dir(self._config.base_dir) / "screenshots"
        cache = getattr(self, "_screenshot_cache", None)
        if cache is None:
            cache = {}
            self._screenshot_cache = cache
        out = []
        active_keys = set()
        if sdir.exists():
            files = sorted(
                [p for p in sdir.iterdir() if p.is_file() and p.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp")],
                key=lambda p: p.stat().st_mtime,
                reverse=True,
            )[:40]
            for p in files:
                try:
                    st = p.stat()
                    key = (str(p), st.st_mtime_ns, st.st_size)
                    active_keys.add(key)
                    cached_item = cache.get(key)
                    if cached_item is None:
                        raw = p.read_bytes()
                        ext_low = p.suffix.lower()
                        mime = "image/png" if ext_low == ".png" else ("image/webp" if ext_low == ".webp" else "image/jpeg")
                        thumb_bytes = raw
                        thumb_mime = mime
                        try:
                            from io import BytesIO as _BytesIO
                            from PIL import Image as _Image
                            with _Image.open(_BytesIO(raw)) as _im:
                                _im = _im.convert("RGB")
                                _im.thumbnail((480, 270))
                                _buf = _BytesIO()
                                _im.save(_buf, format="JPEG", quality=78, optimize=True)
                                thumb_bytes = _buf.getvalue()
                                thumb_mime = "image/jpeg"
                        except Exception:
                            pass
                        cached_item = {
                            "name": p.name,
                            "date": _dt.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M"),
                            "size_kb": round(len(raw) / 1024, 1),
                            "data_url": f"data:{thumb_mime};base64,{_b64.b64encode(thumb_bytes).decode('ascii')}",
                        }
                        cache[key] = cached_item
                    out.append(cached_item)
                except Exception:
                    pass
        for stale in list(cache.keys()):
            if stale not in active_keys:
                del cache[stale]
        return {"ok": True, "screenshots": out}

    def get_screenshot_full(self, filename: str) -> dict:
        if not self._active_instance:
            return {"ok": False}
        import base64 as _b64
        p = self._active_instance.game_dir(self._config.base_dir) / "screenshots" / Path(filename).name
        if not p.exists() or not p.is_file():
            return {"ok": False}
        try:
            raw = p.read_bytes()
            ext_low = p.suffix.lower()
            mime = "image/png" if ext_low == ".png" else ("image/webp" if ext_low == ".webp" else "image/jpeg")
            return {"ok": True, "data_url": f"data:{mime};base64,{_b64.b64encode(raw).decode('ascii')}"}
        except Exception:
            return {"ok": False}

    def delete_screenshot(self, filename: str) -> dict:
        if not self._active_instance:
            return {"ok": False}
        p = self._active_instance.game_dir(self._config.base_dir) / "screenshots" / Path(filename).name
        if p.exists():
            p.unlink(missing_ok=True)
            return {"ok": True}
        return {"ok": False}

    def copy_screenshot_to_clipboard(self, filename: str) -> dict:
        if not self._active_instance:
            return {"ok": False, "error": "Сборка не выбрана"}
        p = self._active_instance.game_dir(self._config.base_dir) / "screenshots" / Path(filename).name
        if not p.exists() or not p.is_file():
            return {"ok": False, "error": "Файл не найден"}
        try:
            import subprocess as _sp
            escaped = str(p.resolve()).replace("'", "''")
            ps_script = (
                "Add-Type -AssemblyName System.Windows.Forms; "
                "Add-Type -AssemblyName System.Drawing; "
                f"$img = [System.Drawing.Image]::FromFile('{escaped}'); "
                "try { [System.Windows.Forms.Clipboard]::SetImage($img) } finally { $img.Dispose() }"
            )
            flags = getattr(_sp, "CREATE_NO_WINDOW", 0)
            res = _sp.run(
                ["powershell", "-NoProfile", "-STA", "-Command", ps_script],
                capture_output=True,
                text=True,
                timeout=10,
                creationflags=flags,
            )
            if res.returncode == 0:
                return {"ok": True}
            return {"ok": False, "error": (res.stderr or "Не удалось скопировать").strip()}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def _mc_options_path(self) -> Optional[Path]:
        sp = self._config.shared_dir() / "options.txt"
        if sp.exists():
            return sp
        if self._active_instance:
            p = self._active_instance.game_dir(self._config.base_dir) / "options.txt"
            if p.exists():
                return p
            return p
        return sp

    def get_sync_options_full(self) -> dict:
        p = self._mc_options_path()
        raw: dict[str, str] = {}
        exists = bool(p and p.exists())
        if exists and p:
            try:
                for line in p.read_text(encoding="utf-8", errors="ignore").splitlines():
                    if ":" in line:
                        k, v = line.split(":", 1)
                        raw[k.strip()] = v.strip()
            except Exception as exc:
                return {"ok": False, "error": str(exc)}
        return {"ok": True, "exists": exists, "source_path": str(p) if p else "", "options": raw}

    def save_sync_options_full(self, updates: dict) -> dict:
        if not isinstance(updates, dict):
            return {"ok": False, "error": "Неверные данные"}
        mapped = {str(k).strip(): str(v) for k, v in updates.items() if str(k).strip()}
        targets: list[Path] = [self._config.shared_dir() / "options.txt"]
        if getattr(self._config, "sync_options", self._config.share_options):
            for inst in self._instances:
                targets.append(inst.game_dir(self._config.base_dir) / "options.txt")
        elif self._active_instance:
            targets.append(self._active_instance.game_dir(self._config.base_dir) / "options.txt")

        seed_lines: list[str] = []
        base_p = self._mc_options_path()
        if base_p and base_p.exists():
            try:
                seed_lines = base_p.read_text(encoding="utf-8", errors="ignore").splitlines()
            except Exception:
                seed_lines = []

        updated = 0
        seen: set[str] = set()
        for t in targets:
            key = str(t.resolve()) if t.exists() else str(t)
            if key in seen:
                continue
            seen.add(key)
            try:
                t.parent.mkdir(parents=True, exist_ok=True)
                lines = t.read_text(encoding="utf-8", errors="ignore").splitlines() if t.exists() else list(seed_lines)
                written: set[str] = set()
                new_lines: list[str] = []
                for line in lines:
                    if ":" in line:
                        k = line.split(":", 1)[0].strip()
                        if k in mapped:
                            new_lines.append(f"{k}:{mapped[k]}")
                            written.add(k)
                            continue
                    new_lines.append(line)
                for k, v in mapped.items():
                    if k not in written:
                        new_lines.append(f"{k}:{v}")
                t.write_text("\n".join(new_lines) + "\n", encoding="utf-8")
                updated += 1
            except Exception:
                continue
        return {"ok": updated > 0, "updated": updated}

    @staticmethod
    def _nbt_read_servers(path: Path) -> list[dict]:
        import struct as _st
        data = path.read_bytes()
        pos = 0

        def _u8():
            nonlocal pos
            v = data[pos]; pos += 1; return v

        def _i16():
            nonlocal pos
            v = _st.unpack_from(">h", data, pos)[0]; pos += 2; return v

        def _i32():
            nonlocal pos
            v = _st.unpack_from(">i", data, pos)[0]; pos += 4; return v

        def _str():
            nonlocal pos
            ln = _st.unpack_from(">H", data, pos)[0]; pos += 2
            s = data[pos:pos + ln].decode("utf-8", errors="replace"); pos += ln; return s

        def _skip_payload(tid: int):
            nonlocal pos
            if tid == 1: pos += 1
            elif tid == 2: pos += 2
            elif tid == 3: pos += 4
            elif tid == 4: pos += 8
            elif tid == 5: pos += 4
            elif tid == 6: pos += 8
            elif tid == 7:
                ln = _i32(); pos += max(0, ln)
            elif tid == 8:
                _str()
            elif tid == 9:
                et = _u8(); ln = _i32()
                for _ in range(max(0, ln)):
                    _skip_payload(et)
            elif tid == 10:
                while True:
                    ct = _u8()
                    if ct == 0: break
                    _str(); _skip_payload(ct)
            elif tid == 11:
                ln = _i32(); pos += max(0, ln) * 4
            elif tid == 12:
                ln = _i32(); pos += max(0, ln) * 8

        servers: list[dict] = []
        root_type = _u8()
        if root_type != 10:
            return servers
        _str()
        while pos < len(data):
            ct = _u8()
            if ct == 0: break
            cname = _str()
            if cname == "servers" and ct == 9:
                et = _u8(); ln = _i32()
                for _ in range(max(0, ln)):
                    if et != 10:
                        _skip_payload(et)
                        continue
                    srv: dict = {}
                    while True:
                        ft = _u8()
                        if ft == 0: break
                        fn = _str()
                        if ft == 8:
                            srv[fn] = _str()
                        elif ft == 1:
                            srv[fn] = _u8()
                        else:
                            _skip_payload(ft)
                    if srv.get("ip"):
                        servers.append({
                            "name": str(srv.get("name") or srv.get("ip") or "Minecraft Server"),
                            "ip": str(srv.get("ip") or ""),
                            "icon": str(srv.get("icon") or ""),
                            "acceptTextures": srv.get("acceptTextures"),
                            "hidden": int(srv.get("hidden") or 0),
                        })
            else:
                _skip_payload(ct)
        return servers

    @staticmethod
    def _nbt_write_servers(path: Path, servers: list[dict]) -> None:
        import struct as _st

        def _w_str(s: str) -> bytes:
            b = s.encode("utf-8")
            return _st.pack(">H", len(b)) + b

        out = bytearray()
        out.append(10)
        out.extend(_w_str(""))
        out.append(9)
        out.extend(_w_str("servers"))
        out.append(10)
        out.extend(_st.pack(">i", len(servers)))
        for s in servers:
            out.append(8); out.extend(_w_str("name")); out.extend(_w_str(str(s.get("name") or "")))
            out.append(8); out.extend(_w_str("ip")); out.extend(_w_str(str(s.get("ip") or "")))
            if s.get("icon"):
                out.append(8); out.extend(_w_str("icon")); out.extend(_w_str(str(s["icon"])))
            if s.get("acceptTextures") is not None:
                out.append(1); out.extend(_w_str("acceptTextures")); out.append(int(s["acceptTextures"]) & 0xFF)
            if s.get("hidden"):
                out.append(1); out.extend(_w_str("hidden")); out.append(1)
            out.append(0)
        out.append(0)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(bytes(out))

    def _servers_dat_path(self) -> Path:
        sp = self._config.shared_dir() / "servers.dat"
        if sp.exists():
            return sp
        if self._active_instance:
            ip = self._active_instance.game_dir(self._config.base_dir) / "servers.dat"
            if ip.exists():
                return ip
        return sp

    @staticmethod
    def _visible_unique_servers(raw_servers: list[dict]) -> list[dict]:
        seen_ips: set[str] = set()
        visible: list[dict] = []
        for idx, s in enumerate(raw_servers):
            if s.get("hidden"):
                continue
            ip_key = str(s.get("ip") or "").strip().lower()
            if not ip_key or ip_key in seen_ips:
                continue
            seen_ips.add(ip_key)
            item = dict(s)
            item["raw_index"] = idx
            visible.append(item)
        return visible

    def get_sync_servers(self) -> dict:
        p = self._servers_dat_path()
        if not p.exists():
            return {"ok": True, "servers": [], "source_path": str(p)}
        try:
            raw = self._nbt_read_servers(p)
            return {"ok": True, "servers": self._visible_unique_servers(raw), "source_path": str(p)}
        except Exception as exc:
            return {"ok": False, "servers": [], "error": str(exc)}

    def delete_sync_server(self, index: int) -> dict:
        p = self._servers_dat_path()
        if not p.exists():
            return {"ok": False, "error": "servers.dat не найден"}
        try:
            servers = self._nbt_read_servers(p)
            idx = int(index)
            if idx < 0 or idx >= len(servers):
                return {"ok": False, "error": "Сервер не найден"}
            removed_ip = str(servers[idx].get("ip") or "").strip().lower()
            servers.pop(idx)
            if removed_ip:
                servers = [s for s in servers if str(s.get("ip") or "").strip().lower() != removed_ip]
            sp = self._config.shared_dir() / "servers.dat"
            self._nbt_write_servers(sp, servers)
            if getattr(self._config, "sync_servers", self._config.share_options):
                for inst in self._instances:
                    self._nbt_write_servers(inst.game_dir(self._config.base_dir) / "servers.dat", servers)
            elif self._active_instance:
                self._nbt_write_servers(self._active_instance.game_dir(self._config.base_dir) / "servers.dat", servers)
            return {"ok": True, "servers": self._visible_unique_servers(servers)}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def get_sync_resourcepacks(self) -> dict:
        rp_dir = self._config.shared_dir() / "resourcepacks"
        packs: list[dict] = []
        if rp_dir.exists():
            for entry in sorted(rp_dir.iterdir(), key=lambda x: x.name.lower()):
                if entry.name.startswith("."):
                    continue
                if entry.is_file() and (entry.name.lower().endswith(".zip") or entry.name.lower().endswith(".zip.disabled")):
                    enabled = not entry.name.lower().endswith(".disabled")
                    display = entry.name[:-9] if not enabled else entry.name
                    packs.append({
                        "filename": entry.name,
                        "name": display[:-4] if display.lower().endswith(".zip") else display,
                        "size": entry.stat().st_size,
                        "enabled": enabled,
                        "is_dir": False,
                    })
                elif entry.is_dir():
                    enabled = not entry.name.lower().endswith(".disabled")
                    display = entry.name[:-9] if not enabled else entry.name
                    packs.append({
                        "filename": entry.name,
                        "name": display,
                        "size": 0,
                        "enabled": enabled,
                        "is_dir": True,
                    })
        instances_info = [{"id": i.id, "name": i.name, "version": i.mc_version} for i in self._instances]
        return {"ok": True, "packs": packs, "has_shared": bool(packs), "instances": instances_info}

    def seed_sync_resourcepacks(self, instance_id: str) -> dict:
        inst = next((i for i in self._instances if i.id == instance_id), None)
        if not inst:
            return {"ok": False, "error": "Сборка не найдена"}
        src_dir = inst.game_dir(self._config.base_dir) / "resourcepacks"
        dst_dir = self._config.shared_dir() / "resourcepacks"
        dst_dir.mkdir(parents=True, exist_ok=True)
        copied = 0
        if src_dir.exists():
            for entry in src_dir.iterdir():
                target = dst_dir / entry.name
                try:
                    if entry.is_file():
                        shutil.copy2(entry, target)
                        copied += 1
                    elif entry.is_dir():
                        if target.exists():
                            shutil.rmtree(target, ignore_errors=True)
                        shutil.copytree(entry, target)
                        copied += 1
                except Exception:
                    continue
        return {"ok": True, "copied": copied}

    def toggle_sync_resourcepack(self, filename: str) -> dict:
        rp_dir = self._config.shared_dir() / "resourcepacks"
        src = rp_dir / Path(filename).name
        if not src.exists():
            return {"ok": False, "error": "Файл не найден"}
        if src.name.lower().endswith(".disabled"):
            dst = rp_dir / src.name[:-9]
        else:
            dst = rp_dir / f"{src.name}.disabled"
        try:
            src.rename(dst)
            return {"ok": True, "filename": dst.name, "enabled": not dst.name.lower().endswith(".disabled")}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def delete_sync_resourcepack(self, filename: str) -> dict:
        rp_dir = self._config.shared_dir() / "resourcepacks"
        target = rp_dir / Path(filename).name
        if not target.exists():
            return {"ok": False, "error": "Файл не найден"}
        try:
            if target.is_dir():
                shutil.rmtree(target, ignore_errors=True)
            else:
                target.unlink(missing_ok=True)
            return {"ok": True}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def _cmd_history_path(self) -> Path:
        sp = self._config.shared_dir() / "command_history.txt"
        if sp.exists():
            return sp
        if self._active_instance:
            ip = self._active_instance.game_dir(self._config.base_dir) / "command_history.txt"
            if ip.exists():
                return ip
        return sp

    def get_sync_command_history(self) -> dict:
        p = self._cmd_history_path()
        text = ""
        if p.exists():
            try:
                text = p.read_text(encoding="utf-8", errors="ignore")
            except Exception as exc:
                return {"ok": False, "text": "", "error": str(exc)}
        return {"ok": True, "text": text, "source_path": str(p)}

    def save_sync_command_history(self, text: str) -> dict:
        content = str(text or "")
        targets: list[Path] = [self._config.shared_dir() / "command_history.txt"]
        if getattr(self._config, "sync_command_history", False):
            for inst in self._instances:
                targets.append(inst.game_dir(self._config.base_dir) / "command_history.txt")
        elif self._active_instance:
            targets.append(self._active_instance.game_dir(self._config.base_dir) / "command_history.txt")
        for t in targets:
            try:
                t.parent.mkdir(parents=True, exist_ok=True)
                t.write_text(content, encoding="utf-8")
            except Exception:
                continue
        return {"ok": True}

    def check_app_update(self) -> dict:
        try:
            from core.updater import check_for_update
            return check_for_update()
        except Exception as exc:
            return {"ok": False, "has_update": False, "error": str(exc)}

    def install_app_update(self, download_url: str) -> dict:
        try:
            from core.updater import download_and_apply_update
            res = download_and_apply_update(str(download_url or ""))
            if res.get("ok") and res.get("restarting"):
                threading.Timer(0.6, lambda: os._exit(0)).start()
            return res
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def scan_external_screenshots(self) -> dict:
        sources = []
        seen = set()
        img_exts = {".png", ".jpg", ".jpeg", ".webp"}
        appdata = os.environ.get("APPDATA") or ""
        home = str(Path.home())

        def _add(label: str, path: Path) -> None:
            try:
                rp = str(path.resolve())
            except Exception:
                return
            low = rp.lower()
            if ".frostiumlauncher" in low or ".frostiumclient" in low:
                return
            if rp in seen or not path.exists() or not path.is_dir():
                return
            try:
                cnt = sum(1 for f in path.iterdir() if f.is_file() and f.suffix.lower() in img_exts)
            except Exception:
                return
            if cnt <= 0:
                return
            seen.add(rp)
            sources.append({"label": label, "path": rp, "count": cnt})

        if appdata:
            ap = Path(appdata)
            _add("Minecraft / TLauncher", ap / ".minecraft" / "screenshots")
            _add("Legacy Launcher", ap / ".tlauncher" / "legacy" / "Minecraft" / "game" / "screenshots")
            for base, fmt in (
                (ap / "ModrinthApp" / "profiles", "Modrinth: {name}"),
                (ap / "PrismLauncher" / "instances", "Prism: {name}"),
                (ap / "ATLauncher" / "instances", "ATLauncher: {name}"),
            ):
                if base.exists() and base.is_dir():
                    try:
                        for inst_dir in base.iterdir():
                            if not inst_dir.is_dir():
                                continue
                            _add(fmt.format(name=inst_dir.name), inst_dir / "screenshots")
                            _add(fmt.format(name=inst_dir.name), inst_dir / ".minecraft" / "screenshots")
                            _add(fmt.format(name=inst_dir.name), inst_dir / "minecraft" / "screenshots")
                    except Exception:
                        pass
        cf_base = Path(home) / "curseforge" / "minecraft" / "Instances"
        if cf_base.exists() and cf_base.is_dir():
            try:
                for inst_dir in cf_base.iterdir():
                    if inst_dir.is_dir():
                        _add(f"CurseForge: {inst_dir.name}", inst_dir / "screenshots")
            except Exception:
                pass
        return {"ok": True, "sources": sources}

    def import_external_screenshots(self, source_path: str) -> dict:
        if not self._active_instance:
            return {"ok": False, "error": "Нет активной сборки."}
        src = Path(str(source_path or "").strip())
        if not src.exists() or not src.is_dir():
            return {"ok": False, "error": "Папка скриншотов не найдена."}
        dst = self._active_instance.game_dir(self._config.base_dir) / "screenshots"
        dst.mkdir(parents=True, exist_ok=True)
        img_exts = {".png", ".jpg", ".jpeg", ".webp"}
        copied = 0
        skipped = 0
        for f in src.iterdir():
            if not f.is_file() or f.suffix.lower() not in img_exts:
                continue
            target = dst / f.name
            try:
                if target.exists() and target.stat().st_size == f.stat().st_size:
                    skipped += 1
                    continue
                shutil.copy2(f, target)
                copied += 1
            except Exception:
                skipped += 1
        return {"ok": True, "copied": copied, "skipped": skipped}

    def _ensure_ms_token(self, acc):
        if not acc or acc.kind != "microsoft":
            return None
        return acc.access_token if (acc.access_token and acc.access_token != "0") else None

    def get_official_capes(self, force: bool = False) -> dict:
        import time as _time
        acc = self._active_account
        if not acc or acc.kind != "microsoft":
            return {"ok": True, "is_microsoft": False, "capes": []}
        token = self._ensure_ms_token(acc)
        if not token:
            return {"ok": False, "is_microsoft": True, "capes": [], "error": "Перезайдите в аккаунт Microsoft."}
        cache_map = getattr(self, "_capes_cache", None)
        if cache_map is None:
            cache_map = {}
            self._capes_cache = cache_map
        png_cache = getattr(self, "_cape_png_cache", None)
        if png_cache is None:
            png_cache = {}
            self._cape_png_cache = png_cache
        cached = cache_map.get(acc.id)
        if not force and cached and (_time.time() - cached["ts"] < 600):
            return {"ok": True, "is_microsoft": True, "capes": cached["capes"]}
        import requests as _req
        try:
            r = _req.get(
                "https://api.minecraftservices.com/minecraft/profile",
                headers={"Authorization": f"Bearer {token}"},
                timeout=10,
            )
            if r.status_code == 401 and getattr(acc, "refresh_token", ""):
                try:
                    new_acc = refresh_ms_account(acc, self._config.ms_client_id, self._config.ms_redirect_url)
                    for i, a in enumerate(self._accounts):
                        if a.id == acc.id:
                            new_acc.id = acc.id
                            self._accounts[i] = new_acc
                            self._active_account = new_acc
                            break
                    save_accounts(self._accounts)
                    token = new_acc.access_token
                    r = _req.get(
                        "https://api.minecraftservices.com/minecraft/profile",
                        headers={"Authorization": f"Bearer {token}"},
                        timeout=10,
                    )
                except Exception:
                    pass
            if not r.ok:
                return {"ok": False, "is_microsoft": True, "capes": [], "error": f"HTTP {r.status_code}"}
            data = r.json() or {}
            import base64 as _b64
            capes = []
            for c in (data.get("capes") or []):
                if not isinstance(c, dict) or not c.get("id"):
                    continue
                curl = str(c.get("url") or "")
                data_url = png_cache.get(curl, "")
                if not data_url and (curl.startswith("https://") or curl.startswith("http://")):
                    try:
                        cr = _req.get(curl, timeout=6)
                        if cr.ok and cr.content:
                            data_url = f"data:image/png;base64,{_b64.b64encode(cr.content).decode('ascii')}"
                            png_cache[curl] = data_url
                    except Exception:
                        pass
                capes.append({
                    "id": str(c.get("id")),
                    "state": str(c.get("state") or "INACTIVE").upper(),
                    "url": curl,
                    "data_url": data_url,
                    "alias": str(c.get("alias") or "Cape"),
                })
            cache_map[acc.id] = {"ts": _time.time(), "capes": capes}
            return {"ok": True, "is_microsoft": True, "capes": capes}
        except Exception as exc:
            return {"ok": False, "is_microsoft": True, "capes": [], "error": str(exc)}

    def set_official_cape(self, cape_id: str = "") -> dict:
        acc = self._active_account
        if not acc or acc.kind != "microsoft":
            return {"ok": False, "error": "Официальные плащи доступны только для аккаунтов Microsoft."}
        token = self._ensure_ms_token(acc)
        if not token:
            return {"ok": False, "error": "Перезайдите в аккаунт Microsoft."}
        import requests as _req
        cid = str(cape_id or "").strip()
        try:
            url = "https://api.minecraftservices.com/minecraft/profile/capes/active"
            hdrs = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
            if cid:
                r = _req.put(url, headers=hdrs, json={"capeId": cid}, timeout=12)
            else:
                r = _req.delete(url, headers=hdrs, timeout=12)
            if r.status_code not in (200, 204):
                return {"ok": False, "error": f"Minecraft Services вернул HTTP {r.status_code}"}
            cache_map = getattr(self, "_capes_cache", None)
            if isinstance(cache_map, dict):
                cache_map.pop(acc.id, None)
            res = self.get_official_capes(force=True)
            res["message"] = "Плащ надет — его видят все игроки!" if cid else "Плащ снят."
            return res
        except Exception as exc:
            return {"ok": False, "error": str(exc)}


def _apply_windows_app_id() -> None:
    if os.name != "nt":
        return
    try:
        import ctypes
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("FrostiumClient.App.v31")
    except Exception:
        pass


def _apply_windows_icon(title: str, ico_path: Path) -> None:
    if os.name != "nt" or not ico_path.exists():
        return
    try:
        import ctypes
        user32 = ctypes.windll.user32
        IMAGE_ICON = 1
        LR_LOADFROMFILE = 0x0010
        WM_SETICON = 0x0080
        ICON_SMALL = 0
        ICON_BIG = 1
        hwnd = 0
        for _ in range(25):
            hwnd = user32.FindWindowW(None, title)
            if hwnd:
                break
            import time
            time.sleep(0.1)
        if not hwnd:
            return
        h_small = user32.LoadImageW(None, str(ico_path), IMAGE_ICON, 16, 16, LR_LOADFROMFILE)
        h_big = user32.LoadImageW(None, str(ico_path), IMAGE_ICON, 32, 32, LR_LOADFROMFILE)
        if h_small:
            user32.SendMessageW(hwnd, WM_SETICON, ICON_SMALL, h_small)
        if h_big:
            user32.SendMessageW(hwnd, WM_SETICON, ICON_BIG, h_big)
    except Exception:
        pass


def _trim_python_memory() -> None:
    import gc
    gc.collect()
    if os.name == "nt":
        try:
            import ctypes
            k32 = ctypes.windll.kernel32
            k32.SetProcessWorkingSetSize(k32.GetCurrentProcess(), -1, -1)
        except Exception:
            pass


_SINGLE_INSTANCE_MUTEX = None


def _ensure_single_instance() -> bool:
    pass
    global _SINGLE_INSTANCE_MUTEX
    if os.name != "nt":
        return True
    try:
        import ctypes
        k32 = ctypes.windll.kernel32
        u32 = ctypes.windll.user32
        mutex = k32.CreateMutexW(None, False, "FrostiumClient_SingleInstance_Mutex")
        if k32.GetLastError() == 183:
            hwnd = u32.FindWindowW(None, "FrostiumClient")
            if hwnd:
                if u32.IsIconic(hwnd):
                    u32.ShowWindow(hwnd, 9)
                else:
                    u32.ShowWindow(hwnd, 5)
                u32.SetForegroundWindow(hwnd)
            if mutex:
                k32.CloseHandle(mutex)
            return False
        _SINGLE_INSTANCE_MUTEX = mutex
    except Exception:
        pass
    return True


def main() -> None:
    if not _ensure_single_instance():
        return
    os.environ.setdefault(
        "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
        " ".join([
            "--disable-background-networking",
            "--disable-component-update",
            "--disable-domain-reliability",
            "--disable-sync",
            "--disable-translate",
            "--disable-default-apps",
            "--disable-extensions",
            "--disable-breakpad",
            "--disable-crash-reporter",
            "--disable-gpu-shader-disk-cache",
            "--renderer-process-limit=1",
            "--disk-cache-size=16777216",
            "--media-cache-size=4194304",
            "--js-flags=--max-old-space-size=96",
            "--disable-features=TranslateUI,MediaRouter,CalculateNativeWinOcclusion,InterestFeedContentSuggestions,OptimizationHints,msEdgeSidebarV2",
        ]),
    )
    _apply_windows_app_id()
    ico_path = get_ui_dir() / "frostium.ico"
    api = FrostiumAPI()
    window = webview.create_window(
        "FrostiumClient",
        str(get_ui_dir() / "index.html"),
        js_api=api,
        width=1280,
        height=800,
        min_size=(1000, 640),
        maximized=True,
        background_color="#070B12",
    )
    api._window = window

    def _on_shown() -> None:
        threading.Thread(
            target=_apply_windows_icon, args=("FrostiumClient", ico_path), daemon=True
        ).start()
        threading.Timer(1.5, _trim_python_memory).start()

    window.events.shown += _on_shown
    try:
        webview.start(debug=False, icon=str(ico_path) if ico_path.exists() else None)
    except TypeError:
        webview.start(debug=False)


if __name__ == "__main__":
    main()
