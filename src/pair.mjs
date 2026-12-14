#!/usr/bin/env node
// Interactive QR pairing helper: opens a visible Google Messages window, waits for
// phone pairing to complete, flushes session state, and closes Chromium so MCP clients
// (e.g. Claude Desktop / Garvis) can immediately open the shared profile without lock contention.

import { Messages } from "./messages.mjs";

const CONV_SELECTOR = "mws-conversation-list-item";
const QR_SELECTOR = "mw-qr-code, [data-e2e-qr-code], canvas[aria-label*='QR' i]";

const messages = new Messages({ headless: false, hideWindow: false });
const page = await messages.ensureReady();

if (messages.context) {
  messages.context.on("close", () => process.exit(0));
}

process.on("SIGINT", async () => {
  await messages.close();
  process.exit(0);
});

// Give an expired session a moment to redirect from cached /conversations to the QR screen.
await page.waitForTimeout(3000);

const initial = await messages.pairingStatus();
if (initial.paired) {
  console.error(
    "[pair] Session is currently paired. If you want to re-pair with a different phone, " +
      "unpair from the menu in the open window to bring up the QR code (or close the window if done).",
  );
  await page.waitForSelector(QR_SELECTOR, { timeout: 300_000 });
}

console.error(
  "[pair] QR code is visible in the Google Messages window — on your phone open " +
    "Google Messages -> Profile/menu -> Device pairing -> QR code scanner, scan it, " +
    "and tick 'Remember this computer'. Waiting up to 5 minutes...",
);

await page.waitForSelector(CONV_SELECTOR, { timeout: 300_000 });
// Allow IndexedDB / cookies to flush cleanly before releasing the profile lock.
await page.waitForTimeout(3000);
await messages.close();
console.error("[pair] Paired and saved! Window closed — your MCP client is ready to use.");
process.exit(0);
