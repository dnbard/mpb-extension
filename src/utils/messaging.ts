/**
 * Messaging utilities for communication between extension components
 */

export interface RegionMessage {
  type: 'REGION_DETECTED';
  region: {
    code: string;
    name: string;
    currency: string;
    currencySymbol: string;
    domain: string;
  } | null;
  url: string;
}

export interface GetRegionMessage {
  type: 'GET_CURRENT_REGION';
}

export type ExtensionMessage = RegionMessage | GetRegionMessage;

/**
 * Send a message to the background script
 */
export async function sendToBackground<T>(message: ExtensionMessage): Promise<T> {
  return chrome.runtime.sendMessage(message);
}

/**
 * Send a message to a specific tab's content script
 */
export async function sendToTab<T>(tabId: number, message: ExtensionMessage): Promise<T> {
  return chrome.tabs.sendMessage(tabId, message);
}
