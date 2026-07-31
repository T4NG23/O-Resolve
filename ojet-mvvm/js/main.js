'use strict';

(function () {
  window.oj_whenReady = true;

  const cdn = 'https://static.oracle.com/cdn/jet/20.1.0';
  const assetVersion = window.__O_RESOLVE_ASSET_VERSION__ || String(Date.now());

  requirejs.config({
    baseUrl: 'js',
    urlArgs: `v=${encodeURIComponent(assetVersion)}`,
    paths: {
      ojs: `${cdn}/default/js/debug`,
      ojL10n: `${cdn}/default/js/ojL10n`,
      ojtranslations: `${cdn}/default/js/resources`,
      knockout: `${cdn}/3rdparty/knockout/knockout-3.5.1.debug`,
      jquery: `${cdn}/3rdparty/jquery/jquery-3.7.1`,
      'jqueryui-amd': `${cdn}/3rdparty/jquery/jqueryui-amd-1.14.1`,
      text: `${cdn}/3rdparty/require/text`,
      hammerjs: `${cdn}/3rdparty/hammer/hammer-2.0.8`,
      signals: `${cdn}/3rdparty/js-signals/signals`,
      ojdnd: `${cdn}/3rdparty/dnd-polyfill/dnd-polyfill-1.0.2`,
      css: `${cdn}/3rdparty/require-css/css.min`,
      'css-builder': `${cdn}/3rdparty/require-css/css-builder`,
      normalize: `${cdn}/3rdparty/require-css/normalize`,
      '@oracle/oraclejet-preact': `${cdn}/3rdparty/oraclejet-preact/amd`,
      preact: `${cdn}/3rdparty/preact/dist/preact.umd`,
      'preact/hooks': `${cdn}/3rdparty/preact/hooks/dist/hooks.umd`,
      'preact/compat': `${cdn}/3rdparty/preact/compat/dist/compat.umd`,
      'preact/jsx-runtime': `${cdn}/3rdparty/preact/jsx-runtime/dist/jsxRuntime.umd`,
      touchr: `${cdn}/3rdparty/touchr/touchr`,
      chai: `${cdn}/3rdparty/chai/chai-4.5.0`
    }
  });
}());

require([
  'ojs/ojbootstrap',
  'knockout',
  './appController',
  'ojs/ojknockout',
  'ojs/ojbutton',
  'ojs/ojformlayout',
  'ojs/ojinputtext',
  'ojs/ojmodule-element',
  'ojs/ojnavigationlist',
  'ojs/ojprogress-bar',
  'ojs/ojvalidationgroup',
  'ojs/ojdialog'
], function (Bootstrap, ko, app) {
  Bootstrap.whenDocumentReady().then(function () {
    ko.applyBindings(app, document.getElementById('globalBody'));
  });
});
