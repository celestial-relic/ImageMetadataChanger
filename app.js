// C:\Users\msi1\.gemini\antigravity\scratch\ai-image-shield\app.js
(() => {
  const {
    inspectMetadata,
    getNativeCropImageData,
    analyzePixelForensics,
    sanitizeImage,
  } = window.ClearFrame;

const dropZone = document.getElementById("dropZone");
const fileInput = document.getElementById("fileInput");
const workspace = document.getElementById("workspace");
const previewImg = document.getElementById("previewImg");
const fileNameEl = document.getElementById("fileName");
const fileDimsEl = document.getElementById("fileDims");
const resetBtn = document.getElementById("resetBtn");

const verdictBadge = document.getElementById("verdictBadge");
const scoreText = document.getElementById("scoreText");
const scoreBar = document.getElementById("scoreBar");
const findingsList = document.getElementById("findingsList");
const rawMetaOutput = document.getElementById("rawMetaOutput");

const scrubMode = document.getElementById("scrubMode");
const outputFormat = document.getElementById("outputFormat");
const cleanBtn = document.getElementById("cleanBtn");
const downloadBtn = document.getElementById("downloadBtn");
const verifyBox = document.getElementById("verifyBox");
const verifySummary = document.getElementById("verifySummary");
const verifyNote = document.getElementById("verifyNote");

let currentFile = null;
let currentPreviewUrl = null;
let currentDownloadUrl = null;
let lastOriginalScore = 0;

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getExtForMime(mime) {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  return "jpg";
}

function renderDetectionResult(metaReport, pixelReport) {
  findingsList.innerHTML = "";

  let finalScore = pixelReport.heuristicScore;
  if (metaReport.hasExplicitAiMetadata) {
    const maxMetaWeight = Math.max(...metaReport.aiMatches.map((m) => m.weight));
    finalScore = Math.max(finalScore, maxMetaWeight);
  }
  lastOriginalScore = finalScore;

  // Update badge and progress bar
  scoreText.textContent = `${finalScore}%`;
  scoreBar.style.width = `${finalScore}%`;

  if (metaReport.hasExplicitAiMetadata || finalScore >= 75) {
    verdictBadge.className = "badge badge-ai";
    verdictBadge.textContent = metaReport.hasExplicitAiMetadata
      ? "AI Metadata Detected"
      : "Likely AI-Generated";
    scoreBar.style.backgroundColor = "var(--danger)";
  } else if (finalScore >= 42) {
    verdictBadge.className = "badge badge-uncertain";
    verdictBadge.textContent = "Possible AI Traits";
    scoreBar.style.backgroundColor = "var(--warn)";
  } else {
    verdictBadge.className = "badge badge-clean";
    verdictBadge.textContent = "No AI Markers Found";
    scoreBar.style.backgroundColor = "var(--success)";
  }

  // Populate findings
  if (metaReport.hasExplicitAiMetadata) {
    for (const match of metaReport.aiMatches) {
      const li = document.createElement("li");
      li.className = "hit";
      li.textContent = `Marker found: ${match.label} (${match.source})`;
      findingsList.appendChild(li);
    }
  } else if (metaReport.metadataCount > 0) {
    const li = document.createElement("li");
    li.className = "warn";
    li.textContent = `Found ${metaReport.metadataCount} metadata block(s) (no explicit AI generator tag, but metadata may still reveal software/device).`;
    findingsList.appendChild(li);
  } else {
    const li = document.createElement("li");
    li.className = "ok";
    li.textContent = "No EXIF, XMP, IPTC, C2PA, or generator text chunks found.";
    findingsList.appendChild(li);
  }

  for (const sig of pixelReport.signals) {
    const li = document.createElement("li");
    li.className = sig.level;
    li.textContent = sig.text;
    findingsList.appendChild(li);
  }

  // Raw technical breakdown
  const rawPayload = {
    containerFormat: metaReport.format,
    metadataBlocks: metaReport.entries.map((e) => ({
      container: e.container,
      key: e.key,
      preview: e.value.length > 400 ? `${e.value.slice(0, 400)}…` : e.value,
    })),
    pixelMetrics: pixelReport.metrics,
  };
  rawMetaOutput.textContent = JSON.stringify(rawPayload, null, 2);
}

async function handleFile(file) {
  if (!file || !file.type.startsWith("image/")) return;
  currentFile = file;

  if (currentPreviewUrl) URL.revokeObjectURL(currentPreviewUrl);
  if (currentDownloadUrl) {
    URL.revokeObjectURL(currentDownloadUrl);
    currentDownloadUrl = null;
  }

  downloadBtn.classList.add("hidden");
  verifyBox.classList.add("hidden");
  verdictBadge.className = "badge badge-neutral";
  verdictBadge.textContent = "Scanning…";

  currentPreviewUrl = URL.createObjectURL(file);
  previewImg.src = currentPreviewUrl;

  await new Promise((resolve, reject) => {
    previewImg.onload = resolve;
    previewImg.onerror = reject;
  });

  fileNameEl.textContent = file.name || "pasted-image";
  fileDimsEl.textContent = `${previewImg.naturalWidth} × ${previewImg.naturalHeight} • ${formatBytes(file.size)}`;

  dropZone.classList.add("hidden");
  workspace.classList.remove("hidden");

  const buffer = await file.arrayBuffer();
  const metaReport = await inspectMetadata(buffer);
  const crop = getNativeCropImageData(previewImg);
  const pixelReport = analyzePixelForensics(crop);

  renderDetectionResult(metaReport, pixelReport);
}

cleanBtn.addEventListener("click", async () => {
  if (!currentFile) return;

  cleanBtn.disabled = true;
  cleanBtn.textContent = "Cleaning…";

  try {
    const mimeType = outputFormat.value;
    const mode = scrubMode.value;
    const result = await sanitizeImage(previewImg, {
      mode,
      mimeType,
      quality: 0.92,
    });

    if (currentDownloadUrl) URL.revokeObjectURL(currentDownloadUrl);
    currentDownloadUrl = URL.createObjectURL(result.blob);

    const baseName = (currentFile.name || "image").replace(/\.[^.]+$/, "");
    const ext = getExtForMime(mimeType);
    downloadBtn.href = currentDownloadUrl;
    downloadBtn.download = `${baseName}-clean.${ext}`;
    downloadBtn.classList.remove("hidden");

    const v = result.verification;
    const afterScore = result.outForensics ? result.outForensics.heuristicScore : 0;
    verifySummary.textContent = `Score: ${lastOriginalScore}% → ${afterScore}% • ${v.metadataCount} metadata • ${v.aiMatches.length} AI markers (${formatBytes(result.blob.size)})`;

    if (mode === "max") {
      verifyNote.textContent = `Saved as ${v.format} (${result.width}×${result.height}) with asymmetric non-AI crop, 0.45° micro-rotation, DCT quantization pass, subpixel chromatic offset, and camera shot noise.`;
    } else if (mode === "standard") {
      verifyNote.textContent = `Saved as ${v.format} (${result.width}×${result.height}) with edge crop, 0.28° micro-rotation, DCT pass, and mild camera grain.`;
    } else {
      verifyNote.textContent = `Re-encoded cleanly as ${v.format} (${result.width}×${result.height}) from raw pixel buffer with all metadata stripped.`;
    }
    verifyBox.classList.remove("hidden");
  } catch (err) {
    alert(`Could not clean image: ${err.message}`);
  } finally {
    cleanBtn.disabled = false;
    cleanBtn.textContent = "Clean Image";
  }
});

resetBtn.addEventListener("click", () => {
  if (currentPreviewUrl) URL.revokeObjectURL(currentPreviewUrl);
  if (currentDownloadUrl) URL.revokeObjectURL(currentDownloadUrl);
  currentFile = null;
  currentPreviewUrl = null;
  currentDownloadUrl = null;
  fileInput.value = "";
  workspace.classList.add("hidden");
  dropZone.classList.remove("hidden");
});

dropZone.addEventListener("click", () => fileInput.click());
dropZone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener("change", (e) => {
  if (e.target.files?.[0]) handleFile(e.target.files[0]);
});

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  if (e.dataTransfer?.files?.[0]) handleFile(e.dataTransfer.files[0]);
});

window.addEventListener("paste", (e) => {
  const items = e.clipboardData?.items;
  if (!items) return;
  for (const item of items) {
    if (item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) handleFile(file);
      break;
    }
  }
});
})();
