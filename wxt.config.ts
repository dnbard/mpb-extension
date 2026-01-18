import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  extensionApi: 'chrome',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'MPB Price Tracker',
    description: 'Track MPB prices and display them on other marketplaces',
    version: '0.1.0',
    permissions: ['storage', 'activeTab'],
    host_permissions: [
      '*://*.mpb.com/*',
      '*://mpb.co.uk/*',
      '*://*.mpb.co.uk/*',
      '*://*.ebay.de/*',
      '*://*.ebay.com/*',
      '*://*.ebay.co.uk/*',
      '*://*.ebay.fr/*',
      '*://*.ebay.it/*',
      '*://*.ebay.es/*'
    ],
  },
});
