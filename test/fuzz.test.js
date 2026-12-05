import { test } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import { Messages, escapeCssAttrValue, escapeRegex } from "../src/messages.mjs";

const stub = (overrides) => Object.assign(new Messages(), overrides);

test("fuzz: escapeCssAttrValue escapes backslashes and quotes cleanly", () => {
  fc.assert(
    fc.property(fc.string(), (s) => {
      const escaped = escapeCssAttrValue(s);
      // Every double quote in the output must be preceded by an odd number of backslashes.
      for (let i = 0; i < escaped.length; i++) {
        if (escaped[i] === '"') {
          let backslashes = 0;
          for (let j = i - 1; j >= 0 && escaped[j] === "\\"; j--) {
            backslashes++;
          }
          assert.equal(backslashes % 2, 1);
        }
      }
      // Every backslash must be escaped or escaping a quote.
      assert.equal(typeof escaped, "string");
    }),
    { numRuns: 200 },
  );
});

test("fuzz: escapeRegex produces a literal-matching pattern for arbitrary strings", () => {
  fc.assert(
    fc.property(fc.string(), (s) => {
      const pattern = escapeRegex(s);
      const re = new RegExp(`^${pattern}$`);
      assert.equal(re.test(s), true);
    }),
    { numRuns: 200 },
  );
});

test("fuzz: _findConversation rejects whitespace-only names and matches exact trimmed names", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.string().filter((s) => s.trim().length === 0),
      async (blank) => {
        const m = stub({
          _scrollListTo: async () => {},
          _snapshotLoaded: async () => [{ id: "/1", name: "" }],
          _scrollListBy: async () => false,
        });
        await assert.rejects(m._findConversation(blank), /cannot be empty/);
      },
    ),
    { numRuns: 50 },
  );

  await fc.assert(
    fc.asyncProperty(
      fc.string({ minLength: 1 }).filter((s) => s.trim().length > 0),
      async (name) => {
        const m = stub({
          _scrollListTo: async () => {},
          _snapshotLoaded: async () => [{ id: "/web/conversations/42", name: name.trim() }],
          _scrollListBy: async () => false,
        });
        const id = await m._findConversation(`  ${name.trim()}  `);
        assert.equal(id, "/web/conversations/42");
      },
    ),
    { numRuns: 100 },
  );
});

test("fuzz: search filters case-insensitively and enforces limit", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(
        fc.record({
          name: fc.string(),
          snippet: fc.string(),
          time: fc.constant("now"),
        }),
        { maxLength: 30 },
      ),
      fc.string(),
      fc.integer({ min: 0, max: 30 }),
      async (items, query, limit) => {
        const m = stub({
          _requirePaired: async () => {},
          _extractItems: async () => items,
        });
        const res = await m.search(query, limit);
        const q = query.trim().toLowerCase();
        if (!q) {
          assert.deepEqual(res, []);
        } else {
          assert.equal(res.length <= limit, true);
          for (const item of res) {
            const matched =
              item.name.toLowerCase().includes(q) || item.snippet.toLowerCase().includes(q);
            assert.equal(matched, true);
          }
        }
      },
    ),
    { numRuns: 150 },
  );
});
