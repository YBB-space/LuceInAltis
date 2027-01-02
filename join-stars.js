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
