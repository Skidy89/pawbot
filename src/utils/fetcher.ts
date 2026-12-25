export const request = async (
  url: string,
  options: RequestInit = {},
): Promise<Response | Error> => {
  options.signal ??= AbortSignal.timeout(10_000);
  const res = await fetch(url, options);
  if (!res.ok) {
    throw new Error(`Request failed with status ${res.status}`);
  }
  return res;
};
