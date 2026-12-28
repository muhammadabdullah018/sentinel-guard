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
  if (!request || request.at === current) return;
  current = request.at;
  show("busy");
  const { key } = await chrome.storage.local.get("key");
  const { result, problem, options } = await scan(request.text, key);
  if (request.at !== current) return; // a newer scan has started
  if (result) return showResult(request.text, result);
  $("problem").querySelector("p").textContent = problem;
  $("problem").querySelector("button").hidden = !options;
  show("problem");
}

$("problem").querySelector("button").addEventListener("click", () => chrome.runtime.openOptionsPage());
chrome.storage.session.onChanged.addListener((changes) => run(changes.request?.newValue));
chrome.storage.session.get("request").then(({ request }) => run(request));
