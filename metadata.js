// C:\Users\msi1\.gemini\antigravity\scratch\ai-image-shield\metadata.js
((ns) => {

const textDecoder = new TextDecoder("utf-8", { fatal: false });
const latin1Decoder = new TextDecoder("latin1", { fatal: false });

const AI_PATTERNS = [
  { label: "C2PA Content Credentials", regex: /\b(c2pa|jumb|c2pa\.actions|c2pa\.assertions|contentauthenticity)\b/i, weight: 95 },
  { label: "IPTC Trained Algorithmic Media", regex: /(trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|algorithmicMedia)/i, weight: 98 },
  { label: "OpenAI / DALL-E / ChatGPT", regex: /\b(openai|dall-?e|chatgpt|gpt-image-?1)\b/i, weight: 96 },
  { label: "Google AI / Imagen", regex: /\b(made with google ai|imagen|google generative)\b/i, weight: 95 },
  { label: "Adobe Firefly", regex: /\b(adobe firefly|firefly)\b/i, weight: 95 },
  { label: "Midjourney", regex: /\b(midjourney)\b|--(ar|v|stylize|chaos|niji)\s+[\d.:]+/i, weight: 95 },
  { label: "Stable Diffusion / A1111 / ComfyUI", regex: /(negative prompt:|cfg scale:|sampler:|comfyui|"class_type":|steps:\s*\d+,\s*sampler:|automatic1111|novelai|dreamstudio|invokeai)/i, weight: 96 },
  { label: "Flux / Ideogram / Leonardo / Meta AI", regex: /\b(black forest labs|flux\.?1|ideogram|leonardo\.ai|recraft|meta ai|imagine with meta)\b/i, weight: 94 },
];

function readUint32BE(bytes, offset) {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readUint32LE(bytes, offset) {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function readUint16BE(bytes, offset) {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

async function inflateZlib(compressedBytes) {
  if (typeof DecompressionStream === "undefined") {
    return null;
  }
  try {
    const ds = new DecompressionStream("deflate");
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const buffer = await new Response(ds.readable).arrayBuffer();
    return textDecoder.decode(new Uint8Array(buffer));
  } catch {
    return null;
  }
}

function extractReadableStrings(bytes, minLen = 6) {
  const out = [];
  let current = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 9 || b === 10 || b === 13) {
      current += String.fromCharCode(b);
    } else {
      if (current.length >= minLen) out.push(current);
      current = "";
    }
  }
  if (current.length >= minLen) out.push(current);
  return out.join("\n");
}

async function parsePng(bytes) {
  const chunks = [];
  const entries = [];
  let offset = 8; // skip 8-byte PNG signature

  while (offset + 12 <= bytes.length) {
    const length = readUint32BE(bytes, offset);
    const type = latin1Decoder.decode(bytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) break;

    const data = bytes.subarray(dataStart, dataEnd);
    chunks.push({ type, length });

    if (type === "tEXt") {
      const nul = data.indexOf(0);
      if (nul !== -1) {
        const key = latin1Decoder.decode(data.subarray(0, nul));
        const val = latin1Decoder.decode(data.subarray(nul + 1));
        entries.push({ container: "PNG tEXt", key, value: val });
      }
    } else if (type === "zTXt") {
      const nul = data.indexOf(0);
      if (nul !== -1 && nul + 2 <= data.length) {
        const key = latin1Decoder.decode(data.subarray(0, nul));
        const inflated = await inflateZlib(data.subarray(nul + 2));
        entries.push({
          container: "PNG zTXt",
          key,
          value: inflated ?? `[compressed ${data.length - nul - 2} bytes]`,
        });
      }
    } else if (type === "iTXt") {
      const nul1 = data.indexOf(0);
      if (nul1 !== -1 && nul1 + 3 <= data.length) {
        const key = textDecoder.decode(data.subarray(0, nul1));
        const compressionFlag = data[nul1 + 1];
        let pos = nul1 + 3;
        const nulLang = data.indexOf(0, pos);
        pos = nulLang !== -1 ? nulLang + 1 : pos;
        const nulTrans = data.indexOf(0, pos);
        pos = nulTrans !== -1 ? nulTrans + 1 : pos;
        const payload = data.subarray(pos);
        const val =
          compressionFlag === 1
            ? (await inflateZlib(payload)) ?? `[compressed ${payload.length} bytes]`
            : textDecoder.decode(payload);
        entries.push({ container: "PNG iTXt", key, value: val });
      }
    } else if (type === "eXIf") {
      entries.push({
        container: "PNG eXIf",
        key: "EXIF Block",
        value: extractReadableStrings(data, 4) || `${data.length} bytes`,
      });
    } else if (type === "caBX" || type === "c2pa" || type === "jumb") {
      entries.push({
        container: `PNG ${type}`,
        key: "Content Credentials / C2PA",
        value: extractReadableStrings(data, 4) || `${data.length} bytes`,
      });
    }

    offset = dataEnd + 4;
    if (type === "IEND") break;
  }

  return { format: "PNG", chunks, entries };
}

function parseJpeg(bytes) {
  const segments = [];
  const entries = [];
  let offset = 2; // skip SOI 0xFF 0xD8

  while (offset + 2 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset++;
      continue;
    }
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) break;

    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;

    if (offset + 2 > bytes.length) break;
    const length = readUint16BE(bytes, offset);
    if (length < 2 || offset + length > bytes.length) break;

    const data = bytes.subarray(offset + 2, offset + length);
    const markerHex = `0xFF${marker.toString(16).toUpperCase().padStart(2, "0")}`;
    segments.push({ marker: markerHex, length });

    if (marker >= 0xe0 && marker <= 0xef) {
      const appIndex = marker - 0xe0;
      const head = latin1Decoder.decode(data.subarray(0, Math.min(32, data.length)));

      if (appIndex === 1 && head.startsWith("Exif\0\0")) {
        entries.push({
          container: "JPEG APP1 (EXIF)",
          key: "EXIF Strings",
          value: extractReadableStrings(data.subarray(6), 4),
        });
      } else if (appIndex === 1 && head.includes("http://ns.adobe.com/xap/1.0/")) {
        const xmlStart = data.indexOf(0) + 1;
        entries.push({
          container: "JPEG APP1 (XMP)",
          key: "XMP Metadata",
          value: textDecoder.decode(data.subarray(xmlStart)),
        });
      } else if (appIndex === 11) {
        entries.push({
          container: "JPEG APP11 (JUMBF)",
          key: "JUMBF / C2PA Box",
          value: extractReadableStrings(data, 4) || `${data.length} bytes`,
        });
      } else if (appIndex === 13) {
        entries.push({
          container: "JPEG APP13 (IPTC/IRB)",
          key: "IPTC / Photoshop",
          value: extractReadableStrings(data, 4) || `${data.length} bytes`,
        });
      } else if (appIndex !== 0) {
        const text = extractReadableStrings(data, 5);
        if (text) {
          entries.push({
            container: `JPEG APP${appIndex}`,
            key: `APP${appIndex} Payload`,
            value: text,
          });
        }
      }
    } else if (marker === 0xfe) {
      entries.push({
        container: "JPEG COM",
        key: "Comment",
        value: textDecoder.decode(data),
      });
    }

    offset += length;
  }

  return { format: "JPEG", segments, entries };
}

function parseWebp(bytes) {
  const chunks = [];
  const entries = [];
  let offset = 12; // RIFF <size> WEBP

  while (offset + 8 <= bytes.length) {
    const fourcc = latin1Decoder.decode(bytes.subarray(offset, offset + 4));
    const size = readUint32LE(bytes, offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(bytes.length, dataStart + size);
    const data = bytes.subarray(dataStart, dataEnd);
    chunks.push({ type: fourcc, length: size });

    if (fourcc === "EXIF" || fourcc === "XMP " || fourcc === "C2PA" || fourcc === "JUMB") {
      entries.push({
        container: `WebP ${fourcc.trim()}`,
        key: fourcc.trim(),
        value: fourcc === "XMP " ? textDecoder.decode(data) : extractReadableStrings(data, 4),
      });
    }

    offset = dataStart + size + (size % 2);
  }

  return { format: "WebP", chunks, entries };
}

async function inspectMetadata(buffer) {
  const bytes = new Uint8Array(buffer);
  let parsed = { format: "Unknown", chunks: [], segments: [], entries: [] };

  const isPng =
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47;
  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8;
  const isWebp =
    bytes.length >= 12 &&
    latin1Decoder.decode(bytes.subarray(0, 4)) === "RIFF" &&
    latin1Decoder.decode(bytes.subarray(8, 12)) === "WEBP";

  if (isPng) parsed = await parsePng(bytes);
  else if (isJpeg) parsed = parseJpeg(bytes);
  else if (isWebp) parsed = parseWebp(bytes);

  const aiMatches = [];
  const seenLabels = new Set();

  for (const entry of parsed.entries) {
    const combined = `${entry.key}\n${entry.value}`;
    for (const pat of AI_PATTERNS) {
      if (pat.regex.test(combined) && !seenLabels.has(pat.label)) {
        seenLabels.add(pat.label);
        aiMatches.push({
          label: pat.label,
          weight: pat.weight,
          source: `${entry.container}: ${entry.key}`,
        });
      }
    }
  }

  const hasC2paChunk = parsed.entries.some(
    (e) => /c2pa|jumbf/i.test(e.container) || /c2pa|jumb/i.test(e.value)
  );
  if (hasC2paChunk && !seenLabels.has("C2PA Content Credentials")) {
    aiMatches.push({
      label: "C2PA Content Credentials",
      weight: 95,
      source: "Binary provenance container",
    });
  }

  return {
    format: parsed.format,
    entries: parsed.entries,
    metadataCount: parsed.entries.length,
    aiMatches,
    hasExplicitAiMetadata: aiMatches.length > 0,
  };
}

  ns.inspectMetadata = inspectMetadata;
})((window.ClearFrame = window.ClearFrame || {}));
