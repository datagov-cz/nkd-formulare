const configuration = require("../configuration");


module.exports = {
  "port": configuration["port"],
  "solr_media_types": configuration["solr_media_types"],
  "solr_dataset_theme": configuration["solr_dataset_theme"],
  "solr_file_type": configuration["solr_file_type"],
  "solr_frequency": configuration["solr_frequency"],
  "solr_ruian": configuration["solr_ruian"],
  "solr_themes": configuration["solr_themes"],
  "solr_continents": configuration["solr_continents"],
  "solr_countries": configuration["solr_countries"],
  "solr_places": configuration["solr_places"],
  "solr_isvs": configuration["solr_isvs"],
  "solr_hvd_categories": configuration["solr_hvd_categories"],
  "sparql_related_terms": configuration["sparql_related_terms"],
  //
  "base_url": configuration["base_url"],
  "client_api_base_url": configuration["client_api_base_url"],
  "server_api_base_url": configuration["server_api_base_url"],
  "dereference_proxy": configuration["dereference_proxy"],
  "databox": configuration["nkod_databox"],
  /**
   * Timeout in milliseconds for requests to Solr and SPARQL endpoints,
   * applies to both connection and response.
   */
  "upstream_timeout": 12000,
  /** Maximum number of results for text search in SPARQL endpoint. */
  "sparql_search_limit": 128,
  /** Maximum length of user search text for Solr and SPARQL endpoints. */
  "max_search_length": 256,
  /** Maximum length of user provided IRI for Solr and SPARQL endpoints. */
  "max_iri_length": 2048,
  /**
   * Number of rows requested from Solr for codelists loaded at once.
   * Must be bigger than any codelist.
   */
  "solr_eager_rows_limit": 1048576,
};
