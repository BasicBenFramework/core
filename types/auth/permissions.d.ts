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
export function definePermissions(definition: PermissionsDefinition): ActivePermissions;
/**
 * Restore the default vocabulary. For tests.
 */
export function resetPermissions(): void;
/**
 * The vocabulary in effect: the defaults, or what `definePermissions()` set.
 *
 * @returns {ActivePermissions}
 */
export function getPermissions(): ActivePermissions;
/**
 * Is this a role we recognise?
 *
 * @param {string} role
 * @returns {boolean}
 */
export function isValidRole(role: string): boolean;
/**
 * All capabilities held by a role.
 *
 * @param {string} role
 * @returns {string[]}
 */
export function capabilitiesFor(role: string): string[];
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
export function isVerified(user: any): boolean;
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
export function can(user: any | null, capability: string, resource?: any | null): boolean;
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
export function requireCapability(capability: string, options?: {
    loadResource?: (req: any) => Promise<any | null>;
}): Function;
/**
 * Middleware requiring one of the given roles.
 *
 * Prefer requireCapability — it survives a change to the role table.
 *
 * @param {...string} roles
 * @returns {Function} middleware
 */
export function requireRole(...roles: string[]): Function;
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
export function requireAdminArea(): Function;
export namespace ROLES {
    let ADMIN: string;
    let EDITOR: string;
    let AUTHOR: string;
    let CONTRIBUTOR: string;
    let SUBSCRIBER: string;
}
/**
 * The role a new account gets under the default vocabulary.
 *
 * Like `ROLES` and `CAPABILITIES`, this describes the defaults only. After
 * `definePermissions()` read the active values from `getPermissions()`.
 */
export const DEFAULT_ROLE: string;
/**
 * Every capability the default vocabulary knows about, for validation and docs.
 */
export const CAPABILITIES: string[];
/**
 * What an account may still do before it has confirmed its address, under the
 * default vocabulary.
 *
 * Enough to see who they are and ask for another verification mail, and nothing
 * else. Deliberately not "no access at all" — letting the request through means
 * the interface can explain the problem rather than showing a bare error.
 */
export const UNVERIFIED_CAPABILITIES: string[];
export type PermissionsDefinition = {
    /**
     * - role name to the capabilities it holds; `'*'` holds all
     */
    roles: Record<string, string[]>;
    /**
     * - the role a new account gets; must be one of `roles`
     */
    defaultRole: string;
    /**
     * - every known capability; when given, a role holding one not listed is an error
     */
    capabilities?: string[];
    /**
     * - what an unverified account may do (default: `UNVERIFIED_CAPABILITIES`)
     */
    unverified?: string[];
    /**
     * - roles that may reach the admin area (default: any role with a capability, except `defaultRole`)
     */
    adminRoles?: string[];
};
export type ActivePermissions = {
    roles: string[];
    defaultRole: string;
    capabilities: string[];
    roleCapabilities: Record<string, string[]>;
    unverified: string[];
    adminRoles: string[] | null;
};
