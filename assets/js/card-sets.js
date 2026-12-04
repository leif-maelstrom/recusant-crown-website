// Sets and formats: which cards a table, the Deck Builder or the Library
// loads.
//
// Every card in card-data.js names its set in "release": "Base" (all a deck
// needs; grows over time) or an expansion ("Fablemire"). A format is the
// sets you play with. Each expansion's format is Base plus that expansion
// and takes its name; Open is every card, whatever its set.
//
// To add an expansion: tag its cards with the new release, add it to SETS,
// and add its format to FORMATS (newest first, so it becomes the default).
//
// The chosen format is kept on this device (rc-format-v1) and shared by the
// Solo Table, Sandbox Table and Deck Builder, so a pick on one is the pick
// on all of them.
(function () {
  var SETS = ['Base', 'Fablemire'];
  var FORMATS = [
    { id: 'fablemire', name: 'Fablemire', note: 'Base + Fablemire', sets: ['Base', 'Fablemire'] },
    { id: 'base', name: 'Base', note: 'Base set only', sets: ['Base'] },
    { id: 'open', name: 'Open', note: 'every card, any set', sets: null }
  ];
  var KEY = 'rc-format-v1';

  function find(id) {
    return FORMATS.filter(function (f) { return f.id === id; })[0] || FORMATS[0];
  }

  // The chosen format's id (the newest expansion's until one is picked).
  function current() {
    var id = null;
    try { id = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
    return find(id).id;
  }

  // A format by id; the chosen one if no id is given.
  function format(id) { return find(id == null ? current() : id); }

  function choose(id) {
    id = find(id).id;
    try { localStorage.setItem(KEY, id); } catch (e) { /* private mode */ }
    listeners.forEach(function (fn) { fn(id); });
    return id;
  }

  function setOf(card) { return (card && card.release) || 'Base'; }

  // Is this card legal in the format (the current one if none is named)?
  function allows(card, id) {
    var f = format(id || null);
    return !f.sets || f.sets.indexOf(setOf(card)) !== -1;
  }

  // A deck's matched entries ({qty, card}) split into what the format keeps
  // and what it leaves out.
  function split(entries, id) {
    var keep = [], out = [];
    entries.forEach(function (e) { (allows(e.card, id) ? keep : out).push(e); });
    return { keep: keep, out: out };
  }

  // Fill a <select> with the formats and keep it in step with the saved
  // choice. onChange(id) runs after the user picks one.
  var listeners = [];
  function picker(select, onChange) {
    if (!select) return;
    select.innerHTML = FORMATS.map(function (f) {
      return '<option value="' + f.id + '">' + f.name + ' (' + f.note + ')</option>';
    }).join('');
    select.value = current();
    select.addEventListener('change', function () { choose(select.value); });
    listeners.push(function (id) {
      select.value = id;
      if (onChange) onChange(id);
    });
  }

  // Another tab picked a format: follow it.
  window.addEventListener('storage', function (e) {
    if (e.key === KEY) listeners.forEach(function (fn) { fn(current()); });
  });

  window.RC_SETS = {
    SETS: SETS, FORMATS: FORMATS,
    format: format, current: current, choose: choose,
    setOf: setOf, allows: allows, split: split, picker: picker
  };
})();
