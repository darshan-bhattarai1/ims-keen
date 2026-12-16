const assert = require('node:assert/strict');
const Settings = require('../src/models/Settings');
const settingsController = require('../src/controllers/settingsController');
const publicController = require('../src/controllers/publicController');
const { settingsUpdate } = require('../src/validation/schemas');

async function runController(handler, req = {}) {
  let responseBody;
  let handlerError;
  await handler(req, {
    json(body) {
      responseBody = body;
      return this;
    },
  }, (error) => {
    handlerError = error;
  });
  if (handlerError) throw handlerError;
  return responseBody;
}

async function run() {
  const legalDocuments = {
    privacyPolicy: {
      intro: 'How we use your information.',
      sections: [{ heading: 'Information', body: 'We use your details to process orders.' }],
    },
    termsAndConditions: {
      intro: 'Terms for using the store.',
      sections: [{ heading: 'Orders', body: 'Orders are subject to availability.' }],
    },
  };
  assert.equal(settingsUpdate.safeParse({ legalDocuments }).success, true);
  assert.equal(settingsUpdate.safeParse({ legalDocuments: { privacyPolicy: legalDocuments.privacyPolicy } }).success, true);
  assert.equal(settingsUpdate.safeParse({ legalDocuments: { privacyPolicy: { intro: '', sections: [] } } }).success, false);
  assert.equal(new Settings({ legalDocuments }).validateSync(), undefined);
  assert.ok(new Settings({
    legalDocuments: {
      privacyPolicy: { intro: 'Valid intro', sections: [{ heading: 'Heading', body: 'x'.repeat(6001) }] },
    },
  }).validateSync());

  const originalFindOneAndUpdate = Settings.findOneAndUpdate;
  const originalFindOne = Settings.findOne;
  let update;
  try {
    Settings.findOneAndUpdate = async (...args) => {
      update = args[1].$set;
      return { legalDocuments };
    };
    const saved = await runController(settingsController.updateSettings, { body: { legalDocuments } });
    assert.deepEqual(update, {
      'legalDocuments.privacyPolicy': legalDocuments.privacyPolicy,
      'legalDocuments.termsAndConditions': legalDocuments.termsAndConditions,
    });
    assert.deepEqual(saved.data.legalDocuments, legalDocuments);
    await runController(settingsController.updateSettings, {
      body: { legalDocuments: { privacyPolicy: legalDocuments.privacyPolicy } },
    });
    assert.deepEqual(update, { 'legalDocuments.privacyPolicy': legalDocuments.privacyPolicy });

    Settings.findOne = (query) => ({
      select(fields) {
        assert.deepEqual(query, { key: 'store' });
        assert.equal(fields, 'legalDocuments');
        return {
          lean: async () => ({ legalDocuments, companyName: 'not public' }),
        };
      },
    });
    const publicResponse = await runController(publicController.legalDocuments);
    assert.deepEqual(publicResponse, { data: legalDocuments });
  } finally {
    Settings.findOneAndUpdate = originalFindOneAndUpdate;
    Settings.findOne = originalFindOne;
  }
}

run().then(() => {
  console.log('Legal document tests passed');
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
