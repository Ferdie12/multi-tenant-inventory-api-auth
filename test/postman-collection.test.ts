import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const collectionPath = new URL(
  "../output/postman/multi-tenant-inventory.postman_collection.json",
  import.meta.url,
);

type PostmanHeader = { key: string; value: string };
type PostmanRequest = {
  url: string;
  header: PostmanHeader[];
  body?: { raw: string };
};
type PostmanEvent = { listen: string; script: { exec: string[] } };
type PostmanResponse = { code: number; body: string };
type PostmanItem = {
  name: string;
  request?: PostmanRequest;
  response?: PostmanResponse[];
  event?: PostmanEvent[];
  item?: PostmanItem[];
};
type PostmanCollection = { item: PostmanItem[] };

async function readCollection(): Promise<PostmanCollection> {
  return JSON.parse(
    await readFile(collectionPath, "utf8"),
  ) as PostmanCollection;
}

function collectRequests(
  items: PostmanItem[],
  requests: PostmanItem[] = [],
): PostmanItem[] {
  for (const item of items) {
    if (item.request) requests.push(item);
    if (item.item) collectRequests(item.item, requests);
  }
  return requests;
}

function findRequest(requests: PostmanItem[], name: string): PostmanItem {
  const request = requests.find((item) => item.name === name);
  assert.ok(request, `Postman request not found: ${name}`);
  if (!request) throw new Error(`Postman request not found: ${name}`);
  return request;
}

function testEvent(item: PostmanItem): PostmanEvent {
  const event = item.event?.find((candidate) => candidate.listen === "test");
  if (!event) throw new Error(`Test event missing for ${item.name}`);
  return event;
}

function requestOf(item: PostmanItem): PostmanRequest {
  if (!item.request) throw new Error(`Request missing for ${item.name}`);
  return item.request;
}

function responsesOf(item: PostmanItem): PostmanResponse[] {
  if (!item.response) throw new Error(`Responses missing for ${item.name}`);
  return item.response;
}

test("every Postman request has a saved example for its tested status", async () => {
  const collection = await readCollection();
  const requests = collectRequests(collection.item);

  for (const item of requests) {
    const testScript = (item.event ?? [])
      .filter((event) => event.listen === "test")
      .flatMap((event) => event.script.exec)
      .join("\n");
    const expectedStatuses = [...testScript.matchAll(/HTTP (\d+)/g)].map(
      ([, status]) => Number(status),
    );
    const savedStatuses = (item.response ?? []).map((example) => example.code);

    for (const status of expectedStatuses) {
      assert.ok(
        savedStatuses.includes(status),
        `${item.name} is missing a saved ${status} response example`,
      );
    }
  }

  const createProduct = findRequest(
    requests,
    "Create product with dynamic schema",
  );
  const createVariant = findRequest(requests, "Create valid variant");
  const productTests = testEvent(createProduct).script.exec.join("\n");
  const variantTests = testEvent(createVariant).script.exec.join("\n");

  assert.match(
    productTests,
    /pm\.collectionVariables\.set\('productId', body\.data\.id\)/,
  );
  assert.match(productTests, /pm\.environment\.has\('productId'\)/);
  assert.match(
    productTests,
    /pm\.environment\.set\('productId', body\.data\.id\)/,
  );
  assert.equal(
    requestOf(createVariant).url,
    "{{baseUrl}}/products/{{productId}}/variants",
  );
  assert.deepEqual(
    responsesOf(createVariant)
      .map((example) => example.code)
      .sort(),
    [201, 400],
  );
  assert.match(
    variantTests,
    /body\.data\.productId\)\.to\.eql\(pm\.collectionVariables\.get\('productId'\)\)/,
  );
});

test("every successful paginated list example includes pagination metadata", async () => {
  const collection = await readCollection();
  const requests = collectRequests(collection.item);
  const paginatedLists = [
    "List stock levels in both warehouses",
    "Inventory summary reports total stock",
    "Adjustment ledger is complete and immutable",
    "List products includes the created variant",
    "Verify failed withdrawal leaves stock unchanged",
    "Tenant B cannot list tenant A products",
  ];

  for (const name of paginatedLists) {
    const request = findRequest(requests, name);
    const example = responsesOf(request).find(({ code }) => code === 200);
    assert.ok(example, `${name} is missing a saved 200 response example`);
    const body = JSON.parse(example.body);
    assert.ok(body.pagination, `${name} is missing pagination metadata`);
  }
});

test("Postman collection demonstrates registration, login, and bearer authentication", async () => {
  const collection = await readCollection();
  const requests = collectRequests(collection.item);
  const registration = findRequest(requests, "Register owner user and tenant");
  const login = findRequest(requests, "Login owner user");
  const currentUser = findRequest(requests, "Get authenticated user");
  const bearerProducts = findRequest(
    requests,
    "Bearer token accesses tenant products",
  );

  assert.equal(
    requests.some((item) => item.request?.url === "{{baseUrl}}/tenants"),
    false,
  );
  assert.equal(requestOf(registration).url, "{{baseUrl}}/auth/register");
  assert.equal(requestOf(login).url, "{{baseUrl}}/auth/login");
  const registrationBody = JSON.parse(
    requestOf(registration).body?.raw ?? "{}",
  );
  const loginBody = JSON.parse(requestOf(login).body?.raw ?? "{}");
  assert.ok(registrationBody.tenantName);
  assert.equal(registrationBody.password, "Correct horse battery staple!");
  assert.equal(loginBody.password, "Correct horse battery staple!");
  assert.equal("tenantId" in loginBody, false);
  assert.deepEqual(Object.keys(loginBody).sort(), ["email", "password"]);
  const registrationTests = testEvent(registration).script.exec.join("\n");
  assert.match(registrationTests, /collectionVariables\.set\('accessToken'/);
  assert.ok(
    requestOf(currentUser).header.some(
      ({ key, value }) =>
        key === "Authorization" && value === "Bearer {{accessToken}}",
    ),
  );
  assert.ok(
    requestOf(bearerProducts).header.some(
      ({ key, value }) =>
        key === "Authorization" && value === "Bearer {{accessToken}}",
    ),
  );
});
