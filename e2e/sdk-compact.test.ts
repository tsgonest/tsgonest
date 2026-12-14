import { describe, it, expect, afterAll } from "vitest";
import { spawnSync } from "child_process";
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync, existsSync } from "fs";
import { tmpdir } from "os";
import { resolve, relative } from "path";
import { runTsgonest, PROJECT_ROOT } from "./helpers";

const FIXTURES = readdirSync(resolve(PROJECT_ROOT, "testdata/sdkgen"))
  .filter((f) => f.endsWith(".openapi.json"))
  .map((f) => f.replace(".openapi.json", ""));

const OPTION_KEYS = new Set(["query", "body", "signal", "headers", "responseType", "contentType", "onUploadProgress"]);

const tmpRoot = mkdtempSync(resolve(tmpdir(), "tsgonest-sdk-compact-"));
afterAll(() => rmSync(tmpRoot, { recursive: true, force: true }));

function generate(fixture: string, emit: "functions" | "compact"): string {
  const dir = resolve(tmpRoot, fixture, emit);
  const outputDir = resolve(dir, "sdk");
  const configPath = resolve(tmpRoot, `${fixture}-${emit}.config.json`);
  writeFileSync(
    configPath,
    JSON.stringify({
      controllers: { include: ["src/**/*.controller.ts"] },
      openapi: [
        {
          output: resolve(PROJECT_ROOT, "testdata/sdkgen", `${fixture}.openapi.json`),
          sdk: { output: outputDir, emit },
        },
      ],
    }),
  );
  const { exitCode, stderr } = runTsgonest(["sdk", "--config", configPath]);
  expect(exitCode, stderr).toBe(0);
  return outputDir;
}

function controllerFiles(sdkDir: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const p = resolve(dir, entry);
      if (statSync(p).isDirectory()) walk(p);
      else if (entry === "index.ts" && dir !== sdkDir) out.push(relative(sdkDir, p));
    }
  };
  walk(sdkDir);
  return out.sort();
}

/** Calls the endpoint with a recording stand-in to learn which path params, query keys and body it reads. */
async function discoverOptions(call: (options: any) => Promise<unknown>) {
  const top = new Set<string>();
  const query = new Set<string>();
  const queryProxy = new Proxy({}, { get: (_, k) => (typeof k === "string" && query.add(k), "x") });
  const optionsProxy = new Proxy(
    {},
    {
      get: (_, k) => {
        if (typeof k !== "string") return undefined;
        top.add(k);
        if (k === "query") return queryProxy;
        if (k === "body") return {};
        return undefined;
      },
    },
  );
  await call(optionsProxy);

  const options: Record<string, unknown> = { headers: { "x-test": "1" } };
  for (const k of top) {
    if (!OPTION_KEYS.has(k)) options[k] = `p ${k}/?`;
  }
  if (top.has("query") && query.size > 0) {
    options.query = Object.fromEntries([...query].map((k) => [k, [`q-${k}`, 2]]));
  }
  if (top.has("body")) options.body = top.has("onUploadProgress") ? { file: new Blob(["hello"]), name: "n" } : { a: 1, s: "t" };
  return options;
}

async function serializeBody(body: unknown) {
  if (body === undefined || body === null) return body;
  if (typeof body === "string") return body;
  if (body instanceof FormData) {
    return Promise.all([...body.entries()].map(async ([k, v]) => [k, typeof v === "string" ? v : await v.text()]));
  }
  if (body instanceof ReadableStream) return `stream:${await new Response(body).text()}`.replace(/-{2,}[\w-]+/g, "<boundary>");
  return String(body);
}

function recordingClient(createRequestFn: any) {
  const calls: unknown[] = [];
  const request = createRequestFn({
    baseUrl: "http://api.test",
    fetcher: async (url: string, init: RequestInit) => {
      const headers = Object.fromEntries(
        Object.entries((init.headers ?? {}) as Record<string, string>).map(([k, v]) => [k, v.replace(/boundary=.*/, "boundary=<b>")]),
      );
      calls.push({ url, method: init.method, headers, body: await serializeBody(init.body) });
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    },
  });
  return { calls, request };
}

function describeResult(result: any) {
  return { error: result.error, data: result.data?.constructor?.name ?? result.data };
}

describe("compact SDK emit parity with functions emit", () => {
  for (const fixture of FIXTURES) {
    it(`${fixture}: every endpoint sends the same request and returns the same result shape`, async () => {
      const fnDir = generate(fixture, "functions");
      const compactDir = generate(fixture, "compact");
      expect(existsSync(resolve(compactDir, "runtime.ts"))).toBe(true);
      expect(existsSync(resolve(fnDir, "runtime.ts"))).toBe(false);

      const files = controllerFiles(fnDir);
      expect(controllerFiles(compactDir)).toEqual(files);

      const fnClient = await import(resolve(fnDir, "client.ts"));
      const compactClient = await import(resolve(compactDir, "client.ts"));

      for (const file of files) {
        const fnMod = await import(resolve(fnDir, file));
        const compactMod = await import(resolve(compactDir, file));
        expect(Object.keys(compactMod).sort(), file).toEqual(Object.keys(fnMod).sort());

        const factoryName = Object.keys(fnMod).find((k) => /^create\w+Controller$/.test(k))!;
        const fn = recordingClient(fnClient.createRequestFn);
        const compact = recordingClient(compactClient.createRequestFn);
        const fnCtrl = fnMod[factoryName](fn.request);
        const compactCtrl = compactMod[factoryName](compact.request);
        expect(Object.keys(compactCtrl).sort(), file).toEqual(Object.keys(fnCtrl).sort());

        for (const method of Object.keys(fnCtrl)) {
          const options = await discoverOptions((o) => fnMod[factoryName](async () => ({ data: null, error: null, response: null }))[method](o));
          const variants = [options, { ...options, responseType: "text", contentType: "text/plain" }];
          for (const opts of variants) {
            const fnResult = await fnCtrl[method](opts);
            const compactResult = await compactCtrl[method](opts);
            expect(describeResult(compactResult), `${file} ${method}`).toEqual(describeResult(fnResult));
          }

          const standalone = Object.keys(fnMod).find((k) => k.endsWith(`_${method}`) || k === method);
          if (standalone) {
            await fnMod[standalone](fn.request, options);
            await compactMod[standalone](compact.request, options);
          }
        }
        expect(compact.calls, file).toEqual(fn.calls);
        expect(fn.calls.length).toBeGreaterThan(0);
      }
    });
  }
});

describe("compact SDK compiles with tsc", () => {
  for (const fixture of FIXTURES.filter((f) => f !== "empty")) {
    it(`${fixture} compiles under strict settings`, () => {
      const sdkDir = generate(fixture, "compact");
      writeFileSync(
        resolve(sdkDir, "tsconfig.json"),
        JSON.stringify({
          compilerOptions: {
            target: "ES2022",
            module: "ES2022",
            moduleResolution: "bundler",
            lib: ["ES2022", "DOM", "DOM.Iterable"],
            strict: true,
            noUncheckedIndexedAccess: true,
            noEmit: true,
            skipLibCheck: true,
          },
          include: ["**/*.ts"],
        }),
      );
      const tscJs = resolve(__dirname, "node_modules/typescript/lib/tsc.js");
      const result = spawnSync(process.execPath, [tscJs, "--project", resolve(sdkDir, "tsconfig.json")], {
        encoding: "utf-8",
        timeout: 60000,
      });
      expect(result.status, result.stdout + result.stderr).toBe(0);
    });
  }
});
