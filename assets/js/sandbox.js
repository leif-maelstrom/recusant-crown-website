// Sandbox Table (sandbox.html): Magi's own offline table for playing out
// turns by hand while trying rules changes in your head. It is the Solo Table
// with the rules taken out: no pushes, casting, payments, card scripts or
// help text. It holds the cards where you put them and keeps the numbers you
// set, nothing more.
//
//   - tap a card to see it large with its text, then change its power and
//     counters, exhaust it, turn it face down, nudge it within its lane, or
//     send it anywhere
//   - hold a card (or drag with a mouse) to drag it to a lane, zone or pile
//   - tap a seat's numbers to change Majesty, Madness and resources
//   - tap a pile for draw, shuffle, look at the top, search
//
// Two bookkeeping habits stay because they are what the physical cards do:
// counters and marks fall off a card that leaves the battlefield, and a
// figment (token) stops existing when it leaves the battlefield.
//
// The game is plain JSON in localStorage with an undo history. Saved decks
// are shared with the Solo Table (same storage key). sandbox-sw.js makes the
// page work offline; the Offline panel can save every card's art ahead of
// time, scaled down so the whole set stays around 25 MB.
(function () {
  'use strict';
  var D = window.RC_DECK, R = window.RC_RENDER;
  var S = window.RC_SETS;
  var CARDS = window.RC_CARDS || [], STARTERS = window.RC_STARTER_DECKS || [];
  var byNum = {};
  CARDS.forEach(function (c) { byNum[c.number] = c; });

  var GAME_KEY = 'rc-sandbox-game-v1', PREFS_KEY = 'rc-sandbox-prefs-v1';
  var DECKS_KEY = 'rc-goldfish-decks-v1', DRAFT_KEY = 'rc-deck-draft-v1';
  var ART_CACHE = 'rc-sandbox-art';
  var TRACKERS = ['Majesty', 'Madness', 'Insight', 'Resolve', 'Ink', 'Light', 'Essence'];
  var TRK_SHORT = { Majesty: 'Maj', Madness: 'Mad', Insight: 'Ins', Resolve: 'Res', Ink: 'Ink', Light: 'Lgt', Essence: 'Ess' };
  var PILES = ['dream', 'fade', 'obl'];
  var FIELD = { lane: 1, bg: 1, anchor: 1, spell: 1, reserve: 1 };
  var ZONE_NAME = { hand: 'Hand', dream: 'Dream', fade: 'Fade', obl: 'Oblivion', spell: 'Spell zone', reserve: 'Reserve', anchor: 'Anchor', lane: 'Lane', bg: 'Battleground' };
  var FACTIONS = ['Dream', 'Resolve', 'Dark', 'Light', 'Essence'];

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function store(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* private mode */ } }
  function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function clamp(n, lo, hi) { n = parseInt(n, 10); return isNaN(n) ? lo : Math.max(lo, Math.min(hi, n)); }
  function toast(msg) {
    var el = $('sbToast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  var prefs = Object.assign({ stack: true, size: 'm', peek: false, autoSpin: true }, load(PREFS_KEY) || {});
  function savePrefs() { store(PREFS_KEY, prefs); applyPrefs(); }
  function applyPrefs() {
    document.body.dataset.size = prefs.size;
    document.body.classList.toggle('sb-spread', !prefs.stack);
  }
  applyPrefs();

  // ================= Decks =================
  function savedDecks() { return load(DECKS_KEY) || []; }
  function deckChoices() {
    var list = STARTERS.map(function (d) { return { key: 's:' + d.id, name: d.name + ' (' + d.faction + ')', deck: d }; });
    savedDecks().forEach(function (d, i) { list.push({ key: 'u:' + i, name: d.name + ' (yours)', deck: d }); });
    return list;
  }
  function say(msg, bad) { var el = $('sbSay'); el.textContent = msg; el.className = bad ? 'sb-bad' : 'sb-dim'; }
  function fillSetup() {
    var choices = deckChoices(), last = prefs.lastDecks || [];
    [0, 1].forEach(function (s) {
      var sel = $('sbDeck' + s), keep = sel.value || last[s];
      sel.innerHTML = choices.map(function (c) { return '<option value="' + esc(c.key) + '">' + esc(c.name) + '</option>'; }).join('');
      if (keep && choices.some(function (c) { return c.key === keep; })) sel.value = keep;
      else if (choices.length) sel.value = choices[Math.min(s, choices.length - 1)].key;
    });
    var names = prefs.names || [];
    [0, 1].forEach(function (s) { if (!$('sbName' + s).value && names[s]) $('sbName' + s).value = names[s]; });
    var saved = savedDecks();
    $('sbSaved').innerHTML = saved.length ? saved.map(function (d, i) {
      var n = D.total(D.resolve(d).entries);
      return '<li><span>' + esc(d.name) + ' <small>(' + n + ')</small></span><button class="sb-mini" data-del="' + i + '" type="button">Delete</button></li>';
    }).join('') : '<li class="sb-dim">No saved decks yet.</li>';
    $('sbDraft').hidden = !load(DRAFT_KEY);
    $('sbResume').hidden = !load(GAME_KEY);
    poolNote();
  }
  // Which sets the table loads (card-sets.js). Cards outside the format are
  // left out of the deck when the game starts; the note says which.
  function poolNote() {
    var f = S.format(), choices = deckChoices(), lines = [];
    [0, 1].forEach(function (s) {
      var k = $('sbDeck' + s).value, ch = choices.filter(function (c) { return c.key === k; })[0];
      if (!ch) return;
      var out = S.split(D.resolve(ch.deck).entries).out, n = D.total(out);
      if (n) lines.push('Seat ' + (s + 1) + ': ' + n + ' card' + (n === 1 ? '' : 's') + ' outside the ' + f.name + ' format left out (' +
        out.map(function (e) { return e.qty + ' ' + e.card.name; }).join(', ') + ').');
    });
    $('sbPool').textContent = lines.join(' ');
    $('sbPool').hidden = !lines.length;
  }
  S.picker($('sbFormat'), poolNote);
  $('sbDeck0').addEventListener('change', poolNote);
  $('sbDeck1').addEventListener('change', poolNote);
  function addDeck(deck, name) {
    var r = D.resolve(deck);
    if (!r.entries.length) { say('None of those cards are in the current set.', true); return; }
    var clean = { name: (name || deck.name || 'My deck').trim(), cards: r.entries.map(function (e) { return { qty: e.qty, number: e.card.number, name: e.card.name }; }) };
    var list = savedDecks(), at = -1;
    list.forEach(function (d, i) { if (d.name === clean.name) at = i; });
    if (at >= 0) list[at] = clean; else list.push(clean);
    store(DECKS_KEY, list);
    say('Saved ' + clean.name + ' (' + D.total(r.entries) + ' cards)' + (r.missing.length ? '. Not found: ' + r.missing.map(function (m) { return m.name || '#' + m.number; }).join(', ') : '.'), !!r.missing.length);
    fillSetup();
    $('sbDeck0').value = 'u:' + (at >= 0 ? at : list.length - 1);
  }
  function readDeckText(text) {
    text = String(text || '').trim();
    var hash = text.indexOf('#') > 0 && /[#&]c=/.test(text) ? text.slice(text.indexOf('#')) : null;
    if (hash) { var linked = D.fromLink(hash); if (linked) return linked; }
    return D.parse(text);
  }
  $('sbSave').addEventListener('click', function () {
    try { addDeck(readDeckText($('sbPaste').value), $('sbDeckName').value); $('sbPaste').value = ''; $('sbDeckName').value = ''; }
    catch (err) { say(err.message, true); }
  });
  $('sbFile').addEventListener('change', function () {
    var f = this.files[0]; if (!f) return;
    f.text().then(function (t) { try { addDeck(D.parse(t), $('sbDeckName').value); } catch (err) { say(err.message, true); } });
    this.value = '';
  });
  $('sbDraft').addEventListener('click', function () { var d = load(DRAFT_KEY); if (d) addDeck(d, $('sbDeckName').value || d.name); });
  $('sbSaved').addEventListener('click', function (e) {
    var b = e.target.closest('[data-del]'); if (!b) return;
    var list = savedDecks(), d = list[+b.dataset.del];
    if (!d || !window.confirm('Delete ' + d.name + ' from this device?')) return;
    list.splice(+b.dataset.del, 1); store(DECKS_KEY, list); say('Deleted ' + d.name + '.'); fillSetup();
  });

  // ================= Game state =================
  // G.cards[id] = { id, owner, num | fig:{ name, power, faction, num? },
  //                 ex (exhausted), down (face down), pc (power change),
  //                 ctr: { name: n }, note }
  // Battlefield zones belong to the controlling seat; hand, Dream, Fade and
  // Oblivion always to the owner.
  var G = null, undo = [];

  function emptySeat(name, lanes) {
    var t = {}; TRACKERS.forEach(function (k) { t[k] = 0; });
    var seat = { name: name, dream: [], hand: [], fade: [], obl: [], spell: [], reserve: [], lanes: [], t: t };
    for (var l = 0; l < lanes; l++) seat.lanes.push({ anchors: [], cards: [], bg: [] });
    return seat;
  }
  function newGame(opts) {
    G = { v: 1, seq: 0, turn: 1, active: 0, view: 0, lanes: opts.lanes, format: S.current(), cards: {}, seats: [] };
    opts.decks.forEach(function (deck, s) {
      var seat = emptySeat(opts.names[s] || deck.name || 'Seat ' + (s + 1), opts.lanes);
      S.split(D.resolve(deck).entries).keep.forEach(function (e) {
        for (var i = 0; i < e.qty; i++) { var id = 'c' + (++G.seq); G.cards[id] = { id: id, num: e.card.number, owner: s }; seat.dream.push(id); }
      });
      shuffle(seat.dream);
      for (var a = 0; a < opts.anchors * opts.lanes; a++) {
        if (!seat.dream.length) break;
        var aid = seat.dream.shift(); G.cards[aid].down = true; seat.lanes[a % opts.lanes].anchors.push(aid);
      }
      for (var h = 0; h < opts.hand && seat.dream.length; h++) seat.hand.push(seat.dream.shift());
      G.seats.push(seat);
    });
    G.active = G.view = opts.first === 'r' ? (Math.random() < 0.5 ? 0 : 1) : +opts.first;
    undo = [];
    toast(G.seats[G.active].name + ' goes first.');
  }

  function snap() { undo.push(JSON.stringify(G)); if (undo.length > 60) undo.shift(); }
  function commit() { store(GAME_KEY, G); render(); refreshSheet(); }
  function act(fn) { snap(); fn(); commit(); }

  function info(id) { var c = G.cards[id]; return byNum[c.fig ? c.fig.num : c.num] || null; }
  function nameOf(id) { var c = G.cards[id]; return c.fig ? c.fig.name : (info(id) || {}).name || '?'; }
  function isCreature(id) { var c = G.cards[id]; return !!c.fig || (info(id) || {}).kind === 'Entity'; }
  function basePower(id) {
    var c = G.cards[id];
    if (c.fig) return Number(c.fig.power) || 0;
    var p = (info(id) || {}).power;
    return typeof p === 'number' ? p : (parseInt(p, 10) || 0);
  }
  function power(id) { return basePower(id) + (G.cards[id].pc || 0); }

  function locate(id) {
    for (var s = 0; s < G.seats.length; s++) {
      var seat = G.seats[s], zs = ['hand', 'dream', 'fade', 'obl', 'spell', 'reserve'];
      for (var i = 0; i < zs.length; i++) if (seat[zs[i]].indexOf(id) >= 0) return { s: s, z: zs[i], list: seat[zs[i]] };
      for (var l = 0; l < seat.lanes.length; l++) {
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
  // dest = { z, s (controller, battlefield only), l, top, before }
  function move(id, dest) {
    var c = G.cards[id], from = locate(id);
    if (from) from.list.splice(from.list.indexOf(id), 1);
    if (!FIELD[dest.z]) {
      if (c.fig) { delete G.cards[id]; toast(c.fig.name + ' (figment) is gone.'); return; }
      c.ex = false; c.down = false; c.pc = 0; c.ctr = null; c.note = '';
    }
    if (dest.z === 'anchor') c.down = true;
    else if (from && from.z === 'anchor') c.down = false;
    var s = FIELD[dest.z] ? (dest.s == null ? c.owner : dest.s) : c.owner;
    var list = listFor(s, dest.z, dest.l);
    var at = dest.before ? list.indexOf(dest.before) : -1;
    if (at >= 0) list.splice(at, 0, id); else if (dest.top) list.unshift(id); else list.push(id);
  }
  function draw(s, n) {
    var seat = G.seats[s], got = 0;
    for (var i = 0; i < (n || 1); i++) { if (!seat.dream.length) break; seat.hand.push(seat.dream.shift()); got++; }
    if (got < (n || 1)) toast(seat.name + '’s Dream is empty.');
    return got;
  }

  // ================= Thumbnails =================
  // Small renders for the table, made one or two at a time and let go once
  // off the table, so a phone keeps its memory (same as the Solo Table).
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

  // ================= Table =================
  var shown = {};
  function chipsFor(id) {
    var c = G.cards[id], out = '';
    if (c.ex) out += '<span class="sb-chip sb-exchip">Exh</span>';
    Object.keys(c.ctr || {}).forEach(function (k) { if (c.ctr[k]) out += '<span class="sb-chip">' + esc(k) + ' ' + c.ctr[k] + '</span>'; });
    if (c.fig) out += '<span class="sb-chip sb-figchip">' + (c.fig.num ? 'Copy' : 'Figment') + '</span>';
    if (c.note) out += '<span class="sb-chip sb-notechip">' + esc(c.note) + '</span>';
    return out;
  }
  function cardHtml(id, opts) {
    var c = G.cards[id]; opts = opts || {};
    var cls = 'sb-card' + (c.ex ? ' sb-ex' : '') + (opts.cls ? ' ' + opts.cls : '');
    var face, num = c.fig ? c.fig.num : c.num;
    if (c.down && !opts.reveal) face = '<div class="sb-back"></div>';
    else if (num) { shown[num] = 1; face = '<img data-num="' + num + '" alt="' + esc(nameOf(id)) + '">'; }
    else face = '<div class="sb-fig sb-f-' + esc(c.fig.faction) + '"><b>' + esc(c.fig.name) + '</b><span>Figment</span></div>';
    var pow = '';
    if (isCreature(id) && !(c.down && !opts.reveal) && !opts.noPow) {
      pow = '<span class="sb-pow' + (c.pc > 0 ? ' up' : c.pc < 0 ? ' down' : '') + '">' + power(id) + '</span>';
    }
    var chips = opts.noChips ? '' : chipsFor(id);
    var help = !(c.down && !opts.reveal) && info(id) && window.RC_HELP ? ' title="' + esc(RC_HELP.hover(info(id))) + '"' : '';
    return '<button type="button" class="' + cls + '" data-id="' + id + '"' + help + '>' + face + pow + (chips ? '<span class="sb-chips">' + chips + '</span>' : '') + '</button>';
  }
  function laneTotal(s, l) {
    return G.seats[s].lanes[l].cards.reduce(function (n, id) {
      var c = G.cards[id]; return n + (c.ex || c.down || !isCreature(id) ? 0 : power(id));
    }, 0);
  }
  function headHtml(s, near) {
    var seat = G.seats[s];
    var trk = TRACKERS.map(function (k) {
      return '<span class="sb-trk sb-t-' + k + '"><small>' + TRK_SHORT[k] + '</small>' + seat.t[k] + '</span>';
    }).join('');
    Object.keys(seat.x || {}).forEach(function (k) { trk += '<span class="sb-trk"><small>' + esc(k.slice(0, 4)) + '</small>' + seat.x[k] + '</span>'; });
    var piles = PILES.map(function (z) {
      return '<button type="button" class="sb-pile" data-pile="' + z + '" data-seat="' + s + '"><small>' + ZONE_NAME[z] + '</small>' + seat[z].length + '</button>';
    }).join('');
    if (!near) piles = '<button type="button" class="sb-pile" data-pile="hand" data-seat="' + s + '"><small>Hand</small>' + seat.hand.length + '</button>' + piles;
    return '<div class="sb-head">' +
      '<button type="button" class="sb-name' + (G.active === s ? ' sb-turn' : '') + '" data-seatmenu="' + s + '">' + esc(seat.name) + '</button>' +
      '<button type="button" class="sb-trks" data-seatmenu="' + s + '" aria-label="Change ' + esc(seat.name) + '’s numbers">' + trk + '</button>' +
      '<div class="sb-piles">' + piles + (near ? '<button type="button" class="sb-btn sb-draw" data-draw="' + s + '">Draw</button>' : '') + '</div></div>';
  }
  function zonesHtml(s) {
    var seat = G.seats[s];
    return '<div class="sb-zones">' + ['spell', 'reserve'].map(function (z) {
      return '<div class="sb-zone" data-zone="' + z + '" data-seat="' + s + '"><h4>' + ZONE_NAME[z] + '</h4><div class="sb-strip">' +
        seat[z].map(function (id) { return cardHtml(id); }).join('') + '</div></div>';
    }).join('') + '</div>';
  }
  function lanesHtml(s, near) {
    var seat = G.seats[s], n = seat.lanes.length, order = [];
    for (var i = 0; i < n; i++) order.push(G.view === 0 ? i : n - 1 - i);
    return '<div class="sb-lanes" style="--n:' + n + '">' + order.map(function (l) {
      var ln = seat.lanes[l];
      var cards = ln.cards.slice();
      if (!near) cards.reverse();   // the front of the lane faces the middle of the table
      var stack = '<div class="sb-stack">' + cards.map(function (id) { return cardHtml(id); }).join('') + '</div>';
      var bg = ln.bg.length ? '<div class="sb-bgz" data-zone="bg" data-seat="' + s + '" data-lane="' + l + '">' + ln.bg.map(function (id) { return cardHtml(id, { cls: 'sb-bgcard' }); }).join('') + '</div>' : '';
      var anchors = '<div class="sb-anchors" data-zone="anchor" data-seat="' + s + '" data-lane="' + l + '">' +
        ln.anchors.map(function (id) { return cardHtml(id, { cls: 'sb-anchor', noChips: true }); }).join('') +
        (ln.anchors.length ? '' : '<span class="sb-dim">no anchors</span>') + '</div>';
      var label = '<div class="sb-lanelabel">L' + (l + 1) + ' <b>' + laneTotal(s, l) + '</b></div>';
      var inner = near ? label + stack + bg + anchors : anchors + bg + stack + label;
      return '<div class="sb-lane" data-zone="lane" data-seat="' + s + '" data-lane="' + l + '">' + inner + '</div>';
    }).join('') + '</div>';
  }
  function handHtml(s) {
    var seat = G.seats[s];
    return '<div class="sb-hand" data-zone="hand" data-seat="' + s + '"><h4>Hand ' + seat.hand.length + '</h4><div class="sb-strip">' +
      seat.hand.map(function (id) { return cardHtml(id, { noPow: true, noChips: true }); }).join('') + '</div></div>';
  }
  function render() {
    if (!G) return;
    shown = {};
    var near = G.view, far = 1 - near;
    $('sbBar').innerHTML =
      '<span class="sb-turnno">T' + G.turn + ' · <b>' + esc(G.seats[G.active].name) + '</b></span>' +
      '<button type="button" class="sb-btn" data-bar="undo"' + (undo.length ? '' : ' disabled') + '>Undo</button>' +
      '<button type="button" class="sb-btn" data-bar="end">End turn</button>' +
      '<button type="button" class="sb-btn" data-bar="spin" aria-label="Spin the table">Spin</button>' +
      '<button type="button" class="sb-btn" data-rbq="" aria-label="Rulebook">Rules</button>' +
      '<button type="button" class="sb-btn" data-bar="menu" aria-label="Menu">&#9776;</button>';
    $('sbTable').innerHTML =
      '<div class="sb-seat sb-far">' + (prefs.peek ? handHtml(far) : '') + headHtml(far, false) + zonesHtml(far) + lanesHtml(far, false) + '</div>' +
      '<div class="sb-mid"></div>' +
      '<div class="sb-seat sb-near">' + lanesHtml(near, true) + zonesHtml(near) + headHtml(near, true) + handHtml(near) + '</div>';
    paintImages($('sbTable'));
    prune(shown);
  }

  // ================= Sheets =================
  var sheet = null;   // { kind: 'card'|'seat'|'pile'|'menu'|..., ... }
  function openSheet(kind, data, top, body) {
    sheet = Object.assign({ kind: kind }, data);
    var box = $('sbSheetBox');
    box.innerHTML = '<button type="button" class="sb-close" data-close aria-label="Close">&times;</button>' +
      '<div id="sbSheetTop">' + (top || '') + '</div><div id="sbSheetBody">' + (body || '') + '</div>';
    $('sbSheet').hidden = false;
    document.body.classList.add('sb-locked');
    box.scrollTop = 0;
    paintImages(box);
  }
  function closeSheet() {
    $('sbSheet').hidden = true; $('sbSheetBox').innerHTML = ''; sheet = null;
    document.body.classList.remove('sb-locked');
  }
  function refreshSheet() {
    if (!sheet || $('sbSheet').hidden) return;
    var body = $('sbSheetBody'); if (!body) return;
    if (sheet.kind === 'card') {
      if (!G.cards[sheet.id]) { closeSheet(); return; }
      body.innerHTML = cardControls(sheet.id);
    } else if (sheet.kind === 'seat') body.innerHTML = seatControls(sheet.s);
    else if (sheet.kind === 'pile') body.innerHTML = pileControls(sheet.s, sheet.z, sheet.n);
    else if (sheet.kind === 'menu') body.innerHTML = menuControls();
    paintImages(body);
  }
  $('sbSheet').addEventListener('click', function (e) { if (e.target === this || e.target.closest('[data-close]')) closeSheet(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheet) closeSheet(); });

  function b(label, a, extra, cls) { return '<button type="button" class="sb-btn' + (cls ? ' ' + cls : '') + '" data-a="' + a + '"' + (extra || '') + '>' + label + '</button>'; }
  function stepper(key, label, val, extra) {
    return '<div class="sb-stepper"><button type="button" data-a="step" data-k="' + esc(key) + '" data-d="-1"' + (extra || '') + ' aria-label="Less ' + esc(label) + '">&minus;</button>' +
      '<span><small>' + esc(label) + '</small><b>' + val + '</b></span>' +
      '<button type="button" data-a="step" data-k="' + esc(key) + '" data-d="1"' + (extra || '') + ' aria-label="More ' + esc(label) + '">+</button></div>';
  }

  // ---- Card sheet ----
  function richText(t) {
    return esc(t).replace(/\{([A-Za-z ]+?)\s*(\d*|X)\}/g, function (m, k, n) { return '<span class="sb-tok">' + k + (n ? ' ' + n : '') + '</span>'; });
  }
  function cardSheet(id) {
    var c = G.cards[id], card = info(id), top;
    if (card) {
      top = '<div class="sb-big"><img id="sbBigImg" alt="' + esc(card.name) + '"></div>';
      var stats = [];
      if (card.cost != null) stats.push('Cost ' + esc(card.cost));
      if (card.bloom != null && card.kind === 'Entity') stats.push('Bloom ' + esc(card.bloom));
      if (card.power != null && card.kind === 'Entity') stats.push('Power ' + esc(card.power));
      if (card.bounty != null && card.kind === 'Entity') stats.push('Bounty ' + richText(card.bounty));
      top += '<div class="sb-text"><h3>' + esc(card.name) + '</h3><p class="sb-type">' + esc(card.faction) + ' ' + esc(card.kind) + ' · ' + esc(card.type) + '</p>' +
        '<p class="sb-stats">' + stats.join(' · ') + '</p><p>' + richText(card.text || '') + '</p>' +
        (window.RC_HELP ? RC_HELP.readHtml(card) : '') + '</div>';   // plain words, keyword reminders, rulebook
    } else {
      top = '<div class="sb-text"><h3>' + esc(c.fig.name) + '</h3><p class="sb-type">' + esc(c.fig.faction) + ' figment · power ' + esc(c.fig.power) + '</p></div>';
    }
    openSheet('card', { id: id, side: null }, top, cardControls(id));
    if (card) R.url(card).then(function (u) { var img = $('sbBigImg'); if (img) img.src = u; }, function () { var img = $('sbBigImg'); if (img) img.src = card.image; });
  }
  function cardControls(id) {
    var c = G.cards[id], at = locate(id);
    if (!at) return '';
    var seat = G.seats[at.s], pos = at.list.indexOf(id), where;
    if (FIELD[at.z]) {
      where = seat.name + '’s ' + ZONE_NAME[at.z] + (at.l != null ? ' ' + (at.l + 1) : '');
      if (at.z === 'lane') where += ' · ' + (pos === 0 ? 'front' : 'position ' + (pos + 1)) + ' of ' + at.list.length;
    } else {
      where = seat.name + '’s ' + ZONE_NAME[at.z] + (at.z === 'dream' ? ' · ' + (pos + 1) + ' from the top' : '');
    }
    if (c.owner !== at.s) where += ' (owned by ' + G.seats[c.owner].name + ')';
    var out = '<p class="sb-where">' + esc(where) + '</p>';
    var onField = !!FIELD[at.z];

    if (onField) {
      out += '<div class="sb-grid2">' + stepper('pc', 'Power' + (c.pc ? ' (' + (c.pc > 0 ? '+' : '') + c.pc + ')' : ''), power(id)) +
        '<div class="sb-col">' + b(c.ex ? 'Ready' : 'Exhaust', 'ex', '', c.ex ? 'sb-on' : '') + b(c.down ? 'Turn face up' : 'Turn face down', 'down') + '</div></div>';
      var ctr = c.ctr || {};
      var keys = Object.keys(ctr);
      out += '<div class="sb-ctrs">' + keys.map(function (k) { return stepper('ctr:' + k, k, ctr[k]); }).join('') + '</div>';
      out += '<div class="sb-row sb-wrap">' + ['Doom', 'Counter', 'Life'].filter(function (k) { return !(k in ctr); }).map(function (k) { return b('+ ' + k, 'addctr', ' data-k="' + k + '"', 'sb-small'); }).join('') +
        b('+ Other…', 'addctr', ' data-k=""', 'sb-small') + '</div>';
      out += '<label class="sb-note">Note <input type="text" id="sbNote" maxlength="40" value="' + esc(c.note || '') + '" placeholder="e.g. Shattered, Role: Sage"></label>';
    }
    if (at.z === 'lane' || at.z === 'spell' || at.z === 'reserve' || at.z === 'hand' || at.z === 'anchor') {
      out += '<h4>Position</h4><div class="sb-row sb-wrap">' + b('To front', 'pos', ' data-p="first"') + b('Forward', 'pos', ' data-p="-1"') + b('Back', 'pos', ' data-p="1"') + b('To back', 'pos', ' data-p="last"') + '</div>';
    }

    // Destinations. Battlefield zones can be on either side; the rest are always the owner's.
    var side = sheet && sheet.side != null ? sheet.side : (onField ? at.s : c.owner);
    var n = G.seats[side].lanes.length, laneBtns = '', bgBtns = '', ancBtns = '';
    for (var l = 0; l < n; l++) {
      laneBtns += b('L' + (l + 1), 'to', ' data-z="lane" data-l="' + l + '"');
      bgBtns += b('L' + (l + 1), 'to', ' data-z="bg" data-l="' + l + '"');
      ancBtns += b('L' + (l + 1), 'to', ' data-z="anchor" data-l="' + l + '"');
    }
    out += '<h4>Move to</h4><div class="sb-seg">' + [0, 1].map(function (s) {
      return '<button type="button" data-a="side" data-s="' + s + '" class="' + (s === side ? 'sb-on' : '') + '">' + esc(G.seats[s].name) + '’s side</button>';
    }).join('') + '</div>' +
      '<div class="sb-dest"><span>Lane (back)</span><div class="sb-row">' + laneBtns + '</div></div>' +
      '<div class="sb-dest"><span>Lane (front)</span><div class="sb-row">' + laneBtns.replace(/data-z="lane"/g, 'data-z="lane" data-front="1"') + '</div></div>' +
      '<div class="sb-dest"><span>Battleground</span><div class="sb-row">' + bgBtns + '</div></div>' +
      '<div class="sb-dest"><span>Anchor</span><div class="sb-row">' + ancBtns + '</div></div>' +
      '<div class="sb-row sb-wrap">' + b('Spell zone', 'to', ' data-z="spell"') + b('Reserve', 'to', ' data-z="reserve"') + '</div>' +
      '<h4>' + esc(G.seats[c.owner].name) + '’s cards</h4><div class="sb-row sb-wrap">' +
      b('Hand', 'to', ' data-z="hand"') + b('Dream top', 'to', ' data-z="dream" data-top="1"') + b('Dream bottom', 'to', ' data-z="dream"') +
      b('Fade', 'to', ' data-z="fade"') + b('Oblivion', 'to', ' data-z="obl"') + '</div>';
    out += '<div class="sb-row sb-wrap sb-tail">' + (info(id) ? b('Make a copy (figment)', 'copy', '', 'sb-small') : '') + '</div>';
    return out;
  }
  function cardAction(id, el) {
    var c = G.cards[id], a = el.dataset.a, at = locate(id);
    if (a === 'side') { sheet.side = +el.dataset.s; refreshSheet(); return; }
    if (a === 'step') {
      var k = el.dataset.k, d = +el.dataset.d;
      act(function () {
        if (k === 'pc') c.pc = (c.pc || 0) + d;
        else { var name = k.slice(4); c.ctr = c.ctr || {}; c.ctr[name] = Math.max(0, (c.ctr[name] || 0) + d); }
      });
      return;
    }
    if (a === 'addctr') {
      var key = el.dataset.k || (window.prompt('Counter name') || '').trim().slice(0, 16);
      if (!key) return;
      act(function () { c.ctr = c.ctr || {}; c.ctr[key] = (c.ctr[key] || 0) + 1; });
      return;
    }
    if (a === 'ex') { act(function () { c.ex = !c.ex; }); return; }
    if (a === 'down') { act(function () { c.down = !c.down; }); return; }
    if (a === 'pos') {
      act(function () {
        var list = at.list, i = list.indexOf(id), p = el.dataset.p, j;
        j = p === 'first' ? 0 : p === 'last' ? list.length - 1 : Math.max(0, Math.min(list.length - 1, i + (+p)));
        list.splice(i, 1); list.splice(j, 0, id);
      });
      return;
    }
    if (a === 'to') {
      var z = el.dataset.z, side = sheet.side != null ? sheet.side : (FIELD[at.z] ? at.s : c.owner);
      var dest = { z: z, s: FIELD[z] ? side : null, l: el.dataset.l == null ? null : +el.dataset.l, top: !!el.dataset.top || !!el.dataset.front };
      act(function () { move(id, dest); });
      var label = ZONE_NAME[z] + (dest.l != null ? ' ' + (dest.l + 1) : '');
      toast(nameOf(id) + ' → ' + (FIELD[z] ? G.seats[side].name + '’s ' : '') + label + (z === 'dream' ? (dest.top ? ' (top)' : ' (bottom)') : ''));
      closeSheet();
      return;
    }
    if (a === 'copy') {
      act(function () {
        var nid = 'c' + (++G.seq), card = info(id);
        G.cards[nid] = { id: nid, owner: at.s, fig: { name: card.name, power: card.power, faction: card.faction, num: card.number } };
        var fieldDest = FIELD[at.z] ? { z: at.z, s: at.s, l: at.l } : { z: 'lane', s: at.s, l: 0 };
        listFor(fieldDest.s, fieldDest.z, fieldDest.l).push(nid);
      });
      toast('Copy made.');
      closeSheet();
    }
  }

  // ---- Seat sheet ----
  function seatControls(s) {
    var seat = G.seats[s];
    var out = '<div class="sb-steps">' + TRACKERS.map(function (k) { return stepper('t:' + k, k, seat.t[k], ' data-s="' + s + '"'); }).join('') +
      Object.keys(seat.x || {}).map(function (k) { return stepper('x:' + k, k, seat.x[k], ' data-s="' + s + '"'); }).join('') + '</div>';
    out += '<div class="sb-row sb-wrap">' + b('+ Tracker…', 'addtrk', ' data-s="' + s + '"', 'sb-small') + b('Zero resources', 'zero', ' data-s="' + s + '"', 'sb-small') + '</div>';
    out += '<h4>Cards</h4><div class="sb-row sb-wrap">' + b('Draw', 'sdraw', ' data-s="' + s + '"') + b('Ready all', 'ready', ' data-s="' + s + '"') + b('Exhaust all', 'exall', ' data-s="' + s + '"') +
      b('Shuffle Dream', 'shuf', ' data-s="' + s + '"') + b('Show hand', 'showhand', ' data-s="' + s + '"') + '</div>';
    out += '<h4>Make a figment</h4><div class="sb-figform">' +
      '<input id="sbFigName" type="text" maxlength="30" placeholder="Name" value="Figment">' +
      '<input id="sbFigPow" type="number" inputmode="numeric" value="1" aria-label="Power">' +
      '<select id="sbFigFac">' + FACTIONS.map(function (f) { return '<option>' + f + '</option>'; }).join('') + '</select>' +
      '<select id="sbFigLane">' + seat.lanes.map(function (x, l) { return '<option value="' + l + '">Lane ' + (l + 1) + '</option>'; }).join('') + '<option value="reserve">Reserve</option></select>' +
      b('Make', 'fig', ' data-s="' + s + '"', 'sb-primary') + '</div>';
    out += '<h4>Seat</h4><div class="sb-row sb-wrap">' + b('Rename', 'rename', ' data-s="' + s + '"', 'sb-small') + '</div>';
    return out;
  }
  function seatSheet(s) {
    openSheet('seat', { s: s }, '<h3 class="sb-sheet-title">' + esc(G.seats[s].name) + '</h3>', seatControls(s));
  }
  function seatAction(s, el) {
    var seat = G.seats[s], a = el.dataset.a;
    if (a === 'step') {
      var k = el.dataset.k, d = +el.dataset.d;
      act(function () {
        if (k.indexOf('t:') === 0) seat.t[k.slice(2)] += d; else seat.x[k.slice(2)] += d;
      });
    } else if (a === 'addtrk') {
      var name = (window.prompt('Tracker name') || '').trim().slice(0, 16);
      if (name) act(function () { seat.x = seat.x || {}; if (!(name in seat.x)) seat.x[name] = 0; });
    } else if (a === 'zero') act(function () { ['Insight', 'Resolve', 'Ink', 'Light', 'Essence'].forEach(function (k) { seat.t[k] = 0; }); });
    else if (a === 'sdraw') act(function () { draw(s, 1); });
    else if (a === 'ready' || a === 'exall') act(function () { fieldIds(s).forEach(function (id) { G.cards[id].ex = a === 'exall'; }); });
    else if (a === 'shuf') { act(function () { shuffle(seat.dream); }); toast('Dream shuffled.'); }
    else if (a === 'showhand') pileSheet(s, 'hand');
    else if (a === 'fig') {
      var where = $('sbFigLane').value;
      act(function () {
        var id = 'c' + (++G.seq);
        G.cards[id] = { id: id, owner: s, fig: { name: $('sbFigName').value.trim() || 'Figment', power: Number($('sbFigPow').value) || 0, faction: $('sbFigFac').value } };
        if (where === 'reserve') seat.reserve.push(id); else seat.lanes[+where].cards.push(id);
      });
      toast('Figment made.');
    } else if (a === 'rename') {
      var nm = (window.prompt('Seat name', seat.name) || '').trim().slice(0, 30);
      if (nm) { act(function () { seat.name = nm; }); $('sbSheetTop').innerHTML = '<h3 class="sb-sheet-title">' + esc(nm) + '</h3>'; }
    }
  }
  function fieldIds(s) {
    var seat = G.seats[s], ids = seat.spell.concat(seat.reserve);
    seat.lanes.forEach(function (ln) { ids = ids.concat(ln.cards, ln.bg); });
    return ids;
  }

  // ---- Pile sheet (Dream, Fade, Oblivion, hand) ----
  function pileControls(s, z, n) {
    var seat = G.seats[s], list = seat[z], out = '';
    if (z === 'dream') {
      out += '<div class="sb-row sb-wrap">' + b('Draw', 'pdraw') + b('Draw 2', 'pdraw', ' data-n="2"') + b('Shuffle', 'pshuf') +
        b('Top to Fade', 'pmill') + b('Look at top 3', 'plook', ' data-n="3"') + b('Top 5', 'plook', ' data-n="5"') + b('Search all', 'plook', ' data-n="999"') + '</div>';
      if (n) {
        var shownList = list.slice(0, n);
        out += '<h4>' + (n >= list.length ? 'Whole Dream (top first)' : 'Top ' + shownList.length + ' (top first)') + '</h4>' + gridHtml(shownList) +
          (n >= list.length && list.length ? '<p class="sb-dim">Tap a card to move it. Shuffle afterwards if your rule says so.</p>' : '');
      }
    } else {
      if (z === 'fade') out += '<div class="sb-row sb-wrap">' + b('Shuffle Fade into Dream', 'pcycle') + '</div>';
      out += list.length ? gridHtml(z === 'hand' ? list : list.slice().reverse()) : '<p class="sb-dim">Empty.</p>';
      if (z === 'fade' || z === 'obl') out += '<p class="sb-dim">Newest first.</p>';
    }
    return out;
  }
  function gridHtml(ids) {
    return '<div class="sb-grid">' + ids.map(function (id) { return cardHtml(id, { reveal: true, noChips: true, noPow: true }); }).join('') + '</div>';
  }
  function pileSheet(s, z, n) {
    var title = G.seats[s].name + '’s ' + ZONE_NAME[z] + ' (' + G.seats[s][z].length + ')';
    openSheet('pile', { s: s, z: z, n: n || 0 }, '<h3 class="sb-sheet-title">' + esc(title) + '</h3>', pileControls(s, z, n || 0));
  }
  function pileAction(el) {
    var s = sheet.s, seat = G.seats[s], a = el.dataset.a;
    if (a === 'pdraw') act(function () { draw(s, +el.dataset.n || 1); });
    else if (a === 'pshuf') { act(function () { shuffle(seat.dream); }); toast('Dream shuffled.'); }
    else if (a === 'pmill') act(function () { if (seat.dream.length) seat.fade.push(seat.dream.shift()); });
    else if (a === 'plook') { sheet.n = +el.dataset.n; refreshSheet(); }
    else if (a === 'pcycle') { act(function () { seat.dream = shuffle(seat.dream.concat(seat.fade.splice(0))); }); toast('Fade shuffled into the Dream.'); }
    var t = $('sbSheetTop'); if (t && sheet) t.innerHTML = '<h3 class="sb-sheet-title">' + esc(seat.name + '’s ' + ZONE_NAME[sheet.z] + ' (' + seat[sheet.z].length + ')') + '</h3>';
  }

  // ---- Menu ----
  function menuControls() {
    function seg(key, opts) {
      return '<div class="sb-seg">' + opts.map(function (o) {
        return '<button type="button" data-a="pref" data-k="' + key + '" data-v="' + o[0] + '" class="' + (String(prefs[key]) === o[0] ? 'sb-on' : '') + '">' + o[1] + '</button>';
      }).join('') + '</div>';
    }
    return '<h4>Lanes</h4>' + seg('stack', [['true', 'Stacked'], ['false', 'Spread out']]) +
      '<h4>Hand and zone card size</h4>' + seg('size', [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]) +
      '<h4>Other seat’s hand</h4>' + seg('peek', [['false', 'Hidden'], ['true', 'Face up']]) +
      '<h4>End turn</h4>' + seg('autoSpin', [['true', 'Spins the table'], ['false', 'Stays put']]) +
      '<h4>Game</h4><div class="sb-row sb-wrap">' + b('Add a lane', 'addlane', '', 'sb-small') + b('Remove empty last lane', 'droplane', '', 'sb-small') + b('Back to setup', 'quit') + '</div>' +
      '<p class="sb-dim">Back to setup keeps this game; you can resume it from there.</p>';
  }
  function menuSheet() { openSheet('menu', {}, '<h3 class="sb-sheet-title">Table</h3>', menuControls()); }
  function menuAction(el) {
    var a = el.dataset.a;
    if (a === 'pref') {
      var v = el.dataset.v; prefs[el.dataset.k] = v === 'true' ? true : v === 'false' ? false : v;
      savePrefs(); render(); refreshSheet();
    } else if (a === 'addlane') {
      if (G.lanes >= 6) return;
      act(function () { G.lanes++; G.seats.forEach(function (seat) { seat.lanes.push({ anchors: [], cards: [], bg: [] }); }); });
    } else if (a === 'droplane') {
      var ok = G.lanes > 1 && G.seats.every(function (seat) { var ln = seat.lanes[seat.lanes.length - 1]; return !ln.cards.length && !ln.anchors.length && !ln.bg.length; });
      if (!ok) { toast('The last lane has cards in it.'); return; }
      act(function () { G.lanes--; G.seats.forEach(function (seat) { seat.lanes.pop(); }); });
    } else if (a === 'quit') { closeSheet(); showSetup(); }
  }

  $('sbSheetBox').addEventListener('click', function (e) {
    if (!sheet) return;
    var cardEl = e.target.closest('.sb-card[data-id]');
    if (cardEl && sheet.kind === 'pile') { cardSheet(cardEl.dataset.id); return; }
    var el = e.target.closest('[data-a]');
    if (!el) return;
    if (sheet.kind === 'card') cardAction(sheet.id, el);
    else if (sheet.kind === 'seat') seatAction(sheet.s, el);
    else if (sheet.kind === 'pile') pileAction(el);
    else if (sheet.kind === 'menu') menuAction(el);
  });
  $('sbSheetBox').addEventListener('change', function (e) {
    if (e.target.id === 'sbNote' && sheet && sheet.kind === 'card') {
      var c = G.cards[sheet.id], v = e.target.value.trim().slice(0, 40);
      if (c && v !== (c.note || '')) act(function () { c.note = v; });
    }
  });

  // ================= Table clicks =================
  var eatClick = false;
  $('sbTable').addEventListener('click', function (e) {
    if (eatClick) { eatClick = false; return; }
    var t;
    if ((t = e.target.closest('.sb-card[data-id]'))) {
      var id = t.dataset.id, at = locate(id);
      if (at && at.z === 'hand' && at.s !== G.view && !prefs.peek) { pileSheet(at.s, 'hand'); return; }
      cardSheet(id); return;
    }
    if ((t = e.target.closest('[data-draw]'))) { act(function () { draw(+t.dataset.draw, 1); }); return; }
    if ((t = e.target.closest('[data-pile]'))) { pileSheet(+t.dataset.seat, t.dataset.pile); return; }
    if ((t = e.target.closest('[data-seatmenu]'))) { seatSheet(+t.dataset.seatmenu); return; }
  });
  $('sbBar').addEventListener('click', function (e) {
    var t = e.target.closest('[data-bar]'); if (!t) return;
    var a = t.dataset.bar;
    if (a === 'undo') { if (undo.length) { G = JSON.parse(undo.pop()); commit(); toast('Undone.'); } }
    else if (a === 'end') {
      act(function () { G.active = 1 - G.active; G.turn++; if (prefs.autoSpin) G.view = G.active; });
      toast('Turn ' + G.turn + ': ' + G.seats[G.active].name + '.');
      window.scrollTo(0, 0);
    } else if (a === 'spin') { G.view = 1 - G.view; commit(); }
    else if (a === 'menu') menuSheet();
  });

  // ================= Dragging =================
  // Mouse: drag straight away. Touch: hold a card for a moment, then drag,
  // so swiping over cards still scrolls the page.
  var drag = null;
  function dropTarget(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el || !$('sbTable').contains(el)) return null;
    var p = el.closest('[data-pile]');
    if (p) return p.dataset.pile === 'hand' ? { z: 'hand', s: +p.dataset.seat, el: p } : { z: p.dataset.pile, s: +p.dataset.seat, top: p.dataset.pile === 'dream', el: p };
    var d = el.closest('[data-draw]');
    if (d) return { z: 'dream', s: +d.dataset.draw, top: true, el: d };
    var z = el.closest('[data-zone]');
    if (!z) return null;
    var t = { z: z.dataset.zone, s: +z.dataset.seat, l: z.dataset.lane == null ? null : +z.dataset.lane, el: z };
    var onCard = el.closest('.sb-card[data-id]');
    if (onCard && onCard.dataset.id !== (drag && drag.id) && z.contains(onCard)) {
      var near = +z.dataset.seat === G.view;
      // In a far lane the cards are drawn back to front, so "before" flips.
      if (t.z === 'lane' && !near) {
        var list = G.seats[t.s].lanes[t.l].cards, i = list.indexOf(onCard.dataset.id);
        t.before = list[i + 1] || null; if (!t.before) t.end = true;
      } else t.before = onCard.dataset.id;
    }
    return t;
  }
  function startDrag() {
    var r = drag.el.getBoundingClientRect();
    drag.on = true;
    drag.ghost = drag.el.cloneNode(true);
    drag.ghost.classList.add('sb-ghost');
    drag.ghost.style.width = Math.max(r.width, 70) + 'px';
    drag.ox = Math.min(drag.x - r.left, 60); drag.oy = Math.min(drag.y - r.top, 60);
    document.body.appendChild(drag.ghost);
    drag.el.classList.add('sb-dragging');
    if (navigator.vibrate) try { navigator.vibrate(15); } catch (e) { /* ignore */ }
    moveGhost(drag.x, drag.y);
  }
  function moveGhost(x, y) {
    drag.ghost.style.transform = 'translate(' + (x - drag.ox) + 'px,' + (y - drag.oy) + 'px)';
    var t = dropTarget(x, y), hot = t && t.el;
    if (drag.hot !== hot) { if (drag.hot) drag.hot.classList.remove('sb-hot'); if (hot) hot.classList.add('sb-hot'); drag.hot = hot; }
  }
  $('sbTable').addEventListener('pointerdown', function (e) {
    var el = e.target.closest('.sb-card[data-id]');
    if (!el || e.button > 0) return;
    drag = { id: el.dataset.id, el: el, x: e.clientX, y: e.clientY, pid: e.pointerId, on: false, touch: e.pointerType !== 'mouse' };
    if (drag.touch) {
      var d = drag;
      d.timer = setTimeout(function () { if (drag === d && !d.on) startDrag(); }, 280);
    }
  });
  document.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (dx * dx + dy * dy < 64) return;
      if (drag.touch) { clearTimeout(drag.timer); drag = null; return; }   // a swipe: let it scroll
      startDrag();
    }
    moveGhost(e.clientX, e.clientY);
  });
  // Keep the page still while a held card is being dragged.
  document.addEventListener('touchmove', function (e) { if (drag && drag.on) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', function (e) { if (drag && drag.touch) e.preventDefault(); });
  function endDrag(e, drop) {
    if (!drag || e.pointerId !== drag.pid) return;
    var d = drag; drag = null; clearTimeout(d.timer);
    if (!d.on) return;
    eatClick = true; setTimeout(function () { eatClick = false; }, 50);
    d.ghost.remove(); d.el.classList.remove('sb-dragging');
    if (d.hot) d.hot.classList.remove('sb-hot');
    if (!drop || !G.cards[d.id]) return;
    var t = dropTarget(e.clientX, e.clientY);
    if (!t) return;
    var from = locate(d.id);
    if (!from) return;
    if (from.z === t.z && from.s === t.s && from.l === t.l && !t.before && !t.end) return;
    var dest = { z: t.z, s: FIELD[t.z] ? t.s : null, l: t.l, top: t.top, before: t.before };
    if (t.z === 'lane' && from.z === 'lane' && from.s === t.s && from.l === t.l) {
      act(function () {   // reorder within a lane
        var list = from.list; list.splice(list.indexOf(d.id), 1);
        var at = t.before ? list.indexOf(t.before) : -1;
        if (at >= 0) list.splice(at, 0, d.id); else list.push(d.id);
      });
      return;
    }
    act(function () { move(d.id, dest); });
  }
  document.addEventListener('pointerup', function (e) { endDrag(e, true); });
  document.addEventListener('pointercancel', function (e) { endDrag(e, false); });

  // ================= Setup and start =================
  function showSetup() {
    $('sbGame').hidden = true; $('sbSetup').hidden = false;
    document.body.classList.remove('sb-playing');
    fillSetup(); renderOffline();
  }
  function showGame() {
    $('sbSetup').hidden = true; $('sbGame').hidden = false;
    document.body.classList.add('sb-playing');
    render(); window.scrollTo(0, 0);
  }
  $('sbStart').addEventListener('click', function () {
    var choices = deckChoices(), decks = [0, 1].map(function (s) {
      var key = $('sbDeck' + s).value, ch = choices.filter(function (c) { return c.key === key; })[0];
      return ch && ch.deck;
    });
    if (!decks[0] || !decks[1]) { toast('Pick a deck for each seat.'); return; }
    if (load(GAME_KEY) && !window.confirm('Start a new game? The saved one will be replaced.')) return;
    var names = [0, 1].map(function (s) { return $('sbName' + s).value.trim(); });
    prefs.lastDecks = [$('sbDeck0').value, $('sbDeck1').value]; prefs.names = names; savePrefs();
    newGame({ decks: decks, names: names, lanes: clamp($('sbLanes').value, 1, 5), anchors: clamp($('sbAnchors').value, 0, 9),
      hand: clamp($('sbHand').value, 0, 20), first: $('sbFirst').value });
    store(GAME_KEY, G);
    showGame();
  });
  $('sbResume').addEventListener('click', function () {
    var g = load(GAME_KEY); if (!g) return;
    G = g; undo = []; showGame();
  });

  // ================= Offline =================
  // The service worker keeps the page, scripts, fonts and card frames. Card
  // art is saved here on request, scaled to 640 px wide (the art window on
  // a card is narrower than that), under the same address the renderer asks
  // for, so the worker can hand it back with no connection.
  var installEvt = null, saving = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; renderOffline(); });
  function slug(name) { return name.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function artUrl(card) {
    var base = R.artPath(card), stem = base.split('/').pop().replace(/\.jpg$/, '');
    var v = window.RC_ART_V && window.RC_ART_V[stem];
    return new URL(base + (v ? '?v=' + v : ''), location.href).href;
  }
  function artCards() { return CARDS.filter(function (c) { return c.art !== false; }); }
  function countSaved() {
    if (!window.caches) return Promise.resolve(0);
    return caches.open(ART_CACHE).then(function (cache) {
      return cache.keys().then(function (keys) {
        var have = {}; keys.forEach(function (k) { have[k.url] = 1; });
        return artCards().filter(function (c) { return have[artUrl(c)]; }).length;
      });
    });
  }
  function renderOffline() {
    var box = $('sbOfflineBody'); if (!box) return;
    var sw = 'serviceWorker' in navigator, total = artCards().length;
    var standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    var html = '<p>' + (sw ? (navigator.serviceWorker.controller ? 'This page works offline.' : 'Getting ready for offline use. Reload once if this doesn’t change.') : 'This browser can’t keep the page offline.') + '</p>';
    html += '<p id="sbArtState" class="sb-dim">Checking saved card art…</p>';
    html += '<div class="sb-row sb-wrap"><button type="button" class="sb-btn sb-primary" id="sbSaveArt"' + (saving || !window.caches ? ' disabled' : '') + '>' + (saving ? 'Saving…' : 'Save all card art') + '</button>' +
      (installEvt ? '<button type="button" class="sb-btn" id="sbInstall">Install app</button>' : '') + '</div>';
    html += '<div class="sb-progress" id="sbProg" hidden><span></span></div>';
    if (!standalone) html += '<p class="sb-dim">To put it on your home screen: on iPhone, Share then Add to Home Screen; on Android, the ⋮ menu then Install app or Add to Home screen.</p>';
    html += '<p class="sb-dim">Card text and new art come in automatically whenever you open it with a connection. Run Save all card art again after new art lands.</p>';
    box.innerHTML = html;
    countSaved().then(function (n) {
      var el = $('sbArtState'); if (el) el.textContent = n + ' of ' + total + ' cards have art saved on this device' + (n >= total ? '.' : ' (about 25 MB for all).');
    });
  }
  $('sbOfflineBody').addEventListener('click', function (e) {
    if (e.target.id === 'sbInstall' && installEvt) { installEvt.prompt(); installEvt = null; renderOffline(); }
    if (e.target.id === 'sbSaveArt' && !saving) saveAllArt();
  });
  function shrink(blob) {
    if (!window.createImageBitmap) return Promise.resolve(blob);
    return createImageBitmap(blob).then(function (bmp) {
      if (bmp.width <= 680) { bmp.close && bmp.close(); return blob; }
      var w = 640, h = Math.round(bmp.height * w / bmp.width), c = document.createElement('canvas');
      c.width = w; c.height = h;
      var g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h);
      bmp.close && bmp.close();
      return new Promise(function (res) { c.toBlob(function (out) { c.width = c.height = 0; res(out || blob); }, 'image/jpeg', 0.82); });
    });
  }
  function saveAllArt() {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    saving = true; renderOffline();
    var prog = $('sbProg'); prog.hidden = false;
    var wanted = {}, list = artCards(), done = 0, failed = 0, i = 0;
    list.forEach(function (c) { wanted[artUrl(c)] = 1; });
    caches.open(ART_CACHE).then(function (cache) {
      return cache.keys().then(function (keys) {
        var have = {};
        keys.forEach(function (k) { if (wanted[k.url]) have[k.url] = 1; else cache.delete(k); });   // drop replaced art
        var todo = list.filter(function (c) { return !have[artUrl(c)]; });
        done = list.length - todo.length;
        function step() {
          var el = $('sbProg'); if (el) el.firstChild.style.width = Math.round(100 * done / list.length) + '%';
          var st = $('sbArtState'); if (st) st.textContent = 'Saving… ' + done + ' of ' + list.length;
        }
        step();
        function worker() {
          if (i >= todo.length) return Promise.resolve();
          var card = todo[i++], url = artUrl(card);
          return fetch(url, { cache: 'no-cache' }).then(function (r) {
            if (!r.ok) throw new Error(r.status);
            return r.blob();
          }).then(shrink).then(function (blob) {
            return cache.put(url, new Response(blob, { headers: { 'Content-Type': 'image/jpeg' } }));
          }).then(function () { done++; }, function () { failed++; }).then(function () { step(); return worker(); });
        }
        return Promise.all([worker(), worker(), worker(), worker()]);
      });
    }).then(function () {
      saving = null; renderOffline();
      toast(failed ? failed + ' art files could not be saved. Try again with a better connection.' : 'All card art is saved for offline play.');
    }, function (err) { saving = null; renderOffline(); toast('Could not save art: ' + err.message); });
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sandbox-sw.js', { scope: './sandbox.html' }).then(function () {
      navigator.serviceWorker.ready.then(function () { if (!$('sbSetup').hidden) renderOffline(); });
    }).catch(function () { /* offline use just isn't available */ });
  }

  // ================= Boot =================
  var saved = load(GAME_KEY);
  if (saved && saved.v === 1 && saved.seats) { G = saved; showGame(); } else showSetup();
})();
