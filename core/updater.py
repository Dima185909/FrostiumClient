from __future__ import annotations

import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlparse

import requests

APP_VERSION = "1.0.0"
GITHUB_REPO = "Dima185909/FrostiumClient"

_ALLOWED_HOSTS = (
    "github.com",
    "api.github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
)


def _is_frozen_exe() -> bool:
    if getattr(sys, "frozen", False):
        return True
    if "__compiled__" in globals():
        return True
    return sys.executable.lower().endswith("frostiumclient.exe")


def _parse_ver(tag: str) -> tuple[int, ...]:
    nums = re.findall(r"\d+", str(tag or ""))
    return tuple(int(n) for n in nums[:4]) if nums else (0,)


def _is_newer(latest: str, current: str) -> bool:
    a, b = _parse_ver(latest), _parse_ver(current)
    max_len = max(len(a), len(b))
    a += (0,) * (max_len - len(a))
    b += (0,) * (max_len - len(b))
    return a > b


def _is_safe_url(url: str) -> bool:
    try:
        u = urlparse(url)
        host = (u.hostname or "").lower()
        return u.scheme == "https" and any(host == h or host.endswith("." + h) for h in _ALLOWED_HOSTS)
    except Exception:
        return False


def check_for_update(current_version: str = APP_VERSION) -> dict:
    repo = GITHUB_REPO.strip()
    if not repo or "/" not in repo:
        return {
            "ok": True,
            "configured": False,
            "has_update": False,
            "current_version": current_version,
            "frozen": _is_frozen_exe(),
        }

    api_url = f"https://api.github.com/repos/{repo}/releases/latest"
    try:
        r = requests.get(
            api_url,
            headers={"Accept": "application/vnd.github+json", "User-Agent": "FrostiumClient-Updater"},
            timeout=8,
        )
        if r.status_code == 404:
            return {"ok": True, "configured": True, "has_update": False, "current_version": current_version}
        r.raise_for_status()
        data = r.json()
    except Exception as exc:
        return {"ok": False, "configured": True, "has_update": False, "current_version": current_version, "error": str(exc)}

    latest_tag = str(data.get("tag_name") or "").strip()
    latest_ver = latest_tag.lstrip("vV") or latest_tag
    if not latest_ver or not _is_newer(latest_ver, current_version):
        return {
            "ok": True,
            "configured": True,
            "has_update": False,
            "current_version": current_version,
            "latest_version": latest_ver or current_version,
            "frozen": _is_frozen_exe(),
        }

    assets = data.get("assets") or []
    exe_asset = next(
        (a for a in assets if str(a.get("name") or "").lower() == "frostiumclient.exe"),
        None,
    ) or next(
        (a for a in assets if str(a.get("name") or "").lower().endswith(".exe")),
        None,
    )

    dl_url = str((exe_asset or {}).get("browser_download_url") or "")
    if not dl_url or not _is_safe_url(dl_url):
        return {
            "ok": True,
            "configured": True,
            "has_update": False,
            "current_version": current_version,
            "latest_version": latest_ver,
            "release_url": str(data.get("html_url") or ""),
        }

    return {
        "ok": True,
        "configured": True,
        "has_update": True,
        "current_version": current_version,
        "latest_version": latest_ver,
        "release_notes": str(data.get("body") or "")[:400],
        "release_url": str(data.get("html_url") or ""),
        "download_url": dl_url,
        "asset_size": int((exe_asset or {}).get("size") or 0),
        "frozen": _is_frozen_exe(),
    }


def download_and_apply_update(download_url: str) -> dict:
    if not _is_frozen_exe():
        return {"ok": False, "error": "Автообновление работает только в собранном FrostiumClient.exe"}
    if not _is_safe_url(download_url):
        return {"ok": False, "error": "Недопустимый источник обновления"}

    target_exe = Path(sys.executable).resolve()
    tmp_dir = Path(tempfile.gettempdir()) / "FrostiumUpdate"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    new_exe = tmp_dir / "FrostiumClient_new.exe"
    bat_path = tmp_dir / "apply_update.bat"

    try:
        with requests.get(download_url, stream=True, timeout=60, headers={"User-Agent": "FrostiumClient-Updater"}) as r:
            r.raise_for_status()
            with open(new_exe, "wb") as f:
                for chunk in r.iter_content(chunk_size=65536):
                    if chunk:
                        f.write(chunk)
        if not new_exe.exists() or new_exe.stat().st_size < 100_000:
            return {"ok": False, "error": "Скачанный файл обновления повреждён"}
    except Exception as exc:
        return {"ok": False, "error": f"Ошибка загрузки: {exc}"}

    bat_code = f"""@echo off
ping 127.0.0.1 -n 3 >nul
set /a tries=0
:retry
move /Y "{new_exe}" "{target_exe}" >nul 2>&1
if errorlevel 1 (
    set /a tries+=1
    if %tries% lss 15 (
        ping 127.0.0.1 -n 2 >nul
        goto retry
    )
    exit /b 1
)
start "" "{target_exe}"
del "%~f0" >nul 2>&1
"""
    bat_path.write_text(bat_code, encoding="utf-8")

    creationflags = 0x08000000 if os.name == "nt" else 0
    subprocess.Popen(["cmd", "/c", str(bat_path)], creationflags=creationflags, close_fds=True)
    return {"ok": True, "restarting": True}
