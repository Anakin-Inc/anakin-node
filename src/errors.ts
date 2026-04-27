/**
 * Anakin SDK error hierarchy.
 *
 * All SDK errors extend `AnakinError`. Catch the base class to handle any
 * SDK failure; catch specific subclasses for fine-grained control.
 *
 * Mirrors the Python SDK's hierarchy 1:1 (docs/SDK_API_CONTRACT.md, section 6).
 */

export interface AnakinErrorOptions {
  statusCode?: number | undefined
  requestId?: string | undefined
  code?: string | undefined
  body?: Record<string, unknown> | undefined
}

export class AnakinError extends Error {
  readonly statusCode?: number | undefined
  readonly requestId?: string | undefined
  readonly code?: string | undefined
  readonly body?: Record<string, unknown> | undefined

  constructor(message: string, options: AnakinErrorOptions = {}) {
    super(message)
    this.name = new.target.name
    this.statusCode = options.statusCode
    this.requestId = options.requestId
    this.code = options.code
    this.body = options.body
  }
}

export class ConfigurationError extends AnakinError {}
export class AuthenticationError extends AnakinError {}

export interface WireAuthRequiredOptions extends AnakinErrorOptions {
  connectUrl: string
}

/**
 * Wire action needs the user to first connect a third-party account.
 * The API returns 401 with `code="AUTH_REQUIRED"` and a `connect_url`.
 */
export class WireAuthRequiredError extends AuthenticationError {
  readonly connectUrl: string

  constructor(message: string, options: WireAuthRequiredOptions) {
    super(message, options)
    this.connectUrl = options.connectUrl
  }
}

/** Renamed from `PermissionError` to avoid clashing with Node's builtin. */
export class ForbiddenError extends AnakinError {}
export class NotFoundError extends AnakinError {}
export class InvalidRequestError extends AnakinError {}

export interface InsufficientCreditsOptions extends AnakinErrorOptions {
  balance?: number | undefined
  required?: number | undefined
}

export class InsufficientCreditsError extends AnakinError {
  readonly balance?: number | undefined
  readonly required?: number | undefined

  constructor(message: string, options: InsufficientCreditsOptions = {}) {
    super(message, options)
    this.balance = options.balance
    this.required = options.required
  }
}

export interface RateLimitOptions extends AnakinErrorOptions {
  retryAfter?: number | undefined
}

export class RateLimitError extends AnakinError {
  readonly retryAfter?: number | undefined

  constructor(message: string, options: RateLimitOptions = {}) {
    super(message, options)
    this.retryAfter = options.retryAfter
  }
}

export class ServerError extends AnakinError {}
export class JobFailedError extends AnakinError {}
export class JobTimeoutError extends AnakinError {}
export class NetworkError extends AnakinError {}
