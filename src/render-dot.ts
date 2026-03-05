import { countCommitsBetween } from "./graph.js";
import type { RevisionGraph } from "./graph.js";

function getNodeDecl(
  revnames: Map<string, Set<string>>,
  rev: string,
  date?: string,
  message?: string,
): string {
  const names = revnames.get(rev);
  const nameList = names ? Array.from(names) : [];
  const shortRev = rev.substring(0, 8);
  const lines = [...nameList, shortRev];
  if (message) {
    lines.push(message.length > 30 ? message.substring(0, 29) + "…" : message);
  }
  if (date) {
    lines.push(date);
  }
  const label = lines.join("\n");
  return (
    "z" +
    shortRev +
    " [label=" +
    JSON.stringify(label + "\n").replaceAll(String.raw`\n`, String.raw`\l`) +
    ', shape=box, style="rounded, filled", fontname="Noto Sans", fillcolor="#ccddff", margin="0.2"]'
  );
}

export function renderDot(graph: RevisionGraph): string {
  const { revs, revnames } = graph;
  const lines: string[] = [];
  lines.push("digraph G {\n pad=0.5\n");
  for (const [rev, revInfo] of revs) {
    lines.push(
      "  " + getNodeDecl(revnames, rev, revInfo.date, revInfo.message) + ";",
    );
    for (const ancestor of revInfo.nearestAncestors ?? []) {
      const commitCount = countCommitsBetween(rev, ancestor);
      const elidedCount = commitCount - 1;
      let edgeLabel = "";
      if (elidedCount > 0) {
        edgeLabel =
          ' [label="+' +
          elidedCount +
          " rev" +
          (elidedCount > 1 ? "s" : "") +
          '", fontname="Noto Sans"]';
      }
      lines.push(
        "  z" +
          rev.substring(0, 8) +
          " -> " +
          "z" +
          ancestor.substring(0, 8) +
          edgeLabel +
          ";",
      );
    }
  }
  lines.push("}");
  return lines.join("\n");
}
