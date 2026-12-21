import { test, describe, beforeEach, afterEach } from "node:test";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { nowIso } from "../src/nowIso.mjs";
import { loadState, saveState, completedFixIds, recordEffect, hasCompletedFix } from "../src/state.mjs";
import { readJsonl } from "../src/log.mjs";

function assertEqual(actual, expected, msg) {
  if (actual !== expected) throw new Error(`${msg || ""}: expected ${expected}, got ${actual}`);
}

function assertOk(condition, msg) {
  if (!condition) throw new Error(`${msg || ""}: expected truthy`);
}

describe("state module", () => {
  let tempDir;

  beforeEach(() => {
    tempDir = mkdtempSync("/tmp/rms-test-");
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe("loadState", () => {
    test("returns default state when directory missing", () => {
      const state = loadState(tempDir);
      assertEqual(state.startedAt, null, "startedAt should be null");
      assertEqual(state.finishedAt, null, "finishedAt should be null");
      assertEqual(state.cyclesCompleted, 0, "cyclesCompleted should be 0");
      assertEqual(state.lastCycleStartedAt, null, "lastCycleStartedAt should be null");
      assertEqual(state.resumedCount, 0, "resumedCount should be 0");
    });

    test("returns parsed state from existing state.json", () => {
      const statePath = join(tempDir, "state.json");
      writeFileSync(statePath, JSON.stringify({ startedAt: "2024-01-01T00:00:00.000Z", cyclesCompleted: 5 }));
      const state = loadState(tempDir);
      assertEqual(state.startedAt, "2024-01-01T00:00:00.000Z", "startedAt should match");
      assertEqual(state.cyclesCompleted, 5, "cyclesCompleted should be 5");
    });

    test("returns default state when state.json is corrupt", () => {
      const statePath = join(tempDir, "state.json");
      writeFileSync(statePath, "not valid json");
      const state = loadState(tempDir);
      assertOk(state.startedAt === null, "startedAt should be null on corrupt");
    });
  });

  describe("saveState", () => {
    test("saves state and can be loaded back", () => {
      const state = { startedAt: nowIso(), cyclesCompleted: 3 };
      saveState(tempDir, state);
      const loaded = loadState(tempDir);
      assertEqual(loaded.cyclesCompleted, 3, "cyclesCompleted should be 3");
    });
  });

  describe("completedFixIds", () => {
    test("returns empty set when effects.jsonl missing", () => {
      const ids = completedFixIds(tempDir);
      assertEqual(ids.size, 0, "should return empty set");
    });

    test("returns fixIds from effects.jsonl entries with op===fix", () => {
      const effectsPath = join(tempDir, "effects.jsonl");
      writeFileSync(effectsPath, '{"op":"fix","fixId":"f1"}\n{"op":"fix","fixId":"f2"}\n{"op":"other","fixId":"f3"}\n');
      const ids = completedFixIds(tempDir);
      assertEqual(ids.size, 2, "should have 2 fixIds");
      assertOk(ids.has("f1"), "should have f1");
      assertOk(ids.has("f2"), "should have f2");
      assertOk(!ids.has("f3"), "should not have f3");
    });
  });

  describe("recordEffect", () => {
    test("appends effect with timestamp to effects.jsonl", () => {
      recordEffect(tempDir, { op: "fix", fixId: "test-fix" });
      const effectsPath = join(tempDir, "effects.jsonl");
      const content = readFileSync(effectsPath, "utf-8");
      if (content.length === 0) throw new Error("effects.jsonl should have content");
      const entries = readJsonl(effectsPath);
      if (entries.length !== 1) throw new Error(`should have 1 entry, got ${entries.length}`);
      if (entries[0].op !== "fix") throw new Error(`op should be fix, got ${entries[0].op}`);
      if (entries[0].fixId !== "test-fix") throw new Error(`fixId should be test-fix, got ${entries[0].fixId}`);
      if (entries[0].at === undefined) throw new Error("at should be defined");
    });
  });

  describe("hasCompletedFix", () => {
    test("returns false when no fixes recorded", () => {
      const result = hasCompletedFix(tempDir, "any-fix");
      assertOk(result === false, "should return false");
    });

    test("returns true after recording the fixId", () => {
      recordEffect(tempDir, { op: "fix", fixId: "unique-fix" });
      const result = hasCompletedFix(tempDir, "unique-fix");
      assertOk(result === true, "should return true");
    });

    test("returns false for unrelated fixId", () => {
      recordEffect(tempDir, { op: "fix", fixId: "fix-a" });
      const result = hasCompletedFix(tempDir, "fix-b");
      assertOk(result === false, "should return false for unrelated fixId");
    });
  });

  describe("completedFixIds idempotency", () => {
    test("recording same fixId twice still yields one entry in the Set", () => {
      const effectsPath = join(tempDir, "effects.jsonl");
      writeFileSync(effectsPath, '{"op":"fix","fixId":"same-fix"}\n{"op":"fix","fixId":"same-fix"}\n');
      const ids = completedFixIds(tempDir);
      assertEqual(ids.size, 1, "should have only 1 unique fixId");
      assertOk(ids.has("same-fix"), "should have same-fix");
    });
  });
});