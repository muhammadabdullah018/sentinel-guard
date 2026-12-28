// Selected text travels through session storage: it stays in memory and is gone when Chrome closes.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "scan", title: "Scan with Sentinel-Guard", contexts: ["selection"] });
  });
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== "scan" || !tab) return;
  // Opening must come first: Chrome only allows it directly after the click.
  chrome.sidePanel.open({ windowId: tab.windowId });
  chrome.storage.session.set({ request: { text: info.selectionText ?? "", at: Date.now(), windowId: tab.windowId } });
});
