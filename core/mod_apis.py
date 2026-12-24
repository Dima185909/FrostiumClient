

from __future__ import annotations


import hashlib
import json
import os
import re
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

import requests

USER_AGENT = "FrostiumClient/1.0.0 (modern-minecraft-client)"
MODRINTH_API = "https://api.modrinth.com/v2"
CURSEFORGE_API = "https://api.curseforge.com/v1"

CONTENT_TYPES = {
    "mod": {"label": "Моды", "modrinth": "mod", "curseforge_class": 6, "folder": "mods"},
    "resourcepack": {"label": "Ресурспаки", "modrinth": "resourcepack", "curseforge_class": 12, "folder": "resourcepacks"},
    "shader": {"label": "Шейдеры", "modrinth": "shader", "curseforge_class": 6552, "folder": "shaderpacks"},
    "modpack": {"label": "Модпаки", "modrinth": "modpack", "curseforge_class": 4471, "folder": "modpacks"},
}

CURSEFORGE_LOADER_IDS = {
    "forge": 1,
    "fabric": 4,
    "quilt": 5,
    "neoforge": 6,
}

SORT_MODRINTH = {
    "relevance": "relevance",
    "downloads": "downloads",
    "updated": "updated",
    "newest": "newest",
}
SORT_CURSEFORGE = {
    "relevance": 2,
    "downloads": 6,
    "updated": 3,
    "newest": 1,
}


@dataclass
class ModSearchResult:
    source: str
    project_id: str
    title: str
    description: str
    author: str
    downloads: int
    slug: str
    project_type: str
    icon_url: str
    url: str
    categories: List[str]

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class ModFileInfo:
    filename: str
    download_url: str
    version_label: str
    size_bytes: int = 0


def format_downloads(count: int) -> str:
    if count >= 1_000_000:
        return f"{count / 1_000_000:.1f}M"
    if count >= 1_000:
        return f"{count / 1_000:.1f}K"
    return str(count)


def search_modrinth(
    query: str,
    content_key: str,
    mc_version: str,
    loader: str,
    page: int = 1,
    limit: int = 30,
    sort_by: str = "downloads",
) -> Tuple[List[ModSearchResult], int]:
    ctype = CONTENT_TYPES.get(content_key, CONTENT_TYPES["mod"])
    proj_type = ctype["modrinth"]

    facets = [[f"project_type:{proj_type}"]]
    if mc_version:
        facets.append([f"versions:{mc_version}"])
    if proj_type == "mod" and loader.lower() in {"fabric", "forge", "neoforge", "quilt"}:
        facets.append([f"categories:{loader.lower()}"])

    modrinth_sort = SORT_MODRINTH.get(sort_by, "downloads")
    if modrinth_sort == "relevance" and not query.strip():
        modrinth_sort = "follows"
    offset = max(0, (int(page) - 1) * int(limit))
    params = {
        "query": query.strip(),
        "limit": limit,
        "offset": offset,
        "index": modrinth_sort,
        "facets": json.dumps(facets),
    }
    resp = requests.get(
        f"{MODRINTH_API}/search",
        params=params,
        headers={"User-Agent": USER_AGENT},
        timeout=15,
    )
    resp.raise_for_status()
    data = resp.json()
    total_hits = int(data.get("total_hits", 0))

    results: List[ModSearchResult] = []
    for hit in data.get("hits", []):
        slug = hit.get("slug", "")
        results.append(
            ModSearchResult(
                source="Modrinth",
                project_id=hit.get("project_id", ""),
                title=hit.get("title", "Без названия"),
                description=(hit.get("description") or "").replace("\n", " ").strip(),
                author=hit.get("author", "unknown"),
                downloads=int(hit.get("downloads", 0)),
                slug=slug,
                project_type=content_key,
                icon_url=hit.get("icon_url") or "",
                url=f"https://modrinth.com/{proj_type}/{slug}",
                categories=(hit.get("categories") or [])[:3],
            )
        )
    return results, total_hits


def get_modrinth_best_file(
    project_id: str,
    mc_version: str,
    loader: str,
    content_key: str = "mod",
) -> Optional[ModFileInfo]:
    params = {}
    if mc_version:
        params["game_versions"] = json.dumps([mc_version])
    ctype = CONTENT_TYPES.get(content_key, CONTENT_TYPES["mod"])
    if ctype["modrinth"] == "mod" and loader.lower() in {"fabric", "forge", "neoforge", "quilt"}:
        params["loaders"] = json.dumps([loader.lower()])

    resp = requests.get(
        f"{MODRINTH_API}/project/{project_id}/version",
        params=params,
        headers={"User-Agent": USER_AGENT},
        timeout=15,
    )
    resp.raise_for_status()
    versions = resp.json()
    if not versions:
        return None

    chosen = versions[0]
    files = chosen.get("files", [])
    if not files:
        return None
    primary = next((f for f in files if f.get("primary")), files[0])
    return ModFileInfo(
        filename=primary["filename"],
        download_url=primary["url"],
        version_label=chosen.get("version_number", ""),
        size_bytes=int(primary.get("size", 0)),
    )


def _cf_headers(api_key: str) -> dict:
    return {
        "Accept": "application/json",
        "x-api-key": api_key.strip(),
        "User-Agent": USER_AGENT,
    }


def test_curseforge_key(api_key: str) -> Dict:
    pass
    clean = api_key.strip()
    if not clean:
        return {"ok": False, "error": "Поле API-ключа пустое."}
    try:
        resp = requests.get(
            f"{CURSEFORGE_API}/games",
            headers=_cf_headers(clean),
            timeout=12,
        )
        if resp.status_code == 200:
            return {"ok": True, "message": "Ключ CurseForge действителен и работает!"}
        if resp.status_code == 403:
            return {"ok": False, "error": "CurseForge отклонил ключ (HTTP 403). Убедитесь, что скопировали весь ключ (начинается с $2a$10$...)."}
        return {"ok": False, "error": f"CurseForge вернул статус HTTP {resp.status_code}."}
    except Exception as exc:
        return {"ok": False, "error": f"Ошибка сети: {exc}"}


def search_curseforge(
    api_key: str,
    query: str,
    content_key: str,
    mc_version: str,
    loader: str,
    page: int = 1,
    limit: int = 30,
    sort_by: str = "downloads",
) -> Tuple[List[ModSearchResult], int]:
    if not api_key.strip():
        raise ValueError(
            "Укажите бесплатный API-ключ CurseForge (console.curseforge.com) во вкладке «Настройки»."
        )

    ctype = CONTENT_TYPES.get(content_key, CONTENT_TYPES["mod"])
    index = max(0, (int(page) - 1) * int(limit))
    params = {
        "gameId": 432,
        "classId": ctype["curseforge_class"],
        "searchFilter": query.strip(),
        "pageSize": limit,
        "index": index,
        "sortField": SORT_CURSEFORGE.get(sort_by, 6),
        "sortOrder": "desc",
    }
    if mc_version:
        params["gameVersion"] = mc_version
    loader_id = CURSEFORGE_LOADER_IDS.get(loader.lower())
    if ctype["modrinth"] == "mod" and loader_id:
        params["modLoaderType"] = loader_id

    resp = requests.get(
        f"{CURSEFORGE_API}/mods/search",
        params=params,
        headers=_cf_headers(api_key),
        timeout=15,
    )
    if resp.status_code == 403:
        raise ValueError("CurseForge отклонил API-ключ (HTTP 403). Проверьте ключ кнопкой «Проверить ключ» в «Настройки».")
    resp.raise_for_status()
    payload = resp.json()
    data = payload.get("data", [])
    total = int(payload.get("pagination", {}).get("totalCount", len(data)))

    results: List[ModSearchResult] = []
    for mod in data:
        authors = mod.get("authors") or []
        logo = mod.get("logo") or {}
        links = mod.get("links") or {}
        cats = [c.get("name", "") for c in (mod.get("categories") or [])[:3] if c.get("name")]
        results.append(
            ModSearchResult(
                source="CurseForge",
                project_id=str(mod.get("id", "")),
                title=mod.get("name", "Без названия"),
                description=(mod.get("summary") or "").replace("\n", " ").strip(),
                author=authors[0].get("name", "unknown") if authors else "unknown",
                downloads=int(mod.get("downloadCount", 0)),
                slug=mod.get("slug", ""),
                project_type=content_key,
                icon_url=logo.get("thumbnailUrl") or logo.get("url") or "",
                url=links.get("websiteUrl", ""),
                categories=cats,
            )
        )
    return results, total


def get_curseforge_best_file(
    api_key: str,
    mod_id: str,
    mc_version: str,
    loader: str,
    content_key: str = "mod",
) -> Optional[ModFileInfo]:
    params = {"pageSize": 10}
    if mc_version:
        params["gameVersion"] = mc_version
    ctype = CONTENT_TYPES.get(content_key, CONTENT_TYPES["mod"])
    loader_id = CURSEFORGE_LOADER_IDS.get(loader.lower())
    if ctype["modrinth"] == "mod" and loader_id:
        params["modLoaderType"] = loader_id

    resp = requests.get(
        f"{CURSEFORGE_API}/mods/{mod_id}/files",
        params=params,
        headers=_cf_headers(api_key),
        timeout=15,
    )
    resp.raise_for_status()
    files = resp.json().get("data", [])
    if not files:
        return None

    chosen = files[0]
    download_url = chosen.get("downloadUrl")
    file_name = chosen.get("fileName", f"mod_{mod_id}.jar")
    if not download_url:
        raise RuntimeError(
            "Автор мода отключил прямую загрузку через CurseForge API. Скачайте файл со страницы мода."
        )

    return ModFileInfo(
        filename=file_name,
        download_url=download_url,
        version_label=chosen.get("displayName", file_name),
        size_bytes=int(chosen.get("fileLength", 0)),
    )


def _sha1_file(path: Path) -> str:
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def auto_update_mods_modrinth(
    mods_dir: Path,
    mc_version: str,
    loader: str,
    on_status: Optional[Callable[[str], None]] = None,
) -> List[str]:
    pass
    if not mods_dir.exists() or loader.lower() == "vanilla":
        return []
    jar_files = [p for p in mods_dir.iterdir() if p.is_file() and p.name.endswith(".jar")]
    if not jar_files:
        return []

    if on_status:
        on_status(f"Проверка обновлений для {len(jar_files)} модов...")

    hash_to_path: Dict[str, Path] = {}
    for p in jar_files:
        try:
            hash_to_path[_sha1_file(p)] = p
        except Exception:
            continue
    if not hash_to_path:
        return []

    payload = {
        "hashes": list(hash_to_path.keys()),
        "algorithm": "sha1",
        "loaders": [loader.lower()],
        "game_versions": [mc_version],
    }
    resp = requests.post(
        f"{MODRINTH_API}/version_files/update",
        json=payload,
        headers={"User-Agent": USER_AGENT},
        timeout=20,
    )
    if not resp.ok:
        return []

    updates = resp.json()
    updated_names: List[str] = []
    for old_hash, ver_obj in updates.items():
        old_path = hash_to_path.get(old_hash)
        if not old_path:
            continue
        files = ver_obj.get("files") or []
        if not files:
            continue
        primary = next((f for f in files if f.get("primary")), files[0])
        new_sha1 = (primary.get("hashes") or {}).get("sha1", "")
        if new_sha1 == old_hash:
            continue
        new_name = primary.get("filename", old_path.name)
        new_url = primary.get("url", "")
        if not new_url:
            continue
        try:
            if on_status:
                on_status(f"Обновление мода: {old_path.name} → {new_name}")
            download_file(new_url, mods_dir / new_name)
            if new_name != old_path.name and old_path.exists():
                old_path.unlink()
            updated_names.append(f"{old_path.name} → {new_name}")
        except Exception:
            continue
    return updated_names


def download_file(
    url: str,
    dest_path: Path,
    progress_cb: Optional[Callable[[int, int], None]] = None,
    session: Optional[requests.Session] = None,
) -> Path:
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = dest_path.with_suffix(dest_path.suffix + ".part")
    getter = session.get if session is not None else requests.get

    try:
        with getter(
            url,
            stream=True,
            headers={"User-Agent": USER_AGENT},
            timeout=60,
            allow_redirects=True,
        ) as resp:
            resp.raise_for_status()
            total = int(resp.headers.get("content-length", 0))
            done = 0
            with open(tmp_path, "wb") as f:
                for chunk in resp.iter_content(chunk_size=131072):
                    if not chunk:
                        continue
                    f.write(chunk)
                    done += len(chunk)
                    if progress_cb and total > 0:
                        progress_cb(done, total)

        os.replace(tmp_path, dest_path)
    except Exception:
        if tmp_path.exists():
            try:
                tmp_path.unlink()
            except Exception:
                pass
        raise
    return dest_path


_MOD_META_CACHE: Dict[tuple, dict] = {}


def _read_jar_metadata(path: Path) -> dict:
    pass
    import base64
    import zipfile

    try:
        st = path.stat()
        key = (str(path), st.st_mtime_ns, st.st_size)
    except Exception:
        return {}
    if key in _MOD_META_CACHE:
        return _MOD_META_CACHE[key]
    if len(_MOD_META_CACHE) > 180:
        for old_k in list(_MOD_META_CACHE.keys())[:60]:
            _MOD_META_CACHE.pop(old_k, None)

    meta: dict = {"title": "", "version": "", "icon_url": ""}
    try:
        with zipfile.ZipFile(path, "r") as zf:
            names_list = zf.namelist()
            names = set(names_list)
            names_lower = {n.lower(): n for n in names_list}
            if "fabric.mod.json" in names:
                raw_text = zf.read("fabric.mod.json").decode("utf-8-sig", errors="replace")
                raw = None
                try:
                    raw = json.loads(raw_text, strict=False)
                except Exception:
                    raw = {}
                meta["title"] = str(raw.get("name") or "").strip()
                meta["version"] = str(raw.get("version") or "").strip()
                icon_field = raw.get("icon")
                if not meta["title"]:
                    m_t = re.search(r'"name"\s*:\s*"([^"]+)"', raw_text)
                    if m_t:
                        meta["title"] = m_t.group(1).strip()
                if not meta["version"]:
                    m_v = re.search(r'"version"\s*:\s*"([^"]+)"', raw_text)
                    if m_v and "${" not in m_v.group(1):
                        meta["version"] = m_v.group(1).strip()
                icon_path = ""
                if isinstance(icon_field, str):
                    icon_path = icon_field.lstrip("/").replace("\\", "/")
                elif isinstance(icon_field, dict) and icon_field:
                    for k in sorted(icon_field.keys(), key=lambda x: int(x) if str(x).isdigit() else 0, reverse=True):
                        icon_path = str(icon_field[k]).lstrip("/").replace("\\", "/")
                        break
                elif not icon_field:
                    m_i = re.search(r'"icon"\s*:\s*"([^"]+\.(?:png|jpe?g|webp))"', raw_text, flags=re.I)
                    if m_i:
                        icon_path = m_i.group(1).lstrip("/").replace("\\", "/")
                actual_icon = icon_path if icon_path in names else names_lower.get(icon_path.lower(), "") if icon_path else ""
                if not actual_icon:
                    for cand in ("icon.png", "logo.png"):
                        if cand in names_lower:
                            actual_icon = names_lower[cand]
                            break
                if not actual_icon:
                    for nl, orig in names_lower.items():
                        if nl.startswith("assets/") and (nl.endswith("/icon.png") or nl.endswith("/logo.png")):
                            actual_icon = orig
                            break
                if not actual_icon:
                    for nl, orig in names_lower.items():
                        if nl.startswith("assets/") and nl.endswith(".png") and ("icon" in nl or "logo" in nl):
                            actual_icon = orig
                            break
                if actual_icon:
                    idata = zf.read(actual_icon)
                    if len(idata) <= 512 * 1024:
                        ext = actual_icon.lower().rsplit(".", 1)[-1]
                        mime = "image/png" if ext == "png" else ("image/webp" if ext == "webp" else "image/jpeg")
                        meta["icon_url"] = f"data:{mime};base64," + base64.b64encode(idata).decode("ascii")
            elif "quilt.mod.json" in names:
                raw_text = zf.read("quilt.mod.json").decode("utf-8-sig", errors="replace")
                raw = json.loads(raw_text, strict=False)
                ql = (raw.get("quilt_loader") or {})
                qm = ql.get("metadata") or {}
                meta["title"] = str(qm.get("name") or "").strip()
                meta["version"] = str(ql.get("version") or "").strip()
                icon_path = str(qm.get("icon") or "").lstrip("/").replace("\\", "/")
                actual_icon = icon_path if icon_path in names else names_lower.get(icon_path.lower(), "") if icon_path else ""
                if actual_icon:
                    idata = zf.read(actual_icon)
                    if len(idata) <= 512 * 1024:
                        meta["icon_url"] = "data:image/png;base64," + base64.b64encode(idata).decode("ascii")
            else:
                for toml_name in ("META-INF/mods.toml", "META-INF/neoforge.mods.toml"):
                    if toml_name in names:
                        txt = zf.read(toml_name).decode("utf-8-sig", errors="replace")
                        m_name = re.search(r'displayName\s*=\s*"([^"]+)"', txt)
                        m_ver = re.search(r'version\s*=\s*"([^"]+)"', txt)
                        m_logo = re.search(r'logoFile\s*=\s*"([^"]+)"', txt)
                        if m_name:
                            meta["title"] = m_name.group(1).strip()
                        if m_ver and "${" not in m_ver.group(1):
                            meta["version"] = m_ver.group(1).strip()
                        if m_logo:
                            lp = m_logo.group(1).lstrip("/").replace("\\", "/")
                            al = lp if lp in names else names_lower.get(lp.lower(), "")
                            if al:
                                idata = zf.read(al)
                                if len(idata) <= 512 * 1024:
                                    meta["icon_url"] = "data:image/png;base64," + base64.b64encode(idata).decode("ascii")
                        break
            if not meta["title"]:
                stem = re.sub(r"\.disabled$", "", path.name, flags=re.I)
                stem = re.sub(r"\.jar$", "", stem, flags=re.I)
                stem = re.sub(r"[-+_](fabric|forge|neoforge|quilt|mc)?[-+_.]?\d[\d.a-zA-Z+-]*$", "", stem, flags=re.I)
                meta["title"] = stem.replace("-", " ").replace("_", " ").strip().title() or path.stem
    except Exception:
        pass

    _MOD_META_CACHE[key] = meta
    return meta


def list_installed_mods(mods_dir: Path) -> List[dict]:
    if not mods_dir.exists():
        return []
    result = []
    for p in sorted(mods_dir.iterdir(), key=lambda x: x.name.lower()):
        if p.is_file() and (p.name.endswith(".jar") or p.name.endswith(".jar.disabled")):
            enabled = not p.name.endswith(".disabled")
            clean_file = p.name if enabled else p.name[: -len(".disabled")]
            meta = _read_jar_metadata(p)
            result.append({
                "name": p.name,
                "display_name": meta.get("title") or clean_file,
                "filename": clean_file,
                "version": meta.get("version") or "",
                "icon_url": meta.get("icon_url") or "",
                "enabled": enabled,
                "size_kb": round(p.stat().st_size / 1024, 1),
            })
    return result


def toggle_mod(mods_dir: Path, filename: str) -> bool:
    path = mods_dir / filename
    if not path.exists():
        return False
    if path.name.endswith(".jar.disabled"):
        new_path = path.with_name(path.name[: -len(".disabled")])
    else:
        new_path = path.with_name(path.name + ".disabled")
    path.rename(new_path)
    return True


def delete_mod(mods_dir: Path, filename: str) -> bool:
    path = mods_dir / filename
    if path.exists():
        path.unlink()
        return True
    return False


def _norm_token(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (text or "").lower())


def load_installed_meta(game_dir: Path) -> dict:
    p = game_dir / "installed_meta.json"
    if p.exists():
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return {}


def save_installed_meta(game_dir: Path, meta: dict) -> None:
    game_dir.mkdir(parents=True, exist_ok=True)
    p = game_dir / "installed_meta.json"
    p.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")


def record_installed_item(
    game_dir: Path, folder: str, filename: str, item: dict
) -> None:
    meta = load_installed_meta(game_dir)
    bucket = meta.setdefault(folder, {})
    bucket[filename] = {
        "project_id": str(item.get("project_id", "")),
        "slug": str(item.get("slug", "")),
        "title": str(item.get("title", "")),
        "source": str(item.get("source", "")),
    }
    save_installed_meta(game_dir, meta)


def remove_installed_meta_by_file(game_dir: Path, folder: str, filename: str) -> None:
    meta = load_installed_meta(game_dir)
    bucket = meta.get(folder, {})
    changed = False
    for key in (filename, filename.replace(".disabled", ""), filename + ".disabled"):
        if key in bucket:
            bucket.pop(key, None)
            changed = True
    if changed:
        save_installed_meta(game_dir, meta)


def is_item_installed(game_dir: Path, folder: str, item: dict) -> tuple[bool, str]:
    target_dir = game_dir / folder
    if not target_dir.exists():
        return False, ""
    pid = str(item.get("project_id", ""))
    slug = str(item.get("slug", "")).strip().lower()
    title = str(item.get("title", "")).strip().lower()
    norm_slug = _norm_token(slug)
    norm_title = _norm_token(title)

    meta_bucket = load_installed_meta(game_dir).get(folder, {})
    for fname, info in meta_bucket.items():
        fpath = target_dir / fname
        fpath_dis = target_dir / (fname + ".disabled")
        if not (fpath.exists() or fpath_dis.exists()):
            continue
        if pid and str(info.get("project_id", "")) == pid:
            return True, fname
        if slug and str(info.get("slug", "")).strip().lower() == slug:
            return True, fname

    for p in target_dir.iterdir():
        if not p.is_file():
            continue
        name_low = p.name.lower()
        if name_low.endswith(".disabled"):
            name_low = name_low[: -len(".disabled")]
        stem = name_low
        for ext in (".jar", ".zip", ".mrpack"):
            if stem.endswith(ext):
                stem = stem[: -len(ext)]
                break
        stem_base = re.split(r"[-+_](?:v?\d|mc\d|fabric|forge|neoforge|quilt)", stem, maxsplit=1)[0]
        norm_stem = _norm_token(stem)
        norm_base = _norm_token(stem_base)
        if norm_slug and len(norm_slug) >= 3:
            if norm_base == norm_slug or norm_stem.startswith(norm_slug):
                return True, p.name
        if norm_title and len(norm_title) >= 4:
            if norm_base == norm_title or norm_stem.startswith(norm_title):
                return True, p.name
    return False, ""
