global.lifeosPersonal = true;
const { AppRegistry } = require('react-native');
const React = require('react');
const App = require('./App').default;
const { name } = require('./app.json');
AppRegistry.registerComponent(
  name,
  () =>
    function Personal({ geminiKey }) {
      global.lifeosBundledKey = geminiKey;
      return React.createElement(App);
    },
);
