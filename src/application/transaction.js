import { prisma } from "./database.js";
import { HttpError } from "../error/response-error.js";

const MAX_SERIALIZABLE_ATTEMPTS = 3;

export async function serializableTransaction(operation) {
  for (let attempt = 1; attempt <= MAX_SERIALIZABLE_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(operation, {
        isolationLevel: "Serializable",
      });
    } catch (error) {
      const canRetry =
        error?.code === "P2034" && attempt < MAX_SERIALIZABLE_ATTEMPTS;
      if (canRetry) continue;
      if (error?.code === "P2034") {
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
}
