import { useState, useEffect } from 'react';
import { detectMPBRegion, getAllRegions, type MPBRegion } from '@/utils/region';

interface TabInfo {
  region: MPBRegion | null;
  url: string | null;
  isLoading: boolean;
}

export default function App() {
  const [tabInfo, setTabInfo] = useState<TabInfo>({
    region: null,
    url: null,
    isLoading: true,
  });
  const [extensionEnabled, setExtensionEnabled] = useState(true);

  useEffect(() => {
    // Get the current tab's URL and detect region
    async function detectCurrentTab() {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        
        if (tab?.url) {
          const region = detectMPBRegion(tab.url);
          setTabInfo({
            region,
            url: tab.url,
            isLoading: false,
          });
        } else {
          setTabInfo({
            region: null,
            url: null,
            isLoading: false,
          });
        }
      } catch (error) {
        console.error('Error detecting tab:', error);
        setTabInfo({
          region: null,
          url: null,
          isLoading: false,
        });
      }
    }

    detectCurrentTab();
  }, []);

  const allRegions = getAllRegions();

  return (
    <div className="popup-container min-w-[340px]">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 pb-3 border-b border-gray-200">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-gradient-to-br from-mpb-primary to-blue-600 rounded-lg flex items-center justify-center">
            <span className="text-white text-sm font-bold">M</span>
          </div>
          <div>
            <h1 className="text-lg font-semibold text-gray-900">MPB Price Tracker</h1>
            <p className="text-xs text-gray-500">v0.1.0</p>
          </div>
        </div>
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={extensionEnabled}
            onChange={(e) => setExtensionEnabled(e.target.checked)}
            className="sr-only peer"
          />
          <div className="w-9 h-5 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-mpb-primary/50 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-mpb-primary"></div>
        </label>
      </div>

      {/* Current Region Status */}
      <div className="mb-4">
        <h2 className="text-sm font-medium text-gray-700 mb-2">Current Page</h2>
        
        {tabInfo.isLoading ? (
          <div className="bg-gray-50 rounded-lg p-3 animate-pulse">
            <div className="h-4 bg-gray-200 rounded w-3/4 mb-2"></div>
            <div className="h-3 bg-gray-200 rounded w-1/2"></div>
          </div>
        ) : tabInfo.region ? (
          <div className="bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-green-600 text-lg">✓</span>
              <span className="font-medium text-green-800">MPB Site Detected</span>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-2 text-sm">
              <div>
                <span className="text-gray-500">Region:</span>
                <span className="ml-1 font-medium text-gray-900">{tabInfo.region.name}</span>
              </div>
              <div>
                <span className="text-gray-500">Currency:</span>
                <span className="ml-1 font-medium text-gray-900">
                  {tabInfo.region.currencySymbol} {tabInfo.region.currency}
                </span>
              </div>
            </div>
            <div className="mt-2 text-xs text-gray-500 truncate">
              {tabInfo.url}
            </div>
          </div>
        ) : (
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-gray-400 text-lg">○</span>
              <span className="font-medium text-gray-600">Not on MPB</span>
            </div>
            <p className="text-sm text-gray-500">
              Visit an MPB website to start tracking prices
            </p>
          </div>
        )}
      </div>

      {/* Supported Regions */}
      <div className="mb-4">
        <h2 className="text-sm font-medium text-gray-700 mb-2">Supported Regions</h2>
        <div className="grid grid-cols-2 gap-2">
          {allRegions.map((region) => (
            <div
              key={region.code}
              className={`text-xs p-2 rounded-lg border transition-colors ${
                tabInfo.region?.code === region.code
                  ? 'bg-mpb-primary/10 border-mpb-primary text-mpb-primary'
                  : 'bg-gray-50 border-gray-200 text-gray-600'
              }`}
            >
              <div className="font-medium">{region.name}</div>
              <div className="text-gray-400">{region.currencySymbol} {region.currency}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Stats Placeholder */}
      <div className="bg-gray-50 rounded-lg p-3 mb-4">
        <h2 className="text-sm font-medium text-gray-700 mb-2">Statistics</h2>
        <div className="grid grid-cols-2 gap-3 text-center">
          <div>
            <div className="text-2xl font-bold text-mpb-primary">0</div>
            <div className="text-xs text-gray-500">Products Tracked</div>
          </div>
          <div>
            <div className="text-2xl font-bold text-mpb-primary">—</div>
            <div className="text-xs text-gray-500">Last Sync</div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="text-center text-xs text-gray-400 pt-2 border-t border-gray-100">
        Data stored locally • No external servers
      </div>
    </div>
  );
}
