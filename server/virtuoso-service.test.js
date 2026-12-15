jest.mock("request", () => ({
  "get": jest.fn(),
}));

const request = require("request");
const {
  isSafeSparqlIri,
  buildLabelByIriQuery,
  buildLabelSearchQuery,
  querySparql,
  sparqlResponseToDocs,
} = require("./virtuoso-service");

describe("isSafeSparqlIri", () => {

  test.each([
    "https://example.com/term",
    "http://eurovoc.europa.eu/100141",
    "https://data.gov.cz/zdroj/číselníky/x?y=1#z",
  ])("Accepts %s", (iri) => {
    expect(isSafeSparqlIri(iri)).toBe(true);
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
    ["not a string", ["https://example.com/"]],
  ])("Rejects %s", (_, iri) => {
    expect(isSafeSparqlIri(iri)).toBe(false);
  });

});

describe("buildLabelByIriQuery", () => {

  test("Embeds valid IRI.", () => {
    expect(buildLabelByIriQuery("https://example.com/term"))
      .toContain("VALUES(?s) {(<https://example.com/term>)}");
  });

  test("Accepts IRI with escaped colon from the client.", () => {
    expect(buildLabelByIriQuery("https\\://example.com/term"))
      .toContain("<https://example.com/term>");
  });

  test.each([
    ["injection", "x>)} } SELECT * WHERE { ?s ?p ?o } #"],
    ["escaped colon with injection", "https\\://a/>)} } ASK {} #"],
    ["not a string", ["https://example.com/"]],
    ["undefined", undefined],
    ["too long", "https://a/" + "a".repeat(2048)],
  ])("Rejects %s.", (_, iri) => {
    expect(buildLabelByIriQuery(iri)).toBeNull();
  });

});

describe("buildLabelSearchQuery", () => {

  test("Builds prefix search with limit.", () => {
    const query = buildLabelSearchQuery("Praha");
    expect(query).toContain("?label bif:contains '\"Praha*\"' .");
    expect(query).toMatch(/\}\s*LIMIT 128\s*$/);
  });

  test("Ignores client wildcards.", () => {
    expect(buildLabelSearchQuery("*Praha*"))
      .toContain("?label bif:contains '\"Praha*\"' .");
  });

  test("Escapes SPARQL literal and removes phrase quotes.", () => {
    expect(buildLabelSearchQuery("ab'c\\d\"e"))
      .toContain("?label bif:contains '\"ab\\'c\\\\de*\"' .");
  });

  test.each([
    ["too short", "abc"],
    ["too short without wildcards", "*ab*"],
    ["not a string", ["abcd"]],
    ["too long", "a".repeat(257)],
  ])("Rejects %s.", (_, search) => {
    expect(buildLabelSearchQuery(search)).toBeNull();
  });

});

describe("sparqlResponseToDocs", () => {

  test("Ignores bindings without string ?s and ?label.", () => {
    expect(sparqlResponseToDocs({
      "results": {
        "bindings": [
          { "s": { "value": "https://example.com/1" } },
          { "label": { "value": "No subject" } },
          { "s": { "value": "https://example.com/2" }, "label": { "value": 2 } },
          null,
          { "s": { "value": "https://example.com/3" }, "label": { "value": "Three" } },
        ],
      },
    })).toEqual([{ "code": "https://example.com/3", "cs": "Three", "en": "Three" }]);
  });

  test.each([
    ["ASK result", { "head": {}, "boolean": true }],
    ["null", null],
    ["error object", { "error": "Virtuoso 37000 Error" }],
    ["bindings not an array", { "results": { "bindings": {} } }],
  ])("Throws for %s.", (_, content) => {
    expect(() => sparqlResponseToDocs(content)).toThrow();
  });

});

describe("querySparql", () => {

  const ENDPOINT = "http://virtuoso/sparql";

  beforeEach(() => {
    request.get.mockReset();
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    console.error.mockRestore();
  });

  /**
   * Respond asynchronously, as the real library does, so that an exception
   * in the response handler would not be caught by the caller.
   */
  function respondWith(error, body) {
    request.get.mockImplementation((url, callback) => {
      setImmediate(() => callback(error, {}, body));
    });
  }

  function query(sparql) {
    return new Promise((resolve) => {
      querySparql(ENDPOINT, sparql, (error, docs) => resolve({ error, docs }));
    });
  }

  test("Sends query to the endpoint with timeout.", async () => {
    respondWith(null, JSON.stringify({ "results": { "bindings": [] } }));
    await query("SELECT * WHERE {}");
    const { url, timeout } = request.get.mock.calls[0][0];
    expect(timeout).toBe(12000);
    expect(url.startsWith(ENDPOINT + "?")).toBe(true);
    const params = new URLSearchParams(url.substring(url.indexOf("?") + 1));
    expect(params.get("query")).toBe("SELECT * WHERE {}");
    expect(params.get("format")).toBe("application/sparql-results+json");
  });

  test("Returns documents.", async () => {
    respondWith(null, JSON.stringify({
      "results": {
        "bindings": [{
          "s": { "value": "https://example.com/term" },
          "label": { "value": "Term" },
        }],
      },
    }));
    expect(await query("SELECT")).toEqual({
      "error": null,
      "docs": [{ "code": "https://example.com/term", "cs": "Term", "en": "Term" }],
    });
  });

  test.each([
    ["ASK result", JSON.stringify({ "head": {}, "boolean": true })],
    ["JSON null", "null"],
    ["JSON error object", JSON.stringify({ "error": "Virtuoso 37000 Error" })],
    ["not a JSON", "Virtuoso 42000 Error SR:..."],
    ["no body", undefined],
  ])("Returns no documents for %s.", async (_, body) => {
    respondWith(null, body);
    expect(await query("SELECT")).toEqual({ "error": null, "docs": [] });
  });

  test("Returns transport error.", async () => {
    const error = new Error("ECONNREFUSED");
    respondWith(error, undefined);
    expect((await query("SELECT")).error).toBe(error);
  });

});
