/**
 * Roles and capabilities.
 *
 * Capability names are `resource.action`. A role may also hold the `.own`
 * variant of an action, which grants it only for records the user owns —
 * `post.edit` means "edit any post", `post.edit.own` means "edit your own".
 *
 * Checks read the role from the request user, which comes from the JWT. A role
 * change therefore does not take effect until the user's token is reissued.
 * Where that matters, reload the user and pass the fresh record to `can()`.
 */

export const ROLES = {
  ADMIN: 'admin',
  EDITOR: 'editor',
  AUTHOR: 'author',
  CONTRIBUTOR: 'contributor',
  SUBSCRIBER: 'subscriber'
}

/**
 * The role a new account gets under the default vocabulary.
 *
 * Like `ROLES` and `CAPABILITIES`, this describes the defaults only. After
 * `definePermissions()` read the active values from `getPermissions()`.
 */
export const DEFAULT_ROLE = ROLES.SUBSCRIBER

/**
 * Every capability the default vocabulary knows about, for validation and docs.
 */
export const CAPABILITIES = [
  'post.create', 'post.edit', 'post.edit.own', 'post.publish',
  'post.delete', 'post.delete.own',
  'page.create', 'page.edit', 'page.edit.own', 'page.publish',
  'page.delete', 'page.delete.own',
  'category.manage', 'tag.manage',
  'comment.create', 'comment.moderate',
  'media.upload', 'media.delete', 'media.delete.own',
  'settings.manage', 'plugin.manage',
  'user.manage'
]

const DEFAULT_ROLE_CAPABILITIES = {
  [ROLES.ADMIN]: ['*'],

  [ROLES.EDITOR]: [
    'post.create', 'post.edit', 'post.publish', 'post.delete',
    'page.create', 'page.edit', 'page.publish', 'page.delete',
    'category.manage', 'tag.manage',
    'comment.create', 'comment.moderate',
    'media.upload', 'media.delete'
  ],

  [ROLES.AUTHOR]: [
    'post.create', 'post.edit.own', 'post.publish', 'post.delete.own',
    'comment.create',
    'media.upload', 'media.delete.own'
  ],

  // Can write drafts but not publish them, and cannot upload media
  [ROLES.CONTRIBUTOR]: [
    'post.create', 'post.edit.own', 'post.delete.own',
    'comment.create'
  ],

  [ROLES.SUBSCRIBER]: [
    'comment.create'
  ]
}

/**
 * What an account may still do before it has confirmed its address, under the
 * default vocabulary.
 *
 * Enough to see who they are and ask for another verification mail, and nothing
 * else. Deliberately not "no access at all" — letting the request through means
 * the interface can explain the problem rather than showing a bare error.
 */
export const UNVERIFIED_CAPABILITIES = [
  'profile.view',
  'profile.edit',
  'verification.resend'
]

/**
 * @typedef {Object} PermissionsDefinition
 * @property {Record<string, string[]>} roles - role name to the capabilities it holds; `'*'` holds all
 * @property {string} defaultRole - the role a new account gets; must be one of `roles`
 * @property {string[]} [capabilities] - every known capability; when given, a role holding one not listed is an error
 * @property {string[]} [unverified] - what an unverified account may do (default: `UNVERIFIED_CAPABILITIES`)
 * @property {string[]} [adminRoles] - roles that may reach the admin area (default: any role with a capability, except `defaultRole`)
 */

/**
 * @typedef {Object} ActivePermissions
 * @property {string[]} roles
 * @property {string} defaultRole
 * @property {string[]} capabilities
 * @property {Record<string, string[]>} roleCapabilities
 * @property {string[]} unverified
 * @property {string[]|null} adminRoles
 */

const DEFAULTS = Object.freeze({
  roleCapabilities: DEFAULT_ROLE_CAPABILITIES,
  defaultRole: DEFAULT_ROLE,
  capabilities: CAPABILITIES,
  unverified: UNVERIFIED_CAPABILITIES,
  adminRoles: null
})

/** The vocabulary every check reads. Replaced, never mutated. */
let active = DEFAULTS

const isStringList = (value) =>
  Array.isArray(value) && value.every((item) => typeof item === 'string' && item.length > 0)

/**
 * Replace the role and capability vocabulary.
 *
 * Core ships a WordPress-style set (admin, editor, author, contributor,
 * subscriber) as the default. An app with its own domain supplies its own;
 * every check in this module — `can`, `capabilitiesFor`, `isValidRole`, the
 * middleware — then reads it. Call it once at startup, before serving.
 *
 * The exported constants (`ROLES`, `DEFAULT_ROLE`, `CAPABILITIES`,
 * `UNVERIFIED_CAPABILITIES`) keep describing the defaults; read the active
 * vocabulary from `getPermissions()`.
 *
 * @param {PermissionsDefinition} definition
 * @returns {ActivePermissions} the active vocabulary
 */
export function definePermissions(definition) {
  const { roles, defaultRole, capabilities, unverified, adminRoles } = definition || {}

  if (!roles || typeof roles !== 'object' || Array.isArray(roles) || Object.keys(roles).length === 0) {
    throw new Error('definePermissions: `roles` must map at least one role name to its capabilities')
  }

  const roleCapabilities = {}
  for (const [role, held] of Object.entries(roles)) {
    if (!isStringList(held)) {
      throw new Error(`definePermissions: role "${role}" must list its capabilities as strings`)
    }
    roleCapabilities[role] = Object.freeze([...new Set(held)])
  }

  if (typeof defaultRole !== 'string' || !(defaultRole in roleCapabilities)) {
    throw new Error('definePermissions: `defaultRole` must be one of the defined roles')
  }

  let known
  if (capabilities !== undefined) {
    if (!isStringList(capabilities)) {
      throw new Error('definePermissions: `capabilities` must be a list of strings')
    }
    known = [...new Set(capabilities)]
    for (const [role, held] of Object.entries(roleCapabilities)) {
      const unknown = held.filter((cap) => cap !== '*' && !known.includes(cap))
      if (unknown.length > 0) {
        throw new Error(`definePermissions: role "${role}" holds unknown capabilit${unknown.length > 1 ? 'ies' : 'y'}: ${unknown.join(', ')}`)
      }
    }
  } else {
    known = [...new Set(Object.values(roleCapabilities).flat().filter((cap) => cap !== '*'))]
  }

  if (unverified !== undefined && !isStringList(unverified)) {
    throw new Error('definePermissions: `unverified` must be a list of capabilities')
  }

  if (adminRoles !== undefined) {
    if (!Array.isArray(adminRoles) || !adminRoles.every((role) => role in roleCapabilities)) {
      throw new Error('definePermissions: `adminRoles` must list defined roles')
    }
  }

  active = Object.freeze({
    roleCapabilities: Object.freeze(roleCapabilities),
    defaultRole,
    capabilities: Object.freeze(known),
    unverified: Object.freeze([...(unverified ?? UNVERIFIED_CAPABILITIES)]),
    adminRoles: adminRoles ? Object.freeze([...adminRoles]) : null
  })

  return getPermissions()
}

/**
 * Restore the default vocabulary. For tests.
 */
export function resetPermissions() {
  active = DEFAULTS
}

/**
 * The vocabulary in effect: the defaults, or what `definePermissions()` set.
 *
 * @returns {ActivePermissions}
 */
export function getPermissions() {
  return {
    roles: Object.keys(active.roleCapabilities),
    defaultRole: active.defaultRole,
    capabilities: [...active.capabilities],
    roleCapabilities: Object.fromEntries(
      Object.entries(active.roleCapabilities).map(([role, held]) => [role, [...held]])
    ),
    unverified: [...active.unverified],
    adminRoles: active.adminRoles ? [...active.adminRoles] : null
  }
}

/**
 * Is this a role we recognise?
 *
 * @param {string} role
 * @returns {boolean}
 */
export function isValidRole(role) {
  return typeof role === 'string' && Object.hasOwn(active.roleCapabilities, role)
}

/**
 * All capabilities held by a role.
 *
 * @param {string} role
 * @returns {string[]}
 */
export function capabilitiesFor(role) {
  return isValidRole(role) ? [...active.roleCapabilities[role]] : []
}

/**
 * Has this user confirmed their email address?
 *
 * Absent means yes — deliberately, and only absent. The flag arrives from the
 * JWT, and a token issued before verification existed carries no such claim;
 * treating that as unverified would lock out every already-signed-in user on
 * deploy.
 *
 * `null` is not absent. It is an explicit "no value" — a nullable column, a
 * claim someone set — and it used to count as verified too, which meant any
 * path that produced a null (a LEFT JOIN, a failed lookup) granted full
 * capabilities to an unverified account. It now fails closed. Callers with
 * rows that predate verification should normalise them before this point,
 * where the decision is visible.
 *
 * @param {Object} user
 * @returns {boolean}
 */
export function isVerified(user) {
  const flag = user?.email_verified
  if (flag === undefined) return true
  if (flag === null) return false
  return flag !== false && flag !== 0 && flag !== '0'
}

/**
 * Can this user perform this capability?
 *
 * Pass the record being acted on as `resource` to allow `.own` capabilities;
 * ownership is read from `user_id`, `author_id`, or `userId`.
 *
 * @param {Object|null} user - must carry `role`, and `id` for ownership checks
 * @param {string} capability - e.g. 'post.edit'
 * @param {Object|null} resource - the record being acted on
 * @returns {boolean}
 */
export function can(user, capability, resource = null) {
  if (!user || !user.role) return false

  // An unverified address holds almost nothing, regardless of role — otherwise
  // anyone could sign up as the first user and be an unverified admin.
  if (!isVerified(user) && !active.unverified.includes(capability)) {
    return false
  }

  const held = capabilitiesFor(user.role)
  if (held.includes('*')) return true
  if (held.includes(capability)) return true

  // Fall back to the ownership-scoped variant
  const ownCapability = `${capability}.own`
  if (held.includes(ownCapability) && resource) {
    const ownerId = resource.user_id ?? resource.author_id ?? resource.userId
    if (ownerId !== undefined && ownerId !== null && String(ownerId) === String(user.id)) {
      return true
    }
  }

  return false
}

/**
 * Middleware requiring a capability.
 *
 * Reads `req.user`, which the auth middleware is expected to populate. For
 * ownership-scoped capabilities pass a `loadResource` that returns the record.
 *
 * @param {string} capability
 * @param {Object} [options]
 * @param {(req: Object) => Promise<Object|null>} [options.loadResource]
 * @returns {Function} middleware
 */
export function requireCapability(capability, options = {}) {
  return async (req, res, next) => {
    if (!req.user) {
      return res.json({ error: 'Unauthorized' }, 401)
    }

    let resource = null
    if (options.loadResource) {
      resource = await options.loadResource(req)
      if (!resource) {
        return res.json({ error: 'Not found' }, 404)
      }
      req.resource = resource
    }

    if (!can(req.user, capability, resource)) {
      return res.json({ error: 'Forbidden' }, 403)
    }

    next()
  }
}

/**
 * Middleware requiring one of the given roles.
 *
 * Prefer requireCapability — it survives a change to the role table.
 *
 * @param {...string} roles
 * @returns {Function} middleware
 */
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.json({ error: 'Unauthorized' }, 401)
    }
    if (!roles.includes(req.user.role)) {
      return res.json({ error: 'Forbidden' }, 403)
    }
    next()
  }
}

/**
 * Middleware for the admin area.
 *
 * Anyone who can manage some part of the site may reach it; individual routes
 * still gate their own actions. That is the roles listed in `adminRoles` when
 * `definePermissions()` gave them, and otherwise any role holding a capability
 * other than the default role (by default: everyone but subscribers).
 *
 * @returns {Function} middleware
 */
export function requireAdminArea() {
  return (req, res, next) => {
    if (!req.user) {
      return res.json({ error: 'Unauthorized' }, 401)
    }
    if (!reachesAdminArea(req.user.role)) {
      return res.json({ error: 'Forbidden' }, 403)
    }
    next()
  }
}

function reachesAdminArea(role) {
  if (!isValidRole(role)) return false
  if (active.adminRoles) return active.adminRoles.includes(role)
  return active.roleCapabilities[role].length > 0 && role !== active.defaultRole
}
