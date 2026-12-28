import { SERVICE, serviceOrigin } from "./scan.js";

const address = document.getElementById("service");
const input = document.getElementById("key");
const note = document.getElementById("note");

const load = async () => ({ service: SERVICE, key: "", ...(await chrome.storage.local.get(["service", "key"])) });

function show({ service, key }) {
  address.value = service;
  input.value = "";
  input.placeholder = key ? "A key is saved" : "No key saved yet";
}

function refuse(field, words) {
  field.setAttribute("aria-invalid", "true");
  note.textContent = words;
  field.focus();
}

load().then(show);

document.querySelector("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  note.textContent = "";
  for (const field of [address, input]) field.removeAttribute("aria-invalid");
  const service = serviceOrigin(address.value);
  const key = input.value.trim();
  if (!service) return refuse(address, "Use an address that starts with https://, or http://localhost with a port, such as http://localhost:8000.");
  if (key && !/^sg_[\w-]+$/.test(key)) return refuse(input, "That does not look like a Sentinel-Guard key. It starts with sg_.");
  // Asking must come first: Chrome only allows it directly after the click.
  const allowed = await chrome.permissions.request({ origins: [`${service}/*`] }).catch(() => false);
  if (!allowed) return refuse(address, `Chrome was not allowed to contact ${service}. Nothing was changed.`);
  const old = await load();
  // One write, so a scan can never pair the old key with the new address.
  const saved = { service, key: key || (service === old.service ? old.key : "") };
  await chrome.storage.local.set(saved);
  show(saved);
  if (saved.key) note.textContent = `Saved. Text you scan is sent to ${service}.`;
  else refuse(input, old.key ? "Address saved. The old key was for another service, so it was removed. Paste the key of this service and save." : "Address saved. Paste the API key of this service and save.");
  // The default address belongs to the manifest, and Chrome does not let that one go.
  if (service !== old.service && old.service !== SERVICE) await chrome.permissions.remove({ origins: [`${old.service}/*`] });
});

document.getElementById("remove").addEventListener("click", async () => {
  await chrome.storage.local.remove("key");
  input.value = "";
  input.placeholder = "No key saved yet";
  note.textContent = "Key removed.";
});
