// C:\Users\msi1\.gemini\antigravity\scratch\ai-image-shield\sanitizer.js
((ns) => {

function gaussianNoise() {
  const u1 = Math.max(1e-7, Math.random());
  const u2 = Math.random();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Failed to encode image as ${mimeType}`));
      },
      mimeType,
      quality
    );
  });
}

function blobToImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}

/**
 * Applies natural camera-like processing on ImageData:
 * - Subtle subpixel lateral chromatic offset (breaks pixel-locked RGB watermarks)
 * - Signal-dependent Poisson/shot noise with mild 2x2 Bayer spatial correlation
 * - Micro-contrast/gamma curve
 */
function applyCameraSensorProfile(imgData, strength) {
  const { width, height, data } = imgData;
  const copy = new Uint8ClampedArray(data);

  // Subtle subpixel horizontal shift on Red (+shift) and Blue (-shift)
  const shift = strength === "max" ? 0.35 : 0.2;
  const noiseBase = strength === "max" ? 2.1 : 1.35;
  const chromaBase = strength === "max" ? 1.15 : 0.75;
  const gamma = strength === "max" ? 0.988 : 0.994;

  // Coarser 2x2 correlated grain buffer to mimic demosaiced camera sensor noise
  const gw = Math.ceil(width / 2) + 1;
  const gh = Math.ceil(height / 2) + 1;
  const coarseLuma = new Float32Array(gw * gh);
  const coarseChroma = new Float32Array(gw * gh);
  for (let i = 0; i < coarseLuma.length; i++) {
    coarseLuma[i] = gaussianNoise();
    coarseChroma[i] = gaussianNoise();
  }

  for (let y = 0; y < height; y++) {
    const gy = y >> 1;
    const rowOff = y * width;

    for (let x = 0; x < width; x++) {
      const idx = (rowOff + x) * 4;
      const gx = x >> 1;
      const gIdx = gy * gw + gx;

      // Subpixel interpolation for R (shifted right) and B (shifted left)
      const xr = Math.min(width - 1, x + 1);
      const xb = Math.max(0, x - 1);
      const rSrc = copy[idx] * (1 - shift) + copy[(rowOff + xr) * 4] * shift;
      const gSrc = copy[idx + 1];
      const bSrc = copy[idx + 2] * (1 - shift) + copy[(rowOff + xb) * 4 + 2] * shift;

      // Local activity modulation: keep flat areas clean & vary noise naturally across regions
      const localDiff = Math.abs(copy[idx + 1] - copy[(rowOff + xb) * 4 + 1]);
      const activityScale = 0.85 + Math.min(0.95, localDiff / 16);

      // Signal-dependent shot noise (scales with sqrt(luma) and local texture)
      const lumaNorm = (0.299 * rSrc + 0.587 * gSrc + 0.114 * bSrc) / 255;
      const shotScale = (0.45 + 0.75 * Math.sqrt(Math.max(0.02, lumaNorm))) * activityScale;

      // Mix 45% demosaiced 2x2 correlated grain + 55% pixel grain
      const lumaGrain =
        (0.45 * coarseLuma[gIdx] + 0.55 * gaussianNoise()) * noiseBase * shotScale;
      const cGrainRG =
        (0.5 * coarseChroma[gIdx] + 0.5 * gaussianNoise()) * chromaBase * shotScale;
      const cGrainBG =
        (0.5 * -coarseChroma[gIdx] + 0.5 * gaussianNoise()) * chromaBase * shotScale;

      const rTone = 255 * Math.pow(rSrc / 255, gamma);
      const gTone = 255 * Math.pow(gSrc / 255, gamma);
      const bTone = 255 * Math.pow(bSrc / 255, gamma);

      data[idx] = clampByte(rTone + lumaGrain + cGrainRG);
      data[idx + 1] = clampByte(gTone + lumaGrain);
      data[idx + 2] = clampByte(bTone + lumaGrain + cGrainBG);
    }
  }
}

/**
 * Produces a clean image Blob with all container metadata stripped.
 * Modes:
 * - "meta": lossless pixel-buffer re-encode only (0 pixel changes)
 * - "standard": asymmetric crop, 0.3° rotation, JPEG DCT pass, mild camera grain
 * - "max": 2% asymmetric crop (non-64 dims), 0.45° rotation, resample + DCT pass,
 *          subpixel chromatic shift, and correlated camera shot noise
 */
async function sanitizeImage(imgElement, options = {}) {
  const {
    mode = "max",
    mimeType = "image/jpeg",
    quality = 0.92,
  } = options;

  const srcW = imgElement.naturalWidth;
  const srcH = imgElement.naturalHeight;

  if (mode === "meta" || srcW <= 64 || srcH <= 64) {
    const canvas = document.createElement("canvas");
    canvas.width = srcW;
    canvas.height = srcH;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(imgElement, 0, 0, srcW, srcH);

    const blob = await canvasToBlob(
      canvas,
      mimeType,
      mimeType === "image/png" ? undefined : quality
    );
    const verification = await ns.inspectMetadata(await blob.arrayBuffer());
    const outImg = await blobToImage(blob);
    const outForensics = ns.analyzePixelForensics(ns.getNativeCropImageData(outImg));
    return { blob, width: srcW, height: srcH, verification, outForensics };
  }

  const isMax = mode === "max";

  // 1. Asymmetric crop breaking exact AI generator dimensions (e.g. 1024x1024)
  const trimRatio = isMax ? 0.022 : 0.012;
  let workW = Math.max(32, Math.round(srcW * (1 - trimRatio)));
  let workH = Math.max(32, Math.round(srcH * (1 - trimRatio)));
  // Avoid multiples of 8 (breaks 8x8 DCT alignment & common AI dimension heuristics)
  if (workW % 8 === 0) workW -= 3;
  if (workH % 8 === 0) workH -= 5;

  // 2. Sub-degree micro-rotation + exact bounding cover scale (no black borders)
  const angleDeg = (isMax ? 0.45 : 0.28) * (Math.random() < 0.5 ? 1 : -1);
  const angleRad = (angleDeg * Math.PI) / 180;
  const cosA = Math.abs(Math.cos(angleRad));
  const sinA = Math.abs(Math.sin(angleRad));
  const minCoverScale = Math.max(
    (workW * cosA + workH * sinA) / srcW,
    (workW * sinA + workH * cosA) / srcH
  );
  const drawScale = minCoverScale * 1.008;

  // Slight asymmetric center offset (1-3px) to break spatial block alignment
  const jitterX = (Math.random() - 0.5) * (isMax ? 5 : 2);
  const jitterY = (Math.random() - 0.5) * (isMax ? 5 : 2);

  // 3. Downscale + DCT quantization pass to scrub diffusion/VAE residuals & frequency watermarks
  const resampleScale = isMax ? 0.925 : 0.96;
  const midW = Math.max(32, Math.round(workW * resampleScale));
  const midH = Math.max(32, Math.round(workH * resampleScale));

  const midCanvas = document.createElement("canvas");
  midCanvas.width = midW;
  midCanvas.height = midH;
  const midCtx = midCanvas.getContext("2d");
  midCtx.imageSmoothingEnabled = true;
  midCtx.imageSmoothingQuality = "high";

  midCtx.save();
  midCtx.translate(midW / 2 + jitterX * resampleScale, midH / 2 + jitterY * resampleScale);
  midCtx.rotate(angleRad);
  midCtx.scale(drawScale * resampleScale, drawScale * resampleScale);
  midCtx.drawImage(imgElement, -srcW / 2, -srcH / 2, srcW, srcH);
  midCtx.restore();

  // Intermediate JPEG pass breaks fragile DCT/DWT watermark coefficients & VAE checkerboard
  const dctQuality = isMax ? 0.85 : 0.90;
  const midJpegBlob = await canvasToBlob(midCanvas, "image/jpeg", dctQuality);
  const midImg = await blobToImage(midJpegBlob);

  // 4. Reconstruct at target dimensions + apply camera sensor noise profile
  const canvas = document.createElement("canvas");
  canvas.width = workW;
  canvas.height = workH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(midImg, 0, 0, workW, workH);

  const imgData = ctx.getImageData(0, 0, workW, workH);
  applyCameraSensorProfile(imgData, isMax ? "max" : "standard");
  ctx.putImageData(imgData, 0, 0);

  // 5. Final encode with zero metadata
  const blob = await canvasToBlob(
    canvas,
    mimeType,
    mimeType === "image/png" ? undefined : quality
  );

  // 6. Self-verify output metadata and pixel forensics
  const verification = await ns.inspectMetadata(await blob.arrayBuffer());
  const outImg = await blobToImage(blob);
  const outCrop = ns.getNativeCropImageData(outImg);
  const outForensics = ns.analyzePixelForensics(outCrop);

  return {
    blob,
    width: workW,
    height: workH,
    verification,
    outForensics,
  };
}

  ns.sanitizeImage = sanitizeImage;
})((window.ClearFrame = window.ClearFrame || {}));
