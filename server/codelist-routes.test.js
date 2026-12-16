const http = require("http");
const express = require("express");

jest.mock("request", () => ({
  "get": jest.fn(),
}));

const request = require("request");
const router = require("./codelist-routes");

/**
 * Perform GET on the router and return parsed JSON response.
 * @param {string} path
 */
function get(path) {
  const app = express();
  app.use("/codelist", router);
  return new Promise((resolve, reject) => {
    const server = app.listen(0, () => {
      const { port } = server.address();
      http.get(`http://127.0.0.1:${port}${path}`, (res) => {
        let body = "";
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => {
          server.close();
          resolve({ "status": res.statusCode, "json": JSON.parse(body) });
        });
      }).on("error", (error) => {
        server.close();
        reject(error);
      });
    });
  });
}

const EMPTY = { "response": { "docs": [] } };

/**
 * Routes are thin wrappers around the services, see solr-service.test.js
 * and virtuoso-service.test.js for query building and validation.
 */

describe("codelist-routes Solr", () => {

  beforeEach(() => {
    request.get.mockReset();
  });

  /**
   * Mock streaming usage: request.get({url}).on("error", ...).pipe(res).
   * @param {Error | null} error Error to emit instead of a response.
   */
  function solrResponds(error = null) {
    request.get.mockImplementation(() => {
      const handlers = {};
      const stream = {
        "on": (event, handler) => {
          handlers[event] = handler;
          return stream;
        },
        "pipe": (res) => {
          if (error) {
            handlers.error(error);
          } else {
            res.json({ "response": { "docs": ["solr"] } });
          }
        },
      };
      return stream;
    });
  }

  // Codelists loaded at once by the client (solr-autocomplete.vue),
  // must request all rows from Solr.
  test.each([
    ["dataset-theme", "/dataset-theme/query?q=cs%3A(*%3A*)&rows=1048576"],
    ["frequency", "/frequency/query?q=cs%3A(*%3A*)&sort=priority+desc&rows=1048576"],
    ["continents", "/continent/query?q=cs%3A(*%3A*)&rows=1048576"],
    ["countries", "/country/query?q=cs%3A(*%3A*)&rows=1048576"],
    ["places", "/place/query?q=cs%3A(*%3A*)&rows=1048576"],
  ])("Proxies eager query for %s to Solr.", async (codelist, expected) => {
    solrResponds();
    const response = await get("/codelist/" + codelist + "?search=*:*&lang=cs");
    expect(response).toEqual({ "status": 200, "json": { "response": { "docs": ["solr"] } } });
    const { url } = request.get.mock.calls[0][0];
    expect(url.endsWith(expected)).toBe(true);
  });

  test("Passes type filter for RUIAN.", async () => {
    solrResponds();
    await get("/codelist/ruian?search=x&lang=cs&type=https://a/OB");
    expect(request.get.mock.calls[0][0].url).toContain("&fq=");
  });

  test("Does not pass type filter for other codelists.", async () => {
    solrResponds();
    await get("/codelist/themes?search=x&lang=cs&type=https://a/OB");
    expect(request.get.mock.calls[0][0].url).not.toContain("&fq=");
  });

  test("Responds with empty docs to invalid query without querying Solr.", async () => {
    const response = await get("/codelist/themes?search=x&lang=" + encodeURIComponent("{!func}x"));
    expect(response).toEqual({ "status": 200, "json": EMPTY });
    expect(request.get).not.toHaveBeenCalled();
  });

  test("Responds with 500 on Solr error.", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    solrResponds(new Error("ECONNREFUSED"));
    const response = await get("/codelist/themes?search=x&lang=cs");
    expect(response.status).toBe(500);
    console.error.mockRestore();
  });

});

describe("codelist-routes /related-terms", () => {

  beforeEach(() => {
    request.get.mockReset();
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    console.error.mockRestore();
  });

  /**
   * Respond asynchronously, as the real library does, so that an exception
   * in the callback is not caught by Express.
   */
  function virtuosoResponds(error, body) {
    request.get.mockImplementation((url, callback) => {
      setImmediate(() => callback(error, {}, body));
    });
  }

  const BINDING = {
    "results": {
      "bindings": [{
        "s": { "value": "https://example.com/term" },
        "label": { "value": "Term" },
      }],
    },
  };

  test("Queries by IRI.", async () => {
    virtuosoResponds(null, JSON.stringify(BINDING));
    const response = await get(
      "/codelist/related-terms?iri=" + encodeURIComponent("https\\://example.com/term"));
    expect(response.status).toBe(200);
    expect(response.json.response.docs).toEqual(
      [{ "code": "https://example.com/term", "cs": "Term", "en": "Term" }]);
  });

  test("Queries by search.", async () => {
    virtuosoResponds(null, JSON.stringify(BINDING));
    const response = await get("/codelist/related-terms?search=" + encodeURIComponent("*Term*"));
    expect(response.status).toBe(200);
    expect(response.json.response.docs).toHaveLength(1);
  });

  test.each([
    ["IRI injection", "/codelist/related-terms?iri="
      + encodeURIComponent("x>)} } SELECT * WHERE { ?s ?p ?o } #")],
    ["repeated IRI", "/codelist/related-terms?iri=https://a.com/&iri=https://b.com/"],
    ["short search", "/codelist/related-terms?search=abc"],
    ["no arguments", "/codelist/related-terms"],
  ])("Responds with empty docs to %s without querying Virtuoso.", async (_, path) => {
    const response = await get(path);
    expect(response).toEqual({ "status": 200, "json": EMPTY });
    expect(request.get).not.toHaveBeenCalled();
  });

  test("Survives unexpected response.", async () => {
    virtuosoResponds(null, JSON.stringify({ "head": {}, "boolean": true }));
    const response = await get(
      "/codelist/related-terms?iri=" + encodeURIComponent("https://example.com/term"));
    expect(response).toEqual({ "status": 200, "json": EMPTY });
  });

  test("Responds with 500 on transport error.", async () => {
    virtuosoResponds(new Error("ECONNREFUSED"), undefined);
    const response = await get(
      "/codelist/related-terms?iri=" + encodeURIComponent("https://example.com/term"));
    expect(response.status).toBe(500);
  });

});
