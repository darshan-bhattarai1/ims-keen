const assert = require('node:assert/strict');
const AdminInvitation = require('../src/models/AdminInvitation');
const AdminActivity = require('../src/models/AdminActivity');
const User = require('../src/models/User');
const {
  completeAdminInvitation,
  findInvitationByToken,
  hashInvitationToken,
} = require('../src/utils/adminInvitations');
const {
  authRegister,
  adminInvitationCreate,
  adminAccessLevelUpdate,
} = require('../src/validation/schemas');
const adminAccessController = require('../src/controllers/adminAccessController');
const authController = require('../src/controllers/authController');
const { isSuperAdmin } = require('../src/utils/adminAuthorization');

async function run() {
  const originalSuperAdminEmail = process.env.SUPER_ADMIN_EMAIL;
  process.env.SUPER_ADMIN_EMAIL = 'bootstrap@example.com';
  assert.equal(isSuperAdmin({ role: 'admin', email: 'bootstrap@example.com' }), true);
  assert.equal(isSuperAdmin({ role: 'admin', email: 'bootstrap@example.com', isSuperAdmin: false }), false);
  assert.equal(isSuperAdmin({ role: 'admin', email: 'team@example.com', isSuperAdmin: true }), true);
  assert.equal(isSuperAdmin({ role: 'customer', email: 'team@example.com', isSuperAdmin: true }), false);
  if (originalSuperAdminEmail === undefined) delete process.env.SUPER_ADMIN_EMAIL;
  else process.env.SUPER_ADMIN_EMAIL = originalSuperAdminEmail;

  const previousSuperAdminEmail = process.env.SUPER_ADMIN_EMAIL;
  const originalFindById = User.findById;
  process.env.SUPER_ADMIN_EMAIL = 'legacy-owner@example.com';
  const profileUser = {
    id: 'legacy-super-admin-profile-test',
    role: 'admin',
    email: 'legacy-owner@example.com',
    emailVerified: true,
    isSuperAdmin: undefined,
    async save() { this.saved = true; },
  };
  User.findById = () => ({
    select: async () => ({ comparePassword: async (password) => password === 'CurrentPass123!' }),
  });
  const profileResponse = {
    json(body) { this.body = body; },
  };
  try {
    await authController.updateMe({
      user: profileUser,
      body: { email: 'new-owner@example.com', currentPassword: 'CurrentPass123!' },
    }, profileResponse, (error) => { throw error; });
    assert.equal(profileUser.email, 'new-owner@example.com');
    assert.equal(profileUser.emailVerified, false, 'A changed email must be reverified');
    assert.equal(profileUser.isSuperAdmin, true, 'Changing a legacy super-admin email must persist their access level');
    assert.equal(profileUser.saved, true);
    assert.equal(profileResponse.body.data, profileUser);
  } finally {
    User.findById = originalFindById;
    if (previousSuperAdminEmail === undefined) delete process.env.SUPER_ADMIN_EMAIL;
    else process.env.SUPER_ADMIN_EMAIL = previousSuperAdminEmail;
  }

  const originalOverviewUserFind = User.find;
  const originalOverviewUserAggregate = User.aggregate;
  const originalOverviewInvitationFind = AdminInvitation.find;
  const originalOverviewActivityFind = AdminActivity.find;
  const accessHistoryItem = {
    action: 'Administrator access revoked',
    targetName: 'Former Manager',
    targetEmail: 'former@example.com',
    actorName: 'Store Owner',
    actorEmail: 'owner@example.com',
    at: new Date('2026-01-01T12:00:00.000Z'),
    note: 'Administrator access removed by a super administrator',
  };
  User.find = () => ({
    select() { return this; },
    sort: async () => [],
  });
  User.aggregate = async () => [accessHistoryItem];
  AdminInvitation.find = () => ({
    select() { return this; },
    sort: async () => [],
  });
  AdminActivity.find = () => {
    throw new Error('Administrator access history must not include raw API request logs');
  };
  const overviewResponse = {
    json(body) { this.body = body; },
  };
  try {
    await adminAccessController.overview({}, overviewResponse, (error) => { throw error; });
    assert.deepEqual(overviewResponse.body.data.activity, [accessHistoryItem]);
  } finally {
    User.find = originalOverviewUserFind;
    User.aggregate = originalOverviewUserAggregate;
    AdminInvitation.find = originalOverviewInvitationFind;
    AdminActivity.find = originalOverviewActivityFind;
  }

  const registration = { name: 'Invited Manager', email: 'invited@example.com', password: 'TestPassword123!' };
  assert.equal(authRegister.safeParse(registration).success, true, 'Phone stays optional for ordinary registrations');
  assert.equal(authRegister.safeParse({ ...registration, adminInviteToken: 'A'.repeat(43) }).success, false, 'Invited admins must provide a phone number');
  assert.equal(authRegister.safeParse({ ...registration, phone: '+9779800000000', adminInviteToken: 'A'.repeat(43) }).success, true);
  assert.equal(adminInvitationCreate.safeParse({ email: 'team@example.com' }).data.accessLevel, 'admin');
  assert.equal(adminInvitationCreate.safeParse({ email: 'team@example.com', accessLevel: 'superAdmin' }).success, true);
  assert.equal(adminInvitationCreate.safeParse({ email: 'team@example.com', accessLevel: 'owner' }).success, false);
  assert.equal(adminAccessLevelUpdate.safeParse({ accessLevel: 'admin' }).success, true);

  const originalRequestUpdate = User.findOneAndUpdate;
  let requestUpdateCalled = false;
  try {
    User.findOneAndUpdate = async () => {
      requestUpdateCalled = true;
      return { id: 'requesting-user-id' };
    };
    const response = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    const request = {
      body: { reason: 'I need access to manage store inventory.' },
      user: { id: 'requesting-user-id', _id: 'requesting-user-id', name: 'Requesting User', email: 'request@example.com', phone: '' },
    };
    await adminAccessController.requestAccess(request, response, (error) => { throw error; });
    assert.equal(response.statusCode, 400, 'Administrator access requests must require an account phone number');
    assert.equal(requestUpdateCalled, false, 'A request without a phone number must not be stored');

    request.user.phone = '+977 9800000000';
    await adminAccessController.requestAccess(request, response, (error) => { throw error; });
    assert.equal(response.statusCode, 201);
    assert.equal(requestUpdateCalled, true);
  } finally {
    User.findOneAndUpdate = originalRequestUpdate;
  }

  const originalUserFind = User.find;
  const originalUserAggregate = User.aggregate;
  const originalInvitationList = AdminInvitation.find;
  const originalActivityList = AdminActivity.find;
  const pendingRequestUser = {
    id: 'pending-request-user',
    name: 'Pending Administrator',
    email: 'pending@example.com',
    phone: '+977 9800000000',
    emailVerified: false,
    createdAt: new Date(),
    adminAccess: { reason: 'I need access to manage store inventory.', requestedAt: new Date() },
  };
  const listedAdmin = {
    id: 'listed-admin',
    role: 'admin',
    name: 'Listed Administrator',
    email: 'listed@example.com',
    phone: '+977 9800000000',
    emailVerified: true,
    phoneVerified: true,
    isSuperAdmin: true,
    isActive: true,
    createdAt: new Date(),
  };
  const listedInvitation = {
    id: 'listed-invitation',
    email: 'invited-super@example.com',
    accessLevel: 'superAdmin',
    status: 'pending',
    userId: null,
    expiresAt: new Date(Date.now() + 60_000),
    createdAt: new Date(),
  };
  try {
    User.find = (filter) => ({
      select(fields) {
        if (filter['adminAccess.status'] === 'pending') {
          assert.match(fields, /\bphone\b/, 'Super-admin request data must include the applicant phone');
        }
        if (filter.role === 'admin') {
          assert.match(fields, /\bphone\b/, 'Super-admin account data must include phone');
          assert.match(fields, /\bemailVerified\b/, 'Super-admin account data must include email verification');
          assert.match(fields, /\bphoneVerified\b/, 'Super-admin account data must include phone verification');
          assert.match(fields, /\bisSuperAdmin\b/, 'Super-admin account data must include persisted elevated access');
        }
        return {
          sort: async () => (filter['adminAccess.status'] === 'pending'
            ? [pendingRequestUser]
            : filter.role === 'admin' ? [listedAdmin] : []),
        };
      },
    });
    User.aggregate = async () => [];
    AdminInvitation.find = () => ({
      select(fields) {
        assert.match(fields, /\baccessLevel\b/, 'Invitation list must include the invited access level');
        return { sort: async () => [listedInvitation] };
      },
    });
    AdminActivity.find = () => ({
      sort: () => ({ limit: () => ({ lean: async () => [] }) }),
    });
    const response = {
      json(body) { this.body = body; return this; },
    };
    await adminAccessController.overview({}, response, (error) => { throw error; });
    assert.equal(response.body.data.requests[0].phone, pendingRequestUser.phone);
    assert.deepEqual(response.body.data.admins[0], {
      id: listedAdmin.id,
      name: listedAdmin.name,
      email: listedAdmin.email,
      phone: listedAdmin.phone,
      emailVerified: listedAdmin.emailVerified,
      phoneVerified: listedAdmin.phoneVerified,
      isActive: listedAdmin.isActive,
      isSuperAdmin: true,
      createdAt: listedAdmin.createdAt,
    });
    assert.equal(Object.hasOwn(response.body.data.admins[0], 'password'), false, 'Administrator passwords must never be exposed');
    assert.equal(response.body.data.invitations[0].accessLevel, 'superAdmin');
  } finally {
    User.find = originalUserFind;
    User.aggregate = originalUserAggregate;
    AdminInvitation.find = originalInvitationList;
    AdminActivity.find = originalActivityList;
  }

  const originalFindInvitation = AdminInvitation.findOne;
  const token = 'A'.repeat(43);
  const invitation = { _id: 'invitation-id', userId: 'user-id', accessLevel: 'superAdmin' };
  try {
    AdminInvitation.findOne = (query) => {
      assert.equal(query.tokenHash, hashInvitationToken(token));
      assert.equal(query.status, 'pending');
      return Promise.resolve(invitation);
    };
    assert.equal(await findInvitationByToken(token), invitation);
    assert.equal(await findInvitationByToken('invalid'), null);
  } finally {
    AdminInvitation.findOne = originalFindInvitation;
  }

  const originalUserFindOneAndUpdate = User.findOneAndUpdate;
  const originalUserUpdateOne = User.updateOne;
  const originalInvitationUpdateOne = AdminInvitation.updateOne;
  const user = { _id: 'user-id', role: 'customer', email: 'invited@example.com', emailVerified: true, phone: '+9779800000000' };
  const promoted = { ...user, role: 'admin', isSuperAdmin: true, tokenVersion: 1 };
  let acceptedUpdate;
  try {
    AdminInvitation.findOne = async () => ({ _id: 'invitation-id', accessLevel: 'superAdmin' });
    User.findOneAndUpdate = async (filter, update) => {
      assert.equal(filter._id, user._id);
      assert.equal(filter.emailVerified, true);
      assert.deepEqual(update.$set, { role: 'admin', isSuperAdmin: true });
      assert.equal(update.$inc.tokenVersion, 1);
      return promoted;
    };
    AdminInvitation.updateOne = async (filter, update) => {
      acceptedUpdate = { filter, update };
      return { modifiedCount: 1 };
    };
    assert.equal(await completeAdminInvitation(user), promoted);
    assert.equal(acceptedUpdate.filter.status, 'pending');
    assert.deepEqual(acceptedUpdate.update.$set.status, 'accepted');

    let queried = false;
    AdminInvitation.findOne = async () => { queried = true; return null; };
    assert.equal(await completeAdminInvitation({ ...user, phone: '' }), null);
    assert.equal(queried, false, 'An invitation must not be completed without a phone number');

    AdminInvitation.findOne = async () => ({ _id: 'invitation-id' });
    User.findOneAndUpdate = async () => promoted;
    AdminInvitation.updateOne = async () => ({ modifiedCount: 0 });
    User.updateOne = async (filter, update) => {
      assert.equal(filter.role, 'admin');
      assert.deepEqual(update.$set, { role: 'customer', isSuperAdmin: false });
      return { modifiedCount: 1 };
    };
    assert.equal(await completeAdminInvitation(user), null, 'A revoked invitation must not leave the account promoted');
  } finally {
    AdminInvitation.findOne = originalFindInvitation;
    User.findOneAndUpdate = originalUserFindOneAndUpdate;
    User.updateOne = originalUserUpdateOne;
    AdminInvitation.updateOne = originalInvitationUpdateOne;
  }

  const originalUserFindOne = User.findOne;
  const originalInvitationFindOne = AdminInvitation.findOne;
  const originalInvitationCreate = AdminInvitation.create;
  const originalInvitationFindOneAndUpdate = AdminInvitation.findOneAndUpdate;
  const originalUserCreate = User.create;
  const previousJwtSecret = process.env.JWT_SECRET;
  let createdValues;
  try {
    User.findOne = () => ({ select: async () => null });
    AdminInvitation.findOne = async () => null;
    AdminInvitation.create = async (values) => {
      createdValues = values;
      return { ...values, id: 'created-invitation-id' };
    };
    const response = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await adminAccessController.createInvitation(
      { body: { email: ' NewPerson@Example.com ' }, user: { _id: 'owner-id' } },
      response,
      (error) => { throw error; },
    );
    assert.equal(response.statusCode, 201);
    assert.equal(createdValues.email, 'newperson@example.com');
    assert.equal(createdValues.accessLevel, 'admin');
    assert.equal(createdValues.status, 'pending');
    assert.equal(createdValues.invitedBy, 'owner-id');
    assert.equal(response.body.data.invitation.email, 'newperson@example.com');
    assert.equal(response.body.data.token.length, 43);
    assert.notEqual(createdValues.tokenHash, response.body.data.token, 'Only the token hash is stored');
  } finally {
    User.findOne = originalUserFindOne;
    AdminInvitation.findOne = originalInvitationFindOne;
    AdminInvitation.create = originalInvitationCreate;
  }

  const originalInvitationLookup = AdminInvitation.findOne;
  const existingUser = {
    _id: 'existing-user-id',
    role: 'customer',
    email: 'existing@example.com',
    emailVerified: true,
    isActive: true,
    phone: '+9779800000000',
  };
  let invitationLookups = 0;
  try {
    User.findOne = () => ({ select: async () => existingUser });
    AdminInvitation.findOne = async () => {
      invitationLookups += 1;
      return invitationLookups === 1 ? null : { _id: 'existing-invitation-id' };
    };
    AdminInvitation.create = async (values) => ({ ...values, id: 'existing-invitation-id' });
    User.findOneAndUpdate = async () => ({ ...existingUser, role: 'admin', tokenVersion: 1 });
    AdminInvitation.updateOne = async () => ({ modifiedCount: 1 });
    const response = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await adminAccessController.createInvitation(
      { body: { email: existingUser.email }, user: { _id: 'owner-id' } },
      response,
      (error) => { throw error; },
    );
    assert.equal(response.statusCode, 200);
    assert.equal(response.body.data.accountExists, true);
    assert.equal(response.body.data.activated, true);
    assert.equal(response.body.data.invitation.status, 'accepted');
    assert.equal(response.body.data.token, undefined, 'Existing accounts do not receive a registration link');
  } finally {
    AdminInvitation.findOne = originalInvitationLookup;
    AdminInvitation.findOneAndUpdate = originalInvitationFindOneAndUpdate;
    AdminInvitation.updateOne = originalInvitationUpdateOne;
    User.findOneAndUpdate = originalUserFindOneAndUpdate;
    User.updateOne = originalUserUpdateOne;
    User.findOne = originalUserFindOne;
    AdminInvitation.create = originalInvitationCreate;
  }

  const existingAdmin = {
    _id: 'existing-admin-id',
    role: 'admin',
    email: 'existing-admin@example.com',
    isSuperAdmin: false,
    isActive: true,
    emailVerified: true,
    phone: '+9779800000000',
  };
  try {
    User.findOne = () => ({ select: async () => existingAdmin });
    User.findOneAndUpdate = async (filter, update) => {
      assert.equal(filter.role, 'admin');
      assert.deepEqual(update.$set, { isSuperAdmin: true });
      assert.equal(update.$inc.tokenVersion, 1);
      return { ...existingAdmin, isSuperAdmin: true };
    };
    const response = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await adminAccessController.createInvitation(
      { body: { email: existingAdmin.email, accessLevel: 'superAdmin' }, user: { _id: 'owner-id' } },
      response,
      (error) => { throw error; },
    );
    assert.equal(response.body.data.activated, true);
    assert.equal(response.body.data.accessLevel, 'superAdmin');
  } finally {
    User.findOne = originalUserFindOne;
    User.findOneAndUpdate = originalUserFindOneAndUpdate;
  }

  const originalCountDocuments = User.countDocuments;
  const lastSuperAdmin = {
    _id: 'last-super-admin-id',
    role: 'admin',
    email: 'last@example.com',
    isSuperAdmin: true,
    isActive: true,
    emailVerified: true,
  };
  let roleUpdateCalled = false;
  try {
    User.findOne = () => ({ select: async () => lastSuperAdmin });
    User.countDocuments = async () => 1;
    User.findOneAndUpdate = async () => {
      roleUpdateCalled = true;
      return null;
    };
    const response = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await adminAccessController.updateAdminAccessLevel(
      { params: { id: lastSuperAdmin._id }, body: { accessLevel: 'admin' } },
      response,
      (error) => { throw error; },
    );
    assert.equal(response.statusCode, 409);
    assert.equal(roleUpdateCalled, false, 'The last active super administrator must not be demoted');
  } finally {
    User.findOne = originalUserFindOne;
    User.findOneAndUpdate = originalUserFindOneAndUpdate;
    User.countDocuments = originalCountDocuments;
  }

  const roleChangeTarget = {
    _id: 'role-change-admin-id',
    role: 'admin',
    email: 'role-change@example.com',
    isSuperAdmin: false,
    isActive: true,
    emailVerified: true,
    phone: '+9779800000000',
  };
  try {
    User.findOne = () => ({ select: async () => roleChangeTarget });
    User.findOneAndUpdate = async (filter, update) => {
      assert.equal(filter._id, roleChangeTarget._id);
      assert.deepEqual(update.$set, { isSuperAdmin: true });
      return { ...roleChangeTarget, isSuperAdmin: true };
    };
    const response = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { this.body = body; return this; },
    };
    await adminAccessController.updateAdminAccessLevel(
      { params: { id: roleChangeTarget._id }, body: { accessLevel: 'superAdmin' } },
      response,
      (error) => { throw error; },
    );
    assert.equal(response.body.data.isSuperAdmin, true);
  } finally {
    User.findOne = originalUserFindOne;
    User.findOneAndUpdate = originalUserFindOneAndUpdate;
  }

  let createdUser;
  try {
    process.env.JWT_SECRET = 'admin-invitation-test-secret';
    const registrationToken = 'B'.repeat(43);
    const registrationInvitation = { _id: 'registration-invitation-id', email: 'invited@example.com', userId: null };
    AdminInvitation.findOne = (query) => {
      assert.equal(query.tokenHash, hashInvitationToken(registrationToken));
      return Promise.resolve(registrationInvitation);
    };
    AdminInvitation.findOneAndUpdate = async (filter, update) => {
      assert.equal(filter.status, 'pending');
      assert.equal(filter.userId, null);
      return { ...registrationInvitation, userId: update.$set.userId };
    };
    User.create = async (values) => {
      createdUser = values;
      return { ...values, id: 'new-user-id', tokenVersion: 0 };
    };
    const response = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      cookie() {},
      json(body) { this.body = body; return this; },
    };
    await authController.register(
      {
        body: {
          name: 'Invited Manager',
          email: 'INVITED@example.com',
          password: 'TestPassword123!',
          phone: '+9779800000000',
          adminInviteToken: registrationToken,
        },
      },
      response,
      (error) => { throw error; },
    );
    assert.equal(response.statusCode, 201);
    assert.equal(createdUser.role, 'customer', 'An invited account stays a customer until verified');
    assert.equal(createdUser.email, 'invited@example.com');
    assert.equal(createdUser.phone, '+9779800000000');
    assert.equal(response.body.data.role, 'customer');
  } finally {
    AdminInvitation.findOne = originalInvitationLookup;
    AdminInvitation.findOneAndUpdate = originalInvitationFindOneAndUpdate;
    User.create = originalUserCreate;
    if (previousJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousJwtSecret;
  }
}

if (require.main === module) {
  run()
    .then(() => console.log('admin invitation lifecycle tests passed'))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}

module.exports = run;
