/**
 * Tests for roles and capabilities
 */

import { test, describe, afterEach } from 'node:test'
import assert from 'node:assert'
import {
  ROLES,
  DEFAULT_ROLE,
  can,
  capabilitiesFor,
  isValidRole,
  requireCapability,
  requireRole,
  requireAdminArea,
  isVerified,
  definePermissions,
  getPermissions,
  resetPermissions,
  CAPABILITIES
} from './permissions.js'

const admin = { id: 1, role: ROLES.ADMIN }
const editor = { id: 2, role: ROLES.EDITOR }
const author = { id: 3, role: ROLES.AUTHOR }
const contributor = { id: 4, role: ROLES.CONTRIBUTOR }
const subscriber = { id: 5, role: ROLES.SUBSCRIBER }

/** Minimal res double capturing the json() call */
function mockRes() {
  return {
    body: null,
    status: null,
    json(body, status = 200) { this.body = body; this.status = status; return this }
  }
}

describe('can', () => {
  test('admin holds every capability', () => {
    assert.ok(can(admin, 'settings.manage'))
    assert.ok(can(admin, 'post.delete'))
    assert.ok(can(admin, 'anything.invented'))
  })

  test('editor manages content but not settings', () => {
    assert.ok(can(editor, 'post.publish'))
    assert.ok(can(editor, 'comment.moderate'))
    assert.strictEqual(can(editor, 'settings.manage'), false)
    assert.strictEqual(can(editor, 'plugin.manage'), false)
  })

  test('author edits only their own posts', () => {
    assert.ok(can(author, 'post.edit', { user_id: 3 }))
    assert.strictEqual(can(author, 'post.edit', { user_id: 99 }), false)
  })

  test('editor edits anyone\'s posts', () => {
    assert.ok(can(editor, 'post.edit', { user_id: 99 }))
  })

  test('ownership check needs a resource', () => {
    assert.strictEqual(can(author, 'post.edit'), false)
  })

  test('ownership reads author_id and userId too', () => {
    assert.ok(can(author, 'post.edit', { author_id: 3 }))
    assert.ok(can(author, 'post.edit', { userId: 3 }))
  })

  test('ownership compares across string and number ids', () => {
    assert.ok(can(author, 'post.edit', { user_id: '3' }))
  })

  test('contributor cannot publish', () => {
    assert.ok(can(contributor, 'post.create'))
    assert.strictEqual(can(contributor, 'post.publish'), false)
  })

  test('contributor cannot upload media', () => {
    assert.strictEqual(can(contributor, 'media.upload'), false)
  })

  test('subscriber can only comment', () => {
    assert.ok(can(subscriber, 'comment.create'))
    assert.strictEqual(can(subscriber, 'post.create'), false)
  })

  test('rejects a missing or roleless user', () => {
    assert.strictEqual(can(null, 'post.create'), false)
    assert.strictEqual(can({ id: 1 }, 'post.create'), false)
  })

  test('unknown role holds nothing', () => {
    assert.strictEqual(can({ id: 1, role: 'wizard' }, 'comment.create'), false)
  })
})

describe('roles', () => {
  test('new users default to the least privileged role', () => {
    assert.strictEqual(DEFAULT_ROLE, ROLES.SUBSCRIBER)
    assert.strictEqual(can({ id: 1, role: DEFAULT_ROLE }, 'settings.manage'), false)
  })

  test('isValidRole', () => {
    assert.ok(isValidRole('admin'))
    assert.strictEqual(isValidRole('wizard'), false)
  })

  test('capabilitiesFor returns [] for an unknown role', () => {
    assert.deepStrictEqual(capabilitiesFor('wizard'), [])
  })
})

describe('requireCapability', () => {
  test('401 when unauthenticated', async () => {
    const res = mockRes()
    let advanced = false
    await requireCapability('post.create')({}, res, () => { advanced = true })

    assert.strictEqual(res.status, 401)
    assert.strictEqual(advanced, false)
  })

  test('403 when the capability is missing', async () => {
    const res = mockRes()
    let advanced = false
    await requireCapability('settings.manage')({ user: editor }, res, () => { advanced = true })

    assert.strictEqual(res.status, 403)
    assert.strictEqual(advanced, false)
  })

  test('passes when the capability is held', async () => {
    const res = mockRes()
    let advanced = false
    await requireCapability('post.publish')({ user: editor }, res, () => { advanced = true })

    assert.strictEqual(advanced, true)
  })

  test('loadResource enables the ownership check', async () => {
    const res = mockRes()
    let advanced = false
    const mw = requireCapability('post.edit', {
      loadResource: async () => ({ id: 10, user_id: 3 })
    })
    await mw({ user: author }, res, () => { advanced = true })

    assert.strictEqual(advanced, true)
  })

  test('403 when the resource belongs to someone else', async () => {
    const res = mockRes()
    let advanced = false
    const mw = requireCapability('post.edit', {
      loadResource: async () => ({ id: 10, user_id: 99 })
    })
    await mw({ user: author }, res, () => { advanced = true })

    assert.strictEqual(res.status, 403)
    assert.strictEqual(advanced, false)
  })

  test('404 when the resource is missing', async () => {
    const res = mockRes()
    const mw = requireCapability('post.edit', { loadResource: async () => null })
    await mw({ user: author }, res, () => {})

    assert.strictEqual(res.status, 404)
  })
})

describe('requireRole', () => {
  test('allows a listed role', () => {
    const res = mockRes()
    let advanced = false
    requireRole(ROLES.ADMIN, ROLES.EDITOR)({ user: editor }, res, () => { advanced = true })

    assert.strictEqual(advanced, true)
  })

  test('rejects an unlisted role', () => {
    const res = mockRes()
    requireRole(ROLES.ADMIN)({ user: editor }, res, () => {})

    assert.strictEqual(res.status, 403)
  })
})

describe('requireAdminArea', () => {
  test('subscribers are kept out', () => {
    const res = mockRes()
    requireAdminArea()({ user: subscriber }, res, () => {})

    assert.strictEqual(res.status, 403)
  })

  test('contributors are let in', () => {
    const res = mockRes()
    let advanced = false
    requireAdminArea()({ user: contributor }, res, () => { advanced = true })

    assert.strictEqual(advanced, true)
  })

  test('unauthenticated requests are rejected', () => {
    const res = mockRes()
    requireAdminArea()({}, res, () => {})

    assert.strictEqual(res.status, 401)
  })
})

describe('email verification gating', () => {
  const unverifiedAdmin = { id: 1, role: ROLES.ADMIN, email_verified: false }
  const verifiedAdmin = { id: 1, role: ROLES.ADMIN, email_verified: true }
  const legacyAdmin = { id: 1, role: ROLES.ADMIN }

  test('an unverified admin holds nothing', () => {
    assert.strictEqual(can(unverifiedAdmin, 'settings.manage'), false)
    assert.strictEqual(can(unverifiedAdmin, 'post.create'), false)
    assert.strictEqual(can(unverifiedAdmin, 'anything.invented'), false)
  })

  test('but can still see its profile and ask for another email', () => {
    assert.ok(can(unverifiedAdmin, 'profile.view'))
    assert.ok(can(unverifiedAdmin, 'profile.edit'))
    assert.ok(can(unverifiedAdmin, 'verification.resend'))
  })

  test('verifying restores the role', () => {
    assert.ok(can(verifiedAdmin, 'settings.manage'))
  })

  test('a missing flag counts as verified, so existing tokens keep working', () => {
    assert.ok(can(legacyAdmin, 'settings.manage'))
    assert.ok(isVerified(legacyAdmin))
  })

  test('null is not absent: it counts as unverified', () => {
    assert.strictEqual(isVerified({ email_verified: null }), false)
    assert.strictEqual(can({ id: 1, role: ROLES.ADMIN, email_verified: null }, 'post.create'), false)
  })

  test('0 and 1 are honoured, since SQLite has no boolean', () => {
    assert.strictEqual(isVerified({ email_verified: 0 }), false)
    assert.strictEqual(isVerified({ email_verified: 1 }), true)
    assert.strictEqual(can({ id: 1, role: ROLES.ADMIN, email_verified: 0 }, 'post.create'), false)
    assert.ok(can({ id: 1, role: ROLES.ADMIN, email_verified: 1 }, 'post.create'))
  })

  test('an unverified author cannot edit even its own post', () => {
    const author = { id: 3, role: ROLES.AUTHOR, email_verified: false }
    assert.strictEqual(can(author, 'post.edit', { user_id: 3 }), false)
  })
})

describe('definePermissions', () => {
  afterEach(() => resetPermissions())

  const shop = {
    roles: {
      owner: ['*'],
      clerk: ['order.view', 'order.refund.own'],
      customer: []
    },
    defaultRole: 'customer'
  }

  test('the defaults are the WordPress-style vocabulary', () => {
    const active = getPermissions()
    assert.deepStrictEqual(active.roles, Object.values(ROLES))
    assert.strictEqual(active.defaultRole, DEFAULT_ROLE)
    assert.deepStrictEqual(active.capabilities, CAPABILITIES)
    assert.ok(!CAPABILITIES.includes('update.manage'))
  })

  test('every check reads the app\'s vocabulary', () => {
    definePermissions(shop)

    assert.ok(isValidRole('clerk'))
    assert.strictEqual(isValidRole(ROLES.EDITOR), false)
    assert.deepStrictEqual(capabilitiesFor('clerk'), ['order.view', 'order.refund.own'])
    assert.deepStrictEqual(capabilitiesFor(ROLES.EDITOR), [])

    const clerk = { id: 7, role: 'clerk' }
    assert.ok(can(clerk, 'order.view'))
    assert.ok(can(clerk, 'order.refund', { user_id: 7 }))
    assert.strictEqual(can(clerk, 'order.refund', { user_id: 8 }), false)
    assert.strictEqual(can({ id: 1, role: ROLES.EDITOR }, 'post.edit'), false)
    assert.ok(can({ id: 1, role: 'owner' }, 'anything'))
  })

  test('the active vocabulary is reported, derived capabilities included', () => {
    const active = definePermissions(shop)
    assert.deepStrictEqual(active.roles, ['owner', 'clerk', 'customer'])
    assert.strictEqual(active.defaultRole, 'customer')
    assert.deepStrictEqual(active.capabilities, ['order.view', 'order.refund.own'])
    assert.deepStrictEqual(getPermissions(), active)
  })

  test('the result cannot be used to change the active vocabulary', () => {
    definePermissions(shop)
    getPermissions().roleCapabilities.customer.push('order.view')
    capabilitiesFor('clerk').push('order.delete')
    assert.strictEqual(can({ id: 1, role: 'customer' }, 'order.view'), false)
    assert.strictEqual(can({ id: 1, role: 'clerk' }, 'order.delete'), false)
  })

  test('the admin area admits any role with a capability except the default', () => {
    definePermissions(shop)
    const run = (role) => {
      const res = mockRes()
      let passed = false
      requireAdminArea()({ user: { id: 1, role } }, res, () => { passed = true })
      return passed
    }
    assert.ok(run('owner'))
    assert.ok(run('clerk'))
    assert.strictEqual(run('customer'), false)
    assert.strictEqual(run(ROLES.EDITOR), false)
  })

  test('adminRoles decides the admin area when given', () => {
    definePermissions({ ...shop, adminRoles: ['owner'] })
    const res = mockRes()
    let passed = false
    requireAdminArea()({ user: { id: 1, role: 'clerk' } }, res, () => { passed = true })
    assert.strictEqual(passed, false)
    assert.strictEqual(res.status, 403)
  })

  test('the unverified allowance can be replaced', () => {
    definePermissions({ ...shop, unverified: ['order.view'] })
    const unverified = { id: 1, role: 'owner', email_verified: false }
    assert.ok(can(unverified, 'order.view'))
    assert.strictEqual(can(unverified, 'profile.view'), false)
  })

  test('a declared capability list catches typos in roles', () => {
    assert.throws(
      () => definePermissions({ ...shop, capabilities: ['order.view'] }),
      /role "clerk" holds unknown capability: order.refund.own/
    )
  })

  test('malformed definitions are refused and leave the vocabulary alone', () => {
    assert.throws(() => definePermissions(), /roles/)
    assert.throws(() => definePermissions({ roles: {}, defaultRole: 'x' }), /roles/)
    assert.throws(() => definePermissions({ roles: { a: 'x' }, defaultRole: 'a' }), /role "a"/)
    assert.throws(() => definePermissions({ roles: { a: [] }, defaultRole: 'b' }), /defaultRole/)
    assert.throws(() => definePermissions({ ...shop, adminRoles: ['nobody'] }), /adminRoles/)
    assert.throws(() => definePermissions({ ...shop, unverified: 'order.view' }), /unverified/)
    assert.ok(isValidRole(ROLES.EDITOR))
  })

  test('resetPermissions restores the defaults', () => {
    definePermissions(shop)
    resetPermissions()
    assert.ok(isValidRole(ROLES.EDITOR))
    assert.ok(can({ id: 2, role: ROLES.EDITOR }, 'post.publish'))
  })

  test('a role name that is an Object.prototype key is not a role', () => {
    assert.strictEqual(isValidRole('constructor'), false)
    assert.deepStrictEqual(capabilitiesFor('toString'), [])
  })
})
