export const API = import.meta.env.VITE_API_URL || "";

const USER_KEY = "campussync_user";
const TOKEN_KEY = "campussync_token";

export function getSession() {
  for (const store of [localStorage, sessionStorage]) {
    try {
      const raw = store.getItem(USER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && !parsed.demo && !store.getItem(TOKEN_KEY)) {
          store.removeItem(USER_KEY);
          return null;
        }
        return parsed;
      }
    } catch {
      /* ignore unreadable storage */
    }
  }
  return null;
}

export function getToken() {
  for (const store of [localStorage, sessionStorage]) {
    try {
      const token = store.getItem(TOKEN_KEY);
      if (token) return token;
    } catch {
      /* ignore */
    }
  }
  return null;
}

export function clearSession() {
  for (const store of [localStorage, sessionStorage]) {
    try {
      store.removeItem(USER_KEY);
      store.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  }
}

export function saveSession(user, token, remember) {
  clearSession();
  const store = remember ? localStorage : sessionStorage;
  try {
    store.setItem(USER_KEY, JSON.stringify(user));
    if (token) store.setItem(TOKEN_KEY, token);
  } catch {
    /* ignore */
  }
}

export async function request(path, { method = "GET", body } = {}) {
  const token = getToken();
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    const error = new Error(
      "Cannot reach the CampusSync server. Check your connection or backend status."
    );
    error.network = true;
    throw error;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    /* response had no JSON body */
  }

  if (!response.ok) {
    if (response.status === 401 && token) {
      clearSession();
      window.dispatchEvent(new CustomEvent("campussync:auth-expired"));
    }
    const error = new Error(data?.message || `Request failed with status ${response.status}.`);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}
