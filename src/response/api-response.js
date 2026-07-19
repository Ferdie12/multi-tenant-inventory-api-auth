/**
 * @param {import("express").Response} res
 * @param {{status?: number, message: string, data: unknown, pagination?: unknown}} options
 */
export function sendSuccess(res, { status = 200, message, data, pagination }) {
  return res.status(status).json({
    status: "ok",
    message,
    data,
    ...(pagination ? { pagination } : {}),
  });
}

/**
 * @param {import("express").Response} res
 * @param {{status: number, message: string, code?: string, errors?: string[]}} options
 */
export function sendError(res, { status, message, code, errors }) {
  return res.status(status).json({
    status: "error",
    message,
    ...(code && /^([A-Z][A-Z0-9_]+)$/.test(code) ? { code } : {}),
    ...(errors ? { errors } : {}),
  });
}
