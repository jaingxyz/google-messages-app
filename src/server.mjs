#!/usr/bin/env node
// MCP server exposing Google Messages tools. Communicates over stdio, so NOTHING
// may be written to stdout except the MCP protocol — all logging uses stderr.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { Messages } from "./messages.mjs";

// Headed by default. The Messages web SPA has historically crashed or rendered
// incorrectly under true headless Chromium (no display). Set GM_HEADLESS=true
// (or "1" or "new") to experiment with headless mode. This is **unsupported** —
// success is not guaranteed. See messages.mjs for extra launch flags and README
// for caveats. The profile lock handling still applies (only one instance).
const headlessEnv = process.env.GM_HEADLESS || process.env.HEADLESS || "";
const headless =
  headlessEnv === "true" || headlessEnv === "1" ? true : headlessEnv === "new" ? "new" : false;

console.error(
  `[google-messages-mcp] launching with headless=${headless} (GM_HEADLESS env=${JSON.stringify(process.env.GM_HEADLESS || null)}). In headed mode the browser window is placed far off-screen so navigation is invisible.`,
);

const messages = new Messages({ headless });

const server = new McpServer({ name: "google-messages", version: "1.0.0" });

const text = (obj) => ({
  content: [{ type: "text", text: typeof obj === "string" ? obj : JSON.stringify(obj, null, 2) }],
});
const fail = (e) => ({
  content: [{ type: "text", text: `Error: ${e.message || e}` }],
  isError: true,
});

server.tool(
  "pairing_status",
  "Check whether the Google Messages web session is paired with your phone. Call this first if other tools fail.",
  {},
  async () => {
    try {
      return text(await messages.pairingStatus());
    } catch (e) {
      return fail(e);
    }
  },
);

server.tool(
  "list_conversations",
  "List conversation threads, newest first (name, last-message snippet, unread flag, and " +
    "the row's timestamp as the UI shows it: a time today, a weekday this week, else a date). " +
    "Reaching older threads scrolls the list, so a large limit takes longer.",
  {
    limit: z.number().int().min(1).max(500).default(20).describe("Max threads to return"),
  },
  async ({ limit }) => {
    try {
      return text(await messages.listConversations(limit));
    } catch (e) {
      return fail(e);
    }
  },
);

server.tool(
  "read_conversation",
  "Read recent messages in a conversation, identified by its EXACT thread name (as shown in list_conversations).",
  {
    name: z
      .string()
      .trim()
      .min(1)
      .describe("Exact conversation name from list_conversations (case-insensitive)"),
    limit: z.number().int().min(1).max(100).default(30).describe("Max messages to return"),
  },
  async ({ name, limit }) => {
    try {
      return text(await messages.readConversation(name, limit));
    } catch (e) {
      return fail(e);
    }
  },
);

server.tool(
  "send_message",
  "Send an SMS/RCS message. `to` is matched against existing threads by EXACT name; if none matches it starts a new chat (use a phone number for new recipients). Returns an error if the send can't be confirmed.",
  {
    to: z
      .string()
      .trim()
      .min(1)
      .describe("Exact existing thread name, or a phone number for a new chat"),
    text: z.string().describe("Message body"),
  },
  async ({ to, text: body }) => {
    try {
      return text(await messages.sendMessage(to, body));
    } catch (e) {
      return fail(e);
    }
  },
);

server.tool(
  "search_messages",
  "Search the loaded conversation list by name and last-message snippet (case-insensitive). Note: Messages web has no full-text search, so this only covers currently-loaded threads' names/snippets, not full message history.",
  {
    query: z.string().describe("Text to search for"),
    limit: z.number().int().min(1).max(50).default(20),
  },
  async ({ query, limit }) => {
    try {
      return text(await messages.search(query, limit));
    } catch (e) {
      return fail(e);
    }
  },
);

server.tool(
  "delete_conversation",
  "Move a conversation to Trash (recoverable from the Messages Trash folder), matched by its EXACT name. Refuses on ambiguity. Destructive — only call with clear user intent.",
  {
    name: z
      .string()
      .trim()
      .min(1)
      .describe("Exact conversation name from list_conversations (case-insensitive)"),
  },
  async ({ name }) => {
    try {
      return text(await messages.deleteConversation(name));
    } catch (e) {
      return fail(e);
    }
  },
);

server.tool(
  "debug_snapshot",
  "Maintenance: dump the live page URL/title and how many elements each selector matches. Use this to fix selectors when the UI changes.",
  {},
  async () => {
    try {
      return text(await messages.debugSnapshot());
    } catch (e) {
      return fail(e);
    }
  },
);

process.on("SIGINT", async () => {
  await messages.close();
  process.exit(0);
});
process.on("SIGTERM", async () => {
  await messages.close();
  process.exit(0);
});

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("[google-messages-mcp] server ready on stdio");
