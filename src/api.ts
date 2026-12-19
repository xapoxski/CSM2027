export async function api<T = any>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch(`/api${url}`, { ...options, headers, credentials: "include" });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Handlingen kunne ikke gennemføres");
  return data;
}
export const money = new Intl.NumberFormat("da-DK", { style: "currency", currency: "DKK" });
export const date = (value?: string) => value ? new Intl.DateTimeFormat("da-DK", { dateStyle: "medium", timeStyle: value.includes("T") && !/T00:00:00(?:\.000)?Z?$/.test(value) ? "short" : undefined }).format(new Date(value)) : "—";
