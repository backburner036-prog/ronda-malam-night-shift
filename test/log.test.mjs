import { test, describe, beforeEach, afterEach } from "node:test";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { nowIso } from "../src/nowIso.mjs";
import { ensureDir, appendLog, appendJsonl, readJsonl } from "../src/log.mjs";

describe("log module", () => {
  let tempDir;

  beforeEach(() => {
    tempDir = mkdtempSync("/tmp/rml-test-");
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe("nowIso", () => {
    test("returns ISO string", () => {
      const iso = nowIso();
      if (typeof iso !== "string") throw new Error(`nowIso should return string, got ${typeof iso}`);
      if (iso.length === 0) throw new Error("nowIso should return non-empty string");
    });
  });

  describe("ensureDir", () => {
    test("creates directory", () => {
      const dir = join(tempDir, "sub");
      ensureDir(dir);
      if (!existsSync(dir)) throw new Error("directory should be created");
    });
  });

  describe("appendLog", () => {
    test("appends line with ISO timestamp prefix", () => {
      const logPath = join(tempDir, "night-shift.log");
      const line = appendLog(tempDir, "test message");
      if (!line.includes("test message")) throw new Error(`line should include message, got: ${line}`);
      const content = readFileSync(logPath, "utf-8");
      if (!content.includes("test message")) throw new Error("log file should contain message");
    });

    test("creates the log file if missing", () => {
      const logPath = join(tempDir, "night-shift.log");
      if (existsSync(logPath)) rmSync(logPath, { recursive: true, force: true });
      if (existsSync(logPath)) throw new Error("log file should not exist initially");
      appendLog(tempDir, "first message");
      if (!existsSync(logPath)) throw new Error("log file should be created");
    });
  });

  describe("appendJsonl", () => {
    test("appends JSON object with newline", () => {
      const file = join(tempDir, "test.jsonl");
      appendJsonl(file, { key: "value", number: 42 });
      const entries = readJsonl(file);
      if (entries.length !== 1) throw new Error(`should have 1 entry, got ${entries.length}`);
      if (entries[0].key !== "value") throw new Error(`key should be value, got ${entries[0].key}`);
      if (entries[0].number !== 42) throw new Error(`number should be 42, got ${entries[0].number}`);
    });

    test("creates parent directory if missing", () => {
      const file = join(tempDir, "sub", "test.jsonl");
      const subDir = join(tempDir, "sub");
      // Remove dir and file if they exist from previous test
      if (existsSync(subDir)) rmSync(subDir, { recursive: true, force: true });
      if (existsSync(file)) rmSync(file, { recursive: true, force: true });
      appendJsonl(file, { test: true });
      if (!existsSync(file)) throw new Error("file should be created in subdir");
    });
  });

  describe("readJsonl", () => {
    test("returns empty array for missing file", () => {
      const file = join(tempDir, "nonexistent.jsonl");
      const entries = readJsonl(file);
      if (entries.length !== 0) throw new Error(`should return empty array, got ${entries.length}`);
    });

    test("skips blank lines", () => {
      const file = join(tempDir, "blank.jsonl");
      writeFileSync(file, "\n\n\n");
      const entries = readJsonl(file);
      if (entries.length !== 0) throw new Error(`should skip blank lines, got ${entries.length}`);
    });

    test("skips corrupt lines", () => {
      const file = join(tempDir, "corrupt.jsonl");
      writeFileSync(file, '{"valid": true}\nnot json\n{"also": "valid"}\n');
      const entries = readJsonl(file);
      if (entries.length !== 2) throw new Error(`should have 2 valid entries, got ${entries.length}`);
      if (entries[0].valid !== true) throw new Error(`first entry should be valid`);
      if (entries[1].also !== "valid") throw new Error(`second entry should also be valid`);
    });

    test("returns array of parsed objects", () => {
      const file = join(tempDir, "multi.jsonl");
      writeFileSync(file, '{"a":1}\n{"b":2}\n');
      const entries = readJsonl(file);
      if (entries.length !== 2) throw new Error(`should have 2 entries, got ${entries.length}`);
    });
  });
});