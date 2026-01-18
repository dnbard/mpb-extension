/**
 * Background Service Worker
 * Coordinates between content scripts and popup
 */

import { detectMPBRegion, type MPBRegion } from '@/utils/region';
import type { StorageStats } from '@/core/storage/manager';

export default defineBackground(() => {
  console.log('MPB Price Tracker: Background script loaded');

  // Store the current tab's region info
  const tabRegions = new Map<number, MPBRegion | null>();
  
  // Store latest stats
  let latestStats: StorageStats | null = null;

  // Listen for messages from content scripts and popup
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'REGION_DETECTED') {
      // Content script detected a region
      if (sender.tab?.id) {
        tabRegions.set(sender.tab.id, message.region);
        console.log(`Region detected for tab ${sender.tab.id}:`, message.region);
      }
      sendResponse({ success: true });
    }

    if (message.type === 'GET_CURRENT_REGION') {
      // Popup is requesting the current tab's region
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs[0];
        if (activeTab?.id) {
          const region = tabRegions.get(activeTab.id);
          sendResponse({ region, url: activeTab.url });
        } else {
          sendResponse({ region: null, url: null });
        }
      });
      return true; // Keep the message channel open for async response
    }
    
    if (message.type === 'PRODUCTS_SAVED') {
      // Content script saved products
      console.log(`Products saved: ${message.count} items`);
      latestStats = message.stats;
      
      // Update badge to show product count
      if (message.stats?.totalProducts) {
        const count = message.stats.totalProducts;
        const badgeText = count > 999 ? '999+' : count.toString();
        chrome.action.setBadgeText({ text: badgeText });
        chrome.action.setBadgeBackgroundColor({ color: '#00a0dc' });
      }
      
      sendResponse({ success: true });
    }
    
    if (message.type === 'GET_STATS') {
      // Popup requesting stats
      if (latestStats) {
        sendResponse({ stats: latestStats });
      } else {
        // Stats not cached, need to get from storage
        chrome.storage.local.get('mpb_stats', (result) => {
          sendResponse({ stats: result.mpb_stats || null });
        });
        return true; // Async response
      }
    }

    return false;
  });

  // Update region when tab URL changes
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, _tab) => {
    if (changeInfo.url) {
      const region = detectMPBRegion(changeInfo.url);
      tabRegions.set(tabId, region);
    }
  });

  // Clean up when tabs are closed
  chrome.tabs.onRemoved.addListener((tabId) => {
    tabRegions.delete(tabId);
  });
  
  // Initialize badge with stored product count
  chrome.storage.local.get('mpb_stats', (result) => {
    const stats = result.mpb_stats as StorageStats | undefined;
    if (stats?.totalProducts) {
      const count = stats.totalProducts;
      const badgeText = count > 999 ? '999+' : count.toString();
      chrome.action.setBadgeText({ text: badgeText });
      chrome.action.setBadgeBackgroundColor({ color: '#00a0dc' });
      latestStats = stats;
    }
  });
});
