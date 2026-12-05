// Smoke tests: boot the real server against a real MongoDB and exercise the
// main API flow (register -> login -> add expense -> list expenses).
// Run with: npm test   (needs MONGO_URI and JWT_SECRET in the environment)
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

const PORT = process.env.TEST_PORT || 9100;
const BASE = `http://localhost:${PORT}`;
let server;

before(async () => {
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI must be set to run tests");
  process.env.JWT_SECRET ||= "test-secret";

  server = spawn(process.execPath, [path.join(__dirname, "..", "server.js")], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });

  // Wait until the server logs that it is listening (or fail after 20s).
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Server did not start in 20s")), 20000);
    server.stdout.on("data", (chunk) => {
      process.stdout.write(chunk);
      if (chunk.toString().includes("Server running")) {
        clearTimeout(timer);
        resolve();
      }
    });
    server.stderr.on("data", (chunk) => process.stderr.write(chunk));
    server.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early with code ${code}`));
    });
  });
});

after(() => {
  if (server) server.kill();
});

const json = (method, url, body, token) =>
  fetch(BASE + url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

test("health route responds", async () => {
  const res = await fetch(BASE + "/");
  assert.equal(res.status, 200);
});

test("protected routes reject requests without a token", async () => {
  const res = await json("GET", "/api/expenses");
  assert.equal(res.status, 401);
});

test("register, login, add and list expenses", async () => {
  const email = `ci-${Date.now()}@example.com`;
  const password = "Passw0rd!";

  const reg = await json("POST", "/api/auth/register", { name: "CI User", email, password });
  assert.equal(reg.status, 201);

  const login = await json("POST", "/api/auth/login", { email, password });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  assert.ok(token, "login should return a JWT");

  const add = await json(
    "POST",
    "/api/expenses",
    { amount: 250, type: "expense", category: "Food", note: "CI test" },
    token
  );
  assert.ok([200, 201].includes(add.status), `add expense returned ${add.status}`);

  const list = await json("GET", "/api/expenses", null, token);
  assert.equal(list.status, 200);
  const data = await list.json();
  const expenses = Array.isArray(data) ? data : data.expenses;
  assert.ok(expenses.some((e) => e.note === "CI test"), "new expense should be listed");
});
