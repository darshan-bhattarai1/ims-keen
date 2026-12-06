const people = require('./peopleController');

module.exports = {
  list: people.listPeople('supplier'),
  create: people.createPerson('supplier'),
  update: people.updatePerson('supplier'),
  deactivate: people.deletePerson('supplier'),
};
