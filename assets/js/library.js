// The Library: every card from card-data.js, with search, downloads, and a
// print sheet that lays chosen cards out at true size (2.5 x 3.5 in), nine to
// a page, for home printing.
(function () {
  var cards = (window.RC_CARDS || []).slice().sort(function (a, b) {
    return a.number - b.number;
  });
  var grid = document.getElementById('libraryGrid');
  if (!grid) return;

  var search = document.getElementById('librarySearch');
  var count = document.getElementById('libraryCount');
  var empty = document.getElementById('libraryEmpty');
  var summary = document.getElementById('printSummary');
  var btnAll = document.getElementById('printAddAll');
  var btnClear = document.getElementById('printClear');
  var btnPrint = document.getElementById('printGo');

  var PER_PAGE = window.RC_PRINT.perPage;
  var MAX_COPIES = 9;
  var STORE = 'rc-print-sheet-v2';   // v1 was keyed by card number

  // How many copies of each card are on the print sheet, keyed by image
  // path: always unique, unlike card numbers while the set is in flux.
  var sheet = {};
  try { sheet = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { sheet = {}; }

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(sheet)); } catch (e) { /* private mode */ }
  }

  function pad(n) { return ('000' + n).slice(-4); }   // 4-digit, as printed on the card

  // Report an event to the site's visit counter (GoatCounter), if it has
  // loaded. Blocked or missing, it quietly does nothing.
  function track(path, title) {
    try {
      if (window.goatcounter && window.goatcounter.count) {
        window.goatcounter.count({ path: path, title: title || path, event: true });
      }
    } catch (e) { /* counting must never break the page */ }
  }

  function cardKey(card) { return card.number + '-' + slug(card.name); }

  function slug(name) {
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  var cardImage = window.RC_PRINT.cardImage;

  // ---- Card grid ----
  var tiles = cards.map(function (card) {
    var tile = document.createElement('article');
    tile.className = 'library-card';

    var img = document.createElement('img');
    img.alt = card.name;
    img.width = 750;
    img.height = 1050;
    img.setAttribute('data-lightbox', '');
    img.setAttribute('data-lightbox-caption', card.name);
    img.setAttribute('data-lightbox-note', 'Card #' + pad(card.number));

    var info = document.createElement('div');
    info.className = 'library-card-info';
    info.innerHTML =
      '<div class="library-card-number">#' + pad(card.number) + '</div>' +
      '<div class="library-card-name"></div>' +
      '<div class="library-card-meta"></div>';
    info.querySelector('.library-card-name').textContent = card.name;
    info.querySelector('.library-card-meta').textContent =
      [card.release, card.faction, card.kind, card.rarity].filter(Boolean).join(' \u00b7 ');

    var actions = document.createElement('div');
    actions.className = 'library-card-actions';

    var dl = document.createElement('a');
    dl.className = 'library-download';
    dl.href = card.image;
    dl.download = 'recusant-crown-' + pad(card.number) + '-' + slug(card.name) + '.jpg';
    dl.textContent = 'Download';
    dl.setAttribute('aria-label', 'Download ' + card.name);
    dl.addEventListener('click', function (e) {
      // Until the card has been drawn, wait for it, then download that.
      if (!dl.getAttribute('data-ready')) {
        e.preventDefault();
        cardImage(card).then(function (src) {
          dl.href = src;
          dl.setAttribute('data-ready', '1');
          dl.click();
        });
        return;
      }
      track('download/' + cardKey(card), 'Downloaded ' + card.name);
    });

    // Small thumbnails are drawn as the tile nears the screen and let go
    // once it is far away (see "Thumbnails" below). The lightbox, downloads
    // and the print sheet still use full-size renders.
    img.setAttribute('data-lightbox-full', '');
    img.__rcJob = { card: card };

    var qty = document.createElement('div');
    qty.className = 'library-qty';
    qty.innerHTML =
      '<span class="library-qty-label">Print</span>' +
      '<button type="button" data-step="-1">&minus;</button>' +
      '<span class="library-qty-value"></span>' +
      '<button type="button" data-step="1">+</button>';
    qty.querySelector('[data-step="-1"]').setAttribute('aria-label', 'Remove a copy of ' + card.name + ' from the print sheet');
    qty.querySelector('[data-step="1"]').setAttribute('aria-label', 'Add a copy of ' + card.name + ' to the print sheet');
    qty.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      var n = (sheet[card.image] || 0) + Number(b.getAttribute('data-step'));
      setCopies(card.image, n);
    });

    actions.appendChild(dl);
    actions.appendChild(qty);
    tile.appendChild(img);
    tile.appendChild(info);
    tile.appendChild(actions);
    grid.appendChild(tile);
    var t = { card: card, el: tile, qty: qty, img: img, info: info, url: null, busy: false, near: false };
    tile.__tile = t;
    return t;
  });

  // ---- Thumbnails ----
  // A full render is 750 x 1050, about 3 MB once a phone decodes it, so a
  // long scroll used to pile up hundreds of them. The grid gets a shrunk
  // copy instead, drawn when a tile comes within NEAR of the screen and
  // released when it's more than FAR away.
  var THUMB_W = 420, THUMB_H = 588;

  function thumb(card) {
    return window.RC_RENDER.draw(card).then(function (big) {
      var c = document.createElement('canvas');
      c.width = THUMB_W; c.height = THUMB_H;
      var g = c.getContext('2d');
      g.imageSmoothingQuality = 'high';
      g.drawImage(big, 0, 0, THUMB_W, THUMB_H);
      big.width = big.height = 0;   // free the full-size canvas now
      return new Promise(function (resolve, reject) {
        c.toBlob(function (blob) {
          c.width = c.height = 0;
          if (blob) resolve(URL.createObjectURL(blob)); else reject(new Error('Could not save ' + card.name));
        }, 'image/jpeg', 0.88);
      });
    });
  }

  function markPending(t) {
    if (t.pendingNote || !t.card.imagePending) return;
    t.pendingNote = true;
    var pending = document.createElement('div');
    pending.className = 'library-card-pending';
    pending.textContent = 'Updated text, new image coming';
    t.info.appendChild(pending);
    t.img.setAttribute('data-lightbox-note', 'Card #' + pad(t.card.number) + ' \u00b7 updated text, new image coming');
  }

  function paint(t) {
    if (t.url || t.busy || t.img.getAttribute('src')) return;
    t.busy = true;
    thumb(t.card).then(function (u) {
      t.busy = false;
      if (!t.near) { URL.revokeObjectURL(u); return; }   // scrolled away meanwhile
      t.url = u;
      t.img.src = u;
    }, function () {
      // Drawing failed: show the old image file, labelled if out of date.
      t.busy = false;
      if (t.near) t.img.src = t.card.image;
      markPending(t);
    });
  }

  function release(t) {
    if (t.img.getAttribute('src')) t.img.removeAttribute('src');
    if (t.url) { URL.revokeObjectURL(t.url); t.url = null; }
  }

  var paintShown = null;
  if ('IntersectionObserver' in window) {
    var nearWatch = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.__tile.near = true; paint(e.target.__tile); } });
    }, { rootMargin: '600px 0px' });
    var farWatch = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) return;
        e.target.__tile.near = false;
        release(e.target.__tile);
      });
    }, { rootMargin: '2000px 0px' });
    tiles.forEach(function (t) { nearWatch.observe(t.el); farWatch.observe(t.el); });
  } else {
    // Very old browsers: draw whatever is showing, release what isn't.
    paintShown = function () {
      tiles.forEach(function (t) { t.near = !t.el.hidden; if (t.near) paint(t); else release(t); });
    };
  }

  // ---- Search and filters ----
  // Punctuation and spacing are ignored, so "snapcaster's wand" finds
  // "Snapcasters Wand". A bare number (1, 0001 or #0001) finds that card;
  // anything else searches names, type lines and rules text.
  function simplify(text) {
    return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  tiles.forEach(function (t) {
    var c = t.card;
    t.name = simplify(c.name);
    t.haystack = ' ' + simplify([c.name, c.type, (c.markers || []).join(' '), c.text].join(' ')) + ' ';
  });

  var selects = Array.prototype.slice.call(document.querySelectorAll('#libraryFilters select'));
  var clearBtn = document.getElementById('libraryClear');

  // Cost choices come from the cards themselves: 0, 1, 2 ... then X.
  var costSelect = document.querySelector('[data-filter="cost"]');
  var costs = [];
  cards.forEach(function (c) { if (c.cost !== undefined && costs.indexOf(c.cost) === -1) costs.push(c.cost); });
  costs.sort(function (a, b) {
    if (a === 'X') return 1;
    if (b === 'X') return -1;
    return a - b;
  }).forEach(function (v) {
    var o = document.createElement('option');
    o.value = String(v);
    o.textContent = String(v);
    costSelect.appendChild(o);
  });

  function matchesFilters(c) {
    return selects.every(function (sel) {
      var v = sel.value, key = sel.getAttribute('data-filter');
      if (!v) return true;
      if (key === 'art') return !!c.art;
      return String(c[key]) === v;
    });
  }

  // Nothing loads until asked: the page opens on one random card, and the
  // search box and dropdowns only take effect when Show Cards is pressed
  // (or Enter in the search box). Results come PAGE at a time.
  var applyBtn = document.getElementById('libraryApply');
  var moreBtn = document.getElementById('libraryMore');
  var PAGE = 24;
  var applied = false, limit = PAGE, sample = null;

  function pickSample() {
    var withArt = tiles.filter(function (t) { return t.card.art !== false; });
    var pool = withArt.length ? withArt : tiles;
    sample = pool[Math.floor(Math.random() * pool.length)];
  }

  function dirty() {
    return !!search.value.trim() || selects.some(function (s) { return s.value; });
  }

  function matches() {
    var raw = search.value.trim().replace(/^#/, '');
    var q = simplify(raw);
    var qTight = q.replace(/ /g, '');
    var isNumber = /^\d+$/.test(raw);
    return tiles.filter(function (t) {
      return matchesFilters(t.card) && (
        !q ||
        (isNumber ? Number(raw) === t.card.number
                  : t.haystack.indexOf(' ' + q) !== -1 ||
                    t.name.replace(/ /g, '').indexOf(qTight) !== -1));
    });
  }

  function render() {
    clearBtn.disabled = !dirty() && !applied;
    if (!applied) {
      tiles.forEach(function (t) { t.el.hidden = t !== sample; });
      count.textContent = 'A random card from ' + cards.length + '. Search or filter, then Show Cards.';
      empty.hidden = true;
      moreBtn.hidden = true;
    } else {
      var hits = matches(), active = dirty();
      tiles.forEach(function (t) { t.el.hidden = true; });
      hits.slice(0, limit).forEach(function (t) { t.el.hidden = false; });
      var shown = Math.min(limit, hits.length);
      count.textContent = (shown < hits.length ? 'Showing ' + shown + ' of ' : '') +
        hits.length + (active ? ' matching' : '') + (hits.length === 1 ? ' card' : ' cards') +
        (active ? ' (of ' + cards.length + ')' : '');
      empty.hidden = hits.length > 0;
      moreBtn.hidden = shown >= hits.length;
      moreBtn.textContent = 'Show More (' + Math.min(PAGE, hits.length - shown) + ')';
    }
    if (paintShown) paintShown();
  }

  function apply() {
    applied = true;
    limit = PAGE;
    render();
  }

  applyBtn.addEventListener('click', apply);
  search.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); search.blur(); apply(); }
  });
  search.addEventListener('input', function () { clearBtn.disabled = !dirty() && !applied; });
  selects.forEach(function (s) { s.addEventListener('change', function () { clearBtn.disabled = !dirty() && !applied; }); });
  moreBtn.addEventListener('click', function () { limit += PAGE; render(); });
  clearBtn.addEventListener('click', function () {
    search.value = '';
    selects.forEach(function (s) { s.value = ''; });
    applied = false;
    pickSample();
    render();
  });

  // ---- Print sheet ----
  function setCopies(key, n) {
    n = Math.max(0, Math.min(MAX_COPIES, n));
    if (n) sheet[key] = n; else delete sheet[key];
    save();
    updateSheet();
  }

  function sheetList() {
    var list = [];
    cards.forEach(function (card) {
      for (var i = 0; i < (sheet[card.image] || 0); i++) list.push(card);
    });
    return list;
  }

  function updateSheet() {
    tiles.forEach(function (t) {
      var n = sheet[t.card.image] || 0;
      t.qty.querySelector('.library-qty-value').textContent = n;
      t.qty.querySelector('[data-step="-1"]').disabled = !n;
      t.qty.querySelector('[data-step="1"]').disabled = n >= MAX_COPIES;
      t.el.classList.toggle('on-sheet', n > 0);
    });
    var total = sheetList().length;
    var pages = Math.ceil(total / PER_PAGE);
    summary.textContent = total
      ? total + (total === 1 ? ' card' : ' cards') + ' on the sheet, ' +
        pages + (pages === 1 ? ' page' : ' pages') + ' to print.'
      : 'No cards on the sheet yet. Use the + buttons on the cards above.';
    btnPrint.disabled = !total;
    btnClear.disabled = !total;
  }

  btnAll.addEventListener('click', function () {
    cards.forEach(function (card) {
      if (!sheet[card.image]) sheet[card.image] = 1;
    });
    save();
    updateSheet();
  });

  btnClear.addEventListener('click', function () {
    sheet = {};
    save();
    updateSheet();
  });

  // Lay the cards out on true-size pages and open the print dialog.
  btnPrint.addEventListener('click', function () {
    var list = sheetList();
    if (!list.length) return;
    btnPrint.disabled = true;
    btnPrint.textContent = 'Preparing…';
    window.RC_PRINT.cards(list).then(function () {
      btnPrint.disabled = false;
      btnPrint.textContent = 'Print Sheet';
      // One event per print sheet (titled with its size), plus one per
      // distinct card on it, so the dashboard shows which cards get printed.
      track('print-sheet', 'Print sheet: ' + list.length + (list.length === 1 ? ' card' : ' cards'));
      list.filter(function (c, i) { return list.indexOf(c) === i; }).forEach(function (c) {
        track('print/' + cardKey(c), 'Printed ' + c.name);
      });
    });
  });

  pickSample();
  render();
  updateSheet();
})();
