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

function respondWithEntryPoint(javaScriptFiles, cssFiles, options, response) {
  const html = htmlTemplateFactory.create(javaScriptFiles, cssFiles, options);
  response.writeHead(200, {"Content-Type": "text/html"});
  response.end(html);
}

module.exports = {
  "initialize" : initialize,
  "start": start,
  "respondWithEntryPoint": respondWithEntryPoint,
};
