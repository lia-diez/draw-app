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
  const colorPicker = document.getElementById("colorPicker");
  const sizeRange = document.getElementById("sizeRange");
  const eraserBtn = document.getElementById("eraserBtn");
  const clearBtn = document.getElementById("clearBtn");
  const pictureBtn = document.getElementById("pictureBtn");
  const pictureGallery = document.getElementById("pictureGallery");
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
  const players = new Map(); // code -> color
  const strokes = []; // history for redraw on resize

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
    if (announce && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "picture", key }));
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
      drawSegment(s.x0, s.y0, s.x1, s.y1, s.color, s.size, s.erase);
    }
  }

  function drawSegment(x0, y0, x1, y1, color, size, erase) {
    ctx.save();
    ctx.globalCompositeOperation = erase ? "destination-out" : "source-over";
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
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
        const a = toPixels(msg.x0, msg.y0);
        const b = toPixels(msg.x1, msg.y1);
        const stroke = { x0: a.x, y0: a.y, x1: b.x, y1: b.y, color: msg.color, size: msg.size, erase: !!msg.erase };
        strokes.push(stroke);
        drawSegment(stroke.x0, stroke.y0, stroke.x1, stroke.y1, stroke.color, stroke.size, stroke.erase);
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
    }
  }

  function sendDraw(nx0, ny0, nx1, ny1, color, size, erase) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "draw", x0: nx0, y0: ny0, x1: nx1, y1: ny1, color, size, erase }));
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
    const a = toPixels(lastX, lastY);
    const b = toPixels(p.x, p.y);
    const stroke = { x0: a.x, y0: a.y, x1: b.x, y1: b.y, color, size, erase: erasing };
    strokes.push(stroke);
    drawSegment(stroke.x0, stroke.y0, stroke.x1, stroke.y1, stroke.color, stroke.size, stroke.erase);
    sendDraw(lastX, lastY, p.x, p.y, color, size, erasing);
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
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "clear" }));
    }
  });

  document.addEventListener("click", (e) => {
    if (!pictureGallery.contains(e.target) && e.target !== pictureBtn) {
      pictureGallery.classList.add("hidden");
    }
  });

  buildGallery();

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
