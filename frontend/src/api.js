export class ApiError extends Error {
  constructor(status, data) {
    const message = data?.error?.message || "The request could not be completed.";
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = data?.error?.code || "request_failed";
    this.details = data?.error?.details || [];
  }
}

export async function api(path, { method = "GET", body, token, isForm = false } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined && !isForm) headers["content-type"] = "application/json";

  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, {
      error: { message: "Cannot reach the server. Check your connection and try again." },
    });
  }

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    throw new ApiError(response.status, data);
  }

  return data;
}

export function formatApiError(error) {
  if (error instanceof ApiError && error.details.length > 0) {
    return error.details.map((detail) => detail.message).join(" ");
  }
  return error?.message || "Something went wrong. Please try again.";
}

export function newClientMessageId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
