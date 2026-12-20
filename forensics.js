// C:\Users\msi1\.gemini\antigravity\scratch\ai-image-shield\forensics.js
((ns) => {

/**
 * Extracts a 1:1 native pixel crop (centered, up to maxDim x maxDim)
 * to preserve original sensor/model noise residuals and LSB statistics.
 */
function getNativeCropImageData(imgElement, maxDim = 512) {
  const w = imgElement.naturalWidth;
  const h = imgElement.naturalHeight;
  const cw = Math.min(w, maxDim);
  const ch = Math.min(h, maxDim);
  const sx = Math.max(0, Math.floor((w - cw) / 2));
  const sy = Math.max(0, Math.floor((h - ch) / 2));

  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(imgElement, sx, sy, cw, ch, 0, 0, cw, ch);
  return ctx.getImageData(0, 0, cw, ch);
}

/**
 * Computes client-side pixel forensic heuristics on a native crop.
 * Returns normalized indicators and an honest heuristic score (0-100).
 */
function analyzePixelForensics(imageData) {
  const { width, height, data } = imageData;
  if (width < 32 || height < 32) {
    return {
      heuristicScore: 0,
      signals: [],
      metrics: {},
    };
  }

  const n = width * height;
  const luma = new Float32Array(n);
  const rgDiff = new Float32Array(n);
  const gbDiff = new Float32Array(n);

  let lsbOnes = 0;
  let lsbTransitions = 0;
  let prevLsb = data[0] & 1;

  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const r = data[p];
    const g = data[p + 1];
    const b = data[p + 2];
    luma[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    rgDiff[i] = r - g;
    gbDiff[i] = g - b;

    const lsb = (r & 1) ^ (g & 1) ^ (b & 1);
    lsbOnes += lsb;
    if (i > 0 && lsb !== prevLsb) lsbTransitions++;
    prevLsb = lsb;
  }

  // 1. 3x3 Laplacian noise residual & spatial uniformity across 16x16 blocks
  const blockSize = 16;
  const bxCount = Math.floor((width - 2) / blockSize);
  const byCount = Math.floor((height - 2) / blockSize);
  const blockMeans = [];
  let totalResidual = 0;
  let residualCount = 0;

  // Periodic stride-2 checkerboard difference accumulator
  let evenOddEnergy = 0;
  let sameParityEnergy = 0;

  for (let by = 0; by < byCount; by++) {
    for (let bx = 0; bx < bxCount; bx++) {
      let bSum = 0;
      let bPixels = 0;
      const y0 = 1 + by * blockSize;
      const x0 = 1 + bx * blockSize;

      for (let y = y0; y < y0 + blockSize; y++) {
        for (let x = x0; x < x0 + blockSize; x++) {
          const idx = y * width + x;
          const lap = Math.abs(
            4 * luma[idx] -
              luma[idx - 1] -
              luma[idx + 1] -
              luma[idx - width] -
              luma[idx + width]
          );
          bSum += lap;
          bPixels++;
          totalResidual += lap;
          residualCount++;

          const d1 = Math.abs(luma[idx] - luma[idx + 1]);
          const d2 = Math.abs(luma[idx] - luma[idx + 2]);
          evenOddEnergy += d1;
          sameParityEnergy += d2;
        }
      }
      if (bPixels > 0) blockMeans.push(bSum / bPixels);
    }
  }

  const meanResidual = residualCount > 0 ? totalResidual / residualCount : 0;
  const blockMeanAvg =
    blockMeans.length > 0
      ? blockMeans.reduce((a, b) => a + b, 0) / blockMeans.length
      : 0;
  const blockStd =
    blockMeans.length > 1
      ? Math.sqrt(
          blockMeans.reduce((acc, v) => acc + (v - blockMeanAvg) ** 2, 0) /
            blockMeans.length
        )
      : 0;
  const blockCV = blockMeanAvg > 0.01 ? blockStd / blockMeanAvg : 0;

  // 2. Checkerboard / periodic upsampling ratio (stride-1 vs stride-2 gradient)
  const checkerboardRatio =
    sameParityEnergy > 0.01 ? evenOddEnergy / sameParityEnergy : 1;

  // 3. Color residual smoothness (diffusion images often exhibit ultra-low chroma noise in smooth areas)
  let chromaLapSum = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const lapRG = Math.abs(
        4 * rgDiff[idx] -
          rgDiff[idx - 1] -
          rgDiff[idx + 1] -
          rgDiff[idx - width] -
          rgDiff[idx + width]
      );
      chromaLapSum += lapRG;
    }
  }
  const meanChromaResidual = chromaLapSum / Math.max(1, (width - 2) * (height - 2));

  // 4. LSB bitplane balance & transition entropy
  const pOne = lsbOnes / n;
  const lsbEntropy =
    pOne > 0 && pOne < 1
      ? -(pOne * Math.log2(pOne) + (1 - pOne) * Math.log2(1 - pOne))
      : 0;
  const lsbTransitionRate = lsbTransitions / Math.max(1, n - 1);

  // Score contribution (capped so pixel heuristics alone stay conservative & honest)
  let score = 15;
  const signals = [];

  if (meanChromaResidual < 2.1 && meanResidual < 9.5) {
    score += 22;
    signals.push({
      level: "warn",
      text: `Low chroma sensor noise (${meanChromaResidual.toFixed(2)}) — typical of synthetic diffusion or heavy AI denoising.`,
    });
  } else {
    signals.push({
      level: "ok",
      text: `Natural chroma texture noise (${meanChromaResidual.toFixed(2)}).`,
    });
  }

  if (checkerboardRatio > 0.88 || checkerboardRatio < 0.42) {
    score += 18;
    signals.push({
      level: "warn",
      text: `Elevated high-frequency stride ratio (${checkerboardRatio.toFixed(2)}) — can indicate neural upsampling/VAE grid.`,
    });
  }

  if (blockCV < 0.55) {
    score += 15;
    signals.push({
      level: "warn",
      text: `Uniform block residual variance (CV ${blockCV.toFixed(2)}) across image regions.`,
    });
  }

  if (lsbEntropy > 0.996 && Math.abs(lsbTransitionRate - 0.5) < 0.015) {
    score += 10;
    signals.push({
      level: "warn",
      text: `Near-ideal white-noise LSB entropy (${lsbEntropy.toFixed(4)}) — consistent with dense bitplane embedding or synthetic dither.`,
    });
  }

  return {
    heuristicScore: Math.min(82, Math.max(5, Math.round(score))),
    signals,
    metrics: {
      cropDimensions: `${width}x${height}`,
      meanLumaResidual: Number(meanResidual.toFixed(3)),
      meanChromaResidual: Number(meanChromaResidual.toFixed(3)),
      residualUniformityCV: Number(blockCV.toFixed(3)),
      strideRatio: Number(checkerboardRatio.toFixed(3)),
      lsbEntropy: Number(lsbEntropy.toFixed(4)),
      lsbTransitionRate: Number(lsbTransitionRate.toFixed(4)),
    },
  };
}

  ns.getNativeCropImageData = getNativeCropImageData;
  ns.analyzePixelForensics = analyzePixelForensics;
})((window.ClearFrame = window.ClearFrame || {}));
