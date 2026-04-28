/**
 * Internal HTTP layer for the Anakin SDK.
 *
 * Wraps native `fetch` with:
 * - API key injection (X-API-Key header)
 * - Exponential backoff with jitter on 429 / 5xx / network errors
 * - Retry-After honoured on 429
 * - Error normalisation into the SDK error hierarchy
 * - Polling helper that exponentially backs off until terminal state
 *
 * Not part of the public API.
 */

import { VERSION } from './version.js'
import {
  AnakinError,
  AuthenticationError,
  ConfigurationError,
  ForbiddenError,
  InsufficientCreditsError,
  InvalidRequestError,
  JobTimeoutError,
  NetworkError,
  NotFoundError,
  RateLimitError,
  ServerError,
  WireAuthRequiredError,
} from './errors.js'

export const DEFAULT_BASE_URL = 'https://api.anakin.io/v1'
export const DEFAULT_TIMEOUT_MS = 60_000
export const DEFAULT_MAX_RETRIES = 4
export const DEFAULT_POLL_INTERVAL_MS = 1_000
export const DEFAULT_POLL_MAX_INTERVAL_MS = 10_000
export const DEFAULT_POLL_TIMEOUT_MS = 300_000

const RETRYABLE_STATUS = new Set([429, 502, 503, 504])

export interface HttpClientOptions {
  apiKey?: string | undefined
  baseUrl?: string | undefined
  timeoutMs?: number | undefined
  maxRetries?: number | undefined
}

export interface PollOptions<T> {
  isTerminal: (body: T) => boolean
  pollIntervalMs?: number
  pollMaxIntervalMs?: number
  pollTimeoutMs?: number
}

type Json = Record<string, unknown> | unknown[] | null

export class HttpClient {
  private readonly apiKey: string
  private readonly baseUrl: string
  private readonly timeoutMs: number
  private readonly maxRetries: number

  constructor(options: HttpClientOptions = {}) {
    const apiKey = options.apiKey ?? process.env['ANAKIN_API_KEY']
    if (!apiKey) {
      throw new ConfigurationError(
        'Anakin API key not provided. Pass apiKey=... or set ANAKIN_API_KEY env var.',
      )
    }
    this.apiKey = apiKey
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, '')
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES
  }

  async post<T = Json>(path: string, body?: Record<string, unknown>): Promise<T> {
    return this.request<T>('POST', path, { body })
  }

  async get<T = Json>(path: string, params?: Record<string, string>): Promise<T> {
    return this.request<T>('GET', path, { params })
  }

  async patch<T = Json>(path: string, body?: Record<string, unknown>): Promise<T> {
    return this.request<T>('PATCH', path, { body })
  }

  async delete<T = Json>(path: string): Promise<T> {
    return this.request<T>('DELETE', path)
  }

  /**
   * Poll `path` until `isTerminal(body)` returns true, then return the body.
   * Backoff: starts at `pollIntervalMs`, multiplied by 1.5 each iteration,
   * capped at `pollMaxIntervalMs`. Total wall time bounded by `pollTimeoutMs`.
   */
  async poll<T extends Json>(path: string, opts: PollOptions<T>): Promise<T> {
    const pollInterval = opts.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS
    const pollMaxInterval = opts.pollMaxIntervalMs ?? DEFAULT_POLL_MAX_INTERVAL_MS
    const pollTimeout = opts.pollTimeoutMs ?? DEFAULT_POLL_TIMEOUT_MS

    const deadline = Date.now() + pollTimeout
    let wait = pollInterval
    let attempts = 0
    for (;;) {
      attempts += 1
      const body = await this.get<T>(path)
      if (opts.isTerminal(body)) return body
      const remaining = deadline - Date.now()
      if (remaining <= 0) {
        throw new JobTimeoutError(
          `Polling ${path} did not reach terminal state within ${pollTimeout}ms (${attempts} polls).`,
        )
      }
      const sleepFor = Math.min(wait, remaining)
      await sleep(sleepFor)
      wait = Math.min(wait * 1.5, pollMaxInterval)
    }
  }

  // ─── Internal ────────────────────────────────────────────────────────────

  private async request<T>(
    method: string,
    path: string,
    {
      body,
      params,
    }: {
      body?: Record<string, unknown> | undefined
      params?: Record<string, string> | undefined
    } = {},
  ): Promise<T> {
    const url = this.buildUrl(path, params)
    const headers: Record<string, string> = {
      'X-API-Key': this.apiKey,
      'User-Agent': `@anakin-io/sdk/${VERSION}`,
      Accept: 'application/json',
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json'

    let attempt = 0
    for (;;) {
      attempt += 1
      let response: Response
      try {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), this.timeoutMs)
        try {
          response = await fetch(url, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : null,
            signal: controller.signal,
          })
        } finally {
          clearTimeout(timer)
        }
      } catch (err) {
        if (attempt > this.maxRetries) {
          throw new NetworkError(
            `Network error after ${attempt} attempts: ${(err as Error).message}`,
          )
        }
        await this.backoff(attempt, undefined)
        continue
      }

      if (RETRYABLE_STATUS.has(response.status) && attempt <= this.maxRetries) {
        const retryAfter = parseRetryAfter(response)
        await this.backoff(attempt, retryAfter)
        continue
      }

      return this.handleResponse<T>(response)
    }
  }

  private buildUrl(path: string, params?: Record<string, string>): string {
    const url = new URL(`${this.baseUrl}${path}`)
    if (params) {
      for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
    }
    return url.toString()
  }

  private async handleResponse<T>(response: Response): Promise<T> {
    let bodyText = ''
    try {
      bodyText = await response.text()
    } catch {
      // ignore — leave empty
    }
    let body: Record<string, unknown> = {}
    if (bodyText) {
      try {
        const parsed = JSON.parse(bodyText) as unknown
        if (parsed && typeof parsed === 'object') {
          body = parsed as Record<string, unknown>
        } else {
          // Top-level array or scalar — return as-is for the caller to handle.
          return parsed as T
        }
      } catch {
        // non-JSON body — fall through with empty body
      }
    }

    const requestId = response.headers.get('X-Request-Id') ?? undefined
    if (response.ok) return body as T

    const { message, code } = extractError(body, response.statusText || 'Unknown error')
    const opts = { statusCode: response.status, requestId, code, body }

    switch (response.status) {
      case 400:
        throw new InvalidRequestError(message, opts)
      case 401: {
        if (code === 'AUTH_REQUIRED') {
          const errObj = isObject(body['error']) ? body['error'] : null
          const connectUrl =
            errObj && typeof errObj['connect_url'] === 'string' ? errObj['connect_url'] : undefined
          if (connectUrl) {
            throw new WireAuthRequiredError(message, { ...opts, connectUrl })
          }
        }
        throw new AuthenticationError(message, opts)
      }
      case 402: {
        const errObj = isObject(body['error']) ? body['error'] : null
        const balance =
          errObj && typeof errObj['balance'] === 'number' ? errObj['balance'] : undefined
        const required =
          errObj && typeof errObj['required'] === 'number' ? errObj['required'] : undefined
        throw new InsufficientCreditsError(message, { ...opts, balance, required })
      }
      case 403:
        throw new ForbiddenError(message, opts)
      case 404:
        throw new NotFoundError(message, opts)
      case 429:
        throw new RateLimitError(message, { ...opts, retryAfter: parseRetryAfter(response) })
      default:
        if (response.status >= 500 && response.status < 600) {
          throw new ServerError(message, opts)
        }
        throw new AnakinError(message, opts)
    }
  }

  private async backoff(attempt: number, retryAfterSeconds: number | undefined): Promise<void> {
    let delayMs: number
    if (retryAfterSeconds !== undefined && retryAfterSeconds > 0) {
      delayMs = retryAfterSeconds * 1000
    } else {
      // 250, 500, 1000, 2000ms with full jitter
      const base = 250 * 2 ** (attempt - 1)
      delayMs = Math.random() * base
    }
    await sleep(delayMs)
  }
}

// ─── helpers ─────────────────────────────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function parseRetryAfter(response: Response): number | undefined {
  const raw = response.headers.get('Retry-After')
  if (!raw) return undefined
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : undefined
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

interface ExtractedError {
  message: string
  code: string | undefined
}

function extractError(body: Record<string, unknown>, fallback: string): ExtractedError {
  const err = body['error']
  if (isObject(err)) {
    const message = typeof err['message'] === 'string' ? err['message'] : fallback
    const code = typeof err['code'] === 'string' ? err['code'] : undefined
    return { message, code }
  }
  if (typeof err === 'string') {
    const message = typeof body['message'] === 'string' ? body['message'] : fallback
    return { message, code: err }
  }
  const message = typeof body['message'] === 'string' ? body['message'] : fallback
  return { message, code: undefined }
}
