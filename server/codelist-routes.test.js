const { describe, test, expect } = require("@jest/globals");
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

/**
 * @returns {string} SPARQL query sent in the last request.get call.
 */
function lastSparqlQuery() {
  const url = request.get.mock.calls[request.get.mock.calls.length - 1][0];
  const query = new URLSearchParams(url.substring(url.indexOf("?") + 1)).get("query");
  return query;
}

const EMPTY = { "response": { "docs": [] } };

describe("codelist-routes /related-terms?iri=", () => {

  beforeEach(() => {
    request.get.mockReset();
    // Respond as Virtuoso with one binding.
    request.get.mockImplementation((url, callback) => {
      callback(null, {}, JSON.stringify({
        "results": {
          "bindings": [{
            "s": { "value": "https://example.com/term" },
            "label": { "value": "Term" },
          }],
        },
      }));
    });
  });

  test("Valid IRI is queried.", async () => {
    const iri = "https://example.com/term";
    const response = await get(
      "/codelist/related-terms?iri=" + encodeURIComponent(iri));
    expect(response.status).toBe(200);
    expect(response.json.response.docs).toHaveLength(1);
    expect(request.get).toHaveBeenCalledTimes(1);
    expect(lastSparqlQuery()).toContain(`VALUES(?s) {(<${iri}>)}`);
  });

  test("IRI with escaped colon from the client is queried.", async () => {
    const response = await get(
      "/codelist/related-terms?iri=" + encodeURIComponent("https\\://example.com/term"));
    expect(response.status).toBe(200);
    expect(request.get).toHaveBeenCalledTimes(1);
    expect(lastSparqlQuery()).toContain("<https://example.com/term>");
  });

  test.each([
    ["IRIREF breakout", "x>)} } SELECT * WHERE { GRAPH ?g { ?s ?p ?o } } #"],
    ["breakout after valid prefix", "https://example.com/>)} } ASK {} #"],
    ["space", "https://example.com/a b"],
    ["newline", "https://example.com/a\nb"],
    ["double quote", "https://example.com/\""],
    ["curly brace", "https://example.com/{"],
    ["backslash", "https://example.com/\\u003E"],
    ["backtick", "https://example.com/`"],
    ["non-http scheme", "javascript:alert(1)"],
    ["relative", "/relative/path"],
    ["empty", ""],
  ])("Rejects %s without querying Virtuoso.", async (_, iri) => {
    const response = await get(
      "/codelist/related-terms?iri=" + encodeURIComponent(iri));
    expect(response.status).toBe(200);
    expect(response.json).toEqual(EMPTY);
    expect(request.get).not.toHaveBeenCalled();
  });

  test("Array value is ignored.", async () => {
    const response = await get(
      "/codelist/related-terms?iri=https://a.com/&iri=https://b.com/");
    expect(response.status).toBe(200);
    expect(response.json).toEqual(EMPTY);
    expect(request.get).not.toHaveBeenCalled();
  });

});

describe("codelist-routes SPARQL response handling", () => {

  /**
   * Make request.get respond asynchronously, as the real library does,
   * so that an exception in the callback is not caught by Express.
   */
  function respondWith(error, body) {
    request.get.mockReset();
    request.get.mockImplementation((url, callback) => {
      setImmediate(() => callback(error, {}, body));
    });
  }

  const url = "/codelist/related-terms?iri="
    + encodeURIComponent("https://example.com/term");

  test.each([
    ["ASK result", JSON.stringify({ "head": {}, "boolean": true })],
    ["JSON null", "null"],
    ["JSON error object", JSON.stringify({ "error": "Virtuoso 37000 Error" })],
    ["bindings not an array", JSON.stringify({ "results": { "bindings": {} } })],
    ["not a JSON", "Virtuoso 42000 Error SR:..."],
  ])("Responds with empty docs for %s.", async (_, body) => {
    respondWith(null, body);
    const response = await get(url);
    expect(response.status).toBe(200);
    expect(response.json).toEqual(EMPTY);
  });

  test("Ignores bindings without string ?s and ?label.", async () => {
    respondWith(null, JSON.stringify({
      "results": {
        "bindings": [
          { "s": { "value": "https://example.com/1" } },
          { "label": { "value": "No subject" } },
          { "s": { "value": "https://example.com/2" }, "label": { "value": 2 } },
          null,
          { "s": { "value": "https://example.com/3" }, "label": { "value": "Three" } },
        ],
      },
    }));
    const response = await get(url);
    expect(response.status).toBe(200);
    expect(response.json.response.docs).toEqual([{
      "code": "https://example.com/3",
      "cs": "Three",
      "en": "Three",
    }]);
  });

  test("Responds with 500 on transport error.", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    respondWith(new Error("ECONNREFUSED"), undefined);
    const response = await get(url);
    expect(response.status).toBe(500);
    console.error.mockRestore();
  });

});
