import assert from "node:assert/strict";
import test from "node:test";
import { saveTimelineWorkbook } from "../src/utilities/timeline/think-workbook.ts";

test("Timeline export recovers from lost puts and reads without replacing the first object", async () => {
  let object, writeCount = 0, fault = "before-put";
  const bucket = {
    async get() {
      if (object && fault === "read-back") { fault = ""; throw new Error("read-back"); }
      return object ?? null;
    },
    async put(_key, bytes, options) {
      assert.equal(options.onlyIf.etagDoesNotMatch, "*");
      if (fault === "before-put") { fault = ""; throw new Error("before-put"); }
      if (object) return null;
      writeCount++;
      object = { size: bytes.length, customMetadata: options.customMetadata, arrayBuffer: async () => bytes.buffer };
      if (fault === "lost-put") { fault = ""; throw new Error("lost-put"); }
      return object;
    }
  };
  const attempt = (payload, byte) => saveTimelineWorkbook(bucket, "test", payload, async () => Uint8Array.of(byte), () => {});
  await assert.rejects(attempt("same", 1), /before-put/);
  fault = "lost-put";
  await assert.rejects(attempt("same", 2), /lost-put/);
  fault = "read-back";
  await assert.rejects(attempt("same", 3), /read-back/);
  const [a, b] = await Promise.all([attempt("same", 4), attempt("same", 5)]);
  assert.deepEqual(a, b);
  assert.equal(writeCount, 1);
  assert.equal(new Uint8Array(await object.arrayBuffer())[0], 2);
  await assert.rejects(attempt("changed", 6), /read-back failed/);
  object = undefined;
  const [first, second] = await Promise.all([attempt("racing", 7), attempt("racing", 8)]);
  assert.deepEqual(first, second);
  assert.equal(writeCount, 2, "concurrent recovery creates exactly one new object");
});
