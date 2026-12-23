// Run: node --test   (no packages needed: the page is replaced by a small stand-in)
const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const code = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");

const element = () => {
  const classes = new Set();
  return {
    on: {},
    classes,
    children: [],
    style: { setProperty() {} },
    classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)) },
    addEventListener(type, fn) { this.on[type] = fn; },
    replaceChildren(...c) { this.children = c; },
  };
};

// apple: which free cell the apple lands on, as Math.random (0 = the first free cell)
function play(t, apple = 0.999) {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const els = {};
  const get = (id) => (els[id] ??= element());
  const win = element();
  const store = {};
  vm.runInNewContext(code, {
    document: { getElementById: get, querySelectorAll: () => [], createElement: element },
    window: win,
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)) },
    Math: Object.assign(Object.create(Math), { random: () => apple }),
    setInterval, clearInterval, setTimeout,
  });
  const key = (k, code = "") => {
    const e = { key: k, code, prevented: false, preventDefault() { this.prevented = true; } };
    win.on.keydown(e);
    return e.prevented;
  };
  return {
    key,
    store,
    ticks: (n) => { for (let i = 0; i < n; i++) t.mock.timers.tick(300); },
    text: (id) => String(get(id).textContent),
    over: () => /Game over/.test(get("overlayText").textContent),
    head: () => get("grid").children.findIndex((c) => c.classes.has("head")),
    click: (id) => get(id).on.click(),
  };
}

test("any first key works: Up does not end the game at once", (t) => {
  const g = play(t);
  g.key("ArrowUp");
  g.ticks(1);
  assert.strictEqual(g.over(), false);
});

test("the four walls end the game, and only at the edge", (t) => {
  for (const [key, steps] of [["ArrowRight", 6], ["ArrowUp", 4], ["ArrowDown", 5]]) {
    const g = play(t);
    g.key(key);
    g.ticks(steps);
    assert.strictEqual(g.over(), false, `${key} after ${steps}`);
    g.ticks(1);
    assert.strictEqual(g.over(), true, key);
    t.mock.timers.reset();
  }
  const g = play(t);
  g.key("ArrowDown");
  g.ticks(1);
  g.key("ArrowLeft");
  g.ticks(3);
  assert.strictEqual(g.over(), false);
  g.ticks(1);
  assert.strictEqual(g.over(), true);
});

test("two quick keys cannot turn the snake back into itself", (t) => {
  const g = play(t);
  g.key("d");
  g.key("w");
  g.key("a"); // still walking right
  g.ticks(1);
  assert.strictEqual(g.head(), 33);
  assert.strictEqual(g.over(), false);
});

test("arrow keys never scroll the page during a game, and do after it", (t) => {
  const g = play(t);
  g.key("ArrowDown");
  g.ticks(1);
  assert.strictEqual(g.key("ArrowUp"), true);
  g.ticks(10);
  assert.strictEqual(g.over(), true);
  assert.strictEqual(g.key("ArrowDown"), false);
});

test("W A S D work on a Hebrew layout", (t) => {
  const g = play(t);
  g.key("ד", "KeyS");
  g.ticks(1);
  assert.strictEqual(g.head(), 53);
});

test("New Game in the middle keeps the best score", (t) => {
  const g = play(t, 0); // the apple is on cell 0, the top left corner
  g.key("w");
  g.ticks(4);
  g.key("a");
  g.ticks(3);
  assert.strictEqual(g.text("score"), "1");
  g.click("resetBtn");
  assert.strictEqual(g.text("best"), "1");
  assert.strictEqual(g.store.snake_best, "1");
});
