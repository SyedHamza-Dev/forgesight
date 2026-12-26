/** Only same-site paths are accepted as a place to return to after sign-in. */
export function safeNext(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  return value;
}

export function loginUrl(next: string, { expired = false } = {}): string {
  const params = new URLSearchParams();
  if (expired) params.set("expired", "1");
  if (safeNext(next) !== "/") params.set("next", safeNext(next));
  const query = params.toString();
  return query ? `/login?${query}` : "/login";
}
