import { createBackend } from "./backend.js";
import { W, H, WIN, newState, limit, step, draw } from "./game.js";

const $ = id => document.getElementById(id);
const ctx = $("table").getContext("2d");
let db = null, user = null, signingUp = false;
let subs = [], waiting = false, match = null, players = {};
const invited = new Set();

const show = id => ["auth", "lobby", "game"].forEach(s => $(s).hidden = s !== id);
let toastTimer;
function toast(msg) {
  $("toast").textContent = msg; $("toast").hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").hidden = true, 3500);
}
const oops = e => { console.error(e); toast(e.code ? e.code.replace(/^.*\//, "").replaceAll("-", " ") : "Something went wrong. Try again."); };
const myName = () => (user.displayName || user.email.split("@")[0]).slice(0, 20);

/* ---------- login ---------- */
$("toggle").onclick = () => {
  signingUp = !signingUp;
  $("nameRow").hidden = !signingUp; $("name").required = signingUp;
  $("submit").textContent = signingUp ? "Create account" : "Log in";
  $("toggle").textContent = signingUp ? "Have an account? Log in" : "New here? Create an account";
};
$("authForm").onsubmit = e => {
  e.preventDefault();
  const [em, pw, nm] = [$("email").value, $("password").value, $("name").value.trim()];
  (signingUp ? db.signUp(em, pw, nm || em.split("@")[0]) : db.signIn(em, pw)).then(() => {
    // the display name is saved just after the account is created
    if (signingUp && user) { $("myName").textContent = nm; goOnline("idle"); }
  }).catch(oops);
};
$("google").onclick = () => db.google().catch(oops);
$("logout").onclick = async () => {
  await leaveMatch(); await cancelSearch();
  await db.remove(`presence/${user.uid}`);
  await db.signOut();
};

/* ---------- lobby ---------- */
function goOnline(status) {
  if (user) db.set(`presence/${user.uid}`, { name: myName(), status }).catch(oops);
}

function enterLobby() {
  $("myName").textContent = myName(); $("me").hidden = false; show("lobby");
  db.set(`users/${user.uid}`, { name: myName() }).catch(oops);
  db.remove(`matches/${user.uid}`).catch(oops);
  subs = [
    db.on(".info/connected", on => {
      if (!on) return;
      db.removeOnDisconnect(`presence/${user.uid}`);
      goOnline(match ? "playing" : "idle");
    }),
    db.on("presence", v => { players = v || {}; renderPlayers(); }),
    db.on(`invites/${user.uid}`, showInvite),
    db.on(`matches/${user.uid}`, onMatched)
  ];
}

function renderPlayers() {
  const others = Object.entries(players).filter(([id]) => id !== user.uid);
  $("players").replaceChildren(...others.map(([id, p]) => {
    const li = document.createElement("li"), name = document.createElement("span"), b = document.createElement("button");
    name.textContent = p.name;
    const busy = p.status === "playing";
    b.textContent = busy ? "In a match" : invited.has(id) ? "Cancel invite" : "Challenge";
    b.disabled = busy; b.className = "alt";
    b.onclick = async () => {
      if (invited.has(id)) { invited.delete(id); await db.remove(`invites/${id}/${user.uid}`).catch(oops); }
      else {
        invited.add(id);
        await db.set(`invites/${id}/${user.uid}`, { name: myName() }).catch(oops);
        db.removeOnDisconnect(`invites/${id}/${user.uid}`);
      }
      renderPlayers();
    };
    li.append(name, b); return li;
  }));
  if (!others.length) {
    const li = document.createElement("li");
    li.textContent = "No one else is online yet. Share the link with a friend.";
    $("players").append(li);
  }
}

function showInvite(list) {
  const first = Object.entries(list || {})[0];
  $("invite").hidden = !first || !!match;
  if (!first) return;
  const [from, inv] = first;
  $("inviteText").textContent = `${inv.name} challenged you.`;
  $("accept").onclick = async () => {
    $("invite").hidden = true;
    await db.remove(`invites/${user.uid}/${from}`);
    if (!players[from] || players[from].status !== "idle") return toast("That player is no longer free.");
    createRoom(from).catch(oops);
  };
  $("decline").onclick = () => db.remove(`invites/${user.uid}/${from}`).catch(oops);
}

/* ---------- matchmaking ---------- */
async function cancelSearch() {
  if (!waiting) return;
  waiting = false; $("quick").textContent = "Play a random opponent";
  await db.cancelDisconnect("lobby/waiting");
  await db.transaction("lobby/waiting", v => v && v.uid !== user.uid ? v : null);
}
$("quick").onclick = async () => {
  if (waiting) return cancelSearch();
  waiting = true; $("quick").textContent = "Searching… tap to cancel";
  let opponent = null;
  try {
    await db.transaction("lobby/waiting", v => {
      opponent = v && v.uid !== user.uid ? v.uid : null;
      return opponent ? null : { uid: user.uid };
    });
    if (opponent) await createRoom(opponent);
    else db.removeOnDisconnect("lobby/waiting");
  } catch (e) { waiting = false; $("quick").textContent = "Play a random opponent"; oops(e); }
};

async function createRoom(opp) {
  const id = db.newId("rooms");
  const names = { host: myName(), guest: players[opp]?.name || "Opponent" };
  await db.set(`rooms/${id}`, { host: user.uid, guest: opp, names, players: { [user.uid]: true, [opp]: true } });
  await db.set(`matches/${opp}`, id);
  await startOnline(id, "host", names);
}

async function onMatched(id) {
  if (!id) return;
  await db.remove(`matches/${user.uid}`);
  const room = await db.get(`rooms/${id}`);
  if (!room) return;
  if (match || !(waiting || invited.has(room.host))) return db.set(`rooms/${id}/left`, user.uid);
  await startOnline(id, "guest", room.names);
}

/* ---------- match ---------- */
function openTable(m) {
  match = m; m.state = newState(); m.targets = { host: { ...m.state.host }, guest: { ...m.state.guest } };
  $("oppLabel").textContent = m.names[m.side === "host" ? "guest" : "host"];
  $("youLabel").textContent = "You";
  $("over").hidden = true; $("invite").hidden = true; $("points").textContent = "0 : 0";
  show("game");
  let last = performance.now(), sent = 0;
  const frame = now => {
    if (match !== m) return;
    const dt = Math.min((now - last) / 1000, 0.033); last = now;
    if (dt > 0) tick(m, dt, now);
    if (m.room && now - sent > 33 && !m.gone) {
      sent = now;
      const path = m.side === "host" ? "state" : "pad";
      db.set(`rooms/${m.room}/${path}`, m.side === "host" ? m.state : m.targets.guest).catch(() => {});
    }
    draw(ctx, m.state, m.side); paintScore(m);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function tick(m, dt) {
  const s = m.state;
  if (m.gone) return;
  if (!m.room) { // computer opponent: limited speed, so it can be beaten
    const p = s.puck, mine = p.y < H / 2;
    const slow = Math.hypot(p.vx, p.vy) < 250;
    const goal = limit(mine ? p.x : W / 2 + (p.x - W / 2) * 0.6, mine && slow ? p.y - 10 : mine && p.y > s.guest.y ? p.y : 130, "guest");
    const dx = goal.x - s.guest.x, dy = goal.y - s.guest.y, d = Math.hypot(dx, dy), max = 520 * dt;
    m.targets.guest = d > max ? { x: s.guest.x + dx / d * max, y: s.guest.y + dy / d * max } : goal;
  }
  if (m.side === "host") return step(s, m.targets, dt);
  // guest: predict between updates from the host, keep own paddle instant
  s.guest = { ...m.targets.guest };
  s.puck.x += s.puck.vx * dt; s.puck.y += s.puck.vy * dt;
}

function paintScore(m) {
  const { score, winner } = m.state, other = m.side === "host" ? "guest" : "host";
  $("points").textContent = `${score[other]} : ${score[m.side]}`;
  if (m.gone) return;
  if (winner && $("over").hidden) {
    $("overText").textContent = winner === m.side ? `You win, first to ${WIN}.` : "You lost this one.";
    $("over").hidden = false; $("rematch").hidden = false; $("rematch").disabled = false;
  } else if (!winner) $("over").hidden = true;
}

async function startOnline(room, side, names) {
  await cancelSearch();
  for (const id of invited) db.remove(`invites/${id}/${user.uid}`).catch(oops);
  invited.clear();
  const base = `rooms/${room}`;
  openTable({ room, side, names, subs: [] });
  const m = match;
  db.setOnDisconnect(`${base}/left`, user.uid);
  goOnline("playing");
  m.subs.push(db.on(`${base}/left`, who => {
    if (!who || who === user.uid) return;
    m.gone = true; $("overText").textContent = "Your opponent left.";
    $("over").hidden = false; $("rematch").hidden = true;
  }));
  if (side === "host") {
    m.subs.push(db.on(`${base}/pad`, v => { if (v) m.targets.guest = limit(v.x, v.y, "guest"); }));
    m.subs.push(db.on(`${base}/rematch`, v => {
      if (!m.state.winner || Object.keys(v || {}).length < 2) return;
      db.remove(`${base}/rematch`);
      m.state = newState(); m.targets = { host: { ...m.state.host }, guest: { ...m.state.guest } };
    }));
  } else {
    m.subs.push(db.on(`${base}/state`, v => { if (v) m.state = { ...v, winner: v.winner || "", guest: { ...m.targets.guest } }; }));
  }
}

function startPractice() {
  cancelSearch();
  openTable({ side: "host", names: { guest: "Computer" }, subs: [] });
  goOnline("playing");
}

async function leaveMatch() {
  const m = match;
  if (!m) return;
  match = null; m.subs.forEach(off => off());
  if (m.room) {
    await db.cancelDisconnect(`rooms/${m.room}/left`);
    await db.set(`rooms/${m.room}/left`, user.uid).catch(oops);
  }
  goOnline("idle");
}

$("leave").onclick = async () => { await leaveMatch(); show(user ? "lobby" : "auth"); };
$("rematch").onclick = () => {
  if (match.room) { db.set(`rooms/${match.room}/rematch/${user.uid}`, true).catch(oops); $("rematch").disabled = true; }
  else { match.state = newState(); match.targets = { host: { ...match.state.host }, guest: { ...match.state.guest } }; }
};
$("practice").onclick = $("practiceOut").onclick = startPractice;

function move(e) {
  if (!match || (e.type === "pointermove" && e.pointerType !== "mouse" && !e.buttons)) return;
  const r = $("table").getBoundingClientRect();
  let x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H;
  if (match.side === "guest") { x = W - x; y = H - y; }
  match.targets[match.side] = limit(x, y, match.side);
}
$("table").onpointermove = move;
$("table").onpointerdown = e => { $("table").setPointerCapture(e.pointerId); move(e); };

/* ---------- start ---------- */
const offline = () => {
  $("setupNote").hidden = false;
  for (const id of ["submit", "google", "toggle"]) $(id).disabled = true;
};
createBackend().then(backend => {
  if (!backend) return offline();
  db = backend;
  db.onUser(u => {
    subs.forEach(off => off()); subs = []; user = u;
    if (u) return enterLobby();
    match = null; waiting = false; invited.clear();
    $("me").hidden = true; $("invite").hidden = true; show("auth");
  });
}).catch(e => { offline(); oops(e); });
