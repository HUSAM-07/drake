import { describe, expect, it } from "vitest";
import { Anthropic, catalogueId, createLLM, priceUsage, proxyUrlProblem, toAnthropic, type ChatMessage } from "../src";

/** A fetch that records the request and answers with `reply`. */
function fakeFetch(reply: unknown, status = 200) {
  const calls: { url: string; headers: Record<string, string>; body: any }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(reply), { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}

const convo: ChatMessage[] = [
  { role: "system", content: "You are Primary." },
  { role: "user", content: [{ type: "text", text: "What's in this?" }, { type: "image_url", image_url: { url: "https://x.test/a.png" } }] },
  { role: "assistant", content: "Let me look.", tool_calls: [{ id: "t1", type: "function", function: { name: "read_file", arguments: '{"path":"a.txt"}' } }, { id: "t2", type: "function", function: { name: "list_files", arguments: "{}" } }] },
  { role: "tool", tool_call_id: "t1", content: "hello" },
  { role: "tool", tool_call_id: "t2", content: '["a.txt"]' },
  { role: "user", content: [{ type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } }] },
];

describe("Anthropic mapping", () => {
  it("moves system messages to `system` and marks cache breakpoints natively", () => {
    const { system, turns } = toAnthropic(convo, [0, 2]);
    expect(system).toEqual([{ type: "text", text: "You are Primary.", cache_control: { type: "ephemeral" } }]);
    // The assistant turn's last block (the second tool_use) carries the breakpoint.
    const assistant = turns[1];
    expect(assistant.role).toBe("assistant");
    expect(assistant.content.at(-1)).toMatchObject({ type: "tool_use", id: "t2", cache_control: { type: "ephemeral" } });
  });

  it("turns tool calls into tool_use, and tool results into one user turn with them first", () => {
    const { turns } = toAnthropic(convo);
    expect(turns.map((t) => t.role)).toEqual(["user", "assistant", "user"]);
    expect(turns[1].content).toEqual([
      { type: "text", text: "Let me look." },
      { type: "tool_use", id: "t1", name: "read_file", input: { path: "a.txt" } },
      { type: "tool_use", id: "t2", name: "list_files", input: {} },
    ]);
    expect(turns[2].content.slice(0, 2)).toEqual([
      { type: "tool_result", tool_use_id: "t1", content: "hello" },
      { type: "tool_result", tool_use_id: "t2", content: '["a.txt"]' },
    ]);
  });

  it("maps image URLs and data URLs to image blocks", () => {
    const { turns } = toAnthropic(convo);
    expect(turns[0].content[1]).toEqual({ type: "image", source: { type: "url", url: "https://x.test/a.png" } });
    expect(turns[2].content[2]).toEqual({ type: "image", source: { type: "base64", media_type: "image/png", data: "AAAA" } });
  });

  it("opens with a user turn even when the history starts with the agent", () => {
    const { turns } = toAnthropic([{ role: "assistant", content: "Hi" }]);
    expect(turns.map((t) => t.role)).toEqual(["user", "assistant"]);
  });

  it("sends the Messages API request and reads text, tool calls and usage back", async () => {
    const { f, calls } = fakeFetch({
      model: "claude-sonnet-5-5",
      stop_reason: "tool_use",
      content: [
        { type: "text", text: "Reading it." },
        { type: "tool_use", id: "tu_1", name: "read_file", input: { path: "b.txt" } },
      ],
      usage: { input_tokens: 100, cache_read_input_tokens: 900, cache_creation_input_tokens: 50, output_tokens: 20 },
    });
    const llm = new Anthropic({ apiKey: "sk-ant-test", fetch: f });
    const r = await llm.chat({
      model: "claude-sonnet-5-5",
      messages: convo,
      tools: [{ type: "function", function: { name: "read_file", description: "Read", parameters: { type: "object" } } }],
      toolChoice: "required",
    });
    expect(calls[0].url).toBe("https://api.anthropic.com/v1/messages");
    expect(calls[0].headers["x-api-key"]).toBe("sk-ant-test");
    expect(calls[0].headers["anthropic-version"]).toBe("2023-06-01");
    expect(calls[0].body.tools).toEqual([{ name: "read_file", description: "Read", input_schema: { type: "object" } }]);
    expect(calls[0].body.tool_choice).toEqual({ type: "any" });
    expect(calls[0].body.max_tokens).toBe(4096);
    expect(r.content).toBe("Reading it.");
    expect(r.toolCalls).toEqual([{ id: "tu_1", type: "function", function: { name: "read_file", arguments: '{"path":"b.txt"}' } }]);
    expect(r.finishReason).toBe("tool_calls");
    expect(r.usage).toEqual({ promptTokens: 1050, completionTokens: 20, cachedTokens: 900, cost: 0 });
  });

  it("treats overloaded (529) and rate limits as retryable, and a bad key as final", async () => {
    let n = 0;
    const flaky = (async () => (++n === 1 ? new Response("overloaded", { status: 529 }) : new Response(JSON.stringify({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: {} })))) as unknown as typeof fetch;
    const r = await new Anthropic({ apiKey: "k", fetch: flaky }).chat({ model: "m", messages: [{ role: "user", content: "hi" }] });
    expect(r.content).toBe("ok");
    expect(n).toBe(2);
    const { f } = fakeFetch({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, 401);
    await expect(new Anthropic({ apiKey: "bad", fetch: f, maxRetries: 0 }).chat({ model: "m", messages: [{ role: "user", content: "hi" }] })).rejects.toMatchObject({ status: 401, retryable: false });
  });
});

describe("OpenAI-compatible providers", () => {
  const reply = { model: "x", choices: [{ message: { content: "hi" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 2 } };

  it("calls each provider's own endpoint with a bearer key", async () => {
    for (const [provider, url] of [
      ["openai", "https://api.openai.com/v1/chat/completions"],
      ["xai", "https://api.x.ai/v1/chat/completions"],
      ["openrouter", "https://openrouter.ai/api/v1/chat/completions"],
    ] as const) {
      const { f, calls } = fakeFetch(reply);
      const r = await createLLM(provider, { apiKey: "k" }, { fetch: f }).chat({ model: "m", messages: [{ role: "user", content: "hi" }] });
      expect(calls[0].url).toBe(url);
      expect(calls[0].headers.authorization).toBe("Bearer k");
      expect(r.content).toBe("hi");
      // Only OpenRouter asks for its cost accounting and sends attribution headers.
      expect("usage" in calls[0].body).toBe(provider === "openrouter");
      expect("X-Title" in calls[0].headers).toBe(provider === "openrouter");
    }
  });

  it("puts LiteLLM's routes under /v1 on the proxy", async () => {
    const { f, calls } = fakeFetch(reply);
    await createLLM("litellm", { apiKey: "k", baseUrl: "https://llm.acme.dev/" }, { fetch: f }).chat({ model: "team-claude", messages: [{ role: "user", content: "hi" }] });
    expect(calls[0].url).toBe("https://llm.acme.dev/v1/chat/completions");
  });

  it("marks cache breakpoints only where the provider needs them", async () => {
    const msgs: ChatMessage[] = [{ role: "system", content: "sys" }, { role: "user", content: "hi" }];
    const openai = fakeFetch(reply);
    await createLLM("openai", { apiKey: "k" }, { fetch: openai.f }).chat({ model: "gpt-5.6-terra", messages: msgs, cacheBreakpoints: [0] });
    expect(openai.calls[0].body.messages[0].content).toBe("sys");
    const or = fakeFetch(reply);
    await createLLM("openrouter", { apiKey: "k" }, { fetch: or.f }).chat({ model: "anthropic/claude-sonnet-5.5", messages: msgs, cacheBreakpoints: [0] });
    expect(or.calls[0].body.messages[0].content[0].cache_control).toEqual({ type: "ephemeral" });
  });
});

describe("LiteLLM proxy URLs", () => {
  it("accepts https on a public hostname, and refuses everything else", () => {
    expect(proxyUrlProblem("https://llm.acme.dev")).toBeNull();
    expect(proxyUrlProblem("https://llm.acme.dev/v1")).toBeNull();
    expect(proxyUrlProblem("http://llm.acme.dev")).toMatch(/https/);
    expect(proxyUrlProblem("https://localhost:4000")).toMatch(/public/);
    expect(proxyUrlProblem("https://proxy.internal")).toMatch(/public/);
    expect(proxyUrlProblem("https://10.0.0.5")).toMatch(/IP/);
    expect(proxyUrlProblem("https://[::1]")).toMatch(/public|IP/);
    expect(proxyUrlProblem("https://user:pw@llm.acme.dev")).toMatch(/key/);
    expect(proxyUrlProblem("not a url")).toMatch(/URL/);
  });
});

describe("pricing direct calls", () => {
  it("maps a provider's model id to its OpenRouter catalogue id", () => {
    expect(catalogueId("anthropic", "claude-sonnet-5-5")).toBe("anthropic/claude-sonnet-5.5");
    expect(catalogueId("anthropic", "claude-haiku-5-5-20261001")).toBe("anthropic/claude-haiku-5.5");
    expect(catalogueId("openai", "gpt-5.6-terra")).toBe("openai/gpt-5.6-terra");
    expect(catalogueId("xai", "grok-4.7")).toBe("x-ai/grok-4.7");
    expect(catalogueId("openrouter", "google/gemini-3.8-flash")).toBe("google/gemini-3.8-flash");
    expect(catalogueId("litellm", "team-claude")).toBeNull();
    expect(catalogueId("litellm", "anthropic/claude-opus-5.5")).toBe("anthropic/claude-opus-5.5");
  });

  it("prices fresh input, cached input and output at their own rates", () => {
    const cost = priceUsage({ promptTokens: 1000, cachedTokens: 800, completionTokens: 100, cost: 0 }, { prompt: 3e-6, completion: 15e-6, cacheRead: 0.3e-6 });
    expect(cost).toBeCloseTo(200 * 3e-6 + 800 * 0.3e-6 + 100 * 15e-6, 12);
  });
});
