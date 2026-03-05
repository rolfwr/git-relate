import { describe, it, beforeAll, afterAll, expect } from "vitest";
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const gitRelateBin = resolve(__dirname, "..", "dist", "git-relate.js");

function git(cmd: string, cwd: string): string {
  return execSync(`git ${cmd}`, {
    cwd,
    stdio: ["pipe", "pipe", "pipe"],
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@test.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@test.com",
    },
  })
    .toString("utf-8")
    .trim();
}

function runGitRelate(args: string, cwd: string): string {
  return execSync(`node ${gitRelateBin} ${args}`, {
    cwd,
    stdio: ["pipe", "pipe", "pipe"],
  })
    .toString("utf-8")
    .trim();
}

describe("git-relate", () => {
  let tmpDir: string;

  beforeAll(() => {
    tmpDir = mkdtempSync(join(tmpdir(), "git-relate-test-"));
    git("init", tmpDir);
    git("commit --allow-empty -m 'initial commit'", tmpDir);
    git("commit --allow-empty -m 'second commit'", tmpDir);
    git("branch feature", tmpDir);
    git("commit --allow-empty -m 'third commit on master'", tmpDir);
    git("checkout feature", tmpDir);
    git("commit --allow-empty -m 'first commit on feature'", tmpDir);
  });

  afterAll(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  describe("--dot option", () => {
    it("outputs valid DOT for two branches", () => {
      const output = runGitRelate("--dot master feature", tmpDir);
      expect(output).toMatch(/^digraph G \{/);
      expect(output).toMatch(/\}$/);
      expect(output).toContain("->");
    });

    it("includes branch names in output", () => {
      const output = runGitRelate("--dot master feature", tmpDir);
      expect(output).toContain("master");
      expect(output).toContain("feature");
    });

    it("includes commit messages in output", () => {
      const output = runGitRelate("--dot master feature", tmpDir);
      expect(output).toContain("second commit");
    });
  });

  describe("--ascii option", () => {
    it("outputs ASCII graph for two branches", () => {
      const output = runGitRelate("--ascii master feature", tmpDir);
      expect(output).toContain("o");
      expect(output).toContain("master");
      expect(output).toContain("feature");
    });

    it("includes commit messages", () => {
      const output = runGitRelate("--ascii master feature", tmpDir);
      expect(output).toContain("second commit");
    });
  });

  describe("error handling", () => {
    it("exits with error when given fewer than 2 args", () => {
      expect(() => runGitRelate("--dot master", tmpDir)).toThrow();
    });

    it("exits with error for invalid revision", () => {
      expect(() =>
        runGitRelate("--dot master nonexistent-branch", tmpDir),
      ).toThrow();
    });

    it("exits with error when run outside a git repo", () => {
      const nonGitDir = mkdtempSync(join(tmpdir(), "git-relate-nogit-"));
      try {
        expect(() => runGitRelate("--dot HEAD HEAD~1", nonGitDir)).toThrow();
      } finally {
        rmSync(nonGitDir, { recursive: true, force: true });
      }
    });
  });
});
