// A minimal DOM for tests that run app.js functions through loadFunctions.
// It supports only what the profiles menu needs: class and dataset lookups,
// compound selectors made of a tag, classes, and data attributes, tree edits,
// and a record of every listener registration.

const camel = (name) => name.replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase());

function parseSelector(selector) {
  const parts = selector.match(/^([a-z]+)?((?:\.[\w-]+|\[[\w-]+(?:="[^"]*")?\])*)$/);
  if (!parts) throw new Error(`Unsupported selector: ${selector}`);
  const conditions = [...parts[2].matchAll(/\.([\w-]+)|\[([\w-]+)(?:="([^"]*)")?\]/g)].map((match) => (
    match[1] ? { className: match[1] } : { attribute: match[2], value: match[3] }
  ));
  return { tag: parts[1], conditions };
}

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName.toLowerCase();
    this.children = [];
    this.parentNode = null;
    this.dataset = {};
    this.attributes = new Map();
    this.listeners = [];
    this.hidden = false;
    this.html = "";
    this.classes = new Set();
    this.isDocumentRoot = false;
    this.focusCount = 0;
    const element = this;
    this.classList = {
      add: (...names) => names.forEach((name) => element.classes.add(name)),
      remove: (...names) => names.forEach((name) => element.classes.delete(name)),
      contains: (name) => element.classes.has(name)
    };
  }

  get className() { return [...this.classes].join(" "); }

  set className(value) { this.classes = new Set(String(value).split(/\s+/).filter(Boolean)); }

  get innerHTML() { return this.html; }

  set innerHTML(value) {
    this.html = String(value);
    for (const child of this.children) child.parentNode = null;
    this.children = [];
  }

  get isConnected() {
    let node = this;
    while (node.parentNode) node = node.parentNode;
    return node.isDocumentRoot;
  }

  append(...nodes) {
    for (const node of nodes) {
      if (node.tagName === "#fragment") {
        const moved = node.children;
        node.children = [];
        for (const child of moved) this.attach(child);
      } else {
        this.attach(node);
      }
    }
  }

  attach(node) {
    node.remove();
    node.parentNode = this;
    this.children.push(node);
  }

  insertBefore(node, reference) {
    node.remove();
    node.parentNode = this;
    const index = reference ? this.children.indexOf(reference) : -1;
    this.children.splice(index === -1 ? this.children.length : index, 0, node);
  }

  replaceWith(node) {
    const parent = this.parentNode;
    const index = parent.children.indexOf(this);
    node.remove();
    node.parentNode = parent;
    parent.children[index] = node;
    this.parentNode = null;
  }

  remove() {
    if (!this.parentNode) return;
    this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1);
    this.parentNode = null;
  }

  setAttribute(name, value) { this.attributes.set(name, String(value)); }

  getAttribute(name) { return this.attributes.has(name) ? this.attributes.get(name) : null; }

  addEventListener(type, handler) { this.listeners.push({ type, handler }); }

  focus() { this.focusCount += 1; }

  select() {}

  matches(selector) {
    const { tag, conditions } = parseSelector(selector);
    if (tag && tag !== this.tagName) return false;
    return conditions.every((condition) => {
      if (condition.className) return this.classes.has(condition.className);
      const key = camel(condition.attribute.replace(/^data-/, ""));
      const isData = condition.attribute.startsWith("data-");
      const value = isData ? this.dataset[key] : this.getAttribute(condition.attribute);
      return value !== undefined && value !== null
        && (condition.value === undefined || value === condition.value);
    });
  }

  closest(selector) {
    for (let node = this; node; node = node.parentNode) {
      if (node.matches && node.matches(selector)) return node;
    }
    return null;
  }

  descendants() {
    return this.children.flatMap((child) => [child, ...child.descendants()]);
  }

  querySelectorAll(selector) { return this.descendants().filter((node) => node.matches(selector)); }

  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}

function createFakeDocument() {
  return {
    createElement: (tagName) => new FakeElement(tagName),
    createDocumentFragment: () => new FakeElement("#fragment")
  };
}

module.exports = { FakeElement, createFakeDocument };
