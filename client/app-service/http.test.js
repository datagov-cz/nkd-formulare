import { sanitizeReturnUrl, isImportUrl } from "./http";
import { postOnSubmit } from "../dataset/delete/dataset-delete-service";

describe("sanitizeReturnUrl", () => {

  const originalLocation = window.location;

  beforeEach(() => {
    window.location = { "href": "https://forms.example/registrace?x=1" };
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    window.location = originalLocation;
    console.warn.mockRestore();
  });

  test.each([
    ["https://lkod.example/submit", "https://lkod.example/submit"],
    ["http://localhost:8080/return?a=1&b=2", "http://localhost:8080/return?a=1&b=2"],
    ["HTTPS://LKOD.EXAMPLE/x", "https://lkod.example/x"],
    ["return", "https://forms.example/return"],
    ["/api/submit", "https://forms.example/api/submit"],
  ])("Accepts %s", (value, expected) => {
    expect(sanitizeReturnUrl(value)).toBe(expected);
  });

  test.each([
    ["javascript", "javascript:alert(document.domain)"],
    ["javascript mixed case", "JaVaScRiPt:alert(1)"],
    ["javascript leading whitespace", " \tjavascript:alert(1)"],
    ["javascript with control characters", "java\tscript:alert(1)"],
    ["data", "data:text/html,<script>alert(1)</script>"],
    ["vbscript", "vbscript:msgbox(1)"],
    ["file", "file:///etc/passwd"],
    ["empty", ""],
    ["undefined", undefined],
    ["null", null],
    ["array", ["https://lkod.example/"]],
    ["object", { "href": "https://lkod.example/" }],
  ])("Rejects %s", (_, value) => {
    expect(sanitizeReturnUrl(value)).toBeUndefined();
  });

});

describe("postOnSubmit", () => {

  beforeEach(() => {
    window.location = { "href": "https://forms.example/" };
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    delete window.serverPostData;
    console.warn.mockRestore();
  });

  test("Posts to http(s) return URL from query.", () => {
    const $route = { "query": { "returnUrl": "https://lkod.example/" } };
    expect(postOnSubmit($route)).toBe(true);
  });

  test("Posts to http(s) return URL from server data.", () => {
    window.serverPostData = { "returnUrl": "https://lkod.example/" };
    expect(postOnSubmit({ "query": {} })).toBe(true);
  });

  test("Does not post to javascript: return URL.", () => {
    const $route = { "query": { "returnUrl": "javascript:alert(1)" } };
    expect(postOnSubmit($route)).toBe(false);
  });

});

describe("isImportUrl", () => {

  beforeEach(() => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    console.warn.mockRestore();
  });

  test.each([
    "https://data.gov.cz/zdroj/datové-sady/123",
    "http://localhost:8080/dataset.jsonld",
  ])("Accepts %s", (value) => {
    expect(isImportUrl(value)).toBe(true);
  });

  test.each([
    ["data", "data:application/json,{}"],
    ["blob", "blob:https://forms.example/1"],
    ["javascript", "javascript:alert(1)"],
    ["relative", "/codelist/themes"],
    ["empty", ""],
    ["array", ["https://data.gov.cz/"]],
  ])("Rejects %s", (_, value) => {
    expect(isImportUrl(value)).toBe(false);
  });

});
