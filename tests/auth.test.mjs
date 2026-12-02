import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, describe, test } from "node:test";

import express from "express";
import jwt from "jsonwebtoken";

const TEST_ENV = Object.freeze({
  DATABASE_URL:
    "postgresql://eventhive_test:eventhive_test@127.0.0.1:1/eventhive_test",
  JWT_SECRET: "eventhive-auth-test-secret-that-never-leaves-this-process",
  JWT_EXPIRES_IN: "1h",
  NODE_ENV: "test",
  PORT: "5001",
});

// dotenv does not override existing values by default. Setting these before the
// dynamic imports guarantees that an accidental real query could only target
// the closed local test port above, never the DATABASE_URL configured in .env.
Object.assign(process.env, TEST_ENV);

const [
  { default: app },
  { pool },
  { authenticate, authorizeRoles },
  { errorMiddleware },
] = await Promise.all([
  import("../src/app.ts"),
  import("../src/config/db.ts"),
  import("../src/middleware/auth.middleware.ts"),
  import("../src/middleware/error.middleware.ts"),
]);

after(async () => {
  await pool.end();
});

const makeQueryResult = (command, rows) => ({
  command,
  rowCount: rows.length,
  oid: 0,
  rows,
  fields: [],
});

const installInMemoryAuthDatabase = (t) => {
  const usersByEmail = new Map();
  let nextUserId = 1;

  t.mock.method(pool, "query", async (sql, values = []) => {
    assert.equal(typeof sql, "string", "auth queries must use SQL text");
    assert.ok(Array.isArray(values), "auth queries must pass parameter values");

    const normalizedSql = sql.replace(/\s+/gu, " ").trim().toLowerCase();

    if (normalizedSql.startsWith("insert into users")) {
      assert.match(normalizedSql, /on conflict\s*\(email\)\s*do nothing/iu);
      assert.match(normalizedSql, /returning\s+id\s*,\s*name\s*,\s*email\s*,\s*role/iu);
      assert.equal(values.length, 4);

      const [name, email, password, role] = values;
      assert.equal(typeof name, "string");
      assert.equal(typeof email, "string");
      assert.equal(typeof password, "string");
      assert.equal(typeof role, "string");

      if (usersByEmail.has(email)) {
        return makeQueryResult("INSERT", []);
      }

      const timestamp = new Date(
        Date.UTC(2026, 11, 3, 10, 0, nextUserId),
      );
      const storedUser = {
        id: nextUserId,
        name,
        email,
        password,
        role,
        created_at: timestamp,
        updated_at: timestamp,
      };

      nextUserId += 1;
      usersByEmail.set(email, storedUser);

      const { password: _password, ...publicUser } = storedUser;
      return makeQueryResult("INSERT", [publicUser]);
    }

    if (
      normalizedSql.startsWith("select") &&
      normalizedSql.includes("from users")
    ) {
      assert.match(normalizedSql, /where\s+email\s*=\s*\$1/iu);
      assert.equal(values.length, 1);

      const storedUser = usersByEmail.get(values[0]);
      return makeQueryResult("SELECT", storedUser ? [{ ...storedUser }] : []);
    }

    throw new Error(`Unexpected SQL in auth test: ${normalizedSql}`);
  });

  return usersByEmail;
};

const startServer = async (t, requestListener) => {
  const server = createServer(requestListener);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  t.after(
    () =>
      new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
        server.closeAllConnections?.();
      }),
  );

  const address = server.address();
  assert.ok(address && typeof address !== "string");

  return `http://127.0.0.1:${address.port}`;
};

const startHttpHarness = async (t) => {
  const usersByEmail = installInMemoryAuthDatabase(t);

  return {
    baseUrl: await startServer(t, app),
    usersByEmail,
  };
};

const postJson = async (baseUrl, path, body) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });

  assert.match(
    response.headers.get("content-type") ?? "",
    /^application\/json\b/iu,
  );

  return {
    body: await response.json(),
    headers: response.headers,
    status: response.status,
  };
};

const getJson = async (baseUrl, path, authorization) => {
  const headers = authorization === undefined ? {} : { authorization };
  const response = await fetch(`${baseUrl}${path}`, { headers });

  assert.match(
    response.headers.get("content-type") ?? "",
    /^application\/json\b/iu,
  );

  return {
    body: await response.json(),
    status: response.status,
  };
};

const startMiddlewareHarness = async (t) => {
  const middlewareApp = express();

  middlewareApp.get("/authenticated", authenticate, (req, res) => {
    res.status(200).json({ success: true, data: req.user });
  });
  middlewareApp.get(
    "/organizer-only",
    authenticate,
    authorizeRoles("organizer"),
    (req, res) => {
      res.status(200).json({ success: true, data: req.user });
    },
  );
  middlewareApp.use(errorMiddleware);

  return startServer(t, middlewareApp);
};

const assertValidationError = ({ body, status }, field) => {
  assert.equal(status, 400);
  assert.equal(body.success, false);
  assert.equal(body.message, "Validation Error");
  assert.ok(Array.isArray(body.errors));
  assert.ok(
    body.errors.some((error) => error.field === field),
    `expected a validation error for ${field}`,
  );
};

const assertNoPassword = (value) => {
  assert.equal(
    Object.hasOwn(value, "password"),
    false,
    "password must not be exposed",
  );
  assert.doesNotMatch(JSON.stringify(value), /"password"\s*:/iu);
};

const validSignupBody = (overrides = {}) => ({
  name: "Sarah Connor",
  email: "sarah@eventhive.test",
  password: "securePassword123",
  ...overrides,
});

describe("EventHive authentication HTTP contract", { concurrency: false }, () => {
  test("POST /signup creates an attendee by default and hashes the password", async (t) => {
    const { baseUrl, usersByEmail } = await startHttpHarness(t);
    const input = validSignupBody();

    const { body, status } = await postJson(
      baseUrl,
      "/api/v1/auth/signup",
      input,
    );

    assert.equal(status, 201);
    assert.equal(body.success, true);
    assert.equal(body.message, "User registered successfully");
    assert.deepEqual(Object.keys(body).sort(), ["data", "message", "success"]);
    assert.deepEqual(Object.keys(body.data).sort(), [
      "created_at",
      "email",
      "id",
      "name",
      "role",
      "updated_at",
    ]);
    assert.equal(body.data.id, 1);
    assert.equal(body.data.name, input.name);
    assert.equal(body.data.email, input.email);
    assert.equal(body.data.role, "attendee");
    assert.ok(Number.isFinite(Date.parse(body.data.created_at)));
    assert.ok(Number.isFinite(Date.parse(body.data.updated_at)));
    assertNoPassword(body);

    const storedUser = usersByEmail.get(input.email);
    assert.ok(storedUser, "the repository should receive the new user");
    assert.notEqual(storedUser.password, input.password);
    assert.match(storedUser.password, /^\$2[abxy]?\$/u);
  });

  test("POST /signup accepts the organizer role", async (t) => {
    const { baseUrl } = await startHttpHarness(t);
    const input = validSignupBody({
      email: "organizer@eventhive.test",
      role: "organizer",
    });

    const { body, status } = await postJson(
      baseUrl,
      "/api/v1/auth/signup",
      input,
    );

    assert.equal(status, 201);
    assert.equal(body.success, true);
    assert.equal(body.message, "User registered successfully");
    assert.equal(body.data.role, "organizer");
    assertNoPassword(body);
  });

  test("POST /signup rejects malformed bodies with field errors", async (t) => {
    const { baseUrl } = await startHttpHarness(t);
    const cases = [
      {
        body: validSignupBody({ email: "not-an-email" }),
        field: "email",
      },
      {
        body: validSignupBody({ role: "admin" }),
        field: "role",
      },
      {
        body: {
          name: "Sarah Connor",
          email: "missing-password@eventhive.test",
        },
        field: "password",
      },
    ];

    for (const testCase of cases) {
      const result = await postJson(
        baseUrl,
        "/api/v1/auth/signup",
        testCase.body,
      );
      assertValidationError(result, testCase.field);
    }
  });

  test("POST /signup returns 409 for a duplicate email", async (t) => {
    const { baseUrl } = await startHttpHarness(t);
    const input = validSignupBody();

    const first = await postJson(baseUrl, "/api/v1/auth/signup", input);
    const duplicate = await postJson(baseUrl, "/api/v1/auth/signup", input);

    assert.equal(first.status, 201);
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.success, false);
    assert.equal(typeof duplicate.body.message, "string");
    assert.ok(duplicate.body.message.length > 0);
    assertNoPassword(duplicate.body);
  });

  test("POST /login returns the required user and JWT payload", async (t) => {
    const { baseUrl } = await startHttpHarness(t);
    const input = validSignupBody({
      email: "login-organizer@eventhive.test",
      role: "organizer",
    });

    const signup = await postJson(baseUrl, "/api/v1/auth/signup", input);
    assert.equal(signup.status, 201);

    const loginResponse = await postJson(
      baseUrl,
      "/api/v1/auth/login",
      {
        email: input.email,
        password: input.password,
      },
    );
    const { body, status } = loginResponse;

    assert.equal(status, 200);
    assert.equal(body.success, true);
    assert.equal(body.message, "Login successful");
    assert.deepEqual(Object.keys(body).sort(), ["data", "message", "success"]);
    assert.deepEqual(Object.keys(body.data).sort(), ["token", "user"]);
    assert.equal(typeof body.data.token, "string");
    assert.deepEqual(body.data.user, {
      id: signup.body.data.id,
      name: input.name,
      email: input.email,
      role: "organizer",
    });
    assertNoPassword(body);

    const claims = jwt.verify(body.data.token, TEST_ENV.JWT_SECRET, {
      algorithms: ["HS256"],
    });
    assert.equal(typeof claims, "object");
    assert.equal(claims.id, signup.body.data.id);
    assert.equal(claims.role, "organizer");
    assert.equal(claims.exp - claims.iat, 60 * 60);

    const customClaimNames = Object.keys(claims)
      .filter((claimName) => claimName !== "iat" && claimName !== "exp")
      .sort();
    assert.deepEqual(customClaimNames, ["id", "role"]);

    const setCookieValues =
      typeof loginResponse.headers.getSetCookie === "function"
        ? loginResponse.headers.getSetCookie()
        : [loginResponse.headers.get("set-cookie")].filter(Boolean);
    assert.equal(
      setCookieValues.some((value) => /^refreshToken=/iu.test(value)),
      false,
      "login must not set a refreshToken cookie",
    );
  });

  test("POST /refresh-token is not exposed", async (t) => {
    const { baseUrl } = await startHttpHarness(t);

    const result = await postJson(
      baseUrl,
      "/api/v1/auth/refresh-token",
      {},
    );

    assert.equal(result.status, 404);
    assert.deepEqual(result.body, {
      success: false,
      message: "Route not found",
    });
  });

  test("POST /login returns the same 401 response for an unknown email and wrong password", async (t) => {
    const { baseUrl } = await startHttpHarness(t);
    const input = validSignupBody();
    const signup = await postJson(baseUrl, "/api/v1/auth/signup", input);
    assert.equal(signup.status, 201);

    const unknownEmail = await postJson(baseUrl, "/api/v1/auth/login", {
      email: "unknown@eventhive.test",
      password: input.password,
    });
    const wrongPassword = await postJson(baseUrl, "/api/v1/auth/login", {
      email: input.email,
      password: "definitely-the-wrong-password",
    });

    assert.equal(unknownEmail.status, 401);
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownEmail.body.success, false);
    assert.equal(wrongPassword.body.success, false);
    assert.equal(unknownEmail.body.message, wrongPassword.body.message);
    assertNoPassword(unknownEmail.body);
    assertNoPassword(wrongPassword.body);
  });

  test("POST /login rejects an invalid request body", async (t) => {
    const { baseUrl } = await startHttpHarness(t);

    const result = await postJson(baseUrl, "/api/v1/auth/login", {
      email: "sarah@eventhive.test",
    });

    assertValidationError(result, "password");
  });
});

describe("EventHive authentication middleware HTTP contract", { concurrency: false }, () => {
  test("accepts organizer JWTs in Bearer and bare forms and attaches only id and role", async (t) => {
    const baseUrl = await startMiddlewareHarness(t);
    const token = jwt.sign(
      { id: 41, role: "organizer" },
      TEST_ENV.JWT_SECRET,
      { algorithm: "HS256", expiresIn: "1h" },
    );

    for (const authorization of [`Bearer ${token}`, token]) {
      const result = await getJson(
        baseUrl,
        "/organizer-only",
        authorization,
      );

      assert.equal(result.status, 200);
      assert.deepEqual(result.body, {
        success: true,
        data: { id: 41, role: "organizer" },
      });
    }
  });

  test("returns 401 for missing, malformed, expired, bad-signature, and invalid-claim tokens", async (t) => {
    const baseUrl = await startMiddlewareHarness(t);
    const expiredToken = jwt.sign(
      { id: 1, role: "organizer" },
      TEST_ENV.JWT_SECRET,
      { algorithm: "HS256", expiresIn: -1 },
    );
    const badSignatureToken = jwt.sign(
      { id: 1, role: "organizer" },
      "a-different-signing-secret",
      { algorithm: "HS256", expiresIn: "1h" },
    );
    const invalidIdToken = jwt.sign(
      { id: "1", role: "organizer" },
      TEST_ENV.JWT_SECRET,
      { algorithm: "HS256", expiresIn: "1h" },
    );
    const invalidRoleToken = jwt.sign(
      { id: 1, role: "admin" },
      TEST_ENV.JWT_SECRET,
      { algorithm: "HS256", expiresIn: "1h" },
    );

    const cases = [
      { label: "missing", authorization: undefined },
      { label: "malformed", authorization: "Bearer not a token" },
      { label: "expired", authorization: `Bearer ${expiredToken}` },
      {
        label: "bad signature",
        authorization: `Bearer ${badSignatureToken}`,
      },
      { label: "invalid id claim", authorization: `Bearer ${invalidIdToken}` },
      {
        label: "invalid role claim",
        authorization: `Bearer ${invalidRoleToken}`,
      },
    ];

    for (const testCase of cases) {
      const result = await getJson(
        baseUrl,
        "/authenticated",
        testCase.authorization,
      );

      assert.equal(result.status, 401, testCase.label);
      assert.deepEqual(
        result.body,
        { success: false, message: "Unauthorized" },
        testCase.label,
      );
    }
  });

  test("returns 403 when an attendee accesses an organizer-only route", async (t) => {
    const baseUrl = await startMiddlewareHarness(t);
    const attendeeToken = jwt.sign(
      { id: 7, role: "attendee" },
      TEST_ENV.JWT_SECRET,
      { algorithm: "HS256", expiresIn: "1h" },
    );

    const result = await getJson(
      baseUrl,
      "/organizer-only",
      `Bearer ${attendeeToken}`,
    );

    assert.equal(result.status, 403);
    assert.deepEqual(result.body, { success: false, message: "Forbidden" });
  });
});
