// Wires the keyboard and starts everything. Loaded last, so every function the
// handlers reach is already defined; see the load order in ui/index.html.

// ── events ─────────────────────────────────────────────────────────────────
searchBtn.addEventListener("click", () => openPalette());
$("vault").addEventListener("click", (e) => bitwardenKey(e.currentTarget, true));
$("snipbtn").addEventListener("click", (e) => snippetMenu(e.currentTarget));
$("navback").innerHTML = icon("chevron-left");
$("navback").dataset.tip = "Back";
$("navfwd").innerHTML = icon("chevron-right");
$("navfwd").dataset.tip = "Forward";
$("navback").addEventListener("click", () => travel(-1));
$("navfwd").addEventListener("click", () => travel(1));
// A mouse's side buttons, the way a browser takes them.
window.addEventListener("mouseup", (e) => {
  if (e.button === 3) travel(-1);
  if (e.button === 4) travel(1);
});
$("viewmode").addEventListener("click", () => {
  listMode = listMode === "map" ? "list" : "map";
  browse();
  render();
});
// The pane beside a session. The page in a web tab is an OS view sized over its host,
// so it is placed again once the column has made room.
$("cadbtn").addEventListener("click", () => sessions.get(activeId)?.ctrlAltDel?.());
$("details").addEventListener("click", () => {
  detailsOpen = !detailsOpen;
  renderTabs();
  requestAnimationFrame(() => {
    sessions.get(activeId)?.fit?.fit();
    placeWebViews();
  });
});
$("newgroup").addEventListener("click", () => newGroup({ path: null, vault: group?.vault }));
// Called, not passed: the event would arrive as the pane name and match nothing.
$("settings").addEventListener("click", () => openSettings());
$("newdev").addEventListener("click", () => openJack(null, group));
$("themebtn").addEventListener("click", () => flipTheme());

// A device row, in the tree or on the map: select, mark, or with a second click open.
function devClick(e, row) {
  let i = +row.dataset.i;
  // The map draws devices the tree has folded away; the tree unfolds to this one.
  if (i < 0) i = revealDevice(row.dataset.name);
  if (i < 0) return;
  if (picking(e)) return markToggle(i);
  if (e.shiftKey) return markRange(i);
  marked.clear();
  // A click on the device already on show flips back to its session, so the row is a
  // toggle between the two: the session left last, else its newest. The second click of
  // a double-click still comes back out and opens another, as it always did.
  const again = activeId === null && detailMode === "jack" && sel === i && e.detail === 1;
  const name = shown[i].name;
  const live = [...sessions.values()].filter((s) => s.name === name);
  const back = live.find((s) => s.id === leftSession) ?? live.at(-1);
  if (again && back) {
    activeId = back.id;
    showTab();
    renderTabs();
    return;
  }
  select(i);
  // e.detail is the click count, so this survives a re-render landing mid-gesture.
  if (e.detail === 2) primary(shown[sel].name);
}

treeEl.addEventListener("click", (e) => {
  if (e.target.closest("[data-retry]")) return load();
  if (e.target.closest("[data-licence]")) return openSettings("licence");
  const dev = e.target.closest(".jack[data-i]");
  if (dev) return devClick(e, dev);
  const el = e.target.closest(".group");
  if (!el) return;
  const id = idOf(el);
  // Clicking the triangle folds; clicking the row selects.
  const foldable = el.dataset.hasKids === "true";
  if (id.path && picking(e)) return markFolder(id);
  if (id.path && e.shiftKey) return markFolderRange(id);
  if (e.target.closest(".twist") && foldable) {
    toggleGroup(gkey(id));
    render();
  } else pickGroup(id, foldable);
});

listEl.addEventListener("click", (e) => {
  const act = e.target.closest("[data-first]")?.dataset.first;
  if (act === "new") return openJack(null, group);
  if (act === "import") return openSettings("import");
  if (act === "team") return openSettings("team");
  if (act === "ssh") return sshFound && openImport(sshFound, sshFound.path);
  if (act === "cfg") return invoke("open_config").catch(alertish);
  const row = e.target.closest(".jack");
  // Clicking under the rows clears the marks and keeps the selection.
  if (!row) {
    if (marked.size) {
      marked.clear();
      paintRows();
    }
    return;
  }
  // The map draws a jump host that isn't a device as a row with nothing behind it.
  if (row.dataset.i === undefined) return;
  devClick(e, row);
});

// Drag a device onto a folder in the tree. Pointer events, not HTML5 drag and drop: the
// window's file-drop handler (uploads) takes that over on some platforms, and a web
// tab is an OS view above the page that would swallow a dragend anyway. A drag is a
// press that travels; a press that doesn't is still the click above.
let dragged = false; // the click that ends a drag is not a click
function dragFrom(root) {
  root.addEventListener("pointerdown", (e) => {
    const row = e.target.closest(".jack[data-i]");
    if (!row || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const j = shown[+row.dataset.i];
    if (!j) return;
    const js = marked.has(j.name) ? markedHere() : [j];
    // The folder the row was drawn in is the one a move takes it out of.
    const from = shownIn[+row.dataset.i]?.path ?? null;
    const [x0, y0] = [e.clientX, e.clientY];
    let ghost = null;
    let over = null;
    const target = (ev) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest("#tree .group");
      return el && el !== row ? el : null;
    };
    const onMove = (ev) => {
      if (!ghost) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        root.setPointerCapture(e.pointerId);
        document.body.classList.add("dragging");
        ghost = document.createElement("div");
        ghost.className = "drag-ghost";
        ghost.textContent = js.length === 1 ? js[0].label : `${js.length} devices`;
        document.body.append(ghost);
      }
      ghost.style.transform = `translate(${ev.clientX + 12}px, ${ev.clientY + 12}px)`;
      const next = target(ev);
      if (next !== over) {
        over?.classList.remove("drop-on");
        next?.classList.add("drop-on");
        if (next) tick();
        over = next;
      }
    };
    const end = () => {
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerup", end);
      root.removeEventListener("lostpointercapture", end);
      if (!ghost) return;
      ghost.remove();
      document.body.classList.remove("dragging");
      over?.classList.remove("drop-on");
      // The click lands in this same turn; a release outside the window sends none.
      dragged = true;
      setTimeout(() => (dragged = false), 0);
      if (over) moveJacks(js, idOf(over).path, from, idOf(over).vault);
    };
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerup", end);
    root.addEventListener("lostpointercapture", end);
  });
  root.addEventListener(
    "click",
    (e) => {
      if (!dragged) return;
      dragged = false;
      e.stopImmediatePropagation();
    },
    true,
  );
}
dragFrom(treeEl);
dragFrom(listEl);

async function detailClick(e) {
  const val = e.target.closest("[data-copy]");
  if (val) {
    try {
      await navigator.clipboard.writeText(val.dataset.copy);
      val.classList.add("copied");
      setTimeout(() => val.classList.remove("copied"), 900);
    } catch (err) {
      alertish(err);
    }
    return;
  }
  const reach = e.target.closest("[data-reach]")?.dataset.reach;
  if (reach) {
    reachShow = reach;
    return renderDetail();
  }
  const go = e.target.closest("[data-go]")?.dataset.go;
  if (go) return primary(go);
  const folder = e.target.closest("[data-folder]");
  if (folder)
    return goFolder({ path: folder.dataset.folder, vault: folder.dataset.vault || undefined });
  const tile = e.target.closest(".tile");
  if (tile) {
    if (!tile.dataset.name) return pickGroup(idOf(tile), true);
    const i = revealDevice(tile.dataset.name);
    if (i >= 0) select(i);
    return;
  }
  const gact = e.target.closest("[data-gact]")?.dataset.gact;
  if (gact) {
    if (gact === "pin") togglePin(group);
    if (gact === "rename") renameGroup(group);
    if (gact === "del") removeGroup(group);
    return;
  }
  const act = e.target.closest("[data-act]")?.dataset.act;
  const live = activeId !== null ? sessions.get(activeId) : null;
  const j = live ? all.find((x) => x.name === live.name) : shown[sel];
  if (!j) return;
  if (act === "connect") connect(j.name);
  if (act === "terminal") connect(j.name, true);
  if (act === "ping" || act === "trace" || act === "key") openSession(j.name, act);
  if (act === "disconnect") closeSession(activeId);
  if (act === "web") openWeb(j.name);
  if (act === "rdp") openRdp(j.name);
  if (act === "vnc") openVnc(j.name);
  if (act === "telnet" || act === "serial") openLine(j.name, act);
  if (act === "files") openFilesSession(j.name);
  if (act === "forward") {
    try {
      await invoke("open_forwards", { name: j.name });
      forwarded.add(j.name);
    } catch (err) {
      alertish(err);
    }
    refreshTunnels();
  }
  if (act === "untunnel") {
    try {
      for (const t of tunnels.filter((x) => x.jack === j.name))
        await invoke("close_tunnel", { id: t.id });
      forwarded.delete(j.name);
    } catch (err) {
      alertish(err);
    }
    refreshTunnels();
  }
  // Nothing answers a magic packet, so the pill is the whole report: it says the
  // packet went out, not that anything woke up.
  if (act === "wake") {
    try {
      flash(await invoke("wake", { name: j.name }));
    } catch (err) {
      alertish(err);
    }
  }
  if (act === "edit") openJack(j);
  if (act === "dup") openJack({ ...j, name: "" });
  if (act === "move") moveVault([j]);
  if (act === "break") {
    breaks.set(j.name, { busy: true });
    renderDetail();
    try {
      breaks.set(j.name, { steps: await invoke("find_break", { name: j.name }) });
    } catch (err) {
      breaks.delete(j.name);
      alertish(err);
    }
    renderDetail();
  }
  if (act === "vouch") await shareHostKey(j);
  if (act === "rekey") await replaceHostKey(j);
  if (act === "copy") {
    const btn = e.target.closest("[data-act]");
    try {
      await navigator.clipboard.writeText(j.command);
      btn.innerHTML = icon("check");
    } catch {
      btn.innerHTML = icon("circle-off");
    }
    setTimeout(() => (btn.innerHTML = icon("copy")), 900);
  }
}
detailPane.addEventListener("click", detailClick);
wideEl.addEventListener("click", detailClick);

presultsEl.addEventListener("click", (e) => {
  if (e.target.closest("[data-adhoc]")) {
    const q = adhoc();
    closePalette();
    return connect(q);
  }
  const row = e.target.closest("[data-pi]");
  if (!row) return;
  palPick(palMatches()[+row.dataset.pi]);
});
pq.addEventListener("input", () => {
  palSel = 0;
  renderPalette();
});
paletteEl.addEventListener("mousedown", (e) => {
  if (e.target === paletteEl) closePalette();
});

// On macOS ⌘A is the Edit menu's Select All and never a keydown (see makeTerm). With
// nothing editable focused WebKit asks the body, which is what tells it from a drag
// through the detail pane's text.
document.addEventListener("selectstart", (e) => {
  if (e.target !== document.body || activeId !== null || modalOpen()) return;
  e.preventDefault();
  markAll();
});

// load() reads ~/.ssh once per run, so a key made while the window is open would be
// missing until a restart. Asked again on focus; a read_dir is cheap.
document.addEventListener("focusin", async (e) => {
  if (e.target.getAttribute?.("list") !== "sshkeys") return;
  sshKeys = await invoke("ssh_keys").catch(() => sshKeys);
  fillKeys();
});

document.addEventListener("keydown", (e) => {
  const mod = chorded(e);
  const key = mod ? chordKey(e) : e.key;

  // A sheet is modal: it has the keyboard, bar Escape.
  if (sheetOpen()) {
    if (e.key === "Escape") {
      e.preventDefault();
      if (!askWrap.hidden) closeAsk(null);
      else if (!setWrap.hidden) closeSettings();
      else if (!impWrap.hidden) closeImport();
      else leaveJack();
    }
    return;
  }
  // An open context menu is modal like a sheet.
  if (!ctxEl.hidden) {
    // Only what is showing: a submenu's rows join while its row is hovered or on.
    const rows = [...ctxEl.querySelectorAll(".ctx-item")].filter((r) => r.offsetParent);
    const at = rows.findIndex((r) => r.classList.contains("on"));
    if (e.key === "Escape") {
      e.preventDefault();
      hideCtx();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const to = ((at < 0 ? (step > 0 ? -1 : 0) : at) + step + rows.length) % rows.length;
      rows.forEach((r, i) => r.classList.toggle("on", i === to));
      // Focused as well as lit, so a screen reader says which row it is on.
      rows[to].focus({ preventScroll: true });
    } else if (e.key === "Enter" && rows[at]) {
      e.preventDefault();
      rows[at].click();
    }
    return;
  }

  if (mod && key === "k") {
    e.preventDefault();
    return palOpen() ? closePalette() : openPalette();
  }
  if (mod && key === "n") {
    e.preventDefault();
    return openJack(null, group);
  }
  if (mod && key === ",") {
    e.preventDefault();
    return openSettings();
  }
  // A device beside the tab in front. Only over a tab: on the list there is nothing to
  // be beside.
  if (mod && key === "d") {
    e.preventDefault();
    if (activeId !== null && !sessions.get(activeId)?.bcast) openPalette("", true);
    return;
  }
  if (mod && key === "[") {
    e.preventDefault();
    return cycleSession(-1);
  }
  if (mod && key === "]") {
    e.preventDefault();
    return cycleSession(1);
  }
  if (mod && key === "f") {
    e.preventDefault();
    return toggleFind();
  }

  // Above the session guard on purpose: the palette is modal, so these keys were
  // never ssh's, and Escape must still close it while a tab is open.
  if (palOpen()) {
    const rows = palMatches();
    if (e.key === "Escape") {
      e.preventDefault();
      closePalette();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      palSel = (palSel + 1) % Math.max(1, rows.length);
      renderPalette();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      palSel = (palSel - 1 + rows.length) % Math.max(1, rows.length);
      renderPalette();
    } else if (e.key === "Enter" && rows[palSel]) {
      e.preventDefault();
      palPick(rows[palSel]);
    } else if (e.key === "Enter" && adhoc()) {
      e.preventDefault();
      const q = adhoc();
      closePalette();
      connect(q);
    }
    return;
  }

  // A live session owns the keyboard: only the window-level chords above and ⌘W
  // are intercepted; every other keystroke belongs to ssh.
  if (activeId !== null) {
    if (mod && key === "w") {
      e.preventDefault();
      closeSession(activeId);
    }
    return;
  }
  // A folder note is the one text box outside a sheet; its keystrokes are its own.
  if (e.target.closest("input, textarea")) {
    if (e.key === "Escape") e.target.blur();
    return;
  }

  // The menu key, or Shift+F10: the selected row's menu, which is otherwise only a
  // right-click away. Dispatched as one, so there is still a single menu handler.
  if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
    const row = treeEl.querySelector('[aria-selected="true"], [aria-current="true"]');
    if (!row) return;
    e.preventDefault();
    const r = row.getBoundingClientRect();
    row.dispatchEvent(
      new MouseEvent("contextmenu", {
        bubbles: true,
        cancelable: true,
        clientX: r.left + 24,
        clientY: r.bottom,
      }),
    );
    return;
  }

  if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
    e.preventDefault();
    move(1);
  } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
    e.preventDefault();
    move(-1);
  } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    stepTree(e.key === "ArrowLeft" ? -1 : 1);
  } else if (e.key === "Enter" && detailMode === "jack" && shown[sel]) {
    e.preventDefault();
    primary(shown[sel].name);
  } else if (e.key === "Escape") {
    // Two-stage: marks first, folder and selection second.
    if (marked.size || markedFolders.size) {
      marked.clear();
      unmarkFolders();
      paintRows();
    } else {
      group = homeGroup();
      sel = 0;
      selKey = null;
      detailMode = "group";
      render();
    }
  } else if (foldersMarked().length && (e.key === "Backspace" || e.key === "Delete")) {
    e.preventDefault();
    removeFolders(foldersMarked());
  } else if (detailMode === "jack" && shown[sel] && (e.key === "Backspace" || e.key === "Delete")) {
    e.preventDefault();
    const bulk = markedHere();
    if (bulk.length > 1) removeMarked(bulk);
    else removeJack(shown[sel]);
  } else if (mod && key === "a") {
    e.preventDefault();
    markAll();
  } else if (mod && key === "e") {
    e.preventDefault();
    invoke("open_config").catch(alertish);
  } else if (mod && key === "r") {
    e.preventDefault();
    load();
  } else if ((e.key === "?" && !mod) || (mod && key === "/")) {
    e.preventDefault();
    openSettings("keys");
  }
  // Just start typing: the palette opens carrying the keystroke.
  else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1) {
    e.preventDefault();
    openPalette(e.key);
  }
});

// ── load ───────────────────────────────────────────────────────────────────
// #app waits hidden until the first load() so it arrives with its contents. The
// intro class comes off once played, or every re-render would re-stagger the rows.
function reveal() {
  if (!appEl.hidden) return;
  appEl.hidden = false;
  document.body.classList.add("intro");
  setTimeout(() => document.body.classList.remove("intro"), 700);
}

async function load() {
  try {
    // In parallel: load() runs on every change to the list and sits in front of the first paint.
    // Only `jacks` is left uncaught; its failure is what the error branch is for.
    let noteRows, tun, paths, snip, listing;
    [prefs, sshKeys, colors, paths, tun, noteRows, snip, listing] = await Promise.all([
      invoke("settings").catch(() => ({})),
      sshKeys.length ? sshKeys : invoke("ssh_keys").catch(() => []),
      invoke("colors").catch(() => ({})),
      invoke("config_path").catch(() => ({ list: "", own: "" })),
      invoke("tunnels").catch(() => ({ live: [], ended: [] })),
      invoke("notes").catch(() => []),
      invoke("snippets").catch(() => ({ list: [], refused: [], stamps: {} })),
      invoke("jacks"),
    ]);
    ({ list: cfgPath, own: ownPath } = paths);
    ({ jacks: all, vaults } = listing);
    snips = snip.list;
    snipStamps = snip.stamps;
    // Said once: a snippet that could press a key is left out, and whoever wrote it
    // should hear that it was.
    const refused = snip.refused.join(", ");
    if (refused && refused !== snipsRefused) {
      alertish(`left out, because a snippet is one plain line: ${refused}`);
    }
    snipsRefused = refused;
    takeTunnels(tun);
    // By folder, and a folder is in one vault.
    const at = (n) => gkey({ path: n.path, vault: n.vault ?? undefined });
    notes = new Map(noteRows.map((n) => [at(n), n.note]));
    noteStamps = new Map(noteRows.map((n) => [at(n), n.stamp]));
    folderDefs = new Map(noteRows.map((n) => [at(n), n.defaults ?? {}]));
    loadErr = "";
    // Last session's open folders, on the first load only: a focus would re-open
    // what has been closed since. Nothing remembered means everything folded.
    if (!seeded) {
      expanded = new Set(recallList("expanded"));
      group = homeGroup();
      seeded = true;
    }
    // A shared list set or dropped since: a vault that no longer exists shows nothing.
    if (group?.vault && !vaults.two) group = null;
    applyTheme();
    applySidebar(prefs.sidebar);
    render();
    seePresence();
    refreshProbes();
    // Its reach is the list's urls, so a device added since can be filled without a
    // restart. Asking is also how a Bitwarden updated meanwhile gets noticed.
    if (webextRunning) invoke("webext_start").catch(alertish);
  } catch (e) {
    // A list already on screen stays: a share that is away is not an empty list.
    if (all.length) {
      if (String(e) !== loadErr) alertish(e);
      loadErr = String(e);
    } else {
      treeEl.innerHTML = "";
      listEl.hidden = false;
      wideEl.hidden = true;
      listEl.innerHTML = `<p class="empty">${esc(e)}</p>`;
    }
  }
  reveal();
}

// Someone else's save shows up as the file's contents hashing differently. Different,
// not newer: a sync client keeps the source machine's mtime, and clocks disagree. Its own
// timer, because `refreshProbes` sits out when probing is off or the window is behind.
// `polling` holds the next tick back while one hangs on a share that has gone away.
let polling = false;
async function pollList() {
  if (polling) return;
  polling = true;
  try {
    const { stamp, conflict } = await invoke("list_stamp");
    if (listStamp !== null && stamp !== listStamp) await load();
    listStamp = stamp;
    if (conflict && conflict !== lastConflict) {
      lastConflict = conflict;
      flash(
        `"${conflict}" sits beside the list. A sync client makes one when two people save at once.`,
        true,
        {
          label: "Show",
          run: () => invoke("reveal_list").catch(alertish),
        },
      );
    }
  } catch {
    /* the next load() says why */
  } finally {
    polling = false;
  }
}

// Who else is on what, read from beside the shared list. Quiet on failure, and
// nothing to ask without a shared list.
async function seePresence() {
  if (!vaults.two) {
    if (present.size) {
      present = new Map();
      render();
    }
    return;
  }
  tellPresence();
  try {
    const next = new Map();
    for (const p of await invoke("presence")) {
      for (const [n, mins] of p.names) {
        next.set(n, [...(next.get(n) ?? []), { who: p.who, mins }]);
      }
    }
    const said = JSON.stringify([...next]);
    if (said !== JSON.stringify([...present])) {
      present = next;
      render();
    }
  } catch {
    /* a share that is away has nobody on it */
  }
}

const PROBE_EVERY = 30_000;
// Throttled: focus and every load() ask for one, and a sweep opens a socket to every jack.
// Skipped in the background too, except for the first sweep, so a window that opens
// behind something else still gets its dots.
async function refreshProbes() {
  if (prefs.probe === false) return;
  if (lastProbe && !document.hasFocus()) return;
  if (Date.now() - lastProbe < PROBE_EVERY) return;
  lastProbe = Date.now();
  try {
    probes = new Map((await invoke("probe")).map((p) => [p.name, p]));
    render();
  } catch {
    /* a failed sweep just leaves the dots hollow */
  }
}

// ── sidebar width ──────────────────────────────────────────────────────────
const SIDE_DEFAULT = 248;

// Clamped here as well as in Rust: the config can be hand-edited.
const applySidebar = (px) =>
  document.documentElement.style.setProperty(
    "--side-w",
    `${Math.round(Math.min(480, Math.max(150, px || SIDE_DEFAULT)))}px`,
  );

// Write the width once a drag ends, not sixty times a second.
function keepSidebar() {
  const px = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--side-w"));
  if (px !== prefs.sidebar) {
    prefs = { ...prefs, sidebar: px };
    invoke("save_settings", { next: prefs }).catch(alertish);
  }
  // xterm sizes itself to its host, which just changed.
  dispatchEvent(new Event("resize"));
}

const grip = $("sidegrip");
// Double-click puts the divider back.
grip.addEventListener("dblclick", () => {
  applySidebar(SIDE_DEFAULT);
  keepSidebar();
});
grip.addEventListener("pointerdown", (e) => {
  // Or the drag selects the text either side of it.
  e.preventDefault();
  grip.setPointerCapture(e.pointerId);
  grip.classList.add("on");
  // Within reach of the default width the divider settles on it, ticking once as it does:
  // the width the layout is drawn for is easy to find again by feel.
  let settled = false;
  const onMove = (ev) => {
    const near = Math.abs(ev.clientX - SIDE_DEFAULT) < 8;
    if (near && !settled) tick();
    settled = near;
    applySidebar(near ? SIDE_DEFAULT : ev.clientX);
  };
  grip.addEventListener("pointermove", onMove);
  // Not pointerup: a drag crossing a web tab (an OS view above the page) loses the
  // pointer, and losing the capture is what happens either way.
  grip.addEventListener(
    "lostpointercapture",
    () => {
      grip.removeEventListener("pointermove", onMove);
      grip.classList.remove("on");
      keepSidebar();
    },
    { once: true },
  );
});

// ── update ─────────────────────────────────────────────────────────────────
// At launch and once a day, quiet unless there is something new. Asked hourly whether a
// day has passed: one long timer stands still while a laptop sleeps, and a check that
// failed gets its next try within the hour.
const UPDATE_EVERY = 24 * 60 * 60 * 1000;
let updateAsked = 0;
async function offerUpdate() {
  if (prefs.check_updates === false || Date.now() - updateAsked < UPDATE_EVERY) return;
  // `undefined` is the endpoint failing, `null` is it answering "nothing new".
  const offer = await invoke("update_check").catch(() => undefined);
  if (offer === undefined) return;
  updateAsked = Date.now();
  checkedNow();
  if (offer) takeUpdate(offer);
}

// The macOS menu's "Check for Updates…". The pill sits behind a sheet, so with
// settings open the answer goes beside its button instead.
listen("menu:check-update", () => checkUpdates(setWrap.hidden ? null : $("update-said"))).catch(
  () => {
    /* no capability, so the settings button is the only way in */
  },
);

// The macOS Help menu's "Keyboard Shortcuts".
listen("menu:shortcuts", () => openSettings("keys")).catch(() => {
  /* no capability, so ? is the only way in */
});

// The macOS Edit menu's "Fill Login with Bitwarden", the only way to a key while a
// device's page has the keyboard.
listen("menu:fill", fillFront).catch(() => {
  /* no capability, so the key on the tab is the only way in */
});

// Bitwarden asking for its window itself: a locked vault told to fill, a notice clicked.
listen("webext:popup", () => {
  if (modalOpen()) return;
  bitwardenKey(tabsEl.querySelector(`[data-bw="${activeId}"]`) ?? $("vault"), true);
}).catch(() => {
  /* no capability: it opens from its key */
});

// How many logins Bitwarden has for a tab's page, worn by its key.
listen("webext:badge", ({ payload: [id, text] }) => {
  const s = sessions.get(id);
  if (!s) return;
  s.logins = text;
  renderTabs();
}).catch(() => {
  /* no capability: the key fills all the same, without a count */
});

// Bitwarden for Mac updated while this ran, and was loaded again. A page already open
// still holds the old build's scripts until it loads again.
listen("webext:updated", ({ payload: v }) =>
  flash(`Bitwarden was updated to ${v}. A page already open fills once reloaded, from its tab.`),
).catch(() => {
  /* no capability: it still reloaded, only unannounced */
});

// A `patchbay://` link. Rust has already resolved it to a name in this config; the
// window opens it the way Enter would. See `takeLink` for one that arrived early.
listen("open:link", ({ payload: name }) => primary(name)).catch(() => {
  /* no capability, so a link only works on a cold start */
});

// Asked before anything that ends the app. What would end is named, each with how long it
// has been open: a count said nothing about the tunnel a database client is still using.
const KIND_SAID = { rdp: "remote desktop", vnc: "VNC" };
const COMES_BACK = {
  always: "They reopen next time, as new logins.",
  never: "They won't reopen next time.",
};
async function okToClose(verb) {
  const rows = [
    ...liveSessions().map((s) => [
      labelOf(s.name),
      `${KIND_SAID[s.kind] ?? s.via ?? "ssh"} · ${lasted(Date.now() - s.since)}`,
    ]),
    ...tunnels.map((t) => [
      labelOf(t.jack),
      t.local ? `tunnel on 127.0.0.1:${t.local}` : "tunnel, held open on the far end",
    ]),
  ];
  const note = COMES_BACK[prefs.reopen] ?? "You'll be offered them back next time.";
  return !rows.length || (await askFacts(`${verb} and close these?`, note, rows, verb));
}

// The close button and ⌘Q, held by Rust until the window answers. `quit` is `app.exit`, so
// tunnels are still closed on the way out.
listen("window:close", async () => {
  if (await okToClose("Quit")) invoke("quit");
}).catch(() => {
  /* no capability - and then the close is held with nobody to answer it */
});

// Last time's tabs, in order, for devices that still exist, and the forwards that were
// open. `prefs.reopen` says whether to ask first (the default, a pill that stays), just
// do it, or not. A desktop is asked for its password as it opens, which is why asking
// first is the default. On launch it ends back on the list, from the pill's Reopen on the
// first tab back: that click asked for them.
const REOPEN = {
  // A local shell is always a fresh one, so two of them come back as two.
  term: (t) => openSession(t.name, null, null, false, t.via, t.via === "local"),
  // Not waited for: the tab is there at once, and its page can be waiting on Bitwarden.
  web: (t) => void openWebSession(t.name),
  sftp: (t) => openFilesSession(t.name),
  rdp: (t) => openRdpSession(t.name),
  vnc: (t) => openVncSession(t.name),
  forward: async (t) => {
    await invoke("open_forwards", { name: t.name });
    forwarded.add(t.name);
  },
};
async function restoreTabs() {
  const back = lastTabs.filter(
    (t) => REOPEN[t.kind] && (t.via === "local" || all.some((j) => j.name === t.name)),
  );
  if (!back.length || prefs.reopen === "never") return;
  if (prefs.reopen === "always") return reopen(back);
  const tabs = back.filter((t) => t.kind !== "forward").length;
  const fwds = back.length - tabs;
  const said = [
    tabs && `${tabs} tab${tabs === 1 ? "" : "s"}`,
    fwds && `${fwds} forward${fwds === 1 ? "" : "s"}`,
  ].filter(Boolean);
  flash(`${said.join(" and ")} from last time`, false, {
    label: "Reopen",
    run: () => reopen(back, true).catch(alertish),
    stay: true,
  });
}

// One at a time, in the order they sat, so a split's panes rejoin the first of them.
// ponytail: a split comes back at even shares, not the sizes it was dragged to.
async function reopen(back, land = false) {
  const anchors = new Map();
  let first = null;
  for (const t of back) {
    const had = new Set(sessions.keys());
    try {
      await REOPEN[t.kind](t);
    } catch (e) {
      alertish(e);
      continue;
    }
    const id = [...sessions.keys()].find((k) => !had.has(k));
    if (id === undefined) continue;
    first ??= id;
    if (t.split == null) continue;
    if (anchors.has(t.split)) joinSplit(anchors.get(t.split), id, t.dir);
    else anchors.set(t.split, id);
  }
  await refreshTunnels();
  activeId = land ? first : null;
  showTab();
  render();
}

async function takeLink() {
  const name = await invoke("take_link").catch(() => null);
  if (name) primary(name);
}

// Offer to sweep what a previous install left in `~/.ssh` while the setting is off.
async function offerSshCleanup() {
  const left = await invoke("ssh_leftovers").catch(() => null);
  if (!left) return;
  showSshLeftover(left);
}

// A press holds off `render()`; see `pressing` in core.js. Captured at the document,
// so it covers every button and row rather than the pane one of them sits in.
document.addEventListener("pointerdown", () => (pressing = true), true);
const releasePress = () => {
  pressing = false;
  if (!missedRender) return;
  // After the click, not before it: pointerup comes first, so rendering here would
  // take the button away just as late to fire one.
  setTimeout(() => {
    missedRender = false;
    render();
  }, 0);
};
document.addEventListener("pointerup", releasePress, true);
document.addEventListener("pointercancel", releasePress, true);
// A release outside the window sends no pointerup, and a stuck press stops every
// render there is.
window.addEventListener("blur", releasePress);

// `openWebSession` waits for this: a web tab built without the controller never gets
// one, because WebKit reads it when the view is created. Nothing else does, so a slow
// Bitwarden doesn't hold up the shells and links beside it.
async function startWebext() {
  if (!prefs.webext) return;
  const p = await invoke("webext_start").catch(alertish);
  webextRunning = !!p?.loaded;
  renderTabs();
}

// Errands run behind the first paint.
const listed = load();
webextTried = listed.then(startWebext);
listed.then(restoreTabs).then(takeLink).then(offerUpdate).then(offerSshCleanup);
setInterval(refreshProbes, PROBE_EVERY);
setInterval(pollList, PROBE_EVERY);
setInterval(offerUpdate, 60 * 60 * 1000);
setInterval(seePresence, PROBE_EVERY);
// The config is hand-edited, so look on focus. Only a list that hashes differently is
// reloaded: a full load() reads the shared list three times, slow on a share.
window.addEventListener("focus", () => {
  pollList();
  refreshProbes();
  seePresence();
  refreshTunnels();
});
// Following the system, any of these is only a nudge: set_theme asks the OS itself. Tao's
// event alone missed flips (it compares against the stale appearance it read last), so the
// media query and a refocus nudge too. Never read matchMedia's answer: with a theme pinned,
// our own `color-scheme` fixes what `prefers-color-scheme` reports.
const followSystem = () => {
  if (prefs.theme !== "light" && prefs.theme !== "dark") applyTheme();
};
listen("tauri://theme-changed", followSystem).catch(() => {
  /* no capability: the media query and focus still nudge */
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", followSystem);
window.addEventListener("focus", followSystem);

// ── tooltips ───────────────────────────────────────────────────────────────
// One element at body level, so no overflow:hidden ancestor clips it.
const tipEl = $("tip");
let tipTimer = null;
let tipFor = null;

function hideTip() {
  clearTimeout(tipTimer);
  tipFor = null;
  tipEl.classList.remove("on");
}

document.addEventListener("mouseover", (e) => {
  const el = e.target.closest("[data-tip]");
  if (!el || !el.dataset.tip) return hideTip();
  // Icon to padding is another `mouseover` for the same control, not a new tooltip.
  if (el === tipFor) return;
  clearTimeout(tipTimer);
  // Once one is up, the next follows the pointer straight away.
  const wait = tipEl.classList.contains("on") ? 0 : 150;
  tipFor = el;
  tipTimer = setTimeout(() => {
    tipEl.textContent = el.dataset.tip;
    const t = el.getBoundingClientRect();
    const r = tipEl.getBoundingClientRect();
    const gap = 7;
    // Above unless there is no room, never past a window edge. `tipAt` is for the few
    // controls hard against an edge.
    const below = t.top - r.height - gap < 4;
    const at = el.dataset.tipAt;
    let left =
      at === "left"
        ? t.left
        : at === "right"
          ? t.right - r.width
          : t.left + (t.width - r.width) / 2;
    left = Math.max(6, Math.min(left, innerWidth - r.width - 6));
    const top = below ? t.bottom + gap : t.top - r.height - gap;

    // A web tab is an OS view above the page: a tooltip landing on it is not drawn.
    // Flip to the other side if clear, otherwise skip it.
    const web = webViewRect();
    const hits = (y) =>
      web &&
      t.left < web.right &&
      t.left + r.width > web.left &&
      y < web.bottom &&
      y + r.height > web.top;
    let y = top;
    if (hits(y)) {
      const flipped = below ? t.top - r.height - gap : t.bottom + gap;
      if (hits(flipped) || flipped < 4) return hideTip();
      y = flipped;
    }
    // Placed before it is shown, or it paints one frame where the last one was.
    tipEl.style.left = `${Math.round(left)}px`;
    tipEl.style.top = `${Math.round(y)}px`;
    tipEl.classList.add("on");
  }, wait);
});
// Only when the pointer leaves the control: `mouseout` also fires from icon to padding.
document.addEventListener("mouseout", (e) => {
  const el = e.target.closest("[data-tip]");
  if (el && !el.contains(e.relatedTarget)) hideTip();
});
document.addEventListener("mousedown", hideTip);
addEventListener("blur", hideTip);

// Every icon-only control named as it appears or its tooltip changes; see `nameIcons`.
// Watched area by area rather than the whole body: xterm draws with DOM rows, and a
// terminal in #terms rewrites them every frame it has output.
nameIcons(document.body);
const iconNamer = new MutationObserver((records) => {
  for (const r of records) {
    if (r.type === "attributes") nameIcons(r.target);
    else for (const n of r.addedNodes) if (n.nodeType === 1) nameIcons(n);
  }
});
for (const el of [
  $("side"),
  document.querySelector("#mid > .tabs"),
  $("browse"),
  $("detail"),
  ctxEl,
  sheetWrap,
  setWrap,
  askWrap,
  impWrap,
  paletteEl,
  $("notices"),
]) {
  iconNamer.observe(el, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["data-tip"],
  });
}
