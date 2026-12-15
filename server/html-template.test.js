const { describe, test, expect } = require("@jest/globals");
const htmlTemplate = require("./html-template");

/**
 * Extract inline script that assigns window.serverPostData.
 * @param {string} html
 * @returns {string | null}
 */
function extractServerPostDataScript(html) {
  const match = html.match(
    /<script type="text\/javascript">\s*(window\.serverPostData = [\s\S]*?)<\/script>/);
  return match === null ? null : match[1];
}

/**
 * Evaluate the extracted script and return the assigned value.
 * @param {string} script
 */
function evaluateServerPostData(script) {
  const window = {};
  // eslint-disable-next-line no-new-func
  new Function("window", script)(window);
  return window.serverPostData;
}

function render(options) {
  return htmlTemplate.create(["app.js"], ["app.css"], {
    "lang": "cs",
    "title": "Title",
    ...options,
  });
}

describe("html-template", () => {

  test("Does not render serverPostData without data.", () => {
    const html = render({ "data": undefined });
    expect(html).not.toContain("window.serverPostData");
  });

  test("Round-trips ordinary data.", () => {
    const data = {
      "formData": { "@id": "https://example.com/dataset", "title": "Název" },
      "returnUrl": "https://example.com/return?a=1&b=2",
    };
    const script = extractServerPostDataScript(render({ data }));
    expect(script).not.toBeNull();
    expect(evaluateServerPostData(script)).toEqual(data);
  });

  test("Script end tag in data does not break out of the script element.", () => {
    const payload = "</script><script>alert(document.domain)</script>";
    const data = { "formData": payload };
    const html = render({ data });
    // The payload must not appear verbatim anywhere in the page.
    expect(html).not.toContain(payload);
    // There must be exactly the expected number of script elements:
    // serverPostData, configuration and one linked file.
    expect(html.match(/<script\b/g)).toHaveLength(3);
    expect(html.match(/<\/script>/g)).toHaveLength(3);
    // And the value must still be delivered intact to the client.
    const script = extractServerPostDataScript(html);
    expect(evaluateServerPostData(script)).toEqual(data);
  });

  test("Case variants and HTML comment openers are neutralized.", () => {
    const data = { "a": "</SCRIPT >", "b": "<!--<script>", "c": "a&b>c" };
    const html = render({ data });
    const script = extractServerPostDataScript(html);
    expect(script).not.toMatch(/[<>&]/);
    expect(evaluateServerPostData(script)).toEqual(data);
  });

  test("Line and paragraph separators round-trip.", () => {
    const data = { "text": "a\u2028b\u2029c" };
    const script = extractServerPostDataScript(render({ data }));
    expect(script).not.toMatch(/[\u2028\u2029]/);
    expect(evaluateServerPostData(script)).toEqual(data);
  });

  test("Title and lang are HTML-escaped.", () => {
    const html = render({
      "lang": "cs\" onload=\"alert(1)",
      "title": "</title><script>alert(1)</script>",
    });
    expect(html).toContain(
      "<title>&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;</title>");
    expect(html).toContain("<html lang=\"cs&quot; onload=&quot;alert(1)\">");
  });

});
