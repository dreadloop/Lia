(function (root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  root.LiaConnectedFeaturesPolicy = policy;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const ACCEPTED = "accepted";
  const DECLINED = "declined";
  const VALID_CONSENT = new Set([ACCEPTED, DECLINED]);

  function sanitizeConnectedFeaturesConsent(value) {
    return VALID_CONSENT.has(value) ? value : null;
  }

  function connectedFeaturesAreEnabled(value) {
    return sanitizeConnectedFeaturesConsent(value) === ACCEPTED;
  }

  return Object.freeze({
    ACCEPTED,
    DECLINED,
    sanitizeConnectedFeaturesConsent,
    connectedFeaturesAreEnabled
  });
});
