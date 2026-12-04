/* Tiny template runtime for the Flow site: {{holes}}, <sc-if>, <sc-for>, events, and DOM patching. */
(function () {
  var HTML_NS = 'http://www.w3.org/1999/xhtml';
  var HOLE = /\{\{([^}]+)\}\}/g;

  function lookup(scope, path) {
    path = path.trim();
    if (path === 'true') return true;
    if (path === 'false') return false;
    if (path === 'null') return null;
    if (/^-?\d+(\.\d+)?$/.test(path)) return +path;
    if (/^'.*'$/.test(path)) return path.slice(1, -1);
    var parts = path.split('.');
    var v;
    for (var i = scope.length - 1; i >= 0; i--) {
      if (scope[i] && Object.prototype.hasOwnProperty.call(scope[i], parts[0])) { v = scope[i][parts[0]]; break; }
    }
    for (var k = 1; k < parts.length; k++) { if (v == null) return undefined; v = v[parts[k]]; }
    return v;
  }
  function interp(str, scope) {
    return str.replace(HOLE, function (_, p) { var v = lookup(scope, p); return v == null ? '' : String(v); });
  }
  function whole(str) { var m = (str || '').match(/^\s*\{\{([^}]+)\}\}\s*$/); return m ? m[1] : null; }

  function build(node, scope, out) {
    if (node.nodeType === 3) {
      var t = node.nodeValue;
      out.push({ t: 3, v: t.indexOf('{{') >= 0 ? interp(t, scope) : t });
      return;
    }
    if (node.nodeType !== 1) return;
    var tag = node.localName;
    if (tag === 'sc-if') {
      var p = whole(node.getAttribute('value'));
      if (p && lookup(scope, p)) kids(node, scope, out);
      return;
    }
    if (tag === 'sc-for') {
      var list = lookup(scope, whole(node.getAttribute('list')) || '') || [];
      var as = node.getAttribute('as') || 'item';
      for (var i = 0; i < list.length; i++) {
        var frame = { $index: i }; frame[as] = list[i];
        kids(node, scope.concat([frame]), out);
      }
      return;
    }
    var v = { t: 1, ns: node.namespaceURI, tag: tag, attrs: {}, ev: {}, kids: [] };
    for (var a = 0; a < node.attributes.length; a++) {
      var at = node.attributes[a], n = at.name, w = whole(at.value);
      if (n.indexOf('hint-') === 0) continue;
      if (n.indexOf('on') === 0 && w) {
        var type = n.slice(2).toLowerCase();
        if (type === 'change' && (tag === 'input' || tag === 'textarea')) type = 'input';
        v.ev[type] = lookup(scope, w);
        continue;
      }
      v.attrs[n] = at.value.indexOf('{{') >= 0 ? interp(at.value, scope) : at.value;
    }
    kids(node, scope, v.kids);
    out.push(v);
  }
  function kids(node, scope, out) { for (var c = node.firstChild; c; c = c.nextSibling) build(c, scope, out); }

  function setAttrs(el, old, v) {
    for (var o in old) if (!(o in v.attrs)) el.removeAttribute(o);
    for (var n in v.attrs) {
      var val = v.attrs[n];
      if (n === 'value' && (v.tag === 'input' || v.tag === 'textarea')) { if (el.value !== val) el.value = val; continue; }
      if (old[n] !== val) el.setAttribute(n, val);
    }
    for (var t in v.ev) {
      if (!(t in el.__ev)) (function (type) {
        el.addEventListener(type, function (e) { var f = el.__ev[type]; if (typeof f === 'function') f(e); });
      })(t);
      el.__ev[t] = v.ev[t];
    }
    for (var e in el.__ev) if (!(e in v.ev)) el.__ev[e] = null;
  }
  function create(v) {
    if (v.t === 3) return document.createTextNode(v.v);
    var el = v.ns === HTML_NS ? document.createElement(v.tag) : document.createElementNS(v.ns, v.tag);
    el.__ev = {};
    setAttrs(el, {}, v);
    for (var i = 0; i < v.kids.length; i++) el.appendChild(create(v.kids[i]));
    el.__v = v;
    return el;
  }
  function patch(parent, vk) {
    var cur = parent.childNodes;
    for (var i = 0; i < vk.length; i++) {
      var v = vk[i], c = cur[i];
      if (!c) { parent.appendChild(create(v)); continue; }
      if (v.t === 3) {
        if (c.nodeType === 3) { if (c.nodeValue !== v.v) c.nodeValue = v.v; }
        else parent.replaceChild(create(v), c);
        continue;
      }
      if (c.nodeType !== 1 || !c.__v || c.__v.tag !== v.tag || c.__v.ns !== v.ns) { parent.replaceChild(create(v), c); continue; }
      setAttrs(c, c.__v.attrs, v);
      c.__v = v;
      patch(c, v.kids);
    }
    while (cur.length > vk.length) parent.removeChild(parent.lastChild);
  }

  function DCLogic(props) { this.props = props || {}; this.state = {}; }
  DCLogic.prototype.setState = function (o) {
    if (typeof o === 'function') o = o(this.state);
    Object.assign(this.state, o);
    if (this.__schedule) this.__schedule();
  };
  DCLogic.prototype.forceUpdate = function () { if (this.__schedule) this.__schedule(); };
  DCLogic.prototype.renderVals = function () { return {}; };

  function mount(Comp, tpl, root) {
    var inst = new Comp({});
    var queued = false;
    function render() {
      queued = false;
      var out = [];
      kids(tpl.content, [{}, inst.renderVals()], out);
      patch(root, out);
    }
    inst.__schedule = function () { if (!queued) { queued = true; Promise.resolve().then(render); } };
    render();
    if (inst.componentDidMount) inst.componentDidMount();
  }

  window.DCLogic = DCLogic;
  window.DC = { mount: mount };
})();
