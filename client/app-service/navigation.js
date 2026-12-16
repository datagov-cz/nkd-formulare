const ALLOWED_PROTOCOLS = ["https:", "http:", "mailto:"];

/**
 * Open given absolute URL in a new window.
 * The URL is restricted to http(s) and mailto.
 *
 * @param {string} value
 */
export function openUrlInThisWindow(value) {
  if (typeof value !== "string" || value.length === 0) {
    return;
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    console.warn("Ignoring invalid URL.", value);
    return;
  }
  if (!ALLOWED_PROTOCOLS.includes(url.protocol)) {
    console.warn("Ignoring URL with unsupported protocol.", value);
    return;
  }
  window.open(url.href);
}
