import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

test("dashboard consumes only documented public API routes", async () => {
  const filePath = path.resolve(__dirname, "..", "..", "..", "apps", "admin-dashboard", "app", "page.tsx");
  const source = await readFile(filePath, "utf8");

  const routes = Array.from(source.matchAll(/"\/api\/v1\/[^"]+"/g)).map((match) =>
    match[0].replaceAll('"', ""),
  );

  assert.deepEqual(routes.sort(), ["/api/v1/admin/snapshot", "/api/v1/auth/token"]);
});
