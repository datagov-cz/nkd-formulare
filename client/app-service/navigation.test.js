import { openUrlInThisWindow } from "./navigation";

describe("openUrlInNewWindow", () => {

  beforeEach(() => {
    window.open = jest.fn();
    jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    delete window.open;
    console.warn.mockRestore();
  });

  test.each([
    ["https://data.gov.cz/dataset", "https://data.gov.cz/dataset"],
    ["http://localhost:8080/a?b=1", "http://localhost:8080/a?b=1"],
    ["mailto:info@example.com", "mailto:info@example.com"],
    ["https://data.gov.cz/podmínky-užití/",
      "https://data.gov.cz/podm%C3%ADnky-u%C5%BEit%C3%AD/"],
  ])("Opens %s without opener", (value, expected) => {
    openUrlInThisWindow(value);
    expect(window.open).toHaveBeenCalledTimes(1);
    expect(window.open).toHaveBeenCalledWith(
      expected, "_blank", "noopener,noreferrer");
  });

  test.each([
    ["javascript", "javascript:alert(document.domain)"],
    ["javascript mixed case", "JaVaScRiPt:alert(1)"],
    ["javascript leading whitespace", " \tjavascript:alert(1)"],
    ["javascript with control characters", "java\tscript:alert(1)"],
    ["data", "data:text/html,<script>alert(1)</script>"],
    ["vbscript", "vbscript:msgbox(1)"],
    ["file", "file:///etc/passwd"],
    ["relative path", "/registrace-datove-sady"],
    ["empty", ""],
    ["undefined", undefined],
    ["null", null],
    ["array", ["https://data.gov.cz/"]],
    ["object", { "href": "https://data.gov.cz/" }],
  ])("Ignores %s", (_, value) => {
    openUrlInThisWindow(value);
    expect(window.open).not.toHaveBeenCalled();
  });

});
