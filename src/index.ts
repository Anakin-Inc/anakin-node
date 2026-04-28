/**
 * Public API for `@anakin-io/sdk`.
 */

export { Anakin, SessionsClient } from './client.js'

export {
  AnakinError,
  AuthenticationError,
  ConfigurationError,
  ForbiddenError,
  InsufficientCreditsError,
  InvalidRequestError,
  JobFailedError,
  JobTimeoutError,
  NetworkError,
  NotFoundError,
  RateLimitError,
  ServerError,
  WireAuthRequiredError,
} from './errors.js'

export type {
  AnakinErrorOptions,
  InsufficientCreditsOptions,
  RateLimitOptions,
  WireAuthRequiredOptions,
} from './errors.js'

export type {
  AgenticSearchData,
  AgenticSearchOptions,
  AgenticSearchResult,
  AnakinClientOptions,
  BrowserSession,
  BrowserSessionHandle,
  Country,
  CrawlOptions,
  CrawlPage,
  CrawlResult,
  Document,
  MapOptions,
  MapResult,
  ScrapeFormat,
  ScrapeOptions,
  SearchOptions,
  SearchResult,
  SearchResultItem,
  SessionsCreateOptions,
  SessionsListOptions,
  TerminalStatus,
  WireErrorBody,
  WireOptions,
  WireResult,
} from './types.js'

export { SUPPORTED_COUNTRIES, SUPPORTED_COUNTRY_CODES } from './countries.js'

export { VERSION } from './version.js'
