import chalk from "chalk";
import { countCommitsBetween } from "./graph.js";
import type { RevisionGraph, RevInfo } from "./graph.js";

const UNICODE_CHARS = {
  node: "●",
  arrowLeft: "🭮",
  arrowRight: "🭬",
  arrowUp: "↑",
  arrowDown: "↓",
  horizontal: "─",
  vertical: "│",
  cornerTopLeft: "╭",
  cornerTopRight: "╮",
  cornerBottomLeft: "╰",
  cornerBottomRight: "╯",
  cross: "┼",
};

const COLORS = {
  node: chalk.cyan.bold,
  label: chalk.white,
  edge: chalk.gray,
  edgeLabel: chalk.yellow,
  revName: chalk.green.bold,
  hash: chalk.gray,
  message: chalk.white,
  date: chalk.gray,
};

export function hasTerminalCapabilities(): {
  unicode: boolean;
  color: boolean;
} {
  const colorSupport =
    process.env.FORCE_COLOR !== "0" &&
    (process.env.FORCE_COLOR ||
      (process.stdout.isTTY &&
        process.env.TERM !== "dumb" &&
        (!process.env.CI || process.env.CI === "false")));

  const unicodeSupport =
    process.env.TERM !== "dumb" &&
    process.env.LANG !== "C" &&
    !process.env.NO_UNICODE;

  return {
    unicode: Boolean(unicodeSupport),
    color: Boolean(colorSupport),
  };
}

interface NodeInfo {
  rev: string;
  revInfo: RevInfo;
  names: string[];
  shortRev: string;
}

function getOrderedNodes(graph: RevisionGraph): NodeInfo[] {
  const { revs, revnames } = graph;

  // Topological sort (children before parents) via Kahn's algorithm
  const inDegree = new Map<string, number>();
  for (const rev of revs.keys()) {
    inDegree.set(rev, 0);
  }
  for (const [, revInfo] of revs) {
    for (const ancestor of revInfo.nearestAncestors ?? []) {
      if (inDegree.has(ancestor)) {
        inDegree.set(ancestor, inDegree.get(ancestor)! + 1);
      }
    }
  }

  // Seed queue with nodes that no other node points to as ancestor (leaf revisions)
  // Sort by date descending within each level for stable, intuitive ordering
  const queue: string[] = [];
  for (const [rev, deg] of inDegree) {
    if (deg === 0) {
      queue.push(rev);
    }
  }
  queue.sort((a, b) => {
    const dateA = revs.get(a)?.date ?? "";
    const dateB = revs.get(b)?.date ?? "";
    return dateB.localeCompare(dateA);
  });

  const ordered: string[] = [];
  while (queue.length > 0) {
    const rev = queue.shift()!;
    ordered.push(rev);
    const revInfo = revs.get(rev)!;
    const nextBatch: string[] = [];
    for (const ancestor of revInfo.nearestAncestors ?? []) {
      if (!inDegree.has(ancestor)) continue;
      const newDeg = inDegree.get(ancestor)! - 1;
      inDegree.set(ancestor, newDeg);
      if (newDeg === 0) {
        nextBatch.push(ancestor);
      }
    }
    // Sort newly available nodes by date descending
    nextBatch.sort((a, b) => {
      const dateA = revs.get(a)?.date ?? "";
      const dateB = revs.get(b)?.date ?? "";
      return dateB.localeCompare(dateA);
    });
    queue.push(...nextBatch);
  }

  // Minimize edge crossings by swapping adjacent nodes when beneficial
  minimizeCrossings(ordered, revs);

  return ordered.map((rev) => {
    const revInfo = revs.get(rev)!;
    const names = revnames.get(rev);
    return {
      rev,
      revInfo,
      names: names ? Array.from(names) : [],
      shortRev: rev.substring(0, 8),
    };
  });
}

function isAncestorOf(
  a: string,
  b: string,
  revs: Map<string, RevInfo>,
  visited: Set<string> = new Set(),
): boolean {
  if (visited.has(b)) return false;
  visited.add(b);
  const info = revs.get(b);
  if (!info) return false;
  for (const ancestor of info.nearestAncestors ?? []) {
    if (ancestor === a) return true;
    if (isAncestorOf(a, ancestor, revs, visited)) return true;
  }
  return false;
}

function countCrossings(ordered: string[], revs: Map<string, RevInfo>): number {
  const pos = new Map<string, number>();
  for (let i = 0; i < ordered.length; i++) {
    pos.set(ordered[i], i);
  }

  // Collect all edges as [sourcePos, targetPos] (source < target since children before parents)
  const edges: [number, number][] = [];
  for (const rev of ordered) {
    const info = revs.get(rev)!;
    const srcPos = pos.get(rev)!;
    for (const ancestor of info.nearestAncestors ?? []) {
      const tgtPos = pos.get(ancestor);
      if (tgtPos !== undefined) {
        edges.push([srcPos, tgtPos]);
      }
    }
  }

  // Count visual crossings in the diagonal grid layout.
  // Edge (a→b) routes: vertical at col=3a from row=2a down to row=2b, then horizontal at row=2b to col=3b.
  // Two edges visually cross when one's vertical segment intersects another's horizontal segment.
  let crossings = 0;
  for (let i = 0; i < edges.length; i++) {
    for (let j = i + 1; j < edges.length; j++) {
      const [a1, b1] = edges[i];
      const [a2, b2] = edges[j];

      // Check if edge1's vertical (col=3*a1, rows 2*a1..2*b1) crosses edge2's horizontal (row=2*b2, cols 3*a2..3*b2)
      const v1Col = a1 * 3;
      const v1RowMin = Math.min(a1, b1) * 2;
      const v1RowMax = Math.max(a1, b1) * 2;
      const h2Row = b2 * 2;
      const h2ColMin = Math.min(a2, b2) * 3;
      const h2ColMax = Math.max(a2, b2) * 3;
      if (h2Row > v1RowMin && h2Row < v1RowMax && v1Col > h2ColMin && v1Col < h2ColMax) {
        crossings++;
      }

      // Check if edge2's vertical crosses edge1's horizontal
      const v2Col = a2 * 3;
      const v2RowMin = Math.min(a2, b2) * 2;
      const v2RowMax = Math.max(a2, b2) * 2;
      const h1Row = b1 * 2;
      const h1ColMin = Math.min(a1, b1) * 3;
      const h1ColMax = Math.max(a1, b1) * 3;
      if (h1Row > v2RowMin && h1Row < v2RowMax && v2Col > h1ColMin && v2Col < h1ColMax) {
        crossings++;
      }
    }
  }
  return crossings;
}

function isValidPosition(
  node: string,
  position: number,
  without: string[],
  revs: Map<string, RevInfo>,
): boolean {
  // In the "without" array (node removed), check that:
  // - All descendants of node (nodes that have node as ancestor) are before position
  // - All ancestors of node are at or after position
  for (let i = 0; i < without.length; i++) {
    const other = without[i];
    if (isAncestorOf(node, other, revs)) {
      // node is ancestor of other → other (descendant) must come before node
      if (i >= position) return false;
    }
    if (isAncestorOf(other, node, revs)) {
      // other is ancestor of node → other (ancestor) must come after node
      if (i < position) return false;
    }
  }
  return true;
}

function minimizeCrossings(
  ordered: string[],
  revs: Map<string, RevInfo>,
): void {
  // For each node, try removing it and reinserting at every valid position
  // to find the placement with fewest crossings
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < ordered.length; i++) {
      const node = ordered[i];
      const currentCrossings = countCrossings(ordered, revs);

      // Remove node temporarily
      const without = [...ordered.slice(0, i), ...ordered.slice(i + 1)];

      let bestPos = i;
      let bestCrossings = currentCrossings;

      for (let j = 0; j <= without.length; j++) {
        if (j === i) continue; // Skip current position
        if (!isValidPosition(node, j, without, revs)) continue;

        // Try inserting at position j
        const candidate = [...without.slice(0, j), node, ...without.slice(j)];
        const crossings = countCrossings(candidate, revs);
        if (crossings < bestCrossings) {
          bestCrossings = crossings;
          bestPos = j;
        }
      }

      if (bestPos !== i) {
        // Apply the best position
        ordered.splice(i, 1);
        ordered.splice(bestPos, 0, node);
        improved = true;
      }
    }
  }
}

function formatNodeLabel(node: NodeInfo, useColor: boolean): string {
  const parts: string[] = [];
  if (node.names.length > 0) {
    const nameStr = node.names.join(", ");
    parts.push(useColor ? COLORS.revName(nameStr) : nameStr);
  }
  parts.push(useColor ? COLORS.hash(node.shortRev) : node.shortRev);
  if (node.revInfo.message) {
    parts.push(
      useColor ? COLORS.message(node.revInfo.message) : node.revInfo.message,
    );
  }
  if (node.revInfo.date) {
    parts.push(useColor ? COLORS.date(node.revInfo.date) : node.revInfo.date);
  }
  return parts.join("  ");
}

function formatEdgeLabel(rev: string, ancestor: string): string {
  const commitCount = countCommitsBetween(rev, ancestor);
  const elidedCount = commitCount - 1;
  if (elidedCount > 0) {
    return "+" + elidedCount + " rev" + (elidedCount > 1 ? "s" : "");
  }
  return "";
}

// ASCII rendering

function setGridChar(
  grid: string[][],
  row: number,
  col: number,
  char: string,
): void {
  if (row < 0 || row >= grid.length || col < 0 || col >= grid[0].length) {
    return;
  }
  const current = grid[row][col];
  if (
    current === "o" ||
    current === "<" ||
    current === ">" ||
    current === "`" ||
    current === "."
  ) {
    return;
  }
  if (
    (current === "|" && char === "-") ||
    (current === "-" && char === "|")
  ) {
    grid[row][col] = "+";
  } else {
    grid[row][col] = char;
  }
}

function drawAsciiArrow(
  grid: string[][],
  sourcePos: [number, number],
  targetPos: [number, number],
): void {
  const [sourceRow, sourceCol] = sourcePos;
  const [targetRow, targetCol] = targetPos;
  const rowDelta = targetRow - sourceRow;
  const colDelta = targetCol - sourceCol;

  if (rowDelta === 0) {
    const startCol = Math.min(sourceCol, targetCol) + 1;
    const endCol = Math.max(sourceCol, targetCol) - 1;
    for (let col = startCol; col <= endCol; col++) {
      setGridChar(grid, sourceRow, col, "-");
    }
    if (colDelta > 0) {
      setGridChar(grid, targetRow, targetCol - 1, ">");
    } else {
      setGridChar(grid, targetRow, targetCol + 1, "<");
    }
  } else if (rowDelta > 0) {
    for (let row = sourceRow + 1; row < targetRow; row++) {
      setGridChar(grid, row, sourceCol, "|");
    }
    setGridChar(grid, targetRow, sourceCol, "`");
    for (let col = sourceCol + 1; col < targetCol; col++) {
      setGridChar(grid, targetRow, col, "-");
    }
    setGridChar(grid, targetRow, targetCol - 1, ">");
  } else {
    for (let row = sourceRow - 1; row > targetRow; row--) {
      setGridChar(grid, row, sourceCol, "|");
    }
    setGridChar(grid, targetRow, sourceCol, ".");
    for (let col = sourceCol - 1; col > targetCol + 1; col--) {
      setGridChar(grid, targetRow, col, "-");
    }
    setGridChar(grid, targetRow, targetCol + 1, "<");
  }
}

// Unicode rendering

function setFancyGridChar(
  grid: string[][],
  row: number,
  col: number,
  char: string,
): void {
  if (row < 0 || row >= grid.length || col < 0 || col >= grid[0].length) {
    return;
  }
  const current = grid[row][col];
  if (
    current === UNICODE_CHARS.node ||
    current === UNICODE_CHARS.arrowLeft ||
    current === UNICODE_CHARS.arrowRight ||
    current === UNICODE_CHARS.cornerTopLeft ||
    current === UNICODE_CHARS.cornerTopRight ||
    current === UNICODE_CHARS.cornerBottomLeft ||
    current === UNICODE_CHARS.cornerBottomRight
  ) {
    return;
  }
  if (
    (current === UNICODE_CHARS.vertical &&
      char === UNICODE_CHARS.horizontal) ||
    (current === UNICODE_CHARS.horizontal && char === UNICODE_CHARS.vertical)
  ) {
    grid[row][col] = UNICODE_CHARS.cross;
  } else {
    grid[row][col] = char;
  }
}

function drawFancyArrow(
  grid: string[][],
  sourcePos: [number, number],
  targetPos: [number, number],
): void {
  const [sourceRow, sourceCol] = sourcePos;
  const [targetRow, targetCol] = targetPos;
  const rowDelta = targetRow - sourceRow;
  const colDelta = targetCol - sourceCol;

  if (rowDelta === 0) {
    const startCol = Math.min(sourceCol, targetCol) + 1;
    const endCol = Math.max(sourceCol, targetCol) - 1;
    for (let col = startCol; col <= endCol; col++) {
      setFancyGridChar(grid, sourceRow, col, UNICODE_CHARS.horizontal);
    }
    if (colDelta > 0) {
      setFancyGridChar(grid, targetRow, targetCol - 1, UNICODE_CHARS.arrowRight);
    } else {
      setFancyGridChar(grid, targetRow, targetCol + 1, UNICODE_CHARS.arrowLeft);
    }
  } else if (rowDelta > 0) {
    for (let row = sourceRow + 1; row < targetRow; row++) {
      setFancyGridChar(grid, row, sourceCol, UNICODE_CHARS.vertical);
    }
    setFancyGridChar(grid, targetRow, sourceCol, UNICODE_CHARS.cornerBottomLeft);
    for (let col = sourceCol + 1; col < targetCol; col++) {
      setFancyGridChar(grid, targetRow, col, UNICODE_CHARS.horizontal);
    }
    setFancyGridChar(grid, targetRow, targetCol - 1, UNICODE_CHARS.arrowRight);
  } else {
    for (let row = sourceRow - 1; row > targetRow; row--) {
      setFancyGridChar(grid, row, sourceCol, UNICODE_CHARS.vertical);
    }
    setFancyGridChar(grid, targetRow, sourceCol, UNICODE_CHARS.cornerTopRight);
    for (let col = sourceCol - 1; col > targetCol + 1; col--) {
      setFancyGridChar(grid, targetRow, col, UNICODE_CHARS.horizontal);
    }
    setFancyGridChar(grid, targetRow, targetCol + 1, UNICODE_CHARS.arrowLeft);
  }
}

function colorizeGrid(line: string): string {
  let colorized = line;
  const chars = UNICODE_CHARS;
  const edgeColor = COLORS.edge;
  const nodeColor = COLORS.node;

  colorized = colorized.replaceAll(chars.node, nodeColor(chars.node));
  for (const ch of [
    chars.arrowLeft,
    chars.arrowRight,
    chars.horizontal,
    chars.vertical,
    chars.cornerTopLeft,
    chars.cornerTopRight,
    chars.cornerBottomLeft,
    chars.cornerBottomRight,
    chars.cross,
  ]) {
    colorized = colorized.replaceAll(ch, edgeColor(ch));
  }
  return colorized;
}

function renderGrid(
  graph: RevisionGraph,
  fancy: boolean,
): string {
  const nodes = getOrderedNodes(graph);
  if (nodes.length === 0) return "";

  const nodeCount = nodes.length;
  const gridWidth = (nodeCount - 1) * 3 + 1;
  const gridHeight = (nodeCount - 1) * 2 + 1;

  const grid: string[][] = [];
  for (let row = 0; row < gridHeight; row++) {
    grid[row] = Array.from({ length: gridWidth }, () => " ");
  }

  // Place nodes at diagonal positions
  const nodePositions = new Map<string, [number, number]>();
  const nodeByIndex = new Map<number, NodeInfo>();
  for (let i = 0; i < nodes.length; i++) {
    const col = i * 3;
    const row = i * 2;
    grid[row][col] = fancy ? UNICODE_CHARS.node : "o";
    nodePositions.set(nodes[i].rev, [row, col]);
    nodeByIndex.set(i, nodes[i]);
  }

  // Draw arrows for nearest ancestor edges
  // Collect edge labels per source node (row after the node)
  const edgeLabelsByNode = new Map<number, string[]>();
  for (const node of nodes) {
    const sourcePos = nodePositions.get(node.rev);
    if (!sourcePos) continue;
    for (const ancestor of node.revInfo.nearestAncestors ?? []) {
      const targetPos = nodePositions.get(ancestor);
      if (!targetPos) continue;
      if (fancy) {
        drawFancyArrow(grid, sourcePos, targetPos);
      } else {
        drawAsciiArrow(grid, sourcePos, targetPos);
      }
      const label = formatEdgeLabel(node.rev, ancestor);
      if (label) {
        const nodeRow = sourcePos[0];
        const existing = edgeLabelsByNode.get(nodeRow);
        if (existing) {
          existing.push(label);
        } else {
          edgeLabelsByNode.set(nodeRow, [label]);
        }
      }
    }
  }

  // Convert grid to strings with node labels
  const lines: string[] = [];
  for (let row = 0; row < gridHeight; row++) {
    let line = grid[row].join("");

    const nodeIndex = Math.floor(row / 2);
    if (row % 2 === 0 && nodeIndex < nodes.length) {
      const label = formatNodeLabel(nodes[nodeIndex], fancy);
      line += "  " + label;
    } else {
      // Show edge labels on the row directly below their source node
      const nodeRow = row - 1;
      const labels = edgeLabelsByNode.get(nodeRow);
      if (labels && labels.length > 0) {
        const joined = labels.join(", ");
        const paddedLabel = fancy ? COLORS.edgeLabel(joined) : joined;
        line += "  " + paddedLabel;
      }
    }

    if (fancy) {
      line = colorizeGrid(line);
    }
    lines.push(line.trimEnd());
  }

  return lines.join("\n");
}

export function renderFancy(graph: RevisionGraph): string {
  return renderGrid(graph, true);
}

export function renderAscii(graph: RevisionGraph): string {
  return renderGrid(graph, false);
}
