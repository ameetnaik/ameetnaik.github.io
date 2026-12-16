(async () => {
  const data = await portfolioReady;
  if (!data) return;
  const { heading, body } = data.hero.reveal;
  const hero = document.querySelector(".hero");
  const canvas = hero.querySelector(".ink");
  const ring = hero.querySelector(".cursor-ring");
  const title = hero.querySelector(".title");
  const firstLine = hero.querySelector(".title-line-one");
  const secondLine = hero.querySelector(".title-line-two");
  const tagline = hero.querySelector(".tagline");
  const action = hero.querySelector(".hero-action");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const portraitMode = matchMedia("(width < 820px) and (height >= 520px), (aspect-ratio < 20/21)");
  const revealCanvas = document.createElement("canvas");
  const revealContext = revealCanvas.getContext("2d");
  const frameWidth = 1440;
  const frameHeight = 968;
  const maximumPoints = 1400;
  const pointSpacing = 16;
  const points = [];
  const pointData = new Float32Array(maximumPoints * 3);
  const introAnimations = [];
  let scene;
  let renderer;
  let blobImage;
  let nextFrame = 0;
  let introStart;
  let previousPoint;
  let carriedDistance = 0;

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const ease = (time, tau, duration) =>
    (1 - Math.exp(-clamp(time, 0, duration) / tau)) / (1 - Math.exp(-duration / tau));

  function drawReveal(width, height, dpr, paragraph) {
    revealCanvas.width = Math.round(width * dpr);
    revealCanvas.height = Math.round(height * dpr);
    const ctx = revealContext;
    ctx.scale(dpr, dpr);
    ctx.fillStyle = "white";

    const bounds = hero.getBoundingClientRect();
    const first = firstLine.getBoundingClientRect();
    const last = secondLine.hidden ? first : secondLine.getBoundingClientRect();
    let fontSize = first.height * 0.56;
    ctx.font = `500 ${fontSize}px Rubik, sans-serif`;
    if (portraitMode.matches && heading.length) {
      const widest = Math.max(1, ...heading.map(line => ctx.measureText(line).width));
      fontSize *= Math.min(1.25, (width - 44) / widest);
      ctx.font = `500 ${fontSize}px Rubik, sans-serif`;
    }
    const center = first.top - bounds.top + 0.32 * (last.bottom - first.top);
    const startX = first.left - bounds.left + first.height * 0.02;
    ctx.textBaseline = "middle";
    heading.forEach((line, index) => {
      const offset = (index - (heading.length - 1) / 2) * 1.12 * fontSize;
      ctx.fillText(line, startX, center + offset);
    });

    ctx.font = paragraph.font;
    ctx.textBaseline = "top";
    paragraph.lines.forEach((line, index) => {
      ctx.fillText(line, paragraph.x, paragraph.y + index * paragraph.lineHeight);
    });
  }

  function layoutParagraph(scale, minimumActionTop, gap) {
    const bounds = hero.getBoundingClientRect();
    const tag = tagline.getBoundingClientRect();
    const fontSize = parseFloat(getComputedStyle(tagline).fontSize) * 1.04 * scale;
    const font = `500 ${fontSize}px Rubik, sans-serif`;
    revealContext.font = font;
    const lines = portraitMode.matches ? wrapText(revealContext, body.join(" "), tag.width) : body;
    const lineHeight = fontSize * 1.5;
    const textHeight = lineHeight * lines.length;
    const tagTop = tag.top - bounds.top;
    const textBottom = Math.max(tag.bottom - bounds.top, tagTop + textHeight);
    const lastActionTop = bounds.height - action.getBoundingClientRect().height - gap;
    const actionTop = Math.min(Math.max(minimumActionTop, textBottom + gap), lastActionTop);
    hero.style.setProperty("--action-top", actionTop + "px");

    // On short screens, lift the reveal copy if the link is already near the bottom.
    const y = Math.min(tagTop, actionTop - gap - textHeight);
    return { font, lines, lineHeight, x: tag.left - bounds.left, y };
  }

  function wrapText(ctx, text, width) {
    const lines = [];
    let line = "";
    for (const word of text.split(" ")) {
      const next = line ? line + " " + word : word;
      if (line && ctx.measureText(next).width > width) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function layout() {
    const width = hero.clientWidth;
    const height = hero.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let scale;
    let x;
    let y;
    let copyY;
    let navScale;
    let top;
    let paragraph;
    if (portraitMode.matches) {
      navScale = clamp(width / 760, 0.62, 1);
      const topScale = Math.min(0.75, width * 0.6 / 411);
      const bounds = hero.getBoundingClientRect();
      // Tighten the gap above the heading on short phones so the next section stays reachable.
      hero.style.setProperty("--copy-top", Math.min(222 * topScale + 14, height * 0.23) + "px");
      paragraph = layoutParagraph(1, 0, Math.min(width * 0.04, 20));
      const actionBottom = action.getBoundingClientRect().bottom - bounds.top;
      const available = Math.max(height * 0.25, height - actionBottom - 8);
      scale = Math.min(available / 885, width * 2.2 / frameWidth);
      x = clamp(width / 2 - 864 * scale, Math.min(0, width - frameWidth * scale), 0);
      y = height - frameHeight * scale;
      copyY = y;
      top = [0, 0, topScale * dpr];
    } else {
      // Limit the crop on narrow landscape screens so the headline starts inside the viewport.
      scale = Math.min(Math.max(width / frameWidth * 0.88, height / frameHeight), width / 1360, height / 670);
      x = (width - frameWidth * scale) / 2;
      const extraHeight = height - frameHeight * scale;
      copyY = extraHeight * 0.3;
      y = Math.max(copyY, extraHeight);
      navScale = Math.max(0.62, scale);
      top = [x * dpr, Math.min(0, y) * dpr, scale * dpr];
    }

    hero.style.setProperty("--s", scale);
    hero.style.setProperty("--ox", x + "px");
    hero.style.setProperty("--oy", y + "px");
    hero.style.setProperty("--copy-y", copyY + "px");
    hero.style.setProperty("--n", navScale);
    hero.style.setProperty("--ring-size", Math.max(46, 70 * scale) + "px");
    if (!paragraph) paragraph = layoutParagraph(scale, copyY + 601 * scale, 12 * scale);
    scene = { x, y, scale, dpr, top, transform: [x * dpr, y * dpr, scale * dpr] };
    resetStroke();
    points.length = 0;
    if (renderer) {
      drawReveal(width, height, dpr, paragraph);
      renderer.resize(revealCanvas.width, revealCanvas.height, revealCanvas);
      draw(performance.now());
    }
  }

  function resetStroke() {
    previousPoint = undefined;
    carriedDistance = 0;
    ring.classList.remove("is-visible");
  }

  function paint(event) {
    if (!renderer || !event.isPrimary || reducedMotion.matches) return;
    if (event.pointerType !== "mouse" && !event.buttons) return;
    const bounds = hero.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    ring.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    ring.classList.add("is-visible");

    const current = { x: (x - scene.x) / scene.scale, y: (y - scene.y) / scene.scale };
    const time = performance.now();
    if (!previousPoint || !points.length) {
      points.push({ ...current, time, weight: 1 });
      carriedDistance = 0;
    } else {
      const dx = current.x - previousPoint.x;
      const dy = current.y - previousPoint.y;
      const length = Math.hypot(dx, dy);
      for (let offset = pointSpacing - carriedDistance; offset <= length; offset += pointSpacing) {
        points.push({
          x: previousPoint.x + dx * offset / length,
          y: previousPoint.y + dy * offset / length,
          time,
          weight: 0.31
        });
      }
      carriedDistance = (carriedDistance + length) % pointSpacing;
    }
    previousPoint = current;
    if (points.length > maximumPoints) points.splice(0, points.length - maximumPoints);
    queueFrame();
  }

  function draw(now) {
    if (!renderer) return;
    let expired = 0;
    while (expired < points.length && now - points[expired].time >= 4600) expired++;
    if (expired) points.splice(0, expired);
    points.forEach(({ x, y, time, weight }, index) => {
      const age = Math.max(0, now - time);
      const growth = 1 - (1 - Math.min(1, age / 350)) ** 3;
      const decay = clamp((age - 4000) / 600, 0, 1);
      pointData[index * 3] = x;
      pointData[index * 3 + 1] = y;
      pointData[index * 3 + 2] = weight * growth * (1 - decay * decay * (3 - 2 * decay));
    });

    const time = introStart === undefined ? 3650 : now - introStart;
    const left = 1 - ease(time, 1300, 3600);
    const right = 1 - ease(time, 400, 1300);
    renderer.draw(pointData.subarray(0, points.length * 3), scene.transform, scene.top, scene.dpr,
      [13 * left, -43 * left], [0, -19 * right]);
    if (time >= 3650) introStart = undefined;
    if (points.length || introStart !== undefined) queueFrame();
  }

  function queueFrame() {
    if (nextFrame) return;
    nextFrame = requestAnimationFrame(now => {
      nextFrame = 0;
      draw(now);
    });
  }

  function animate(selector, duration, transform) {
    const keyframes = Array.from({ length: 49 }, (_, index) => ({
      transform: transform(duration * index / 48)
    }));
    const animation = hero.querySelector(selector).animate(keyframes, {
      duration,
      delay: 150,
      fill: "backwards",
      easing: "linear"
    });
    introAnimations.push(animation);
  }

  function startIntro() {
    if (reducedMotion.matches || !title.animate) {
      hero.classList.remove("is-preparing");
      return;
    }

    const driftingObjects = [
      [".diver", 33, -173, 1.20, 1270, 3650],
      [".submarine", 29, -105, 1.10, 1150, 3300],
      [".nautilus", 27, -86, 1.06, 1300, 3600],
      [".anglerfish", 0, -19, 1, 400, 1300]
    ];
    for (const [selector, x, y, scale, tau, duration] of driftingObjects) {
      animate(selector, duration, time => {
        const remaining = 1 - ease(time, tau, duration);
        return `translate(${x * remaining}px, ${y * remaining}px) scale(${1 + (scale - 1) * remaining})`;
      });
    }
    animate(".jellyfish", 2800, time => {
      const x = ease(time, 380, 2800);
      const y = ease(time, 600, 2800);
      return `translate(${-619 * (1 - x)}px, ${151 * (1 - y)}px) scale(${0.5 + 0.5 * y})`;
    });

    if (hero.classList.contains("is-preparing")) {
      introAnimations.push(title.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 700,
        delay: 300,
        easing: "cubic-bezier(.3, 0, .4, 1)",
        fill: "backwards"
      }));
    }
    hero.classList.remove("is-preparing");
    introStart = performance.now() + 150;
  }

  async function loadImage(path) {
    const image = new Image();
    image.src = path;
    await image.decode();
    return image;
  }

  function enableInk() {
    if (!blobImage) return;
    try {
      renderer = createInkRenderer(canvas, blobImage);
      if (renderer) {
        layout();
        canvas.classList.add("is-ready");
      }
    } catch (error) {
      renderer = null;
      console.warn("The ink effect could not start.", error);
    }
  }

  const shadows = [];
  for (let i = 1; i <= 22; i++) {
    const x = -.0028 * i;
    const y = .0088 * i;
    for (const [offsetX, offsetY] of [[0, 0], [-.03, 0], [.03, .01]]) {
      shadows.push(`${(x + offsetX).toFixed(4)}em ${(y + offsetY).toFixed(4)}em var(--ink)`);
    }
  }
  hero.style.setProperty("--title-shadow", shadows.join(", "));

  hero.addEventListener("pointermove", paint, { passive: true });
  hero.addEventListener("pointerdown", event => {
    if (!event.isPrimary) return;
    resetStroke();
    paint(event);
  }, { passive: true });
  hero.addEventListener("pointerleave", resetStroke);
  hero.addEventListener("pointercancel", resetStroke);
  hero.addEventListener("pointerup", event => {
    if (event.pointerType !== "mouse") resetStroke();
  });

  window.addEventListener("resize", layout);
  reducedMotion.addEventListener("change", () => {
    if (!reducedMotion.matches) return;
    for (const animation of introAnimations) animation.cancel();
    hero.classList.remove("is-preparing");
    introStart = undefined;
    points.length = 0;
    resetStroke();
    queueFrame();
  });
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    renderer = null;
    canvas.classList.remove("is-ready");
    resetStroke();
  });
  canvas.addEventListener("webglcontextrestored", enableInk);

  layout();
  if (!reducedMotion.matches) hero.classList.add("is-preparing");
  const titleTimeout = setTimeout(() => hero.classList.remove("is-preparing"), 3000);
  Promise.allSettled([
    loadImage(inkMask),
    loadImage("assets/abyssal-a.webp"),
    loadImage("assets/abyssal-b.webp"),
    document.fonts.load("500 40px Rubik"),
    document.fonts.ready
  ]).then(([mask]) => {
    clearTimeout(titleTimeout);
    if (mask.status === "fulfilled") blobImage = mask.value;
    startIntro();
    enableInk();
    if (!renderer) layout();
  });
})();
