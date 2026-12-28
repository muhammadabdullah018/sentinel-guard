# Sentinel-Guard for Chrome

Select text on any page and check it with the Sentinel-Guard service that runs on this computer.

## Load it (once)

1. Start the project: `.\tools\start_demo.ps1` (or add `-Local`).
2. Open `chrome://extensions` in Chrome.
3. Switch on **Developer mode** (top right).
4. Click **Load unpacked** and choose this `extension` folder.
5. In the dashboard, open **System Config**, click **Show key**, then **Copy key**.
6. On the Sentinel-Guard card in `chrome://extensions`, click **Details**, then **Extension options**. Paste the key and save.

## Use it

Select some text, right-click it and choose **Scan with Sentinel-Guard**. The side panel shows the verdict, the scores and the reasons.

## Good to know

- It talks to `http://localhost:8000` only, and never opens links.
- It does not read pages. It gets only the text you select when you click the menu.
- If you replace the API key in System Config, save the new one here too.
- Chrome may shorten a very long selection and drop its line breaks. For long messages, use Threat Scan.

## Tests

```
cd extension
node --test tests/
```

The tests cover the scan logic. The menu, the side panel and the options page need a real Chrome and were not tested automatically.
