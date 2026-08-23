// Прості контурні картинки для обведення. Кожна фігура малюється
// у нормалізованих координатах (0..1) в межах вписаного квадрата,
// щоб не спотворюватись на будь-якому розмірі полотна.
const PICTURES = (() => {
  function transform(w, h) {
    const s = Math.min(w, h) * 0.88;
    const ox = (w - s) / 2;
    const oy = (h - s) / 2;
    return { s, X: (nx) => ox + nx * s, Y: (ny) => oy + ny * s };
  }

  function begin(ctx, s) {
    ctx.save();
    ctx.strokeStyle = "rgba(140, 140, 155, 0.55)";
    ctx.lineWidth = Math.max(2, s * 0.012);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash([]);
  }

  function path(ctx, X, Y, pts, close) {
    ctx.beginPath();
    pts.forEach(([nx, ny], i) => {
      if (i === 0) ctx.moveTo(X(nx), Y(ny));
      else ctx.lineTo(X(nx), Y(ny));
    });
    if (close) ctx.closePath();
    ctx.stroke();
  }

  function circle(ctx, X, Y, s, ncx, ncy, nr) {
    ctx.beginPath();
    ctx.arc(X(ncx), Y(ncy), nr * s, 0, Math.PI * 2);
    ctx.stroke();
  }

  function star(ctx, w, h) {
    const { s, X, Y } = transform(w, h);
    begin(ctx, s);
    const pts = [];
    const spikes = 5, outer = 0.42, inner = 0.17, cx = 0.5, cy = 0.52;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (Math.PI / spikes) * i - Math.PI / 2;
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    path(ctx, X, Y, pts, true);
    ctx.restore();
  }

  function house(ctx, w, h) {
    const { s, X, Y } = transform(w, h);
    begin(ctx, s);
    path(ctx, X, Y, [[0.22, 0.9], [0.22, 0.5], [0.78, 0.5], [0.78, 0.9]], true);
    path(ctx, X, Y, [[0.14, 0.52], [0.5, 0.15], [0.86, 0.52]], false);
    path(ctx, X, Y, [[0.44, 0.9], [0.44, 0.68], [0.58, 0.68], [0.58, 0.9]], true);
    circle(ctx, X, Y, s, 0.68, 0.62, 0.05);
    ctx.restore();
  }

  function flower(ctx, w, h) {
    const { s, X, Y } = transform(w, h);
    begin(ctx, s);
    const cx = 0.5, cy = 0.38, pr = 0.16, dist = 0.19;
    for (let i = 0; i < 5; i++) {
      const a = (Math.PI * 2 / 5) * i - Math.PI / 2;
      circle(ctx, X, Y, s, cx + Math.cos(a) * dist, cy + Math.sin(a) * dist, pr);
    }
    circle(ctx, X, Y, s, cx, cy, 0.1);
    path(ctx, X, Y, [[cx, cy + 0.12], [cx, 0.88]], false);
    path(ctx, X, Y, [[cx, 0.68], [cx - 0.16, 0.6], [cx, 0.56]], false);
    ctx.restore();
  }

  function cat(ctx, w, h) {
    const { s, X, Y } = transform(w, h);
    begin(ctx, s);
    circle(ctx, X, Y, s, 0.5, 0.55, 0.32);
    path(ctx, X, Y, [[0.24, 0.34], [0.3, 0.08], [0.42, 0.28]], true);
    path(ctx, X, Y, [[0.76, 0.34], [0.7, 0.08], [0.58, 0.28]], true);
    circle(ctx, X, Y, s, 0.38, 0.52, 0.045);
    circle(ctx, X, Y, s, 0.62, 0.52, 0.045);
    path(ctx, X, Y, [[0.47, 0.63], [0.5, 0.67], [0.53, 0.63]], true);
    for (const dy of [-0.03, 0.02, 0.07]) {
      path(ctx, X, Y, [[0.2, 0.6 + dy], [0.4, 0.63 + dy * 0.4]], false);
      path(ctx, X, Y, [[0.8, 0.6 + dy], [0.6, 0.63 + dy * 0.4]], false);
    }
    ctx.restore();
  }

  function fish(ctx, w, h) {
    const { s, X, Y } = transform(w, h);
    begin(ctx, s);
    ctx.beginPath();
    ctx.ellipse(X(0.42), Y(0.5), 0.3 * s, 0.2 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
    path(ctx, X, Y, [[0.66, 0.5], [0.92, 0.32], [0.92, 0.68]], true);
    circle(ctx, X, Y, s, 0.28, 0.44, 0.03);
    path(ctx, X, Y, [[0.3, 0.58], [0.42, 0.62], [0.54, 0.58]], false);
    ctx.restore();
  }

  function heart(ctx, w, h) {
    const { s, X, Y } = transform(w, h);
    begin(ctx, s);
    ctx.beginPath();
    ctx.moveTo(X(0.5), Y(0.85));
    ctx.bezierCurveTo(X(0.1), Y(0.55), X(0.15), Y(0.15), X(0.5), Y(0.35));
    ctx.bezierCurveTo(X(0.85), Y(0.15), X(0.9), Y(0.55), X(0.5), Y(0.85));
    ctx.stroke();
    ctx.restore();
  }

  function sun(ctx, w, h) {
    const { s, X, Y } = transform(w, h);
    begin(ctx, s);
    circle(ctx, X, Y, s, 0.5, 0.5, 0.2);
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 / 8) * i;
      const r1 = 0.24, r2 = 0.38;
      path(ctx, X, Y, [
        [0.5 + Math.cos(a) * r1, 0.5 + Math.sin(a) * r1],
        [0.5 + Math.cos(a) * r2, 0.5 + Math.sin(a) * r2],
      ], false);
    }
    ctx.restore();
  }

  function car(ctx, w, h) {
    const { s, X, Y } = transform(w, h);
    begin(ctx, s);
    path(ctx, X, Y, [[0.1, 0.7], [0.1, 0.55], [0.28, 0.55], [0.38, 0.35], [0.62, 0.35], [0.72, 0.55], [0.9, 0.55], [0.9, 0.7]], true);
    circle(ctx, X, Y, s, 0.28, 0.72, 0.09);
    circle(ctx, X, Y, s, 0.72, 0.72, 0.09);
    ctx.restore();
  }

  function tree(ctx, w, h) {
    const { s, X, Y } = transform(w, h);
    begin(ctx, s);
    path(ctx, X, Y, [[0.43, 0.9], [0.43, 0.62], [0.57, 0.62], [0.57, 0.9]], true);
    circle(ctx, X, Y, s, 0.5, 0.36, 0.28);
    ctx.restore();
  }

  function cloud(ctx, w, h) {
    const { s, X, Y } = transform(w, h);
    begin(ctx, s);
    circle(ctx, X, Y, s, 0.34, 0.58, 0.16);
    circle(ctx, X, Y, s, 0.5, 0.44, 0.2);
    circle(ctx, X, Y, s, 0.68, 0.58, 0.16);
    path(ctx, X, Y, [[0.18, 0.62], [0.18, 0.7], [0.84, 0.7], [0.84, 0.62]], false);
    ctx.restore();
  }

  return {
    house: { label: "Будинок", draw: house },
    star: { label: "Зірка", draw: star },
    flower: { label: "Квітка", draw: flower },
    cat: { label: "Кіт", draw: cat },
    fish: { label: "Рибка", draw: fish },
    heart: { label: "Серце", draw: heart },
    sun: { label: "Сонечко", draw: sun },
    car: { label: "Машинка", draw: car },
    tree: { label: "Дерево", draw: tree },
    cloud: { label: "Хмаринка", draw: cloud },
  };
})();
