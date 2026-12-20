# Ai Content Mark Remover for Instagram

A lightweight, 100% client-side web tool to inspect images for AI metadata and pixel-level artifacts, strip hidden provenance tags, and scrub fragile watermark signals directly in the browser—no uploads, no server, and no build step required.

Created by [@vksahil07](https://www.instagram.com/vksahil07/).

## Features

- **Local AI Metadata & Provenance Inspector (`metadata.js`)**
  - Parses **PNG** chunks (`tEXt`, `zTXt`, `iTXt`, `eXIf`, `c2pa`, `caBX`, `jumb`), **JPEG** segments (`APP1` EXIF/XMP, `APP11` JUMBF/C2PA, `APP13` IPTC, `COM`), and **WebP** RIFF chunks (`EXIF`, `XMP`, `C2PA`, `JUMB`).
  - Detects explicit AI tags including **C2PA Content Credentials**, **IPTC `trainedAlgorithmicMedia`**, OpenAI/DALL-E/ChatGPT, Google AI/Imagen, Adobe Firefly, Midjourney, Stable Diffusion / AUTOMATIC1111 / ComfyUI, and Flux / Meta AI signatures.
- **Client-Side Pixel Forensics (`forensics.js`)**
  - Analyzes a 1:1 native pixel crop (up to 512×512) for 3×3 Laplacian luma/chroma noise residuals, 16×16 block variance uniformity, stride-1/2 checkerboard ratios, and LSB bitplane entropy/transitions.
- **Metadata & Signal Scrubber (`sanitizer.js`)**
  - **Maximum Scrub (Recommended):** Applies an asymmetric crop (~2.2%, avoiding multiples of 8), sub-degree micro-rotation (`±0.45°`), fractional downscale + intermediate JPEG DCT pass, subtle `0.35px` lateral chromatic R/B shift, 2×2 correlated signal-dependent shot noise, and a mild tonal gamma curve—then re-encodes with zero container metadata.
  - **Standard Scrub:** Lighter ~1.2% crop, `±0.28°` micro-rotation, intermediate JPEG DCT pass, and mild camera grain.
  - **Metadata Strip Only:** Lossless pixel-buffer re-encode that removes all EXIF, XMP, IPTC, C2PA, and text chunks without altering pixel values.
- **Before → After Self-Verification (`app.js`)**
  - Re-scans the exported image (`JPEG`, `PNG`, or `WebP`) immediately after cleaning and reports the before/after score and verified `0` metadata blocks / `0` AI markers.
- **3D Winter Frosted UI (`styles.css`, `winter.js`)**
  - Clean frosted-glass cards, twilight alpine backdrop, 3D perspective snowfall canvas, and subtle pointer-reactive 3D card tilt (respects `prefers-reduced-motion`).

## Project Files

```text
ai-image-shield/
├── index.html      # Main page markup and UI layout
├── styles.css      # Frosted winter theme and 3D card styling
├── app.js          # File upload/paste, scan rendering, and clean/download flow
├── metadata.js     # Binary PNG / JPEG / WebP metadata & AI marker parser
├── forensics.js    # Native crop pixel residual & LSB heuristic analyzer
├── sanitizer.js    # Metadata stripper, geometric/DCT/sensor-noise scrubber
├── winter.js       # 3D perspective snowfall canvas and card tilt interaction
├── favicon.svg     # MAX winter badge icon
└── README.md
```

## Running Locally

Because all scripts load cleanly without a bundler, you can open `index.html` directly in a browser or serve the folder over HTTP:

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8765/` in your browser.

## Limitations

Stripping C2PA, IPTC `DigitalSourceType`, XMP, and EXIF removes explicit provenance tags checked by social platforms, and deep scrubbing weakens fragile spatial/frequency watermarks and statistical traces. However, no client-side tool can guarantee 100% immunity against proprietary robust watermarks (such as SynthID) or server-side deep neural classifiers.

## Support

If you find this tool useful, support [@vksahil07 on Instagram](https://www.instagram.com/vksahil07/).
