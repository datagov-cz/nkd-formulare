const server = require("./server.common");

describe("server.common decodePostBody", () => {

  const FORM = "application/x-www-form-urlencoded";

  test.each([
    FORM,
    "application/x-www-form-urlencoded; charset=UTF-8",
    "Application/X-WWW-Form-Urlencoded;charset=utf-8",
  ])("Decodes JSON-encoded form fields for %s.", (contentType) => {
    const body = server.decodePostBody({
      "headers": { "content-type": contentType },
      "body": {
        "formData": "{\"iri\":\"https://data.gov.cz/x\"}",
        "returnUrl": "\"https://lkod.example/return\"",
      },
    });
    expect(body).toEqual({
      "formData": { "iri": "https://data.gov.cz/x" },
      "returnUrl": "https://lkod.example/return",
    });
  });

  test("Returns JSON body as it is.", () => {
    const json = { "formData": { "iri": "x" } };
    const body = server.decodePostBody({
      "headers": { "content-type": "application/json" },
      "body": json,
    });
    expect(body).toBe(json);
  });

  test.each([
    ["not JSON", "x"],
    ["unquoted string", "https://lkod.example/return"],
    ["empty", ""],
    ["repeated field", ["\"a\"", "\"b\""]],
  ])("Rejects form field that is %s with 400.", (_, value) => {
    expect(() => server.decodePostBody({
      "headers": { "content-type": FORM },
      "body": { "formData": value },
    })).toThrow(expect.objectContaining({
      "status": 400,
      "message": "Form field \"formData\" is not valid JSON.",
    }));
  });

});
