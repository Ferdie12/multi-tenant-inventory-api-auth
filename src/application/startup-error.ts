import { RuntimeConfigurationError } from "../error/runtime-configuration-error";

export function startupFailureMessage(error: unknown): string {
  if (error instanceof RuntimeConfigurationError) {
    return `[startup] configuration error: ${error.message}`;
  }
  return "[startup] runtime dependencies unavailable";
}
