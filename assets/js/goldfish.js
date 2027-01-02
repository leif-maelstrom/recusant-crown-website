// Solo Table (goldfish.html): one shared table where you play both seats of
// a Recusant Crown game yourself. Nothing here enforces rules; it holds the
// cards where you put them and does the bookkeeping the rules spell out:
//
//   - 3 lanes, 3 face-down Dream Anchors per lane from the top 9 of the Dream
//     (Rules Bible XIV), then a hand of 7
//   - drawing from an empty Dream cycles the Fade into it (III)
//   - counters fall off when a card changes zones, except lane to lane (A24)
//   - figments stop existing when they leave the battlefield
//   - Recover readies everything a seat controls (VIII)
//   - casting pays the cost by the Clarity rules (IV) and a cast creature
//     Blooms, so it nets its Bloom minus its cost
//   - turns are 2 different actions (A53, Dec 17): Cast (spell, Echo,
//     Technic), Summon (creature, Equipment, Fortification, Battleground),
//     Fight (a push) and Rest (Recover, Meditate, Clear Mind, reserve or
//     Deploy a face-down creature, Maneuver; Rest spells too); Flourishes
//     are free; Dream Time in play makes it 3; End turn asks before skipping
//   - lane locks (A54, Dec 17): lanes start locked, open once both sides
//     have a creature, relock at the end of a turn an Anchor broke there and
//     stay locked until a new creature enters; a card can Lock a lane until a
//     stated time; the seat going second starts with 1 Clarity (A49)
//   - Maneuver moves one creature you own to the back of another lane, or
//     brings in the face-down Reserve creature, cast to any spot
//   - pushes resolve hit by hit: each creature hits the opposing Leader
//     (Heroic first), excess is lost unless Overload, marks last until end of
//     turn, Flying can go any time, one anchor per side per push
//   - Fortifications (A51): Walls enter at the Front, damage becomes -1
//     counters (worn to 0 they shatter and pay Bounty), they don't hold a
//     lane open; only creature Fortifications add power and hit
//   - Tales count chapters and loop; Quests remember their creature and
//     fade if it leaves (the Bible's current lean on an open question)
//
// Cards can be dragged between zones with a mouse or a finger; dropping a
// card from a hand onto the battlefield casts it.
//
// The game is plain JSON, saved to localStorage after every change, with an
// in-memory undo history. Cards on the table are small thumbnails drawn one
// at a time and released once off the table, so phones keep their memory
// (the same approach as the Library); the card sheet draws one larger copy
// and frees it when closed.
(function () {
  var D = window.RC_DECK, R = window.RC_RENDER;
  var S = window.RC_SETS;
  var CARDS = window.RC_CARDS || [], STARTERS = window.RC_STARTER_DECKS || [];
  var byNum = {};
  CARDS.forEach(function (c) { byNum[c.number] = c; });

  var GAME_KEY = 'rc-goldfish-game-v1', DECKS_KEY = 'rc-goldfish-decks-v1', DRAFT_KEY = 'rc-deck-draft-v1';
  var RES = ['Insight', 'Resolve', 'Ink', 'Light', 'Essence'];
  var RES_OF = { Dream: 'Insight', Resolve: 'Resolve', Dark: 'Ink', Light: 'Light', Essence: 'Essence' };
  var FACTIONS = ['Dream', 'Resolve', 'Dark', 'Light', 'Essence'];
  var BATTLEFIELD = { lane: 1, bg: 1, spell: 1, reserve: 1 };
  var ZONE_NAME = { hand: 'Hand', dream: 'Dream', fade: 'Fade', obl: 'Oblivion', spell: 'Spell zone', reserve: 'Reserve', anchor: 'Anchor', lane: 'Lane', bg: 'Battleground' };

  function $(id) { return document.getElementById(id); }
  // Same hash as tools/check-card-fx.js: FNV-1a of the printed text, whitespace collapsed.
  function textHash(t) {
    var s = String(t || '').replace(/\s+/g, ' ').trim(), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return ('0000000' + h.toString(16)).slice(-8);
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function store(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* private mode */ } }
  function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // ================= Decks =================
  function savedDecks() { return load(DECKS_KEY) || []; }
  function deckChoices() {
    var list = STARTERS.map(function (d) { return { key: 's:' + d.id, name: d.name + ' (' + d.faction + ' starter)', deck: d }; });
    savedDecks().forEach(function (d, i) { list.push({ key: 'u:' + i, name: d.name + ' (yours)', deck: d }); });
    return list;
  }
  function say(msg, bad) { var el = $('gfSay'); el.textContent = msg; el.className = 'gf-note' + (bad ? ' gf-bad' : ''); }

  function fillSetup() {
    var choices = deckChoices();
    [0, 1].forEach(function (s) {
      var sel = $('gfDeck' + s), keep = sel.value;
      sel.innerHTML = choices.map(function (c) { return '<option value="' + esc(c.key) + '">' + esc(c.name) + '</option>'; }).join('');
      if (keep && choices.some(function (c) { return c.key === keep; })) sel.value = keep;
      else if (choices[s]) sel.value = choices[Math.min(s === 1 ? 1 : 0, choices.length - 1)].key;
    });
    var saved = savedDecks();
    $('gfSaved').innerHTML = saved.length ? saved.map(function (d, i) {
      var n = D.total(D.resolve(d).entries);
      return '<li><span>' + esc(d.name) + ' <small>(' + n + ' cards)</small></span> <button class="gf-mini" data-del="' + i + '" type="button">Delete</button></li>';
    }).join('') : '<li class="gf-dim">No saved decks yet.</li>';
    $('gfDraft').hidden = !load(DRAFT_KEY);
    $('gfResume').hidden = !load(GAME_KEY);
    if (S) poolNote();
  }

  function addDeck(deck, name) {
    var r = D.resolve(deck);
    if (!r.entries.length) { say('None of those cards are in the current set.', true); return; }
    var clean = { name: (name || deck.name || 'My deck').trim(), cards: r.entries.map(function (e) { return { qty: e.qty, number: e.card.number, name: e.card.name }; }) };
    var list = savedDecks();
    var at = -1;
    list.forEach(function (d, i) { if (d.name === clean.name) at = i; });
    if (at >= 0) list[at] = clean; else list.push(clean);
    store(DECKS_KEY, list);
    var n = D.total(r.entries);
    say('Saved ' + clean.name + ' (' + n + ' cards)' + (r.missing.length ? '. Not found: ' + r.missing.map(function (m) { return m.name || '#' + m.number; }).join(', ') : '') + (n < 60 ? '. Note: under 60 cards.' : '.'), !!r.missing.length);
    fillSetup();
    $('gfDeck0').value = 'u:' + (at >= 0 ? at : list.length - 1);
  }

  function readDeckText(text) {
    text = String(text || '').trim();
    var hash = text.indexOf('#') > 0 && /[#&]c=/.test(text) ? text.slice(text.indexOf('#')) : null;
    if (hash) { var linked = D.fromLink(hash); if (linked) return linked; }
    return D.parse(text);
  }

  $('gfSave').addEventListener('click', function () {
    try { addDeck(readDeckText($('gfPaste').value), $('gfName').value); $('gfPaste').value = ''; $('gfName').value = ''; }
    catch (err) { say(err.message, true); }
  });
  $('gfFile').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(function (t) { try { addDeck(D.parse(t), $('gfName').value); } catch (err) { say(err.message, true); } });
    this.value = '';
  });
  $('gfDraft').addEventListener('click', function () {
    var d = load(DRAFT_KEY); if (d) addDeck(d, $('gfName').value || d.name);
  });
  $('gfSaved').addEventListener('click', function (e) {
    var b = e.target.closest('[data-del]'); if (!b) return;
    var list = savedDecks(), d = list[+b.dataset.del];
    if (!d || !window.confirm('Delete ' + d.name + ' from this device?')) return;
    list.splice(+b.dataset.del, 1); store(DECKS_KEY, list); say('Deleted ' + d.name + '.'); fillSetup();
  });

  // ================= Game state =================
  // G.cards[id] = { id, num | fig:{name,power,bounty,faction}, owner, ex, pc, doom, gen, pitch, down }
  // Battlefield zones belong to the controlling seat; hand, Dream, Fade and
  // Oblivion always to the owner.
  var G = null, undo = [];

  function emptySeat(name) {
    return { name: name, dream: [], hand: [], fade: [], obl: [], spell: [], reserve: [],
      lanes: [0, 1, 2].map(function () { return { anchors: [], cards: [], bg: [] }; }),
      majesty: 0, madness: 0, res: { Insight: 0, Resolve: 0, Ink: 0, Light: 0, Essence: 0 } };
  }

  function newGame(decks) {
    G = { v: 1, seq: 0, turn: 1, active: 0, view: 0, autoSpin: true, format: S.current(), cards: {}, seats: [] };
    decks.forEach(function (deck, s) {
      var seat = emptySeat(deck.name || 'Seat ' + (s + 1));
      S.split(D.resolve(deck).entries).keep.forEach(function (e) {
        for (var i = 0; i < e.qty; i++) { var id = 'c' + (++G.seq); G.cards[id] = { id: id, num: e.card.number, owner: s }; seat.dream.push(id); }
      });
      shuffle(seat.dream);
      for (var a = 0; a < 9; a++) if (seat.dream.length) seat.lanes[a % 3].anchors.push(seat.dream.shift());
      G.seats.push(seat);
      for (var h = 0; h < 7; h++) draw(s, true);
    });
    G.active = G.view = Math.random() < 0.5 ? 0 : 1;
    undo = [];
    // A49: the seat going second ("on the Bloom") starts with 1 Clarity of
    // its choice of faction resource. Default: the deck's main faction.
    var second = 1 - G.active, count = {};
    Object.keys(G.cards).forEach(function (id) {
      var c = G.cards[id], card = byNum[c.num];
      if (c.owner === second && card && card.faction !== 'Essence' && RES_OF[card.faction]) count[RES_OF[card.faction]] = (count[RES_OF[card.faction]] || 0) + 1;
    });
    var r2 = Object.keys(count).sort(function (x, y) { return count[y] - count[x]; })[0] || 'Essence';
    G.seats[second].res[r2] += 1;
    toast(G.seats[G.active].name + ' goes first. ' + G.seats[second].name + ' goes second and starts with 1 ' + r2 + ' (use the steppers to pick another faction resource).');
  }

  function snap() { undo.push(JSON.stringify({ G: G, push: push })); if (undo.length > 40) undo.shift(); }
  function commit() { lanesInit(); lanesUpdate(); store(GAME_KEY, G); render(); }
  // Lane locks (A54, Magi, Dec 17). G.lanes[l]: open (can be pushed), wait
  // (relocked after an Anchor broke: stays locked until a new creature
  // enters), lock (a card's Lock: { until: turn number, at: 'start'|'end' }).
  // An open lane stays open even with an empty side, until an Anchor breaks.
  function bothHold(l) { return !!(laneIds(0, l).filter(holds).length && laneIds(1, l).filter(holds).length); }
  function lanesInit() {
    if (!G.lanes) G.lanes = [0, 1, 2].map(function (l) { return { open: bothHold(l), wait: false, lock: null }; });
    if (!G.broke) G.broke = [false, false, false];
    if (!G.acts) G.acts = { cast: 0, summon: 0, fight: 0, rest: 0 };
  }
  function lanesUpdate() {
    G.lanes.forEach(function (st, l) { if (!st.open && !st.wait && !st.lock && bothHold(l)) st.open = true; });
  }
  function laneOpen(l) { var st = G.lanes[l]; return !st.lock && st.open; }
  function laneWhy(l) {
    var st = G.lanes[l];
    if (st.lock) return 'Locked by a card until the ' + st.lock.at + ' of turn ' + st.lock.until + ' (creatures entering don\'t unlock it)';
    if (st.wait) return 'Locked: an Anchor broke here. It opens when a new creature enters and both sides have one';
    return 'Locked: it opens once both sides have a creature';
  }
  function expireLocks(at, turn) {
    G.lanes.forEach(function (st, l) {
      if (st.lock && st.lock.at === at && st.lock.until === turn) {
        st.lock = null; st.wait = false; st.open = bothHold(l);
        toast('Lane ' + (l + 1) + "'s Lock ends: it is " + (st.open ? 'open' : 'locked until both sides have a creature') + '.');
      }
    });
  }
  function act(fn) { snap(); fn(); commit(); }

  function info(id) { var c = G.cards[id]; return !c || c.fig ? null : byNum[c.num]; }   // a figment that left play is gone from G.cards
  function nameOf(id) { var c = G.cards[id]; if (!c) return 'A figment'; return c.fig ? c.fig.name : (info(id) || {}).name || '?'; }
  function basePower(id) {
    var c = G.cards[id];
    if (c.fig) return Number(c.fig.power) || 0;
    var p = (info(id) || {}).power;
    return typeof p === 'number' ? p : (parseInt(p, 10) || 0);
  }
  function power(id) { return basePower(id) + (G.cards[id].pc || 0); }
  function isCreature(id) { var c = G.cards[id]; return !!c.fig || (info(id) || {}).kind === 'Entity'; }
  // Steadfast (Rules Bible XI, Magi Jan 1): damage can't shatter it; if damage
  // would, opponents Disregard it until end of turn (c.dis: their hits skip
  // it). Shatter effects that aren't damage still shatter it. Printed as a keyword, or granted by a card (c.sf: 'eot' lasts
  // until end of turn, 'on' until you remove it).
  function printedSteadfast(id) { var card = info(id); return !!card && /(^|[.\n]\s*)Steadfast\b/.test(card.text || ''); }
  function steadfast(id) { return isCreature(id) && (!!G.cards[id].sf || printedSteadfast(id)); }
  // A51 (Magi, Dec 3): every Fortification is a Wall or an Emplacement. Walls
  // always enter a lane at the Front, in front of any older Wall. Until the
  // type lines say which, Ivory Keep is the only Wall. Fortifications take
  // all damage as -1 counters, add no power, never hit unless a Strike says
  // so, don't count for holding a lane open, and only a
  // creature Fortification (one with a Kind, A47) can move.
  var WALLS = { 'Ivory Keep': 1 };
  function isFort(id) { var card = info(id); return !!card && /Fortification/.test(card.type || ''); }
  function isWall(id) { var card = info(id); return isFort(id) && (/\bWall\b/.test(card.type || '') || !!WALLS[card.name]); }
  function hasKind(card) { return !!(card.type || '').split('\u00b7')[0].replace(/Fortification|Trap|Wall|Emplacement|,/g, '').trim(); }
  // A creature Fortification (Ivory Keep) adds power and hits like any
  // creature, by its keywords (Magi, Dec 3); the rest never do.
  function inert(id) { return isFort(id) && !hasKind(info(id)); }
  function holds(id) { return isCreature(id) && !isFort(id); }
  function movable(id) { return isCreature(id) && (!isFort(id) || hasKind(info(id))); }

  // Where a card is: { s, z, l, list }
  function locate(id) {
    for (var s = 0; s < 2; s++) {
      var seat = G.seats[s];
      var zs = ['hand', 'dream', 'fade', 'obl', 'spell', 'reserve'];
      for (var i = 0; i < zs.length; i++) if (seat[zs[i]].indexOf(id) >= 0) return { s: s, z: zs[i], list: seat[zs[i]] };
      for (var l = 0; l < 3; l++) {
        var ln = seat.lanes[l];
        if (ln.cards.indexOf(id) >= 0) return { s: s, z: 'lane', l: l, list: ln.cards };
        if (ln.anchors.indexOf(id) >= 0) return { s: s, z: 'anchor', l: l, list: ln.anchors };
        if (ln.bg.indexOf(id) >= 0) return { s: s, z: 'bg', l: l, list: ln.bg };
      }
    }
    return null;
  }
  function listFor(s, z, l) {
    var seat = G.seats[s];
    if (z === 'lane') return seat.lanes[l].cards;
    if (z === 'anchor') return seat.lanes[l].anchors;
    if (z === 'bg') return seat.lanes[l].bg;
    return seat[z];
  }

  function laneToLaneSame(from, dest, s) { return from && from.z === 'lane' && from.s === s && from.l === dest.l; }
  // Move a card. dest = { z, s (seat, for battlefield zones), l, top }.
  // Off-battlefield zones always use the owner's.
  function move(id, dest) {
    var c = G.cards[id], from = locate(id);
    if (from) from.list.splice(from.list.indexOf(id), 1);
    var s = BATTLEFIELD[dest.z] || dest.z === 'anchor' ? (dest.s == null ? c.owner : dest.s) : c.owner;
    var laneToLane = from && from.z === 'lane' && dest.z === 'lane';
    if (dest.z === 'lane' && G.lanes && isCreature(id) && !(laneToLane && from.l === dest.l)) {
      var lst = G.lanes[dest.l]; if (!lst.lock) lst.wait = false;   // a new creature entered (A54)
    }
    if (!(from && from.z === 'lane' && dest.z === 'lane')) c.shat = false;
    if (!laneToLane) { c.came = dest.z === 'lane' ? G.turn : null; c.pc = 0; c.doom = 0; c.gen = 0; c.blot = 0; c.dis = false; c.pitch = false; c.ch = 0; c.track = null; c.tg = null; c.amb = false; c.dmg = 0; }
    if (!BATTLEFIELD[dest.z]) questsLose(id);
    if (!BATTLEFIELD[dest.z]) { c.ex = false; c.down = false; c.sf = null; }
    if (c.fig && !BATTLEFIELD[dest.z]) { delete G.cards[id]; toast(c.fig.name + ' (figment) leaves the game.'); return; }
    var list = listFor(s, dest.z, dest.l);
    if (dest.z === 'bg') {   // one Battleground per side of a lane: the old one fades
      list.splice(0).forEach(function (old) { G.seats[G.cards[old].owner].fade.push(old); });
    }
    var at = dest.before ? list.indexOf(dest.before) : -1;
    if (dest.z === 'lane' && isWall(id) && !laneToLaneSame(from, dest, s)) list.unshift(id);   // A51: Walls enter at the Front
    else if (at >= 0) list.splice(at, 0, id);
    else if (dest.nth) list.splice(Math.min(dest.nth - 1, list.length), 0, id);   // Nth from the top (1 = top)
    else if (dest.top) list.unshift(id); else list.push(id);
  }

  // A Quest whose creature leaves the battlefield fades (Rules Bible XVII
  // open question; the current lean).
  function questsLose(id) {
    Object.keys(G.cards).forEach(function (qid) {
      var q = G.cards[qid];
      if (q.track !== id) return;
      q.track = null;
      var w = locate(qid);
      if (w && BATTLEFIELD[w.z]) { move(qid, { z: 'fade' }); toast(nameOf(qid) + ' fades: its creature left the battlefield.'); }
    });
  }

  // ================= Casting =================
  // Costs (Rules Bible IV): creatures and Overdrives take pure Clarity of
  // their faction. Other faction cards take at least 1 of it, the rest in
  // it or in Essence. {Essence X} cards take any Clarity, except Essence
  // creatures and Overdrives (Essence only). Only cast creatures Bloom.
  // Rules Bible V, same test as the cost symbol in card-render.js: creatures
  // and Overdrives cost pure Clarity. A plain Fortification (type line
  // starting "Fortification") is a non-creature permanent and pays colored;
  // an Angel Fortification is a creature and pays pure (Magi, Nov 30).
  function isPure(card) {
    if (card.kind === 'Entity' && !/^Fortification\b/.test(card.type || '')) return true;
    return /\bOverdrive\b/.test(card.type || '');
  }
  function isFlourish(card) { return /\bFlourish\b/.test((card.type || '') + ' ' + (card.text || '')); }
  function payPlan(s, card, x) {
    var pool = G.seats[s].res, need = typeof card.cost === 'number' ? card.cost : (x || 0);
    var r = RES_OF[card.faction] || 'Essence', pay = {};
    function take(k, n) {
      var t = Math.max(0, Math.min(n, pool[k] - (pay[k] || 0)));
      if (t) pay[k] = (pay[k] || 0) + t;
      return n - t;
    }
    if (need > 0) {
      if (isPure(card)) need = take(r, need);
      else if (r === 'Essence') { need = take('Essence', need); RES.forEach(function (k) { need = take(k, need); }); }
      else if (pool[r] < 1) return { ok: false, pay: {}, why: 'it needs at least 1 ' + r };
      else if (G.essenceFirst) { need = take(r, 1); need = take('Essence', need); need = take(r, need); }   // keep your faction Clarity
      else { need = take(r, need); need = take('Essence', need); }
    }
    return { ok: need === 0, pay: pay, why: need ? 'short by ' + need : '' };
  }
  function payText(plan) {
    var k = Object.keys(plan.pay);
    return k.length ? k.map(function (r) { return plan.pay[r] + ' ' + r; }).join(' + ') : 'nothing';
  }
  function payAny(s, n) {
    var pool = G.seats[s].res, left = n;
    if (RES.reduce(function (t, k) { return t + pool[k]; }, 0) < n) return false;
    ['Essence'].concat(RES).forEach(function (k) { var t = Math.min(left, pool[k]); pool[k] -= t; left -= t; });
    return left === 0;
  }
  // A53 (Dec 17): each turn take 2 different actions: Cast, Summon, Fight,
  // Rest. Flourishes, card-granted pushes (Rush) and anything a card tells
  // you to do are free (A45). A Chain is one Cast however long it runs.
  var ACTS = ['cast', 'summon', 'fight', 'rest'], ACT_NAME = { cast: 'Cast', summon: 'Summon', fight: 'Fight', rest: 'Rest' };
  function useAct(s, k) {
    if (G.active !== s) return;
    lanesInit();
    G.acts[k] = (G.acts[k] || 0) + 1;
    if (k === 'rest') blotsRest(s);
    if (G.acts[k] > 1) toast(ACT_NAME[k] + ' is already used this turn, and your actions must differ' + (k === 'cast' ? ' (fine if this is part of a Chain)' : '') + '. Undo if that was a slip.');
  }
  // Blot (Magi, Jan 1): a card with a blot loses its text abilities; at 3 blots it fades;
  // each Rest removes one blot from each card its player controls.
  function blotsRest(s) {
    var n = 0;
    Object.keys(G.cards).forEach(function (id) {
      var c = G.cards[id], w = c.blot && locate(id);
      if (w && BATTLEFIELD[w.z] && w.s === s) { c.blot--; n++; }
    });
    if (n) toast('Rest: removed a blot from ' + n + ' card' + (n === 1 ? '' : 's') + '.');
  }
  // Dream Time (#407) in play: three different actions instead of two.
  function actsNeeded() {
    var dt = Object.keys(G.cards).some(function (id) { var c = G.cards[id], w = c.num === 407 && locate(id); return w && BATTLEFIELD[w.z]; });
    return dt ? 3 : 2;
  }
  function actKind(card, wasAmb) {
    if (wasAmb) return 'rest';                                    // Deploy is a Rest
    if (isFlourish(card)) return null;
    if (/\bRest\b/.test(card.type || '')) return 'rest';          // Rest spells
    if (card.kind === 'Entity' || /Equipment|Fortification|Battleground/.test(card.type || '')) return 'summon';
    return 'cast';
  }

  function castCard(id, dest) {
    var c = G.cards[id], card = info(id);
    if (!card) { act(function () { move(id, dest); }); return true; }
    var s = c.owner, x = 0, wasAmb = !!c.amb;
    if (typeof card.cost !== 'number') {
      x = parseInt(window.prompt('Choose X for ' + card.name + ':', '1'), 10);
      if (isNaN(x) || x < 0) return false;
    }
    var plan = payPlan(s, card, x);
    if (!plan.ok) { toast("Can't pay for " + card.name + ': ' + plan.why + '. Use Put into play to place it free.'); return false; }
    act(function () {
      var pool = G.seats[s].res, bits = [];
      Object.keys(plan.pay).forEach(function (k) { pool[k] -= plan.pay[k]; });
      if (Object.keys(plan.pay).length) bits.push('paid ' + payText(plan));
      if (card.kind === 'Entity' && card.bloom) { pool[RES_OF[card.faction]] += card.bloom; bits.push('Bloomed +' + card.bloom + ' ' + RES_OF[card.faction]); }
      move(id, dest);
      if (wasAmb) c.down = false;
      var k = actKind(card, wasAmb); if (k) useAct(s, k);
      if (/\bTale\b/.test(card.type)) c.ch = 0;
      toast(card.name + ' is cast' + (bits.length ? ': ' + bits.join(', ') : '') + '.');
    });
    afterCast(id);
    return true;
  }
  function needsPick(card) { return /\btargets?\b|\bchoose\b|\bchosen\b/i.test(card.text || '') || /\bQuest\b/.test(card.type || ''); }
  function afterCast(id) {
    var card = info(id);
    if (card && G.cards[id] && needsPick(card)) startPick(id);
  }

  // ---- Tales and Quests ----
  function chapters(card) {
    var out = [];
    (card.text || '').split('\n').forEach(function (line) { var m = line.match(/^(\d+)\.\s*(.*)$/); if (m) out.push(m[2]); });
    return out;
  }
  function textLine(card, re) {
    var hit = null;
    (card.text || '').split('\n').forEach(function (line) { if (!hit && re.test(line)) hit = line; });
    return hit;
  }
  function roleOf(card) {
    var m = (card.text || '').match(/gains the (\w+) Role/) || (card.text || '').match(/It's also an? (\w+)/);
    return m ? m[1] : 'Quest';
  }
  var ORD = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh'];

  function cycle(s) {
    var seat = G.seats[s];
    seat.dream = shuffle(seat.dream.concat(seat.fade.splice(0)));
  }
  function draw(s, quiet) {
    var seat = G.seats[s];
    if (!seat.dream.length) {
      if (!seat.fade.length) { if (!quiet) toast('Dream and Fade are both empty.'); return false; }
      cycle(s); if (!quiet) toast(seat.name + ': Dream was empty, so the Fade cycled into it.');
    }
    seat.hand.push(seat.dream.shift());
    return true;
  }
  function handSize(s) { return Math.max(0, 7 - G.seats[s].madness); }

  // ================= Thumbnails =================
  var TW = 240, TH = 336, thumbs = {}, queue = [], busy = 0;
  function thumb(num) {
    if (thumbs[num]) return thumbs[num];
    thumbs[num] = new Promise(function (resolve, reject) { queue.push({ num: num, resolve: resolve, reject: reject }); pump(); });
    thumbs[num].catch(function () { delete thumbs[num]; });
    return thumbs[num];
  }
  function pump() {
    if (busy >= 2 || !queue.length) return;
    var job = queue.shift(); busy++;
    var card = byNum[job.num];
    R.draw(card).then(function (big) {
      var c = document.createElement('canvas'); c.width = TW; c.height = TH;
      var g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(big, 0, 0, TW, TH);
      big.width = big.height = 0;
      return new Promise(function (res) { c.toBlob(function (b) { c.width = c.height = 0; res(b); }, 'image/jpeg', 0.85); });
    }).then(function (blob) {
      job.resolve(blob ? URL.createObjectURL(blob) : card.image);
    }, function () { job.resolve(card.image); }).then(function () { busy--; pump(); });
  }
  // Let go of thumbnails no longer on the table.
  function prune(shown) {
    var keys = Object.keys(thumbs);
    if (keys.length < 90) return;
    keys.forEach(function (k) {
      if (shown[k]) return;
      thumbs[k].then(function (u) { if (u.indexOf('blob:') === 0) URL.revokeObjectURL(u); });
      delete thumbs[k];
    });
  }
  function paintImages(root) {
    root.querySelectorAll('img[data-num]').forEach(function (img) {
      thumb(+img.dataset.num).then(function (u) { if (img.isConnected) img.src = u; });
    });
  }

  // ================= Rendering =================
  var shownNums = {}, questOf = {}, picking = null, push = null;
  function cardHtml(id, opts) {
    var c = G.cards[id]; opts = opts || {};
    var cls = 'gf-card' + (c.ex ? ' gf-ex' : '') + (c.fig ? ' gf-figcard' : '') + (opts.big ? ' gf-big' : '');
    var face;
    if (c.down && !opts.reveal) face = '<div class="gf-back"></div>';
    else if (c.fig) {
      face = '<div class="gf-fig gf-f-' + esc(c.fig.faction) + '"><b>' + esc(c.fig.name) + '</b><span>Figment</span><em>Bounty ' + esc(c.fig.bounty) + '</em></div>';
    } else {
      shownNums[c.num] = 1;
      face = '<img data-num="' + c.num + '" alt="' + esc(nameOf(id)) + '" loading="lazy">';
    }
    var chips = '';
    if (isCreature(id) && (c.pc || c.fig) && !opts.noStats) chips += '<span class="gf-pow' + (c.pc > 0 ? ' up' : c.pc < 0 ? ' down' : '') + '">' + power(id) + '</span>';
    if (c.shat) chips += '<span class="gf-chip gf-shat">Shattered</span>';
    else if (c.dis && !c.down) chips += '<span class="gf-chip gf-sf">Disregarded</span>';
    else if (c.sf && !c.down) chips += '<span class="gf-chip gf-sf">Steadfast</span>';
    if (c.doom) chips += '<span class="gf-chip gf-doom">Doom ' + c.doom + '</span>';
    if (c.blot) chips += '<span class="gf-chip gf-doom">Blot ' + c.blot + '</span>';
    if (c.gen) chips += '<span class="gf-chip">&#9679; ' + c.gen + '</span>';
    if (c.pitch) chips += '<span class="gf-chip gf-pitch">Pitch</span>';
    if (c.dmg && !c.shat) chips += '<span class="gf-chip gf-dmg">' + c.dmg + ' dmg</span>';
    if (c.amb) chips += '<span class="gf-chip gf-role">Ambush</span>';
    var card = info(id);
    if (card && /\bTale\b/.test(card.type)) chips += '<span class="gf-chip gf-tale">Ch ' + (c.ch || 0) + '/' + chapters(card).length + '</span>';
    if (questOf[id]) chips += '<span class="gf-chip gf-role">' + esc(questOf[id]) + '</span>';
    if (picking && picking.ids.indexOf(id) >= 0) cls += ' gf-picked';
    if (picking && picking.id === id) cls += ' gf-picking';
    return '<button type="button" class="' + cls + '" data-id="' + id + '" title="' + esc(c.down ? 'Face-down card' : info(id) && window.RC_HELP ? RC_HELP.hover(info(id)) : nameOf(id)) + '">' + face + chips + '</button>';
  }
  function pile(s, z, label) {
    var list = G.seats[s][z], top = list[list.length - 1];
    var face = z === 'dream' || !top ? '<div class="gf-back' + (list.length ? '' : ' gf-empty') + '"></div>'
      : (G.cards[top].fig ? '<div class="gf-back"></div>' : (shownNums[G.cards[top].num] = 1, '<img data-num="' + G.cards[top].num + '" alt="">'));
    return '<button type="button" class="gf-pile" data-pile="' + z + '" data-seat="' + s + '">' + face + '<span>' + label + ' ' + list.length + '</span></button>';
  }
  function laneTotal(s, l) {
    return G.seats[s].lanes[l].cards.reduce(function (n, id) {
      var c = G.cards[id]; return n + (c.ex || c.pitch || !isCreature(id) || inert(id) ? 0 : power(id));
    }, 0);
  }
  function stepper(s, key, label, val, cls) {
    return '<span class="gf-step ' + (cls || '') + '"><button type="button" data-step="' + key + '" data-seat="' + s + '" data-d="-1" aria-label="Less ' + label + '">&minus;</button>' +
      '<b title="' + label + '">' + label + ' ' + val + '</b><button type="button" data-step="' + key + '" data-seat="' + s + '" data-d="1" aria-label="More ' + label + '">+</button></span>';
  }
  function seatHtml(s, near) {
    // Lanes are shared columns: lane 1 faces lane 1. Seat 1 sees them from
    // the other side of the table, so for it lane 3 is on the left.
    var seat = G.seats[s], lanesOrder = G.view === 0 ? [0, 1, 2] : [2, 1, 0];
    var status = '<div class="gf-status">' +
      '<span class="gf-name' + (G.active === s ? ' gf-turn' : '') + '">' + esc(seat.name) + (G.active === s ? ' &middot; to play' : '') + '</span>' +
      stepper(s, 'majesty', 'Majesty', seat.majesty, 'gf-maj') + stepper(s, 'madness', 'Madness', seat.madness) +
      RES.map(function (r) { return stepper(s, 'res.' + r, r, seat.res[r], 'gf-r-' + r); }).join('') +
      '<button type="button" class="gf-mini" data-recover="' + s + '">Recover</button>' +
      '<button type="button" class="gf-mini" data-meditate="' + s + '">Meditate</button>' +
      '<button type="button" class="gf-mini" data-clear="' + s + '">Clear Mind</button>' +
      (canMulligan(s) ? '<button type="button" class="gf-mini" data-mulligan="' + s + '" title="Your first turn only: a Rest, offered through Clear Mind and Meditate.">Mulligan</button>' : '') +
      '<button type="button" class="gf-mini" data-maneuver="' + s + '">Maneuver</button>' +
      '<button type="button" class="gf-mini" data-figment="' + s + '">Make figment</button></div>';
    var piles = '<div class="gf-piles">' + pile(s, 'dream', 'Dream') + pile(s, 'fade', 'Fade') + pile(s, 'obl', 'Oblivion') + '</div>';
    var zones = '<div class="gf-zones">' +
      '<div class="gf-zone" data-zone="spell" data-seat="' + s + '"><h4>Spell zone</h4><div class="gf-row-cards">' + seat.spell.map(function (id) { return cardHtml(id); }).join('') + '</div></div>' +
      '<div class="gf-zone" data-zone="reserve" data-seat="' + s + '"><h4>Reserve</h4><div class="gf-row-cards">' + seat.reserve.map(function (id) { return cardHtml(id); }).join('') + '</div></div>' + piles + '</div>';
    var lanes = '<div class="gf-lanes">' + lanesOrder.map(function (l) {
      var ln = seat.lanes[l];
      return '<div class="gf-lane" data-zone="lane" data-seat="' + s + '" data-lane="' + l + '">' +
        '<h4>Lane ' + (l + 1) + ' <span class="gf-total" title="Power from ready creatures">' + laneTotal(s, l) + ' power</span>' +
        (s === G.active && !push ? (laneOpen(l) ? ' <button type="button" class="gf-mini gf-pushbtn" data-push="' + l + '">Push</button>' : ' <span class="gf-dim" title="' + esc(laneWhy(l)) + '">' + (G.lanes[l].lock ? 'Locked' : 'locked') + '</span>') + ' <button type="button" class="gf-mini" data-lock="' + l + '" title="Lock this lane (Lock, Rime Flash, Spare Key) or fix its state">Lock</button>' : '') +
        (s !== G.active && !push && laneOpen(l) && rushReady(s, l) ? ' <button type="button" class="gf-mini gf-pushbtn" data-rush="' + l + '" data-rseat="' + s + '" title="Rush pushes on any player\'s turn">Rush push</button>' : '') + '</h4>' +
        '<div class="gf-lane-cards">' + ln.cards.map(function (id) { return cardHtml(id); }).join('') + '</div>' +
        (ln.bg.length ? '<div class="gf-bg">' + ln.bg.map(function (id) { return cardHtml(id); }).join('') + '</div>' : '') +
        '<div class="gf-anchors">' + ln.anchors.map(function (id) { return '<button type="button" class="gf-card gf-anchor" data-id="' + id + '" title="Dream Anchor"><div class="gf-back"></div></button>'; }).join('') +
        (ln.anchors.length ? '' : '<span class="gf-dim">No anchors</span>') + '</div></div>';
    }).join('') + '</div>';
    var hand = near
      ? '<div class="gf-hand' + (seat.hand.length > handSize(s) ? ' gf-over' : '') + '" data-zone="hand" data-seat="' + s + '"><h4>Hand ' + seat.hand.length + ' / ' + handSize(s) + '</h4><div class="gf-row-cards">' + seat.hand.map(function (id) { return cardHtml(id, { big: true, noStats: true }); }).join('') + '</div></div>'
      : '<div class="gf-hand gf-hidden-hand" data-zone="hand" data-seat="' + s + '"><h4>Hand ' + seat.hand.length + ' / ' + handSize(s) + '</h4><div class="gf-row-cards">' + seat.hand.map(function () { return '<span class="gf-card gf-small-back"><div class="gf-back"></div></span>'; }).join('') + '</div></div>';
    return '<div class="gf-seat ' + (near ? 'gf-near' : 'gf-far') + '">' + (near ? lanes + zones + status + hand : hand + status + zones + lanes) + '</div>';
  }

  function actsHtml() {
    var need = actsNeeded(), used = ACTS.filter(function (k) { return G.acts[k]; }), dup = ACTS.some(function (k) { return G.acts[k] > 1; });
    return '<span class="gf-acts' + (dup || used.length > need ? ' gf-bad' : '') + '" title="Each turn you must take ' + need + ' different actions: Cast (spell, Echo, Technic), Summon (creature, Equipment, Fortification, Battleground), Fight (push) or Rest (Recover, Meditate, Clear Mind, reserve or Deploy a face-down creature, Maneuver).' + (need === 3 ? ' Dream Time: 3 actions, each costs 1 Essence.' : '') + ' Flourishes, Rush and card instructions are free.">' +
      esc(G.seats[G.active].name) + ': ' + used.length + ' of ' + need + ' actions' + (used.length ? ' (' + used.map(function (k) { return ACT_NAME[k] + (G.acts[k] > 1 ? ' ' + G.acts[k] + 'x' : ''); }).join(', ') + ')' : '') + '</span>';
  }
  function render() {
    if (!G) return;
    lanesInit();
    shownNums = {}; questOf = {};
    G.seats.forEach(function (seat) {
      seat.spell.forEach(function (qid) { var q = G.cards[qid]; if (q.track && info(qid)) questOf[q.track] = roleOf(info(qid)); });
    });
    var far = 1 - G.view;
    $('gfBar').innerHTML =
      '<span class="gf-turnno">Turn ' + G.turn + '</span>' +
      '<button type="button" class="btn" data-bar="end">End turn</button>' +
      '<button type="button" class="btn" data-bar="spin">Spin table</button>' +
      '<button type="button" class="btn" data-bar="undo"' + (undo.length ? '' : ' disabled') + '>Undo</button>' +
      '<label class="gf-check"><input type="checkbox" data-bar="auto"' + (G.autoSpin ? ' checked' : '') + '> Spin at end of turn</label>' +
      '<label class="gf-check" title="Colored costs: pay 1 of the faction, then Essence before more of the faction"><input type="checkbox" data-bar="essfirst"' + (G.essenceFirst ? ' checked' : '') + '> Pay with Essence first</label>' +
      actsHtml() +
      '<button type="button" class="btn" data-rbq="">Rulebook</button>' +
      '<button type="button" class="btn" data-bar="quit">New game</button>' +
      (picking ? '<div class="gf-pickbar"><b>' + esc(nameOf(picking.id)) + ':</b> ' + esc(picking.prompt) + ' <span class="gf-dim">' + esc(picking.ids.map(nameOf).join(', ') || 'nothing picked yet') + '</span> ' +
        '<button type="button" class="gf-mini" data-bar="pickdone">Done</button><button type="button" class="gf-mini" data-bar="pickskip">Skip</button></div>' : '');
    renderPush();
    $('gfTable').innerHTML = seatHtml(far, false) + '<div class="gf-mid"><span>' + esc(G.seats[G.view].name) + ' is sitting here</span></div>' + seatHtml(G.view, true);
    paintImages($('gfTable'));
    prune(shownNums);
  }

  // ================= Sheet (card view and menus) =================
  var sheetUrl = null;
  function openSheet(html) {
    var box = $('gfSheetBox');
    delete box.dataset.id; delete box.dataset.pile; delete box.dataset.seat;
    box.innerHTML = '<button type="button" class="gf-close" data-close aria-label="Close">&times;</button>' + html;
    $('gfSheet').hidden = false;
    paintImages($('gfSheetBox'));
  }
  function closeSheet() {
    $('gfSheet').hidden = true; $('gfSheetBox').innerHTML = '';
    if (sheetUrl) { URL.revokeObjectURL(sheetUrl); sheetUrl = null; }
  }
  $('gfSheet').addEventListener('click', function (e) { if (e.target === this || e.target.closest('[data-close]')) closeSheet(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('gfSheet').hidden) closeSheet(); });

  function btn(label, action, extra) { return '<button type="button" class="gf-act" data-act="' + action + '"' + (extra || '') + '>' + label + '</button>'; }

  function cardSheet(id, revealAnchor) {
    var c = G.cards[id], where = locate(id), card = info(id);
    if (!where) return closeSheet();
    var mine = where.s, other = 1 - mine, onField = !!BATTLEFIELD[where.z];
    var head = '<div class="gf-sheet-card">';
    if (where.z === 'anchor' && !revealAnchor) head += '<div class="gf-back gf-sheet-back"></div>';
    else if (c.fig) head += '<div class="gf-fig gf-sheet-fig gf-f-' + esc(c.fig.faction) + '"><b>' + esc(c.fig.name) + '</b><span>Figment &middot; ' + esc(c.fig.faction) + '</span><em>Power ' + c.fig.power + ' &middot; Bounty ' + esc(c.fig.bounty) + '</em></div>';
    else head += '<img class="gf-sheet-img" id="gfBigImg" alt="' + esc(card.name) + '">';
    head += '</div>';
    var title = where.z === 'anchor' && !revealAnchor ? 'Dream Anchor, lane ' + (where.l + 1) : esc(nameOf(id));
    var sub = esc(G.seats[c.owner].name) + (c.owner !== mine && onField ? ', controlled by ' + esc(G.seats[mine].name) : '') + ' &middot; ' + ZONE_NAME[where.z] + (where.l != null ? ' ' + (where.l + 1) : '');
    var h = '<h3>' + title + '</h3><p class="gf-dim">' + sub + (onField && isCreature(id) ? ' &middot; power ' + power(id) : '') + '</p>';
    var groups = [];
    if (card && !(where.z === 'anchor' && !revealAnchor)) {
      // Help for new players (card-help.js): plain words, keyword reminders, rulebook links.
      groups.push(['Read the card', '<div class="gf-read gf-full"><p class="gf-read-type">' + esc(card.type || '') + '</p>' +
        '<p class="gf-read-text">' + esc(card.text || '').replace(/\n/g, '<br>') + '</p>' + (window.RC_HELP ? RC_HELP.readHtml(card) : '') + '</div>']);
    }
    if (where.z === 'anchor') {
      groups.push(['Anchor', btn('Break it', 'break') + (revealAnchor ? '' : btn('Peek', 'peek'))]);
    }
    if (onField) {
      var g = btn(c.ex ? 'Ready' : 'Exhaust', 'ex');
      if (isCreature(id) && !c.shat) g += btn('Shatter', 'shatter');
      if (c.shat) g += btn('Remove Shattered', 'unshat');
      if (isCreature(id) && !printedSteadfast(id)) g += c.sf ? btn('Remove Steadfast', 'sf', ' data-z=""') : btn('Steadfast until end of turn', 'sf', ' data-z="eot"') + btn('Steadfast (lasting)', 'sf', ' data-z="on"');
      if (isCreature(id)) g += btn('+1 power', 'pc', ' data-d="1"') + btn('&minus;1 power', 'pc', ' data-d="-1"') + btn('Doom +', 'doom', ' data-d="1"') + btn('Doom &minus;', 'doom', ' data-d="-1"') + btn(c.pitch ? 'Remove Pitch' : 'Pitch token', 'pitch');
      g += btn('Blot +', 'blot', ' data-d="1"') + btn('Blot &minus;', 'blot', ' data-d="-1"');
      g += btn('Counter +', 'gen', ' data-d="1"') + btn('Counter &minus;', 'gen', ' data-d="-1"');
      if (card && card.bloom) g += btn('Bloom again (+' + card.bloom + ' ' + RES_OF[card.faction] + ')', 'bloom');
      if (card && /^Spell\b/.test(card.type || '')) g += btn('Resolved: to Fade', 'to', ' data-z="fade"');
      if (card && needsPick(card)) g += btn('Pick targets', 'pick');
      g += btn(c.down ? 'Turn face up' : 'Turn face down', 'down');
      groups.push(['On the table', g]);
      if (card && /\bTale\b/.test(card.type)) {
        var chs = chapters(card), end = textLine(card, /^Ending/);
        groups.push(['Tale: chapter ' + (c.ch || 0) + ' of ' + chs.length, btn('Groove: advance a chapter', 'chapter') + (end ? btn('Pay the Ending', 'ending') : '') +
          '<p class="gf-dim gf-full">' + chs.map(function (t, i) { return (i + 1 === c.ch ? '<b>' : '') + (i + 1) + '. ' + esc(t) + (i + 1 === c.ch ? '</b>' : ''); }).join('<br>') + (end ? '<br>' + esc(end) : '') + '</p>']);
      }
      if (card && /\bQuest\b/.test(card.type)) {
        var reward = textLine(card, /^Reward/), each = textLine(card, /deed:/i);
        groups.push(['Quest: ' + (c.track && G.cards[c.track] ? 'tracking ' + esc(nameOf(c.track)) : 'no creature chosen') + ' &middot; ' + (c.gen || 0) + ' deeds',
          btn(c.track ? 'Change its creature' : 'Choose its creature', 'pick') + btn('Deed done (+1)', 'deed') + (reward ? btn('Claim the reward', 'reward') : '') +
          '<p class="gf-dim gf-full">' + esc(each || '') + (reward ? '<br>' + esc(reward) : '') + '</p>']);
      }
      if (c.tg && c.tg.length) groups.push(['Picked', '<p class="gf-dim gf-full">' + esc(c.tg.filter(function (t) { return G.cards[t]; }).map(nameOf).join(', ')) + '</p>']);
      if (where.z === 'lane') groups.push(['In this lane', btn('Toward the front', 'shift', ' data-d="-1"') + btn('Toward the back', 'shift', ' data-d="1"')]);
    }
    var fx = card && (window.RC_CARD_FX || {})[card.number];
    if (fx && fx.intent) {
      var runs = (fx.fx || []).map(function (t, i) { return btn('Run: ' + esc(t.on), 'fx', ' data-i="' + i + '"'); }).join('');
      var stale = fx.src && fx.src !== textHash(card.text) ? '<b>The printed text changed after these steps were written, so check them against the card.</b><br>' : '';
      if (runs || stale || fx.guess) groups.push(['Table steps (draft)', '<p class="gf-dim gf-full">' + stale + (fx.guess ? '<i>Unsure: ' + esc(fx.guess) + '</i>' : '') + '</p>' + runs]);
    }
    if (where.z === 'hand' && card) {
      var plan = payPlan(c.owner, card, 0), cv = '';
      var how = typeof card.cost !== 'number' ? 'cost X (you choose)' : plan.ok ? 'pays ' + payText(plan) : "can't pay: " + plan.why;
      if (card.kind === 'Entity' && card.bloom) how += ', Blooms +' + card.bloom + ' ' + RES_OF[card.faction];
      var ak = actKind(card, false); how += ak ? ', uses your ' + ACT_NAME[ak] : ', Flourish: free';
      [0, 1, 2].forEach(function (l) { cv += btn('Lane ' + (l + 1), 'cast', ' data-z="lane" data-s="' + mine + '" data-l="' + l + '"'); });
      [0, 1, 2].forEach(function (l) { cv += btn('Lane ' + (l + 1) + ' front', 'cast', ' data-z="lane" data-s="' + mine + '" data-l="' + l + '" data-top="1"'); });
      cv += btn('Spell zone', 'cast', ' data-z="spell" data-s="' + mine + '"') + btn('Reserve', 'cast', ' data-z="reserve" data-s="' + mine + '"');
      if (/Battleground/.test(card.type || '')) [0, 1, 2].forEach(function (l) { cv += btn('Battleground ' + (l + 1), 'cast', ' data-z="bg" data-s="' + mine + '" data-l="' + l + '"'); });
      if (/Rival/.test(card.type || '')) [0, 1, 2].forEach(function (l) { cv += btn('Their lane ' + (l + 1), 'cast', ' data-z="lane" data-s="' + other + '" data-l="' + l + '"'); });
      groups.push(['Cast (' + how + ')', cv]);
      if (card.kind === 'Entity' && !/Fortification/.test(card.type || '')) groups.push(['Reserve ambush', '<p class="gf-dim gf-full">As your Rest, set it face down in your Reserve (one at a time). Deploy it on a later turn from Maneuver (also a Rest): it is summoned then, paying its cost and Blooming.</p>' + btn('Reserve face down', 'ambush')]);
    }
    var mv = '';
    [0, 1, 2].forEach(function (l) { mv += btn('Lane ' + (l + 1), 'to', ' data-z="lane" data-s="' + mine + '" data-l="' + l + '"'); });
    [0, 1, 2].forEach(function (l) { mv += btn('Lane ' + (l + 1) + ' front', 'to', ' data-z="lane" data-s="' + mine + '" data-l="' + l + '" data-top="1"'); });
    mv += btn('Spell zone', 'to', ' data-z="spell" data-s="' + mine + '"') + btn('Reserve', 'to', ' data-z="reserve" data-s="' + mine + '"');
    if (card && /Battleground/.test(card.type || '')) [0, 1, 2].forEach(function (l) { mv += btn('Battleground ' + (l + 1), 'to', ' data-z="bg" data-s="' + mine + '" data-l="' + l + '"'); });
    groups.push([where.z === 'hand' ? 'Put into play free (no cost, no Bloom)' : 'Move to', mv]);
    var opp = '';
    [0, 1, 2].forEach(function (l) { opp += btn('Their lane ' + (l + 1), 'to', ' data-z="lane" data-s="' + other + '" data-l="' + l + '"'); });
    opp += btn('Their spell zone', 'to', ' data-z="spell" data-s="' + other + '"') + btn('Their Reserve', 'to', ' data-z="reserve" data-s="' + other + '"');
    groups.push(['Give to ' + esc(G.seats[other].name) + ' (they control it)', opp]);
    groups.push([onField ? 'Leave the battlefield' : 'Other zones', btn('Hand', 'to', ' data-z="hand"') + btn('Fade', 'to', ' data-z="fade"') + btn('Oblivion', 'to', ' data-z="obl"') +
      btn('Top of Dream', 'to', ' data-z="dream" data-top="1"') + btn('Bottom of Dream', 'to', ' data-z="dream"') +
      '<span class="gf-nth"><input id="gfNth" type="number" value="2" min="1" max="99" aria-label="Place from the top of the Dream">' +
      btn('From top of Dream', 'to', ' data-z="dream" data-nth="1"') + '</span>']);
    openSheet(head + '<div class="gf-sheet-body">' + h + groups.map(function (gr) { return '<div class="gf-group"><h4>' + gr[0] + '</h4><div>' + gr[1] + '</div></div>'; }).join('') + '</div>');
    $('gfSheetBox').dataset.id = id;
    // A larger copy for reading the text, freed when the sheet closes.
    var img = $('gfBigImg');
    if (img) {
      thumb(c.num).then(function (u) { if (img.isConnected && !img.src) img.src = u; });
      R.draw(card).then(function (big) {
        var cv = document.createElement('canvas'); cv.width = 480; cv.height = 672;
        var g2 = cv.getContext('2d'); g2.imageSmoothingQuality = 'high'; g2.drawImage(big, 0, 0, 480, 672); big.width = big.height = 0;
        cv.toBlob(function (b) {
          cv.width = cv.height = 0;
          if (!b) return;
          var u = URL.createObjectURL(b);
          if (img.isConnected) { if (sheetUrl) URL.revokeObjectURL(sheetUrl); sheetUrl = u; img.src = u; } else URL.revokeObjectURL(u);
        }, 'image/jpeg', 0.9);
      }).catch(function () {});
    }
  }

  function cardAction(id, b) {
    var c = G.cards[id], a = b.dataset.act, d = +b.dataset.d || 0;
    if (a === 'peek') { cardSheet(id, true); return; }
    if (a === 'cast') {
      if (castCard(id, { z: b.dataset.z, s: +b.dataset.s, l: b.dataset.l == null ? null : +b.dataset.l, top: !!b.dataset.top })) closeSheet();
      return;
    }
    if (a === 'pick') { closeSheet(); startPick(id); return; }
    if (a === 'ambush') {
      var held = G.seats[c.owner].reserve.filter(function (r) { return G.cards[r].amb; });
      if (held.length) { toast(G.seats[c.owner].name + ' already has a face-down Reserve creature (' + nameOf(held[0]) + ').'); return; }
      act(function () {
        move(id, { z: 'reserve', s: c.owner });
        c.down = true; c.amb = true;
        useAct(c.owner, 'rest');
        toast(G.seats[c.owner].name + ' reserves a creature face down (a Rest).');
      });
      closeSheet();
      return;
    }
    if (a === 'shatter') { shatterSheet(id); return; }
    if (a === 'unshat') { unshatterSheet(id); return; }
    if (a === 'sf') {
      act(function () { c.sf = b.dataset.z || null; toast(nameOf(id) + (c.sf ? ' gains Steadfast' + (c.sf === 'eot' ? ' until end of turn.' : '.') : ' loses its granted Steadfast.')); });
      closeSheet(); return;
    }
    if (a === 'fx') { runFx(id, +b.dataset.i); return; }
    act(function () {
      var w = locate(id);
      if (a === 'ex') c.ex = !c.ex;
      else if (a === 'pc') c.pc = (c.pc || 0) + d;   // +1 and -1 counters cancel
      else if (a === 'doom') c.doom = Math.max(0, (c.doom || 0) + d);
      else if (a === 'blot') {
        c.blot = Math.max(0, (c.blot || 0) + d);
        if (c.blot >= 3) { move(id, { z: 'fade' }); toast(nameOf(id) + ' has 3 blots and fades.'); }
        else if (c.blot) toast(nameOf(id) + ' has ' + c.blot + ' blot' + (c.blot === 1 ? '' : 's') + ': it has no text abilities.');
      }
      else if (a === 'gen') c.gen = Math.max(0, (c.gen || 0) + d);
      else if (a === 'pitch') c.pitch = !c.pitch;
      else if (a === 'down') c.down = !c.down;
      else if (a === 'bloom') { var card = info(id); G.seats[w.s === c.owner || !BATTLEFIELD[w.z] ? c.owner : w.s].res[RES_OF[card.faction]] += card.bloom; toast(card.name + ' Blooms: +' + card.bloom + ' ' + RES_OF[card.faction] + '.'); }
      else if (a === 'chapter') {
        var chs = chapters(info(id));
        if (chs.length) {
          c.ch = (c.ch || 0) % chs.length + 1;
          toast(nameOf(id) + ', chapter ' + c.ch + ': ' + chs[c.ch - 1] + (c.ch === chs.length ? ' (Last chapter: the Ending can be paid.)' : ''));
        }
      } else if (a === 'ending') {
        var card2 = info(id), end = textLine(card2, /^Ending/) || '', m = end.match(/\{Essence (\d+)\}/);
        if (m && !payAny(c.owner, +m[1])) { toast("Can't pay " + m[1] + ' for the Ending.'); return; }
        var ea = end.match(/your (Cast|Summon|Fight|Rest|Act|action)\b/i);   // the Ending uses the action printed on the card
        if (ea) useAct(c.owner, /^(Act|action)$/i.test(ea[1]) ? 'cast' : ea[1].toLowerCase());
        move(id, { z: /Obliterate this Tale/i.test(end) ? 'obl' : 'fade' });
        toast(card2.name + ' ends: ' + end.replace(/^Ending\s*[—-]\s*[^:]*:\s*/, ''));
      } else if (a === 'deed') {
        c.gen = (c.gen || 0) + 1;
        var qc = info(id), each = textLine(qc, /^Each deed:/i), nth = textLine(qc, new RegExp('^' + (ORD[c.gen - 1] || 'none') + ' deed:', 'i'));
        toast(nameOf(id) + ': deed ' + c.gen + '. ' + [each, nth].filter(Boolean).join(' '));
      } else if (a === 'reward') {
        toast(nameOf(id) + ': ' + textLine(info(id), /^Reward/));
      } else if (a === 'shift') {
        var i = w.list.indexOf(id), j = i + d;
        if (j >= 0 && j < w.list.length) { w.list[i] = w.list[j]; w.list[j] = id; }
      } else if (a === 'break') {
        var seat = G.seats[w.s];
        w.list.splice(w.list.indexOf(id), 1); seat.hand.push(id);
        G.seats[1 - w.s].majesty += 1;
        toast(seat.name + "'s anchor breaks: " + nameOf(id) + ' goes to their hand (cast it now if you like). ' + G.seats[1 - w.s].name + ' gains 1 Majesty.');
      } else if (a === 'to') {
        var nth = b.dataset.nth ? Math.max(1, Math.floor(+($('gfNth') || {}).value || 1)) : 0, nm = nameOf(id);
        move(id, { z: b.dataset.z, s: b.dataset.s == null ? null : +b.dataset.s, l: b.dataset.l == null ? null : +b.dataset.l, top: !!b.dataset.top, nth: nth });
        if (nth > 1 && G.cards[id]) toast(nm + ' goes ' + nth + (nth % 10 === 2 && nth % 100 !== 12 ? 'nd' : nth % 10 === 3 && nth % 100 !== 13 ? 'rd' : nth % 10 === 1 && nth % 100 !== 11 ? 'st' : 'th') + ' from the top of its Dream.');
      }
    });
    if (a === 'chapter' && G.cards[id]) {   // run the new chapter's drafted steps, if any
      var steps = ((window.RC_CARD_FX || {})[(info(id) || {}).number] || {}).fx || [];
      for (var k = 0; k < steps.length; k++) if (steps[k].on === 'chapter' + c.ch) { runFx(id, k); return; }
    }
    if (G.cards[id] && (a !== 'to' && a !== 'break' && a !== 'ending')) cardSheet(id, a === 'down' ? false : undefined);
    else closeSheet();
  }

  function pileSheet(s, z) {
    var seat = G.seats[s], list = seat[z];
    var h = '<div class="gf-sheet-body gf-wide"><h3>' + esc(seat.name) + ': ' + ZONE_NAME[z] + ' (' + list.length + ')</h3>';
    if (z === 'dream') {
      h += '<div class="gf-group"><div>' + btn('Draw 1', 'draw') + btn('Meditate (refill to ' + handSize(s) + ')', 'meditate') +
        btn('Fade the top card', 'mill') + btn('Look at the top 3', 'look', ' data-n="3"') + btn('Search it', 'look', ' data-n="all"') +
        btn('Shuffle', 'shuffle') + btn('Cycle (Fade into Dream)', 'cycle') + '</div></div>';
      h += '<p class="gf-dim">Searching shuffles your Dream afterward (Rules Bible III): use Shuffle when you are done.</p>';
    } else {
      h += list.length ? '<div class="gf-grid">' + list.slice().reverse().map(function (id) { return cardHtml(id); }).join('') + '</div>' : '<p class="gf-dim">Empty.</p>';
    }
    openSheet(h + '</div>');
    $('gfSheetBox').dataset.pile = z; $('gfSheetBox').dataset.seat = s;
  }
  function lookSheet(s, n) {
    var list = G.seats[s].dream, ids = n === 'all' ? list.slice() : list.slice(0, +n);
    openSheet('<div class="gf-sheet-body gf-wide"><h3>' + esc(G.seats[s].name) + ': ' + (n === 'all' ? 'the whole Dream' : 'top ' + ids.length + ' of the Dream') +
      '</h3><p class="gf-dim">Top card first. Tap one to move it.</p><div class="gf-grid">' + ids.map(function (id) { return cardHtml(id); }).join('') + '</div></div>');
  }
  function pileAction(s, a, b) {
    if (a === 'look') { lookSheet(s, b.dataset.n); return; }
    if (a === 'meditate') { restSheet(s, 'meditate'); return; }
    act(function () {
      var seat = G.seats[s];
      if (a === 'draw') draw(s);
      else if (a === 'mill') { if (seat.dream.length) seat.fade.push(seat.dream.shift()); }
      else if (a === 'shuffle') { shuffle(seat.dream); toast(seat.name + "'s Dream is shuffled."); }
      else if (a === 'cycle') { cycle(s); toast(seat.name + ': Fade cycled into the Dream.'); }
    });
    pileSheet(s, 'dream');
  }

  // Lock (keyword, Magi, Dec 17): a card Locks a lane until a stated time.
  // While Locked it can't be pushed and entering creatures don't unlock it;
  // when the time ends it unlocks if both sides have creatures.
  function lockSheet(l) {
    var st = G.lanes[l], T = G.turn + 2;
    openSheet('<div class="gf-sheet-body"><h3>Lane ' + (l + 1) + ': Lock</h3><p class="gf-dim">' + esc(laneOpen(l) ? 'Open: it can be pushed.' : laneWhy(l) + '.') +
      ' "Your next turn" is turn ' + T + '.</p><div class="gf-group"><div>' +
      '<button type="button" class="gf-act" data-lk="start">Lock until the start of your next turn (Lock)</button>' +
      '<button type="button" class="gf-act" data-lk="end">Lock until the end of your next turn (Rime Flash, Spare Key)</button>' +
      '<button type="button" class="gf-act" data-lk="endOther">Lock until the end of the other seat\'s next turn, turn ' + (G.turn + 1) + ' (Rime Flash sprung by the other seat)</button>' +
      (st.lock ? '<button type="button" class="gf-act" data-lk="off">End the Lock now</button>' : '') +
      (laneOpen(l) && !push ? '<button type="button" class="gf-act" data-lk="offPush">Push this lane for ' + esc(G.seats[1 - G.active].name) + ' (a card told them to, like Hearts-torn Battlecry)</button>' : '') +
      '<button type="button" class="gf-act" data-lk="open">Fix: open the lane</button>' +
      '<button type="button" class="gf-act" data-lk="shut">Fix: lock it until a new creature enters</button></div></div></div>');
    $('gfSheetBox').querySelector('.gf-sheet-body').addEventListener('click', function (e) {
      var b = e.target.closest('[data-lk]'); if (!b) return;
      var k = b.dataset.lk;
      closeSheet();
      if (k === 'offPush') { startPush(1 - G.active, l); return; }
      act(function () {
        if (k === 'endOther') { st.lock = { until: G.turn + 1, at: 'end' }; toast('Lane ' + (l + 1) + ' is Locked until the end of turn ' + (G.turn + 1) + '.'); }
        else if (k === 'start' || k === 'end') { st.lock = { until: T, at: k }; toast('Lane ' + (l + 1) + ' is Locked until the ' + k + ' of turn ' + T + '.'); }
        else if (k === 'off') { st.lock = null; st.wait = false; st.open = bothHold(l); }
        else if (k === 'open') { st.lock = null; st.wait = false; st.open = true; }
        else { st.lock = null; st.open = false; st.wait = true; }
      });
    });
  }

  // Recover and Meditate are Rests (A53).
  function restSheet(s, kind) {
    var seat = G.seats[s], label = kind === 'recover' ? 'Recover' : 'Meditate';
    var what = kind === 'recover' ? 'Ready everything you control.' : 'Refill your hand to ' + handSize(s) + '.';
    if (kind === 'meditate' && seat.madness && noMeditateMadness(s)) what += ' Devour Mind: you can\'t remove Madness by Meditating.';
    else if (kind === 'meditate' && seat.madness && hauntedMeditate(s)) what += ' Gossamer Haunt: each Madness you remove fades 3 cards from your Dream instead of 1.';
    openSheet('<div class="gf-sheet-body"><h3>' + esc(seat.name) + ': ' + label + '</h3><p class="gf-dim">' + what +
      ' This is your Rest action.</p><div class="gf-group"><div>' +
      '<button type="button" class="gf-act" data-rest="rest">' + label + ' as your Rest</button>' +
      '<button type="button" class="gf-act" data-rest="free">' + label + ' (a card says so: free)</button>' +
      (kind === 'meditate' ? mulliganOffer(s) : '') + '</div></div></div>');
    $('gfSheetBox').querySelector('.gf-sheet-body').addEventListener('click', function (e) {
      var m = e.target.closest('[data-mulligan]'); if (m) { mulliganSheet(s); return; }
      var b = e.target.closest('[data-rest]'); if (!b) return;
      var how = b.dataset.rest;
      closeSheet();
      act(function () {
        if (kind === 'recover') {
          var all = seat.spell.concat(seat.reserve);
          seat.lanes.forEach(function (ln) { all = all.concat(ln.cards, ln.bg); });
          // Cards that keep creatures exhausted through Recover (Magi, Jan 1).
          // Imprism (#329) holds the creature picked for it. On their own lane,
          // Ivory Magistrate (#313) as Leader holds every exhausted creature
          // opposing it, and The Briar Castle (#615) lets only one recover.
          var on = function (id, num) { var c = G.cards[id]; return c.num === num && !c.down && !c.blot; };
          var held = [], why = [];
          G.seats.forEach(function (st) {
            st.spell.forEach(function (id) {
              if (on(id, 329)) (G.cards[id].tg || []).forEach(function (t) {
                if (all.indexOf(t) >= 0 && G.cards[t].ex) { held.push(t); why.push('Imprism holds ' + nameOf(t)); }
              });
            });
          });
          seat.lanes.forEach(function (ln, l) {
            var opp = G.seats[1 - s].lanes[l];
            var tired = ln.cards.filter(function (id) { return isCreature(id) && G.cards[id].ex && !G.cards[id].shat && held.indexOf(id) < 0; });
            var lead = opp.cards.filter(function (id) { return isCreature(id) && !G.cards[id].shat; })[0];
            if (!tired.length) return;
            if (lead && on(lead, 313)) { held = held.concat(tired); why.push('Ivory Magistrate holds lane ' + (l + 1)); }
            else if (tired.length > 1 && opp.bg.some(function (id) { return on(id, 615); })) {
              held = held.concat(tired.slice(1));
              why.push('The Briar Castle lets only one creature recover on lane ' + (l + 1) + ' (the front one was readied; swap by hand to choose another)');
            }
          });
          all.forEach(function (id) { if (!G.cards[id].shat && held.indexOf(id) < 0) G.cards[id].ex = false; });
          toast(seat.name + ' recovers: everything is ready' + (why.length ? ', except: ' + why.join('; ') : '') + '.');
        } else {
          if (seat.hand.length >= handSize(s) && !seat.madness) toast('Hand is already full.');
          while (seat.hand.length < handSize(s) && draw(s, true)) { /* refill */ }
        }
        if (how === 'rest') useAct(s, 'rest');
      });
    });
  }

  // Clear Mind (Magi, Dec 2): a Rest option. Put any number of cards from
  // your hand into your Fade; Meditate later to refill.
  function clearMindSheet(s) {
    var seat = G.seats[s];
    openSheet('<div class="gf-sheet-body gf-wide"><h3>' + esc(seat.name) + ': Clear Mind</h3><p class="gf-dim">Your Rest action: put any number of cards from your hand into your Fade.</p>' +
      '<form id="gfClearForm" class="gf-form"><div class="gf-full gf-mlist">' + (seat.hand.length ? seat.hand.map(function (id) {
        return '<label class="gf-tick"><input type="checkbox" value="' + id + '"> ' + esc(nameOf(id)) + '</label>';
      }).join('') : '<span class="gf-dim">Your hand is empty.</span>') + '</div><button class="btn" type="submit">Clear Mind</button>' + mulliganOffer(s) + '</form></div>');
    var f = $('gfClearForm');
    var mb = f.querySelector('[data-mulligan]'); if (mb) mb.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); mulliganSheet(s); });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var ids = [].slice.call(f.querySelectorAll('input:checked')).map(function (x) { return x.value; });
      act(function () {
        ids.forEach(function (id) { move(id, { z: 'fade' }); });
        useAct(s, 'rest');
        toast(seat.name + ' clears their mind: ' + ids.length + ' card' + (ids.length === 1 ? '' : 's') + ' to the Fade.');
      });
      closeSheet();
    });
  }

  // Turn-1 Mulligan (Magi, Dec 19): fixes a turn-1 player who can't act and
  // would end early (losing 1 Majesty). Offered through Clear Mind and
  // Meditate on each player's first turn, and it is that turn's Rest.
  // Magi (Dec 19): put X cards from your hand on the bottom of your Dream,
  // draw X, then shuffle your Dream.
  function canMulligan(s) { return G.active === s && G.turn <= 2; }
  function mulliganOffer(s) {
    return canMulligan(s) ? '<button type="button" class="gf-act" data-mulligan="' + s + '">Mulligan instead (first turn only)</button>' : '';
  }
  function mulliganSheet(s) {
    var seat = G.seats[s];
    openSheet('<div class="gf-sheet-body gf-wide"><h3>' + esc(seat.name) + ': Mulligan</h3><p class="gf-dim">First turn only, as your Rest: put any number of cards from your hand on the bottom of your Dream, draw that many, then shuffle your Dream.</p>' +
      '<form id="gfMullForm" class="gf-form"><div class="gf-full gf-mlist">' + (seat.hand.length ? seat.hand.map(function (id) {
        return '<label class="gf-tick"><input type="checkbox" value="' + id + '"> ' + esc(nameOf(id)) + '</label>';
      }).join('') : '<span class="gf-dim">Your hand is empty.</span>') + '</div><button class="btn" type="submit">Mulligan</button></form></div>');
    var f = $('gfMullForm');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var ids = [].slice.call(f.querySelectorAll('input:checked')).map(function (x) { return x.value; });
      act(function () {
        ids.forEach(function (id) { var i = seat.hand.indexOf(id); if (i >= 0) seat.hand.splice(i, 1); seat.dream.push(id); });
        for (var n = 0; n < ids.length && draw(s, true); n++) { /* draw X from the top */ }
        seat.dream = shuffle(seat.dream);
        useAct(s, 'rest');
        toast(seat.name + ' mulligans ' + ids.length + ' card' + (ids.length === 1 ? '' : 's') + '.');
      });
      closeSheet();
    });
  }
  // Devour Mind #39: its controller can't remove Madness by Meditating.
  function noMeditateMadness(s) {
    return Object.keys(G.cards).some(function (id) { var w = G.cards[id].num === 39 && locate(id); return w && w.s === s && BATTLEFIELD[w.z]; });
  }

  // Gossamer Haunt #75: opponents fade 3 per Madness removed by Meditating.
  // Two Haunts don't stack (a reading, awaiting Magi).
  function hauntedMeditate(s) {
    return Object.keys(G.cards).some(function (id) { var c = G.cards[id], w = c.num === 75 && !c.down && !c.blot && locate(id); return w && w.s !== s && BATTLEFIELD[w.z]; });
  }

  function figmentSheet(s) {
    openSheet('<div class="gf-sheet-body gf-wide"><h3>Make a figment</h3><form id="gfFigForm" class="gf-form">' +
      '<label>Name <input name="name" value="Figment" maxlength="40"></label>' +
      '<label>Power <input name="power" type="number" value="1" min="-9" max="99"></label>' +
      '<label>Bounty <input name="bounty" value="0" maxlength="12"></label>' +
      '<label>Faction <select name="faction">' + FACTIONS.map(function (f) { return '<option>' + f + '</option>'; }).join('') + '</select></label>' +
      '<label>For <select name="seat"><option value="0">' + esc(G.seats[0].name) + '</option><option value="1">' + esc(G.seats[1].name) + '</option></select></label>' +
      '<label>Where <select name="where"><option value="lane:0">Lane 1</option><option value="lane:1">Lane 2</option><option value="lane:2">Lane 3</option><option value="reserve:0">Reserve</option><option value="spell:0">Spell zone</option></select></label>' +
      '<label>How many <input name="count" type="number" value="1" min="1" max="9"></label>' +
      '<button class="btn" type="submit">Make it</button></form></div>');
    var f = $('gfFigForm');
    f.seat.value = String(s);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var w = f.where.value.split(':'), seat = +f.seat.value, n = Math.min(9, Math.max(1, +f.count.value || 1));
      act(function () {
        for (var i = 0; i < n; i++) {
          var id = 'f' + (++G.seq);
          G.cards[id] = { id: id, owner: seat, fig: { name: f.name.value.trim() || 'Figment', power: +f.power.value || 0, bounty: f.bounty.value.trim() || '0', faction: f.faction.value } };
          listFor(seat, w[0], +w[1]).push(id);
        }
      });
      closeSheet();
    });
  }

  // ================= Events =================
  $('gfSheetBox').addEventListener('click', function (e) {
    var box = this, b = e.target.closest('[data-act]');
    if (b) {
      if (box.dataset.pile) pileAction(+box.dataset.seat, b.dataset.act, b);
      else if (box.dataset.id) cardAction(box.dataset.id, b);
      return;
    }
    var cardEl = e.target.closest('.gf-card[data-id]');
    if (cardEl && G.cards[cardEl.dataset.id]) { delete box.dataset.pile; cardSheet(cardEl.dataset.id); }
  });

  $('gfTable').addEventListener('click', function (e) {
    var t;
    if (picking && (t = e.target.closest('.gf-card[data-id]'))) {
      var pid = t.dataset.id, i = picking.ids.indexOf(pid);
      if (pid !== picking.id) { if (i >= 0) picking.ids.splice(i, 1); else picking.ids.push(pid); }
      if (picking.quest) picking.ids = picking.ids.slice(-1);
      render();
      return;
    }
    if ((t = e.target.closest('[data-rush]'))) { startPush(+t.dataset.rseat, +t.dataset.rush); return; }
    if ((t = e.target.closest('[data-push]'))) { startPush(G.active, +t.dataset.push); return; }
    if ((t = e.target.closest('[data-lock]'))) { lockSheet(+t.dataset.lock); return; }
    if ((t = e.target.closest('[data-maneuver]'))) { maneuverSheet(+t.dataset.maneuver); return; }
    if ((t = e.target.closest('[data-step]'))) {
      var s = +t.dataset.seat, k = t.dataset.step, d = +t.dataset.d;
      act(function () {
        var seat = G.seats[s];
        if (k.indexOf('res.') === 0) seat.res[k.slice(4)] = Math.max(0, seat.res[k.slice(4)] + d);
        else seat[k] = Math.max(0, seat[k] + d);
      });
      if (k === 'majesty' && G.seats[s].majesty >= 7) toast(G.seats[s].name + ' reaches 7 Majesty and wins!');
      return;
    }
    if ((t = e.target.closest('[data-recover]'))) { restSheet(+t.dataset.recover, 'recover'); return; }
    if ((t = e.target.closest('[data-meditate]'))) { restSheet(+t.dataset.meditate, 'meditate'); return; }
    if ((t = e.target.closest('[data-clear]'))) { clearMindSheet(+t.dataset.clear); return; }
    if ((t = e.target.closest('[data-mulligan]'))) { mulliganSheet(+t.dataset.mulligan); return; }
    if ((t = e.target.closest('[data-figment]'))) { figmentSheet(+t.dataset.figment); return; }
    if ((t = e.target.closest('[data-pile]'))) { pileSheet(+t.dataset.seat, t.dataset.pile); return; }
    if ((t = e.target.closest('.gf-card[data-id]'))) { cardSheet(t.dataset.id); }
  });
  // Double-click a battlefield card to exhaust or ready it.
  $('gfTable').addEventListener('dblclick', function (e) {
    var t = e.target.closest('.gf-card[data-id]'); if (!t) return;
    var w = locate(t.dataset.id); if (!w || !BATTLEFIELD[w.z]) return;
    closeSheet(); act(function () { G.cards[t.dataset.id].ex = !G.cards[t.dataset.id].ex; });
  });

  var spinning = false;
  function spin() {
    if (spinning) return;
    spinning = true;
    var table = $('gfTable');
    table.classList.add('gf-spin');
    setTimeout(function () {
      G.view = 1 - G.view; commit();
      table.classList.remove('gf-spin'); table.classList.add('gf-unspin');
      requestAnimationFrame(function () { requestAnimationFrame(function () { table.classList.remove('gf-unspin'); spinning = false; }); });
    }, 350);
  }
  $('gfBar').addEventListener('click', function (e) {
    var t = e.target.closest('[data-bar]'); if (!t) return;
    var a = t.dataset.bar;
    if (a === 'spin') spin();
    else if (a === 'undo') { if (undo.length) { var u = JSON.parse(undo.pop()); G = u.G; push = u.push; commit(); } }
    else if (a === 'pickdone' || a === 'pickskip') { finishPick(a === 'pickdone'); }
    else if (a === 'end') {
      var s = G.seats[G.active];
      lanesInit();
      var need = actsNeeded(), done = ACTS.filter(function (k) { return G.acts[k]; }).length;   // A53: both actions are mandatory
      if (done < need && !window.confirm(s.name + ' has taken ' + done + ' of ' + need + ' different actions this turn, and every turn must take ' + need + ' (unless none is legal). End the turn anyway?')) return;
      if (s.hand.length > handSize(G.active)) toast(s.name + ' holds ' + s.hand.length + ' cards: discard down to ' + handSize(G.active) + '.');
      act(function () {
        var gone = [];
        Object.keys(G.cards).forEach(function (id) {
          var c = G.cards[id];
          if (!c.shat) return;
          gone.push(nameOf(id));
          var doomed = c.doom > 0;
          c.shat = false;
          move(id, { z: doomed ? 'obl' : 'fade' });
        });
        if (gone.length) toast('End of turn: ' + gone.join(', ') + ' fade.');
        Object.keys(G.cards).forEach(function (id) { G.cards[id].dmg = 0; G.cards[id].dis = false; if (G.cards[id].sf === 'eot') G.cards[id].sf = null; });   // damage marks and "until end of turn" Steadfast last until end of turn
        G.broke.forEach(function (b, l) {   // A54: relock where an Anchor broke this turn
          if (b) { G.lanes[l].open = false; G.lanes[l].wait = true; toast('End of turn: lane ' + (l + 1) + ' locks (an Anchor broke there). It opens when a new creature enters.'); }
        });
        G.broke = [false, false, false];
        expireLocks('end', G.turn);
        G.active = 1 - G.active; G.turn += 1; G.acts = { cast: 0, summon: 0, fight: 0, rest: 0 };
        expireLocks('start', G.turn);
        push = null;
      });
      if (G.autoSpin && G.view !== G.active) spin();
    } else if (a === 'quit') {
      if (!window.confirm('Leave this game? It stays saved until you start a new one.')) return;
      $('gfGame').hidden = true; $('gfSetup').hidden = false; fillSetup();
    }
  });
  $('gfBar').addEventListener('change', function (e) {
    if (e.target.dataset.bar === 'auto') { G.autoSpin = e.target.checked; store(GAME_KEY, G); }
    if (e.target.dataset.bar === 'essfirst') { G.essenceFirst = e.target.checked; store(GAME_KEY, G); }
  });

  // ---- Push helper (A48, Rules Bible IX) ----
  // Walks the lane stack: Auras, then Vanguard, then Leaders and the rest
  // front to back, alternating attacker first, then Rearguard. Each step
  // shows the card's text; you do its Strike by hand (the card sheet is a
  // tap away), then it hits the opposing Leader for its power, read at that
  // moment so counters from earlier strikes count. A Heroic creature is hit
  // before the Leader. Excess is lost unless it's Overload damage, which
  // carries on to the next creature. Damage marks last until end of turn, so
  // two small hits can shatter a big creature. A Flying creature may resolve
  // at any point. A hit into a side with no creatures left breaks one anchor,
  // at most once per side per push. Every hit is undoable.
  function laneIds(s, l) { return G.seats[s].lanes[l].cards.filter(function (id) { return isCreature(id); }); }
  function has(id, word) { var card = info(id); return !!card && new RegExp('\\b' + word + '\\b').test(card.text || ''); }
  function buildSteps(a, l) {
    // Fortifications never hit unless a Strike says so (A51).
    var strikes = function (id) { return !inert(id) || /Strike/.test((info(id) || {}).text || ''); };
    var d = 1 - a, A = laneIds(a, l).filter(strikes), B = laneIds(d, l).filter(strikes), steps = [];
    function alt(xs, ys, phase) {
      for (var i = 0; i < Math.max(xs.length, ys.length); i++) {
        if (xs[i]) steps.push({ s: a, id: xs[i], phase: phase });
        if (ys[i]) steps.push({ s: d, id: ys[i], phase: phase });
      }
    }
    function pick(xs, w) { return xs.filter(function (id) { return has(id, w); }); }
    alt(pick(A, 'Aura'), pick(B, 'Aura'), 'Aura');
    alt(pick(A, 'Vanguard'), pick(B, 'Vanguard'), 'Vanguard');
    var nat = function (xs) { return xs.filter(function (id) { return !has(id, 'Vanguard') && !has(id, 'Rearguard'); }); };
    alt(nat(A), nat(B), 'Natural');
    alt(pick(A, 'Rearguard'), pick(B, 'Rearguard'), 'Rearguard');
    return steps;
  }
  // Rush works on any player's turn (Magi, Jan 1): a Rush creature that came
  // in this turn on the other seat's side may push once any current push ends.
  function rushReady(s, l) { return laneIds(s, l).filter(function (id) { return G.cards[id].came === G.turn && has(id, 'Rush'); })[0] || null; }
  function startPush(a, l) {
    if (!laneOpen(l)) { toast(laneWhy(l) + '.'); return; }
    lanesInit();
    var offTurn = a !== G.active, extra = !offTurn && !!G.acts.fight;
    act(function () {
      if (offTurn) { var r = rushReady(a, l); if (r) G.cards[r].came = null; }   // one push per Rush creature
      else if (!extra) useAct(a, 'fight');
      push = { a: a, l: l, steps: buildSteps(a, l), i: 0, mod: 0, broke: [false, false], log: ['Push on lane ' + (l + 1) + ' by ' + G.seats[a].name + '.'], stage: 'stack' };
      skipGone();
    });
    if (extra) toast('Fight is already used this turn: this push counts as a card-granted one (Rush). Undo if that was a slip.');
  }
  function alive(id) {
    var c = G.cards[id], w = c && locate(id);
    return !!(w && w.z === 'lane' && w.l === push.l && !c.shat);
  }
  // A Fortification's Strike fires, but it only hits if the Strike says so.
  function fortHits(id) { return /Strike:[^.]*\b(deals?|damage|hits?)\b/i.test((info(id) || {}).text || ''); }
  // Defender: hits only when its side is defending.
  function canHit(id) {
    var c = G.cards[id];
    return alive(id) && !c.ex && !c.pitch && (!inert(id) || fortHits(id)) && !(has(id, 'Defender') && c && locate(id).s === push.a);
  }
  // Who the next hit on side s lands on: a Heroic creature, else the Leader.
  function targetOn(s) {
    var ids = laneIds(s, push.l).filter(function (id) { return !G.cards[id].shat && !G.cards[id].dis && !(push.skipEx && G.cards[id].ex); });
    return ids.filter(function (id) { return has(id, 'Heroic'); })[0] || ids[0] || null;
  }
  function skipGone() {
    while (push.steps[push.i] && !alive(push.steps[push.i].id)) {
      push.log.push(nameOf(push.steps[push.i].id) + ' is gone or shattered.');
      push.i++;
    }
    if (push.i >= push.steps.length && push.stage === 'stack') {
      push.stage = 'done';
      (push.snaps || []).forEach(function (id) {
        var w = locate(id);
        if (w && w.z === 'hand') push.log.push('Snap: the push is over, so ' + G.seats[G.cards[id].owner].name + ' may now cast ' + nameOf(id) + ' from hand without paying its cost.');
      });
      var checks = [];
      (push.shattered || []).forEach(function (id) { if (G.cards[id]) shatterNotes(id).forEach(function (n) { var nm = nameOf(n); if (checks.indexOf(nm) < 0) checks.push(nm); }); });
      if (checks.length) push.log.push('Check shatter and Bounty effects on: ' + checks.join(', ') + '.');
    }
  }
  function shatterInPush(id, by, log) {
    var c = G.cards[id], b = bountyOf(id);
    c.shat = true; c.ex = true; c.paid = null;
    (push.shattered = push.shattered || []).push(id);
    if (b.majesty) { G.seats[c.owner].majesty += 1; c.paid = { s: c.owner, r: 'Majesty', n: 1 }; log.push(nameOf(id) + ' shatters; its Majesty goes to ' + G.seats[c.owner].name + '.'); }
    else if (+b.amount > 0) { G.seats[by].res[b.res] += +b.amount; c.paid = { s: by, r: b.res, n: +b.amount }; log.push(nameOf(id) + ' shatters; ' + G.seats[by].name + ' collects ' + b.amount + ' ' + b.res + '.'); }
    else log.push(nameOf(id) + ' shatters.');
  }
  // A Steadfast creature that damage would shatter doesn't: opponents
  // Disregard it until end of turn, so later hits skip it (and break an
  // anchor if it was the last one standing). The damage stays marked and
  // this hit stops on it (Overload only carries on past a shattered
  // creature). Its own and other "would shatter" text is flagged.
  function steadfastHolds(id, log) {
    G.cards[id].dis = true;
    log.push(nameOf(id) + ' is Steadfast: damage can\'t shatter it, so opponents Disregard it until end of turn (' + (G.cards[id].dmg || 0) + ' damage stays marked; later hits skip it).');
    var notes = shatterNotes(id).filter(function (oid) { return /would shatter/i.test(((info(oid) || {}).text || '').replace(/\([^)]*\)/g, '')); }).map(nameOf);
    if (notes.length) log.push('Check "would shatter" text on: ' + notes.join(', ') + '.');
  }
  function breakAnchor(s, log) {
    var other = 1 - s;
    if (push.broke[s]) { log.push('No creatures left on ' + G.seats[s].name + "'s side, but an anchor already broke there this push."); return; }
    push.broke[s] = true;
    G.broke[push.l] = true;   // A54: the lane relocks at end of turn
    var anchors = G.seats[s].lanes[push.l].anchors;
    if (anchors.length) {
      var aid = anchors.shift(); G.seats[s].hand.push(aid); G.seats[other].majesty += 1;
      log.push(G.seats[s].name + ': an anchor breaks (' + nameOf(aid) + ' to hand); ' + G.seats[other].name + ' gains 1 Majesty.');
      if (has(aid, 'Snap')) (push.snaps = push.snaps || []).push(aid);   // never mid-push (Magi, Jan 1): offered when it ends
    } else log.push(G.seats[s].name + ' takes a hit with no anchors left on this lane and Awakens: the game ends, and they lose 1 Majesty (never below 0).');
  }
  // One creature's hit: amount n onto the other side, Overload carrying on.
  function hit(st, n, overload) {
    var def = 1 - st.s, left = n, log = [nameOf(st.id) + ' hits for ' + n + (overload ? ' (Overload)' : '') + '.'];
    while (left > 0) {
      var t = targetOn(def);
      if (!t) { breakAnchor(def, log); break; }
      var c = G.cards[t], need = Math.max(0, power(t) - (c.dmg || 0));
      if (isFort(t)) {   // A51: all damage becomes -1 counters, which stay
        c.pc = (c.pc || 0) - left;
        if (power(t) <= 0) {   // F1 default: worn to 0 by a push, it shatters and pays Bounty
          if (steadfast(t)) { steadfastHolds(t, log); break; }
          shatterInPush(t, st.s, log);
          left -= need;
          if (!overload) { if (left > 0) log.push(left + ' excess is lost.'); break; }
          continue;
        }
        log.push(nameOf(t) + ' takes ' + left + ' as -1 counters (power now ' + power(t) + ').');
        break;
      }
      c.dmg = (c.dmg || 0) + left;
      if (c.dmg >= power(t) && steadfast(t)) { steadfastHolds(t, log); break; }
      if (c.dmg >= power(t)) {
        shatterInPush(t, st.s, log);
        left -= need;
        if (!overload) { if (left > 0) log.push(left + ' excess is lost.'); break; }
      } else { log.push(nameOf(t) + ' takes ' + left + ' (' + c.dmg + ' of ' + power(t) + ').'); break; }
    }
    return log;
  }
  function pushStep(doHit) {
    var st = push.steps[push.i]; if (!st) return;
    act(function () {
      var log;
      if (st.phase === 'Aura') log = [nameOf(st.id) + ': Aura applied.'];
      else if (doHit && canHit(st.id)) {
        var n = Math.max(0, power(st.id) + (push.mod || 0));
        log = n ? hit(st, n, !!push.over) : [nameOf(st.id) + ' hits for 0.'];
      } else log = [nameOf(st.id) + ' (' + st.phase + ') does not hit.'];
      push.log = push.log.concat(log);
      if (log.length > 1) toast(log.join(' '));
      push.i++; push.mod = 0; push.over = null;
      skipGone();
    });
  }
  function flyNow(j) {
    act(function () { var st = push.steps.splice(j, 1)[0]; st.phase = 'Flying'; push.steps.splice(push.i, 0, st); push.mod = 0; push.over = null; });
  }
  function renderPush() {
    var el = $('gfPush');
    if (!el) { el = document.createElement('div'); el.id = 'gfPush'; el.className = 'gf-push'; $('gfTable').parentNode.insertBefore(el, $('gfTable')); }
    if (!push) { el.hidden = true; el.innerHTML = ''; return; }
    if (push.stage === 'stack') skipGone();   // a card moved off the lane by hand mid-push (a figment is deleted)
    el.hidden = false;
    var a = push.a, h = '<div class="gf-push-head"><b>Push, lane ' + (push.l + 1) + '</b> <span>' + esc(G.seats[a].name) + ' attacks</span>' +
      '<button type="button" class="gf-mini" data-pq="close">Close</button></div>';
    if (push.stage === 'stack') {
      var st = push.steps[push.i], card = info(st.id), c = G.cards[st.id];
      var tgt = targetOn(1 - st.s), ok = canHit(st.id) && st.phase !== 'Aura', over = push.over == null ? has(st.id, 'Overload') : push.over;
      var n = Math.max(0, power(st.id) + (push.mod || 0));
      h += '<div class="gf-push-step"><div class="gf-push-card">' + cardHtml(st.id) + '</div><div><p><b>' + (push.i + 1) + ' of ' + push.steps.length + ' &middot; ' + st.phase + ' &middot; ' + esc(G.seats[st.s].name) + (st.s === a ? ' (attacker)' : ' (defender)') + '</b></p>' +
        '<p class="gf-push-text">' + esc(card ? card.text : c.fig ? 'Figment' : '').replace(/\n/g, '<br>') + '</p>';
      if (ok) {
        h += '<p class="gf-dim">Fire its Strike by hand (tap the card for counters and moves), then it hits ' +
          (tgt ? esc(nameOf(tgt)) + (has(tgt, 'Heroic') ? ' (Heroic)' : ' (Leader)') + ', ' + (G.cards[tgt].dmg || 0) + ' of ' + power(tgt) + ' damage marked' : 'an empty side: one anchor breaks') + '.</p>' +
          '<p><span class="gf-step"><button type="button" data-pm="-1" aria-label="Hit less">&minus;</button><b>Hit ' + n + '</b><button type="button" data-pm="1" aria-label="Hit more">+</button></span> ' +
          '<label class="gf-check"><input type="checkbox" data-pover' + (over ? ' checked' : '') + '> Overload</label> ' +
          '<label class="gf-check" title="An exhausted creature or Fortification can be hit or skipped"><input type="checkbox" data-pskip' + (push.skipEx ? ' checked' : '') + '> Skip exhausted</label></p>' +
          '<button type="button" class="btn" data-pq="hit">Hit, next</button> <button type="button" class="gf-mini" data-pq="skip">No hit, next</button>';
      } else if (st.phase === 'Aura') h += '<p class="gf-dim">Apply its Aura effect by hand now; it strikes later in its place.</p><button type="button" class="btn" data-pq="skip">Next</button>';
      else if (alive(st.id) && !c.ex && has(st.id, 'Defender') && st.s === push.a) h += '<p class="gf-dim">Defender: it hits only when its side is defending.</p><button type="button" class="btn" data-pq="skip">Next</button>';
      else if (inert(st.id) && alive(st.id) && !c.ex) h += '<p class="gf-dim">Fire its Strike by hand. Fortifications don\'t hit unless their Strike says so.</p><button type="button" class="btn" data-pq="skip">Next</button>';
      else h += '<p class="gf-dim">It can\'t hit (exhausted or pitched).</p><button type="button" class="btn" data-pq="skip">Next</button>';
      h += '</div></div>';
      var fly = [];
      push.steps.forEach(function (x, j) { if (j > push.i && has(x.id, 'Flying') && canHit(x.id)) fly.push(btn('Flying: ' + esc(nameOf(x.id)) + ' now', 'fly', ' data-j="' + j + '"')); });
      if (fly.length) h += '<p class="gf-dim">A Flying creature may resolve at any point in the push (attacker first if both want to): ' + fly.join(' ') + '</p>';
      h += '<p class="gf-dim">Use the hit stepper for card effects such as &ldquo;the next opposing hit this push deals X less&rdquo;.</p>';
    } else h += '<p>Push done. Shattered creatures fade at the end of the turn; damage marks clear then too.</p>';
    h += '<details class="gf-push-log"' + (push.stage === 'done' ? ' open' : '') + '><summary>Log</summary>' + push.log.map(esc).join('<br>') + '</details>';
    el.innerHTML = h;
    paintImages(el);
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('#gfPush [data-pq], #gfPush [data-pm], #gfPush [data-act="fly"]');
    if (t && push) {
      if (t.dataset.pm != null) { push.mod = (push.mod || 0) + +t.dataset.pm; render(); return; }
      if (t.dataset.act === 'fly') { flyNow(+t.dataset.j); return; }
      var q = t.dataset.pq;
      if (q === 'hit') pushStep(true); else if (q === 'skip') pushStep(false);
      else if (q === 'close') { push = null; render(); }
      return;
    }
    var cardEl = e.target.closest('#gfPush .gf-card[data-id]');
    if (cardEl) cardSheet(cardEl.dataset.id);
  });
  document.addEventListener('change', function (e) {
    if (e.target.hasAttribute && e.target.hasAttribute('data-pover') && push) { push.over = e.target.checked; render(); }
    if (e.target.hasAttribute && e.target.hasAttribute('data-pskip') && push) { push.skipEx = e.target.checked; render(); }
  });

  // ---- Effect steps (card-fx.js) ----
  // Runs one trigger's steps from a card's drafted fx. Steps the table can
  // do on its own happen; the rest (targets, conditions, "ask") are listed
  // for the player to do by hand. Undo takes the whole run back.
  function runFx(id, i) {
    var card = info(id), t = ((window.RC_CARD_FX || {})[card.number] || {}).fx[i];
    if (!t) return;
    var w = locate(id), me = BATTLEFIELD[w.z] ? w.s : G.cards[id].owner, done = [], hand = [], look = 0;
    function who(x) { return x === 'opponent' ? [1 - me] : x === 'each' ? [0, 1] : [me]; }
    function num(n) { return typeof n === 'number' ? n : null; }
    if (t.if) hand.push('Only if: ' + t.if);
    act(function () {
      (t.do || []).forEach(function (st) {
        var v = st[0], n;
        if (v === 'draw' && (n = num(st[2])) != null) who(st[1]).forEach(function (s) { for (var k = 0; k < n; k++) draw(s, true); done.push(G.seats[s].name + ' draws ' + n); });
        else if (v === 'dreamFades' && (n = num(st[2])) != null) who(st[1]).forEach(function (s) { var sd = G.seats[s]; for (var k = 0; k < n && sd.dream.length; k++) sd.fade.push(sd.dream.shift()); done.push(sd.name + "'s Dream fades " + n); });
        else if (v === 'gain' && RES.indexOf(st[2]) >= 0 && (n = num(st[3])) != null) who(st[1]).forEach(function (s) { G.seats[s].res[st[2]] += n; done.push(G.seats[s].name + ' gains ' + n + ' ' + st[2]); });
        else if ((v === 'madness' || v === 'majesty') && (n = num(st[2])) != null) who(st[1]).forEach(function (s) { G.seats[s][v] = Math.max(0, G.seats[s][v] + n); done.push(G.seats[s].name + ' gains ' + n + ' ' + (v === 'madness' ? 'Madness' : 'Majesty')); });
        else if (v === 'cycle') who(st[1]).forEach(function (s) { cycle(s); done.push(G.seats[s].name + "'s Dream cycles"); });
        else if (v === 'look' && st[1] === 'you' && (n = num(st[2])) != null) { look = n; done.push('look at your top ' + n); }
        else if (v === 'counter' && st[1] === 'self' && (n = num(st[3])) != null) {
          var c = G.cards[id];
          if (st[2] === 'doom') c.doom = (c.doom || 0) + n; else c.pc = (c.pc || 0) + (st[2] === '-1' ? -n : n);
          done.push(nameOf(id) + ' gets ' + n + ' ' + st[2] + ' counter' + (n === 1 ? '' : 's'));
        } else if (v === 'bloom' && st[1] === 'self' && card.bloom) { G.seats[me].res[RES_OF[card.faction]] += card.bloom; done.push(card.name + ' Blooms'); }
        else if ((v === 'exhaust' || v === 'ready') && st[1] === 'self') { G.cards[id].ex = v === 'exhaust'; done.push(card.name + (v === 'exhaust' ? ' exhausts' : ' readies')); }
        else if (v === 'figment' && st[1] && typeof st[1].power === 'number') {
          var f = st[1], cnt = num(f.count) || 1, z = f.where === 'reserve' ? 'reserve' : 'lane', l = w.z === 'lane' ? w.l : 0;
          for (var k = 0; k < cnt; k++) { var fid = 'f' + (++G.seq); G.cards[fid] = { id: fid, owner: me, fig: { name: f.name || 'Figment', power: f.power, bounty: String(f.bounty == null ? 0 : f.bounty), faction: f.faction || card.faction } }; var lst = listFor(me, z, l), at = z === 'lane' && w.z === 'lane' ? lst.indexOf(id) : -1;
            if (at >= 0 && /in front of/i.test(f.where || '')) lst.splice(at, 0, fid);   // e.g. Fairfavor's Guardian
            else if (at >= 0 && /\bbehind\b/i.test(f.where || '')) lst.splice(at + 1, 0, fid);
            else lst.push(fid); }
          done.push('creates ' + cnt + ' ' + (f.name || 'figment') + (f.where === 'choose' ? ' (drag it where it belongs)' : ''));
        } else hand.push(v === 'ask' ? st[1] : st.map(function (x) { return typeof x === 'object' ? JSON.stringify(x) : x; }).join(' '));
      });
    });
    openSheet('<div class="gf-sheet-body gf-wide"><h3>' + esc(card.name) + ': ' + esc(t.on) + '</h3>' +
      (done.length ? '<p><b>Done:</b> ' + esc(done.join('; ')) + '.</p>' : '') +
      (hand.length ? '<div class="gf-group"><h4>Do by hand</h4><ul class="gf-todo">' + hand.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ul></div>' : '') +
      (look ? btn('Look at the top ' + look, 'lookfx', ' data-n="' + look + '" data-s="' + me + '"') : '') + '</div>');
    var lb = $('gfSheetBox').querySelector('[data-act="lookfx"]');
    if (lb) lb.addEventListener('click', function (e) { e.stopPropagation(); lookSheet(+lb.dataset.s, lb.dataset.n); });
  }

  // ---- Shatter (Rules Bible VII) ----
  // The creature is exhausted and stays until the end of the turn. Its
  // Bounty goes to the seat at the table (the one sitting at the bottom),
  // except a Majesty Bounty (Rivals), which always pays the owner. Before
  // paying, the sheet lists every other card on the battlefield whose text
  // could change that: Bounty swaps (Blacksand Hourglass), "no one
  // collects", and shatter triggers, so nothing is forgotten.
  function bountyOf(id) {
    var c = G.cards[id], card = info(id);
    var b = c.fig ? c.fig.bounty : card && card.bounty;
    return { amount: b, majesty: /Majesty/.test(String(b)), res: card && card.bountyFaction ? RES_OF[card.bountyFaction] : 'Essence' };
  }
  function battlefieldIds() {
    var out = [];
    G.seats.forEach(function (seat) {
      out = out.concat(seat.spell, seat.reserve);
      seat.lanes.forEach(function (ln) { out = out.concat(ln.cards, ln.bg); });
    });
    return out;
  }
  // Cards that may matter when id shatters: its own shatter text, and any
  // other card that mentions shattering or Bounty.
  function shatterNotes(id) {
    return battlefieldIds().filter(function (oid) {
      var card = info(oid);
      if (!card || G.cards[oid].down) return false;
      var t = card.text || '';
      if (oid === id) return /shatter/i.test(t);
      t = t.split('When ' + card.name + ' shatters').join('').split('If it shatters').join('');   // its own death, not this one
      return /shatters?\b|Bounty/.test(t) && !/^Create .*figments? with \{Bounty/.test(t);
    });
  }
  function bountySwaps(seat) {
    var out = [];
    battlefieldIds().forEach(function (oid) {
      var card = info(oid), w = locate(oid);
      if (!card || !w || w.s !== seat) return;
      var m = (card.text || '').match(/would gain Essence from a Bounty, gain that much \{(\w+)\}/);
      if (m && RES.indexOf(m[1]) >= 0) out.push({ res: m[1], from: card.name });
    });
    return out;
  }
  function shatterSheet(id) {
    var b = bountyOf(id), seat = G.view, c = G.cards[id];
    var notes = shatterNotes(id);
    var h = '<div class="gf-sheet-body gf-wide"><h3>Shatter ' + esc(nameOf(id)) + '</h3>';
    if (steadfast(id)) {
      h += '<div class="gf-group gf-warn"><p class="gf-full"><b>' + esc(nameOf(id)) + ' is Steadfast' + (printedSteadfast(id) ? '' : ' (granted' + (c.sf === 'eot' ? ' until end of turn' : '') + ')') + ': damage can\'t shatter it.</b> If damage would, opponents Disregard it until end of turn instead. A shatter effect that isn\'t damage still shatters it and pays its Bounty.</p>' +
        '<div>' + btn('It was damage: Disregard it instead', 'keep') + '</div></div>';
    }
    if (b.majesty) h += '<p>Its Bounty is {Majesty}: 1 Majesty to its owner, ' + esc(G.seats[c.owner].name) + '.</p>';
    else h += '<p>Bounty ' + esc(b.amount == null ? 0 : b.amount) + '. Collected by <select id="gfBountySeat"><option value="0">' + esc(G.seats[0].name) + '</option><option value="1">' + esc(G.seats[1].name) + '</option></select></p>';
    h += '<div class="gf-group"><div>';
    if (b.majesty) h += btn('Shatter, owner gains 1 Majesty', 'sh', ' data-r="Majesty"');
    else {
      h += btn('Shatter, collect ' + (+b.amount || 0) + ' ' + b.res, 'sh', ' data-r="' + b.res + '"');
      bountySwaps(seat).concat(bountySwaps(1 - seat)).forEach(function (sw) { h += btn('Collect as ' + sw.res + ' (' + esc(sw.from) + ')', 'sh', ' data-r="' + sw.res + '"'); });
    }
    h += btn('Shatter, no one collects', 'sh', ' data-r=""') + '</div></div>';
    if (notes.length) {
      h += '<div class="gf-group"><h4>Check these first</h4>' + notes.map(function (oid) {
        return '<p class="gf-full"><b>' + esc(nameOf(oid)) + (oid === id ? ' (itself)' : ' (' + esc(G.seats[locate(oid).s].name) + ')') + ':</b> ' + esc(info(oid).text) + '</p>';
      }).join('') + '</div>';
    } else h += '<p class="gf-dim">Nothing else on the battlefield mentions shattering or Bounty.</p>';
    openSheet(h + '</div>');
    var sel = $('gfBountySeat');
    if (sel) sel.value = String(seat);
    $('gfSheetBox').querySelectorAll('[data-act="sh"]').forEach(function (bt) {
      bt.addEventListener('click', function (e) {
        e.stopPropagation();
        var r = bt.dataset.r, who = sel ? +sel.value : c.owner;
        act(function () {
          c.shat = true; c.ex = true; c.paid = null;
          var msg = nameOf(id) + ' shatters' + (steadfast(id) ? ' (not by damage, so Steadfast doesn\'t stop it)' : '');
          if (r === 'Majesty') { G.seats[c.owner].majesty += 1; c.paid = { s: c.owner, r: 'Majesty', n: 1 }; msg += '; ' + G.seats[c.owner].name + ' gains 1 Majesty.'; }
          else if (r && +b.amount > 0) { G.seats[who].res[r] += +b.amount; c.paid = { s: who, r: r, n: +b.amount }; msg += '; ' + G.seats[who].name + ' collects ' + b.amount + ' ' + r + '.'; }
          else msg += '; no Bounty.';
          if (power(id) <= 0) msg += ' (At 0 power it would fade instead, with no Bounty.)';
          toast(msg);
        });
        closeSheet();
      });
    });
    var kb = $('gfSheetBox').querySelector('[data-act="keep"]');
    if (kb) kb.addEventListener('click', function (e) { e.stopPropagation(); act(function () { c.dis = true; toast(nameOf(id) + ' is Steadfast: opponents Disregard it until end of turn.'); }); closeSheet(); });
  }
  // Remove Shattered: the creature stays on the battlefield (a card saved
  // it, or the shatter was a slip). It stays exhausted unless you ready it.
  // The Bounty paid for it can be handed back.
  function unshatterSheet(id) {
    var c = G.cards[id], p = c.paid;
    var h = '<div class="gf-sheet-body"><h3>Remove Shattered from ' + esc(nameOf(id)) + '</h3>' +
      '<p>It stays where it is and won\'t fade at the end of the turn. Damage marks stay until end of turn.</p><div class="gf-group"><div>';
    if (p) h += btn('Remove, and ' + esc(G.seats[p.s].name) + ' gives back ' + p.n + ' ' + esc(p.r), 'us', ' data-back="1"');
    h += btn(p ? 'Remove, keep the Bounty paid' : 'Remove Shattered', 'us', ' data-back=""');
    h += btn('Remove, and ready it too', 'us', ' data-back="' + (p ? '1' : '') + '" data-ready="1"') + '</div></div></div>';
    openSheet(h);
    $('gfSheetBox').querySelectorAll('[data-act="us"]').forEach(function (bt) {
      bt.addEventListener('click', function (e) {
        e.stopPropagation();
        var back = !!bt.dataset.back, ready = !!bt.dataset.ready;
        act(function () {
          var msg = nameOf(id) + ' is no longer shattered';
          if (back && p) {
            if (p.r === 'Majesty') G.seats[p.s].majesty = Math.max(0, G.seats[p.s].majesty - p.n); else G.seats[p.s].res[p.r] -= p.n;
            msg += '; ' + G.seats[p.s].name + ' gives back ' + p.n + ' ' + p.r;
          }
          c.shat = false; c.paid = null;
          if (ready) c.ex = false;
          if (push && push.shattered) push.shattered = push.shattered.filter(function (x) { return x !== id; });
          toast(msg + '.');
        });
        closeSheet();
      });
    });
  }

  // ---- Picking targets and choices ----
  // No card logic: it only records what you picked (shown on the card's
  // sheet), and for a Quest, which creature it tracks.
  function startPick(id) {
    var card = info(id), quest = card && /\bQuest\b/.test(card.type);
    picking = { id: id, ids: [], quest: quest,
      prompt: quest ? 'tap the creature this Quest is for, then Done.' : 'tap its targets or choices on the table, then Done. (' + (card ? card.text.split('\n')[0] : '') + ')' };
    render();
    $('gfBar').scrollIntoView({ block: 'nearest' });
  }
  function finishPick(keep) {
    var p = picking; picking = null;
    if (!keep || !G.cards[p.id]) { render(); return; }
    act(function () {
      var c = G.cards[p.id];
      c.tg = p.ids.slice();
      if (p.quest) {
        c.track = p.ids[0] || null;
        toast(nameOf(p.id) + (c.track ? ' follows ' + nameOf(c.track) + ', now a ' + roleOf(info(p.id)) + '.' : ': no creature picked.'));
      } else if (p.ids.length) toast(nameOf(p.id) + ' picks ' + p.ids.map(nameOf).join(', ') + '.');
    });
  }

  // ---- Maneuver (Rules Bible VIII): any number of creatures you own,
  // from one lane to one other lane, to the back in the order you pick.
  // A48: Maneuver moves ONE creature you own to the back of another lane (no
  // pinning), or brings in your face-down Reserve creature: turned face up
  // and cast (pay, Bloom) to any spot in any lane. Either is your Rest.
  function maneuverSheet(s) {
    var seat = G.seats[s], mine = [];
    seat.lanes.forEach(function (ln, l) { ln.cards.forEach(function (id) { if (G.cards[id].owner === s && movable(id)) mine.push({ id: id, l: l }); }); });
    var amb = seat.reserve.filter(function (id) { return G.cards[id].amb; })[0];
    var h = '<div class="gf-sheet-body gf-wide"><h3>' + esc(seat.name) + ': Maneuver</h3>' +
      '<p class="gf-dim">Move one creature you own to the back of another lane. This is your Rest.</p>' +
      '<form id="gfManForm" class="gf-form"><label class="gf-full">Creature <select name="who">' +
      (mine.length ? mine.map(function (m) { return '<option value="' + m.id + '">' + esc(nameOf(m.id)) + ' (power ' + power(m.id) + ', lane ' + (m.l + 1) + ')</option>'; }).join('') : '<option value="">No creatures you own in a lane</option>') +
      '</select></label><label>To <select name="to"><option value="0">Lane 1</option><option value="1">Lane 2</option><option value="2">Lane 3</option></select></label>' +
      '<button class="btn" type="submit">Maneuver</button></form>';
    if (amb) {
      h += '<h3>Bring in the Reserve creature</h3><p class="gf-dim">' + esc(nameOf(amb)) + ' turns face up and is summoned (pay its cost, Bloom) to the spot you pick. This Deploy is your Rest.</p>' +
        '<form id="gfAmbForm" class="gf-form"><label>Lane <select name="l"><option value="0">Lane 1</option><option value="1">Lane 2</option><option value="2">Lane 3</option></select></label>' +
        '<label>Spot <select name="at"></select></label><button class="btn" type="submit">Bring it in</button></form>';
    }
    openSheet(h + '</div>');
    var f = $('gfManForm');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var id = f.who.value, to = +f.to.value, w = id && locate(id);
      if (!id || !w) { toast('No creature to move.'); return; }
      if (w.l === to) { toast(nameOf(id) + ' is already in lane ' + (to + 1) + '.'); return; }
      act(function () {
        move(id, { z: 'lane', s: s, l: to });
        useAct(s, 'rest');
        toast(seat.name + ' maneuvers ' + nameOf(id) + ' to the back of lane ' + (to + 1) + '.');
      });
      closeSheet();
    });
    var g = $('gfAmbForm');
    if (!g) return;
    function spots() {
      var cards = seat.lanes[+g.l.value].cards;
      g.at.innerHTML = '<option value="front">Front (Leader)</option>' + cards.slice(1).map(function (id) { return '<option value="' + id + '">In front of ' + esc(nameOf(id)) + '</option>'; }).join('') +
        (cards.length ? '<option value="back">Back</option>' : '');
    }
    g.l.addEventListener('change', spots);
    spots();
    g.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = g.at.value, dest = { z: 'lane', s: s, l: +g.l.value };
      if (v === 'front') dest.top = true; else if (v !== 'back') dest.before = v;
      if (castCard(amb, dest)) closeSheet();
    });
  }

  // ---- Dragging ----
  // Pointer events, so it works with a mouse, a pen or a finger. A drop on
  // a battlefield zone from a hand casts the card; anything else moves it.
  var drag = null, eatClick = false;
  function dropTarget(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el || !$('gfTable').contains(el)) return null;
    var p = el.closest('[data-pile]');
    if (p) return { z: p.dataset.pile, s: +p.dataset.seat, top: p.dataset.pile === 'dream', el: p };
    var z = el.closest('[data-zone]');
    if (!z) return null;
    var t = { z: z.dataset.zone, s: +z.dataset.seat, l: z.dataset.lane == null ? null : +z.dataset.lane, el: z };
    var onCard = el.closest('.gf-lane-cards .gf-card[data-id]');
    if (onCard && t.z === 'lane') t.before = onCard.dataset.id;
    return t;
  }
  $('gfTable').addEventListener('pointerdown', function (e) {
    var el = e.target.closest('.gf-card[data-id]');
    if (!el || picking || e.button > 0 || el.classList.contains('gf-anchor')) return;
    drag = { id: el.dataset.id, el: el, x: e.clientX, y: e.clientY, pid: e.pointerId, on: false };
  });
  document.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (dx * dx + dy * dy < 64) return;
      drag.on = true;
      var r = drag.el.getBoundingClientRect();
      drag.ghost = drag.el.cloneNode(true);
      drag.ghost.classList.add('gf-ghost');
      drag.ghost.style.width = r.width + 'px';
      drag.ox = drag.x - r.left; drag.oy = drag.y - r.top;
      document.body.appendChild(drag.ghost);
      drag.el.classList.add('gf-dragging');
    }
    e.preventDefault();
    drag.ghost.style.transform = 'translate(' + (e.clientX - drag.ox) + 'px,' + (e.clientY - drag.oy) + 'px)';
    var t = dropTarget(e.clientX, e.clientY), hot = t && t.el;
    if (drag.hot !== hot) { if (drag.hot) drag.hot.classList.remove('gf-hot'); if (hot) hot.classList.add('gf-hot'); drag.hot = hot; }
  }, { passive: false });
  function endDrag(e, drop) {
    if (!drag || e.pointerId !== drag.pid) return;
    var d = drag; drag = null;
    if (!d.on) return;
    eatClick = true; setTimeout(function () { eatClick = false; }, 0);
    d.ghost.remove(); d.el.classList.remove('gf-dragging');
    if (d.hot) d.hot.classList.remove('gf-hot');
    if (!drop || !G.cards[d.id]) return;
    var t = dropTarget(e.clientX, e.clientY);
    if (!t) return;
    var from = locate(d.id);
    if (!from) return;
    var dest = { z: t.z, s: t.s, l: t.l, top: t.top, before: t.before };
    if (t.z === 'hand' || t.z === 'dream' || t.z === 'fade' || t.z === 'obl') dest.s = null;
    if (from.z === t.z && from.s === t.s && from.l === t.l && !t.before) return;
    if (from.z === 'hand' && BATTLEFIELD[t.z] && !G.cards[d.id].fig) castCard(d.id, dest);
    else act(function () { move(d.id, dest); });
  }
  document.addEventListener('pointerup', function (e) { endDrag(e, true); });
  document.addEventListener('pointercancel', function (e) { endDrag(e, false); });
  $('gfTable').addEventListener('click', function (e) { if (eatClick) { e.stopPropagation(); e.preventDefault(); eatClick = false; } }, true);

  function toast(msg) {
    var el = $('gfToast');
    if (!el) { el = document.createElement('div'); el.id = 'gfToast'; el.className = 'gf-toast'; el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
    el.textContent = msg; el.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('show'); }, 3200);
  }

  function showGame() { $('gfSetup').hidden = true; $('gfGame').hidden = false; render(); $('gfGame').scrollIntoView(); }
  $('gfStart').addEventListener('click', function () {
    var choices = deckChoices(), pick = function (s) { var k = $('gfDeck' + s).value; return (choices.filter(function (c) { return c.key === k; })[0] || {}).deck; };
    var a = pick(0), b = pick(1);
    if (!a || !b) { say('Pick a deck for each seat.', true); return; }
    if (load(GAME_KEY) && !window.confirm('Start a new game? The saved game will be replaced.')) return;
    newGame([a, b]); commit(); showGame();
  });
  $('gfResume').addEventListener('click', function () {
    var g = load(GAME_KEY); if (!g || !g.seats) return;
    G = g; undo = []; showGame();
  });

  // ================= Format =================
  // Which sets the table loads (card-sets.js). Cards outside the format are
  // left out of the deck when the game starts; the note says which.
  function pickedDeck(s) {
    var k = $('gfDeck' + s).value;
    return (deckChoices().filter(function (c) { return c.key === k; })[0] || {}).deck;
  }
  function poolNote() {
    var f = S.format(), lines = [];
    [0, 1].forEach(function (s) {
      var d = pickedDeck(s); if (!d) return;
      var out = S.split(D.resolve(d).entries).out;
      if (out.length) lines.push('Seat ' + (s + 1) + ': ' + D.total(out) + ' card' + (D.total(out) === 1 ? '' : 's') + ' outside the ' + f.name +
        ' format will be left out (' + out.map(function (e) { return e.qty + ' ' + e.card.name; }).join(', ') + ').');
    });
    $('gfPool').textContent = lines.join(' ');
    $('gfPool').hidden = !lines.length;
  }
  S.picker($('gfFormat'), poolNote);
  $('gfDeck0').addEventListener('change', poolNote);
  $('gfDeck1').addEventListener('change', poolNote);

  fillSetup();
})();
