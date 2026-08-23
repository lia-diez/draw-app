"""
Сервер для спільного малювання в реальному часі.
Використовує лише стандартну бібліотеку Python — нічого встановлювати не потрібно.

Локальний запуск (LAN, без інтернету):
    python server.py
    Відкрити http://localhost:8000, інші гравці в тій самій мережі —
    http://<IP-адреса-цього-ПК>:8000

Хмарний запуск (напр. Render.com): платформа передає порт через
змінну середовища PORT — сервер підхоплює її автоматично.
"""

import base64
import hashlib
import json
import os
import random
import socket
import string
import struct
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(os.environ.get("PORT", 8000))
WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")

COLORS = [
    "#e6194b", "#3cb44b", "#4363d8", "#f58231",
    "#911eb4", "#42d4f4", "#f032e6", "#bfef45",
    "#fabed4", "#469990", "#9A6324", "#000075",
]

rooms = {}            # room_code -> { player_code: Player }
room_pictures = {}    # room_code -> picture key or None
room_backgrounds = {}  # room_code -> "white" or "black"
rooms_lock = threading.Lock()
used_player_codes = set()
codes_lock = threading.Lock()


def gen_code(chars=string.ascii_uppercase + string.digits, length=4):
    return "".join(random.choice(chars) for _ in range(length))


def gen_unique_player_code():
    with codes_lock:
        while True:
            code = gen_code()
            if code not in used_player_codes:
                used_player_codes.add(code)
                return code


def get_local_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))
        return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"
    finally:
        s.close()


class Player:
    def __init__(self, code, color, conn):
        self.code = code
        self.color = color
        self.conn = conn
        self.write_lock = threading.Lock()

    def send(self, obj):
        try:
            frame = encode_frame(json.dumps(obj))
            with self.write_lock:
                self.conn.sendall(frame)
        except OSError:
            pass


def encode_frame(text):
    payload = text.encode("utf-8")
    length = len(payload)
    header = bytearray()
    header.append(0x81)  # FIN + text opcode
    if length <= 125:
        header.append(length)
    elif length <= 65535:
        header.append(126)
        header += struct.pack(">H", length)
    else:
        header.append(127)
        header += struct.pack(">Q", length)
    return bytes(header) + payload


def read_exact(rfile, n):
    data = rfile.read(n)
    if data is None or len(data) < n:
        return None
    return data


def decode_frame(rfile):
    head = read_exact(rfile, 2)
    if not head:
        return None, None
    b1, b2 = head
    opcode = b1 & 0x0F
    masked = b2 & 0x80
    length = b2 & 0x7F
    if length == 126:
        ext = read_exact(rfile, 2)
        if ext is None:
            return None, None
        length = struct.unpack(">H", ext)[0]
    elif length == 127:
        ext = read_exact(rfile, 8)
        if ext is None:
            return None, None
        length = struct.unpack(">Q", ext)[0]
    mask_key = read_exact(rfile, 4) if masked else None
    payload = read_exact(rfile, length) if length else b""
    if payload is None:
        return None, None
    if masked and mask_key:
        payload = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload))
    return opcode, payload


def broadcast(room_code, obj, exclude=None):
    with rooms_lock:
        players = list(rooms.get(room_code, {}).values())
    for p in players:
        if exclude is not None and p.code == exclude:
            continue
        p.send(obj)


def room_player_list(room_code):
    with rooms_lock:
        return [{"code": p.code, "color": p.color} for p in rooms.get(room_code, {}).values()]


def remove_player(room_code, player_code):
    with rooms_lock:
        room = rooms.get(room_code)
        if room and player_code in room:
            del room[player_code]
            if not room:
                del rooms[room_code]
                room_pictures.pop(room_code, None)
                room_backgrounds.pop(room_code, None)
    with codes_lock:
        used_player_codes.discard(player_code)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        pass

    def do_GET(self):
        if self.headers.get("Upgrade", "").lower() == "websocket" and self.path == "/ws":
            self.handle_ws()
            return
        self.serve_static()

    def serve_static(self):
        path = self.path.split("?")[0]
        if path == "/":
            path = "/index.html"
        safe_name = os.path.basename(path)
        file_path = os.path.join(STATIC_DIR, safe_name)
        if not os.path.isfile(file_path):
            self.send_error(404, "Not found")
            return
        ctype = "text/html; charset=utf-8"
        if safe_name.endswith(".js"):
            ctype = "application/javascript; charset=utf-8"
        elif safe_name.endswith(".css"):
            ctype = "text/css; charset=utf-8"
        with open(file_path, "rb") as f:
            body = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def handle_ws(self):
        key = self.headers.get("Sec-WebSocket-Key")
        if not key:
            self.send_error(400)
            return
        accept = base64.b64encode(hashlib.sha1((key + WS_MAGIC).encode()).digest()).decode()
        response = (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
        )
        self.connection.sendall(response.encode("utf-8"))

        player = None
        room_code = None
        try:
            while True:
                opcode, payload = decode_frame(self.rfile)
                if opcode is None:
                    break
                if opcode == 0x8:  # close
                    break
                if opcode == 0x9:  # ping
                    self.connection.sendall(bytes([0x8A, 0]))
                    continue
                if opcode != 0x1:
                    continue
                try:
                    msg = json.loads(payload.decode("utf-8"))
                except ValueError:
                    continue

                mtype = msg.get("type")

                if mtype == "join":
                    room_code = (msg.get("room") or "").strip().upper()[:8] or gen_code(length=5)
                    existing = room_player_list(room_code)
                    color = COLORS[len(existing) % len(COLORS)]
                    player_code = gen_unique_player_code()
                    player = Player(player_code, color, self.connection)
                    with rooms_lock:
                        rooms.setdefault(room_code, {})[player_code] = player
                    player.send({
                        "type": "joined",
                        "room": room_code,
                        "playerCode": player_code,
                        "color": color,
                        "players": existing,
                        "picture": room_pictures.get(room_code),
                        "background": room_backgrounds.get(room_code, "white"),
                    })
                    broadcast(room_code, {
                        "type": "player_joined",
                        "playerCode": player_code,
                        "color": color,
                    }, exclude=player_code)

                elif mtype == "draw" and player and room_code:
                    msg["playerCode"] = player.code
                    broadcast(room_code, msg, exclude=player.code)

                elif mtype == "clear" and player and room_code:
                    broadcast(room_code, {"type": "clear", "playerCode": player.code}, exclude=player.code)

                elif mtype == "picture" and player and room_code:
                    key = msg.get("key")
                    key = str(key)[:32] if key else None
                    room_pictures[room_code] = key
                    broadcast(room_code, {"type": "picture", "key": key, "playerCode": player.code}, exclude=player.code)

                elif mtype == "background" and player and room_code:
                    bg = msg.get("bg") if msg.get("bg") in ("white", "black") else "white"
                    room_backgrounds[room_code] = bg
                    broadcast(room_code, {"type": "background", "bg": bg, "playerCode": player.code}, exclude=player.code)

        except (ConnectionResetError, ConnectionAbortedError, OSError):
            pass
        finally:
            if player and room_code:
                remove_player(room_code, player.code)
                broadcast(room_code, {"type": "player_left", "playerCode": player.code})


def main():
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print("=" * 60)
    if "PORT" in os.environ:
        print(f"Сервер для спільного малювання запущено на порту {PORT} (хмара)")
    else:
        ip = get_local_ip()
        print("Сервер для спільного малювання запущено (офлайн, локальна мережа)")
        print(f"  На цьому комп'ютері:   http://localhost:{PORT}")
        print(f"  Для інших у Wi-Fi/LAN: http://{ip}:{PORT}")
    print("Натисніть Ctrl+C, щоб зупинити сервер.")
    print("=" * 60)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
