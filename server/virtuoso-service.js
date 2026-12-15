const request = require("request");
const configuration = require("./server-configuration");

/**
 * Absolute HTTP(S) IRI that can be safely placed into SPARQL IRIREF "<...>".
 * Rejects characters that are not allowed in IRIREF:
 * control characters, space, <>"{}|^` and backslash.
 * https://www.w3.org/TR/sparql11-query/#rIRIREF
 */
// eslint-disable-next-line no-control-regex
const SAFE_SPARQL_IRI = /^https?:\/\/[^\x00-\x20<>"{}|^`\\]+$/;

/**
 * Virtuoso does not support shorter bif:contains search.
 */
const MIN_SEARCH_LENGTH = 4;

/**
 * @param {string} iri
 * @returns {boolean} True if the IRI can be embedded into a SPARQL query.
 */
function isSafeSparqlIri(iri) {
  return typeof iri === "string" && SAFE_SPARQL_IRI.test(iri);
}

/**
 * Query for skos:prefLabel of a resource with given IRI.
 * @param {string} iri Client may escape the colon as "https\://".
 * @returns {string | null} Query or null when the IRI is not valid.
 */
function buildLabelByIriQuery(iri) {
  if (typeof iri !== "string" || iri.length > configuration.max_iri_length) {
    return null;
  }
  // Client escapes the colon for Solr as "https\://", we need to get rid of it.
  iri = iri.replace("\\://", "://");
  if (!isSafeSparqlIri(iri)) {
    return null;
  }
  return `
    PREFIX bif: <bif:>
    PREFIX skos: <http://www.w3.org/2004/02/skos/core#>

    SELECT ?s ?label WHERE {
      VALUES(?s) {(<${iri}>)}
      ?s skos:prefLabel ?label .
    } LIMIT 10
    `;
}

/**
 * Query for resources with skos:prefLabel starting with given text.
 * We search only using label as the Vuetify filter values on client side
 * and does not work well when the string is not in the result label.
 * @param {string} search User search text, wildcards are ignored.
 * @returns {string | null} Query or null when the search is not supported.
 */
function buildLabelSearchQuery(search) {
  if (typeof search !== "string" || search.length > configuration.max_search_length) {
    return null;
  }
  // Strip all wildcards — we append our own trailing wildcard below.
  const strippedSearch = search.replace(/\*/g, "");

  // bif:contains phrase escaping — two levels:
  //   SPARQL literal level ('...'): escape \ first, then escape ' as \'
  //   bif:contains phrase level ("..."): remove " (no in-phrase escape exists)
  // https://docs.openlinksw.com/virtuoso/textexprsyntax/
  // https://docs.openlinksw.com/virtuoso/sparqlextensions/
  // https://docs.openlinksw.com/virtuoso/bifcontainsoptions/
  const escapedSearch = strippedSearch
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/"/g, "");

  if (escapedSearch.length < MIN_SEARCH_LENGTH) {
    return null;
  }

  return `
    PREFIX bif: <bif:>
    PREFIX skos: <http://www.w3.org/2004/02/skos/core#>

    SELECT ?s ?label WHERE {
      ?s skos:prefLabel ?label .
      ?label bif:contains '"${escapedSearch}*"' .
    } LIMIT ${configuration.sparql_search_limit}
    `;
}

/**
 * Execute query and transform the result into Solr-like documents.
 *
 * The callback is called exactly once and this function never throws
 * from the asynchronous response handler, as that would terminate the process.
 * An unexpected response (not JSON, not a SELECT result) yields no documents.
 *
 * @param {string} endpoint SPARQL endpoint URL.
 * @param {string} query SPARQL SELECT query with ?s and ?label.
 * @param {(error: Error | null, docs?: {code: string, cs: string, en: string}[]) => void} callback
 */
function querySparql(endpoint, query, callback) {
  const url = endpoint
    + "?default-graph-uri="
    + "&query=" + encodeURIComponent(query)
    + "&format=application%2Fsparql-results%2Bjson&timeout=0&signal_void=on";
  const options = { "url": url, "timeout": configuration.upstream_timeout };
  request.get(options, (error, _response, body) => {
    if (error) {
      if (isTimeoutError(error)) {
        console.warn(
          "SPARQL query timed out after %d ms.",
          configuration.upstream_timeout,
          { endpoint, "code": error.code, "connect": error.connect === true, query });
      }
      callback(error);
      return;
    }
    let docs;
    try {
      docs = sparqlResponseToDocs(JSON.parse(body));
    } catch {
      // Virtuoso could have returned something which is not a JSON,
      // like an error message.
      console.error("Unexpected response from SPARQL endpoint.");
      docs = [];
    }
    callback(null, docs);
  });
}

/**
 * The request library reports a connection timeout as ETIMEDOUT
 * (with error.connect === true) and a response timeout as ESOCKETTIMEDOUT.
 * @param {*} error
 * @returns {boolean}
 */
function isTimeoutError(error) {
  return error?.code === "ETIMEDOUT" || error?.code === "ESOCKETTIMEDOUT";
}

/**
 * Transform SPARQL JSON result into Solr-like documents.
 * Bindings without string values for ?s and ?label are ignored.
 * @param {*} content Parsed SPARQL JSON result.
 * @returns {{code: string, cs: string, en: string}[]}
 * @throws When the content is not a SPARQL SELECT result.
 */
function sparqlResponseToDocs(content) {
  const bindings = content?.results?.bindings;
  if (!Array.isArray(bindings)) {
    throw new Error("Missing results.bindings.");
  }
  return bindings
    .filter((item) => typeof item?.s?.value === "string"
      && typeof item?.label?.value === "string")
    .map((item) => ({
      "code": item.s.value,
      "cs": item.label.value,
      "en": item.label.value,
    }));
}

module.exports = {
  "isSafeSparqlIri": isSafeSparqlIri,
  "buildLabelByIriQuery": buildLabelByIriQuery,
  "buildLabelSearchQuery": buildLabelSearchQuery,
  "querySparql": querySparql,
  "sparqlResponseToDocs": sparqlResponseToDocs,
};
