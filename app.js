/* Courtside Edge: reads data.json written by the ranker and shows the board, lineups and results. */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pct = (x, d = 0) => x == null ? "—" : (x * 100).toFixed(d) + "%";
  const signed = (x, d = 2) => (x >= 0 ? "+" : "") + x.toFixed(d);
  const SIDE_LABEL = { Over: "More", Under: "Less" };
  const ICON_UP = '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>';
  const ICON_DOWN = '<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
  const ICON_X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  const ICON_I = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>';

  const state = {
    data: null, view: "board", stat: null, game: "all", q: "",
    slip: new Map(JSON.parse(localStorage.getItem("ce-slip2") || "[]")), // "player|market" -> "Over" | "Under"
  };

  /* ---------- data ---------- */
  async function load(showToast) {
    const btn = $("#reload");
    btn.classList.add("spin");
    try {
      const r = await fetch("data.json?t=" + Date.now(), { cache: "no-store" });
      if (!r.ok) throw new Error(r.status);
      const data = await r.json();
      const fresh = !state.data || state.data.generated !== data.generated;
      state.data = data;
      // drop slip picks that are no longer on the board
      const ids = new Set(data.picks.filter(p => !started(p)).map(p => p.id));
      for (const id of [...state.slip.keys()]) if (!ids.has(id)) state.slip.delete(id);
      if (!state.stat) state.stat = data.picks.some(p => "AB".includes(p.grade)) ? "best" : "all";
      render();
      if (showToast) toast(fresh ? "Updated" : "Already up to date");
    } catch (e) {
      if (!state.data) $("#board-empty").hidden = false, $("#board-empty").textContent = "No data yet. It appears after the first ranking run.";
      if (showToast) toast("Couldn't load new data");
    } finally {
      btn.classList.remove("spin");
    }
  }

  const pickById = id => state.data.picks.find(p => p.id === id);
  const started = p => !p.commence || new Date(p.commence) <= new Date();
  const pSide = (p, side) => side === "Over" ? p.p_over : 1 - p.p_over;
  const time = iso => iso ? new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";

  function teamColor(team) {
    let h = 0;
    for (const c of team || "") h = (h * 31 + c.charCodeAt(0)) % 360;
    return `linear-gradient(145deg, hsl(${h} 55% 42%), hsl(${(h + 40) % 360} 60% 26%))`;
  }
  const initials = n => n.split(" ").filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase();
  const avatar = p => `<div class="avatar" style="background:${teamColor(p.team)}">${esc(initials(p.player))}</div>`;

  function gameLabel(eventId) {
    const teams = [...new Set(state.data.picks.filter(p => p.event_id === eventId).flatMap(p => [p.team, p.opp]))];
    return teams.slice(0, 2).join(" v ");
  }

  /* ---------- board ---------- */
  function renderChips() {
    const d = state.data;
    const stats = [...new Set(d.picks.map(p => p.stat))];
    const chips = [["best", "Best picks"], ["all", "All"], ...((d.alts || []).length ? [["alt", "Goblins & Demons"]] : []),
      ...stats.map(s => [s, s])];
    $("#stat-chips").innerHTML = chips.map(([k, l]) =>
      `<button class="chip ${state.stat === k ? "active" : ""}" data-stat="${esc(k)}">${esc(l)}</button>`).join("");
    const events = [...new Map(d.picks.filter(p => !started(p)).map(p => [p.event_id, p.commence])).entries()]
      .sort((a, b) => (a[1] || "").localeCompare(b[1] || ""));
    $("#game-chips").innerHTML = `<button class="chip ${state.game === "all" ? "active" : ""}" data-game="all">All games</button>` +
      events.map(([id, c]) => `<button class="chip ${state.game === id ? "active" : ""}" data-game="${id}">${esc(gameLabel(id))} · ${time(c)}</button>`).join("");
  }

  function visiblePicks() {
    const q = state.q.trim().toLowerCase();
    return state.data.picks.filter(p => !started(p) &&
      (state.stat === "all" || (state.stat === "best" ? "AB".includes(p.grade) : p.stat === state.stat)) &&
      (state.game === "all" || p.event_id === state.game) &&
      (!q || p.player.toLowerCase().includes(q) || p.team.toLowerCase().includes(q)));
  }

  function cardHTML(p) {
    const sel = state.slip.get(p.id);
    const pRec = p.p_final;
    return `<article class="card ${sel ? "sel" : ""}" data-id="${esc(p.id)}">
      <span class="g g${p.grade} grade">${p.grade}</span>
      <button class="info" data-info="${esc(p.id)}" aria-label="Details">${ICON_I}</button>
      ${avatar(p)}
      <div class="pname">${esc(p.player)}</div>
      <div class="pmeta">${esc(p.team)} v ${esc(p.opp)} · ${time(p.commence)}</div>
      <div class="linebox"><span class="num">${p.line}</span><span class="stat">${esc(p.stat)}</span></div>
      <div class="edge-row">Proj <b>${p.proj}</b> · ${SIDE_LABEL[p.side]} hits <b>${pct(pRec)}</b></div>
      ${p.check ? `<div class="news-tag ${p.check.lean}">${p.check.lean === "books" ? "News explains gap" : "Gap unexplained"}</div>` : ""}
      <div class="ml">
        <button class="less ${sel === "Under" ? "on" : ""} ${p.side === "Under" && "AB".includes(p.grade) ? "rec" : ""}" data-pick="${esc(p.id)}" data-side="Under">${ICON_DOWN}Less</button>
        <button class="more ${sel === "Over" ? "on" : ""} ${p.side === "Over" && "AB".includes(p.grade) ? "rec" : ""}" data-pick="${esc(p.id)}" data-side="Over">${ICON_UP}More</button>
      </div>
    </article>`;
  }

  function visibleAlts() {
    const q = state.q.trim().toLowerCase();
    return (state.data.alts || []).filter(a => !started(a) &&
      (state.game === "all" || a.event_id === state.game) &&
      (!q || a.player.toLowerCase().includes(q) || a.team.toLowerCase().includes(q)));
  }

  /* Goblin/demon card: no payout in the data, so it shows the payout it needs instead. */
  function altCardHTML(a) {
    const gob = a.kind === "goblin";
    return `<article class="card alt">
      <span class="g ${gob ? "gGob" : "gDem"} grade">${gob ? "Goblin" : "Demon"}</span>
      ${avatar(a)}
      <div class="pname">${esc(a.player)}</div>
      <div class="pmeta">${esc(a.team)} v ${esc(a.opp)} · ${time(a.commence)}</div>
      <div class="linebox"><span class="num">${a.line}</span><span class="stat">${esc(a.stat)}</span></div>
      <div class="std">Standard line ${a.std_line}</div>
      <div class="edge-row">Proj <b>${a.proj}</b> · More hits <b>${pct(a.p_final)}</b>${a.p_market == null ? "" : ` · books ${pct(a.p_market)}`}</div>
      <div class="need">Worth it if a 2-pick pays <b>${a.need.toFixed(2)}x</b> or more</div>
      ${a.notes ? `<div class="anote">${esc(a.notes)}</div>` : ""}
    </article>`;
  }

  function renderMoves() {
    const m = state.data.moves || [];
    const el = $("#moves");
    el.hidden = !m.length;
    if (m.length) el.innerHTML = `<b>Since the last update</b>${m.slice(0, 8).map(x => `<div>${esc(x)}</div>`).join("")}` +
      (m.length > 8 ? `<div class="muted">and ${m.length - 8} more</div>` : "");
  }

  function renderBoard() {
    renderMoves();
    const note = $("#alt-note");
    note.hidden = state.stat !== "alt";
    if (state.stat === "alt") {
      note.innerHTML = `<b>Goblins & Demons</b><div>PrizePicks doesn't share their payouts, so each card shows the lowest 2-pick payout that makes it worth playing, paired with a standard pick at break-even. If your app shows that payout or more, it's a good pick.</div>`;
      const alts = visibleAlts();
      $("#board").innerHTML = alts.map(altCardHTML).join("");
      const empty = $("#board-empty");
      empty.hidden = alts.length > 0;
      if (!alts.length) empty.textContent = "No goblins or demons for upcoming games. They're pulled once a day at the main run.";
      return;
    }
    const picks = visiblePicks();
    $("#board").innerHTML = picks.map(cardHTML).join("");
    const empty = $("#board-empty");
    empty.hidden = picks.length > 0;
    if (!picks.length) empty.textContent = state.data.picks.every(started)
      ? "All of today's games have started. Check Results tomorrow morning." : state.stat === "best"
      ? "No A or B picks right now. Try All to see every line." : "No picks match.";
  }

  /* ---------- slip ---------- */
  function togglePick(id, side) {
    const p = pickById(id);
    if (state.slip.get(id) === side) state.slip.delete(id);
    else {
      for (const [oid] of state.slip) if (oid !== id && pickById(oid).player === p.player) {
        toast("One pick per player"); return;
      }
      if (started(p)) { toast("That game has started"); return; }
      if (!state.slip.has(id) && state.slip.size >= 6) { toast("Lineups max out at 6 picks"); return; }
      state.slip.set(id, side);
    }
    saveSlip(); renderBoard(); renderSlip();
  }
  const saveSlip = () => localStorage.setItem("ce-slip2", JSON.stringify([...state.slip]));

  /* Correlation of two picks' stats (same game only), from the ranker's box-score measurements. */
  function rhoOf(a, b) {
    const c = state.data.corr || {};
    return c[a + "||" + b] ?? c[b + "||" + a] ?? 0;
  }

  /* Chance every leg hits. Same-game legs: Gaussian copula by simulation; other games multiply. */
  function jointHit(entries) {
    const groups = {};
    for (const [id, side] of entries) (groups[pickById(id).event_id] ||= []).push([id, side]);
    let total = 1;
    for (const g of Object.values(groups)) {
      const ps = g.map(([id, side]) => pSide(pickById(id), side));
      if (g.length === 1) { total *= ps[0]; continue; }
      const k = g.length, C = [...Array(k)].map((_, i) => [...Array(k)].map((_, j) => i === j ? 1 :
        (g[i][1] === g[j][1] ? 1 : -1) * rhoOf(g[i][0], g[j][0])));
      const L = cholesky(C);
      if (!L) { total *= ps.reduce((a, b) => a * b, 1); continue; }
      const th = ps.map(invNorm);
      let seed = 12345, hits = 0; const N = 20000;
      const rand = () => { // mulberry32: exact 32-bit math, same draws every time
        seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const gauss = () => { let u = 0, v = 0; while (!u) u = rand(); while (!v) v = rand();
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
      for (let s = 0; s < N; s++) {
        const z = [...Array(k)].map(gauss);
        let ok = true;
        for (let i = 0; i < k && ok; i++) {
          let x = 0; for (let j = 0; j <= i; j++) x += L[i][j] * z[j];
          ok = x <= th[i];
        }
        hits += ok;
      }
      total *= hits / N;
    }
    return total;
  }
  function cholesky(A) {
    const n = A.length, L = [...Array(n)].map(() => Array(n).fill(0));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (s <= 1e-9) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    return L;
  }
  function invNorm(p) { // Acklam's approximation
    const a = [-39.6968302866538, 220.946098424521, -275.928510446969, 138.357751867269, -30.6647980661472, 2.50662827745924],
      b = [-54.4760987982241, 161.585836858041, -155.698979859887, 66.8013118877197, -13.2806815528857],
      c = [-0.00778489400243029, -0.322396458041136, -2.40075827716184, -2.54973253934373, 4.37466414146497, 2.93816398269878],
      d = [0.00778469570904146, 0.32246712907004, 2.445134137143, 3.75440866190742];
    const q = p < 0.02425 ? Math.sqrt(-2 * Math.log(p)) : p > 1 - 0.02425 ? Math.sqrt(-2 * Math.log(1 - p)) : null;
    if (q === null) { const r = (p - 0.5) ** 2, t = p - 0.5;
      return (((((a[0]*r+a[1])*r+a[2])*r+a[3])*r+a[4])*r+a[5])*t / (((((b[0]*r+b[1])*r+b[2])*r+b[3])*r+b[4])*r+1); }
    const x = (((((c[0]*q+c[1])*q+c[2])*q+c[3])*q+c[4])*q+c[5]) / ((((d[0]*q+d[1])*q+d[2])*q+d[3])*q+1);
    return p < 0.5 ? x : -x;
  }

  function slipStats(entries) {
    const n = entries.length, pay = state.data.payouts[n] || null;
    const hit = jointHit(entries);
    const games = entries.map(([id]) => pickById(id).event_id);
    const sameGame = new Set(games).size < games.length;
    return { n, pay, hit, ev: pay ? pay * hit - 1 : null, sameGame };
  }

  function renderSlip() {
    const entries = [...state.slip];
    const bar = $("#slipbar");
    bar.hidden = !entries.length;
    if (!entries.length) { closeSheet("#sheet"); return; }
    const s = slipStats(entries);
    $("#slip-count").textContent = s.n;
    $("#slip-text").textContent = s.pay ? `${s.n}-pick · ${s.pay}x · hits ${pct(s.hit, 1)}` : "Add 1 more pick";
    $("#slip-legs").innerHTML = entries.map(([id, side]) => {
      const p = pickById(id);
      return `<div class="leg">${avatar(p)}<div class="txt"><div class="t1">${esc(p.player)}</div>
        <div class="t2"><span class="side-tag ${SIDE_LABEL[side]}">${SIDE_LABEL[side]}</span> ${p.line} ${esc(p.stat)} · ${pct(pSide(p, side))}</div></div>
        <button class="x" data-remove="${esc(id)}" aria-label="Remove">${ICON_X}</button></div>`;
    }).join("");
    const warns = [];
    if (s.n < 2) warns.push("Power Plays need at least 2 picks.");
    if (s.sameGame) warns.push("Picks from the same game: the payout may be reduced. Check it in your app.");
    for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
      const [a, sa] = entries[i], [b, sb] = entries[j];
      const r = (sa === sb ? 1 : -1) * rhoOf(a, b);
      const na = pickById(a).player.split(" ").pop(), nb = pickById(b).player.split(" ").pop();
      if (r <= -0.08) warns.push(`${na} and ${nb} tend to work against each other (${r.toFixed(2)}): one hitting makes the other less likely.`);
      else if (r >= 0.08) warns.push(`${na} and ${nb} tend to hit together (+${r.toFixed(2)}): the hit chance above accounts for it.`);
    }
    const against = entries.filter(([id, side]) => pickById(id).side !== side).length;
    if (against) warns.push(`${against} pick${against > 1 ? "s go" : " goes"} against the model's side.`);
    $("#slip-summary").innerHTML = `
      <div class="kpi"><div class="v">${s.pay ? s.pay + "x" : "—"}</div><div class="l">Power payout</div></div>
      <div class="kpi"><div class="v">${pct(s.hit, 1)}</div><div class="l">All hit</div></div>
      <div class="kpi"><div class="v ${s.ev == null ? "" : s.ev >= 0 ? "pos" : "neg"}">${s.ev == null ? "—" : signed(s.ev * 100, 0) + "%"}</div><div class="l">Expected value</div></div>
      ${warns.map(w => `<div class="warn">${esc(w)}</div>`).join("")}`;
  }

  function openSheet(sel) {
    const scrim = sel === "#sheet" ? "#scrim" : "#detail-scrim";
    $(scrim).hidden = false; $(sel).classList.add("open"); $(sel).setAttribute("aria-hidden", "false");
  }
  function closeSheet(sel) {
    const scrim = sel === "#sheet" ? "#scrim" : "#detail-scrim";
    $(scrim).hidden = true; $(sel).classList.remove("open"); $(sel).setAttribute("aria-hidden", "true");
  }

  /* ---------- detail ---------- */
  function showDetail(id) {
    const p = pickById(id);
    const bar = (label, v) => `<div class="bar"><div class="lab"><span>${label}</span><b>${pct(v, 1)}</b></div>
      <div class="track"><div class="fill" style="width:${v == null ? 0 : v * 100}%"></div></div></div>`;
    const notes = (p.notes || "").split("; ").filter(Boolean).filter(n => !/news check/.test(n));
    const c = p.check;
    const checkHTML = c ? `<div class="panel newscheck"><h4>News check <span class="pill ${c.lean === "books" ? "good" : ""}">${c.lean === "books" ? "Using books only" : "Nothing found"}</span></h4>
      <div class="muted small">${esc(c.gap)}. ${c.lean === "books"
        ? "These likely explain why the books moved, so the pick is graded on the books' number (B at best)."
        : "No news or role change found. The books may know something the data doesn't, so this pick stays flagged."}</div>
      ${c.reasons.length ? `<ul class="notes">${c.reasons.map(r => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
      ${c.headlines.length ? `<div class="heads">${c.headlines.map(h => `<a href="${esc(h.url || "#")}" target="_blank" rel="noopener">${esc(h.title)}<span>${new Date(h.published).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })} · ESPN</span></a>`).join("")}</div>` : ""}
    </div>` : "";
    $("#detail").innerHTML = `<div class="grabber"></div>
      <div class="detail-top">${avatar(p)}<div><div class="pname">${esc(p.player)}</div>
        <div class="pmeta">${esc(p.team)} v ${esc(p.opp)} · ${time(p.commence)}</div></div>
        <span class="g g${p.grade}" style="margin-left:auto">${p.grade}</span></div>
      <div class="panel"><h4>${SIDE_LABEL[p.side]} ${p.line} ${esc(p.stat)} <span class="pill">Proj ${p.proj}</span></h4>
        <div class="bars">${bar("Final chance", p.p_final)}${bar("Model", p.p_model)}${bar("Sportsbooks (no vig)", p.p_market)}</div>
        <div class="muted small">Edge vs 2-pick break-even: <b class="${p.edge >= 0 ? "pos" : "neg"}">${signed(p.edge * 100, 1)} pts</b></div>
      </div>
      ${checkHTML}
      ${notes.length ? `<ul class="notes">${notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
      <div class="row-btns"><button class="primary" data-pick="${esc(p.id)}" data-side="${p.side}">Add ${SIDE_LABEL[p.side]} to lineup</button></div>`;
    openSheet("#detail");
  }

  /* ---------- lineups ---------- */
  function renderLineups() {
    const d = state.data;
    $("#combos").innerHTML = d.combos.length ? d.combos.map(c => `
      <div class="panel"><h4>${c.size}-pick Power Play <span class="pill">${c.payout}x</span></h4>
        <div class="combo-meta"><span>All hit <b>${pct(c.p_all, 1)}</b></span>
          <span>EV <b class="${c.ev >= 0 ? "pos" : "neg"}">${signed(c.ev * 100, 0)}%</b></span>
          ${c.same_game ? '<span style="color:#ffd166">Same-game picks: payout may be lower</span>' : ""}
          ${c.legs.some(id => { const p = pickById(id); return !p || started(p); }) ? '<span class="pill">Locked: games started</span>' : ""}</div>
        <div class="legs">${c.legs.map(id => { const p = pickById(id); return p ? `<div class="leg">${avatar(p)}<div class="txt">
          <div class="t1">${esc(p.player)}</div><div class="t2"><span class="side-tag ${SIDE_LABEL[p.side]}">${SIDE_LABEL[p.side]}</span>
          ${p.line} ${esc(p.stat)} · ${pct(p.p_final)}</div></div></div>` : ""; }).join("")}</div>
        ${c.legs.some(id => { const p = pickById(id); return !p || started(p); }) ? "" : `<div class="row-btns"><button class="primary ghost" data-load="${c.size}">Load into my lineup</button></div>`}
      </div>`).join("") : `<div class="empty">No suggested Power Plays today: not enough A or B picks.</div>`;
  }

  /* ---------- results ---------- */
  function lineMovesHTML(m) {
    if (!m) return "";
    return `<div class="panel"><h4>Did the books move our way? <span class="pill ${m.avg > 0 ? "good" : m.avg < 0 ? "bad" : ""}">${signed(m.avg * 100, 1)} pts avg</span></h4>
      <div class="muted small">Checked about 30 minutes before tip for ${m.n} A/B picks: books moved toward the pick ${m.toward} times, against it ${m.against} times.
      Moving our way on average is the earliest sign the edge is real, well before win rates are reliable.</div></div>`;
  }

  function calibrationHTML(c) {
    if (!c || !c.buckets.length) return "";
    const b = c.brier;
    let verdict = "";
    if (b && b.n >= 300) {
      verdict = b.final < b.books ? `<b class="pos">The model is adding value over the books alone.</b>`
        : `<b class="neg">The books alone are more accurate. Raise market_weight in config.yaml.</b>`;
    } else if (b) verdict = `Too early to judge: ${b.n} of ~300 graded picks needed.`;
    return `<div class="panel"><h4>Is it honest? <span class="pill">${c.buckets.reduce((a, x) => a + x.n, 0)} picks</span></h4>
      <table class="table"><tr><th>Said</th><th class="n">Picks</th><th class="n">Predicted</th><th class="n">Actually hit</th></tr>
      ${c.buckets.map(x => `<tr><td>${esc(x.range)}</td><td class="n">${x.n}</td><td class="n">${pct(x.pred, 1)}</td>
        <td class="n ${Math.abs(x.actual - x.pred) <= 0.03 ? "pos" : ""}">${pct(x.actual, 1)}</td></tr>`).join("")}</table>
      ${b ? `<div class="muted small" style="margin-top:8px">Error score (lower is better): blend ${b.final.toFixed(3)} · model ${b.model.toFixed(3)} · books ${b.books.toFixed(3)}<br>${verdict}</div>` : ""}
    </div>`;
  }

  function altRecordHTML(rows) {
    if (!rows || !rows.length) return `<div class="panel"><h4>Goblins & Demons</h4><div class="muted small">Graded the morning after games, once they've been pulled.</div></div>`;
    const tot = k => rows.filter(r => r.kind === k).reduce((a, r) => ({ n: a.n + r.n, hit: a.hit + r.actual * r.n, pred: a.pred + r.pred * r.n }), { n: 0, hit: 0, pred: 0 });
    const sum = ["goblin", "demon"].map(k => [k, tot(k)]).filter(([, t]) => t.n)
      .map(([k, t]) => `${k === "goblin" ? "Goblins" : "Demons"}: hit ${pct(t.hit / t.n, 1)} vs predicted ${pct(t.pred / t.n, 1)} (${t.n})`).join(" · ");
    return `<div class="panel"><h4>Goblins & Demons <span class="pill">${rows.reduce((a, r) => a + r.n, 0)} graded</span></h4>
      <table class="table"><tr><th>Type</th><th>Said</th><th class="n">Picks</th><th class="n">Predicted</th><th class="n">Actually hit</th></tr>
      ${rows.map(r => `<tr><td><span class="g ${r.kind === "goblin" ? "gGob" : "gDem"}">${r.kind === "goblin" ? "G" : "D"}</span></td><td>${esc(r.range)}</td><td class="n">${r.n}</td>
        <td class="n">${pct(r.pred, 1)}</td><td class="n ${Math.abs(r.actual - r.pred) <= 0.05 ? "pos" : ""}">${pct(r.actual, 1)}</td></tr>`).join("")}</table>
      <div class="muted small" style="margin-top:8px">${sum}. If actual hit rates stay close to predicted, the "worth it at" payouts can be trusted.</div></div>`;
  }

  function renderResults() {
    const d = state.data, rc = d.record.combos, rp = d.record.picks;
    const tot = rc.reduce((a, r) => a + r.profit, 0), n = rc.reduce((a, r) => a + r.n, 0), w = rc.reduce((a, r) => a + r.won, 0);
    const mark = { 1: "✅", 0: "❌", "-1": "↺" };
    const recent = d.recent && d.recent.combos.length ? `<div class="panel"><h4>Last settled night <span class="pill">${esc(d.recent.day)}</span></h4>
      <div class="stack">${d.recent.combos.map(c => `<div>
        <div class="combo-meta"><b>${c.size}-pick</b><span class="${c.won === 1 ? "pos" : c.won === 0 ? "neg" : ""}">${c.won === 1 ? "WON " + signed(c.profit) : c.won === 0 ? "LOST −1.00" : "REFUND"}</span></div>
        ${c.legs.map(l => `<div class="small">${mark[l.hit] ?? "…"} ${esc(l.player)}: ${SIDE_LABEL[l.side]} ${l.line} ${esc((d.picks.find(p => p.market === l.market) || {}).stat || l.market.replace("player_", ""))}
          <span class="muted">(got ${l.result ?? "—"})</span></div>`).join("")}</div>`).join("")}</div></div>` : "";
    $("#results").innerHTML = `
      <div class="panel"><h4>Suggested Power Plays <span class="pill ${tot >= 0 ? "good" : "bad"}">${n ? signed(tot) + " units" : "no results yet"}</span></h4>
        ${rc.length ? `<table class="table"><tr><th>Size</th><th>Entries</th><th>Won</th><th class="n">Profit</th><th class="n">Expected</th></tr>
        ${rc.map(r => `<tr><td>${r.size}-pick</td><td>${r.n}</td><td>${r.won}</td><td class="n ${r.profit >= 0 ? "pos" : "neg"}">${signed(r.profit)}</td><td class="n">${signed(r.expected)}</td></tr>`).join("")}</table>
        <div class="muted small" style="margin-top:8px">${w} of ${n} won · profit as if $1 on each suggested entry</div>`
        : `<div class="muted small">Entries settle the morning after games.</div>`}</div>
      ${recent}
      ${calibrationHTML(d.record.calibration)}
      ${lineMovesHTML(d.record.line_moves)}
      ${altRecordHTML(d.record.alts)}
      <div class="panel"><h4>Pick accuracy by grade</h4>
        ${rp.length ? `<div class="bars">${rp.map(r => `<div class="bar"><div class="lab"><span><span class="g g${r.grade}">${r.grade}</span> ${r.n} picks</span>
          <span>hit <b>${pct(r.hits / r.n, 1)}</b> <span class="muted">· expected ${pct(r.expected / r.n, 1)}</span></span></div>
          <div class="track"><div class="fill" style="width:${r.hits / r.n * 100}%"></div></div></div>`).join("")}</div>`
        : `<div class="muted small">Picks are graded the morning after games.</div>`}</div>`;
  }

  /* ---------- more ---------- */
  function renderMore() {
    const d = state.data, desk = !!(window.pywebview && window.pywebview.api);
    const gen = new Date(d.generated);
    $("#more").innerHTML = `
      <div class="panel"><h4>Data</h4>
        <div class="kv"><span>Slate</span><b>${esc(d.game_date)}</b></div>
        <div class="kv"><span>Last ranking run</span><b>${gen.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · ${esc({ tipoff: "Tip-off run", morning: "Morning run", "re-ranked": "Re-ranked" }[d.mode] || d.mode)}</b></div>
        <div class="kv"><span>Lines scored</span><b>${d.picks.length}</b></div>
        <div class="kv"><span>Odds API credits left</span><b>${d.credits_left ?? "?"}</b></div>
        ${desk ? `<div class="row-btns">
          <button class="primary ghost" data-action="rescore">Re-rank with latest news (free)</button>
          <button class="primary" data-action="pull" data-label="Pull fresh lines now (~9 credits per game)">Pull fresh lines now (~9 credits per game)</button></div>` : ""}
      </div>
      <div class="panel"><h4>Tuning</h4>${d.tuning && d.tuning.n
        ? `<div class="kv"><span>Books weight</span><b>${d.tuning.market_weight}</b></div>
           <div class="kv"><span>Model confidence</span><b>${d.tuning.model_shrink}</b></div>
           <div class="muted small">Re-fitted ${esc(d.tuning.date)} from ${d.tuning.n} graded picks.</div>`
        : `<div class="muted small">Using the starting settings (60% books). It re-fits itself every morning once 300 picks with a sportsbook line are graded.</div>`}</div>
      <div class="panel"><h4>Power Play payouts</h4>
        ${Object.entries(d.payouts).map(([n, x]) => `<div class="kv"><span>${n} picks</span><b>${x}x</b></div>`).join("")}
        <div class="muted small" style="margin-top:6px">Goblins, demons and same-game lineups can pay less.</div></div>
      <div class="panel"><h4>How grades work</h4><div class="small muted">
        <b class="pos">A</b>: sportsbooks agree and the chance is 3+ points over the 2-pick break-even (57.7%).
        <b style="color:var(--gB)">B</b>: small edge with sportsbooks on the same side.
        <b>C</b>: only clears break-even for bigger entries, or there's no sportsbook line.
        <b class="neg">D</b>: below break-even.</div></div>
      <p class="muted tiny">Courtside Edge only ranks picks. You place every entry yourself. No model guarantees wins.</p>`;
  }

  /* ---------- shell ---------- */
  function render() {
    const d = state.data;
    const gen = new Date(d.generated);
    const hours = (Date.now() - gen) / 36e5;
    $("#updated").classList.toggle("stale", hours > 20);
    $("#updated").textContent = (hours > 20 ? `⚠ Not updated for ${Math.round(hours)}h · ` : "") + `${new Date(d.game_date + "T12:00").toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })} · updated ${gen.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
    renderChips(); renderBoard(); renderSlip(); renderLineups(); renderResults(); renderMore();
  }

  function setView(v) {
    state.view = v;
    document.querySelectorAll(".view").forEach(s => s.classList.toggle("active", s.id === "view-" + v));
    document.querySelectorAll(".tabbar button").forEach(b => b.classList.toggle("active", b.dataset.view === v));
    window.scrollTo({ top: 0 });
  }

  let toastTimer;
  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 2200);
  }

  async function desktopAction(kind, btn) {
    if (kind === "pull" && btn.dataset.armed !== "1") {
      btn.dataset.armed = "1"; const old = btn.textContent; btn.textContent = "Tap again to spend credits";
      setTimeout(() => { btn.dataset.armed = ""; btn.textContent = old; }, 4000);
      return;
    }
    btn.dataset.armed = "";
    btn.disabled = true; const label = btn.dataset.label || btn.textContent; btn.textContent = "Working…";
    try {
      const res = await window.pywebview.api[kind]();
      toast(res && res.ok ? "Done" : (res && res.message) || "Something went wrong");
      await load(false);
    } finally { btn.disabled = false; btn.textContent = label; }
  }

  document.addEventListener("click", e => {
    const t = e.target.closest("button, .card");
    if (!t) return;
    if (t.dataset.view) return setView(t.dataset.view);
    if (t.dataset.stat) { state.stat = t.dataset.stat; renderChips(); return renderBoard(); }
    if (t.dataset.game) { state.game = t.dataset.game; renderChips(); return renderBoard(); }
    if (t.dataset.pick) { togglePick(t.dataset.pick, t.dataset.side); if (t.closest("#detail")) closeSheet("#detail"); return; }
    if (t.dataset.info) return showDetail(t.dataset.info);
    if (t.dataset.remove) { state.slip.delete(t.dataset.remove); saveSlip(); renderBoard(); return renderSlip(); }
    if (t.dataset.load) {
      const c = state.data.combos.find(x => x.size === +t.dataset.load);
      state.slip = new Map(c.legs.map(id => [id, pickById(id).side])); saveSlip();
      renderBoard(); renderSlip(); setView("board"); return openSheet("#sheet");
    }
    if (t.dataset.action) return desktopAction(t.dataset.action, t);
    if (t.classList.contains("card")) return showDetail(t.dataset.id);
  });
  $("#slipbar").onclick = () => openSheet("#sheet");
  $("#scrim").onclick = () => closeSheet("#sheet");
  $("#detail-scrim").onclick = () => closeSheet("#detail");
  $("#reload").onclick = () => load(true);
  $("#slip-clear").onclick = () => { state.slip.clear(); saveSlip(); renderBoard(); renderSlip(); };
  $("#slip-copy").onclick = async () => {
    const text = [...state.slip].map(([id, side]) => { const p = pickById(id); return `${p.player}: ${SIDE_LABEL[side]} ${p.line} ${p.stat}`; }).join("\n");
    try { await navigator.clipboard.writeText(text); toast("Lineup copied"); } catch { toast("Couldn't copy"); }
  };
  $("#search").oninput = e => { state.q = e.target.value; renderBoard(); };
  document.addEventListener("keydown", e => { if (e.key === "Escape") { closeSheet("#sheet"); closeSheet("#detail"); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(false); });
  window.addEventListener("pywebviewready", () => state.data && renderMore());
  setInterval(() => load(false), 120000);

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js");
  load(false);
})();
