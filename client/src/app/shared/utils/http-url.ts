export function isHttpUrl(value: unknown): boolean {
  if (typeof value !== "string" || /[\s\\]/.test(value)) return false;

  try {
    const scheme = /^([a-z][a-z\d+.-]*):/i.exec(value)?.[1].toLowerCase();
    const httpScheme = scheme === "http" || scheme === "https";
    // A bare domain:port is supported; other explicit schemes are not HTTP URLs.
    if (
      scheme &&
      !httpScheme &&
      ((scheme !== "localhost" && !scheme.includes(".")) ||
        !/^\d/.test(value.slice(scheme.length + 1)))
    )
      return false;
    if (httpScheme && !/^https?:\/\//i.test(value)) return false;
    const candidate = httpScheme ? value : `https://${value}`;
    if (candidate[candidate.indexOf("://") + 3] === "/") return false;
    const url = new URL(candidate);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      !url.username &&
      !url.password &&
      url.hostname.length <= 253 &&
      url.hostname.split(".").every((label) => label.length > 0 && label.length <= 63)
    );
  } catch {
    return false;
  }
}
