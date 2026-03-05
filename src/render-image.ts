import { execSync } from "node:child_process";
import { writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderDot } from "./render-dot.js";
import type { RevisionGraph } from "./graph.js";

function commandExists(cmd: string): boolean {
  try {
    execSync(`which ${cmd}`, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function requireDot(): void {
  if (!commandExists("dot")) {
    throw new Error(
      "graphviz is required but not installed.\nInstall it with: apt install graphviz (Debian/Ubuntu) or brew install graphviz (macOS)",
    );
  }
}

function detectScaleFactor(): number {
  // Check GTK/GNOME scale
  const gdkScale = parseInt(process.env.GDK_SCALE ?? "", 10);
  if (gdkScale > 1) return gdkScale;

  // Check Qt scale
  const qtScale = parseFloat(process.env.QT_SCALE_FACTOR ?? "");
  if (qtScale > 1) return qtScale;

  // Query Mutter display scale via D-Bus (Wayland-native, no X dependency)
  try {
    const output = execSync(
      "gdbus call --session --dest org.gnome.Mutter.DisplayConfig "
      + "--object-path /org/gnome/Mutter/DisplayConfig "
      + "--method org.gnome.Mutter.DisplayConfig.GetCurrentState",
      { stdio: ["pipe", "pipe", "pipe"], timeout: 2000 },
    ).toString();
    // Logical monitors are tuples of (int32 x, int32 y, double scale, ...)
    const scaleMatches = output.matchAll(/int32 \d+, int32 \d+, double (\d+(?:\.\d+)?)/g);
    for (const m of scaleMatches) {
      const scale = parseFloat(m[1]);
      if (scale > 1) return scale;
    }
  } catch {}

  // Check GNOME text scaling factor (Wayland-native fallback)
  try {
    const gsettings = execSync(
      "gsettings get org.gnome.desktop.interface text-scaling-factor",
      { stdio: ["pipe", "pipe", "pipe"], timeout: 1000 },
    ).toString().trim();
    const textScale = parseFloat(gsettings);
    if (textScale > 1) return textScale;
  } catch {}

  // Check Xft.dpi (X11 fallback; default is 96, HiDPI typically 192+)
  try {
    console.log('')
    const xrdb = execSync("xrdb -query", { stdio: ["pipe", "pipe", "pipe"], timeout: 1000 }).toString();
    const match = xrdb.match(/Xft\.dpi:\s*(\d+)/);
    if (match) {
      const dpi = parseInt(match[1], 10);
      if (dpi > 96) return dpi / 96;
    }
  } catch {}

  return 1;
}

function renderPng(graph: RevisionGraph): Buffer {
  requireDot();
  const dot = renderDot(graph);
  const scale = detectScaleFactor();
  const dpi = Math.round(72 * scale);
  return execSync(`dot -Tpng -Gdpi=${dpi}`, {
    input: dot,
    maxBuffer: 10 * 1024 * 1024,
  });
}

function chafaUsesPixelProtocol(): boolean {
  if (!commandExists("chafa")) return false;
  try {
    // 1x1 red PNG (67 bytes)
    const testPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8BQDwAEgAF/pooBPQAAAABJRU5ErkJggg==",
      "base64",
    );
    const output = execSync("chafa --size=1x1", {
      input: testPng,
      timeout: 3000,
    }).toString();
    // Pixel protocols start with specific escape sequences:
    // Sixel: ESC P (DCS)
    // Kitty: ESC _ G (APC)
    // iTerm2: ESC ] 1337
    // Character-block output is just ANSI SGR sequences (ESC [)
    return (
      output.includes("\x1bP") ||
      output.includes("\x1b_G") ||
      output.includes("\x1b]1337")
    );
  } catch {
    return false;
  }
}

export function canRenderInlineImage(): boolean {
  return commandExists("dot") && chafaUsesPixelProtocol();
}

export function renderInlineImage(graph: RevisionGraph): void {
  const png = renderPng(graph);
  execSync("chafa --exact-size on", { input: png, stdio: ["pipe", "inherit", "inherit"] });
}

export function displayImage(graph: RevisionGraph): void {
  const png = renderPng(graph);
  const tmpFile = join(tmpdir(), `git-relate-${process.pid}.png`);
  writeFileSync(tmpFile, png);
  try {
    const opener = [
      "display",
      "xdg-open",
      "open",
    ].find(cmd => commandExists(cmd));
    if (!opener) {
      throw new Error(
        "No image viewer found. Install xdg-open (xdg-utils), ImageMagick (display), or use macOS (open).",
      );
    }
    execSync(`${opener} ${tmpFile}`, { stdio: "inherit" });
  } finally {
    try { unlinkSync(tmpFile); } catch {}
  }
}
