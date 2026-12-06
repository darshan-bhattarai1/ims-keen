const people = require('./peopleController');

module.exports = {
  list: people.listPeople('customer'),
  create: people.createPerson('customer'),
  update: people.updatePerson('customer'),
  deactivate: people.deletePerson('customer'),
};
