// Card help for new players, shared by the Solo Table (goldfish.html) and
// the Sandbox Table (sandbox.html):
//   - reminders(card): keywords on a card whose reminder text isn't printed,
//     with the Player Rulebook's wording (its Keywords table)
//   - intent(card): what the card does in plain words (card-fx.js)
//   - hover(card): both, as text for a title attribute
//   - readHtml(card): both, as a block for a card sheet, with rulebook links
//   - openRulebook(query): the Player Rulebook in its own overlay, searchable
// Needs assets/js/rulebook-data.js (built by tools/build-rulebook.py) and,
// for intents, assets/js/card-fx.js. Styles are in assets/css/card-help.css.
(function () {
  var RB = window.RC_RULEBOOK || { sections: [], keywords: {} };
  var SKIP = { Leader: 1, Natural: 1, Reserve: 1 };   // too common as plain words
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function reminders(card) {
    var t = (card && card.text) || '', out = [];
    Object.keys(RB.keywords).forEach(function (k) {
      if (SKIP[k]) return;
      var w = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!new RegExp('\\b' + w + '\\b').test(t)) return;
      if (new RegExp('\\b' + w + '\\b[^\\n(]{0,3}\\(').test(t)) return;   // its reminder is printed
      out.push({ k: k, t: RB.keywords[k] });
    });
    return out;
  }
  function intent(card) { var fx = card && (window.RC_CARD_FX || {})[card.number]; return (fx && fx.intent) || ''; }
  function hover(card) {
    var bits = [card.name], how = intent(card);
    if (how) bits.push('What it does: ' + how);
    reminders(card).forEach(function (r) { bits.push(r.k + ': ' + r.t); });
    return bits.join('\n\n');
  }
  function readHtml(card) {
    var rem = reminders(card), how = intent(card);
    return '<div class="rc-help">' +
      (how ? '<p><b>What it does:</b> ' + esc(how) + '</p>' : '') +
      (rem.length ? '<dl>' + rem.map(function (r) { return '<dt>' + esc(r.k) + '</dt><dd>' + esc(r.t) + '</dd>'; }).join('') + '</dl>' : '') +
      '<p class="rc-help-links">' + rem.map(function (r) { return '<button type="button" class="rc-rb-link" data-rbq="' + esc(r.k) + '">' + esc(r.k) + ' in the rulebook</button>'; }).join('') +
      '<button type="button" class="rc-rb-link" data-rbq="">Open the rulebook</button></p></div>';
  }

  // ---- Rulebook overlay ----
  var box = null;
  function openRulebook(q) {
    if (!box) {
      box = document.createElement('div');
      box.className = 'rc-rb';
      box.hidden = true;
      box.innerHTML = '<div class="rc-rb-box" role="dialog" aria-modal="true" aria-label="Rulebook">' +
        '<button type="button" class="rc-rb-close" aria-label="Close">&times;</button><h3>Rulebook</h3>' +
        '<input type="search" class="rc-rb-q" placeholder="Look something up: Overload, Maneuver, Bounty...">' +
        '<p class="rc-rb-n"></p><div class="rc-rb-list">' + RB.sections.map(function (sec, i) {
          return '<details data-i="' + i + '" class="rc-rb-l' + sec.level + '"><summary>' + esc(sec.title) + '</summary><div class="rc-rb-body">' + sec.html + '</div></details>';
        }).join('') + '</div></div>';
      document.body.appendChild(box);
      box.addEventListener('click', function (e) { if (e.target === box || e.target.closest('.rc-rb-close')) closeRulebook(); });
      box.querySelector('.rc-rb-q').addEventListener('input', filter);
    }
    var input = box.querySelector('.rc-rb-q');
    input.value = q || '';
    box.hidden = false;
    filter();
    box.querySelector('.rc-rb-box').scrollTop = 0;
    if (!q) input.focus();
  }
  function closeRulebook() { if (box) box.hidden = true; }
  function filter() {
    var input = box.querySelector('.rc-rb-q'), words = input.value.toLowerCase().split(/\s+/).filter(Boolean), n = 0;
    [].forEach.call(box.querySelector('.rc-rb-list').children, function (d) {
      var sec = RB.sections[+d.dataset.i], hay = (sec.title + ' ' + sec.html.replace(/<[^>]+>/g, ' ')).toLowerCase();
      var hit = words.every(function (w) { return hay.indexOf(w) >= 0; });
      d.hidden = words.length > 0 && !hit;
      d.open = words.length > 0 && hit;
      if (hit) n++;
    });
    box.querySelector('.rc-rb-n').textContent = words.length ? (n ? n + ' section' + (n === 1 ? '' : 's') + ' mention that.' : 'Nothing found. Try one word.') : 'Tap a section to open it, or search.';
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-rbq]');
    if (t) { e.stopPropagation(); openRulebook(t.dataset.rbq); }
  }, true);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && box && !box.hidden) { e.stopImmediatePropagation(); closeRulebook(); }
  }, true);

  window.RC_HELP = { reminders: reminders, intent: intent, hover: hover, readHtml: readHtml, openRulebook: openRulebook };
})();
