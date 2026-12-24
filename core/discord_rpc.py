

from __future__ import annotations

import json
import os
import struct
import threading
import time
import uuid
from typing import Optional

OP_HANDSHAKE = 0
OP_FRAME = 1


MAX_IPC_BODY = 1024 * 1024


class DiscordRPC:

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._pipe = None
        self._client_id: str = ""
        self._connected = False
        self._start_ts: int = int(time.time())

    @property
    def connected(self) -> bool:
        return self._connected

    def _open_pipe(self):
        if os.name == "nt":
            for i in range(10):
                pipe_path = rf"\\.\pipe\discord-ipc-{i}"
                try:
                    return open(pipe_path, "r+b", buffering=0)
                except OSError:
                    continue
        else:
            import socket
            base_dirs = [
                os.environ.get("XDG_RUNTIME_DIR"),
                os.environ.get("TMPDIR"),
                "/tmp",
            ]
            for d in base_dirs:
                if not d:
                    continue
                for i in range(10):
                    p = os.path.join(d, f"discord-ipc-{i}")
                    if os.path.exists(p):
                        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
                        try:
                            s.connect(p)
                            return s
                        except OSError:
                            s.close()
        return None

    def _send(self, op: int, payload: dict) -> None:
        data = json.dumps(payload).encode("utf-8")
        packet = struct.pack("<ii", op, len(data)) + data
        if hasattr(self._pipe, "sendall"):
            self._pipe.sendall(packet)
        else:
            self._pipe.write(packet)

    def _recv_once(self) -> Optional[dict]:
        try:
            if hasattr(self._pipe, "recv"):
                header = self._pipe.recv(8)
                if len(header) < 8:
                    return None
                _op, length = struct.unpack("<ii", header)
                if length <= 0 or length > MAX_IPC_BODY:
                    return None
                body = self._pipe.recv(length)
            else:
                header = self._pipe.read(8)
                if not header or len(header) < 8:
                    return None
                _op, length = struct.unpack("<ii", header)
                if length <= 0 or length > MAX_IPC_BODY:
                    return None
                body = self._pipe.read(length)
            return json.loads(body.decode("utf-8", errors="ignore"))
        except Exception:
            return None

    def connect(self, client_id: str) -> tuple[bool, str]:
        clean_id = (client_id or "").strip()
        if not clean_id or not clean_id.isdigit():
            return False, "Введите числовой Discord Application ID (18–19 цифр)."
        with self._lock:
            self._disconnect_unlocked()
            pipe = self._open_pipe()
            if pipe is None:
                return False, "Discord не найден. Убедитесь, что Discord запущен на ПК."
            self._pipe = pipe
            self._client_id = clean_id
            try:
                self._send(OP_HANDSHAKE, {"v": 1, "client_id": clean_id})
                resp = self._recv_once()
                if resp and resp.get("evt") == "ERROR":
                    self._disconnect_unlocked()
                    msg = resp.get("data", {}).get("message", "Неверный Application ID")
                    return False, f"Ошибка Discord: {msg}"
                self._connected = True
                self._start_ts = int(time.time())
                return True, "Discord Rich Presence подключён!"
            except Exception as exc:
                self._disconnect_unlocked()
                return False, f"Не удалось подключиться к Discord: {exc}"

    def _disconnect_unlocked(self) -> None:
        if self._pipe is not None:
            try:
                self._pipe.close()
            except Exception:
                pass
        self._pipe = None
        self._connected = False

    def disconnect(self) -> None:
        with self._lock:
            self._disconnect_unlocked()

    def set_activity(
        self,
        details: str,
        state: str,
        large_image: str = "frostium",
        large_text: str = "FrostiumClient",
        reset_timer: bool = False,
    ) -> bool:
        with self._lock:
            if not self._connected or self._pipe is None:
                return False
            if reset_timer:
                self._start_ts = int(time.time())
            activity = {
                "timestamps": {"start": self._start_ts},
                "assets": {
                    "large_image": large_image,
                    "large_text": large_text[:128],
                },
            }
            if details:
                activity["details"] = details[:128]
            if state:
                activity["state"] = state[:128]
            payload = {
                "cmd": "SET_ACTIVITY",
                "args": {
                    "pid": os.getpid(),
                    "activity": activity,
                },
                "nonce": str(uuid.uuid4()),
            }
            try:
                self._send(OP_FRAME, payload)
                resp = self._recv_once()
                if resp is None or resp.get("evt") == "ERROR":
                    self._disconnect_unlocked()
                    return False
                return True
            except Exception:
                self._disconnect_unlocked()
                return False
