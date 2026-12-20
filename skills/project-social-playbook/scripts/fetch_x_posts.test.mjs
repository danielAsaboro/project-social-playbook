import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";

function run(args, env, page) {
  const script = `
    globalThis.fetch = async (url, { headers, redirect }) => {
      console.error(JSON.stringify({ url: String(url), headers, redirect }));
      return { ok: true, json: async () => JSON.parse(process.env.PAGE) };
    };
    await import("./fetch_x_posts.mjs");
  `;
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", script, "fetch_x_posts.mjs", "@project", ...args], {
    cwd: new URL(".", import.meta.url), encoding: "utf8", env: { ...env, PAGE: JSON.stringify(page ?? {}) },
  });
  assert.equal(child.status, 0, child.stderr);
  const output = child.stdout;
  const calls = child.stderr.trim().split("\\n").filter(Boolean).map((line) => {
    const options = JSON.parse(line);
    return { url: new URL(options.url), options };
  });
  assert.match(output, /^<untrusted_data source="x-posts">/);
  assert.match(output, /<\/untrusted_data>\s*$/);
  return { calls, result: JSON.parse(output.slice(output.indexOf("{"), output.lastIndexOf("}") + 1)) };
}

const keys = { BLIPBIRD_API_KEY: "new", TWITTERAPI_IO_KEY: "old", RAPIDAPI_KEY: "other" };

test("one paid page even if a cursor is returned", () => {
  const { calls, result } = run(["--blipbird", "--count", "1"], keys, {
    data: { tweets: [{ id: "1", text: "first" }, { id: "2" }] },
    has_next_page: true, next_cursor: "next",
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url.href, "https://api.blipbird.com/twitter/user/last_tweets?userName=project");
  assert.equal(calls[0].options.headers["x-api-key"], "new");
  assert.equal(calls[0].options.redirect, "error");
  assert.equal(result.source, "blipbird");
  assert.equal(result.count, 1);
  assert.equal(result.posts[0].url, "https://x.com/project/status/1");
});

test("a missing key does not borrow credentials", () => {
  const { calls, result } = run(["--blipbird"], { TWITTERAPI_IO_KEY: "old" });
  assert.equal(result.ok, false);
  assert.equal(calls.length, 0);
});

test("an error does not fall through to another provider", () => {
  const { calls, result } = run(["--blipbird"], keys, { status: "error" });
  assert.equal(result.count, 0);
  assert.equal(calls.length, 1);
});

test("a new key alone does not change the default chain", () => {
  const { calls, result } = run([], keys, { tweets: [{ text: "ok" }] });
  assert.equal(result.source, "twitterapi.io");
  assert.equal(calls[0].url.hostname, "api.twitterapi.io");
  assert.equal(calls[0].options.headers["x-api-key"], "old");
});
