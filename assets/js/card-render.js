// Draws Recusant Crown cards from card-data.js, so a card's picture always
// matches its current text. Each card is layered on a 750 x 1050 canvas
// (2.5 x 3.5 in at 300 dpi):
//
//   faction background   assets/card-bg/<faction>.jpg (Essence for a
//                        multicolor card, until those have their own)
//   panels and border    drawn here
//   art                  assets/card-art/<4-digit number>-<name>.jpg, named
//                        like the old card images (see card-data.js)
//   icons and text       drawn here: Cinzel Bold for the name and type line,
//                        Fira Sans for the rules text (loaded by the page)
//
// RC_RENDER.url(card) resolves to a JPEG blob URL of the finished card, made
// once per card and then reused. It rejects if anything fails to load, so
// callers can fall back to the card's old image.
(function () {
  var W = 750, H = 1050;
  var BG = { Dream: 'dream', Resolve: 'resolve', Dark: 'dark', Light: 'light', Essence: 'essence' };
  var HEAD = '700 {px}px Cinzel, Georgia, serif';
  var BODY = '{px}px "Fira Sans", "Segoe UI", sans-serif';
  var ITALIC = 'italic {px}px "Fira Sans", "Segoe UI", sans-serif';

  // ---- Icons ----
  // Clarity is a grey circle with four smaller circles orbiting it on the
  // corners of a square: Light top left (ivory), Insight bottom left (blue,
  // with an eye dot), Resolve top right (rust red, with an X), Ink bottom
  // right (black). Essence is the grey circle with those four corners bitten
  // out. A cost badge is the grey circle with the card's faction circle on
  // its corner, so the corner alone names the faction, even without colour.
  var COLOR = { Light: '#efe6cf', Dream: '#2a7fd4', Resolve: '#b4462b', Dark: '#151515', Essence: '#9c9c9c' };
  var BLOOM = { Light: '#e8c060', Dream: '#2a7fd4', Resolve: '#b4462b', Dark: '#8a4fd0', Essence: '#9c9c9c' };
  var CORNER = { Light: [-1, -1], Dream: [-1, 1], Resolve: [1, -1], Dark: [1, 1] };
  var R = 34, MOON = 16, OFF = R / Math.SQRT2;
  var LINE = 'stroke="#000" stroke-width="2"';

  function moon(f, cx, cy) {
    var s = '<circle cx="' + cx + '" cy="' + cy + '" r="' + MOON + '" fill="' + COLOR[f] + '" ' + LINE + '/>';
    if (f === 'Dream') s += '<circle cx="' + cx + '" cy="' + cy + '" r="3.5" fill="#0b1e33"/>';
    if (f === 'Resolve') {
      var d = MOON * 0.75;   // the X runs to the circle's edge
      s += '<clipPath id="x"><circle cx="' + cx + '" cy="' + cy + '" r="' + (MOON - 1) + '"/></clipPath>' +
        '<path clip-path="url(#x)" d="M' + (cx - d) + ' ' + (cy - d) + 'l' + 2 * d + ' ' + 2 * d + 'm0 ' + (-2 * d) + 'l' + (-2 * d) + ' ' + 2 * d +
        '" stroke="#2a0d06" stroke-width="2.6"/>';
    }
    return s;
  }

  // Essence: the grey circle with its four corners bitten out. Sized to sit
  // inside the card's border, with the bites set wide to leave room for a
  // number in the middle.
  function essence() {
    var r = 36, k = r / R, holes = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(function (s) {
      return '<circle cx="' + (50 + s[0] * OFF * k * 1.12) + '" cy="' + (50 + s[1] * OFF * k * 1.12) + '" r="' + MOON * k * 0.92 + '" fill="#000"/>';
    }).join('');
    return '<mask id="e"><circle cx="50" cy="50" r="' + r + '" fill="#fff"/>' + holes + '</mask>' +
      '<rect width="100" height="100" fill="' + COLOR.Essence + '" mask="url(#e)"/>';
  }

  // A faction's own symbol, alone and full size: Light an ivory circle,
  // Insight blue with a dark pupil, Resolve rust with an X, Ink black. Used
  // as a creature's cost (the number sits in the middle, so the X stops
  // short of it) and inline in rules text.
  var PURE = 42;
  function pure(f) {
    var s = '<circle cx="50" cy="50" r="' + PURE + '" fill="' + COLOR[f] + '" stroke="#000" stroke-width="3"/>';
    if (f === 'Dream') s += '<circle cx="50" cy="50" r="22" fill="#0b1e33"/>';
    if (f === 'Resolve') {
      var a = 21 / Math.SQRT2, b = (PURE - 1) / Math.SQRT2;
      s += [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(function (d) {
        return '<path d="M' + (50 + d[0] * a) + ' ' + (50 + d[1] * a) + 'L' + (50 + d[0] * b) + ' ' + (50 + d[1] * b) +
          '" stroke="#2a0d06" stroke-width="7"/>';
      }).join('');
    }
    return s;
  }

  // The plain grey circle means "any currency": {Essence 2} in rules text,
  // and the cost badge of an Essence creature.
  //
  // Bounty: a faceted shard gem (Magi, Nov 30), since a bounty is what you
  // get for shattering a creature. It is grey because a bounty pays Essence;
  // pass a colour to tint it for a bounty that feeds a faction's Clarity.
  // The facets are drawn as light and shade over the base colour, so any
  // colour works, and they stay clear of the middle where the number sits.
  // A card whose bounty pays a faction's Clarity (bountyFaction) still shows
  // that faction's own symbol for now, and a crown (bounty "{Majesty}", as on
  // every Rival) pays Majesty.
  function crown(card) { return card.bounty == null || card.bounty === '{Majesty}'; }
  function circle() { return '<circle cx="50" cy="50" r="40" fill="' + COLOR.Essence + '"/>'; }
  function bounty(colour) {
    var c = colour || COLOR.Essence, edge = 'stroke="#4a4a4a" stroke-width="3" stroke-linejoin="round"';
    return '<path d="M50 4 L90 36 L50 96 L10 36 Z" fill="' + c + '"/>' +
      // crown (above the girdle) lit, left pavilion in shade
      '<path d="M50 4 L90 36 L10 36 Z" fill="#fff" fill-opacity="0.28"/>' +
      '<path d="M10 36 L50 36 L50 96 Z" fill="#000" fill-opacity="0.12"/>' +
      // crown facets, and pavilion lines that stop short of the number
      '<path d="M10 36 H90 M50 4 L36 36 M50 4 L64 36 M30 20 L36 36 M70 20 L64 36 M36 36 L42 44 M64 36 L58 44 M44 78 L50 96 M56 78 L50 96" ' +
      'fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="1.8"/>' +
      '<path d="M50 4 L90 36 L50 96 L10 36 Z" fill="none" ' + edge + '/>';
  }

  // A multicolor card's badge carries a circle for each faction it uses.
  function cost(fs) {
    if (fs.length === 1 && fs[0] === 'Essence') return essence();
    return '<circle cx="50" cy="50" r="' + R + '" fill="' + COLOR.Essence + '"/>' +
      fs.filter(function (f) { return CORNER[f]; }).map(function (f) {
        var c = CORNER[f];
        return moon(f, 50 + c[0] * OFF, 50 + c[1] * OFF);
      }).join('');
  }

  // Creatures and Overdrives cost pure Clarity; everything else is colored.
  // A card is a creature only if its type line has a Kind (rule A47): a plain
  // "Fortification" is colored even with power, while "Angel Fortification"
  // (a Kind before the type) is a creature and pays pure.
  function costKind(card) {
    var type = card.type || '';
    if (card.kind === 'Entity' && !/^Fortification\b/.test(type)) return 'pure';
    return /\bOverdrive\b/.test(type) ? 'pure' : 'colored';
  }

  // The factions a card uses: its own, plus any others on a multicolor card.
  function factions(card) { return card.factions && card.factions.length ? card.factions : [card.faction]; }

  // Power: an eight-point starburst, taller than wide, diagonals shorter.
  // Outlined so it reads on the light text box too, and only a little
  // taller than wide so it sits in a line of text.
  function power() {
    var pts = [];
    for (var i = 0; i < 16; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 8;
      var r = i % 2 ? 27 : (i % 4 === 0 ? 47 : 34);
      pts.push((50 + Math.cos(a) * r * 0.9).toFixed(1) + ',' + (50 + Math.sin(a) * r * 0.95).toFixed(1));
    }
    return '<polygon points="' + pts.join(' ') + '" fill="#fbfbf4" stroke="#000" stroke-width="3" stroke-linejoin="round"/>';
  }

  // Bloom: one flower per faction, seen from above: Light white lotus,
  // Insight poppy, Resolve carnation, Dark nightshade (thick enough to read
  // in print), Essence dandelion clock.
  function flowerPetals(n, len, w0, wm, fill, spin) {
    var path = 'M' + -w0 + ',0C' + (-wm * 1.1) + ',' + (-len * 0.25) + ' ' + -wm + ',' + (-len * 0.45) + ' ' + (-wm * 0.35) + ',' + (-len * 0.8) +
      'Q0,' + (-len * 1.04) + ' ' + (wm * 0.35) + ',' + (-len * 0.8) + 'C' + wm + ',' + (-len * 0.45) + ' ' + (wm * 1.1) + ',' + (-len * 0.25) + ' ' + w0 + ',0Z';
    var out = '';
    for (var i = 0; i < n; i++) {
      out += '<path d="' + path + '" transform="translate(50 50) rotate(' + (spin + i * 360 / n).toFixed(1) + ')" fill="' + fill + '"/>';
    }
    return out;
  }
  function dots(n, r, size, fill, spin) {
    var out = '';
    for (var i = 0; i < n; i++) {
      var a = spin + i * 2 * Math.PI / n;
      out += '<circle cx="' + (50 + Math.cos(a) * r).toFixed(1) + '" cy="' + (50 + Math.sin(a) * r).toFixed(1) + '" r="' + size + '" fill="' + fill + '"/>';
    }
    return out;
  }
  // A carnation's ruffled edge: a ring of uneven teeth around the centre.
  function frill(n, rOut, rIn, fill, extra, spin) {
    var pts = [];
    for (var i = 0; i < n * 2; i++) {
      var a = spin + i * Math.PI / n, r = i % 2 ? rIn + Math.sin(i * 2.3) * 1.5 : rOut - 3 + Math.sin(i * 1.7) * 3;
      pts.push((50 + Math.cos(a) * r).toFixed(1) + ',' + (50 + Math.sin(a) * r).toFixed(1));
    }
    return '<polygon points="' + pts.join(' ') + '" fill="' + fill + '"' + extra + '/>';
  }
  function bloom(f) {
    var c = BLOOM[f], i, a, out = '';
    if (f === 'Light') {
      return flowerPetals(8, 47, 8, 12, c, 0) + flowerPetals(8, 33, 7, 10, '#f6e3a8', 22.5) + '<circle cx="50" cy="50" r="17" fill="' + c + '"/>';
    }
    if (f === 'Dream') {
      for (i = 0; i < 4; i++) {
        a = Math.PI / 4 + i * Math.PI / 2;
        out += '<circle cx="' + (50 + Math.cos(a) * 17).toFixed(1) + '" cy="' + (50 + Math.sin(a) * 17).toFixed(1) + '" r="23" fill="' + c + '"/>';
      }
      return out + '<circle cx="50" cy="50" r="22" fill="' + c + '"/>' + dots(12, 25, 1.8, '#fff', 0).replace(/fill="#fff"/g, 'fill="#fff" fill-opacity=".55"');
    }
    if (f === 'Resolve') {
      return frill(34, 49, 41, c, '', 0) + frill(22, 36, 30, 'none', ' stroke="#fff" stroke-opacity=".45" stroke-width="1.6" stroke-linejoin="round"', 0.07) +
        frill(16, 25, 21, 'none', ' stroke="#fff" stroke-opacity=".35" stroke-width="1.4" stroke-linejoin="round"', 0.1);
    }
    if (f === 'Dark') return flowerPetals(5, 48, 6.7, 8.6, c, 0) + '<circle cx="50" cy="50" r="12.5" fill="' + c + '"/>';
    for (i = 0; i < 16; i++) {
      a = i * Math.PI / 8;
      out += '<line x1="' + (50 + Math.cos(a) * 14).toFixed(1) + '" y1="' + (50 + Math.sin(a) * 14).toFixed(1) + '" x2="' + (50 + Math.cos(a) * 38).toFixed(1) + '" y2="' + (50 + Math.sin(a) * 38).toFixed(1) + '" stroke="' + c + '" stroke-width="2.6"/>';
    }
    return out + dots(16, 41, 5.2, c, 0) + '<circle cx="50" cy="50" r="20" fill="' + c + '"/>';
  }

  // Majesty: the crown from the site's sigil (assets/art/sigil/sigil-crown.png),
  // with the jewel cutout raised so the base under it is sturdier.
  var CROWN = 'M94.5 37.6 L94.0 37.7 L73.7 53.6 L73.8 54.5 L73.8 54.6 L73.8 55.7 L73.9 55.8 L73.8 55.9 L73.8 56.9 L73.8 57.0 L73.8 57.5 L73.3 58.9 L72.8 60.0 L71.7 61.4 L70.7 62.3 L69.8 63.0 L68.7 63.5 L67.6 63.9 L66.8 63.9 L66.7 64.0 L65.7 64.0 L65.6 64.1 L65.3 64.1 L65.3 64.3 L64.8 65.1 L64.5 66.1 L64.0 66.9 L63.7 67.9 L63.2 68.7 L62.9 69.7 L61.2 73.1 L61.2 73.5 L63.8 73.3 L63.9 73.2 L64.7 73.2 L64.8 73.1 L65.6 73.1 L65.7 73.0 L66.6 73.0 L66.7 72.9 L67.5 72.9 L67.5 72.9 L68.4 72.9 L68.4 72.8 L69.3 72.8 L69.3 72.7 L70.2 72.7 L70.2 72.6 L71.1 72.6 L71.1 72.5 L72.0 72.5 L72.0 72.4 L72.9 72.4 L73.0 72.3 L73.8 72.3 L73.8 72.2 L74.7 72.2 L74.8 72.1 L75.6 72.1 L75.6 72.0 L76.5 72.0 L76.5 72.0 L77.4 72.0 L77.5 71.9 L78.3 71.9 L78.3 71.8 L79.2 71.8 L79.2 71.7 L80.1 71.7 L80.1 71.6 L80.7 71.6 L80.9 71.5 L81.7 69.7 L82.2 68.2 L82.5 67.7 L83.0 66.2 L83.3 65.8 L83.3 65.6 L83.6 65.0 L83.6 64.8 L83.8 64.5 L84.1 63.4 L84.4 63.0 L85.3 60.5 L85.5 60.1 L86.3 58.1 L86.5 57.6 L87.4 55.2 L87.7 54.8 L87.7 54.6 L87.9 54.3 L88.6 52.3 L88.9 51.9 L89.8 49.5 L90.0 49.0 L91.0 46.6 L91.2 46.1 L92.1 43.7 L92.4 43.2 L93.1 41.3 L93.4 40.8 L94.3 38.4 L94.5 37.9ZM47.4 22.9 L46.9 22.9 L29.2 58.6 L28.1 58.3 L27.9 58.3 L24.0 56.9 L23.7 56.9 L19.6 55.5 L19.3 55.5 L15.4 54.1 L15.2 54.1 L11.3 52.8 L11.0 52.8 L6.6 51.3 L6.3 51.3 L6.0 51.1 L5.6 51.1 L5.6 51.4 L15.2 64.7 L15.3 65.2 L23.8 77.2 L24.9 77.2 L25.0 77.1 L25.8 77.1 L25.9 77.0 L26.7 77.0 L26.8 76.9 L27.6 76.9 L27.7 76.8 L28.5 76.8 L28.6 76.7 L29.4 76.7 L29.5 76.6 L30.3 76.6 L30.4 76.5 L31.2 76.5 L31.3 76.5 L32.1 76.5 L32.2 76.4 L33.0 76.4 L33.1 76.3 L33.9 76.3 L34.0 76.2 L34.8 76.2 L34.9 76.1 L35.7 76.1 L35.8 76.0 L36.6 76.0 L36.7 75.9 L37.5 75.9 L37.6 75.8 L38.5 75.8 L38.6 75.7 L39.4 75.7 L39.5 75.7 L40.3 75.7 L40.4 75.6 L41.2 75.6 L41.3 75.5 L42.1 75.5 L42.2 75.4 L43.0 75.4 L43.1 75.3 L43.9 75.3 L44.0 75.2 L44.8 75.2 L44.9 75.1 L45.7 75.1 L45.8 75.0 L46.6 75.0 L46.7 74.9 L47.5 74.9 L47.6 74.8 L48.4 74.8 L48.5 74.8 L49.3 74.8 L49.4 74.7 L50.2 74.7 L50.3 74.6 L51.1 74.6 L51.2 74.5 L52.0 74.5 L52.1 74.4 L53.0 74.4 L53.1 74.3 L53.9 74.3 L54.0 74.2 L54.8 74.2 L54.9 74.1 L58.4 73.8 L58.6 73.8 L59.2 72.4 L59.6 71.6 L60.0 70.6 L60.4 69.8 L60.8 68.8 L61.2 68.0 L61.6 67.0 L63.0 64.1 L63.0 63.7 L62.9 63.6 L62.4 63.5 L61.3 63.0 L60.4 62.3 L59.4 61.4 L58.4 60.0 L57.8 58.9 L57.5 57.8 L57.4 57.0 L57.3 56.9 L57.3 55.9 L57.2 55.8 L57.3 55.7 L57.3 54.6 L57.4 54.5 L57.5 53.7 L57.8 52.6 L58.4 51.5 L59.0 50.6 L59.9 49.6 L60.8 48.9 L62.1 48.2 L62.1 47.8 L56.9 39.2 L56.8 38.8 L55.8 37.2 L55.6 36.8 L54.6 35.2 L54.4 34.8 L53.4 33.3 L52.3 31.3 L51.1 29.3 L50.9 28.9 L50.2 27.8 L50.0 27.3 L49.0 25.8 L48.8 25.3 L47.8 23.8Z';
  function majesty() { return '<path d="' + CROWN + '" fill="#d9b25a" stroke="#000" stroke-width="2.5" stroke-linejoin="round"/>'; }

  var iconCache = {};
  function icon(key, inner) {
    if (!iconCache[key]) {
      iconCache[key] = load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 100 100">' + inner + '</svg>'));
    }
    return iconCache[key];
  }

  // ---- Loading ----
  function load(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('Could not load ' + src.slice(0, 80))); };
      img.src = src;
    });
  }

  var fontsReady = null;
  function fonts() {
    if (!fontsReady) {
      fontsReady = document.fonts && document.fonts.load
        ? Promise.all([
            document.fonts.load(HEAD.replace('{px}', 40)),
            document.fonts.load(BODY.replace('{px}', 40)),
            document.fonts.load(ITALIC.replace('{px}', 40))
          ]).catch(function () {})
        : Promise.resolve();
    }
    return fontsReady;
  }

  function slug(name) { return name.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  // What the footer prints before the number: the card's set and revision.
  function setCode(card) {
    // A card with no release yet counts as Base, as in card-sets.js.
    var rev = /-(r\d+)$/.exec(card.set || 'Fablemire-r2');
    return (card.release || 'Base') + (rev ? '-' + rev[1] : '');
  }

  function pad(n) { return ('000' + n).slice(-4); }
  function artPath(card) { return 'assets/card-art/' + pad(card.number) + '-' + slug(card.name) + '.jpg'; }
  // The address the art is loaded from: artPath plus the file's version tag
  // from art-versions.js (written by tools/stamp-versions.py), so replaced
  // art is never shown from a browser or CDN cache.
  function artUrl(card) {
    var v = window.RC_ART_V && window.RC_ART_V[pad(card.number) + '-' + slug(card.name)];
    return artPath(card) + (v ? '?v=' + v : '');
  }

  // ---- Drawing helpers ----
  function cover(ctx, img, x, y, w, h) {
    var s = Math.max(w / img.width, h / img.height);
    var sw = w / s, sh = h / s;
    ctx.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
  }

  function panel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(235, 240, 245, 0.72)';
    ctx.fillRect(x, y, w, h);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#000';
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
  }

  // ---- Frame shapes for Markers (Rules Bible: type lines) ----
  // Legendary and Rival are Markers, printed on the frame instead of the
  // type line, and each changes the frame's shape so the card reads as
  // different from a plain creature at a glance, even in black and white:
  //   Legendary  name banner swoops up to a regal peak on top, flat below;
  //              the art window's top corners curve up into the banner;
  //              a crown in the rarity spot
  //   Rival      (a Role on the type line, not a Marker) a tattered name
  //              banner: two overlapping round bites out of its bottom edge
  //              and a hole near its right end; the art runs up under it and
  //              has clipped bottom corners; its normal rarity symbol
  // A Legendary Rival uses the Rival frame. Every name banner runs behind
  // the cost symbol.
  function markers(card) { return card.markers || []; }
  function frameStyle(card) {
    var m = markers(card);
    // Rival is a Role (after the dot on the type line); Legendary a Marker.
    var roles = (card.type || '').split(' · ')[1] || '';
    return /\bRival\b/.test(roles) ? 'rival' : m.indexOf('Legendary') !== -1 ? 'legendary' : 'plain';
  }

  var PANEL_FILL = 'rgba(235, 240, 245, 0.72)';
  // The name banner runs from behind the cost symbol (its left end, centred
  // on the symbol, never shows) to the right edge of the art.
  var BAN_L = 70, BAN_R = 711, BAN_T = 36, BAN_B = 120;
  // Rival tatters at the banner's right end: two deep overlapping bites out
  // of its bottom edge, a torn-off corner and a small hole. [x, y, radius]
  var TATTERS = [[662, 120, 22], [688, 112, 13], [716, 98, 15], [697, 64, 6]];

  // The banner's left end tucks behind the cost symbol, with its bottom
  // corner rounded up into the symbol so no corner shows.
  function hiddenLeftEnd(ctx, bottom) {
    ctx.lineTo(BAN_L + 40, bottom);
    ctx.quadraticCurveTo(BAN_L, bottom, BAN_L, bottom - 30);
    ctx.lineTo(BAN_L, BAN_T);
  }

  // One swoop of the Legendary crest: a pointed ogee from the base line up
  // to a sharp peak h above it and back down, drawn from (cx - hw, base) to
  // (cx + hw, base). Every swoop uses the same proportions, scaled, so the
  // crest reads as one geometric pattern.
  function swoop(ctx, cx, hw, base, h) {
    var peak = base - h;
    // An ogee: a full shoulder rising off the base, then a concave sweep
    // into a sharp spike, like the points of a crown.
    ctx.bezierCurveTo(cx - hw * 0.9, base - h * 0.6, cx - hw * 0.05, peak + h * 0.55, cx, peak);
    ctx.bezierCurveTo(cx + hw * 0.05, peak + h * 0.55, cx + hw * 0.9, base - h * 0.6, cx + hw, base);
  }

  // keep: add to the current path instead of starting a new one.
  function bannerPath(ctx, style, keep) {
    var L = BAN_L, R = BAN_R, b = BAN_B;
    if (!keep) ctx.beginPath();
    if (style !== 'legendary') {
      ctx.moveTo(L, BAN_T);
      ctx.lineTo(R, BAN_T);
      ctx.lineTo(R, b);
      hiddenLeftEnd(ctx, b);
      ctx.closePath();
      return;
    }
    // Legendary: a regal crest on top (one tall swoop in the middle and two
    // smaller ones stepping down on each side), the same
    // height as before so the name never runs into it; flat below, with
    // each bottom corner curling down and in over the art like a breaking
    // wave turned upside down.
    // Centred on the card: a tall swoop flanked by two smaller ones on each
    // side, each a scaled copy, running edge to edge without a gap.
    var base = BAN_T + 22, mid = W / 2;
    var crest = [[0, 76, 36], [134, 44, 27], [214, 26, 18]];   // [offset, half-width, height]
    ctx.moveTo(L, base);
    ctx.lineTo(mid - 244, base);
    [2, 1].forEach(function (i) { var c = crest[i]; swoop(ctx, mid - c[0], c[1], base, c[2]); });
    swoop(ctx, mid, crest[0][1], base, crest[0][2]);
    [1, 2].forEach(function (i) { var c = crest[i]; swoop(ctx, mid + c[0], c[1], base, c[2]); });
    ctx.lineTo(R, base);
    ctx.lineTo(R, b);
    // The two bottom corners, mirror images about the card's centre, curl
    // down and in over the art like a breaking wave turned upside down.
    var cw = 66, cd = 46, lc = W - R;
    ctx.bezierCurveTo(R, b + 26, R - 10, b + cd - 2, R - 30, b + cd);
    ctx.quadraticCurveTo(R - 24, b + 34, R - 36, b + 24);
    ctx.quadraticCurveTo(R - 46, b + 10, R - cw, b);
    ctx.lineTo(lc + cw, b);
    ctx.quadraticCurveTo(lc + 46, b + 10, lc + 36, b + 24);
    ctx.quadraticCurveTo(lc + 24, b + 34, lc + 30, b + cd);
    ctx.bezierCurveTo(lc + 10, b + cd - 2, lc, b + 26, lc, b);
    // Up into the cost symbol, where the banner's left end hides.
    ctx.quadraticCurveTo(lc, BAN_L + 20, L, BAN_L + 16);
    ctx.closePath();
  }

  // Fill the banner, cut the Rival tatters out of it, and outline it all
  // with a 4px line on the inside of every edge, cuts included.
  function nameBanner(ctx, style) {
    var cuts = style === 'rival' ? TATTERS : [];
    function layer(paint) {
      var c = document.createElement('canvas');
      c.width = W; c.height = H;
      var g = c.getContext('2d');
      paint(g);
      g.globalCompositeOperation = 'destination-out';
      cuts.forEach(function (t) { g.beginPath(); g.arc(t[0], t[1], t[2], 0, Math.PI * 2); g.fill(); });
      ctx.drawImage(c, 0, 0);
    }
    layer(function (g) {
      bannerPath(g, style);
      // The Legendary banner covers the top of the art, so it's less see-through.
      g.fillStyle = style === 'legendary' ? 'rgba(235, 240, 245, 0.88)' : PANEL_FILL;
      g.fill();
    });
    layer(function (g) {
      bannerPath(g, style);
      g.clip();
      g.lineWidth = 8;
      g.strokeStyle = '#000';
      bannerPath(g, style);
      g.stroke();
      cuts.forEach(function (t) { g.beginPath(); g.arc(t[0], t[1], t[2], 0, Math.PI * 2); g.stroke(); });
    });
  }

  // The art window's outline. Legendary: its top tucks up behind the name
  // banner, and its top corners curve up into it. Rival: its top also runs up
  // behind the banner, so the art shows through the tatters; its bottom
  // corners are clipped.
  function artPathShape(ctx, x, y, w, h, style) {
    ctx.beginPath();
    if (style === 'legendary') {
      var top = y - 30, r = 64;
      ctx.moveTo(x, y + h);
      ctx.lineTo(x, top + r);
      ctx.quadraticCurveTo(x, top, x + r, top);
      ctx.lineTo(x + w - r, top);
      ctx.quadraticCurveTo(x + w, top, x + w, top + r);
      ctx.lineTo(x + w, y + h);
    } else if (style === 'rival') {
      var c = 40, t = y - 30;
      ctx.moveTo(x, t); ctx.lineTo(x + w, t);
      ctx.lineTo(x + w, y + h - c); ctx.lineTo(x + w - c, y + h); ctx.lineTo(x + c, y + h);
      ctx.lineTo(x, y + h - c);
    } else ctx.rect(x, y, w, h);
    ctx.closePath();
  }

  // The rarity spot: Legendary shows a crown instead of its rarity symbol.
  function markerSymbol(ctx, style, cx, cy) {
    ctx.fillStyle = '#000';
    ctx.beginPath();
    if (style === 'legendary') {
      ctx.moveTo(cx - 17, cy + 12); ctx.lineTo(cx - 19, cy - 10); ctx.lineTo(cx - 9, cy - 1);
      ctx.lineTo(cx, cy - 15); ctx.lineTo(cx + 9, cy - 1); ctx.lineTo(cx + 19, cy - 10);
      ctx.lineTo(cx + 17, cy + 12);
      ctx.closePath();
      ctx.fill();
      [-19, 0, 19].forEach(function (dx) {
        ctx.beginPath();
        ctx.arc(cx + dx, cy + (dx ? -12 : -17), 3.2, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  }

  function noArt(ctx, x, y, w, h) {
    ctx.fillStyle = '#1b1915';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#8a8175';
    ctx.font = HEAD.replace('{px}', 34);
    ctx.textAlign = 'center';
    ctx.fillText('Art to come', x + w / 2, y + h / 2 + 12);
  }

  // Text that must sit on one line: shrink until it fits.
  function line(ctx, text, font, size, x, y, maxW, align) {
    do { ctx.font = font.replace('{px}', size); } while (ctx.measureText(text).width > maxW && --size > 12);
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  }

  // The art credit: one line if it fits at a readable size, else two.
  function credit(ctx, text, x, y, maxW) {
    ctx.textAlign = 'center';
    for (var size = 24; size >= 19; size--) {
      ctx.font = BODY.replace('{px}', size);
      if (ctx.measureText(text).width <= maxW) { ctx.fillText(text, x, y); return; }
    }
    ctx.font = BODY.replace('{px}', 20);
    var lines = wrap(ctx, text, maxW).slice(0, 2);
    lines.forEach(function (l, i) { ctx.fillText(l, x, y - 20 + i * 22, maxW); });
  }

  function wrap(ctx, text, maxW) {
    var lines = [], cur = '';
    text.split(/\s+/).forEach(function (word) {
      var next = cur ? cur + ' ' + word : word;
      if (cur && ctx.measureText(next).width > maxW) { lines.push(cur); cur = word; } else cur = next;
    });
    if (cur) lines.push(cur);
    return lines;
  }

  // ---- Symbols in rules text ----
  // {Light} {Insight} {Resolve} {Ink} (or {Dream}, {Dark}) and the emoji
  // ⚪ 🔵 🔴 ⚫ draw that faction's own symbol; {Essence} the plain grey
  // circle, which means any resource (Essence can always stand in, so a cost
  // any resource pays is written {Essence 2}); {Essence only} the Essence
  // cross, which only Essence can pay ({Essence only 2} with a number);
  // {Any} is an old alias of {Essence}; {Essence Ink} and the like the grey
  // circle with that faction's circle orbiting it.
  // {Power 1} and {Bounty 0} draw the Power starburst or the Bounty circle
  // with that number inside, for figments and the like. A number after a
  // faction or Essence ({Insight 2}, {Essence 1}) puts it inside that
  // symbol, for costs and amounts of a resource.
  var NAMES = { Light: 'Light', Insight: 'Dream', Dream: 'Dream', Resolve: 'Resolve', Ink: 'Dark', Dark: 'Dark' };
  var EMOJI = { '⚪': 'Light', '🔵': 'Dream', '🔴': 'Resolve', '⚫': 'Dark' };
  var TOKEN = /\{(Any|Essence only|Essence|Light|Insight|Dream|Resolve|Ink|Dark|Power|Bounty)(?: (Light|Insight|Dream|Resolve|Ink|Dark|\d+|X))?\}|⚪|🔵|🔴|⚫/g;

  function tokenKey(m, a, b) {
    if (EMOJI[m]) return 'pure ' + EMOJI[m];
    if (a === 'Power' || a === 'Bounty') return /^(\d+|X)$/.test(b || '') ? (a === 'Bounty' ? 'shard' : 'power') + ' ' + b : null;
    if (/^(\d+|X)$/.test(b || '')) {
      if (a === 'Essence' || a === 'Any') return 'bounty ' + b;
      if (a === 'Essence only') return 'cross ' + b;
      return NAMES[a] ? 'num ' + NAMES[a] + ' ' + b : null;
    }
    if (a === 'Essence only') return b ? null : 'essence';
    if (a === 'Any') return b ? null : 'circle';
    if (a === 'Essence') return b ? 'orbit ' + NAMES[b] : 'circle';
    return b ? null : 'pure ' + NAMES[a];
  }
  function inlineKeys(text) {
    var keys = [];
    String(text || '').replace(TOKEN, function (m, a, b) {
      var k = tokenKey(m, a, b);
      if (k && keys.indexOf(k) === -1) keys.push(k);
      return m;
    });
    return keys;
  }
  function glyph(key) {
    var p = key.split(' ');
    if (p[0] === 'power') return icon('power', power());
    if (p[0] === 'bounty') return icon('circle', circle());
    if (p[0] === 'shard') return icon('bounty', bounty());
    if (p[0] === 'cross') return icon('essence', essence());
    if (p[0] === 'num') return glyph('pure ' + p[1]);
    return icon(key, p[0] === 'pure' ? pure(p[1]) : p[0] === 'orbit' ? cost([p[1]]) : p[0] === 'circle' ? circle() : essence());
  }

  // Text becomes runs of plain text and symbols; each symbol is one
  // private-use character standing in for its key.
  var PUA = 0xE000;
  function encode(text, keys) {
    return String(text || '').replace(TOKEN, function (m, a, b) {
      var k = tokenKey(m, a, b);
      return k ? String.fromCharCode(PUA + keys.indexOf(k)) : m;
    });
  }
  function isGlyph(ch) { return ch.charCodeAt(0) >= PUA && ch.charCodeAt(0) < PUA + 64; }
  function pieces(str) { return str.split(/([-])/).filter(Boolean); }
  function glyphSize(ctx) { return parseFloat(/(\d+(\.\d+)?)px/.exec(ctx.font)[1]) * 1.15; }
  // Stat symbols hold a number, so they take more room than the others.
  var lineKeys = [];
  function advance(g, p) {
    var key = lineKeys[p.charCodeAt(0) - PUA] || '';
    return /^power /.test(key) ? g * 1.3 : /^(bounty|shard|num|cross) /.test(key) ? g * 1.1 : g;
  }
  function measure(ctx, str) {
    var g = glyphSize(ctx);
    return pieces(str).reduce(function (w, p) { return w + (isGlyph(p) ? advance(g, p) : ctx.measureText(p).width); }, 0);
  }
  // A line break in the text ("\n") always starts a new line, so a choice's
  // options or a Tale's chapters each get their own.
  function wrapRich(ctx, text, maxW) {
    var lines = [];
    text.split('\n').forEach(function (para) {
      var cur = '';
      para.split(/[ \t]+/).forEach(function (word) {
        if (!word) return;
        var next = cur ? cur + ' ' + word : word;
        if (cur && measure(ctx, next) > maxW) { lines.push(cur); cur = word; } else cur = next;
      });
      lines.push(cur);
    });
    return lines;
  }
  function drawRich(ctx, str, cx, y, keys, glyphs) {
    var g = glyphSize(ctx), x = cx - measure(ctx, str) / 2;
    ctx.textAlign = 'left';
    pieces(str).forEach(function (p) {
      if (isGlyph(p)) {
        // The Essence and orbit symbols have more room around them in their
        // boxes than a faction's own circle, so they're drawn larger to match.
        var key = keys[p.charCodeAt(0) - PUA], img = glyphs[key], stat = /^(power|bounty|shard|cross|num \w+) /.exec(key);
        var a = advance(g, p), d = key === 'essence' ? g * 1.25 : stat && stat[1] === 'cross' ? g * 1.45 : /^orbit/.test(key) ? g * 1.1 :
          stat ? (stat[1] === 'power' ? g * 1.45 : stat[1] === 'shard' ? g * 1.1 : g * 1.3) : g;
        var cy = y - g * 0.8 + g / 2;
        if (img) ctx.drawImage(img, x + (a - d) / 2, cy - d / 2, d, d);
        if (stat) {
          var font = ctx.font, fill = ctx.fillStyle, n = key.slice(stat[0].length);
          number(ctx, n, x + a / 2, cy, Math.round(g * (stat[1] === 'power' ? (n.length > 1 ? 0.5 : 0.62) : stat[1] === 'shard' ? (n.length > 1 ? 0.45 : 0.6) : (n.length > 1 ? 0.6 : 0.75))),
            stat[1] === 'power' || stat[1] === 'shard' || stat[1] === 'num Light');
          ctx.font = font; ctx.textAlign = 'left'; ctx.fillStyle = fill;
        }
        x += a;
      } else {
        ctx.fillText(p, x, y);
        x += ctx.measureText(p).width;
      }
    });
  }

  // Rules text, then any closing quotation as italic flavour text, centred in
  // the box and shrunk until both fit.
  function rulesText(ctx, text, x, y, w, h, glyphs) {
    var keys = lineKeys = inlineKeys(text);
    text = encode(text, keys);
    // A closing quote is flavour only when it follows a finished sentence, so
    // quoted ability text ("...with "Strike: ..."") stays rules text. Flavour
    // that isn't a quotation (or has an attribution) goes in *asterisks*,
    // which aren't printed.
    var m = /^((?:[\s\S]*?[.!?)"])?)\s*("[^"]*"|\*[^*]+\*)\s*$/.exec(text || '');
    var rules = m ? m[1] : (text || ''), flavor = m ? m[2].replace(/^\*|\*$/g, '') : '';
    // Pick the largest size that fits. List entries (choices, chapters,
    // Endings, deeds) shouldn't end on a lone word or under a quarter line, so
    // down to 32px (80%) a smaller size is used if it leaves fewer stubs.
    var size, L, best = null;
    for (size = 40; size >= 14; size--) {
      L = layoutRules(ctx, rules, flavor, w, size);
      if (L.height > h && size > 14) continue;
      if (!best || L.stubs < best.L.stubs) best = { size: size, L: L };
      if (!best.L.stubs || size <= 32) break;
    }
    size = best.size; L = best.L;
    if (L.stubs && typeof window !== 'undefined') (window.RC_STUBS = window.RC_STUBS || []).push(text.slice(0, 40));
    var top = y + (h - L.height) / 2 + size * 1.14 * 0.8;
    L.lines.forEach(function (l) {
      ctx.font = (l.italic ? ITALIC : BODY).replace('{px}', size);
      var cx = l.left ? x + INSET + l.indent + measure(ctx, l.s) / 2 : x + w / 2;
      drawRich(ctx, l.s, cx, top + l.y, keys, glyphs || {});
    });
  }

  // A paragraph that starts like this is a list entry: left-aligned, with
  // wrapped lines indented under its text and a little space around the list.
  var ITEM = /^(•|\d+\.|Ending\b|Deed:|Reward:|Each deed:|Fifth deed:)/;
  var INSET = 8;
  function layoutRules(ctx, rules, flavor, w, size) {
    var lh = size * 1.14, pad = size * 0.3, y = 0, lines = [], stubs = 0, prevItem = false;
    ctx.font = BODY.replace('{px}', size);
    (rules ? rules.split('\n') : []).forEach(function (para, i) {
      var item = ITEM.test(para);
      if (item !== prevItem && i > 0) y += pad;
      if (item) {
        var iw = w - 2 * INSET, marker = /^(•|\d+\.)\s/.exec(para), ind = marker ? measure(ctx, marker[0]) : 0;
        var first = wrapRich(ctx, para, iw)[0], rest = para.slice(first.length).trim();
        lines.push({ s: first, left: true, indent: 0, y: y }); y += lh;
        var more = rest ? wrapRich(ctx, rest, iw - ind) : [];
        more.forEach(function (s) { lines.push({ s: s, left: true, indent: ind, y: y }); y += lh; });
        var last = more.length ? more[more.length - 1] : null;
        if (last && (measure(ctx, last) < (iw - ind) / 4 || !/\s/.test(last.trim()))) stubs++;
      } else {
        wrapRich(ctx, para, w).forEach(function (s) { lines.push({ s: s, y: y }); y += lh; });
      }
      prevItem = item;
    });
    if (prevItem && flavor) y += pad;
    if (rules && flavor) y += size * 0.5;
    if (flavor) {
      ctx.font = ITALIC.replace('{px}', size);
      wrapRich(ctx, flavor, w).forEach(function (s) { lines.push({ s: s, italic: true, y: y }); y += lh; });
    }
    return { lines: lines, height: y, stubs: stubs };
  }

  // A number on an icon: plain black on light icons, white on dark ones.
  // Ink and Insight numbers print pale yellow so they read on black and blue.
  var PALE = '#f4e285';
  function numberColor(f, dark) { return (f === 'Dark' || f === 'Dream') && !dark ? PALE : dark; }
  function number(ctx, v, cx, cy, size, dark) {
    ctx.font = HEAD.replace('{px}', size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = typeof dark === 'string' ? dark : dark ? '#111' : '#fff';
    ctx.fillText(String(v), cx, cy + size * 0.04);
    ctx.textBaseline = 'alphabetic';
  }

  function rarity(ctx, r, cx, cy) {
    ctx.fillStyle = '#000';
    ctx.beginPath();
    if (r === 'Common') ctx.arc(cx, cy, 9, 0, Math.PI * 2);
    else if (r === 'Uncommon') { ctx.moveTo(cx, cy - 13); ctx.lineTo(cx + 12, cy); ctx.lineTo(cx, cy + 13); ctx.lineTo(cx - 12, cy); }
    else {
      var pts = r === 'Legendary' ? 4 : 5, inner = r === 'Legendary' ? 4.5 : 6;
      for (var i = 0; i < pts * 2; i++) {
        var a = -Math.PI / 2 + i * Math.PI / pts, rr = i % 2 ? inner : 15;
        ctx[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
    }
    ctx.closePath();
    ctx.fill();
  }

  // ---- The card ----
  function draw(card) {
    var entity = card.kind === 'Entity';
    var fs = factions(card), multi = fs.length > 1;
    // The cost symbol shows how the card is paid:
    //   pure Clarity (creatures, Overdrives): the faction's own symbol
    //   colored (everything else: spells, Technics, Equipment, Fortifications,
    //     Battlegrounds, Stances): the grey circle with the faction's circle
    //     orbiting it, 1 Clarity + Essence for the rest
    // Essence cards: spells and non-creature permanents take any resource,
    // so they show the Essence cross; Essence creatures and Overdrives (such
    // as Dream Time) take Essence only, so they show the plain grey circle.
    // Multicolor cards show every faction's circle.
    var kind = costKind(card), full = kind === 'pure' && !multi && CORNER[card.faction];
    var badge = full ? glyph('pure ' + card.faction) :
      kind === 'pure' && !multi && card.faction === 'Essence' ? icon('circle', circle()) : icon('cost-' + fs.join('-'), cost(fs));
    var icons = [badge];
    var inline = inlineKeys(card.text);
    if (entity) {
      icons.push(icon('bloom-' + card.faction, bloom(card.faction)), icon('power', power()),
        crown(card) ? icon('majesty', majesty()) :
          CORNER[card.bountyFaction] ? glyph('pure ' + card.bountyFaction) : icon('bounty', bounty()));
    }
    return Promise.all([
      load('assets/card-bg/' + BG[multi ? 'Essence' : card.faction] + '.jpg'),
      // artSrc: the editor's unsaved upload. A card without art yet
      // (art: false) gets a plain art window instead.
      card.artSrc || card.art !== false ? load(card.artSrc || artUrl(card)) : null,
      Promise.all(icons),
      fonts(),
      Promise.all(inline.map(glyph))
    ]).then(function (got) {
      var bg = got[0], art = got[1], ic = got[2], glyphs = {};
      inline.forEach(function (k, i) { glyphs[k] = got[4][i]; });
      var canvas = document.createElement('canvas');
      canvas.width = W; canvas.height = H;
      var ctx = canvas.getContext('2d');

      var style = frameStyle(card);
      // textRoom (optional, px): a card with long text takes this much height
      // from the bottom of the art window and gives it to the text box.
      var up = Math.max(0, Math.min(160, +card.textRoom || 0)), artH = 409 - up;
      cover(ctx, bg, 0, 0, W, H);
      panel(ctx, 44, 528 - up, 667, 70);     // type line
      panel(ctx, 44, 596 - up, 667, 404 + up);    // text box
      ctx.save();
      artPathShape(ctx, 46, 118, 663, artH, style);
      ctx.clip();
      // Legendary: the art stops exactly at the banner's edge, curls
      // included, so it never shows through the banner.
      if (style === 'legendary') {
        ctx.beginPath();
        ctx.rect(0, 0, W, H);
        bannerPath(ctx, style, true);
        ctx.clip('evenodd');
      }
      if (art) cover(ctx, art, 46, 118, 663, artH);
      else noArt(ctx, 46, 118, 663, artH);
      ctx.restore();
      // Outline the art window, but not the part tucked behind the banner.
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 118, W, H); ctx.clip();
      ctx.lineWidth = 4; ctx.strokeStyle = '#000';
      artPathShape(ctx, 46, 118, 663, artH, style);
      ctx.stroke();
      ctx.restore();
      // Name banner over the art's top edge, running behind the cost symbol.
      nameBanner(ctx, style);
      ctx.lineWidth = 18;
      ctx.strokeRect(9, 9, W - 18, H - 18);   // outer border

      ctx.fillStyle = '#000';
      // The Rival banner's hole sits at its right end, so its name stops short.
      if (style === 'rival') line(ctx, card.name, HEAD, 44, 400, 98, 540, 'center');
      else line(ctx, card.name, HEAD, 44, 413, 98, 572, 'center');
      line(ctx, card.type || '', HEAD, 38, 56, 577 - up, 586, 'left');
      if (style === 'legendary') markerSymbol(ctx, style, 680, 563 - up);
      else rarity(ctx, card.rarity, 680, 563 - up);
      rulesText(ctx, card.text, 56, 602 - up, 644, 331 + up, glyphs);

      // Footer, just above the text box's bottom edge: set and number between
      // the bloom and power icons, the artist between power and bounty.
      // The set is the card's own (release: Base or an expansion) with the
      // revision from its set field, e.g. Base-r2-#0001, Fablemire-r2-#0011.
      line(ctx, setCode(card) + '-#' + pad(card.number), BODY, 24, 217, 986, 186, 'center');
      credit(ctx, 'Art: ' + (card.artist || 'TBD'), 522, 986, 200);

      // Cost, kept clear of the border.
      ctx.drawImage(ic[0], 14, 14, 112, 112);
      number(ctx, card.cost, 70, 70, full ? 42 : 40, numberColor(card.faction, !full || card.faction === 'Light'));
      if (entity) {
        // Stats sit just above the outer border.
        // Only creatures Bloom: a Fortification without a Kind has no Bloom
        // field, so it shows no Bloom icon (rule A47).
        if (card.bloom != null) {
          ctx.drawImage(ic[1], 14, 931, 100, 100);
          number(ctx, card.bloom, 64, 981, 40, numberColor(card.faction, card.faction === 'Light' || card.faction === 'Essence'));
        }
        if (card.power != null) {
          ctx.drawImage(ic[2], 320, 931, 100, 100);
          number(ctx, card.power, 370, 981, 40, true);
        }
        ctx.drawImage(ic[3], 625, 931, 100, 100);
        if (!crown(card)) number(ctx, card.bounty, 675, 981, 40, !CORNER[card.bountyFaction] || card.bountyFaction === 'Light');
      }
      return canvas;
    });
  }

  var urls = {};
  function url(card) {
    var key = card.number + '|' + card.name;
    if (!urls[key]) {
      urls[key] = draw(card).then(function (canvas) {
        return new Promise(function (resolve, reject) {
          canvas.toBlob(function (blob) {
            if (blob) resolve(URL.createObjectURL(blob)); else reject(new Error('Could not save ' + card.name));
          }, 'image/jpeg', 0.92);
        });
      });
      urls[key].catch(function () { delete urls[key]; });
    }
    return urls[key];
  }

  // Put a card's render into an <img>, falling back to its old image file.
  // Resolves to the render's URL, or null when it fell back.
  function show(img, card) {
    return url(card).then(function (u) { img.src = u; return u; },
      function () { img.src = card.image; return null; });
  }

  // Render each <img> only as it nears the screen, so a page of 176 cards
  // doesn't draw them all at once. Calls done(url or null) for each.
  var watch = null, pending = [];
  function lazy(img, card, done) {
    if (!('IntersectionObserver' in window)) { show(img, card).then(done); return; }
    if (!watch) {
      watch = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting) return;
          watch.unobserve(e.target);
          var job = e.target.__rcJob;
          show(e.target, job.card).then(job.done);
        });
      }, { rootMargin: '600px' });
    }
    img.__rcJob = { card: card, done: done || function () {} };
    watch.observe(img);
  }

  window.RC_RENDER = { draw: draw, url: url, show: show, lazy: lazy, artPath: artPath };
})();
