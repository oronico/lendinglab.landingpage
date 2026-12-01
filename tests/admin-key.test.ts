import { test } from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL ??= "postgresql://nobody@127.0.0.1:1/none";
process.env.ADMIN_KEY = "test-admin-key-not-real";

async function verify(init: { rawQuery?: string; headers?: Record<string, string> }) {
  const { handler } = await import("../netlify/functions/api");
  const response = await handler(
    { httpMethod: "POST", path: "/api/admin/verify", headers: init.headers ?? {}, rawQuery: init.rawQuery ?? "", body: "" } as any,
    {} as any,
  );
  return response?.statusCode;
}

test("the admin key in a URL no longer signs anyone in", async () => {
  assert.equal(await verify({ rawQuery: "key=test-admin-key-not-real" }), 401);
});

test("the admin key in a header still does", async () => {
  assert.equal(await verify({ headers: { authorization: "Bearer test-admin-key-not-real" } }), 200);
  assert.equal(await verify({ headers: { "x-admin-key": "test-admin-key-not-real" } }), 200);
});

test("a wrong key is refused", async () => {
  assert.equal(await verify({ headers: { authorization: "Bearer guess" } }), 401);
});
