const request = require("request");
const configuration = require("./server-configuration");

const SUPPORTED_LANGUAGES = ["cs", "en"];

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
    url += "&rows=" + configuration.solr_eager_rows_limit;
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
  if (typeof search !== "string" || search.length > configuration.max_search_length) {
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
  if (typeof iri !== "string" || iri.length === 0 || iri.length > configuration.max_iri_length) {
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
 * Query Solr and return only the documents.
 * Solr response is never passed to the client as it is, error responses
 * can contain query details and stack traces.
 *
 * @param {string} url Solr query URL, see {@link createSolrQueryUrl}.
 * @param {(error: * | null, docs?: object[]) => void} callback
 *  Called once, with an error on transport failure, non-2xx status or
 *  unexpected content.
 */
function querySolr(url, callback) {
  const options = { "url": url, "timeout": configuration.upstream_timeout };
  request.get(options, (error, response, body) => {
    if (error) {
      callback(error);
      return;
    }
    const status = response?.statusCode;
    let docs;
    try {
      docs = JSON.parse(body)?.response?.docs;
    } catch {
      docs = undefined;
    }
    if (status < 200 || status >= 300 || !Array.isArray(docs)) {
      console.error("Unexpected response from Solr.",
        { url, status, "body": String(body).substring(0, 1024) });
      callback(new Error("Unexpected response from Solr."));
      return;
    }
    callback(null, docs);
  });
}

module.exports = {
  "createSolrQueryUrl": createSolrQueryUrl,
  "escapeSolrTerm": escapeSolrTerm,
  "escapeSolrPhrase": escapeSolrPhrase,
  "querySolr": querySolr,
};
