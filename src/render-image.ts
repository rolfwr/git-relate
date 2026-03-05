import { execSync } from "node:child_process";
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

// Viewers that render inline in the terminal (non-disruptive)
const INLINE_VIEWERS = ["chafa"];

// Viewers that open a separate window (disruptive)
const WINDOW_VIEWERS = ["display"];

const ALL_VIEWERS = [...INLINE_VIEWERS, ...WINDOW_VIEWERS];

function findViewer(candidates: string[]): string | null {
  for (const viewer of candidates) {
    if (commandExists(viewer)) {
      return viewer;
    }
  }
  return null;
}

export function canRenderInlineImage(): boolean {
  return commandExists("dot") && findViewer(INLINE_VIEWERS) !== null;
}

export function renderImage(graph: RevisionGraph): void {
  if (!commandExists("dot")) {
    throw new Error(
      "graphviz is required but not installed.\nInstall it with: apt install graphviz (Debian/Ubuntu) or brew install graphviz (macOS)",
    );
  }

  const dot = renderDot(graph);
  const png = execSync("dot -Tpng", {
    input: dot,
    maxBuffer: 10 * 1024 * 1024,
  });

  const viewer = findViewer(ALL_VIEWERS);
  if (!viewer) {
    throw new Error(
      "No image viewer found. Install chafa or ImageMagick (display).",
    );
  }

  execSync(viewer, { input: png, stdio: ["pipe", "inherit", "inherit"] });
}
