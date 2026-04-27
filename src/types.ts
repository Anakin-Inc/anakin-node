/**
 * Response types for the Anakin SDK.
 *
 * Wire format mirrors the API exactly (camelCase). These types are exported so
 * users get full IDE autocomplete on every method's return value.
 *
 * Shape source: docs/SDK_API_CONTRACT.md, section 5 (in the main repo).
 */

export type ScrapeFormat =
  | 'markdown'
  | 'html'
  | 'cleanedHtml'
  | 'json'
  | 'links'
  | 'images'
  | 'screenshot'
  | 'screenshotFullPage'
  | 'summary'

export type TerminalStatus = 'completed' | 'failed'

/** Single document — returned by `scrape()` and per-item from `scrapeBatch()`. */
export interface Document {
  id: string
  url: string
  status: TerminalStatus
  cached: boolean
  durationMs: number
  createdAt?: string | undefined
  completedAt?: string | undefined

  // Content (only the formats requested are populated)
  markdown?: string | undefined
  html?: string | undefined
  cleanedHtml?: string | undefined
  links?: string[] | undefined
  images?: string[] | undefined
  summary?: string | undefined
  generatedJson?: Record<string, unknown> | undefined
  screenshotUrl?: string | undefined
  fullPageScreenshotUrl?: string | undefined

  // On failure
  error?: string | undefined
}

export interface MapResult {
  id: string
  url: string
  links: string[]
  totalLinks: number
  externalLinks: string[]
  totalExternalLinks: number
  durationMs: number
}

export interface CrawlPage {
  url: string
  status: TerminalStatus
  markdown?: string | undefined
  html?: string | undefined
  durationMs: number
  error?: string | undefined
}

export interface CrawlResult {
  id: string
  url: string
  totalPages: number
  completedPages: number
  pages: CrawlPage[]
  durationMs: number
}

export interface SearchResultItem {
  url: string
  title?: string | undefined
  snippet?: string | undefined
  date?: string | undefined
  lastUpdated?: string | undefined
}

export interface SearchResult {
  id: string
  results: SearchResultItem[]
}

export interface AgenticSearchData {
  summary?: string | undefined
  structured_data?: Record<string, unknown> | undefined
  data_schema?: Record<string, unknown> | undefined
}

export interface AgenticSearchResult {
  id: string
  status: TerminalStatus
  jobType: string
  generatedJson?: AgenticSearchData | undefined
  cached: boolean
  createdAt?: string | undefined
  completedAt?: string | undefined
  durationMs: number
  error?: string | undefined
}

export interface WireErrorBody {
  code: string
  message: string
}

export interface WireResult {
  jobId: string
  status: TerminalStatus
  data?: Record<string, unknown> | undefined
  creditsUsed: number
  executionMs: number
  error?: WireErrorBody | undefined
}

export interface BrowserSession {
  id: string
  name?: string | undefined
  websiteUrl?: string | undefined
  websiteDomain?: string | undefined
  isActive: boolean
  createdAt?: string | undefined
  lastUsedAt?: string | undefined
  expiresAt?: string | undefined
  cookieCount?: number | undefined
  storageItemCount?: number | undefined
}

export interface BrowserSessionHandle {
  sessionId: string
  novncUrl?: string | undefined
  accessToken?: string | undefined
  expiresIn?: number | undefined
  wsUrl?: string | undefined
}

export interface Country {
  code: string
  name?: string | undefined
}

// ─── Method options ──────────────────────────────────────────────────────────

export interface AnakinClientOptions {
  apiKey?: string
  baseUrl?: string
  timeoutMs?: number
  maxRetries?: number
  pollIntervalMs?: number
  pollMaxIntervalMs?: number
  pollTimeoutMs?: number
}

export interface ScrapeOptions {
  formats?: ScrapeFormat[]
  country?: string
  useBrowser?: boolean
  generateJson?: boolean
  forceFresh?: boolean
  sessionId?: string
  sessionName?: string
  pollTimeoutMs?: number
}

export interface MapOptions {
  limit?: number
  depth?: number
  limitPerLevel?: number
  includeSubdomains?: boolean
  includeExternalLinks?: boolean
  search?: string
  useBrowser?: boolean
  sessionId?: string
  pollTimeoutMs?: number
}

export interface CrawlOptions {
  maxPages?: number
  depth?: number
  includePatterns?: string[]
  excludePatterns?: string[]
  country?: string
  useBrowser?: boolean
  sessionId?: string
  pollTimeoutMs?: number
}

export interface SearchOptions {
  limit?: number
}

export interface AgenticSearchOptions {
  useBrowser?: boolean
  schema?: Record<string, unknown>
  pollTimeoutMs?: number
}

export interface WireOptions {
  pollTimeoutMs?: number
}

export interface SessionsListOptions {
  domain?: string
}

export interface SessionsCreateOptions {
  websiteUrl: string
  name: string
  record?: boolean
  sessionType?: string
}
