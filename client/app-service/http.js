
/**
 * @param {string} url
 */
export function getRemoteJsonLd(url) {
  return fetchByGetAsJson(url, "application/ld+json");
}

/**
 * @param {string} url
 * @param {string} accept Accept header.
 */
export function fetchByGetAsJson(url, accept) {
  return fetchAsJson("GET", url, accept);
}

/**
 * @param {"GET" | "POST"} method
 * @param {string} url
 * @param {string} accept
 * @param {string | undefined} content
 * @returns
 */
function fetchAsJson(method, url, accept, content = undefined) {
  if (accept === undefined) {
    accept = "application/json";
  }
  /** @type * */
  const request = {
    "method": method,
    "headers": {
      "accept": accept,
    },
  };
  if (content !== undefined) {
    request["body"] = JSON.stringify(content);
    request["headers"]["Content-Type"] = "application/json";
  }
  return fetch(url, request).then(handleJsonRequest);
}

function handleJsonRequest(response) {
  const contentType = response.headers.get("content-type");
  if (contentType === undefined || contentType === null) {
    return Promise.reject("Missing content-type.");
  }
  return response.json()
    .catch(() => {
      return Promise.reject(
        "Can't parse response as JSON, content-type: " + contentType);
    })
    .then((data) => {
      return {
        "status": response.status,
        "json": data,
      };
    });
}

/**
 * Return URL is provided by the caller (query or POST) and is used as
 * a form action. Only http(s) URLs are allowed, other schemes like
 * "javascript:" or "data:" would allow script execution.
 * Relative URLs are resolved against the current page.
 *
 * @param {*} value
 * @returns {string | undefined} Absolute URL or undefined when not allowed.
 */
export function sanitizeReturnUrl(value) {
  if (typeof value !== "string" || value.length === 0) {
    return undefined;
  }
  let url;
  try {
    url = new URL(value, window?.location?.href);
  } catch {
    console.warn("Ignoring invalid return URL.", value);
    return undefined;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    console.warn("Ignoring return URL with unsupported protocol.", value);
    return undefined;
  }
  return url.href;
}

/**
 * URL to import data from is provided by the caller (query) and fetched
 * by the browser. Only absolute http(s) URLs are allowed, the same as
 * an integrator would publish, no "data:", "blob:" or relative URLs.
 *
 * The value is only checked, not normalized, as dataset IRIs
 * can contain non-ASCII characters and must stay as they are.
 *
 * @param {*} value
 * @returns {boolean}
 */
export function isImportUrl(value) {
  if (typeof value !== "string" || value.length === 0) {
    return false;
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    console.warn("Ignoring invalid import URL.", value);
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    console.warn("Ignoring import URL with unsupported protocol.", value);
    return false;
  }
  return true;
}

export function postForm(url, values) {
  const action = sanitizeReturnUrl(url);
  if (action === undefined) {
    console.error("Can't POST data, invalid URL.", url);
    return;
  }
  const form = document.createElement("form");
  document.body.appendChild(form);
  form.method = "post";
  form.action = action;

  for (const [name, value] of Object.entries(values)) {
    if (value === undefined) {
      continue;
    }
    const formDataInput = document.createElement("input");
    formDataInput.type = "hidden";
    formDataInput.name = name;
    formDataInput.value = value;
    form.appendChild(formDataInput);
  }

  try {
    form.submit();
  } catch (error) {
    console.error("Can't POST data", error);
  }
}

