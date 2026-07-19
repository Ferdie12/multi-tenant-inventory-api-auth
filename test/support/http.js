import request from "supertest";

let registrationSequence = 0;
let operationSequence = 0;

export async function registerTenant(app, name = "Acme") {
  registrationSequence += 1;
  const registration = (
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: name,
        name: `${name} Owner`,
        email: `owner-${registrationSequence}@example.com`,
        password: "correct horse battery staple",
      })
      .expect(201)
  ).body.data;

  return {
    ...registration.tenant,
    accessToken: registration.accessToken,
    userId: registration.user.id,
  };
}

export function tenantHeaders(tenant) {
  operationSequence += 1;
  return {
    authorization: `Bearer ${tenant.accessToken}`,
    "Idempotency-Key": `test-operation-${operationSequence}`,
  };
}
