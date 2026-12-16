const express = require("express");
const configuration = require("./server-configuration");
const { createSolrQueryUrl, fetchSolr } = require("./solr-service");
const {
  buildLabelByIriQuery,
  buildLabelSearchQuery,
  querySparql,
} = require("./virtuoso-service");

const EMPTY_RESPONSE = { "response": { "docs": [] } };

/**
 * Export all codelist routes from this module.
 *
 * Each codelist must support two URL query arguments for search:
 * - iri - An exact search for a given entity.
 * - search - A text based search.
 */
(function initialize() {
  const router = express.Router();
  router.get("/dataset-theme",
    createSolrGet(configuration.solr_dataset_theme, { "eager": true }));
  router.get("/media-types",
    createSolrGet(configuration.solr_media_types, { "sort": true }));
  router.get("/file-type",
    createSolrGet(configuration.solr_file_type, { "sort": true }));
  router.get("/frequency",
    createSolrGet(configuration.solr_frequency, { "sort": true, "eager": true }));
  router.get("/themes",
    createSolrGet(configuration.solr_themes));
  router.get("/continents",
    createSolrGet(configuration.solr_continents, { "eager": true }));
  router.get("/countries",
    createSolrGet(configuration.solr_countries, { "eager": true }));
  router.get("/places",
    createSolrGet(configuration.solr_places, { "eager": true }));
  router.get("/ruian",
    createSolrGet(configuration.solr_ruian, { "supportsType": true }));
  router.get("/hvd-categories",
    createSolrGet(configuration.solr_hvd_categories, { "supportsType": true }));
  router.get("/isvs",
    createSolrGet(configuration.solr_isvs));
  router.get("/related-terms",
    createRelatedTermsGet(configuration.sparql_related_terms));
  module.exports = router;
})();

/**
 * Handler that queries Solr and proxies the response.
 * When the request is not valid, an empty result is returned.
 * @param {string} baseUrl Solr core URL.
 * @param {{supportsType?: boolean, sort?: boolean, eager?: boolean}} options
 */
function createSolrGet(baseUrl, options = {}) {
  return (req, res) => {
    const url = createSolrQueryUrl(baseUrl, req.query, options);
    if (url === null) {
      res.json(EMPTY_RESPONSE);
      return;
    }
    fetchSolr(url).on("error", (error) => {
      handleError(res, error);
    }).pipe(res);
  };
}

/**
 * Handler that queries SPARQL endpoint by IRI or label search.
 * When the request is not valid, an empty result is returned.
 * @param {string} endpoint SPARQL endpoint URL.
 */
function createRelatedTermsGet(endpoint) {
  return (req, res) => {
    let query = null;
    if (req.query.iri !== undefined) {
      query = buildLabelByIriQuery(req.query.iri);
    } else if (req.query.search !== undefined) {
      query = buildLabelSearchQuery(req.query.search);
    }
    if (query === null) {
      res.json(EMPTY_RESPONSE);
      return;
    }
    querySparql(endpoint, query, (error, docs) => {
      if (error) {
        handleError(res, error);
        return;
      }
      res.json({ "response": { docs } });
    });
  };
}

function handleError(res, error) {
  console.error("Codelist query failed.", error);
  if (res.headersSent) {
    // The error happened while the response was being streamed,
    // e.g. timeout or connection reset. We can not change the status,
    // trying to do so would throw and terminate the process.
    // Close the connection so the client sees an incomplete response.
    res.destroy();
    return;
  }
  res.status(500).json({
    "message": "Failed to query codelist.",
  });
}
