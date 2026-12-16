const fs = require("fs");
const path = require("path");
const bodyParser = require("body-parser");
const express = require("express");

const server = require("./server.common");
const routes = require("./routes-map");

(function initialize() {
  const app = express();
  app.use(bodyParser.json());
  app.use(bodyParser.urlencoded({ "extended": false }));
  server.initialize(app);
  initializeStatic(app, express);
  initializeEntryPoints(app);
  server.start(app);
})();

function initializeStatic(app, express) {
  app.use(express.static(path.join(__dirname, "..", "dist")));
}

function initializeEntryPoints(app) {
  console.log("Preparing entry points ...");
  const distFiles = listDistFiles();
  routes.forEach((route) => {
    const files =
      distFiles.filter((file) => isFileUsedForRoute(route, file));
    const javascriptFiles = files.filter((file) => file.endsWith(".js"));
    const cssFiles = files.filter((file) => file.endsWith(".css"));
    app.get(
      route.path,
      createEntryPointGetHandler(route, javascriptFiles, cssFiles));
    app.post(
      route.path,
      createEntryPointPostHandler(route, javascriptFiles, cssFiles));
  });
  console.log("Preparing entry points ... done");
}

function listDistFiles() {
  const base = path.join(__dirname, "..", "dist");
  return fs.readdirSync(base)
    .filter((file) => fs.lstatSync(path.join(base, file)).isFile());
}

function isFileUsedForRoute(route, file) {
  return file.includes(route["name"] + ".") || file.includes("commons.");
}

function createEntryPointGetHandler(route, javascriptFiles, cssFiles) {
  return (req, res) => {
    server.respondWithEntryPoint(javascriptFiles, cssFiles, route, res);
  };
}

function createEntryPointPostHandler(route, javascriptFiles, cssFiles) {
  return (req, res) => {
    const body = server.decodePostBody(req);
    server.respondWithEntryPoint(
      javascriptFiles, cssFiles,
      {...route, "data": body},
      res
    );
  };
}
