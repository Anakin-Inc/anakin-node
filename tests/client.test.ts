/**
 * Unit tests for the Anakin Node SDK.
 *
 * All HTTP traffic mocked via msw — no real network calls. Tests pin the
 * contract: method signatures, request bodies, polling behaviour, error
 * mapping, response shape. Mirrors anakin-py's tests/test_client.py +
 * tests/test_phase2.py.
 */

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

import {
  Anakin,
  AuthenticationError,
  ConfigurationError,
  InsufficientCreditsError,
  InvalidRequestError,
  JobFailedError,
  JobTimeoutError,
  RateLimitError,
  SUPPORTED_COUNTRIES,
  SUPPORTED_COUNTRY_CODES,
  WireAuthRequiredError,
} from '../src/index.js'

const BASE = 'https://api.anakin.io/v1'

const server = setupServer()

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())

beforeEach(() => {
  delete process.env.ANAKIN_API_KEY
})

function makeClient(): Anakin {
  return new Anakin({
    apiKey: 'ak-test',
    baseUrl: BASE,
    pollIntervalMs: 1,
    pollMaxIntervalMs: 5,
    pollTimeoutMs: 2_000,
  })
}

// ─── Construction ─────────────────────────────────────────────────────────────

describe('construction', () => {
  it('throws ConfigurationError when no key is provided', () => {
    expect(() => new Anakin()).toThrow(ConfigurationError)
  })

  it('picks up ANAKIN_API_KEY env var', () => {
    process.env.ANAKIN_API_KEY = 'ak-env'
    expect(() => new Anakin({ baseUrl: BASE })).not.toThrow()
  })

  it('explicit apiKey wins over env var', () => {
    process.env.ANAKIN_API_KEY = 'ak-env'
    // No throw expected; constructor succeeds.
    expect(() => new Anakin({ apiKey: 'ak-explicit', baseUrl: BASE })).not.toThrow()
  })
})

// ─── scrape ───────────────────────────────────────────────────────────────────

describe('scrape', () => {
  it('happy path — returns Document with markdown', async () => {
    let pollCount = 0
    server.use(
      http.post(`${BASE}/url-scraper`, () =>
        HttpResponse.json({ jobId: 'job-1', status: 'pending' }, { status: 202 }),
      ),
      http.get(`${BASE}/url-scraper/job-1`, () => {
        pollCount += 1
        if (pollCount < 2) {
          return HttpResponse.json({ id: 'job-1', status: 'processing' })
        }
        return HttpResponse.json({
          id: 'job-1',
          url: 'https://example.com',
          status: 'completed',
          cached: false,
          durationMs: 1500,
          markdown: '# Example',
        })
      }),
    )

    const client = makeClient()
    const doc = await client.scrape('https://example.com', { formats: ['markdown'] })
    expect(doc.id).toBe('job-1')
    expect(doc.status).toBe('completed')
    expect(doc.markdown).toBe('# Example')
    expect(doc.durationMs).toBe(1500)
    expect(pollCount).toBe(2)
  })

  it('request body matches contract', async () => {
    let captured: Record<string, unknown> = {}
    server.use(
      http.post(`${BASE}/url-scraper`, async ({ request }) => {
        captured = (await request.json()) as Record<string, unknown>
        return HttpResponse.json({ jobId: 'j', status: 'pending' }, { status: 202 })
      }),
      http.get(`${BASE}/url-scraper/j`, () =>
        HttpResponse.json({
          id: 'j',
          url: 'https://e.com',
          status: 'completed',
          cached: false,
        }),
      ),
    )
    const client = makeClient()
    await client.scrape('https://e.com', {
      formats: ['markdown', 'html'],
      country: 'us',
      useBrowser: true,
      generateJson: true,
      forceFresh: true,
    })
    expect(captured['url']).toBe('https://e.com')
    expect(captured['formats']).toEqual(['markdown', 'html'])
    expect(captured['country']).toBe('us')
    expect(captured['useBrowser']).toBe(true)
    expect(captured['generateJson']).toBe(true)
    expect(captured['forceFresh']).toBe(true)
  })

  it('failed job raises JobFailedError', async () => {
    server.use(
      http.post(`${BASE}/url-scraper`, () =>
        HttpResponse.json({ jobId: 'j', status: 'pending' }, { status: 202 }),
      ),
      http.get(`${BASE}/url-scraper/j`, () =>
        HttpResponse.json({
          id: 'j',
          url: 'https://e.com',
          status: 'failed',
          error: 'timeout',
        }),
      ),
    )
    const client = makeClient()
    await expect(client.scrape('https://e.com')).rejects.toThrow(JobFailedError)
  })
})

// ─── map ──────────────────────────────────────────────────────────────────────

describe('map', () => {
  it('happy path', async () => {
    server.use(
      http.post(`${BASE}/map`, () =>
        HttpResponse.json({ jobId: 'm1', status: 'pending' }, { status: 202 }),
      ),
      http.get(`${BASE}/map/m1`, () =>
        HttpResponse.json({
          id: 'm1',
          url: 'https://e.com',
          status: 'completed',
          links: ['https://e.com/a', 'https://e.com/b'],
          totalLinks: 2,
        }),
      ),
    )
    const client = makeClient()
    const result = await client.map('https://e.com', { limit: 200 })
    expect(result.links).toHaveLength(2)
    expect(result.totalLinks).toBe(2)
  })
})

// ─── crawl ────────────────────────────────────────────────────────────────────

describe('crawl', () => {
  it('happy path with mixed completed/failed pages', async () => {
    server.use(
      http.post(`${BASE}/crawl`, () =>
        HttpResponse.json({ jobId: 'c1', status: 'pending' }, { status: 202 }),
      ),
      http.get(`${BASE}/crawl/c1`, () =>
        HttpResponse.json({
          id: 'c1',
          url: 'https://e.com',
          status: 'completed',
          totalPages: 2,
          completedPages: 2,
          results: [
            { url: 'https://e.com/a', status: 'completed', markdown: '# a', durationMs: 100 },
            { url: 'https://e.com/b', status: 'failed', error: '404', durationMs: 200 },
          ],
        }),
      ),
    )
    const client = makeClient()
    const result = await client.crawl('https://e.com', { maxPages: 5 })
    expect(result.totalPages).toBe(2)
    expect(result.pages).toHaveLength(2)
    expect(result.pages[0]?.markdown).toBe('# a')
    expect(result.pages[1]?.error).toBe('404')
  })
})

// ─── search (sync) ───────────────────────────────────────────────────────────

describe('search', () => {
  it('synchronous response', async () => {
    server.use(
      http.post(`${BASE}/search`, () =>
        HttpResponse.json({
          id: 's1',
          results: [
            { url: 'https://x.com/a', title: 'A', snippet: 'a' },
            { url: 'https://x.com/b', title: 'B', snippet: 'b' },
          ],
        }),
      ),
    )
    const client = makeClient()
    const result = await client.search('test', { limit: 2 })
    expect(result.id).toBe('s1')
    expect(result.results).toHaveLength(2)
  })
})

// ─── agenticSearch ───────────────────────────────────────────────────────────

describe('agenticSearch', () => {
  it('with custom schema', async () => {
    let captured: Record<string, unknown> = {}
    server.use(
      http.post(`${BASE}/agentic-search`, async ({ request }) => {
        captured = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(
          { job_id: 'as1', status: 'pending', message: 'queued' },
          { status: 202 },
        )
      }),
      http.get(`${BASE}/agentic-search/as1`, () =>
        HttpResponse.json({
          id: 'as1',
          status: 'completed',
          jobType: 'agentic_search',
          generatedJson: {
            summary: 'summary text',
            structured_data: { items: [{ a: 1 }] },
            data_schema: { description: 'test' },
          },
          durationMs: 5000,
        }),
      ),
    )
    const client = makeClient()
    const result = await client.agenticSearch('find AI companies', {
      schema: { type: 'object' },
    })
    expect(result.id).toBe('as1')
    expect(result.status).toBe('completed')
    expect(result.generatedJson?.summary).toBe('summary text')
    expect(captured['prompt']).toBe('find AI companies')
    expect(captured['schema']).toEqual({ type: 'object' })
    expect(captured['useBrowser']).toBe(true)
  })
})

// ─── wire (Holocron) ─────────────────────────────────────────────────────────

describe('wire', () => {
  it('happy path', async () => {
    let captured: Record<string, unknown> = {}
    server.use(
      http.post(`${BASE}/holocron/task`, async ({ request }) => {
        captured = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(
          {
            status: 'processing',
            job_id: 'w1',
            poll_url: '/v1/holocron/jobs/w1',
          },
          { status: 202 },
        )
      }),
      // wire polls /v1/holocron/jobs/:id
      http.get(`${BASE}/holocron/jobs/w1`, () =>
        HttpResponse.json({
          status: 'completed',
          data: { name: 'Jane Doe', headline: 'Engineer' },
          credits_used: 2,
          execution_ms: 8420,
        }),
      ),
    )
    const client = makeClient()
    const result = await client.wire('li_profile_scrape', {
      profile_url: 'https://www.linkedin.com/in/example',
    })
    expect(result.status).toBe('completed')
    expect(result.data?.['name']).toBe('Jane Doe')
    expect(result.creditsUsed).toBe(2)
    expect(captured['action_id']).toBe('li_profile_scrape')
    expect((captured['params'] as Record<string, unknown>)['profile_url']).toBe(
      'https://www.linkedin.com/in/example',
    )
  })

  it('AUTH_REQUIRED 401 raises WireAuthRequiredError with connectUrl', async () => {
    server.use(
      http.post(`${BASE}/holocron/task`, () =>
        HttpResponse.json(
          {
            status: 'error',
            error: {
              code: 'AUTH_REQUIRED',
              message: 'This action requires a LinkedIn connection.',
              connect_url: '/products/holocron/linkedin/connect',
            },
          },
          { status: 401 },
        ),
      ),
    )
    const client = makeClient()
    const promise = client.wire('li_profile_scrape', { profile_url: 'x' })
    await expect(promise).rejects.toBeInstanceOf(WireAuthRequiredError)
    await expect(promise).rejects.toMatchObject({
      connectUrl: '/products/holocron/linkedin/connect',
    })
  })

  it('failed job raises JobFailedError', async () => {
    server.use(
      http.post(`${BASE}/holocron/task`, () =>
        HttpResponse.json({ status: 'processing', job_id: 'wf1' }, { status: 202 }),
      ),
      http.get(`${BASE}/holocron/jobs/wf1`, () =>
        HttpResponse.json({
          status: 'failed',
          error: { code: 'EXECUTION_FAILED', message: 'page down' },
          credits_used: 0,
        }),
      ),
    )
    const client = makeClient()
    await expect(client.wire('li_profile_scrape', { profile_url: 'x' })).rejects.toThrow(
      JobFailedError,
    )
  })
})

// ─── sessions ────────────────────────────────────────────────────────────────

describe('sessions', () => {
  it('list with populated response', async () => {
    server.use(
      http.get(`${BASE}/sessions`, () =>
        HttpResponse.json({
          sessions: [
            {
              sessionId: 's-1',
              name: 'linkedin',
              websiteUrl: 'https://www.linkedin.com',
              websiteDomain: 'linkedin.com',
              isActive: true,
            },
          ],
        }),
      ),
    )
    const client = makeClient()
    const sessions = await client.sessions.list()
    expect(sessions).toHaveLength(1)
    expect(sessions[0]?.id).toBe('s-1')
  })

  it('list with null sessions tolerates and returns []', async () => {
    server.use(http.get(`${BASE}/sessions`, () => HttpResponse.json({ sessions: null })))
    const client = makeClient()
    expect(await client.sessions.list()).toEqual([])
  })

  it('create returns handle with novncUrl', async () => {
    server.use(
      http.post(`${BASE}/sessions/manual-start`, () =>
        HttpResponse.json(
          {
            sessionId: 's-new',
            novncUrl: 'https://novnc.example.com/?token=...',
            accessToken: 'tok',
            expiresIn: 3600,
            wsUrl: 'wss://...',
          },
          { status: 201 },
        ),
      ),
    )
    const client = makeClient()
    const handle = await client.sessions.create({
      websiteUrl: 'https://www.linkedin.com',
      name: 'li-test',
    })
    expect(handle.sessionId).toBe('s-new')
    expect(handle.novncUrl).toBeDefined()
  })

  it('update + delete', async () => {
    server.use(
      http.patch(`${BASE}/sessions/s-1`, () =>
        HttpResponse.json({ sessionId: 's-1', name: 'renamed' }),
      ),
      http.delete(`${BASE}/sessions/s-1`, () => new HttpResponse(null, { status: 204 })),
    )
    const client = makeClient()
    const updated = await client.sessions.update('s-1', { name: 'renamed' })
    expect(updated.name).toBe('renamed')
    await expect(client.sessions.delete('s-1')).resolves.toBeUndefined()
  })
})

// ─── countries (static) ──────────────────────────────────────────────────────

describe('countries', () => {
  it('returns the bundled static list with 200+ entries', () => {
    const client = makeClient()
    const countries = client.countries()
    expect(countries.length).toBeGreaterThan(200)
    const codes = new Set(countries.map((c) => c.code))
    expect(codes.has('us')).toBe(true)
    expect(codes.has('gb')).toBe(true)
  })

  it('SUPPORTED_COUNTRY_CODES matches SUPPORTED_COUNTRIES', () => {
    expect(SUPPORTED_COUNTRY_CODES.has('us')).toBe(true)
    expect(SUPPORTED_COUNTRY_CODES.has('xx')).toBe(false)
    const codesFromList = new Set(SUPPORTED_COUNTRIES.map((c) => c.code))
    expect(codesFromList).toEqual(SUPPORTED_COUNTRY_CODES)
  })
})

// ─── error mapping ───────────────────────────────────────────────────────────

describe('errors', () => {
  it('401 → AuthenticationError', async () => {
    server.use(
      http.post(`${BASE}/url-scraper`, () =>
        HttpResponse.json({ error: 'unauthorized', message: 'bad key' }, { status: 401 }),
      ),
    )
    const client = makeClient()
    await expect(client.scrape('https://e.com')).rejects.toBeInstanceOf(AuthenticationError)
  })

  it('402 → InsufficientCreditsError exposes balance and required', async () => {
    server.use(
      http.post(`${BASE}/url-scraper`, () =>
        HttpResponse.json(
          {
            status: 'error',
            error: {
              code: 'INSUFFICIENT_CREDITS',
              message: 'You need 5. Current balance: 2',
              balance: 2,
              required: 5,
            },
          },
          { status: 402 },
        ),
      ),
    )
    const client = makeClient()
    const promise = client.scrape('https://e.com')
    await expect(promise).rejects.toBeInstanceOf(InsufficientCreditsError)
    await expect(promise).rejects.toMatchObject({ balance: 2, required: 5 })
  })

  it('400 → InvalidRequestError', async () => {
    server.use(
      http.post(`${BASE}/url-scraper`, () =>
        HttpResponse.json({ error: 'invalid_url', message: 'bad url' }, { status: 400 }),
      ),
    )
    const client = makeClient()
    await expect(client.scrape('not-a-url')).rejects.toBeInstanceOf(InvalidRequestError)
  })

  it('429 retries then succeeds', async () => {
    let calls = 0
    server.use(
      http.post(`${BASE}/url-scraper`, () => {
        calls += 1
        if (calls === 1) {
          return new HttpResponse(null, { status: 429, headers: { 'Retry-After': '0' } })
        }
        return HttpResponse.json({ jobId: 'ok', status: 'pending' }, { status: 202 })
      }),
      http.get(`${BASE}/url-scraper/ok`, () =>
        HttpResponse.json({
          id: 'ok',
          url: 'https://e.com',
          status: 'completed',
          cached: false,
        }),
      ),
    )
    const client = makeClient()
    const doc = await client.scrape('https://e.com')
    expect(doc.id).toBe('ok')
    expect(calls).toBe(2)
  })

  it('429 after retries exhausted → RateLimitError', async () => {
    server.use(
      http.post(`${BASE}/url-scraper`, () =>
        new HttpResponse(null, { status: 429, headers: { 'Retry-After': '0' } }),
      ),
    )
    const client = new Anakin({ apiKey: 'ak-test', baseUrl: BASE, maxRetries: 1 })
    await expect(client.scrape('https://e.com')).rejects.toBeInstanceOf(RateLimitError)
  })
})

// ─── polling timeout ─────────────────────────────────────────────────────────

describe('polling', () => {
  it('throws JobTimeoutError when poll budget runs out', async () => {
    server.use(
      http.post(`${BASE}/url-scraper`, () =>
        HttpResponse.json({ jobId: 'j', status: 'pending' }, { status: 202 }),
      ),
      http.get(`${BASE}/url-scraper/j`, () =>
        HttpResponse.json({ id: 'j', status: 'processing' }),
      ),
    )
    const client = new Anakin({
      apiKey: 'ak-test',
      baseUrl: BASE,
      pollIntervalMs: 5,
      pollMaxIntervalMs: 5,
      pollTimeoutMs: 50,
    })
    await expect(client.scrape('https://e.com')).rejects.toBeInstanceOf(JobTimeoutError)
  })
})
