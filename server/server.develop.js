const path = require("path");
const express = require("express");
const bodyParser = require("body-parser");
const webpack = require("webpack");
const webpackMiddleware = require("webpack-dev-middleware");
const webpackHotMiddleware = require("webpack-hot-middleware");

const {respondWithEntryPoint} = require("./server.common");
const routes = require("./routes-map");
const server = require("./server.common");
const config = require("../build/webpack.develop.js");

(function initialize() {
  const app = express();
  app.use(bodyParser.json());
  app.use(bodyParser.urlencoded({ "extended": false }));
  server.initialize(app);
  initializeWebpack(app);
  initializeStatic(app);
  initializeEntryPoints(app);
  server.start(app);
})();

function initializeWebpack(app) {
  const webpackCompiler = webpack(config);
  app.use(webpackMiddleware(webpackCompiler, {
    "publicPath": config.output.publicPath.substr(1),
  }));
  app.use(webpackHotMiddleware(webpackCompiler));
}

function initializeStatic(app) {
  const assetsPath = path.join(__dirname, "../public/assets");
  app.use("/assets", express.static(assetsPath));
}

function initializeEntryPoints(app) {
  routes.forEach((route) => {
    app.get(route.path, createEntryPointGetHandler(route));
    app.post(route.path, createEntryPointPostHandler(route));
  });
}

function createEntryPointGetHandler(route) {
  return (req, res) => {
    respondWithEntryPoint(getEntryJavascriptFiles(route), [], route, res);
  };
}

function getEntryJavascriptFiles(route) {
  return [
    "webpack-hot-middleware.js",
    route.name + ".js",
  ];
}

function createEntryPointPostHandler(route) {
  return (req, res) => {
    const body = server.decodePostBody(req);
    respondWithEntryPoint(
      getEntryJavascriptFiles(route),
      [],
      {...route, "data": body},
      res
    );
  };
}
