const config = require("./server-configuration");
const htmlTemplateFactory = require("./html-template");

function initialize(app) {
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(config.server_api_base_url + "codelist", require("./codelist-routes"));
}
function securityHeaders(_, res, next) {
  // Framing is allowed on purpose, the forms may be embedded by third parties.

  // Content-Security-Policy is not set, the page can be served through
  // a third party proxy which controls the headers anyway.

  // Respect content-type header do not guess.
  res.setHeader("X-Content-Type-Options", "nosniff");

  next();
}

function start(app) {
  const port = config.port;
  app.listen(port, function onStart(error) {
    if (error) {
      console.error(error);
    }
    console.info("Listening on http://localhost:%s.", port);
  });
}

/**
 * Return POST body, form fields carry JSON-encoded values and are decoded.
 * @throws {Error} With status 400 when a form field is not valid JSON.
 */
function decodePostBody(req) {
  if (getMediaType(req) !== "application/x-www-form-urlencoded") {
    return req.body;
  }
  // Object.fromEntries defines own properties, so "__proto__" is a plain key.
  return Object.fromEntries(Object.entries(req.body)
    .map(([key, value]) => [key, decodeFormField(key, value)]));
}

/**
 * @returns {string} Content type without parameters such as charset.
 */
function getMediaType(req) {
  const contentType = req.headers["content-type"] ?? "";
  return contentType.split(";")[0].trim().toLowerCase();
}

function decodeFormField(key, value) {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      // Reported below.
    }
  }
  const error = new Error(`Form field "${key}" is not valid JSON.`);
  error.status = 400;
  error.expose = true;
  throw error;
}

function respondWithEntryPoint(javaScriptFiles, cssFiles, options, response) {
  const html = htmlTemplateFactory.create(javaScriptFiles, cssFiles, options);
  response.writeHead(200, {"Content-Type": "text/html"});
  response.end(html);
}

module.exports = {
  "initialize" : initialize,
  "start": start,
  "respondWithEntryPoint": respondWithEntryPoint,
  "decodePostBody": decodePostBody,
};
