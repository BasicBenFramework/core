/**
 * BasicBen framework public API: the root barrel.
 *
 * Prefer the subpath exports ('@basicbenframework/core/db', '/auth',
 * '/hooks', …). Importing this file loads db, mail, rate limiting, all of
 * auth and WebAuthn, whether or not the app uses them.
 */

import pkg from '../package.json' with { type: 'json' }

/** @type {string} */
export const VERSION = pkg.version

// Database
export { db, query, getDb, QueryBuilder, Grammar, escapeLike } from './db/index.js'

// Hooks
export { hooks, HookManager, HOOKS } from './hooks/index.js'

// Rate limiting
export {
  createLimiter,
  rateLimit,
  parseDuration,
  clientAddress,
  MemoryStore,
  DatabaseStore
} from './server/rate-limit.js'

// Mail
export {
  sendMail,
  consoleTransport,
  httpTransport,
  smtpTransport,
  resendTransport,
  renderMail,
  resolveTransport,
  resetMailer
} from './mail/index.js'

// Short-lived credentials
export {
  issueToken,
  redeemToken,
  revokeTokens,
  listTokens,
  peekToken,
  revokeToken,
  hasRecentToken,
  pruneExpiredTokens,
  TOKEN_KINDS
} from './auth/tokens.js'

// Two-factor authentication
export {
  generateSecret,
  totp,
  hotp,
  verifyTotp,
  otpauthUri,
  encryptSecret,
  decryptSecret,
  TOTP_DEFAULTS
} from './auth/totp.js'

export {
  generateRecoveryCodes,
  hashRecoveryCodes,
  findRecoveryCode,
  lockoutState,
  registerFailure,
  MAX_ATTEMPTS,
  LOCKOUT_MS,
  RECOVERY_CODE_COUNT
} from './auth/two-factor.js'

export { encodeBase32, decodeBase32 } from './auth/base32.js'

// Passkeys (WebAuthn). Attestation is not verified — see the module docs.
export {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistration,
  verifyAuthentication
} from './auth/webauthn/index.js'

// Roles & permissions
export {
  ROLES,
  DEFAULT_ROLE,
  CAPABILITIES,
  definePermissions,
  getPermissions,
  resetPermissions,
  can,
  capabilitiesFor,
  isValidRole,
  requireCapability,
  requireRole,
  requireAdminArea,
  isVerified,
  UNVERIFIED_CAPABILITIES
} from './auth/permissions.js'

// Validation and JWTs are not re-exported here: import them from
// '@basicbenframework/core/validation' and '@basicbenframework/core/auth'.
