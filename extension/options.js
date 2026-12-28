const input = document.getElementById("key");
const note = document.getElementById("note");

chrome.storage.local.get("key").then(({ key }) => { input.placeholder = key ? "A key is saved" : "No key saved yet"; });

document.querySelector("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const key = input.value.trim();
  if (!key.startsWith("sg_")) {
    note.textContent = "That does not look like a Sentinel-Guard key. It starts with sg_.";
    return;
  }
  await chrome.storage.local.set({ key });
  input.value = "";
  input.placeholder = "A key is saved";
  note.textContent = "Saved.";
});

document.getElementById("remove").addEventListener("click", async () => {
  await chrome.storage.local.remove("key");
  input.placeholder = "No key saved yet";
  note.textContent = "Removed.";
});
