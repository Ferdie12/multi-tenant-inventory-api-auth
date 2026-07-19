import request from "supertest";
import type { Application } from "express";

export type TenantContext = {
  id: string;
  name: string;
  accessToken: string;
  userId: string;
};

let registrationSequence = 0;
let operationSequence = 0;

export async function registerTenant(app: Application, name = "Acme"): Promise<TenantContext> {
  registrationSequence += 1;
  const registration = (
    await request(app)
      .post("/auth/register")
      .send({
        tenantName: name,
        name: `${name} Owner`,
        email: `owner-${registrationSequence}@example.com`,
        password: "Correct horse battery staple!",
      })
      .expect(201)
  ).body.data;

  return {
    ...registration.tenant,
    accessToken: registration.accessToken,
    userId: registration.user.id,
  };
}

export function tenantHeaders(tenant: TenantContext): Record<string, string> {
  operationSequence += 1;
  return {
    authorization: `Bearer ${tenant.accessToken}`,
    "Idempotency-Key": `test-operation-${operationSequence}`,
  };
}
