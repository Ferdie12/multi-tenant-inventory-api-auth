import { prisma } from "./database.js";
import { HttpError } from "../error/response-error.js";
import type { Prisma } from "@prisma/client";

const MAX_SERIALIZABLE_ATTEMPTS = 3;

export async function serializableTransaction<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; attempt <= MAX_SERIALIZABLE_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: "Serializable",
      });
    } catch (error: unknown) {
      const errorCode =
        typeof error === "object" && error !== null && "code" in error
          ? (error as { code?: string }).code
          : undefined;
      const canRetry =
        errorCode === "P2034" && attempt < MAX_SERIALIZABLE_ATTEMPTS;
      if (canRetry) continue;
      if (errorCode === "P2034") {
        throw new HttpError(
          409,
          "Concurrent operation could not be completed",
          undefined,
          "CONCURRENT_MODIFICATION",
        );
      }
      throw error;
    }
  }
  throw new Error("Serializable transaction exhausted without a result");
}
