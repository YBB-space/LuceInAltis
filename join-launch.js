// 지원서를 낸 뒤 보여 주는 발사 장면입니다. canvas에 실제 기체 렌더링과 불꽃, 연기를 그립니다.
window.altisLaunch = (() => {
  const rocket = new Image();
  const IGNITION = 0.55;
  const END = 6.5;
  const random = (from, to) => from + Math.random() * (to - from);

  function sprite(size, draw) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    draw(canvas.getContext("2d"), size);
    return canvas;
  }

  function glow(stops) {
    return sprite(256, (g, s) => {
      const fill = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
      for (const [at, color] of stops) fill.addColorStop(at, color);
      g.fillStyle = fill;
      g.fillRect(0, 0, s, s);
      // 어두운 배경에서 빛 번짐이 띠처럼 끊겨 보이지 않게 잡음을 조금 섞습니다.
      const pixels = g.getImageData(0, 0, s, s);
      for (let i = 3; i < pixels.data.length; i += 4) if (pixels.data[i]) pixels.data[i] += random(-5, 5);
      g.putImageData(pixels, 0, 0);
    });
  }

  // 작은 덩어리를 겹쳐 가장자리가 고르지 않은 연기 한 뭉치를 만듭니다.
  function puff(rgb) {
    return sprite(160, (g, s) => {
      for (let i = 0; i < 22; i++) {
        const angle = random(0, Math.PI * 2);
        const reach = Math.sqrt(Math.random()) * s * 0.3;
        const r = random(s * 0.06, s * 0.19);
        const x = s / 2 + Math.cos(angle) * reach;
        const y = s / 2 + Math.sin(angle) * reach;
        const shade = random(0.72, 1) * (1 - (y / s - 0.5) * 0.5);
        const color = rgb.map((v) => Math.min(255, Math.round(v * shade))).join(",");
        const fill = g.createRadialGradient(x, y, 0, x, y, r);
        fill.addColorStop(0, `rgba(${color},.34)`);
        fill.addColorStop(1, `rgba(${color},0)`);
        g.fillStyle = fill;
        g.fillRect(0, 0, s, s);
      }
    });
  }

  function load() {
    rocket.src ||= "assets/images/join-rocket.webp";
    return rocket.decode().catch(() => {});
  }

  function play(canvas) {
    if (!rocket.naturalWidth || matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    const g = canvas.getContext("2d");
    const ratio = Math.min(devicePixelRatio || 1, 1.5);
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    canvas.width = W * ratio;
    canvas.height = H * ratio;
    g.scale(ratio, ratio);

    const gray = [58, 84, 112, 150, 186].map((v) => puff([v, v + 2, v + 4]));
    const warm = [0, 1, 2].map(() => puff([255, 170, 112]));
    const light = glow([[0, "rgba(255,190,130,.9)"], [0.22, "rgba(240,130,70,.3)"], [0.5, "rgba(236,132,80,.1)"], [0.75, "rgba(234,136,92,.03)"], [1, "rgba(233,138,99,0)"]]);
    const core = glow([[0, "rgba(255,255,245,1)"], [0.35, "rgba(255,226,170,.75)"], [1, "rgba(255,150,70,0)"]]);
    const length = Math.min(H * 0.5, 470);
    const width = length * rocket.naturalWidth / rocket.naturalHeight;
    const X = W / 2;
    const ground = H * 0.9;
    const unit = length / 470;
    const smoke = [];
    let trail = ground;
    let pending = 0;
    let last = 0;
    let begin = 0;

    const add = (x, y, vx, vy, size, grow, life, alpha) => smoke.push({
      x, y, vx, vy, size, grow, life, alpha, age: 0, angle: random(0, 6.28), spin: random(-0.5, 0.5),
      gray: gray[Math.floor(Math.random() * 5)], warm: warm[Math.floor(Math.random() * 3)],
    });

    function frame(now) {
      begin ||= now;
      const t = (now - begin) / 1000;
      const dt = Math.min(t - last, 0.05);
      last = t;
      const flight = Math.max(0, t - IGNITION);
      const nozzle = ground - H * (0.1 * flight + 0.62 * flight * flight);
      const power = Math.min(1, t / 0.4);
      const flying = nozzle > -H * 0.35;

      // 바닥에 부딪힌 연기는 좌우로 낮게 퍼집니다. 화면 주사율과 상관없이 초당 220개를 만듭니다.
      if (nozzle > ground - H * 0.5) {
        for (pending += 220 * dt * power; pending >= 1; pending--) {
          const side = Math.random() < 0.5 ? -1 : 1;
          const reach = Math.random() ** 1.6;
          const size = random(14, 44) * unit;
          add(X + side * random(0, 24) * unit, ground - size * 0.3, side * (60 + reach * 900) * unit * (0.4 + power * 0.6), random(-46, -4) * unit * (1.2 - reach), size, random(36, 104) * unit, random(1.6, 4.6), random(0.1, 0.3));
        }
      }
      for (; trail > nozzle + 40 * unit && flying; trail -= 5 * unit) {
        add(X + random(-7, 7) * unit, trail, random(-26, 26) * unit, random(10, 90) * unit, random(10, 26) * unit, random(18, 62) * unit, random(1.2, 3.4), random(0.2, 0.55));
      }

      g.clearRect(0, 0, W, H);
      if (flying) {
        const r = length * (1.5 + Math.random() * 0.06) * power;
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.42;
        g.drawImage(light, X - r, nozzle - r * 0.8, r * 2, r * 2);
        g.globalCompositeOperation = "source-over";
      }
      for (let i = smoke.length - 1; i >= 0; i--) {
        const p = smoke[i];
        p.age += dt;
        if (p.age >= p.life) { smoke.splice(i, 1); continue; }
        const slow = Math.exp(-1.5 * dt);
        p.vx *= slow;
        p.vy *= slow;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.size += p.grow * dt * (1 - p.age / p.life * 0.6);
        p.angle += p.spin * dt;
        const fade = Math.min(1, p.age / 0.12) * (1 - p.age / p.life) ** 1.4;
        const heat = flying ? Math.max(0, 1 - Math.hypot(p.x - X, p.y - nozzle) / (length * 0.75)) : 0;
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.angle);
        g.globalAlpha = p.alpha * fade * (1 - heat * 0.6);
        g.drawImage(p.gray, -p.size, -p.size, p.size * 2, p.size * 2);
        if (heat > 0.02) {
          g.globalAlpha = p.alpha * fade * heat;
          g.drawImage(p.warm, -p.size, -p.size, p.size * 2, p.size * 2);
        }
        g.restore();
      }
      if (flying) {
        const flame = length * (0.34 + Math.min(0.3, flight * 0.28)) * power;
        g.globalCompositeOperation = "lighter";
        for (let i = 0; i < 16; i++) {
          const along = i / 15;
          const w = width * (0.34 - along * 0.2) * random(0.88, 1.12);
          const h = flame * 0.2;
          g.globalAlpha = (1 - along) ** 1.1 * 0.8;
          g.drawImage(along < 0.55 ? core : light, X - w, nozzle + along * flame - h * 0.45, w * 2, h * 1.6);
        }
        g.globalCompositeOperation = "source-over";
        g.globalAlpha = 1;
        g.drawImage(rocket, X - width / 2, nozzle - length, width, length);
      }
      g.globalAlpha = 1;
      if (t < END) requestAnimationFrame(frame);
      else g.clearRect(0, 0, W, H);
    }
    requestAnimationFrame(frame);
    return true;
  }

  return { load, play };
})();
