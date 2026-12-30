// Lets the page around the demo read what Lia is doing. Loads after app.js,
// whose top-level names are visible here but not to the outer page.
window.LiaDemo = Object.freeze({
  state,
  platform: platformKind(currentPlatform()),
  isReady: () => state.profileStorageReady && !document.querySelector("#controlBar.is-loading"),
  switchProfile: (id) => switchProfile(id),
  clearSelection: () => clearSelection({ announce: false }),
  find: (selector) => document.querySelector(selector)
});

// The shim opens a chosen search engine or chatbot beside the demo by catching
// Lia's navigation. Older Safari and Firefox cannot, so here the submission is
// caught first. Lia handles everything that does not leave the page.
if (!window.navigation) {
  document.addEventListener("submit", (event) => {
    if (event.target !== searchForm || state.searchSelectionSaving || !searchSubmissionAllowed()) return;
    const submission = searchWidgetSubmission(state.searchWidget, searchInput.value);
    if (!submission || submission.kind === "browser") return;
    event.preventDefault();
    event.stopPropagation();
    window.open(submission.url, "_blank", "noopener");
  }, true);
}
