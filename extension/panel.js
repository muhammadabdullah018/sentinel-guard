import { defang, LANGUAGES, LINK_REASONS, readable, scan } from "./scan.js";

const $ = (id) => document.getElementById(id);
let current = 0;

function show(id) {
  for (const other of ["hint", "busy", "problem", "result"]) $(other).hidden = other !== id;
}

// Everything is written with textContent, so text from a web page stays text.
function showResult(text, r) {
  $("verdict").textContent = r.verdict;
  $("verdict").dataset.verdict = r.verdict;
  $("flags").textContent = [r.low_confidence && "Low confidence: the models know too little of this text.", r.urls_truncated && "Only the first 20 links were checked."].filter(Boolean).join(" ");
  $("composite").textContent = r.composite_score.toFixed(4);
  $("nlp").textContent = r.nlp_score.toFixed(4);
  $("url").textContent = r.url_score === null ? "No URL" : r.url_score.toFixed(4);
  $("language").textContent = LANGUAGES[r.language] ?? r.language;
  const reasons = [...r.indicators.text.map((x) => `Wording: ${readable(x)}`), ...r.indicators.url.map((x) => LINK_REASONS[x] ?? x)];
  $("reasons").replaceChildren(...(reasons.length ? reasons : ["Nothing stood out."]).map((words) => {
    const item = document.createElement("li");
    item.dir = "auto";
    item.textContent = words;
    return item;
  }));
  $("text").textContent = defang(text.slice(0, 2000)) + (text.length > 2000 ? " …" : "");
  show("result");
}

async function run(request) {
  // Each selection is scanned once, by the panel of the window it came from.
  if (!request || request.at === current || request.windowId !== (await chrome.windows.getCurrent()).id) return;
  current = request.at;
  // The old result goes too, or a failed scan would bring back its verdict.
  await chrome.storage.session.remove(["request", "last"]);
  $("busy").textContent = "Checking the text…";
  show("busy");
  const slow = setTimeout(() => { $("busy").textContent = "Still waiting. A service that was asleep needs about a minute to wake up."; }, 6000);
  const { result, problem, options } = await scan(request.text, await chrome.storage.local.get(["service", "key"]));
  clearTimeout(slow);
  if (request.at !== current) return; // a newer scan has started
  if (result) {
    chrome.storage.session.set({ last: { text: request.text, result, windowId: request.windowId } });
    return showResult(request.text, result);
  }
  $("problem").querySelector("p").textContent = problem;
  $("problem").querySelector("button").hidden = !options;
  show("problem");
}

async function start() {
  const { request, last } = await chrome.storage.session.get(["request", "last"]);
  if (request) return run(request);
  // Opening the panel again shows the last result. It does not scan again.
  if (last && last.windowId === (await chrome.windows.getCurrent()).id) showResult(last.text, last.result);
}

$("problem").querySelector("button").addEventListener("click", () => chrome.runtime.openOptionsPage());
chrome.storage.session.onChanged.addListener((changes) => run(changes.request?.newValue));
start();
