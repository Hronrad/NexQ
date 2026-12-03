import assert from "node:assert/strict";

// Usage: node nexq-windows-smoke.mjs --port=9223 [--legacy-ru] [--settings] [--expect=de] [--verify-only] [--leave=de]
// Launch the isolated NexQ build with WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9223.
const args = new Map(process.argv.slice(2).map((arg) => arg.replace(/^--/, "").split("=", 2)));
const port = Number(args.get("port") ?? process.env.NEXQ_CDP_PORT ?? 9223);
assert(Number.isInteger(port) && port > 0 && port <= 65535, "Invalid loopback CDP port");
const endpoint = `http://127.0.0.1:${port}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const labels = ["launcher", "overlay"];
const preferences = ["en", "zh-CN", "ru", "de", "system"];
const selected = args.get("expect") ?? (args.has("legacy-ru") ? "ru" : undefined);
const clients = new Map();
assert(selected === undefined || preferences.includes(selected), "Invalid --expect preference");
assert(!args.has("leave") || preferences.includes(args.get("leave")), "Invalid --leave preference");

async function until(description, probe, ms = 15_000) {
  const deadline = Date.now() + ms;
  let last;
  while (Date.now() < deadline) {
    try {
      const result = await probe();
      if (result) return result;
    } catch (error) {
      last = error;
    }
    await sleep(200);
  }
  throw new Error(`Timed out: ${description}${last ? ` (${last.message})` : ""}`);
}

async function connect(rawUrl) {
  const url = new URL(rawUrl);
  assert.equal(url.protocol, "ws:", "Expected a local DevTools WebSocket");
  assert.equal(url.port, String(port), "Unexpected DevTools WebSocket port");
  // Use loopback even when the discovery response names localhost.
  url.hostname = "127.0.0.1";
  const socket = new WebSocket(url);
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("DevTools socket open timed out")), 3_000);
      socket.addEventListener("open", () => { clearTimeout(timer); resolve(); }, { once: true });
      socket.addEventListener("error", () => { clearTimeout(timer); reject(new Error("DevTools socket failed")); }, { once: true });
    });
  } catch (error) {
    socket.close();
    throw error;
  }
  let seq = 0;
  return {
    close: () => socket.close(),
    evaluate(expression) {
      const id = ++seq;
      return new Promise((resolve, reject) => {
        const done = (error, value) => {
          clearTimeout(timer);
          socket.removeEventListener("message", onMessage);
          error ? reject(error) : resolve(value);
        };
        const onMessage = (event) => {
          const response = JSON.parse(event.data);
          if (response.id !== id) return;
          const error = response.error?.message ?? response.result?.exceptionDetails?.exception?.description;
          if (error || response.result?.exceptionDetails) {
            return done(new Error(error ?? response.result.exceptionDetails.text));
          }
          done(null, response.result?.result?.value);
        };
        const timer = setTimeout(() => done(new Error("DevTools evaluation timed out")), 5_000);
        socket.addEventListener("message", onMessage);
        try {
          socket.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
        } catch (error) {
          done(error);
        }
      });
    },
  };
}

const identity = `(() => ({
  label: window.__TAURI__?.window?.getCurrentWindow()?.label,
  title: document.title, url: location.href, width: innerWidth, height: innerHeight, dpr: devicePixelRatio
}))()`;

const invoke = (client, command, params = {}) => client.evaluate(
  `window.__TAURI__.core.invoke(${JSON.stringify(command)}, ${JSON.stringify(params)})`,
);

async function assertHtmlLanguages(locale) {
  await Promise.all(labels.map((label) => until(
    `${label} document lang becomes ${locale}`,
    async () => (await clients.get(label).evaluate("document.documentElement.lang")) === locale,
  )));
}

const languageSelect = `Array.from(document.querySelectorAll("select")).find((select) =>
  ["system", "en", "zh-CN", "ru", "de"].every((id) => Array.from(select.options).some((option) => option.value === id)))`;

async function openNarrowSettings(launcher) {
  await invoke(launcher, "set_interface_language", { preference: "en" });
  await assertHtmlLanguages("en");
  await launcher.evaluate(`window.__TAURI__.window.getCurrentWindow().setSize(new window.__TAURI__.dpi.LogicalSize(700, 500))`);
  await launcher.evaluate(`window.__TAURI__.event.emit("tray_open_settings")`);
  await until("the launcher General settings button", () => launcher.evaluate(`(() => {
    const tab = Array.from(document.querySelectorAll('button[role="tab"]')).find((button) => button.textContent.trim() === "General");
    if (tab) tab.click();
    return Boolean(tab);
  })()`));
}

async function selectInNarrowSettings(launcher, preference) {
  const bounds = await until("language selector in General settings", () => launcher.evaluate(`(() => {
    const select = ${languageSelect};
    if (!select || !select.getClientRects().length || select.disabled) return null;
    select.scrollIntoView({ block: "nearest", inline: "nearest" });
    const { left, right, top, bottom, width, height } = select.getBoundingClientRect();
    const value = ${JSON.stringify(preference)};
    const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
    setValue.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
    return { left, right, top, bottom, width, height, viewportWidth: innerWidth, viewportHeight: innerHeight };
  })()`));
  assert(bounds.width > 0 && bounds.height > 0, "Language selector has an empty bounding box");
  assert(bounds.left >= -1 && bounds.right <= bounds.viewportWidth + 1, `Language selector clips horizontally: ${JSON.stringify(bounds)}`);
  assert(bounds.top >= -1 && bounds.bottom <= bounds.viewportHeight + 1, `Language selector clips vertically: ${JSON.stringify(bounds)}`);
  return until(`native language preference changes to ${preference}`, async () => {
    const state = await invoke(launcher, "get_interface_language");
    return state?.preference === preference ? state : false;
  });
}

try {
  await until("NexQ launcher and overlay at the WebView2 CDP endpoint", async () => {
    const response = await fetch(`${endpoint}/json/list`, { signal: AbortSignal.timeout(3_000) });
    assert(response.ok, `CDP discovery returned HTTP ${response.status}`);
    const targets = await response.json();
    for (const target of targets) {
      if (target.type !== "page" || !target.webSocketDebuggerUrl) continue;
      if (!/^NexQ\b/i.test(target.title) && !/^(tauri:|https?:\/\/(?:tauri\.localhost|localhost:\d+|127\.0\.0\.1:\d+)\b)/i.test(target.url)) continue;
      const client = await connect(target.webSocketDebuggerUrl);
      try {
        const window = await client.evaluate(identity);
        if (labels.includes(window?.label) && !clients.has(window.label)) {
          clients.set(window.label, client);
          console.log("WINDOW", JSON.stringify(window));
        } else client.close();
      } catch (error) {
        client.close();
        throw error;
      }
    }
    return labels.every((label) => clients.has(label));
  }, 35_000);
  const launcher = clients.get("launcher");
  const startup = await until("initial NexQ language IPC", () => invoke(launcher, "get_interface_language"));
  if (selected) assert.equal(startup.preference, selected, "Unexpected startup preference");
  await assertHtmlLanguages(startup.locale);
  console.log("STARTUP", JSON.stringify(startup));
  if (args.has("legacy-ru")) {
    for (const key of ["uiLanguage", "interfaceLanguage"]) {
      assert.equal(JSON.parse(await invoke(launcher, "get_config", { key })), "ru", `Unexpected ${key} after migration`);
    }
    console.log("LEGACY ru preference migrated to interfaceLanguage");
  }
  if (!args.has("verify-only")) {
    if (args.has("settings")) await openNarrowSettings(launcher);
    for (const preference of [...preferences, args.get("leave") ?? startup.preference]) {
      const state = args.has("settings")
        ? await selectInNarrowSettings(launcher, preference)
        : await invoke(launcher, "set_interface_language", { preference });
      assert.equal(state.preference, preference);
      if (preference !== "system") assert.equal(state.locale, preference);
      assert.deepEqual(await invoke(clients.get("overlay"), "get_interface_language"), state);
      await assertHtmlLanguages(state.locale);
      console.log("SWITCH", JSON.stringify(state), "launcher + overlay");
    }
  }
  console.log("PASS native NexQ locale smoke");
} finally {
  for (const client of clients.values()) client.close();
}
