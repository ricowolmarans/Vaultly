const STORAGE_KEY = "itemsorter_data_v1";
let state = load() || {
  vaults: [
    { id: "v1", name: "PC Parts", color: "blue" },
    { id: "v2", name: "Home & Projector", color: "green" }
  ],
  items: [],
  activeVault: "all"
};

function uid() { return Math.random().toString(36).slice(2, 10); }
function load() { try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { return null; } }

let saveTimer = null;
function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  setSyncStatus("saving");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(syncToServer, 500);
}

async function syncToServer() {
  try {
    const res = await fetch("/api/storage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(state)
    });
    setSyncStatus(res.ok ? "synced" : "error");
  } catch (err) {
    console.error("Database sync network failure:", err);
    setSyncStatus("error");
  }
}

async function loadFromServer() {
  try {
    const res = await fetch("/api/storage");
    if (!res.ok) {
      console.warn("Server storage endpoint returned status:", res.status);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.error("Failed to load data from server:", err);
    return null;
  }
}

function setSyncStatus(status) {
  const el = document.getElementById("syncStatus");
  if (!el) return;
  el.className = "sync-status sync-" + status;
  el.textContent = { saving: "Saving…", synced: "Synced", error: "Offline" }[status] || "";
}

const vaultListEl = document.getElementById("vaultList");
const itemGridEl = document.getElementById("itemGrid");
const emptyStateEl = document.getElementById("emptyState");
const activeVaultNameEl = document.getElementById("activeVaultName");
const activeVaultDotEl = document.getElementById("activeVaultDot");
const itemCountEl = document.getElementById("itemCount");
const sortSelect = document.getElementById("sortSelect");
const statusFilter = document.getElementById("statusFilter");

const colorVar = { red: "var(--red)", blue: "var(--blue)", green: "var(--green)" };

// --- URL Routing Logic ---
function updateUrlFromState() {
  if (state.activeVault === "all") {
    history.replaceState(null, null, " ");
  } else {
    window.location.hash = state.activeVault;
  }
}

function parseUrlRoute() {
  const hash = window.location.hash.replace("#", "");
  if (hash && (hash === "all" || state.vaults.some(v => v.id === hash))) {
    state.activeVault = hash;
  } else {
    state.activeVault = "all";
    updateUrlFromState();
  }
}

function switchVault(vaultId) {
  state.activeVault = vaultId;
  updateUrlFromState();
  renderAll();
}

function renderVaults() {
  vaultListEl.innerHTML = "";
  vaultListEl.appendChild(vaultRow({ id: "all", name: "All Items", color: null }, state.items.length));
  state.vaults.forEach(v => {
    const count = state.items.filter(i => i.vault === v.id).length;
    vaultListEl.appendChild(vaultRow(v, count));
  });
  document.getElementById("fieldVault").innerHTML = state.vaults.map(v => `<option value="${v.id}">${v.name}</option>`).join("");
}

function vaultRow(v, count) {
  const row = document.createElement("div");
  row.className = "vault-item" + (state.activeVault === v.id ? " active" : "");
  const isRealVault = v.id !== "all";
  row.innerHTML = `
    <span class="vault-dot" style="background:${v.color ? colorVar[v.color] : "var(--text-dim)"}"></span>
    <span class="vault-name">${escapeHtml(v.name)}</span>
    <span class="count">${count}</span>
    ${isRealVault ? `<button type="button" class="vault-edit-btn" title="Edit vault">✎</button>` : ""}
  `;
  row.onclick = (e) => {
    if (e.target.classList.contains("vault-edit-btn")) return;
    switchVault(v.id);
  };
  if (isRealVault) {
    row.querySelector(".vault-edit-btn").onclick = (e) => {
      e.stopPropagation();
      openVaultModal(v.id);
    };
  }
  return row;
}

function getFilteredSortedItems() {
  let items = state.items.filter(i => state.activeVault === "all" || i.vault === state.activeVault);
  if (statusFilter.value !== "all") items = items.filter(i => i.status === statusFilter.value);

  const [key, dir] = sortSelect.value.split("-");
  items.sort((a, b) => {
    let av = a[key], bv = b[key];
    if (key === "name") { av = av.toLowerCase(); bv = bv.toLowerCase(); }
    if (key === "date") { av = a.createdAt; bv = b.createdAt; }
    if (av < bv) return dir === "asc" ? -1 : 1;
    if (av > bv) return dir === "asc" ? 1 : -1;
    return 0;
  });
  return items;
}

function renderItems() {
  const items = getFilteredSortedItems();
  itemGridEl.innerHTML = "";
  emptyStateEl.hidden = items.length > 0;

  items.forEach(item => {
    const vault = state.vaults.find(v => v.id === item.vault);
    const card = document.createElement("div");
    card.className = "item-card";
    card.style.setProperty("--card-accent", vault ? colorVar[vault.color] : "var(--red)");
    card.innerHTML = `
      <h3>${escapeHtml(item.name)}</h3>
      <div class="item-meta">
        <span class="item-price">${item.price ? "R" + Number(item.price).toLocaleString() : "—"}</span>
        <span class="item-status status-${item.status}">${item.status}</span>
      </div>
      ${item.notes ? `<div class="item-notes">${escapeHtml(item.notes)}</div>` : ""}
      <div class="item-footer">
        <span class="item-priority">Priority ${"●".repeat(item.priority)}${"○".repeat(5 - item.priority)}</span>
        <span>${item.rating ? "★ " + item.rating : ""}</span>
      </div>
    `;
    card.onclick = () => openItemModal(item.id);
    itemGridEl.appendChild(card);
  });
}

function escapeHtml(s) { return s.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

function renderTopbar() {
  if (state.activeVault === "all") {
    activeVaultNameEl.textContent = "All Items";
    activeVaultDotEl.style.background = "var(--text-dim)";
  } else {
    const v = state.vaults.find(v => v.id === state.activeVault);
    activeVaultNameEl.textContent = v ? v.name : "All Items";
    activeVaultDotEl.style.background = v ? colorVar[v.color] : "var(--text-dim)";
  }
  itemCountEl.textContent = `${getFilteredSortedItems().length} items`;
}

function renderAll() { renderVaults(); renderItems(); renderTopbar(); }

const itemModalOverlay = document.getElementById("itemModalOverlay");
const itemForm = document.getElementById("itemForm");
const deleteItemBtn = document.getElementById("deleteItemBtn");

function openItemModal(itemId = null) {
  renderVaults();
  document.getElementById("modalTitle").textContent = itemId ? "Edit Item" : "Add Item";
  document.getElementById("itemId").value = itemId || "";
  deleteItemBtn.hidden = !itemId;

  if (itemId) {
    const item = state.items.find(i => i.id === itemId);
    document.getElementById("fieldName").value = item.name;
    document.getElementById("fieldVault").value = item.vault;
    document.getElementById("fieldStatus").value = item.status;
    document.getElementById("fieldPrice").value = item.price || "";
    document.getElementById("fieldPriority").value = item.priority;
    document.getElementById("fieldRating").value = item.rating || "";
    document.getElementById("fieldUrl").value = item.url || "";
    document.getElementById("fieldNotes").value = item.notes || "";
  } else {
    itemForm.reset();
    document.getElementById("fieldPriority").value = 3;
    if (state.activeVault !== "all") document.getElementById("fieldVault").value = state.activeVault;
  }
  itemModalOverlay.hidden = false;
}

document.getElementById("addItemBtn").onclick = () => openItemModal();
document.getElementById("cancelItemBtn").onclick = () => itemModalOverlay.hidden = true;

itemForm.onsubmit = (e) => {
  e.preventDefault();
  const id = document.getElementById("itemId").value || uid();
  const data = {
    id,
    name: document.getElementById("fieldName").value.trim(),
    vault: document.getElementById("fieldVault").value,
    status: document.getElementById("fieldStatus").value,
    price: parseFloat(document.getElementById("fieldPrice").value) || 0,
    priority: parseInt(document.getElementById("fieldPriority").value) || 3,
    rating: parseInt(document.getElementById("fieldRating").value) || 0,
    url: document.getElementById("fieldUrl").value.trim(),
    notes: document.getElementById("fieldNotes").value.trim(),
    createdAt: Date.now()
  };
  const idx = state.items.findIndex(i => i.id === id);
  if (idx >= 0) { data.createdAt = state.items[idx].createdAt; state.items[idx] = data; }
  else { state.items.push(data); }
  save(); itemModalOverlay.hidden = true; renderAll();
};

deleteItemBtn.onclick = () => {
  const id = document.getElementById("itemId").value;
  const item = state.items.find(i => i.id === id);
  if (!item || !confirm(`Delete "${item.name}"? This can't be undone.`)) return;
  state.items = state.items.filter(i => i.id !== id);
  save(); itemModalOverlay.hidden = true; renderAll();
};

const vaultModalOverlay = document.getElementById("vaultModalOverlay");
const vaultForm = document.getElementById("vaultForm");
const vaultModalTitle = document.getElementById("vaultModalTitle");
const saveVaultBtn = document.getElementById("saveVaultBtn");
const deleteVaultBtn = document.getElementById("deleteVaultBtn");
let pickedColor = "red";

function setPickedColor(color) {
  pickedColor = color;
  document.querySelectorAll(".swatch").forEach(s => s.classList.toggle("selected", s.dataset.color === color));
}

function openVaultModal(vaultId = null) {
  vaultForm.reset();
  document.getElementById("vaultId").value = vaultId || "";
  const deleteOptionsEl = document.getElementById("vaultDeleteOptions");
  const deleteItemsCheck = document.getElementById("deleteVaultItemsCheck");
  deleteItemsCheck.checked = false;
  if (vaultId) {
    const v = state.vaults.find(x => x.id === vaultId);
    const count = state.items.filter(i => i.vault === vaultId).length;
    vaultModalTitle.textContent = "Edit Vault";
    saveVaultBtn.textContent = "Save Changes";
    deleteVaultBtn.hidden = false;
    document.getElementById("vaultName").value = v.name;
    setPickedColor(v.color);
    if (count > 0) {
      document.getElementById("vaultItemCountLabel").textContent = count;
      deleteOptionsEl.hidden = false;
    } else {
      deleteOptionsEl.hidden = true;
    }
  } else {
    vaultModalTitle.textContent = "New Vault";
    saveVaultBtn.textContent = "Create";
    deleteVaultBtn.hidden = true;
    deleteOptionsEl.hidden = true;
    setPickedColor("red");
  }
  vaultModalOverlay.hidden = false;
}

document.getElementById("newVaultBtn").onclick = () => openVaultModal();
document.getElementById("cancelVaultBtn").onclick = () => { vaultModalOverlay.hidden = true; };

document.querySelectorAll(".swatch").forEach(sw => {
  sw.onclick = () => setPickedColor(sw.dataset.color);
});

vaultForm.onsubmit = (e) => {
  e.preventDefault();
  const editingId = document.getElementById("vaultId").value;
  const name = document.getElementById("vaultName").value.trim();

  if (editingId) {
    const v = state.vaults.find(x => x.id === editingId);
    v.name = name;
    v.color = pickedColor;
    vaultModalOverlay.hidden = true;
    save(); renderAll();
  } else {
    const generatedId = uid();
    state.vaults.push({ id: generatedId, name, color: pickedColor });
    vaultModalOverlay.hidden = true;
    switchVault(generatedId);
    save();
  }
};

deleteVaultBtn.onclick = () => {
  const editingId = document.getElementById("vaultId").value;
  if (!editingId) return;
  const v = state.vaults.find(x => x.id === editingId);
  const count = state.items.filter(i => i.vault === editingId).length;
  const alsoDeleteItems = document.getElementById("deleteVaultItemsCheck").checked;

  const msg = count
    ? (alsoDeleteItems
        ? `Delete "${v.name}" AND its ${count} item(s)? This can't be undone.`
        : `Delete "${v.name}"? ${count} item(s) inside will become unassigned (not deleted).`)
    : `Delete "${v.name}"?`;
  if (!confirm(msg)) return;

  state.vaults = state.vaults.filter(x => x.id !== editingId);
  if (alsoDeleteItems) {
    state.items = state.items.filter(i => i.vault !== editingId);
  } else {
    state.items.forEach(i => { if (i.vault === editingId) i.vault = ""; });
  }
  if (state.activeVault === editingId) state.activeVault = "all";

  vaultModalOverlay.hidden = true;
  updateUrlFromState();
  save(); renderAll();
};

sortSelect.onchange = renderAll;
statusFilter.onchange = renderAll;

document.getElementById("exportBtn").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: "application/json" }));
  a.download = "vaultly-export.json"; a.click();
};
document.getElementById("importBtn").onclick = () => document.getElementById("importFile").click();
document.getElementById("importFile").onchange = (e) => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try { const imported = JSON.parse(reader.result); if (imported.vaults) { state = imported; save(); renderAll(); } } catch { alert("Invalid file."); }
  };
  reader.readAsText(file);
};

const chatMessages = document.getElementById("chatMessages");
const chatForm = document.getElementById("chatForm");
const chatInput = document.getElementById("chatInput");
let chatHistory = [];

function addChatMsg(text, who) {
  const div = document.createElement("div"); div.className = `chat-msg chat-msg-${who}`; div.textContent = text;
  chatMessages.appendChild(div); chatMessages.scrollTop = chatMessages.scrollHeight; return div;
}

async function sendChat(userText) {
  addChatMsg(userText, "user"); chatHistory.push({ role: "user", content: userText });
  const loadingEl = addChatMsg("thinking...", "ai"); loadingEl.classList.add("chat-msg-loading");

  let context = "";
  if (/search|research|price|current|latest|find/i.test(userText)) {
    try {
      const query = state.items.length ? `${state.items.map(i => i.name).join(", ")} price South Africa` : userText;
      console.log("Dispatching search query to proxy:", query);
      const searchRes = await fetch("/api/search", { 
        method: "POST", 
        headers: { "Content-Type": "application/json" }, 
        body: JSON.stringify({ query }) 
      }).then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      });
      if (searchRes.results?.length) { context = "\n\nWeb search results:\n" + searchRes.results.map(r => `- ${r.title}: ${r.content.slice(0, 150)}`).join("\n"); }
    } catch (searchErr) {
      console.error("Backend proxy search failed:", searchErr);
    }
  }

  const itemsContext = getFilteredSortedItems().map(i => `${i.name} | R${i.price} | priority ${i.priority} | ${i.status}`).join("\n");
  const systemMsg = { role: "system", content: `You are Owl Alpha, helping the user decide between items. Current items:\n${itemsContext || "(none)"}${context}\n\nBe brief.` };

  try {
    console.log("Sending network payload to AI engine...");
    const res = await fetch("/api/chat", { 
      method: "POST", 
      headers: { "Content-Type": "application/json" }, 
      body: JSON.stringify({ messages: [systemMsg, ...chatHistory] }) 
    });
    
    console.log("AI Proxy network response status received:", res.status);
    const data = await res.json();
    loadingEl.remove(); 
    
    if (data.error) { 
      console.error("Serverless proxy returned internal execution error:", data.error);
      addChatMsg("Error: " + data.error, "ai"); 
    } else { 
      addChatMsg(data.reply, "ai"); 
      chatHistory.push({ role: "assistant", content: data.reply }); 
    }
  } catch (chatErr) {
    console.error("Fetch pipeline connection failed completely:", chatErr);
    loadingEl.remove(); 
    addChatMsg("Network issues connecting to AI proxy.", "ai"); 
  }
}

chatForm.onsubmit = (e) => { e.preventDefault(); const text = chatInput.value.trim(); if (!text) return; chatInput.value = ""; sendChat(text); };
document.querySelectorAll(".chip").forEach(chip => chip.onclick = () => sendChat(chip.dataset.prompt));
document.getElementById("chatCollapse").onclick = () => document.getElementById("chatPanel").classList.toggle("collapsed");

const sidebarEl = document.getElementById("sidebar");
const sidebarScrimEl = document.getElementById("sidebarScrim");
const chatPanelEl = document.getElementById("chatPanel");

function closeSidebar() { sidebarEl.classList.remove("open"); sidebarScrimEl.classList.remove("visible"); }
document.getElementById("mobileNavToggle").onclick = () => {
  sidebarEl.classList.toggle("open");
  sidebarScrimEl.classList.toggle("visible");
};
sidebarScrimEl.onclick = closeSidebar;
vaultListEl.addEventListener("click", () => { if (window.innerWidth <= 900) closeSidebar(); });

document.getElementById("mobileChatToggle").onclick = () => {
  chatPanelEl.classList.toggle("mobile-open");
};

window.onhashchange = () => {
  parseUrlRoute();
  renderAll();
};

// --- Strict Boot Setup Execution ---
itemModalOverlay.hidden = true;
vaultModalOverlay.hidden = true;

parseUrlRoute();
renderAll();

loadFromServer().then(serverState => { 
  if (serverState) { 
    state = serverState; 
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); 
    parseUrlRoute();
    renderAll(); 
  } 
  itemModalOverlay.hidden = true;
  vaultModalOverlay.hidden = true;
  setSyncStatus(serverState ? "synced" : "error"); 
});
