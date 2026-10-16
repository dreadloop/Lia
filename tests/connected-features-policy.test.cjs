const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  ACCEPTED,
  DECLINED,
  sanitizeConnectedFeaturesConsent,
  connectedFeaturesAreEnabled
} = require("../connected-features-policy.js");

const appSource = fs.readFileSync(path.join(__dirname, "../app.js"), "utf8");
const htmlSource = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");

test("connected-feature consent accepts only the two persisted values", () => {
  assert.equal(sanitizeConnectedFeaturesConsent(ACCEPTED), ACCEPTED);
  assert.equal(sanitizeConnectedFeaturesConsent(DECLINED), DECLINED);
  for (const value of [undefined, null, true, false, "", "yes", {}, []]) {
    assert.equal(sanitizeConnectedFeaturesConsent(value), null);
    assert.equal(connectedFeaturesAreEnabled(value), false);
  }
  assert.equal(connectedFeaturesAreEnabled(ACCEPTED), true);
  assert.equal(connectedFeaturesAreEnabled(DECLINED), false);
});

test("every outbound app boundary rechecks connected-feature consent", () => {
  assert.match(appSource, /async function handleSearchSubmit[\s\S]*if \(!connectedFeaturesEnabled\(\)\)/);
  assert.match(appSource, /function queueIconRefresh[\s\S]*if \(!connectedFeaturesEnabled\(\)\)/);
  assert.match(appSource, /async function refreshBackgroundCache[\s\S]*if \(!connectedFeaturesEnabled\(\)\)/);
  assert.match(appSource, /async function startTitleAutofill[\s\S]*if \(!connectedFeaturesEnabled\(\)\)/);
});

test("consent is installation-local and absent from transfer payloads", () => {
  const transferRegion = appSource.slice(
    appSource.indexOf("function createConfigExport"),
    appSource.indexOf("function safeFileName")
  );
  assert.doesNotMatch(transferRegion, /CONNECTED_FEATURES_CONSENT_KEY|connectedFeaturesConsent/);
});

test("first-run disclosure presents an affirmative choice and local-only option", () => {
  assert.match(htmlSource, /id="connectedFeaturesDialog"/);
  assert.match(htmlSource, />Enable online features</);
  assert.match(htmlSource, />Keep Lia local</);
  assert.match(htmlSource, /Lia has no analytics or advertising\. You can disable online features in Settings\./i);
});
