// Prints an HTML page to PDF at the page size its CSS asks for (@page size), with
// backgrounds. Chrome's own --print-to-pdf switch ignores @page size and prints Letter,
// so this talks to Chrome over its DevTools protocol instead. No packages: Node 22 or
// later has WebSocket built in.
//
//   node print.mjs <browser.exe> <page.html> <out.pdf>

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [browserPath, page, out] = process.argv.slice(2);
if (!browserPath || !page || !out) {
  console.error("usage: node print.mjs <browser.exe> <page.html> <out.pdf>");
  process.exit(2);
}

const profile = mkdtempSync(join(tmpdir(), "pamphlet-print-"));
const chrome = spawn(
  browserPath,
  ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank"],
  { stdio: ["ignore", "ignore", "pipe"] }
);

const endpoint = await new Promise((done, fail) => {
  let text = "";
  const timer = setTimeout(() => fail(new Error("Chrome did not start")), 20000);
  chrome.stderr.on("data", (chunk) => {
    text += chunk;
    const found = text.match(/DevTools listening on (ws:\/\/\S+)/);
    if (found) {
      clearTimeout(timer);
      done(found[1]);
    }
  });
  chrome.on("exit", () => fail(new Error(`Chrome exited early:\n${text}`)));
});

const socket = new WebSocket(endpoint);
await new Promise((done) => socket.addEventListener("open", done, { once: true }));

let nextId = 0;
const waiting = new Map();
const listeners = [];
socket.addEventListener("message", (event) => {
  const message = JSON.parse(event.data);
  if (message.id !== undefined && waiting.has(message.id)) {
    const { done, fail } = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) fail(new Error(message.error.message));
    else done(message.result);
  } else if (message.method) {
    for (const listener of listeners) listener(message);
  }
});

function send(method, params = {}, sessionId) {
  const id = ++nextId;
  socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  return new Promise((done, fail) => waiting.set(id, { done, fail }));
}

function once(method, sessionId) {
  return new Promise((done) => {
    const listener = (message) => {
      if (message.method === method && message.sessionId === sessionId) {
        listeners.splice(listeners.indexOf(listener), 1);
        done(message.params);
      }
    };
    listeners.push(listener);
  });
}

try {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Page.enable", {}, sessionId);
  const loaded = once("Page.loadEventFired", sessionId);
  await send("Page.navigate", { url: pathToFileURL(resolve(page)).href }, sessionId);
  await loaded;
  // Fonts and images must be in before printing, or the PDF holds the fallback font.
  await send(
    "Runtime.evaluate",
    {
      expression:
        "Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))]).then(() => document.images.length)",
      awaitPromise: true,
    },
    sessionId
  );
  const broken = await send(
    "Runtime.evaluate",
    { expression: "[...document.images].filter((i) => !i.naturalWidth).map((i) => i.getAttribute('src'))", returnByValue: true },
    sessionId
  );
  if (broken.result.value.length) throw new Error(`Images did not load: ${broken.result.value.join(", ")}`);
  // A panel clips what does not fit (overflow: hidden), so text that runs long would vanish
  // from the print without a word. Refuse to print instead.
  const overflowing = await send(
    "Runtime.evaluate",
    {
      expression:
        "[...document.querySelectorAll('.panel')].map((p, i) => [i + 1, p.scrollHeight - p.clientHeight]).filter(([, over]) => over > 1).map(([i, over]) => `panel ${i} by ${over}px`)",
      returnByValue: true,
    },
    sessionId
  );
  if (overflowing.result.value.length) throw new Error(`Text runs off the page: ${overflowing.result.value.join(", ")}`);

  const { data } = await send(
    "Page.printToPDF",
    {
      preferCSSPageSize: true,
      printBackground: true,
      marginTop: 0,
      marginBottom: 0,
      marginLeft: 0,
      marginRight: 0,
      displayHeaderFooter: false,
    },
    sessionId
  );
  writeFileSync(out, Buffer.from(data, "base64"));
  await send("Browser.close").catch(() => {});
} finally {
  socket.close();
  const exited = new Promise((done) => (chrome.exitCode !== null ? done() : chrome.once("exit", done)));
  chrome.kill();
  await Promise.race([exited, new Promise((done) => setTimeout(done, 5000))]);
  // Chrome's helper processes can hold the profile a moment longer; a leftover temp
  // folder is not worth failing the print for.
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  } catch {
    console.error(`note: could not remove ${profile}`);
  }
}
