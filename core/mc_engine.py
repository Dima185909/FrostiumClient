
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

import requests

from .config import Account, Instance, LauncherConfig

LOADERS = ["Vanilla", "Fabric", "Forge", "NeoForge", "Quilt"]

LogCallback = Callable[[str], None]
ProgressCallback = Callable[[int, int], None]


def open_folder(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)
    if os.name == "nt":
        os.startfile(str(path))
    elif sys.platform == "darwin":
        subprocess.Popen(["open", str(path)])
    else:
        subprocess.Popen(["xdg-open", str(path)])


def get_minecraft_versions(include_snapshots: bool = False) -> List[str]:
    try:
        import minecraft_launcher_lib as mll

        version_list = mll.utils.get_version_list()
        result = [
            v["id"]
            for v in version_list
            if include_snapshots or v.get("type", "") == "release"
        ]
        if result:
            return result
    except Exception:
        pass

    resp = requests.get(
        "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json",
        timeout=15,
    )
    resp.raise_for_status()
    data = resp.json()
    return [
        v["id"]
        for v in data.get("versions", [])
        if include_snapshots or v.get("type") == "release"
    ]


def get_loader_versions(loader: str, mc_version: str) -> List[str]:
    pass
    low = loader.lower().strip()
    if low == "vanilla" or not mc_version:
        return []

    try:
        import minecraft_launcher_lib as mll

        if hasattr(mll, "mod_loader"):
            ml = mll.mod_loader.get_mod_loader(low)
            if ml.is_minecraft_version_supported(mc_version):
                vers = ml.get_loader_versions(mc_version, stable_only=False)
                if vers:
                    return list(vers)[:60]
    except Exception:
        pass

    try:
        if low == "fabric":
            r = requests.get(
                f"https://meta.fabricmc.net/v2/versions/loader/{mc_version}", timeout=10
            )
            if r.ok:
                return [item["loader"]["version"] for item in r.json()][:60]
        if low == "quilt":
            r = requests.get(
                f"https://meta.quiltmc.org/v3/versions/loader/{mc_version}", timeout=10
            )
            if r.ok:
                return [item["loader"]["version"] for item in r.json()][:60]
    except Exception:
        pass

    return []


SHARED_OPTION_FILES = ("options.txt", "optionsof.txt", "optionsshaders.txt", "servers.dat")


def _active_shared_files(config: LauncherConfig) -> List[str]:
    files: List[str] = []
    if getattr(config, "sync_options", config.share_options):
        files.extend(["options.txt", "optionsof.txt", "optionsshaders.txt"])
    if getattr(config, "sync_servers", config.share_options):
        files.append("servers.dat")
    if getattr(config, "sync_command_history", False):
        files.append("command_history.txt")
    if getattr(config, "sync_hotbars", False):
        files.append("hotbar.nbt")
    return files


def _sync_shared_resourcepacks(
    instances: List[Instance],
    config: LauncherConfig,
    preferred_instance: Optional[Instance] = None,
) -> int:
    if not getattr(config, "sync_resourcepacks", False):
        return 0
    shared_rp = config.shared_dir() / "resourcepacks"
    shared_rp.mkdir(parents=True, exist_ok=True)
    copied = 0
    sources = [preferred_instance] if preferred_instance is not None else list(instances)
    for inst in sources:
        if inst is None:
            continue
        rp_dir = inst.game_dir(config.base_dir) / "resourcepacks"
        if not rp_dir.exists():
            continue
        for item in rp_dir.iterdir():
            if not item.is_file():
                continue
            dst = shared_rp / item.name
            try:
                if not dst.exists() or item.stat().st_mtime > dst.stat().st_mtime + 1:
                    shutil.copy2(item, dst)
            except Exception:
                pass
    for inst in instances:
        rp_dir = inst.game_dir(config.base_dir) / "resourcepacks"
        rp_dir.mkdir(parents=True, exist_ok=True)
        for item in shared_rp.iterdir():
            if not item.is_file():
                continue
            dst = rp_dir / item.name
            try:
                if not dst.exists() or item.stat().st_mtime > dst.stat().st_mtime + 1:
                    shutil.copy2(item, dst)
                    copied += 1
            except Exception:
                pass
    return copied


def sync_all_shared_options(
    instances: List[Instance],
    config: LauncherConfig,
    preferred_instance: Optional[Instance] = None,
) -> int:
    pass
    shared = config.shared_dir()
    copied = 0
    for fname in _active_shared_files(config):
        src: Optional[Path] = None
        sp = shared / fname
        sp_size = sp.stat().st_size if sp.exists() else 0
        if preferred_instance is not None:
            cand = preferred_instance.game_dir(config.base_dir) / fname
            if cand.exists() and cand.stat().st_size > 0:
                if not (fname == "options.txt" and sp_size > 0 and cand.stat().st_size < sp_size * 0.7):
                    src = cand
        if src is None:
            candidates: List[Path] = []
            if sp_size > 0:
                candidates.append(sp)
            for inst in instances:
                ip = inst.game_dir(config.base_dir) / fname
                if ip.exists() and ip.stat().st_size > 0:
                    if fname == "options.txt" and sp_size > 0 and ip.stat().st_size < sp_size * 0.7:
                        continue
                    candidates.append(ip)
            if candidates:
                src = max(candidates, key=lambda p: p.stat().st_mtime)
        if src is None:
            continue

        shared_dst = shared / fname
        if src.resolve() != shared_dst.resolve():
            shutil.copy2(src, shared_dst)

        for inst in instances:
            gdir = inst.game_dir(config.base_dir)
            gdir.mkdir(parents=True, exist_ok=True)
            dst = gdir / fname
            if dst.resolve() == shared_dst.resolve():
                continue
            try:
                if not dst.exists() or dst.stat().st_mtime != shared_dst.stat().st_mtime or dst.stat().st_size != shared_dst.stat().st_size:
                    shutil.copy2(shared_dst, dst)
                    copied += 1
            except Exception:
                pass
    copied += _sync_shared_resourcepacks(instances, config, preferred_instance)
    return copied


def sync_shared_options_before_launch(instance: Instance, config: LauncherConfig) -> None:
    pass
    if not _active_shared_files(config) and not getattr(config, "sync_resourcepacks", False):
        return
    sync_all_shared_options([instance], config)


def sync_shared_options_after_exit(instance: Instance, config: LauncherConfig) -> None:
    pass
    if not _active_shared_files(config) and not getattr(config, "sync_resourcepacks", False):
        return
    sync_all_shared_options([instance], config, preferred_instance=instance)


def _match_log_mods_to_jars(mod_tokens: List[str], mods_dir: Optional[Path]) -> List[str]:
    pass
    import zipfile

    if not mods_dir or not mods_dir.exists() or not mod_tokens:
        return []
    jars = [p for p in mods_dir.iterdir() if p.is_file() and p.name.lower().endswith(".jar")]
    ignore = {"minecraft", "java", "fabricloader", "fabric-loader", "forge", "neoforge", "quilt_loader", "mixin", "mixins", "mods", "api", "common", "client", "server"}
    norm_tokens = []
    seen_tok = set()
    for tok in mod_tokens:
        clean = re.sub(r"\.mixins?\.json$", "", tok.strip(), flags=re.I)
        norm = re.sub(r"[^a-z0-9]+", "", clean.lower())
        if len(norm) >= 3 and norm not in ignore and norm not in seen_tok:
            seen_tok.add(norm)
            norm_tokens.append(norm)
    if not norm_tokens:
        return []

    matched: List[str] = []
    for jp in jars:
        jar_norm = re.sub(r"[^a-z0-9]+", "", jp.name.lower())
        for nt in norm_tokens:
            if nt in jar_norm and jp.name not in matched:
                matched.append(jp.name)
                break

    if len(matched) < 3:
        for jp in jars:
            if jp.name in matched:
                continue
            try:
                with zipfile.ZipFile(jp, "r") as zf:
                    names = zf.namelist()
                    hints = []
                    if "fabric.mod.json" in names:
                        raw = json.loads(zf.read("fabric.mod.json").decode("utf-8", errors="replace"))
                        for k in ("id", "name"):
                            if raw.get(k):
                                hints.append(str(raw[k]))
                        for mx in (raw.get("mixins") or []):
                            if isinstance(mx, str):
                                hints.append(mx)
                            elif isinstance(mx, dict) and mx.get("config"):
                                hints.append(str(mx["config"]))
                    elif "META-INF/mods.toml" in names:
                        toml_txt = zf.read("META-INF/mods.toml").decode("utf-8", errors="replace")
                        hints += re.findall(r'modId\s*=\s*["\']([^"\']+)["\']', toml_txt)
                    hint_norm = [re.sub(r"[^a-z0-9]+", "", re.sub(r"\.mixins?\.json$", "", h, flags=re.I).lower()) for h in hints]
                    for nt in norm_tokens:
                        if any(hn and (nt == hn or (len(nt) >= 5 and nt in hn)) for hn in hint_norm):
                            matched.append(jp.name)
                            break
            except Exception:
                continue
    return matched[:10]


def analyze_crash_log(lines: List[str], mods_dir: Optional[Path] = None) -> Dict:
    pass
    text = "\n".join(lines[-350:])
    low = text.lower()

    m_replace = re.search(
        r"Replace\s+'[^']*Java[^']*'\s+\(java\)\s+(\d+)\s+with\s+version\s+(\d+)\s+or\s+later",
        text,
        flags=re.I,
    )
    if m_replace:
        cur_j, req_j = m_replace.group(1), m_replace.group(2)
        return {
            "title": f"Нужна Java {req_j} (сейчас выбрана Java {cur_j})",
            "details": (
                f"Эта сборка и её моды требуют Java {req_j} или новее, но сейчас запущена Java {cur_j}. "
                f"Установите Java {req_j} (Adoptium / Oracle) и выберите её в «Настройки → Java и память» "
                f"(или оставьте поле пустым — автовыбор найдёт её сам)."
            ),
            "culprits": [],
        }

    m_req_j = re.search(
        r"requires\s+version\s+(\d+)\s+or\s+later\s+of\s+'[^']*Java[^']*'",
        text,
        flags=re.I,
    )
    if m_req_j:
        req_j = m_req_j.group(1)
        m_cur = re.search(r"wrong version is present:\s*(\d+)", text, flags=re.I)
        cur_hint = f" (сейчас установлена Java {m_cur.group(1)})" if m_cur else ""
        return {
            "title": f"Нужна Java {req_j}{cur_hint}",
            "details": (
                f"Моды в этой сборке требуют Java {req_j} или новее{cur_hint}. "
                f"Установите Java {req_j} и нажмите «Найти Java» в «Настройки → Java и память»."
            ),
            "culprits": [],
        }

    if "unsupportedclassversionerror" in low or "has been compiled by a more recent version of the java" in low:
        return {
            "title": "Неподходящая версия Java",
            "details": (
                "Эта сборка требует более новую Java "
                "(Java 25 для Minecraft 26.x, Java 21 для 1.20.5–1.21.x, Java 17 для 1.18–1.20.4, Java 8 для 1.16.5 и ниже). "
                "Укажите путь к нужной java.exe в «Настройки → Java и память»."
            ),
            "culprits": [],
        }

    raw_tokens: List[str] = []
    raw_tokens += re.findall(r"Mod\s+'([^']+)'\s+\(([^)]+)\)", text)
    flat_tokens: List[str] = []
    for t in raw_tokens:
        if isinstance(t, tuple):
            flat_tokens.extend([x for x in t if x])
        else:
            flat_tokens.append(t)
    flat_tokens += re.findall(r"([a-zA-Z0-9_\-]+\.mixins?\.json)", text)
    flat_tokens += re.findall(r"from mod\s+([a-z0-9_\-]{3,35})", text, flags=re.I)
    flat_tokens += re.findall(r"(?:mod|Mod)\s+([a-z0-9_\-]{3,35})\s+(?:is incompatible|conflicts with|requires|failed)", text, flags=re.I)
    flat_tokens += re.findall(r"incompatible with\s+([a-z0-9_\-]{3,35})", text, flags=re.I)
    flat_tokens += re.findall(r"([a-zA-Z0-9_\-+\.]+\.jar)", text)

    culprits = _match_log_mods_to_jars(flat_tokens, mods_dir)

    if "outofmemoryerror" in low:
        return {
            "title": "Не хватает оперативной памяти (ОЗУ)",
            "details": "Увеличьте ОЗУ для этой сборки (например, до 6144–8192 МБ).",
            "culprits": [],
        }

    missing = re.findall(r"(?:requires|missing mod id|depends on)\s+['\"]?([a-z0-9_\- ]{2,40})['\"]?", text, flags=re.IGNORECASE)
    missing_deps: List[Dict[str, str]] = []
    seen_deps = set()
    for m in re.finditer(
        r"(?:Mod\s+([a-zA-Z0-9_\-]+)\s+)?requires\s+([a-zA-Z0-9_\-]+)(?:\s+([0-9][0-9a-zA-Z.\-+]*))?[^\n]{0,120}\b(?:is\s+not\s+installed|which\s+is\s+missing|not\s+installed)",
        text,
        flags=re.IGNORECASE | re.DOTALL,
    ):
        dep_id = m.group(2).strip().lower()
        if dep_id and dep_id not in ("java", "minecraft", "forge", "fabricloader", "neoforge", "quilt_loader", "any", "version") and dep_id not in seen_deps:
            seen_deps.add(dep_id)
            missing_deps.append({
                "mod_id": dep_id,
                "min_version": (m.group(3) or "").strip(),
                "required_by": (m.group(1) or "").strip(),
            })
    for m in re.finditer(r"Currently,\s+([a-zA-Z0-9_\-]+)\s+is\s+not\s+installed", text, flags=re.IGNORECASE):
        dep_id = m.group(1).strip().lower()
        if dep_id and dep_id not in ("java", "minecraft", "forge", "fabricloader", "neoforge") and dep_id not in seen_deps:
            seen_deps.add(dep_id)
            missing_deps.append({"mod_id": dep_id, "min_version": "", "required_by": ""})
    for m in re.finditer(r"requires\s+(?:any\s+version\s+of|version\s+[^\s]+\s+of)\s+([a-zA-Z0-9_\-]+)[^\n]{0,40}missing", text, flags=re.IGNORECASE):
        dep_id = m.group(1).strip().lower()
        if dep_id and dep_id not in ("java", "minecraft", "forge", "fabricloader", "neoforge") and dep_id not in seen_deps:
            seen_deps.add(dep_id)
            missing_deps.append({"mod_id": dep_id, "min_version": "", "required_by": ""})
    missing_deps = missing_deps[:8]

    if missing_deps or "incompatible mod set" in low or "mod resolution failed" in low or "missing or unsupported mandatory dependencies" in low:
        uniq = list(dict.fromkeys([m.strip() for m in missing if m.strip()]))[:6]
        if missing_deps:
            dep_names = ", ".join(d["mod_id"] for d in missing_deps)
            details = f"Не хватает обязательных модов/зависимостей: {dep_names}. Можно докачать их в один клик прямо ниже."
            if culprits:
                details += f" Упомянутые моды: {', '.join(culprits)}."
            return {
                "title": "Не хватает зависимостей модов",
                "details": details,
                "culprits": culprits,
                "missing_deps": missing_deps,
            }
        if culprits:
            return {
                "title": "Конфликт модов или не хватает зависимости",
                "details": f"Проблемные / упомянутые моды: {', '.join(culprits)}. Они выделены красным во вкладке «Моды».",
                "culprits": culprits,
                "missing_deps": [],
            }
        mods_hint = ", ".join(uniq) if uniq else "см. вкладку «Логи»"
        return {
            "title": "Конфликт модов или не хватает зависимости",
            "details": f"Не удалось точно сопоставить .jar автоматически. Упомянутые моды/библиотеки: {mods_hint}.",
            "culprits": [],
            "missing_deps": [],
        }

    if "duplicate" in low and "mod" in low:
        return {
            "title": "Обнаружены дубликаты модов",
            "details": (
                f"В папке mods/ лежат две версии одного мода: {', '.join(culprits)}."
                if culprits
                else "В папке mods/ обнаружены дубликаты — проверьте вкладку «Моды» или «Логи»."
            ),
            "culprits": culprits,
            "missing_deps": [],
        }

    if "mixin" in low and ("apply" in low or "error" in low):
        matches = re.findall(r"([a-zA-Z0-9_\-]+\.mixins?\.json)", text)
        if culprits:
            return {
                "title": "Конфликт модов (Mixin)",
                "details": f"Ошибка при загрузке миксинов: {', '.join(culprits)}. Виновные моды выделены красным во вкладке «Моды».",
                "culprits": culprits,
                "missing_deps": [],
            }
        hint = ", ".join(list(dict.fromkeys(matches))[:5]) or "см. вкладку «Логи»"
        return {
            "title": "Конфликт модов (Mixin)",
            "details": f"Ошибка при загрузке миксинов ({hint}). Точный .jar не определён автоматически — откройте лог.",
            "culprits": [],
            "missing_deps": [],
        }

    return {
        "title": "Игра завершилась с ошибкой",
        "details": (
            f"В логе замечены моды: {', '.join(culprits)}. Они выделены во вкладке «Моды»."
            if culprits
            else "Откройте вкладку «Логи», чтобы посмотреть последние строки и найти проблемный мод."
        ),
        "culprits": culprits,
        "missing_deps": [],
    }


def start_ms_login(client_id: str, redirect_url: str) -> Tuple[str, str, str]:
    import minecraft_launcher_lib as mll

    if not client_id.strip():
        raise ValueError("Укажите Azure Application Client ID в настройках или окне входа.")
    login_url, state, verifier = mll.microsoft_account.get_secure_login_data(client_id.strip(), redirect_url.strip())
    if "prompt=" not in login_url:
        sep = "&" if "?" in login_url else "?"
        login_url = f"{login_url}{sep}prompt=select_account"
    return login_url, state, verifier


def _nbt_read_string(data: bytes, pos: int) -> Tuple[str, int]:
    import struct
    length = struct.unpack_from(">H", data, pos)[0]
    pos += 2
    return data[pos:pos + length].decode("utf-8", errors="replace"), pos + length


def _nbt_write_string(val: str) -> bytes:
    import struct
    enc = val.encode("utf-8")
    return struct.pack(">H", len(enc)) + enc


def _nbt_skip_payload(data: bytes, pos: int, tag_type: int) -> int:
    import struct
    if tag_type == 1:
        return pos + 1
    if tag_type == 2:
        return pos + 2
    if tag_type in (3, 5):
        return pos + 4
    if tag_type in (4, 6):
        return pos + 8
    if tag_type == 7:
        n = struct.unpack_from(">i", data, pos)[0]
        return pos + 4 + n
    if tag_type == 8:
        n = struct.unpack_from(">H", data, pos)[0]
        return pos + 2 + n
    if tag_type == 9:
        sub_type = data[pos]
        n = struct.unpack_from(">i", data, pos + 1)[0]
        pos += 5
        for _ in range(max(0, n)):
            pos = _nbt_skip_payload(data, pos, sub_type)
        return pos
    if tag_type == 10:
        while pos < len(data):
            t = data[pos]
            pos += 1
            if t == 0:
                break
            _, pos = _nbt_read_string(data, pos)
            pos = _nbt_skip_payload(data, pos, t)
        return pos
    if tag_type == 11:
        n = struct.unpack_from(">i", data, pos)[0]
        return pos + 4 + 4 * n
    if tag_type == 12:
        n = struct.unpack_from(">i", data, pos)[0]
        return pos + 4 + 8 * n
    return pos


def ensure_server_in_servers_dat(game_dir: Path, name: str, address: str) -> bool:
    pass
    import struct
    addr = (address or "").strip()
    if not addr:
        return False
    srv_name = (name or addr).strip()
    path = Path(game_dir) / "servers.dat"
    servers: List[dict] = []
    if path.exists():
        try:
            data = path.read_bytes()
            pos = 0
            if pos < len(data) and data[pos] == 10:
                pos += 1
                _, pos = _nbt_read_string(data, pos)
                while pos < len(data):
                    t = data[pos]
                    pos += 1
                    if t == 0:
                        break
                    k, pos = _nbt_read_string(data, pos)
                    if k == "servers" and t == 9:
                        elem_type = data[pos]
                        count = struct.unpack_from(">i", data, pos + 1)[0]
                        pos += 5
                        if elem_type == 10:
                            for _ in range(max(0, count)):
                                entry: dict = {}
                                while pos < len(data):
                                    et = data[pos]
                                    pos += 1
                                    if et == 0:
                                        break
                                    ek, pos = _nbt_read_string(data, pos)
                                    if et == 8:
                                        ev, pos = _nbt_read_string(data, pos)
                                        entry[ek] = ("str", ev)
                                    elif et == 1:
                                        entry[ek] = ("byte", data[pos])
                                        pos += 1
                                    else:
                                        pos = _nbt_skip_payload(data, pos, et)
                                if entry:
                                    servers.append(entry)
                        else:
                            for _ in range(max(0, count)):
                                pos = _nbt_skip_payload(data, pos, elem_type)
                    else:
                        pos = _nbt_skip_payload(data, pos, t)
        except Exception:
            servers = []

    target_ip = addr.lower()
    for s in servers:
        ip_tup = s.get("ip")
        if ip_tup and str(ip_tup[1]).strip().lower() == target_ip:
            return False

    servers.append({
        "name": ("str", srv_name),
        "ip": ("str", addr),
        "hidden": ("byte", 0),
    })
    out = bytearray()
    out.append(10)
    out.extend(_nbt_write_string(""))
    out.append(9)
    out.extend(_nbt_write_string("servers"))
    out.append(10)
    out.extend(struct.pack(">i", len(servers)))
    for s in servers:
        for k, (vt, vv) in s.items():
            if vt == "str":
                out.append(8)
                out.extend(_nbt_write_string(k))
                out.extend(_nbt_write_string(str(vv)))
            elif vt == "byte":
                out.append(1)
                out.extend(_nbt_write_string(k))
                out.append(int(vv) & 0xFF)
        out.append(0)
    out.append(0)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".dat.tmp")
    tmp.write_bytes(bytes(out))
    import os as _os
    _os.replace(tmp, path)
    return True


def finish_ms_login(
    client_id: str,
    redirect_url: str,
    returned_url: str,
    expected_state: str,
    code_verifier: str,
) -> Account:
    import minecraft_launcher_lib as mll
    import requests

    if not mll.microsoft_account.url_contains_auth_code(returned_url):
        raise ValueError("В ссылке не найден код авторизации (?code=...).")
    auth_code = mll.microsoft_account.parse_auth_code_url(returned_url, expected_state)

    tok_resp = requests.post(
        "https://login.microsoftonline.com/consumers/oauth2/v2.0/token",
        data={
            "client_id": client_id.strip(),
            "scope": "XboxLive.signin offline_access",
            "code": auth_code,
            "redirect_uri": redirect_url.strip(),
            "grant_type": "authorization_code",
            "code_verifier": code_verifier,
        },
        timeout=20,
    )
    try:
        tok_data = tok_resp.json()
    except Exception:
        tok_data = {"error": f"HTTP {tok_resp.status_code}", "error_description": tok_resp.text[:250]}

    if "access_token" not in tok_data:
        err = tok_data.get("error", "oauth_error")
        desc = tok_data.get("error_description", "")
        raise RuntimeError(f"Microsoft OAuth ({err}): {desc[:350]}")

    ms_access_token = tok_data["access_token"]
    ms_refresh_token = tok_data.get("refresh_token", "")

    xbl_resp = requests.post(
        "https://user.auth.xboxlive.com/user/authenticate",
        json={
            "Properties": {
                "AuthMethod": "RPS",
                "SiteName": "user.auth.xboxlive.com",
                "RpsTicket": f"d={ms_access_token}",
            },
            "RelyingParty": "http://auth.xboxlive.com",
            "TokenType": "JWT",
        },
        timeout=20,
    )
    if xbl_resp.status_code != 200:
        raise RuntimeError(f"Ошибка Xbox Live (HTTP {xbl_resp.status_code}): {xbl_resp.text[:200]}")
    xbl_data = xbl_resp.json()
    xbl_token = xbl_data["Token"]
    uhs = xbl_data["DisplayClaims"]["xui"][0]["uhs"]

    xsts_resp = requests.post(
        "https://xsts.auth.xboxlive.com/xsts/authorize",
        json={
            "Properties": {"SandboxId": "RETAIL", "UserTokens": [xbl_token]},
            "RelyingParty": "rp://api.minecraftservices.com/",
            "TokenType": "JWT",
        },
        timeout=20,
    )
    if xsts_resp.status_code != 200:
        raise RuntimeError(f"Ошибка XSTS (HTTP {xsts_resp.status_code}): {xsts_resp.text[:200]}")
    xsts_token = xsts_resp.json()["Token"]

    mc_resp = requests.post(
        "https://api.minecraftservices.com/authentication/login_with_xbox",
        json={"identityToken": f"XBL3.0 x={uhs};{xsts_token}"},
        timeout=20,
    )
    if mc_resp.status_code != 200:
        if mc_resp.status_code in (401, 403):
            raise RuntimeError(
                f"Minecraft Services отклонил Client ID (HTTP {mc_resp.status_code}). "
                "Microsoft/Mojang требует одобрения заявки для новых Azure-приложений."
            )
        raise RuntimeError(f"Ошибка Minecraft Services (HTTP {mc_resp.status_code}): {mc_resp.text[:200]}")
    mc_access_token = mc_resp.json().get("access_token")
    if not mc_access_token:
        raise RuntimeError(f"Minecraft не вернул токен: {mc_resp.text[:200]}")

    prof_resp = requests.get(
        "https://api.minecraftservices.com/minecraft/profile",
        headers={"Authorization": f"Bearer {mc_access_token}"},
        timeout=20,
    )
    if prof_resp.status_code != 200:
        raise RuntimeError(
            f"Не удалось получить профиль Minecraft (HTTP {prof_resp.status_code}). "
            "Убедитесь, что на этом Microsoft-аккаунте куплена лицензия Minecraft Java."
        )
    prof = prof_resp.json()
    return Account(
        id=uuid.uuid4().hex[:12],
        kind="microsoft",
        username=prof["name"],
        uuid=prof["id"],
        access_token=mc_access_token,
        refresh_token=ms_refresh_token,
    )


def refresh_ms_account(account: Account, client_id: str, redirect_url: str) -> Account:
    import minecraft_launcher_lib as mll

    if account.kind != "microsoft" or not account.refresh_token or not client_id.strip():
        return account
    refreshed = mll.microsoft_account.complete_refresh(
        client_id.strip(), None, redirect_url.strip(), account.refresh_token
    )
    account.username = refreshed["name"]
    account.uuid = refreshed["id"]
    account.access_token = refreshed["access_token"]
    account.refresh_token = refreshed.get("refresh_token", account.refresh_token)
    return account


def _make_offline_uuid(username: str) -> str:
    return str(uuid.uuid3(uuid.NAMESPACE_DNS, f"OfflinePlayer:{username}"))


def _human_status(raw: str) -> str:
    pass
    s = raw.strip()
    if s.startswith("Download ") and len(s) > 36 and "." not in s:
        return "Загрузка игровых файлов и звуков..."
    return s


def _build_callbacks(
    on_status: Optional[LogCallback] = None,
    on_progress: Optional[ProgressCallback] = None,
) -> Dict[str, Callable]:
    max_val = [1]

    def set_status(text: str) -> None:
        if on_status:
            on_status(_human_status(text))

    def set_max(val: int) -> None:
        max_val[0] = max(1, int(val))
        if on_progress:
            on_progress(0, max_val[0])

    def set_progress(val: int) -> None:
        if on_progress:
            on_progress(int(val), max_val[0])

    return {"setStatus": set_status, "setProgress": set_progress, "setMax": set_max}


def _find_installed_id_for_loader(mc_dir: Path, loader: str, mc_version: str) -> Optional[str]:
    versions_dir = mc_dir / "versions"
    if not versions_dir.exists():
        return None
    loader_low = loader.lower()
    candidates = [
        p.name
        for p in versions_dir.iterdir()
        if p.is_dir() and (p / f"{p.name}.json").exists()
    ]
    for name in sorted(candidates, reverse=True):
        low = name.lower()
        if loader_low == "vanilla" and name == mc_version:
            return name
        if loader_low in low and mc_version in name:
            return name
    if loader_low == "neoforge":
        short_ver = mc_version[2:] if mc_version.startswith("1.") else mc_version
        for name in sorted(candidates, reverse=True):
            if "neoforge" in name.lower() and short_ver in name:
                return name
    return None


def _is_version_installed(mc_dir: Path, version_id: str) -> bool:
    pass
    if not version_id:
        return False
    v_dir = mc_dir / "versions" / version_id
    v_json = v_dir / f"{version_id}.json"
    if not v_json.exists() or v_json.stat().st_size == 0:
        return False
    try:
        import json as _json
        data = _json.loads(v_json.read_text(encoding="utf-8"))
        inherits = data.get("inheritsFrom")
        if inherits:
            base_json = mc_dir / "versions" / inherits / f"{inherits}.json"
            if not base_json.exists():
                return False
            data = _json.loads(base_json.read_text(encoding="utf-8"))
        asset_id = (data.get("assetIndex") or {}).get("id")
        if asset_id:
            idx_file = mc_dir / "assets" / "indexes" / f"{asset_id}.json"
            if not idx_file.exists():
                return False
    except Exception:
        return False
    return True


def install_instance(
    instance: Instance,
    config: LauncherConfig,
    on_status: Optional[LogCallback] = None,
    on_progress: Optional[ProgressCallback] = None,
) -> str:
    import minecraft_launcher_lib as mll

    mc_dir = Path(config.base_dir) / "minecraft"
    mc_dir.mkdir(parents=True, exist_ok=True)
    callbacks = _build_callbacks(on_status, on_progress)

    loader = instance.loader.lower()
    mc_ver = instance.mc_version
    java_exec = config.java_path.strip() or None

    cached_id = (instance.installed_version_id or "").strip()
    if cached_id and _is_version_installed(mc_dir, cached_id):
        if on_status:
            on_status(f"Быстрый запуск ({cached_id})...")
        return cached_id
    if loader == "vanilla" and _is_version_installed(mc_dir, mc_ver):
        if on_status:
            on_status(f"Быстрый запуск (Minecraft {mc_ver})...")
        return mc_ver
    if loader != "vanilla":
        found_existing = _find_installed_id_for_loader(mc_dir, loader, mc_ver)
        if found_existing and _is_version_installed(mc_dir, found_existing):
            if on_status:
                on_status(f"Быстрый запуск ({found_existing})...")
            return found_existing

    if on_status:
        on_status(f"Подготовка Minecraft {mc_ver} ({instance.loader})...")

    if loader == "vanilla":
        if _is_version_installed(mc_dir, mc_ver):
            if on_status:
                on_status(f"Быстрый запуск (Vanilla {mc_ver})...")
            return mc_ver
        mll.install.install_minecraft_version(mc_ver, str(mc_dir), callback=callbacks)
        return mc_ver

    if hasattr(mll, "mod_loader"):
        try:
            ml = mll.mod_loader.get_mod_loader(loader)
            if not ml.is_minecraft_version_supported(mc_ver):
                raise RuntimeError(f"Загрузчик {instance.loader} не поддерживает версию {mc_ver}.")
            loader_ver = instance.loader_version.strip() or ml.get_latest_loader_version(mc_ver)
            if on_status:
                on_status(f"Установка {instance.loader} {loader_ver} для {mc_ver}...")
            installed_id = ml.install(
                mc_ver,
                str(mc_dir),
                callback=callbacks,
                loader_version=loader_ver,
                java=java_exec,
            )
            if isinstance(installed_id, str) and installed_id:
                return installed_id
            found = _find_installed_id_for_loader(mc_dir, loader, mc_ver)
            return found or mc_ver
        except AttributeError:
            pass

    if loader == "fabric":
        mll.fabric.install_fabric(
            mc_ver, str(mc_dir),
            loader_version=instance.loader_version.strip() or None,
            callback=callbacks, java=java_exec,
        )
    elif loader == "quilt":
        mll.quilt.install_quilt(
            mc_ver, str(mc_dir),
            loader_version=instance.loader_version.strip() or None,
            callback=callbacks, java=java_exec,
        )
    elif loader == "forge":
        forge_ver = instance.loader_version.strip() or mll.forge.find_forge_version(mc_ver)
        if not forge_ver:
            raise RuntimeError(f"Для Minecraft {mc_ver} не найдена версия Forge.")
        if on_status:
            on_status(f"Установка Forge {forge_ver}...")
        mll.forge.install_forge_version(
            forge_ver, str(mc_dir), callback=callbacks, java=java_exec
        )
    elif loader == "neoforge":
        raise RuntimeError("Для NeoForge обновите библиотеку: pip install -U minecraft-launcher-lib")
    else:
        raise RuntimeError(f"Неизвестный загрузчик: {instance.loader}")

    return _find_installed_id_for_loader(mc_dir, loader, mc_ver) or mc_ver


def launch_instance(
    instance: Instance,
    config: LauncherConfig,
    account: Optional[Account] = None,
    on_status: Optional[LogCallback] = None,
    on_progress: Optional[ProgressCallback] = None,
    server_address: str = "",
) -> subprocess.Popen:
    import minecraft_launcher_lib as mll

    mc_dir = Path(config.base_dir) / "minecraft"
    game_dir = instance.game_dir(config.base_dir)
    mc_dir.mkdir(parents=True, exist_ok=True)
    game_dir.mkdir(parents=True, exist_ok=True)

    sync_shared_options_before_launch(instance, config)

    if account and account.kind == "microsoft":
        try:
            if on_status:
                on_status(f"Проверка Microsoft-сессии ({account.username})...")
            refresh_ms_account(account, config.ms_client_id, config.ms_redirect_url)
        except Exception as exc:
            if on_status:
                on_status(f"[Предупреждение] Не удалось обновить токен: {exc}")

    version_id = install_instance(instance, config, on_status, on_progress)
    instance.installed_version_id = version_id

    if account and account.kind == "microsoft":
        username = account.username
        user_uuid = account.uuid
        token = account.access_token
    else:
        username = (account.username if account else config.username).strip() or "FrostPlayer"
        user_uuid = _make_offline_uuid(username)
        token = "0"

    ram_mb = max(512, int(instance.ram_mb or config.ram_mb))
    extra_jvm = [arg for arg in (config.jvm_args or "").split() if arg.strip()]

    has_custom_gc = any("UseG1GC" in a or "UseZGC" in a or "UseShenandoahGC" in a for a in extra_jvm)
    is_vanilla = (instance.loader or "").strip().lower() == "vanilla"
    fast_flags: List[str] = []
    if not has_custom_gc:
        fast_flags = [
            "-XX:+UseG1GC",
            "-XX:+ParallelRefProcEnabled",
            "-XX:MaxGCPauseMillis=100",
            "-XX:+DisableExplicitGC",
            "-XX:+TieredCompilation",
            "-XX:ReservedCodeCacheSize=256M",
            "-XX:G1NewSizePercent=30",
            "-XX:G1ReservePercent=20",
            "-XX:+UseStringDeduplication",
            "-Dlog4j2.formatMsgNoLookups=true",
            "-Dsun.stdout.encoding=UTF-8",
        ]
        if not is_vanilla:
            fast_flags.append("-Dfml.earlyprogresswindow=false")
    init_ram = min(ram_mb, 512 if is_vanilla else 1024)

    options: Dict = {
        "username": username,
        "uuid": user_uuid,
        "token": token,
        "gameDirectory": str(game_dir),
        "jvmArguments": [f"-Xmx{ram_mb}M", f"-Xms{init_ram}M", *fast_flags, *extra_jvm],
        "launcherName": "FrostiumClient",
        "launcherVersion": "1.0.0",
    }
    if not config.fullscreen:
        options["customResolution"] = True
        options["resolutionWidth"] = str(max(640, int(config.window_width)))
        options["resolutionHeight"] = str(max(480, int(config.window_height)))
    if config.java_path.strip():
        options["executablePath"] = config.java_path.strip()
    else:
        jinfo = find_best_java_for_mc(instance.mc_version)
        if jinfo.get("ok") and jinfo.get("found_path"):
            options["executablePath"] = jinfo["found_path"]
        elif jinfo.get("required") and on_status:
            on_status(f"[Предупреждение] Для Minecraft {instance.mc_version} рекомендуется Java {jinfo['required']}.")

    if on_status:
        on_status(f"Запуск {instance.name} ({version_id})...")

    if config.fullscreen:
        opts_file = game_dir / "options.txt"
        try:
            if opts_file.exists():
                lines_txt = opts_file.read_text(encoding="utf-8", errors="replace").splitlines()
                found_fs = False
                for idx, ln in enumerate(lines_txt):
                    if ln.startswith("fullscreen:"):
                        lines_txt[idx] = "fullscreen:true"
                        found_fs = True
                        break
                if not found_fs:
                    lines_txt.append("fullscreen:true")
                opts_file.write_text("\n".join(lines_txt) + "\n", encoding="utf-8")
            else:
                opts_file.write_text("fullscreen:true\n", encoding="utf-8")
        except Exception:
            pass

    command = mll.command.get_minecraft_command(version_id, str(mc_dir), options)
    if config.fullscreen and "--fullscreen" not in command:
        command.append("--fullscreen")

    srv = str(server_address or "").strip()
    if srv:
        mc_v = str(instance.mc_version or "").strip()
        is_modern_qp = False
        if mc_v.startswith("26.") or mc_v == "26":
            is_modern_qp = True
        else:
            parts = mc_v.split(".")
            try:
                if len(parts) >= 2 and int(parts[0]) == 1 and int(parts[1]) >= 20:
                    is_modern_qp = True
                elif parts and int(parts[0]) >= 2:
                    is_modern_qp = True
            except ValueError:
                is_modern_qp = True
        if is_modern_qp:
            command.extend(["--quickPlayMultiplayer", srv])
        else:
            if ":" in srv:
                host, port = srv.rsplit(":", 1)
                command.extend(["--server", host.strip(), "--port", port.strip() or "25565"])
            else:
                command.extend(["--server", srv, "--port", "25565"])

    creationflags = 0
    if os.name == "nt":
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)

    return subprocess.Popen(
        command,
        cwd=str(game_dir),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
        creationflags=creationflags,
    )


_JAVA_LIST_CACHE: Optional[List[str]] = None


def detect_java_installations(force_refresh: bool = False) -> List[str]:
    pass
    global _JAVA_LIST_CACHE
    if _JAVA_LIST_CACHE is not None and not force_refresh:
        return list(_JAVA_LIST_CACHE)
    found: List[str] = []
    seen = set()

    def _add(p: Path) -> None:
        if p.exists() and p.is_file():
            s = str(p)
            if s.lower() not in seen:
                seen.add(s.lower())
                found.append(s)

    which_java = shutil.which("java")
    if which_java:
        _add(Path(which_java))

    if os.name == "nt":
        pf = Path(os.environ.get("ProgramFiles", r"C:\Program Files"))
        pf86 = Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"))
        local_app = Path(os.environ.get("LOCALAPPDATA", ""))
        roaming = Path(os.environ.get("APPDATA", ""))
        roots = [
            pf / "Java",
            pf / "Eclipse Adoptium",
            pf / "Microsoft",
            pf / "BellSoft",
            pf / "Zulu",
            pf / "Amazon Corretto",
            pf / "Semeru",
            pf / "Oracle",
            pf86 / "Java",
            roaming / ".minecraft" / "runtime",
            roaming / ".frostiumclient" / "runtime",
            local_app / "Packages" / "Microsoft.4297127D64EC6_8wekyb3d8bbwe" / "LocalCache" / "Local" / "runtime",
        ]
        for root in roots:
            if not root.exists():
                continue
            try:
                for p in root.rglob("java.exe"):
                    _add(p)
                    if len(found) >= 30:
                        break
            except Exception:
                pass
    _JAVA_LIST_CACHE = list(found)
    return found


_JAVA_VER_CACHE: Dict[str, Optional[int]] = {}


def required_java_major(mc_version: str) -> int:
    pass
    v = (mc_version or "").strip()
    m = re.match(r"^(\d+)\.(\d+)(?:\.(\d+))?", v)
    if not m:
        return 21
    major, minor, patch = int(m.group(1)), int(m.group(2)), int(m.group(3) or 0)
    if major >= 26:
        return 25
    if major == 1:
        if minor <= 16:
            return 8
        if minor <= 19 or (minor == 20 and patch <= 4):
            return 17
        return 21
    return 21


def detect_java_major(java_exec: str) -> Optional[int]:
    pass
    if not java_exec:
        return None
    if java_exec in _JAVA_VER_CACHE:
        return _JAVA_VER_CACHE[java_exec]
    try:
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
        out = subprocess.check_output(
            [java_exec, "-version"],
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=5,
            creationflags=creationflags,
        )
        m = re.search(r'version\s+"(\d+)(?:\.(\d+))?', out)
        if m:
            first = int(m.group(1))
            ver = int(m.group(2)) if first == 1 and m.group(2) else first
            _JAVA_VER_CACHE[java_exec] = ver
            return ver
    except Exception:
        pass
    _JAVA_VER_CACHE[java_exec] = None
    return None


def find_best_java_for_mc(mc_version: str, preferred_path: str = "") -> dict:
    pass
    req = required_java_major(mc_version)
    if preferred_path.strip():
        cur_ver = detect_java_major(preferred_path.strip())
        ok = cur_ver is not None and (cur_ver == req or (req >= 17 and cur_ver >= req))
        return {"required": req, "found_path": preferred_path.strip(), "found_version": cur_ver, "ok": ok}

    candidates = detect_java_installations()
    best_path = ""
    best_ver: Optional[int] = None
    for path in candidates:
        ver = detect_java_major(path)
        if ver is None:
            continue
        if ver == req:
            return {"required": req, "found_path": path, "found_version": ver, "ok": True}
        if req >= 17 and ver > req and (best_ver is None or ver < best_ver):
            best_path, best_ver = path, ver
        elif best_ver is None:
            best_path, best_ver = path, ver

    ok = best_ver is not None and (best_ver == req or (req >= 17 and best_ver >= req))
    return {"required": req, "found_path": best_path, "found_version": best_ver, "ok": ok}
