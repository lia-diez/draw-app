(() => {
  const lobby = document.getElementById("lobby");
  const app = document.getElementById("app");
  const roomInput = document.getElementById("roomInput");
  const createBtn = document.getElementById("createBtn");
  const joinBtn = document.getElementById("joinBtn");
  const lobbyError = document.getElementById("lobbyError");

  const roomLabel = document.getElementById("roomLabel");
  const myCode = document.getElementById("myCode");
  const myColorDot = document.getElementById("myColorDot");
  const brushSelect = document.getElementById("brushSelect");
  const colorPicker = document.getElementById("colorPicker");
  const neonSwatches = document.getElementById("neonSwatches");
  const sizeRange = document.getElementById("sizeRange");
  const eraserBtn = document.getElementById("eraserBtn");
  const clearBtn = document.getElementById("clearBtn");
  const pictureBtn = document.getElementById("pictureBtn");
  const pictureGallery = document.getElementById("pictureGallery");
  const bgToggleBtn = document.getElementById("bgToggleBtn");
  const playersList = document.getElementById("playersList");
  const canvasWrap = document.getElementById("canvasWrap");
  const canvas = document.getElementById("board");
  const ctx = canvas.getContext("2d");
  const templateCanvas = document.getElementById("templateCanvas");
  const templateCtx = templateCanvas.getContext("2d");

  let ws = null;
  let myPlayerCode = null;
  let myColor = null;
  let erasing = false;
  let drawing = false;
  let lastX = 0, lastY = 0;
  let currentPicture = null; // key into PICTURES, or null
  let currentBg = "white";
  const players = new Map(); // code -> color
  const strokes = []; // history for redraw on resize

  const NEON_COLORS = [
    "#ffffff", "#000000", "#ff10f0", "#00fff9",
    "#39ff14", "#faff00", "#ff9500", "#bc13fe",
  ];

  function buildSwatches() {
    neonSwatches.innerHTML = "";
    for (const hex of NEON_COLORS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "swatch";
      btn.style.background = hex;
      btn.title = hex;
      btn.addEventListener("click", () => pickColor(hex));
      neonSwatches.appendChild(btn);
    }
  }

  function pickColor(hex) {
    colorPicker.value = hex;
    if (erasing) {
      erasing = false;
      eraserBtn.classList.remove("active");
    }
  }

  function applyBackground(bg) {
    currentBg = bg === "black" ? "black" : "white";
    canvasWrap.style.background = currentBg === "black" ? "#0a0a0a" : "#ffffff";
    bgToggleBtn.textContent = currentBg === "black" ? "☀️ Біле полотно" : "🌑 Чорне полотно";
  }

  bgToggleBtn.addEventListener("click", () => {
    const next = currentBg === "black" ? "white" : "black";
    applyBackground(next);
    send({ type: "background", bg: next });
  });

  function buildGallery() {
    pictureGallery.innerHTML = "";
    const noneItem = document.createElement("div");
    noneItem.className = "gallery-item";
    noneItem.dataset.key = "";
    noneItem.innerHTML = `<canvas width="70" height="70"></canvas><span>Без картинки</span>`;
    pictureGallery.appendChild(noneItem);

    for (const [key, pic] of Object.entries(PICTURES)) {
      const item = document.createElement("div");
      item.className = "gallery-item";
      item.dataset.key = key;
      const thumb = document.createElement("canvas");
      thumb.width = 70;
      thumb.height = 70;
      const label = document.createElement("span");
      label.textContent = pic.label;
      item.appendChild(thumb);
      item.appendChild(label);
      pictureGallery.appendChild(item);
      const tctx = thumb.getContext("2d");
      pic.draw(tctx, 70, 70);
    }

    pictureGallery.addEventListener("click", (e) => {
      const item = e.target.closest(".gallery-item");
      if (!item) return;
      const key = item.dataset.key || null;
      setPicture(key, true);
      pictureGallery.classList.add("hidden");
    });
  }

  function setPicture(key, announce) {
    currentPicture = key;
    for (const el of pictureGallery.querySelectorAll(".gallery-item")) {
      el.classList.toggle("selected", (el.dataset.key || null) === key);
    }
    redrawTemplate();
    if (announce) {
      send({ type: "picture", key });
    }
  }

  pictureBtn.addEventListener("click", () => {
    pictureGallery.classList.toggle("hidden");
  });

  function sizeCanvasEl(el, ctx2d, rect, dpr) {
    el.width = rect.width * dpr;
    el.height = rect.height * dpr;
    el.style.width = rect.width + "px";
    el.style.height = rect.height + "px";
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function resizeCanvas() {
    const rect = canvasWrap.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    sizeCanvasEl(canvas, ctx, rect, dpr);
    sizeCanvasEl(templateCanvas, templateCtx, rect, dpr);
    redrawTemplate();
    redrawStrokes();
  }

  function redrawTemplate() {
    templateCtx.clearRect(0, 0, templateCanvas.width, templateCanvas.height);
    if (currentPicture && PICTURES[currentPicture]) {
      PICTURES[currentPicture].draw(templateCtx, templateCanvas.clientWidth, templateCanvas.clientHeight);
    }
  }

  function redrawStrokes() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of strokes) {
      if (s.kind === "dots") {
        drawDots(s.dots, s.color);
      } else {
        drawLine(s.x0, s.y0, s.x1, s.y1, s.color, s.size, s.erase, s.brush);
      }
    }
  }

  function drawLine(x0, y0, x1, y1, color, size, erase, brush) {
    ctx.save();
    if (erase) {
      ctx.globalCompositeOperation = "destination-out";
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = color;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      if (brush === "marker") {
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = size * 1.8;
      } else if (brush === "pencil") {
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = Math.max(1, size * 0.45);
      } else {
        ctx.lineWidth = size;
      }
    }
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }

  function drawDots(dots, color) {
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = color;
    for (const d of dots) {
      ctx.globalAlpha = d.a;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function makeSprayDots(nx0, ny0, nx1, ny1, size) {
    const rect = canvas.getBoundingClientRect();
    const spread = (size * 1.6) / Math.min(rect.width, rect.height);
    const count = 8 + Math.floor(size / 2);
    const dots = [];
    for (let i = 0; i < count; i++) {
      const t = Math.random();
      const baseNx = nx0 + (nx1 - nx0) * t;
      const baseNy = ny0 + (ny1 - ny0) * t;
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      dots.push({
        nx: baseNx + Math.cos(angle) * r,
        ny: baseNy + Math.sin(angle) * r,
        r: Math.max(0.6, size * 0.1),
        a: 0.35 + Math.random() * 0.35,
      });
    }
    return dots;
  }

  function dotsToPixels(dots) {
    return dots.map((d) => {
      const p = toPixels(d.nx, d.ny);
      return { x: p.x, y: p.y, r: d.r, a: d.a };
    });
  }

  function normPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / rect.width,
      y: (clientY - rect.top) / rect.height,
    };
  }

  function toPixels(nx, ny) {
    const rect = canvas.getBoundingClientRect();
    return { x: nx * rect.width, y: ny * rect.height };
  }

  function updatePlayersUI() {
    playersList.innerHTML = "";
    for (const [code, color] of players.entries()) {
      const chip = document.createElement("span");
      chip.className = "player-chip";
      chip.innerHTML = `<span class="dot" style="background:${color}"></span>${code}${code === myPlayerCode ? " (ви)" : ""}`;
      playersList.appendChild(chip);
    }
  }

  function connect(roomCode) {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    ws = new WebSocket(`${proto}://${location.host}/ws`);

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "join", room: roomCode }));
    };

    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      handleMessage(msg);
    };

    ws.onclose = () => {
      lobbyError.textContent = "З'єднання з сервером втрачено.";
    };

    ws.onerror = () => {
      lobbyError.textContent = "Не вдалося підключитися до сервера.";
    };
  }

  function handleMessage(msg) {
    switch (msg.type) {
      case "joined": {
        myPlayerCode = msg.playerCode;
        myColor = msg.color;
        colorPicker.value = myColor;
        roomLabel.textContent = msg.room;
        myCode.textContent = myPlayerCode;
        myColorDot.style.background = myColor;
        players.clear();
        players.set(myPlayerCode, myColor);
        for (const p of msg.players) players.set(p.code, p.color);
        updatePlayersUI();
        currentPicture = msg.picture || null;
        for (const el of pictureGallery.querySelectorAll(".gallery-item")) {
          el.classList.toggle("selected", (el.dataset.key || null) === currentPicture);
        }
        applyBackground(msg.background || "white");
        lobby.classList.add("hidden");
        app.classList.remove("hidden");
        resizeCanvas();
        break;
      }
      case "player_joined": {
        players.set(msg.playerCode, msg.color);
        updatePlayersUI();
        break;
      }
      case "player_left": {
        players.delete(msg.playerCode);
        updatePlayersUI();
        break;
      }
      case "draw": {
        if (msg.kind === "dots") {
          const pixelDots = dotsToPixels(msg.dots);
          const stroke = { kind: "dots", color: msg.color, dots: pixelDots };
          strokes.push(stroke);
          drawDots(stroke.dots, stroke.color);
        } else {
          const a = toPixels(msg.x0, msg.y0);
          const b = toPixels(msg.x1, msg.y1);
          const stroke = { x0: a.x, y0: a.y, x1: b.x, y1: b.y, color: msg.color, size: msg.size, erase: !!msg.erase, brush: msg.brush };
          strokes.push(stroke);
          drawLine(stroke.x0, stroke.y0, stroke.x1, stroke.y1, stroke.color, stroke.size, stroke.erase, stroke.brush);
        }
        break;
      }
      case "clear": {
        strokes.length = 0;
        redrawStrokes();
        break;
      }
      case "picture": {
        currentPicture = msg.key || null;
        for (const el of pictureGallery.querySelectorAll(".gallery-item")) {
          el.classList.toggle("selected", (el.dataset.key || null) === currentPicture);
        }
        redrawTemplate();
        break;
      }
      case "background": {
        applyBackground(msg.bg);
        break;
      }
    }
  }

  function send(obj) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
    }
  }

  function startDraw(clientX, clientY) {
    drawing = true;
    const p = normPoint(clientX, clientY);
    lastX = p.x;
    lastY = p.y;
  }

  function moveDraw(clientX, clientY) {
    if (!drawing) return;
    const p = normPoint(clientX, clientY);
    const color = colorPicker.value;
    const size = erasing ? Math.max(10, Number(sizeRange.value) * 2) : Number(sizeRange.value);
    const brush = brushSelect.value;

    if (!erasing && brush === "spray") {
      const dots = makeSprayDots(lastX, lastY, p.x, p.y, size);
      const stroke = { kind: "dots", color, dots: dotsToPixels(dots) };
      strokes.push(stroke);
      drawDots(stroke.dots, stroke.color);
      send({ type: "draw", kind: "dots", color, dots });
    } else {
      const a = toPixels(lastX, lastY);
      const b = toPixels(p.x, p.y);
      const stroke = { x0: a.x, y0: a.y, x1: b.x, y1: b.y, color, size, erase: erasing, brush };
      strokes.push(stroke);
      drawLine(stroke.x0, stroke.y0, stroke.x1, stroke.y1, stroke.color, stroke.size, stroke.erase, stroke.brush);
      send({ type: "draw", x0: lastX, y0: lastY, x1: p.x, y1: p.y, color, size, erase: erasing, brush });
    }
    lastX = p.x;
    lastY = p.y;
  }

  function endDraw() {
    drawing = false;
  }

  canvas.addEventListener("mousedown", (e) => startDraw(e.clientX, e.clientY));
  canvas.addEventListener("mousemove", (e) => moveDraw(e.clientX, e.clientY));
  window.addEventListener("mouseup", endDraw);

  canvas.addEventListener("touchstart", (e) => {
    e.preventDefault();
    const t = e.touches[0];
    startDraw(t.clientX, t.clientY);
  }, { passive: false });
  canvas.addEventListener("touchmove", (e) => {
    e.preventDefault();
    const t = e.touches[0];
    moveDraw(t.clientX, t.clientY);
  }, { passive: false });
  canvas.addEventListener("touchend", endDraw);

  eraserBtn.addEventListener("click", () => {
    erasing = !erasing;
    eraserBtn.classList.toggle("active", erasing);
  });

  clearBtn.addEventListener("click", () => {
    if (!confirm("Очистити полотно для всіх учасників кімнати?")) return;
    strokes.length = 0;
    redrawStrokes();
    send({ type: "clear" });
  });

  document.addEventListener("click", (e) => {
    if (!pictureGallery.contains(e.target) && e.target !== pictureBtn) {
      pictureGallery.classList.add("hidden");
    }
  });

  buildGallery();
  buildSwatches();

  colorPicker.addEventListener("input", () => {
    if (erasing) {
      erasing = false;
      eraserBtn.classList.remove("active");
    }
  });

  window.addEventListener("resize", () => {
    if (!app.classList.contains("hidden")) resizeCanvas();
  });

  function randomRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let s = "";
    for (let i = 0; i < 5; i++) s += chars[Math.floor(Math.random() * chars.length)];
    return s;
  }

  createBtn.addEventListener("click", () => {
    const code = randomRoomCode();
    roomInput.value = code;
    lobbyError.textContent = "";
    connect(code);
  });

  joinBtn.addEventListener("click", () => {
    const code = roomInput.value.trim().toUpperCase();
    if (!code) {
      lobbyError.textContent = "Введіть код кімнати.";
      return;
    }
    lobbyError.textContent = "";
    connect(code);
  });
})();
