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
//
// The game is plain JSON, saved to localStorage after every change, with an
// in-memory undo history. Cards on the table are small thumbnails drawn one
// at a time and released once off the table, so phones keep their memory
// (the same approach as the Library); the card sheet draws one larger copy
// and frees it when closed.
(function () {
  var D = window.RC_DECK, R = window.RC_RENDER;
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
    G = { v: 1, seq: 0, turn: 1, active: 0, view: 0, autoSpin: true, cards: {}, seats: [] };
    decks.forEach(function (deck, s) {
      var seat = emptySeat(deck.name || 'Seat ' + (s + 1));
      D.resolve(deck).entries.forEach(function (e) {
        for (var i = 0; i < e.qty; i++) { var id = 'c' + (++G.seq); G.cards[id] = { id: id, num: e.card.number, owner: s }; seat.dream.push(id); }
      });
      shuffle(seat.dream);
      for (var a = 0; a < 9; a++) if (seat.dream.length) seat.lanes[a % 3].anchors.push(seat.dream.shift());
      G.seats.push(seat);
      for (var h = 0; h < 7; h++) draw(s, true);
    });
    G.active = G.view = Math.random() < 0.5 ? 0 : 1;
    undo = [];
    toast(G.seats[G.active].name + ' goes first.');
  }

  function snap() { undo.push(JSON.stringify(G)); if (undo.length > 40) undo.shift(); }
  function commit() { store(GAME_KEY, G); render(); }
  function act(fn) { snap(); fn(); commit(); }

  function info(id) { var c = G.cards[id]; return c.fig ? null : byNum[c.num]; }
  function nameOf(id) { var c = G.cards[id]; return c.fig ? c.fig.name : (info(id) || {}).name || '?'; }
  function basePower(id) {
    var c = G.cards[id];
    if (c.fig) return Number(c.fig.power) || 0;
    var p = (info(id) || {}).power;
    return typeof p === 'number' ? p : (parseInt(p, 10) || 0);
  }
  function power(id) { return basePower(id) + (G.cards[id].pc || 0); }
  function isCreature(id) { var c = G.cards[id]; return !!c.fig || (info(id) || {}).kind === 'Entity'; }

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

  // Move a card. dest = { z, s (seat, for battlefield zones), l, top }.
  // Off-battlefield zones always use the owner's.
  function move(id, dest) {
    var c = G.cards[id], from = locate(id);
    if (from) from.list.splice(from.list.indexOf(id), 1);
    var s = BATTLEFIELD[dest.z] || dest.z === 'anchor' ? (dest.s == null ? c.owner : dest.s) : c.owner;
    var laneToLane = from && from.z === 'lane' && dest.z === 'lane';
    if (!laneToLane) { c.pc = 0; c.doom = 0; c.gen = 0; c.pitch = false; }
    if (!BATTLEFIELD[dest.z]) { c.ex = false; c.down = false; }
    if (c.fig && !BATTLEFIELD[dest.z]) { delete G.cards[id]; toast(c.fig.name + ' (figment) leaves the game.'); return; }
    var list = listFor(s, dest.z, dest.l);
    if (dest.z === 'bg') {   // one Battleground per side of a lane: the old one fades
      list.splice(0).forEach(function (old) { G.seats[G.cards[old].owner].fade.push(old); });
    }
    if (dest.top) list.unshift(id); else list.push(id);
  }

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
  var shownNums = {};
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
    if (c.doom) chips += '<span class="gf-chip gf-doom">Doom ' + c.doom + '</span>';
    if (c.gen) chips += '<span class="gf-chip">&#9679; ' + c.gen + '</span>';
    if (c.pitch) chips += '<span class="gf-chip gf-pitch">Pitch</span>';
    return '<button type="button" class="' + cls + '" data-id="' + id + '" title="' + esc(c.down ? 'Face-down card' : nameOf(id)) + '">' + face + chips + '</button>';
  }
  function pile(s, z, label) {
    var list = G.seats[s][z], top = list[list.length - 1];
    var face = z === 'dream' || !top ? '<div class="gf-back' + (list.length ? '' : ' gf-empty') + '"></div>'
      : (G.cards[top].fig ? '<div class="gf-back"></div>' : (shownNums[G.cards[top].num] = 1, '<img data-num="' + G.cards[top].num + '" alt="">'));
    return '<button type="button" class="gf-pile" data-pile="' + z + '" data-seat="' + s + '">' + face + '<span>' + label + ' ' + list.length + '</span></button>';
  }
  function laneTotal(s, l) {
    return G.seats[s].lanes[l].cards.reduce(function (n, id) {
      var c = G.cards[id]; return n + (c.ex || c.pitch || !isCreature(id) ? 0 : power(id));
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
      '<button type="button" class="gf-mini" data-figment="' + s + '">Make figment</button></div>';
    var piles = '<div class="gf-piles">' + pile(s, 'dream', 'Dream') + pile(s, 'fade', 'Fade') + pile(s, 'obl', 'Oblivion') + '</div>';
    var zones = '<div class="gf-zones">' +
      '<div class="gf-zone" data-zone="spell" data-seat="' + s + '"><h4>Spell zone</h4><div class="gf-row-cards">' + seat.spell.map(function (id) { return cardHtml(id); }).join('') + '</div></div>' +
      '<div class="gf-zone" data-zone="reserve" data-seat="' + s + '"><h4>Reserve</h4><div class="gf-row-cards">' + seat.reserve.map(function (id) { return cardHtml(id); }).join('') + '</div></div>' + piles + '</div>';
    var lanes = '<div class="gf-lanes">' + lanesOrder.map(function (l) {
      var ln = seat.lanes[l];
      return '<div class="gf-lane" data-zone="lane" data-seat="' + s + '" data-lane="' + l + '">' +
        '<h4>Lane ' + (l + 1) + ' <span class="gf-total" title="Power from ready creatures">' + laneTotal(s, l) + ' power</span></h4>' +
        '<div class="gf-lane-cards">' + ln.cards.map(function (id) { return cardHtml(id); }).join('') + '</div>' +
        (ln.bg.length ? '<div class="gf-bg">' + ln.bg.map(function (id) { return cardHtml(id); }).join('') + '</div>' : '') +
        '<div class="gf-anchors">' + ln.anchors.map(function (id) { return '<button type="button" class="gf-card gf-anchor" data-id="' + id + '" title="Dream Anchor"><div class="gf-back"></div></button>'; }).join('') +
        (ln.anchors.length ? '' : '<span class="gf-dim">No anchors</span>') + '</div></div>';
    }).join('') + '</div>';
    var hand = near
      ? '<div class="gf-hand' + (seat.hand.length > handSize(s) ? ' gf-over' : '') + '"><h4>Hand ' + seat.hand.length + ' / ' + handSize(s) + '</h4><div class="gf-row-cards">' + seat.hand.map(function (id) { return cardHtml(id, { big: true, noStats: true }); }).join('') + '</div></div>'
      : '<div class="gf-hand gf-hidden-hand"><h4>Hand ' + seat.hand.length + ' / ' + handSize(s) + '</h4><div class="gf-row-cards">' + seat.hand.map(function () { return '<span class="gf-card gf-small-back"><div class="gf-back"></div></span>'; }).join('') + '</div></div>';
    return '<div class="gf-seat ' + (near ? 'gf-near' : 'gf-far') + '">' + (near ? lanes + zones + status + hand : hand + status + zones + lanes) + '</div>';
  }

  function render() {
    if (!G) return;
    shownNums = {};
    var far = 1 - G.view;
    $('gfBar').innerHTML =
      '<span class="gf-turnno">Turn ' + G.turn + '</span>' +
      '<button type="button" class="btn" data-bar="end">End turn</button>' +
      '<button type="button" class="btn" data-bar="spin">Spin table</button>' +
      '<button type="button" class="btn" data-bar="undo"' + (undo.length ? '' : ' disabled') + '>Undo</button>' +
      '<label class="gf-check"><input type="checkbox" data-bar="auto"' + (G.autoSpin ? ' checked' : '') + '> Spin at end of turn</label>' +
      '<button type="button" class="btn" data-bar="quit">New game</button>';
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
    if (where.z === 'anchor') {
      groups.push(['Anchor', btn('Break it', 'break') + (revealAnchor ? '' : btn('Peek', 'peek'))]);
    }
    if (onField) {
      var g = btn(c.ex ? 'Ready' : 'Exhaust', 'ex');
      if (isCreature(id)) g += btn('+1 power', 'pc', ' data-d="1"') + btn('&minus;1 power', 'pc', ' data-d="-1"') + btn('Doom +', 'doom', ' data-d="1"') + btn('Doom &minus;', 'doom', ' data-d="-1"') + btn(c.pitch ? 'Remove Pitch' : 'Pitch token', 'pitch');
      g += btn('Counter +', 'gen', ' data-d="1"') + btn('Counter &minus;', 'gen', ' data-d="-1"');
      if (card && card.bloom) g += btn('Bloom (+' + card.bloom + ' ' + RES_OF[card.faction] + ')', 'bloom');
      g += btn(c.down ? 'Turn face up' : 'Turn face down', 'down');
      groups.push(['On the table', g]);
      if (where.z === 'lane') groups.push(['In this lane', btn('Toward the front', 'shift', ' data-d="-1"') + btn('Toward the back', 'shift', ' data-d="1"')]);
    }
    if (where.z === 'hand' && card && card.bloom) groups.push(['Cast', btn('Gain Bloom (+' + card.bloom + ' ' + RES_OF[card.faction] + ')', 'bloom')]);
    var mv = '';
    [0, 1, 2].forEach(function (l) { mv += btn('Lane ' + (l + 1), 'to', ' data-z="lane" data-s="' + mine + '" data-l="' + l + '"'); });
    [0, 1, 2].forEach(function (l) { mv += btn('Lane ' + (l + 1) + ' front', 'to', ' data-z="lane" data-s="' + mine + '" data-l="' + l + '" data-top="1"'); });
    mv += btn('Spell zone', 'to', ' data-z="spell" data-s="' + mine + '"') + btn('Reserve', 'to', ' data-z="reserve" data-s="' + mine + '"');
    if (card && /Battleground/.test(card.type || '')) [0, 1, 2].forEach(function (l) { mv += btn('Battleground ' + (l + 1), 'to', ' data-z="bg" data-s="' + mine + '" data-l="' + l + '"'); });
    groups.push([where.z === 'hand' ? 'Play to (' + esc(G.seats[mine].name) + ')' : 'Move to', mv]);
    var opp = '';
    [0, 1, 2].forEach(function (l) { opp += btn('Their lane ' + (l + 1), 'to', ' data-z="lane" data-s="' + other + '" data-l="' + l + '"'); });
    opp += btn('Their spell zone', 'to', ' data-z="spell" data-s="' + other + '"') + btn('Their Reserve', 'to', ' data-z="reserve" data-s="' + other + '"');
    groups.push(['Give to ' + esc(G.seats[other].name) + ' (they control it)', opp]);
    groups.push([onField ? 'Leave the battlefield' : 'Other zones', btn('Hand', 'to', ' data-z="hand"') + btn('Fade', 'to', ' data-z="fade"') + btn('Oblivion', 'to', ' data-z="obl"') +
      btn('Top of Dream', 'to', ' data-z="dream" data-top="1"') + btn('Bottom of Dream', 'to', ' data-z="dream"')]);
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
    act(function () {
      var w = locate(id);
      if (a === 'ex') c.ex = !c.ex;
      else if (a === 'pc') c.pc = (c.pc || 0) + d;   // +1 and -1 counters cancel
      else if (a === 'doom') c.doom = Math.max(0, (c.doom || 0) + d);
      else if (a === 'gen') c.gen = Math.max(0, (c.gen || 0) + d);
      else if (a === 'pitch') c.pitch = !c.pitch;
      else if (a === 'down') c.down = !c.down;
      else if (a === 'bloom') { var card = info(id); G.seats[w.s === c.owner || !BATTLEFIELD[w.z] ? c.owner : w.s].res[RES_OF[card.faction]] += card.bloom; toast(card.name + ' Blooms: +' + card.bloom + ' ' + RES_OF[card.faction] + '.'); }
      else if (a === 'shift') {
        var i = w.list.indexOf(id), j = i + d;
        if (j >= 0 && j < w.list.length) { w.list[i] = w.list[j]; w.list[j] = id; }
      } else if (a === 'break') {
        var seat = G.seats[w.s];
        w.list.splice(w.list.indexOf(id), 1); seat.hand.push(id);
        G.seats[1 - w.s].majesty += 1;
        toast(seat.name + "'s anchor breaks: " + nameOf(id) + ' goes to their hand (cast it now if you like). ' + G.seats[1 - w.s].name + ' gains 1 Majesty.');
      } else if (a === 'to') {
        move(id, { z: b.dataset.z, s: b.dataset.s == null ? null : +b.dataset.s, l: b.dataset.l == null ? null : +b.dataset.l, top: !!b.dataset.top });
      }
    });
    if (G.cards[id] && (a !== 'to' && a !== 'break')) cardSheet(id, a === 'down' ? false : undefined);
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
    act(function () {
      var seat = G.seats[s];
      if (a === 'draw') draw(s);
      else if (a === 'meditate') {
        if (seat.hand.length >= handSize(s) && !seat.madness) toast('Hand is already full.');
        while (seat.hand.length < handSize(s) && draw(s, true)) { /* refill */ }
      } else if (a === 'mill') { if (seat.dream.length) seat.fade.push(seat.dream.shift()); }
      else if (a === 'shuffle') { shuffle(seat.dream); toast(seat.name + "'s Dream is shuffled."); }
      else if (a === 'cycle') { cycle(s); toast(seat.name + ': Fade cycled into the Dream.'); }
    });
    pileSheet(s, 'dream');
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
    if ((t = e.target.closest('[data-recover]'))) {
      var rs = +t.dataset.recover;
      act(function () {
        var seat = G.seats[rs];
        var all = seat.spell.concat(seat.reserve);
        seat.lanes.forEach(function (ln) { all = all.concat(ln.cards, ln.bg); });
        all.forEach(function (id) { G.cards[id].ex = false; });
        toast(seat.name + ' recovers: everything is ready.');
      });
      return;
    }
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
    else if (a === 'undo') { if (undo.length) { G = JSON.parse(undo.pop()); commit(); } }
    else if (a === 'end') {
      var s = G.seats[G.active];
      if (s.hand.length > handSize(G.active)) toast(s.name + ' holds ' + s.hand.length + ' cards: discard down to ' + handSize(G.active) + '.');
      act(function () { G.active = 1 - G.active; G.turn += 1; });
      if (G.autoSpin && G.view !== G.active) spin();
    } else if (a === 'quit') {
      if (!window.confirm('Leave this game? It stays saved until you start a new one.')) return;
      $('gfGame').hidden = true; $('gfSetup').hidden = false; fillSetup();
    }
  });
  $('gfBar').addEventListener('change', function (e) {
    if (e.target.dataset.bar === 'auto') { G.autoSpin = e.target.checked; store(GAME_KEY, G); }
  });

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

  fillSetup();
})();
