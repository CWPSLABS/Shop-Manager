const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8010"
const NO_REFRESH = ["/auth/login", "/auth/signup", "/auth/refresh"]

export const tokens = {
  get access() {
    return localStorage.getItem("sm_access")
  },
  get refresh() {
    return localStorage.getItem("sm_refresh")
  },
  set(access: string, refresh: string) {
    localStorage.setItem("sm_access", access)
    localStorage.setItem("sm_refresh", refresh)
  },
  clear() {
    localStorage.removeItem("sm_access")
    localStorage.removeItem("sm_refresh")
  },
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

let refreshing: Promise<boolean> | null = null

// true = refreshed, false = server rejected the refresh token, throws = network problem
function refreshTokens(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: tokens.refresh }),
      })
      if (!res.ok) return false
      const data = await res.json()
      tokens.set(data.access_token, data.refresh_token)
      return true
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}

interface Options {
  method?: string
  body?: unknown
}

export async function api<T>(path: string, opts: Options = {}): Promise<T> {
  const send = async () => {
    try {
      return await fetch(`${API_URL}${path}`, {
        method: opts.method ?? "GET",
        headers: {
          ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
          ...(tokens.access ? { Authorization: `Bearer ${tokens.access}` } : {}),
        },
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      })
    } catch {
      throw new ApiError(0, "No connection")
    }
  }

  let res = await send()

  if (res.status === 401 && tokens.refresh && !NO_REFRESH.includes(path)) {
    let ok = false
    try {
      ok = await refreshTokens()
    } catch {
      throw new ApiError(0, "No connection")
    }
    if (!ok) {
      tokens.clear()
      window.dispatchEvent(new Event("auth:logout"))
      throw new ApiError(401, "Session expired")
    }
    res = await send()
  }

  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail)
    } catch {
      // response had no JSON body
    }
    throw new ApiError(res.status, detail)
  }

  return res.status === 204 ? (undefined as T) : res.json()
}