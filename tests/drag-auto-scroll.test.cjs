const test = require("node:test");
const assert = require("node:assert/strict");
const { appSource, loadFunctions } = require("./app-source-helper.cjs");

const constant = (name) => {
  const match = appSource.match(new RegExp(`const ${name} = (\\d+);`));
  assert.ok(match, `app.js defines ${name}`);
  return Number(match[1]);
};
const ZONE = constant("DRAG_AUTO_SCROLL_ZONE");
const MAX_SPEED = constant("DRAG_AUTO_SCROLL_MAX_SPEED");
const ARM_DISTANCE = constant("DRAG_AUTO_SCROLL_ARM_DISTANCE");

const { policy } = loadFunctions(
  ["dragEdgeDistances", "dragAutoScrollSpeed", "armDragAutoScrollEdges", "dragAutoScrollVelocity"],
  {
    DRAG_AUTO_SCROLL_MAX_SPEED: MAX_SPEED,
    DRAG_AUTO_SCROLL_ARM_DISTANCE: ARM_DISTANCE
  }
);

const allArmed = { left: true, right: true, top: true, bottom: true };
const roomEverywhere = { left: 500, right: 500, top: 500, bottom: 500 };
const edges = { left: 0, top: 0, right: 1000, bottom: 800 };
const velocityAt = (x, y, armed = allArmed, room = roomEverywhere) => ({
  ...policy.dragAutoScrollVelocity(policy.dragEdgeDistances(edges, x, y), ZONE, armed, room)
});

test("speed is zero outside the zone and grows with depth up to the cap at the edge", () => {
  assert.equal(policy.dragAutoScrollSpeed(ZONE, ZONE), 0);
  assert.equal(policy.dragAutoScrollSpeed(ZONE + 40, ZONE), 0);
  const shallow = policy.dragAutoScrollSpeed(ZONE * 0.75, ZONE);
  const deep = policy.dragAutoScrollSpeed(ZONE * 0.25, ZONE);
  assert.ok(shallow > 0 && shallow < deep && deep < MAX_SPEED);
  assert.equal(policy.dragAutoScrollSpeed(0, ZONE), MAX_SPEED);
  // A pointer that left the window keeps the cap and never exceeds it.
  assert.equal(policy.dragAutoScrollSpeed(-300, ZONE), MAX_SPEED);
});

test("the board scrolls toward the nearer edge on each axis", () => {
  assert.deepEqual(velocityAt(500, 400), { x: 0, y: 0 });
  assert.deepEqual(velocityAt(500, 800), { x: 0, y: MAX_SPEED });
  assert.deepEqual(velocityAt(0, 400), { x: -MAX_SPEED, y: 0 });
  const corner = velocityAt(1000, 0);
  assert.equal(corner.x, MAX_SPEED);
  assert.equal(corner.y, -MAX_SPEED);
});

test("an edge with no room left or not armed does not scroll", () => {
  assert.deepEqual(velocityAt(500, 800, allArmed, { ...roomEverywhere, bottom: 0 }), { x: 0, y: 0 });
  assert.deepEqual(velocityAt(500, 800, { ...allArmed, bottom: false }), { x: 0, y: 0 });
  // Another edge's state does not matter.
  assert.deepEqual(velocityAt(500, 800, { ...allArmed, top: false }, { ...roomEverywhere, top: 0 }).y, MAX_SPEED);
});

test("an edge whose zone held the drag's start arms once the pointer leaves the zone or heads for the edge", () => {
  const start = policy.dragEdgeDistances(edges, 500, 760);
  const armed = { left: true, right: true, top: true, bottom: false };

  // Sideways along the edge, and a little nearer: still off.
  policy.armDragAutoScrollEdges(armed, policy.dragEdgeDistances(edges, 800, 760), start, ZONE);
  policy.armDragAutoScrollEdges(armed, policy.dragEdgeDistances(edges, 800, 760 + ARM_DISTANCE - 1), start, ZONE);
  assert.equal(armed.bottom, false);

  // Far enough nearer the edge than where it started: on.
  policy.armDragAutoScrollEdges(armed, policy.dragEdgeDistances(edges, 800, 760 + ARM_DISTANCE), start, ZONE);
  assert.equal(armed.bottom, true);

  // Or out of the zone and back.
  const again = { ...armed, bottom: false };
  policy.armDragAutoScrollEdges(again, policy.dragEdgeDistances(edges, 500, 800 - ZONE), start, ZONE);
  assert.equal(again.bottom, true);
});

test("a drag that starts closer to an edge than the arm distance arms it halfway there", () => {
  const start = policy.dragEdgeDistances(edges, 500, 790);
  const armed = { left: true, right: true, top: true, bottom: false };
  policy.armDragAutoScrollEdges(armed, policy.dragEdgeDistances(edges, 700, 794), start, ZONE);
  assert.equal(armed.bottom, false);
  policy.armDragAutoScrollEdges(armed, policy.dragEdgeDistances(edges, 700, 795), start, ZONE);
  assert.equal(armed.bottom, true);
});
