import type { BootstrapResponse, DeviceLoginRequest, DeviceLoginResponse, ReceiveRequest, SyncRequest, SyncResponse } from "@gt/shared/contracts";

/** The server said no (wrong PIN, revoked phone, bad data). Retrying won't help. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly data: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** No network, or the server didn't answer in time. Safe to retry later. */
export class NetworkError extends Error {
  constructor(message = "No network") {
    super(message);
    this.name = "NetworkError";
  }
}

const TIMEOUT_MS = 15_000;

export function cleanBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

async function call<T>(baseUrl: string, path: string, init: { method: "GET" | "POST"; token?: string; deviceId?: string; body?: unknown }): Promise<T> {
  if (!baseUrl) throw new NetworkError("No server address set");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${cleanBaseUrl(baseUrl)}${path}`, {
      method: init.method,
      signal: ctrl.signal,
      headers: {
        Accept: "application/json",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
        ...(init.deviceId ? { "X-Device-Id": init.deviceId } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    if (res.status >= 500 || res.status === 0) throw new NetworkError(`Server error ${res.status}`);
    throw new ApiError(res.status, `Unexpected answer from the server (${res.status})`);
  }
  if (res.status >= 500) throw new NetworkError(`Server error ${res.status}`);
  if (!res.ok) {
    const msg = (data as { error?: string; message?: string } | null)?.error ?? (data as { message?: string } | null)?.message ?? `Refused (${res.status})`;
    throw new ApiError(res.status, msg, data);
  }
  return data as T;
}

export const api = {
  /** A refused sign-in comes back as { ok: false } with a reason, not as an error. */
  async login(baseUrl: string, body: DeviceLoginRequest): Promise<DeviceLoginResponse> {
    try {
      return await call<DeviceLoginResponse>(baseUrl, "/api/device/login", { method: "POST", body });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        const d = e.data as DeviceLoginResponse | null;
        return d && d.ok === false ? d : { ok: false, reason: "invalid", message: e.message };
      }
      throw e;
    }
  },
  bootstrap: (baseUrl: string, token: string, deviceId: string) => call<BootstrapResponse>(baseUrl, "/api/device/bootstrap", { method: "GET", token, deviceId }),
  sync: (baseUrl: string, token: string, deviceId: string, body: SyncRequest) => call<SyncResponse>(baseUrl, "/api/device/sync", { method: "POST", token, deviceId, body }),
  receive: (baseUrl: string, token: string, deviceId: string, transferId: string, body: ReceiveRequest) =>
    call<{ ok: true }>(baseUrl, `/api/device/transfers/${encodeURIComponent(transferId)}/receive`, { method: "POST", token, deviceId, body }),
};
