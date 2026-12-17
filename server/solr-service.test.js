jest.mock("request", () => ({
  "get": jest.fn(),
}));

const request = require("request");
const {
  createSolrQueryUrl,
  escapeSolrTerm,
  escapeSolrPhrase,
  querySolr,
} = require("./solr-service");

const BASE = "http://solr/core";

/**
 * @returns {{q: string, fq: string | null, sort: string | null, rows: string | null}}
 */
function parse(url) {
  expect(url.startsWith(BASE + "/query?")).toBe(true);
  const params = new URLSearchParams(url.substring(url.indexOf("?") + 1));
  // Only expected arguments must be present.
  const allowed = ["q", "fq", "sort", "rows"];
  for (const key of params.keys()) {
    expect(allowed).toContain(key);
  }
  return {
    "q": params.get("q"),
    "fq": params.get("fq"),
    "sort": params.get("sort"),
    "rows": params.get("rows"),
  };
}

describe("createSolrQueryUrl", () => {

  // Client usage, must remain unchanged.

  test.each([
    ["match all", { "search": "*:*", "lang": "cs" }, "cs:(*:*)"],
    ["wildcard search", { "search": "*Praha*", "lang": "en" }, "en:(*Praha*)"],
    ["multi word search", { "search": "*Praha  1*", "lang": "cs" }, "cs:(*Praha 1*)"],
    ["czech characters", { "search": "*životní prostředí*", "lang": "cs" }, "cs:(*životní prostředí*)"],
    ["no wildcards", { "search": "Brno", "lang": "cs" }, "cs:(Brno)"],
    ["search at length limit", { "search": "a".repeat(256), "lang": "cs" }, "cs:(" + "a".repeat(256) + ")"],
    ["IRI with escaped colon", { "iri": "http\\://eurovoc.europa.eu/100141" },
      "code:http\\:\\/\\/eurovoc.europa.eu\\/100141"],
    ["IRI without escaped colon", { "iri": "https://a.example/b" },
      "code:https\\:\\/\\/a.example\\/b"],
    ["non-http IRI", { "iri": "urn:x:1" }, "code:urn\\:x\\:1"],
  ])("Builds query for %s.", (_, query, expected) => {
    expect(parse(createSolrQueryUrl(BASE, query)).q).toBe(expected);
  });

  test("Search has priority over IRI.", () => {
    const url = createSolrQueryUrl(BASE, { "search": "x", "lang": "cs", "iri": "https://a/" });
    expect(parse(url).q).toBe("cs:(x)");
  });

  test("Type filter when supported.", () => {
    const type = "https://linked.cuzk.cz/ontology/ruian/TypPrvku/OB";
    const query = { "search": "*Brno*", "lang": "cs", "type": type };
    expect(parse(createSolrQueryUrl(BASE, query, { "supportsType": true })).fq)
      .toBe("type:\"" + type + "\"");
    expect(parse(createSolrQueryUrl(BASE, query)).fq).toBeNull();
  });

  test("Sort and eager options.", () => {
    const query = { "search": "*:*", "lang": "cs" };
    expect(parse(createSolrQueryUrl(BASE, query))).toEqual(
      { "q": "cs:(*:*)", "fq": null, "sort": null, "rows": null });
    expect(parse(createSolrQueryUrl(BASE, query, { "sort": true, "eager": true }))).toEqual(
      { "q": "cs:(*:*)", "fq": null, "sort": "priority desc", "rows": "1048576" });
  });

  // Escaping of user input.

  test.each([
    ["query syntax in search",
      { "search": "*a) OR {!func}x:/.*/ c~2 [a TO z]*", "lang": "cs" },
      "cs:(*a\\) OR \\{\\!func\\}x\\:\\/.\\*\\/ c\\~2 \\[a TO z\\]*)"],
    ["wildcards inside search",
      { "search": "*a*b?c*", "lang": "cs" }, "cs:(*a\\*b\\?c*)"],
    ["parameter injection in search",
      // The final "*" is a trailing wildcard, the rest is escaped.
      { "search": "x&rows=1&fq=*:*", "lang": "cs" }, "cs:(x\\&rows=1\\&fq=\\*\\:*)"],
    ["query syntax in IRI",
      { "iri": "x OR *:*" }, "code:x\\ OR\\ \\*\\:\\*"],
  ])("Escapes %s.", (_, query, expected) => {
    expect(parse(createSolrQueryUrl(BASE, query)).q).toBe(expected);
  });

  test("Quote in type does not end the phrase.", () => {
    const query = { "search": "x", "lang": "cs", "type": "a\" OR type:*" };
    expect(parse(createSolrQueryUrl(BASE, query, { "supportsType": true })).fq)
      .toBe("type:\"a\\\" OR type:*\"");
  });

  // Rejected input.

  test.each([
    ["local params in lang", { "search": "x", "lang": "{!join from=a to=b fromIndex=core}" }],
    ["unknown lang", { "search": "x", "lang": "de" }],
    ["missing lang", { "search": "x" }],
    ["array lang", { "search": "x", "lang": ["cs", "en"] }],
    ["array search", { "search": ["a", "b"], "lang": "cs" }],
    ["object search", { "search": { "a": "b" }, "lang": "cs" }],
    ["only wildcards", { "search": "***", "lang": "cs" }],
    ["only whitespace", { "search": " \t ", "lang": "cs" }],
    ["too long search", { "search": "a".repeat(257), "lang": "cs" }],
    ["missing search and iri", { "lang": "cs" }],
    ["empty IRI", { "iri": "" }],
    ["array IRI", { "iri": ["https://a/", "https://b/"] }],
    ["too long IRI", { "iri": "https://a/" + "a".repeat(2048) }],
  ])("Rejects %s.", (_, query) => {
    expect(createSolrQueryUrl(BASE, query)).toBeNull();
  });

  test("Rejects array type.", () => {
    const query = { "search": "x", "lang": "cs", "type": ["a", "b"] };
    expect(createSolrQueryUrl(BASE, query, { "supportsType": true })).toBeNull();
  });

});

describe("escapeSolrTerm", () => {

  test("Escapes every special character.", () => {
    expect(escapeSolrTerm("+-&|!(){}[]^\"~*?:\\/ "))
      .toBe("\\+\\-\\&\\|\\!\\(\\)\\{\\}\\[\\]\\^\\\"\\~\\*\\?\\:\\\\\\/\\ ");
  });

  test("Keeps ordinary text.", () => {
    expect(escapeSolrTerm("Název_1.2")).toBe("Název_1.2");
  });

});

describe("escapeSolrPhrase", () => {

  test("Escapes quote and backslash only.", () => {
    expect(escapeSolrPhrase("a\"b\\c:*")).toBe("a\\\"b\\\\c:*");
  });

});

describe("querySolr", () => {

  beforeEach(() => {
    request.get.mockReset();
    jest.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    console.error.mockRestore();
  });

  function solrResponds(statusCode, body) {
    request.get.mockImplementation((options, callback) => {
      setImmediate(() => callback(null, { statusCode }, body));
    });
  }

  function query() {
    return new Promise((resolve) => {
      querySolr("http://solr/core/query?q=x", (error, docs) => {
        resolve({ error, docs });
      });
    });
  }

  test("Returns only documents.", async () => {
    solrResponds(200, JSON.stringify({
      "responseHeader": { "params": { "q": "x" } },
      "response": { "numFound": 1, "docs": [{ "code": "a" }] },
    }));
    expect(await query()).toEqual({ "error": null, "docs": [{ "code": "a" }] });
    expect(request.get.mock.calls[0][0]).toEqual({
      "url": "http://solr/core/query?q=x",
      "timeout": 12000,
    });
  });

  test.each([
    ["Solr error", 400, JSON.stringify({
      "error": { "msg": "org.apache.solr.search.SyntaxError: x" },
    })],
    ["server error page", 500, "<html>java.lang.Exception</html>"],
    ["missing documents", 200, JSON.stringify({ "response": {} })],
  ])("Fails on %s.", async (_, statusCode, body) => {
    solrResponds(statusCode, body);
    const { error, docs } = await query();
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("Unexpected response from Solr.");
    expect(docs).toBeUndefined();
  });

});
