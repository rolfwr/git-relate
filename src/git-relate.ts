#!/usr/bin/env node
import { Command } from "commander";
import { buildRevisionGraph } from "./graph.js";
import { renderDot } from "./render-dot.js";
import { renderFancy, renderAscii, hasTerminalCapabilities } from "./render-text.js";
import { renderImage, canRenderInlineImage } from "./render-image.js";

const program = new Command();

program
  .name("git-relate")
  .description("Visualize relationships between git revisions")
  .argument("<revs...>", "two or more git revisions to compare")
  .option("--dot", "output Graphviz DOT format to stdout")
  .option("-a, --ascii", "output plain ASCII graph")
  .option("-u, --unicode", "output Unicode graph with colors")
  .option("-d, --display", "render and display graph as an image")
  .action((revs: string[], opts: { dot?: boolean; ascii?: boolean; unicode?: boolean; display?: boolean }) => {
    const graph = buildRevisionGraph(revs);

    if (opts.dot) {
      console.log(renderDot(graph));
    } else if (opts.ascii) {
      console.log(renderAscii(graph));
    } else if (opts.unicode) {
      console.log(renderFancy(graph));
    } else if (opts.display) {
      renderImage(graph);
    } else if (canRenderInlineImage()) {
        // Auto-detect: use inline image if available, otherwise text
        renderImage(graph);
      } else {
        const caps = hasTerminalCapabilities();
        if (caps.unicode) {
          console.log(renderFancy(graph));
        } else {
          console.log(renderAscii(graph));
        }
      }
  });

program.parse();
