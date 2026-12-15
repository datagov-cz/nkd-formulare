const request = require("request");
const configuration = require("./server-configuration");

/**
 * Rows limit for eager fetched codelists.
 */
const EAGER_ROWS_LIMIT = 1048576;

const SUPPORTED_LANGUAGES = ["cs", "en"];

const MAX_SEARCH_LENGTH = 200;

const MAX_IRI_LENGTH = 2048;

/**
 * Create Solr query URL from user query arguments.
 * The user input is never interpreted as Solr query syntax.
 *
 * Supported user query arguments:
 * - search + lang - Text search in the given language field.
 *   "*:*" matches all documents, for "*text*" the leading and trailing
 *   wildcards are preserved and the rest is escaped word by word.
 * - iri - Exact search by code. Client may escape the colon as "https\://".
 * - type - Optional filter by type, only when supportsType is true.
 *
 * @param {string} baseUrl Solr core URL.
 * @param {*} query Express request query.
 * @param {{supportsType?: boolean, sort?: boolean, eager?: boolean}} options
 * @returns {string | null} URL or null when the user query is not valid.
 */
function createSolrQueryUrl(baseUrl, query, options = {}) {
  let q = null;
  if (query.search !== undefined) {
    q = buildSearchQuery(query.lang, query.search);
  } else if (query.iri !== undefined) {
    q = buildIriQuery(query.iri);
  }
  if (q === null) {
    return null;
  }
  let url = baseUrl + "/query?q=" + encodeURIComponent(q);
  if (options.supportsType && query.type !== undefined) {
    if (typeof query.type !== "string") {
      return null;
    }
    const fq = "type:\"" + escapeSolrPhrase(query.type) + "\"";
    url += "&fq=" + encodeURIComponent(fq);
  }
  if (options.sort) {
    url += "&sort=priority+desc";
  }
  if (options.eager) {
    url += "&rows=" + EAGER_ROWS_LIMIT;
  }
  return url;
}

/**
 * @param {*} lang
 * @param {string} search
 * @returns {string | null}
 */
function buildSearchQuery(lang, search) {
  if (!SUPPORTED_LANGUAGES.includes(lang)) {
    return null;
  }
  if (typeof search !== "string" || search.length > MAX_SEARCH_LENGTH) {
    return null;
  }
  if (search === "*:*") {
    return lang + ":(*:*)";
  }
  const leadingWildcard = search.startsWith("*");
  const trailingWildcard = search.endsWith("*");
  const words = search
    .replace(/^\*+/, "")
    .replace(/\*+$/, "")
    .split(/\s+/)
    .filter((word) => word.length > 0)
    .map(escapeSolrTerm);
  if (words.length === 0) {
    return null;
  }
  const text = (leadingWildcard ? "*" : "")
    + words.join(" ")
    + (trailingWildcard ? "*" : "");
  return lang + ":(" + text + ")";
}

/**
 * @param {string} iri
 * @returns {string | null}
 */
function buildIriQuery(iri) {
  if (typeof iri !== "string" || iri.length === 0 || iri.length > MAX_IRI_LENGTH) {
    return null;
  }
  // Client escapes the colon for Solr as "https\://", we escape on our own.
  iri = iri.replace("\\://", "://");
  return "code:" + escapeSolrTerm(iri);
}

/**
 * Escape all Lucene/Solr query syntax characters and whitespace,
 * so the value is interpreted as a single term.
 * https://solr.apache.org/guide/8_11/the-standard-query-parser.html#escaping-special-characters
 * @param {string} value
 * @returns {string}
 */
function escapeSolrTerm(value) {
  return value.replace(/[+\-&|!(){}[\]^"~*?:\\/\s]/g, "\\$&");
}

/**
 * Escape value for use inside a quoted Solr phrase.
 * @param {string} value
 * @returns {string}
 */
function escapeSolrPhrase(value) {
  return value.replace(/[\\"]/g, "\\$&");
}

/**
 * @param {string} url Solr query URL, see {@link createSolrQueryUrl}.
 * @returns Readable stream with Solr response, emits "error" on failure.
 */
function fetchSolr(url) {
  return request.get({
    "url": url,
    "timeout": configuration.upstream_timeout,
  });
}

module.exports = {
  "createSolrQueryUrl": createSolrQueryUrl,
  "escapeSolrTerm": escapeSolrTerm,
  "escapeSolrPhrase": escapeSolrPhrase,
  "fetchSolr": fetchSolr,
};
