# Sentinel-Guard for Chrome

Select text on any page and check it with your Sentinel-Guard service. The service can run on this computer or on a server.

## Load it (once)

1. Open `chrome://extensions` in Chrome.
2. Switch on **Developer mode** (top right).
3. Click **Load unpacked** and choose this `extension` folder.

## Connect it to the service on this computer

1. Start the project: `.\tools\start_demo.ps1` (or add `-Local`).
2. In the dashboard, open **System Config**, click **Show key**, then **Copy key**.
3. On the Sentinel-Guard card in `chrome://extensions`, click **Details**, then **Extension options**.
4. Leave **Service address** as `http://localhost:8000`, paste the key and save.

## Connect it to a hosted service

1. In the hosted dashboard, open **System Config** and copy the key.
2. Open **Extension options**. Type the `https://` address of the scoring API, not of the dashboard. Paste the key and save.
3. Chrome asks if the extension may contact this one site. Allow it.

A key belongs to one service. If you save another address without a new key, the old key is removed, so it never goes to the wrong server.

A free host sleeps when nobody uses it. The first scan can then take about a minute. The extension waits up to 90 seconds.

## Use it

Select some text, right-click it and choose **Scan with Sentinel-Guard**. The side panel shows the verdict, the scores and the reasons. If something fails, it says why and gives no verdict.

## Good to know

- It sends the selected text and the key to the saved address only. It does not follow redirects and never opens links.
- The address must start with `https://`. Plain `http://` works only for `localhost` and `127.0.0.1`, with a port.
- When you change the address, the extension gives back its permission for the old site.
- It does not read pages. It gets only the text you select when you click the menu.
- If you replace the API key in System Config, save the new one here too.
- Chrome may shorten a very long selection and drop its line breaks. For long messages, use Threat Scan.
- After an update, click the reload arrow on the card in `chrome://extensions`. The saved key stays.

## Tests

```
cd extension
npm test
```

The tests cover the address rules, the scan request, the options page and the panel logic with a stand-in for Chrome. The right-click menu, the side panel and Chrome's permission question need a check by hand in a real Chrome.
