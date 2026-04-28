/**
 * Anakin SDK — public entry point.
 *
 * Quickstart:
 *   import { Anakin } from '@anakin-io/sdk'
 *   const client = new Anakin({ apiKey: 'ak-...' })
 *   const doc = await client.scrape('https://example.com', { formats: ['markdown'] })
 *   console.log(doc.markdown)
 *
 * Surface defined in docs/SDK_API_CONTRACT.md (in the main repo).
 */

import { SUPPORTED_COUNTRIES } from './countries.js'
import { JobFailedError } from './errors.js'
import {
  DEFAULT_POLL_INTERVAL_MS,
  DEFAULT_POLL_MAX_INTERVAL_MS,
  DEFAULT_POLL_TIMEOUT_MS,
  HttpClient,
} from './http.js'
import type {
  AgenticSearchOptions,
  AgenticSearchResult,
  AnakinClientOptions,
  BrowserSession,
  BrowserSessionHandle,
  Country,
  CrawlOptions,
  CrawlResult,
  Document,
  MapOptions,
  MapResult,
  ScrapeOptions,
  SearchOptions,
  SearchResult,
  SessionsCreateOptions,
  SessionsListOptions,
  WireOptions,
  WireResult,
} from './types.js'

interface PolledJobBody {
  status?: string
  error?: string | { code?: string; message?: string }
  job_id?: string
  jobId?: string
  id?: string
  [key: string]: unknown
}

export class Anakin {
  /** CRUD on browser sessions used for authenticated scraping. */
  readonly sessions: SessionsClient

  private readonly http: HttpClient
  private readonly pollIntervalMs: number
  private readonly pollMaxIntervalMs: number
  private readonly pollTimeoutMs: number

  constructor(options: AnakinClientOptions = {}) {
    this.http = new HttpClient({
      apiKey: options.apiKey,
      baseUrl: options.baseUrl,
      timeoutMs: options.timeoutMs,
      maxRetries: options.maxRetries,
    })
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
    this.pollMaxIntervalMs = options.pollMaxIntervalMs ?? DEFAULT_POLL_MAX_INTERVAL_MS
    this.pollTimeoutMs = options.pollTimeoutMs ?? DEFAULT_POLL_TIMEOUT_MS
    this.sessions = new SessionsClient(this.http)
  }

  // ─── scrape ────────────────────────────────────────────────────────────────

  async scrape(url: string, options: ScrapeOptions = {}): Promise<Document> {
    const body: Record<string, unknown> = {
      url,
      formats: options.formats ?? ['markdown'],
      country: options.country ?? 'us',
      useBrowser: options.useBrowser ?? false,
      generateJson: options.generateJson ?? false,
      forceFresh: options.forceFresh ?? false,
    }
    if (options.sessionId !== undefined) body['sessionId'] = options.sessionId
    if (options.sessionName !== undefined) body['sessionName'] = options.sessionName

    const submitted = await this.http.post<PolledJobBody>('/url-scraper', body)
    const jobId = requireJobId(submitted)
    const result = await this.pollJob<Document & PolledJobBody>(
      `/url-scraper/${jobId}`,
      options.pollTimeoutMs,
    )
    if (result.status === 'failed') {
      throw new JobFailedError(
        typeof result.error === 'string' ? result.error : 'Scrape job failed',
        { body: result },
      )
    }
    return result
  }

  // ─── map ──────────────────────────────────────────────────────────────────

  async map(url: string, options: MapOptions = {}): Promise<MapResult> {
    const body: Record<string, unknown> = {
      url,
      limit: options.limit ?? 100,
      depth: options.depth ?? 2,
      limitPerLevel: options.limitPerLevel ?? 100,
      includeSubdomains: options.includeSubdomains ?? false,
      includeExternalLinks: options.includeExternalLinks ?? false,
      useBrowser: options.useBrowser ?? false,
    }
    if (options.search !== undefined) body['search'] = options.search
    if (options.sessionId !== undefined) body['sessionId'] = options.sessionId

    const submitted = await this.http.post<PolledJobBody>('/map', body)
    const jobId = requireJobId(submitted)
    const result = await this.pollJob<MapResult & PolledJobBody>(
      `/map/${jobId}`,
      options.pollTimeoutMs,
    )
    if (result.status === 'failed') {
      throw new JobFailedError(
        typeof result.error === 'string' ? result.error : 'Map job failed',
        { body: result },
      )
    }
    return normalizeMapResult(result)
  }

  // ─── crawl ────────────────────────────────────────────────────────────────

  async crawl(url: string, options: CrawlOptions = {}): Promise<CrawlResult> {
    const body: Record<string, unknown> = {
      url,
      maxPages: options.maxPages ?? 10,
      depth: options.depth ?? 1,
      country: options.country ?? 'us',
      useBrowser: options.useBrowser ?? false,
    }
    if (options.includePatterns) body['includePatterns'] = options.includePatterns
    if (options.excludePatterns) body['excludePatterns'] = options.excludePatterns
    if (options.sessionId !== undefined) body['sessionId'] = options.sessionId

    const submitted = await this.http.post<PolledJobBody>('/crawl', body)
    const jobId = requireJobId(submitted)
    const result = await this.pollJob<CrawlResult & PolledJobBody>(
      `/crawl/${jobId}`,
      options.pollTimeoutMs,
    )
    if (result.status === 'failed') {
      throw new JobFailedError(
        typeof result.error === 'string' ? result.error : 'Crawl job failed',
        { body: result },
      )
    }
    return normalizeCrawlResult(result)
  }

  // ─── search (synchronous) ─────────────────────────────────────────────────

  async search(prompt: string, options: SearchOptions = {}): Promise<SearchResult> {
    const body = { prompt, limit: options.limit ?? 5 }
    return await this.http.post<SearchResult>('/search', body)
  }

  // ─── agentic_search ───────────────────────────────────────────────────────

  async agenticSearch(
    prompt: string,
    options: AgenticSearchOptions = {},
  ): Promise<AgenticSearchResult> {
    const body: Record<string, unknown> = {
      prompt,
      useBrowser: options.useBrowser ?? true,
    }
    if (options.schema !== undefined) body['schema'] = options.schema

    const submitted = await this.http.post<PolledJobBody>('/agentic-search', body)
    const jobId = requireJobId(submitted)
    const result = await this.pollJob<AgenticSearchResult & PolledJobBody>(
      `/agentic-search/${jobId}`,
      options.pollTimeoutMs,
    )
    if (result.status === 'failed') {
      throw new JobFailedError(
        typeof result.error === 'string' ? result.error : 'Agentic-search job failed',
        { body: result },
      )
    }
    return result
  }

  // ─── wire (Holocron) ─────────────────────────────────────────────────────

  async wire(
    actionId: string,
    params: Record<string, unknown>,
    options: WireOptions = {},
  ): Promise<WireResult> {
    const submitted = await this.http.post<PolledJobBody>('/holocron/task', {
      action_id: actionId,
      params,
    })
    const jobId = requireJobId(submitted)
    // Note: wire polls /v1/holocron/jobs/:id, NOT /v1/holocron/task/:id
    const raw = await this.pollJob<PolledJobBody>(
      `/holocron/jobs/${jobId}`,
      options.pollTimeoutMs,
    )
    const rawData = raw['data']
    const rawError = raw['error']
    const result: WireResult = {
      jobId: typeof raw['job_id'] === 'string' ? raw['job_id'] : jobId,
      status: raw.status === 'failed' ? 'failed' : 'completed',
      data:
        typeof rawData === 'object' && rawData !== null && !Array.isArray(rawData)
          ? (rawData as Record<string, unknown>)
          : undefined,
      creditsUsed: typeof raw['credits_used'] === 'number' ? raw['credits_used'] : 0,
      executionMs: typeof raw['execution_ms'] === 'number' ? raw['execution_ms'] : 0,
      error:
        typeof rawError === 'object' && rawError !== null && !Array.isArray(rawError)
          ? (rawError as { code: string; message: string })
          : undefined,
    }
    if (result.status === 'failed') {
      throw new JobFailedError(result.error?.message ?? 'Wire action failed', {
        body: raw,
      })
    }
    return result
  }

  // ─── countries (static, no network call) ──────────────────────────────────

  countries(): Country[] {
    return [...SUPPORTED_COUNTRIES]
  }

  // ─── internals ────────────────────────────────────────────────────────────

  private async pollJob<T extends PolledJobBody>(
    path: string,
    overrideTimeout?: number,
  ): Promise<T> {
    return await this.http.poll<T>(path, {
      isTerminal: isJobTerminal,
      pollIntervalMs: this.pollIntervalMs,
      pollMaxIntervalMs: this.pollMaxIntervalMs,
      pollTimeoutMs: overrideTimeout ?? this.pollTimeoutMs,
    })
  }
}

// ─── Sub-namespaces ──────────────────────────────────────────────────────────

export class SessionsClient {
  constructor(private readonly http: HttpClient) {}

  async list(options: SessionsListOptions = {}): Promise<BrowserSession[]> {
    const params = options.domain ? { domain: options.domain } : undefined
    const body = await this.http.get<unknown>('/sessions', params)
    const items = unwrapList(body, 'sessions')
    return items.map(normalizeBrowserSession)
  }

  async create(options: SessionsCreateOptions): Promise<BrowserSessionHandle> {
    return await this.http.post<BrowserSessionHandle>('/sessions/manual-start', {
      websiteUrl: options.websiteUrl,
      name: options.name,
      record: options.record ?? false,
      sessionType: options.sessionType ?? 'manual',
    })
  }

  async save(browserInstanceId: string): Promise<BrowserSession> {
    const result = await this.http.post<Record<string, unknown>>('/sessions/manual-save', {
      browserInstanceId,
    })
    return normalizeBrowserSession(result)
  }

  async update(sessionId: string, params: { name: string }): Promise<BrowserSession> {
    const result = await this.http.patch<Record<string, unknown>>(`/sessions/${sessionId}`, params)
    return normalizeBrowserSession(result)
  }

  async delete(sessionId: string): Promise<void> {
    await this.http.delete(`/sessions/${sessionId}`)
  }
}

// ─── helpers ─────────────────────────────────────────────────────────────────

function isJobTerminal(body: PolledJobBody): boolean {
  return body.status === 'completed' || body.status === 'failed'
}

function requireJobId(body: PolledJobBody): string {
  const candidate = body.jobId ?? body.job_id ?? body.id
  if (typeof candidate !== 'string' || !candidate) {
    throw new Error(
      `Anakin API response did not include a job id: ${JSON.stringify(body)}. ` +
        'This is likely an SDK/API version mismatch.',
    )
  }
  return candidate
}

function unwrapList(body: unknown, key: string): Record<string, unknown>[] {
  if (Array.isArray(body)) return body as Record<string, unknown>[]
  if (body && typeof body === 'object') {
    const items = (body as Record<string, unknown>)[key]
    if (Array.isArray(items)) return items as Record<string, unknown>[]
    if (items === null || items === undefined) return []
  }
  return []
}

function normalizeBrowserSession(raw: Record<string, unknown>): BrowserSession {
  // API uses both "id" and "sessionId" depending on endpoint — normalise to .id.
  const id = (raw['sessionId'] ?? raw['id']) as string
  return {
    id,
    name: typeof raw['name'] === 'string' ? raw['name'] : undefined,
    websiteUrl: typeof raw['websiteUrl'] === 'string' ? raw['websiteUrl'] : undefined,
    websiteDomain: typeof raw['websiteDomain'] === 'string' ? raw['websiteDomain'] : undefined,
    isActive: raw['isActive'] !== false,
    createdAt: typeof raw['createdAt'] === 'string' ? raw['createdAt'] : undefined,
    lastUsedAt: typeof raw['lastUsedAt'] === 'string' ? raw['lastUsedAt'] : undefined,
    expiresAt: typeof raw['expiresAt'] === 'string' ? raw['expiresAt'] : undefined,
    cookieCount: typeof raw['cookieCount'] === 'number' ? raw['cookieCount'] : undefined,
    storageItemCount:
      typeof raw['storageItemCount'] === 'number' ? raw['storageItemCount'] : undefined,
  }
}

function normalizeMapResult(raw: PolledJobBody): MapResult {
  return {
    id: typeof raw['id'] === 'string' ? raw['id'] : '',
    url: typeof raw['url'] === 'string' ? raw['url'] : '',
    links: Array.isArray(raw['links']) ? (raw['links'] as string[]) : [],
    totalLinks: typeof raw['totalLinks'] === 'number' ? raw['totalLinks'] : 0,
    externalLinks: Array.isArray(raw['externalLinks']) ? (raw['externalLinks'] as string[]) : [],
    totalExternalLinks:
      typeof raw['totalExternalLinks'] === 'number' ? raw['totalExternalLinks'] : 0,
    durationMs: typeof raw['durationMs'] === 'number' ? raw['durationMs'] : 0,
  }
}

function normalizeCrawlResult(raw: PolledJobBody): CrawlResult {
  // API returns `results` array; SDK exposes it as `pages` for clarity.
  const pagesRaw = Array.isArray(raw['results'])
    ? (raw['results'] as Record<string, unknown>[])
    : []
  return {
    id: typeof raw['id'] === 'string' ? raw['id'] : '',
    url: typeof raw['url'] === 'string' ? raw['url'] : '',
    totalPages: typeof raw['totalPages'] === 'number' ? raw['totalPages'] : 0,
    completedPages: typeof raw['completedPages'] === 'number' ? raw['completedPages'] : 0,
    pages: pagesRaw.map((p) => ({
      url: typeof p['url'] === 'string' ? p['url'] : '',
      status: p['status'] === 'failed' ? 'failed' : 'completed',
      markdown: typeof p['markdown'] === 'string' ? p['markdown'] : undefined,
      html: typeof p['html'] === 'string' ? p['html'] : undefined,
      durationMs: typeof p['durationMs'] === 'number' ? p['durationMs'] : 0,
      error: typeof p['error'] === 'string' ? p['error'] : undefined,
    })),
    durationMs: typeof raw['durationMs'] === 'number' ? raw['durationMs'] : 0,
  }
}
