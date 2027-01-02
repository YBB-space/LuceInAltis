// 지원 완료 화면의 밤하늘입니다. 로켓이 떠오를 때 별이 빠르게 흐르다가 곧 느려집니다.
window.altisStars = (canvas) => {
  const g = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let stars = [];
  let W = 0;
  let H = 0;
  let begin = 0;
  let last = 0;

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = W * ratio;
    canvas.height = H * ratio;
    g.scale(ratio, ratio);
    g.lineCap = "round";
    g.strokeStyle = "#f0efea";
    stars = Array.from({ length: Math.round(Math.min(220, W * H / 5200)) }, () => {
      const depth = Math.random() ** 2.2;
      return { x: Math.random() * W, y: Math.random() * H, depth, size: 0.7 + depth * 1.3, light: 0.18 + depth * 0.6, phase: Math.random() * 6.3 };
    });
    if (still) draw(0, 0, 0);
  }

  function draw(speed, dt, t) {
    g.clearRect(0, 0, W, H);
    for (const star of stars) {
      const v = speed * (0.25 + star.depth);
      const tail = Math.min(70, v * 0.05);
      star.y += v * dt;
      if (star.y - tail > H) { star.y = -2; star.x = Math.random() * W; }
      g.globalAlpha = star.light * (0.8 + 0.2 * Math.sin(t * 1.4 + star.phase));
      g.lineWidth = star.size;
      g.beginPath();
      g.moveTo(star.x, star.y - tail);
      g.lineTo(star.x, star.y + 0.01);
      g.stroke();
    }
  }

  function frame(now) {
    begin ||= now;
    const t = (now - begin) / 1000;
    const boost = t / 0.55 * Math.exp(1 - t / 0.55);
    draw(7 + 620 * boost, Math.min(t - last, 0.05), t);
    last = t;
    requestAnimationFrame(frame);
  }

  resize();
  new ResizeObserver(() => { if (canvas.clientWidth !== W || canvas.clientHeight !== H) resize(); }).observe(canvas);
  if (!still) requestAnimationFrame(frame);
};

// 완료 화면에서 올라가는 로켓입니다. PIONEER-I 조립 모델을 미리 렌더링한 사진 48장을 넘겨 천천히 도는 모습을 그리고, 불꽃 16장을 반복합니다.
window.altisRocket = (() => {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FLIGHT = 2900;
  let images;

  // 지원서를 쓰는 동안 미리 받아 둡니다.
  function load() {
    if (still) return;
    images ||= Promise.all(["rocket", "plume"].map(async (name) => {
      const image = new Image();
      image.src = `assets/images/join-${name}.webp?v=1`;
      await image.decode();
      return image;
    }));
    images.catch(() => {});
  }

  async function fly(canvas) {
    if (still) return;
    load();
    // 그림을 못 받으면 로켓 없이 감사 인사만 보여 줍니다.
    const loaded = await Promise.race([images.catch(() => null), new Promise((done) => setTimeout(done, 1200))]);
    if (!loaded) return;
    const [rocket, plume] = loaded;
    const g = canvas.getContext("2d");
    const scale = canvas.clientWidth * Math.min(devicePixelRatio || 1, 2) / 540;
    canvas.width = 540 * scale;
    canvas.height = 1960 * scale;
    g.setTransform(scale, 0, 0, scale, 270 * scale, 0);
    const cell = (image, index, columns, rows, y) => {
      const w = image.width / columns;
      const h = image.height / rows;
      g.drawImage(image, index % columns * w, Math.floor(index / columns) * h, w, h, -120, y, 240, 1000);
    };

    function frame(now) {
      const t = now - begin;
      if (t > FLIGHT) return;
      const flicker = 0.9 + 0.1 * Math.sin(t / 23) * Math.sin(t / 61);
      g.clearRect(-270, 0, 540, 1960);
      g.globalCompositeOperation = "source-over";
      const glow = g.createRadialGradient(0, 1000, 0, 0, 1000, 265);
      for (const [stop, light] of [[0, 0.4], [0.25, 0.17], [0.55, 0.05], [1, 0]]) glow.addColorStop(stop, `rgba(255, 150, 70, ${light * flicker})`);
      g.fillStyle = glow;
      g.fillRect(-270, 735, 540, 530);
      cell(rocket, Math.min(47, Math.floor(t / FLIGHT * 48)), 12, 4, 0);
      g.globalCompositeOperation = "lighter";
      cell(plume, Math.floor(t / 38) % 16, 8, 2, 958);
      requestAnimationFrame(frame);
    }
    const begin = performance.now();
    canvas.classList.add("go");
    requestAnimationFrame(frame);
  }

  return { load, fly };
})();
