import { execSync } from "node:child_process";

export interface RevInfo {
  ancestors: Set<string>;
  nearestAncestors?: string[];
  date?: string;
  message?: string;
}

export interface RevisionGraph {
  revs: Map<string, RevInfo>;
  revnames: Map<string, Set<string>>;
}

function gitExec(command: string): string {
  try {
    return execSync(command, { stdio: ["pipe", "pipe", "pipe"] })
      .toString("utf-8")
      .trim();
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    throw new Error(`git command failed: ${command}\n${message}`);
  }
}

export function gitRevParse(rev: string): string {
  return gitExec(`git rev-parse ${rev}`);
}

export function findCommonAncestor(rev1: string, rev2: string): string {
  return gitExec(`git merge-base ${rev1} ${rev2}`);
}

export function getCommitDate(rev: string): string {
  return gitExec(`git show -s --format=%ci ${rev}`);
}

export function getCommitMessage(rev: string): string {
  const fullMessage = gitExec(`git show -s --format=%s ${rev}`);
  return fullMessage.substring(0, 30);
}

export function countCommitsBetween(rev1: string, rev2: string): number {
  const output = gitExec(`git rev-list --count ${rev1} ^${rev2}`);
  return parseInt(output, 10);
}

function invariant(
  condition: unknown,
  message: string,
): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

export function buildRevisionGraph(args: string[]): RevisionGraph {
  if (args.length < 2) {
    console.error("Error: at least two revisions are required.");
    process.exit(1);
  }

  let todoRevs: string[] = [];
  const revnames = new Map<string, Set<string>>();

  for (const revName of args) {
    const rev = gitRevParse(revName);
    if (rev !== revName) {
      let names = revnames.get(rev);
      if (!names) {
        names = new Set();
        revnames.set(rev, names);
      }
      names.add(revName);
    }
    todoRevs.push(rev);
  }

  const revs = new Map<string, RevInfo>();
  const pending = new Set<string>(todoRevs);
  const mergeBaseCache = new Map<string, string>();

  function cachedFindCommonAncestor(a: string, b: string): string {
    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
    let result = mergeBaseCache.get(key);
    if (result === undefined) {
      result = findCommonAncestor(a, b);
      mergeBaseCache.set(key, result);
    }
    return result;
  }

  while (todoRevs.length > 0) {
    const batch = todoRevs;
    todoRevs = [];

    for (const newRev of batch) {
      pending.delete(newRev);
      const ancestors = new Set<string>();
      for (const [existingRev, existingRevInfo] of revs) {
        const commonAncestor = cachedFindCommonAncestor(newRev, existingRev);
        if (commonAncestor !== newRev) {
          ancestors.add(commonAncestor);
        }
        if (commonAncestor !== existingRev) {
          existingRevInfo.ancestors.add(commonAncestor);
        }
        if (!revs.has(commonAncestor) && !pending.has(commonAncestor)) {
          todoRevs.push(commonAncestor);
          pending.add(commonAncestor);
        }
      }

      const date = getCommitDate(newRev);
      const message = getCommitMessage(newRev);
      revs.set(newRev, { ancestors, date, message });
    }
  }

  // Find the nearest ancestor for each revision
  for (const revInfo of revs.values()) {
    const seenOnce = new Set<string>();
    const seenMultiple = new Set<string>();

    let todoAncestors = Array.from(revInfo.ancestors);
    while (todoAncestors.length > 0) {
      const batch = todoAncestors;
      todoAncestors = [];

      for (const ancestor of batch) {
        if (seenOnce.has(ancestor)) {
          seenOnce.delete(ancestor);
          seenMultiple.add(ancestor);
        } else if (!seenMultiple.has(ancestor)) {
          seenOnce.add(ancestor);
          const ancestorInfo = revs.get(ancestor);
          invariant(ancestorInfo, "Ancestor info not found");
          todoAncestors.push(...Array.from(ancestorInfo.ancestors));
        }
      }
    }
    revInfo.nearestAncestors = Array.from(seenOnce);
  }

  return { revs, revnames };
}
