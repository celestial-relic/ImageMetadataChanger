// C:\Users\msi1\.gemini\antigravity\scratch\ai-image-shield\winter.js
(() => {
  const canvas = document.getElementById("winterCanvas");
  if (!canvas) return;

  const ctx = canvas.getContext("2d");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let mouseX = 0;
  let mouseY = 0;
  let targetMouseX = 0;
  let targetMouseY = 0;

  const FOV = 320;
  const DEPTH = 900;
  const FLAKE_COUNT = reducedMotion ? 35 : 115;
  const flakes = [];

  function resetFlake(flake, randomY = false) {
    flake.x = (Math.random() - 0.5) * width * 1.8;
    flake.y = randomY ? (Math.random() - 0.5) * height * 1.6 : -height * 0.85;
    flake.z = Math.random() * DEPTH;
    flake.radius = 1.1 + Math.random() * 2.6;
    flake.speedY = 0.45 + Math.random() * 1.15;
    flake.drift = (Math.random() - 0.5) * 0.35;
    flake.phase = Math.random() * Math.PI * 2;
    flake.sway = 0.4 + Math.random() * 0.9;
    flake.alpha = 0.35 + Math.random() * 0.55;
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  resize();
  window.addEventListener("resize", resize);

  for (let i = 0; i < FLAKE_COUNT; i++) {
    const f = {};
    resetFlake(f, true);
    flakes.push(f);
  }

  window.addEventListener("mousemove", (e) => {
    targetMouseX = (e.clientX / Math.max(1, width) - 0.5) * 2;
    targetMouseY = (e.clientY / Math.max(1, height) - 0.5) * 2;
  });

  function drawSnow() {
    ctx.clearRect(0, 0, width, height);

    mouseX += (targetMouseX - mouseX) * 0.04;
    mouseY += (targetMouseY - mouseY) * 0.04;

    const cx = width * 0.5;
    const cy = height * 0.5;

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];

      if (!reducedMotion) {
        f.phase += 0.015;
        f.y += f.speedY;
        f.x += Math.sin(f.phase) * f.sway * 0.35 + f.drift + mouseX * 0.45;
        f.z -= 0.45;

        if (f.z < 1) {
          f.z = DEPTH;
        }
        if (f.y > height * 0.85) {
          resetFlake(f, false);
        }
      }

      const scale = FOV / (FOV + f.z);
      const px = cx + (f.x - mouseX * 45) * scale;
      const py = cy + (f.y - mouseY * 22) * scale;
      const r = f.radius * scale * 1.4;

      if (px < -20 || px > width + 20 || py < -20 || py > height + 20) continue;

      const depthFade = Math.min(1, Math.max(0.12, 1 - f.z / DEPTH));
      const alpha = f.alpha * depthFade;

      ctx.beginPath();
      if (r > 2.2) {
        const grad = ctx.createRadialGradient(px, py, 0, px, py, r * 1.8);
        grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
        grad.addColorStop(0.55, `rgba(219, 240, 255, ${alpha * 0.55})`);
        grad.addColorStop(1, "rgba(219, 240, 255, 0)");
        ctx.fillStyle = grad;
        ctx.arc(px, py, r * 1.8, 0, Math.PI * 2);
      } else {
        ctx.fillStyle = `rgba(240, 249, 255, ${alpha})`;
        ctx.arc(px, py, Math.max(0.6, r), 0, Math.PI * 2);
      }
      ctx.fill();
    }

    if (!reducedMotion) {
      requestAnimationFrame(drawSnow);
    }
  }

  drawSnow();

  // Subtle 3D perspective tilt on cards & drop zone
  if (!reducedMotion) {
    const tiltTargets = document.querySelectorAll(".card, .drop-zone");
    tiltTargets.forEach((el) => {
      el.addEventListener("mousemove", (e) => {
        const rect = el.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
        const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
        const maxDeg = el.classList.contains("drop-zone") ? 3.5 : 2.6;
        el.style.setProperty("--rx", `${(-ny * maxDeg).toFixed(2)}deg`);
        el.style.setProperty("--ry", `${(nx * maxDeg).toFixed(2)}deg`);
      });

      el.addEventListener("mouseleave", () => {
        el.style.setProperty("--rx", "0deg");
        el.style.setProperty("--ry", "0deg");
      });
    });
  }
})();
