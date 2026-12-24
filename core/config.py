

from __future__ import annotations

import json
import os
import re
import uuid
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import List, Optional

APP_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = APP_DIR / "data"
CONFIG_FILE = DATA_DIR / "config.json"
INSTANCES_FILE = DATA_DIR / "instances.json"
ACCOUNTS_FILE = DATA_DIR / "accounts.json"


def default_base_dir() -> str:
    if os.name == "nt":
        appdata = os.environ.get("APPDATA")
        if appdata:
            return str(Path(appdata) / ".frostiumclient")
    return str(Path.home() / ".frostiumclient")


def sanitize_folder_name(name: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*]+', "_", name.strip())
    return cleaned or "instance"


def _atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


@dataclass
class LauncherConfig:
    username: str = "FrostPlayer"
    ram_mb: int = 4096
    java_path: str = ""
    jvm_args: str = "-XX:+UseG1GC"
    base_dir: str = field(default_factory=default_base_dir)
    curseforge_api_key: str = ""
    ms_client_id: str = "d91e9653-9a63-4f32-a2f5-4a4a11521669"
    ms_redirect_url: str = "http://127.0.0.1:28562/callback"
    show_snapshots: bool = False
    share_options: bool = True
    sync_options: bool = True
    sync_servers: bool = True
    sync_resourcepacks: bool = False
    sync_command_history: bool = True
    sync_hotbars: bool = True
    auto_update_mods: bool = False
    fullscreen: bool = False
    window_width: int = 1280
    window_height: int = 720
    show_console_on_launch: bool = False
    discord_rpc_enabled: bool = True
    discord_app_id: str = "1584295679336120320"
    language: str = "ru"
    theme: str = "dark"
    accent_color: str = "ice"
    animations_enabled: bool = True
    minimize_on_launch: bool = False
    close_on_launch: bool = False
    skip_delete_confirm: bool = False
    active_instance_id: str = ""
    active_account_id: str = ""

    def shared_dir(self) -> Path:
        p = Path(self.base_dir) / "shared"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @classmethod
    def load(cls) -> "LauncherConfig":
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        if CONFIG_FILE.exists():
            try:
                raw = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
                valid_keys = {f.name for f in cls.__dataclass_fields__.values()}
                obj = cls(**{k: v for k, v in raw.items() if k in valid_keys})
                if "oauth20_desktop.srf" in (obj.ms_redirect_url or ""):
                    obj.ms_redirect_url = "http://127.0.0.1:28562/callback"
                if not obj.ms_client_id:
                    obj.ms_client_id = "d91e9653-9a63-4f32-a2f5-4a4a11521669"
                if not obj.discord_app_id:
                    obj.discord_app_id = "1584295679336120320"
                return obj
            except Exception:
                pass
        cfg = cls()
        cfg.save()
        return cfg

    def save(self) -> None:
        _atomic_write_text(
            CONFIG_FILE,
            json.dumps(asdict(self), ensure_ascii=False, indent=2),
        )


@dataclass
class Account:
    id: str
    kind: str
    username: str
    uuid: str = ""
    access_token: str = "0"
    refresh_token: str = ""

    def public_dict(self) -> dict:
        return {
            "id": self.id,
            "kind": self.kind,
            "username": self.username,
            "uuid": self.uuid,
        }


def make_offline_account(username: str) -> Account:
    clean = (username or "FrostPlayer").strip()[:16] or "FrostPlayer"
    off_uuid = str(uuid.uuid3(uuid.NAMESPACE_DNS, f"OfflinePlayer:{clean}"))
    return Account(
        id=uuid.uuid4().hex[:12],
        kind="offline",
        username=clean,
        uuid=off_uuid,
        access_token="0",
        refresh_token="",
    )


def load_accounts(fallback_username: str = "FrostPlayer") -> List[Account]:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if ACCOUNTS_FILE.exists():
        try:
            raw_list = json.loads(ACCOUNTS_FILE.read_text(encoding="utf-8"))
            valid_keys = {f.name for f in Account.__dataclass_fields__.values()}
            items = [
                Account(**{k: v for k, v in item.items() if k in valid_keys})
                for item in raw_list
            ]
            if items:
                return items
        except Exception:
            pass
    default_acc = make_offline_account(fallback_username)
    save_accounts([default_acc])
    return [default_acc]


def save_accounts(accounts: List[Account]) -> None:
    _atomic_write_text(
        ACCOUNTS_FILE,
        json.dumps([asdict(a) for a in accounts], ensure_ascii=False, indent=2),
    )


def find_account(accounts: List[Account], account_id: str) -> Optional[Account]:
    for acc in accounts:
        if acc.id == account_id:
            return acc
    return accounts[0] if accounts else None


@dataclass
class Instance:
    id: str
    name: str
    mc_version: str
    loader: str = "Fabric"
    loader_version: str = ""
    ram_mb: int = 4096
    installed_version_id: str = ""
    accent: str = "#38BDF8"
    icon: str = "ice"
    playtime_sec: int = 0
    last_played: str = ""
    custom_icon: str = ""
    custom_banner: str = ""
    group: str = ""
    notes: str = ""
    folder_name: str = ""
    auto_backup_worlds: bool = False

    def game_dir(self, base_dir: str) -> Path:
        root = Path(base_dir) / "instances"
        if self.folder_name:
            path = root / self.folder_name
        else:
            suffix = f"_{self.id[:6]}"
            existing = None
            if root.exists():
                try:
                    for d in root.iterdir():
                        if d.is_dir() and d.name.endswith(suffix):
                            existing = d.name
                            break
                except OSError:
                    pass
            folder = existing or f"{sanitize_folder_name(self.name)}{suffix}"
            path = root / folder
        path.mkdir(parents=True, exist_ok=True)
        return path

    def mods_dir(self, base_dir: str) -> Path:
        p = self.game_dir(base_dir) / "mods"
        p.mkdir(parents=True, exist_ok=True)
        return p

    def to_dict(self) -> dict:
        return asdict(self)


LOADER_COLORS = {
    "Vanilla": "#34D399",
    "Fabric": "#38BDF8",
    "Forge": "#F59E0B",
    "NeoForge": "#FB923C",
    "Quilt": "#A78BFA",
}


def create_instance(
    name: str,
    mc_version: str,
    loader: str = "Fabric",
    loader_version: str = "",
    ram_mb: int = 4096,
    icon: str = "ice",
    base_dir: str = "",
) -> Instance:
    clean_loader = loader.strip() or "Vanilla"
    inst_id = uuid.uuid4().hex[:12]
    final_name = name.strip() or f"{clean_loader} {mc_version}"
    clean_folder = sanitize_folder_name(final_name)
    if base_dir:
        root = Path(base_dir) / "instances"
        candidate = clean_folder
        n = 2
        while (root / candidate).exists():
            candidate = f"{clean_folder} ({n})"
            n += 1
        clean_folder = candidate
    return Instance(
        id=inst_id,
        name=final_name,
        mc_version=mc_version.strip(),
        loader=clean_loader,
        loader_version=loader_version.strip(),
        ram_mb=max(512, int(ram_mb)),
        accent=LOADER_COLORS.get(clean_loader, "#38BDF8"),
        icon=(icon or "ice").strip() or "ice",
        folder_name=clean_folder,
    )


def load_instances() -> List[Instance]:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if INSTANCES_FILE.exists():
        try:
            raw_list = json.loads(INSTANCES_FILE.read_text(encoding="utf-8"))
            valid_keys = {f.name for f in Instance.__dataclass_fields__.values()}
            items = [
                Instance(**{k: v for k, v in item.items() if k in valid_keys})
                for item in raw_list
            ]
            return items
        except Exception:
            pass
    return []


def save_instances(instances: List[Instance]) -> None:
    _atomic_write_text(
        INSTANCES_FILE,
        json.dumps([asdict(i) for i in instances], ensure_ascii=False, indent=2),
    )


def find_instance(instances: List[Instance], instance_id: str) -> Optional[Instance]:
    for inst in instances:
        if inst.id == instance_id:
            return inst
    return instances[0] if instances else None
