import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const SCRIPT_URL = new URL("./fetch_x_posts.mjs", import.meta.url);

function runFetcher({ env, mockSource }) {
  const preloadUrl = `data:text/javascript,${encodeURIComponent(mockSource)}`;
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      preloadUrl,
      SCRIPT_URL.pathname,
      "xquik",
      "--count",
      "2",
    ],
    {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        ...env,
      },
    },
  );

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^<untrusted_data source="x-posts">/);
  const jsonStart = result.stdout.indexOf("{");
  const jsonEnd = result.stdout.lastIndexOf("}");
  assert.notEqual(jsonStart, -1);
  assert.notEqual(jsonEnd, -1);
  return JSON.parse(result.stdout.slice(jsonStart, jsonEnd + 1));
}

test("bounds Xquik requests and maps its response", () => {
  const output = runFetcher({
    env: { XQUIK_API_KEY: "test-key" },
    mockSource: `
      globalThis.fetch = async (input, init) => {
        const url = new URL(input);
        if (
          url.origin !== "https://xquik.com" ||
          url.pathname !== "/api/v1/x/users/xquik/tweets" ||
          url.searchParams.get("includeReplies") !== "false" ||
          url.searchParams.get("pageSize") !== "2" ||
          init.headers["x-api-key"] !== "test-key"
        ) {
          throw new Error("unexpected Xquik request");
        }
        return Response.json({
          tweets: [{
            id: "123",
            text: "launch",
            likeCount: 4,
            isReply: false
          }]
        });
      };
    `,
  });

  assert.equal(output.source, "xquik");
  assert.equal(output.count, 1);
  assert.equal(output.posts[0].url, "https://x.com/xquik/status/123");
  assert.equal(output.posts[0].isReply, false);
});

test("preserves provider reply metadata", () => {
  const output = runFetcher({
    env: { RAPIDAPI_KEY: "test-key" },
    mockSource: `
      globalThis.fetch = async () => Response.json({
        timeline: [{
          tweet_id: "456",
          tweet_text: "reply",
          is_reply: true
        }]
      });
    `,
  });

  assert.equal(output.source, "rapidapi:twitter-api45");
  assert.equal(output.posts[0].url, "https://x.com/xquik/status/456");
  assert.equal(output.posts[0].isReply, true);
});
