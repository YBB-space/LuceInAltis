// 올린 로고를 사이트와 메일에 바로 쓸 수 있는 PNG 두 장으로 바꿉니다.
// 단색 배경은 지우고, 둘레의 빈 곳을 잘라 내고, 크기를 줄입니다.
window.altisLogo = (() => {
  const canvasOf = (width, height) => Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) });
  const base64 = (canvas) => canvas.toDataURL("image/png").split(",")[1];

  async function open(file) {
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) throw new Error("PNG, JPG, WebP, SVG 파일만 올릴 수 있어요.");
    if (file.size > 15 * 1024 * 1024) throw new Error("15MB보다 작은 파일을 올려 주세요.");
    const image = new Image();
    image.src = URL.createObjectURL(file);
    try {
      await image.decode();
    } catch {
      throw new Error("이미지를 열지 못했어요. 다른 파일로 다시 해 주세요.");
    } finally {
      URL.revokeObjectURL(image.src);
    }
    // SVG는 작게 적힌 크기 그대로 그리면 흐려지므로 키워서 그립니다.
    const [width, height] = [image.naturalWidth || 1000, image.naturalHeight || 1000];
    const scale = (file.type === "image/svg+xml" ? 1600 : Math.min(1600, Math.max(width, height))) / Math.max(width, height);
    const canvas = canvasOf(width * scale, height * scale);
    canvas.getContext("2d", { willReadFrequently: true }).drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  // 투명한 곳이 없고 네 귀퉁이 색이 같으면 그 색을 배경으로 보고 지웁니다.
  function removeBackground({ data, width, height }) {
    let clear = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] < 250) clear++;
    if (clear > width * height * 0.01) return;
    const corners = [0, width - 1, (height - 1) * width, height * width - 1].map((p) => data.slice(p * 4, p * 4 + 3));
    const base = corners[0];
    if (corners.some((c) => c.some((v, k) => Math.abs(v - base[k]) > 14))) return;
    for (let i = 0; i < data.length; i += 4) {
      const distance = Math.max(Math.abs(data[i] - base[0]), Math.abs(data[i + 1] - base[1]), Math.abs(data[i + 2] - base[2]));
      const alpha = Math.min(1, Math.max(0, (distance - 14) / 70));
      // 가장자리에 섞인 배경색을 빼서 어두운 화면에서 테두리가 남지 않게 합니다.
      for (let k = 0; k < 3; k++) data[i + k] = alpha ? (data[i + k] - (1 - alpha) * base[k]) / alpha : 0;
      data[i + 3] = alpha * 255;
    }
  }

  function trim(canvas) {
    const g = canvas.getContext("2d");
    const pixels = g.getImageData(0, 0, canvas.width, canvas.height);
    removeBackground(pixels);
    g.putImageData(pixels, 0, 0);
    let [left, top, right, bottom, filled] = [canvas.width, canvas.height, -1, -1, 0];
    for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
      if (pixels.data[(y * canvas.width + x) * 4 + 3] < 20) continue;
      filled++;
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    const [width, height] = [right - left + 1, bottom - top + 1];
    // 사이트는 로고를 흰색 한 가지로 보여 주므로, 꽉 찬 사각형은 흰 네모로만 보입니다.
    if (!filled) throw new Error("로고가 보이지 않아요. 다른 파일을 올려 주세요.");
    if (filled > width * height * 0.97) throw new Error("배경을 지우지 못했어요. 배경이 투명한 PNG나 SVG를 올려 주세요.");
    if (width / height > 12 || height / width > 4) throw new Error("로고가 너무 길쭉해요. 다른 모양의 로고를 올려 주세요.");
    const scale = Math.min(1, Math.sqrt(150000 / (width * height)));
    const result = canvasOf(width * scale, height * scale);
    const r = result.getContext("2d");
    r.imageSmoothingQuality = "high";
    r.drawImage(canvas, left, top, width, height, 0, 0, result.width, result.height);
    return result;
  }

  // 메일용: 184×84 칸(2배 크기)의 어두운 배경 가운데에 흰색 로고를 놓습니다.
  function mailTile(logo) {
    const ratio = logo.width / logo.height;
    const width = 2 * Math.min(Math.sqrt(5200 * ratio), 150, 58 * ratio);
    const white = canvasOf(logo.width, logo.height);
    const w = white.getContext("2d");
    w.drawImage(logo, 0, 0);
    w.globalCompositeOperation = "source-in";
    w.fillStyle = "#f0efea";
    w.fillRect(0, 0, white.width, white.height);
    const tile = canvasOf(368, 168);
    const t = tile.getContext("2d");
    t.fillStyle = "#0b0d0d";
    t.fillRect(0, 0, 368, 168);
    t.imageSmoothingQuality = "high";
    t.drawImage(white, 184 - width / 2, 84 - width / ratio / 2, width, width / ratio);
    return tile;
  }

  return async (file) => {
    const logo = trim(await open(file));
    return { logo: base64(logo), mail_logo: base64(mailTile(logo)), preview: logo.toDataURL("image/png") };
  };
})();
