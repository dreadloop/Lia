performance.mark("lia:script-start");

function markStartupOnce(name) {
  if (!performance.getEntriesByName(name, "mark").length) performance.mark(name);
}

const PROFILES_ENABLED_KEY = "liaProfilesEnabled:v1";
const CONTROL_BAR_POSITION_KEY = "liaControlBarPosition:v1";
const AUTO_HIDE_CONTROL_BAR_KEY = "liaAutoHideControlBar:v1";
// Lia once stored an on/off switch for Option/Alt + 1–5 here. The keys are
// always on now, and a load that finds the old value removes it.
const RETIRED_PROFILE_KEYBOARD_SHORTCUTS_KEY = "liaProfileKeyboardShortcuts:v1";
const CONNECTED_FEATURES_CONSENT_KEY = "liaConnectedFeaturesConsent:v1";
const EMPTY_PROFILE_HINT_DISMISSED_KEY = "liaEmptyProfileHintDismissed:v1";
const ONBOARDING_STATUS_KEY = "liaOnboardingStatus:v1";
const ONBOARDING_IN_PROGRESS = "in-progress";
const ONBOARDING_COMPLETED = "completed";
const PROFILES_INDEX_KEY = "liaProfilesIndex:v3";
const PROFILE_RECORD_KEY_PREFIX = "liaProfile:v2:";
const PROFILE_ASSET_REF_PREFIX = "lia-asset:v1:";
const PROFILE_ASSET_FALLBACK_KEY_PREFIX = "liaProfileAsset:v1:";
const PROFILE_ASSET_CLEANUP_KEY = "liaProfileAssetCleanup:v1";
// Lia's full copy of the shortcuts the last Cmd/Ctrl+C put on the clipboard,
// in chrome.storage.session: shared by every Lia tab and window, cleared when
// the browser quits, and never exported or imported. A copy holds at most one
// profile's shortcuts, and a grid holds at most 25 × 25.
const SHORTCUT_CLIPBOARD_KEY = "liaShortcutClipboard:v1";
// Installation-local IDs of shortcuts added but not yet seen. Never exported.
const UNSEEN_SHORTCUTS_KEY = "liaUnseenShortcuts:v1";
const MAX_GRID_DIMENSION = 25;
const MAX_CLIPBOARD_SHORTCUTS = MAX_GRID_DIMENSION * MAX_GRID_DIMENSION;
// Each stored ref is about 60 bytes, so a full list rewrites in about 30 KB.
// A profile deletion or configuration replacement can queue a few hundred refs
// at once. Overflow drops the oldest entries, which can only leak bytes.
const MAX_PROFILE_ASSET_CLEANUP_CANDIDATES = 512;
const PROFILE_ASSET_CACHE_NAME = "lia-profile-assets-v1";
const PROFILE_ASSET_CACHE_URL_PREFIX = "https://lia-profile-assets.invalid/v1/";
const ACTIVE_PROFILE_KEY = "liaActiveProfileId:v1";
const HOT_PROFILE_RECORD_KEY = "liaHotProfileRecord:v1";
const CORRUPT_PROFILES_BACKUP_KEY = "liaCorruptProfilesBackup:v1";
const ICON_CACHE_KEY = "liaIconCacheMetadata:v2";
const ICON_RESPONSE_CACHE_NAME = "lia-icons-v2";
const ICON_CACHE_BYTE_SIZE_HEADER = "x-lia-byte-size";
const ICON_ATLAS_URL_PREFIX = "https://lia-icon-atlases.invalid/v1/";
const ICON_ATLAS_CONTENT_TYPE = "image/png";
const ICON_ATLAS_MAX_BYTES = 12_000_000;
const ICON_ATLAS_MAX_ENTRIES = 5;
const ICON_ATLAS_CREATED_AT_HEADER = "x-lia-created-at";
const BACKGROUND_CACHE_KEY = "liaBackgroundCacheMetadata:v2";
const BACKGROUND_DERIVATIVE_CACHE_KEY = "liaBackgroundDerivativeMetadata:v1";
const BACKGROUND_RESPONSE_CACHE_NAME = "lia-backgrounds-v2";
const BACKGROUND_DERIVATIVE_URL_PREFIX = "https://lia-background-derivatives.invalid/v1/";
const FAILED_ICON_URLS_KEY = "liaFailedIconUrls:v1";
const PENDING_NOTICE_KEY = "liaPendingNotice:v1";
const MAX_PENDING_NOTICE_REQUESTS = 100;
const CONTEXT_MENU_STATE_KEY = "liaContextMenuState:v1";
const PENDING_ADD_REQUESTS_KEY = "liaPendingAddRequests:v1";
const ICON_CACHE_TTL = 7 * 24 * 60 * 60 * 1000; // 1 week in ms
// The remote cache is disposable. This generous ceiling keeps ordinary and
// high-quality icon collections hot without allowing unbounded growth.
const MAX_ICON_CACHE_ENTRIES = 750;
const MAX_ICON_CACHE_BYTES = 100_000_000;
const MAX_BACKGROUND_CACHE_ENTRIES = 5;
const MAX_BACKGROUND_CACHE_BYTES = 50_000_000;
const FAILED_ICON_URLS_TTL = 24 * 60 * 60 * 1000;
const TEMPORARY_ICON_FAILURE_BACKOFF = 5 * 60 * 1000;
const MAX_FAILED_ICON_URLS = 150;
const MAX_STORED_ICON_BYTES = 512_000;
// Opening more selected shortcuts than this at once asks first.
const OPEN_SELECTION_CONFIRM_LIMIT = 10;
const MAX_ICON_SOURCE_BYTES = 5_000_000;
const ICON_OUTPUT_LIMITS = Object.freeze({
  maxDimension: 1_000,
  maxPixels: 1_000_000
});
// Script-heavy pages such as YouTube place <title> after roughly 800 KB of
// inline scripts. Reading stops at </title> or </head>, so ordinary pages
// still download only their first few KB.
const MAX_TITLE_RESPONSE_BYTES = 2_000_000;
// A local image above the stored limit is re-encoded to fit (see
// compactBackgroundUpload). This bounds how much Lia reads to try.
const MAX_BACKGROUND_SOURCE_BYTES = 100_000_000;
const BACKGROUND_DERIVATIVE_BUCKET_SIZE = 256;
const BACKGROUND_DERIVATIVE_RESIZE_DEBOUNCE_MS = 300;
const MAX_CONCURRENT_ICON_FETCHES = 4;
const ICON_FETCH_TIMEOUT_MS = 10_000;
// Defer editor preview fetches until the URL stabilizes so each keystroke does
// not start a remote download.
const EDITOR_ICON_PREVIEW_DEBOUNCE_MS = 200;
const BACKGROUND_FETCH_TIMEOUT_MS = ICON_FETCH_TIMEOUT_MS;
const TITLE_FETCH_TIMEOUT_MS = 5_000;
const IMPORT_PRELOAD_TIMEOUT_MS = 5_000;
// A large paste or Add multiple shortcuts looks up page titles a few at a
// time, so it never opens hundreds of requests at once.
const TITLE_LOOKUP_CONCURRENCY = 4;
// See refineShortcutTitles.
const TITLE_FIRST_SAVE_DELAY_MS = 250;
const TITLE_SAVE_INTERVAL_MS = 1_000;
const MAX_IMPORT_FILE_BYTES = 150_000_000;
const MAX_EXPORT_FILE_BYTES = MAX_IMPORT_FILE_BYTES;
const MAX_PROFILES_STORAGE_BYTES = 40_000_000;
const MAX_RECOVERY_BACKUP_BYTES = 8_000_000;
const MAX_TOTAL_UPLOADED_ASSET_BYTES = 75_000_000;
const LARGE_TRANSFER_INDICATOR_BYTES = 5_000_000;
const DATA_TRANSFER_INDICATOR_DELAY_MS = 500;
// Pointer travel (|dx| + |dy|, in pixels) before a press becomes a drag.
const TILE_DRAG_THRESHOLD = 6;
// A drag near the board's visible edge scrolls the board that way. The speed
// grows with the square of the depth into the zone and reaches the cap at or
// past the edge. Small boards shrink the zone to a quarter of their size.
const DRAG_AUTO_SCROLL_ZONE = 56;
const DRAG_AUTO_SCROLL_MAX_SPEED = 1200;
// A drag that starts inside an edge's zone scrolls that way only after it
// leaves the zone or moves this much nearer the edge than where it started.
const DRAG_AUTO_SCROLL_ARM_DISTANCE = 16;
const SHORTCUT_UNDO_TIMEOUT_MS = 5_000;
const PROFILE_COPY_TIMEOUT_MS = 3000;
const NOTIFICATION_EXIT_MS = 140;
const MAX_STORED_ID_LENGTH = 128;
const SUPPORTED_ICON_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/x-icon",
  "image/vnd.microsoft.icon"
]);
const MAX_PROFILES = 5;
// Matches the row transition in styles.css (.profiles-list.is-reordering).
const PROFILE_DRAG_SETTLE_MS = 240;
// How far outside the menu a held profile row has to go before it returns to
// its own place, so a loose drag along the list still counts.
const PROFILE_DRAG_AWAY_DISTANCE = 64;
const LOCAL_STORAGE_CHANGE_TTL_MS = 10_000;
const EXPORT_FORMAT = "lia-export";
const EXPORT_VERSION = 2;
const DEFAULT_CONTROL_BAR_POSITION = "right";
const CONTROL_BAR_POSITIONS = new Set(["top", "right", "bottom", "left"]);
const {
  ICON_PREFETCHED_AT_HEADER,
  ICON_PREFETCH_CACHE_NAME,
  classifyIconFailure,
  iconFailureKind,
  mergeCacheMetadata,
  planIconAtlas,
  selectIconAtlasEvictions,
  selectIconEvictions,
  selectUnreferencedAssetRefs
} = globalThis.LiaCachePolicy;
const {
  backgroundDerivativeCovers,
  backgroundDerivativeDimensions,
  backgroundDerivativeRequirement,
  imageNeedsNormalization,
  readRasterDimensions,
  BACKGROUND_DIMENSION_LIMITS,
  MAX_BACKGROUND_UPLOAD_BYTES,
  MAX_STORED_ASSET_ICON_READ_BYTES,
  backgroundDimensionsAreSafe,
  base64ToBytes,
  iconDimensionsAreSafeToDecode,
  isSafeImageDataUrl,
  isSafeTileImageDataUrl,
  isSupportedStaticBackgroundBytes,
  isSupportedStaticIconBytes,
  isSupportedStaticIconFormat,
  staticBackgroundFormatContentType
} = globalThis.LiaImagePolicy;
const MAX_REMOTE_BACKGROUND_BYTES = MAX_BACKGROUND_UPLOAD_BYTES;
const {
  dataUrlDecodedByteSize
} = globalThis.LiaTransferPolicy;
const {
  fetchRemote,
  readLimitedImageBlob
} = globalThis.LiaRemoteFetch;
const {
  MAX_URL_LENGTH,
  canonicalShortcutUrl,
  faviconForUrl,
  isAddableShortcutUrl: shortcutUrlIsAddable,
  isSupportedShortcutUrl: shortcutUrlIsSupported,
  normalizeShortcutUrl,
  shortcutUrlProblem
} = globalThis.LiaUrlPolicy;
const {
  MAX_SHORTCUT_TITLE_LENGTH,
  copyTitle,
  isHtmlResponse,
  readTitleFromResponse,
  truncateCodePoints
} = globalThis.LiaTitlePolicy;
const {
  BROWSER_SEARCH_ENGINE,
  CHATBOTS,
  CUSTOM_PROVIDER_ID,
  DEFAULT_CHATBOT,
  DEFAULT_SEARCH_ENGINE,
  DEFAULT_SEARCH_WIDGET_WIDTH,
  MAX_CUSTOM_PROVIDER_NAME_LENGTH,
  MIN_SEARCH_WIDGET_WIDTH,
  SEARCH_ENGINES,
  SEARCH_WIDGET_HEIGHT,
  chatbotProvider,
  createDefaultSearchWidget,
  defaultSearchPosition,
  customProviderNameFromUrl,
  customProviderUrlError,
  normalizeSearchLayout,
  prepareSearchDrop,
  sanitizeSearchWidget,
  searchCellKeys,
  searchPositionFits,
  searchProvider,
  searchSubmissionNeedsOnlineFeatures,
  searchWidgetSubmission,
  searchWidgetWidth,
  usesBrowserSearch
} = globalThis.LiaSearchPolicy;
const {
  DEFAULT_NOTES_WIDGET_HEIGHT,
  DEFAULT_NOTES_WIDGET_WIDTH,
  MAX_NOTES_TEXT_LENGTH,
  MIN_NOTES_WIDGET_SIZE,
  createDefaultNotesWidget,
  findRectanglePlacement,
  gridResizeSideEffects,
  movedShortcutIds,
  nearestFreeCell,
  normalizeNotesLayout,
  notesCellKeys,
  notesWidgetSize,
  placementBlocker,
  prepareNotesDrop,
  prepareWidgetEdgeResize,
  prepareWidgetResize,
  profileLayoutHasSpace: combinedProfileLayoutHasSpace,
  relocateTilesToNearest,
  restoreWidgetLayout,
  sameWidgetLayout,
  sanitizeNotesWidget,
  widgetLayoutSideEffects,
  widgetLayoutSnapshot
} = globalThis.LiaWidgetLayoutPolicy;
const {
  persistThenCommit
} = globalThis.LiaStateTransaction;
const {
  ACCEPTED: CONNECTED_FEATURES_ACCEPTED,
  DECLINED: CONNECTED_FEATURES_DECLINED,
  sanitizeConnectedFeaturesConsent,
  connectedFeaturesAreEnabled
} = globalThis.LiaConnectedFeaturesPolicy;
const {
  DEFAULT_LABEL_COLOR_MODE,
  DEFAULT_LABEL_CUSTOM_COLOR,
  LIGHT_LABEL_COLOR,
  higherContrastLabelColor,
  sanitizeLabelColorMode,
  sanitizeLabelCustomColor,
  resolveLabelColor
} = globalThis.LiaLabelColorPolicy;
const {
  GRADIENT_PRESETS,
  sanitizeGradientId,
  gradientPreset,
  gradientBaseColor,
  gradientCustomProperties
} = globalThis.LiaGradientPolicy;
const { createGradientRenderer } = globalThis.LiaGradientRenderer;
const {
  evaluateLinkDropTarget,
  extractLinkUrl
} = globalThis.LiaLinkDropPolicy;
const {
  isSelectionChord,
  openResultMessage,
  prepareGroupDrop,
  selectedInReadingOrder,
  selectionAfterBox,
  selectionCountMessage,
  tilesInBox
} = globalThis.LiaTileSelectionPolicy;
const {
  NO_ROOM: GRID_NO_ROOM,
  gridKey,
  groupName,
  heldMessage,
  nearestShortcut,
  nextPlace,
  nextShortcut,
  placedMessage,
  rowEndShortcut
} = globalThis.LiaGridKeyboardPolicy;
const {
  clipboardCopyMessage,
  copyResultMessage,
  linksFromText,
  noRoomMessage,
  pasteNoRoomMessage,
  pasteResultMessage,
  planShortcutCopy,
  sameClipboardText,
  tooManyLinesMessage,
  tooManyPastedLines
} = globalThis.LiaShortcutCopyPolicy;
const {
  addedUnseenShortcutIds,
  applyUnseenShortcutChanges,
  sameUnseenShortcutIds,
  sanitizeUnseenShortcutIds
} = globalThis.LiaNewShortcutPolicy;
const {
  SETUP_TIPS,
  highlightRows: keyboardHelpHighlightRows,
  findRow: findKeyboardHelpRow,
  keyParts: keyboardHelpKeyParts,
  rowNote: keyboardHelpRowNote,
  platformKind,
  setupTipParts,
  visibleSections: visibleKeyboardHelpSections
} = globalThis.LiaKeyboardHelpPolicy;
const {
  ENOUGH_SHORTCUTS: TOUR_ENOUGH_SHORTCUTS,
  FINISH: TOUR_FINISH,
  cellUnder,
  firstStep: firstTourStep,
  groupMoved,
  instruction: tourInstruction,
  isSiteName,
  nextStep: nextTourStep,
  positionsOf,
  progressLabel: tourProgressLabel,
  siteNameProblem,
  splitAddresses,
  stepAvailable: tourStepAvailable,
  swapHappened
} = globalThis.LiaTourPolicy;
const {
  countStatus: countBulkAddStatus,
  planEntries: planBulkAddEntries,
  splitEntries: splitBulkAddEntries,
  statusMessage: bulkAddStatusMessage,
  submitLabel: bulkAddSubmitLabel
} = globalThis.LiaBulkAddPolicy;
const {
  DEFAULT_THEME,
  sanitizeTheme,
  resolveEffectiveTheme
} = globalThis.LiaThemePolicy;
const {
  DEFAULT_GLASS_MODE,
  sanitizeGlassMode
} = globalThis.LiaGlassPolicy;
const {
  fallbackIconFor, sanitizeMonogramColor, sanitizeMonogramText, nextMonogramText, monogramLayout, sanitizeTileMonogram
} = globalThis.LiaFallbackIconPolicy;
// Shown only before a new shortcut has a title or URL to identify it.
const BLANK_FALLBACK_ICON_COLOR = "rgba(128, 128, 128, 0.15)";
const DEFAULT_SETTINGS = Object.freeze({
  showLabels: true,
  columns: 11,
  rows: 7,
  bgType: "default",
  bgVal: "",
  bgColorHint: "",
  bgTexture: "none",
  defaultBgTexture: "none",
  iconSize: 70,
  labelSize: 14,
  theme: DEFAULT_THEME,
  glassMode: DEFAULT_GLASS_MODE,
  labelColorMode: DEFAULT_LABEL_COLOR_MODE,
  labelCustomColor: DEFAULT_LABEL_CUSTOM_COLOR,
  labelCustomColorSet: false,
  lastSolidColor: "",
  lastBgUrl: "",
  lastGradient: ""
});
const DEFAULT_SOLID_BACKGROUND_COLOR = "#808080";
// The theme-neutral startup backdrop for image backgrounds without a
// validated hint. Kept in sync with the --bg values in
// styles.css so the loading canvas matches the effective theme exactly.
const STARTUP_BACKGROUND_LIGHT = "#dce2e9";
const STARTUP_BACKGROUND_DARK = "#101010";
const ICON_SIZE_MIN = 50;
const ICON_SIZE_MAX = 200;
const ICON_SIZE_SLIDER_STEP = 5;
const createDefaultSettings = () => ({ ...DEFAULT_SETTINGS });
const BACKGROUND_TYPES = new Set(["default", "solid", "url", "upload"]);
const BACKGROUND_TEXTURES = new Set([
  "none", "grid", "dots", "hstripes", "vstripes", "diagonal", "diamonds", "triangles", "rings", "starfield"
]);
const BACKGROUND_UPLOAD_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp"
]);
const IMAGE_FIELD_HINT = "Paste or drop an image, or choose a file.";
const CUSTOM_IMAGE_NAME = "Custom image";

let committedActiveProfile = null;
let contextMenuStateSyncActive = false;
let contextMenuStateSync = Promise.resolve();
const state = {
  tiles: [],
  settings: createDefaultSettings(),
  searchWidget: createDefaultSearchWidget(DEFAULT_SETTINGS),
  notesWidget: createDefaultNotesWidget(DEFAULT_SETTINGS),
  notesDraft: "",
  notesDraftRevision: 0,
  notesSaveTimer: 0,
  notesSaving: false,
  notesSaveOperation: null,
  notesSaveFailed: false,
  layout: {
    cell: 76,
    gap: 8
  },
  dragging: null,
  searchDragging: null,
  notesDragging: null,
  widgetResizing: null,
  profileDragging: null,
  dropPreviewKey: "",
  dropPreviewTargets: [],
  shortcutMovePreview: { moves: new Map(), origin: { x: 0, y: 0 }, markedIds: null, holds: 0 },
  gridDimensionPreview: null,
  heldGridDimensionPreview: null,
  gridDimensionPreviewGeneration: 0,
  searchSelectionSaving: false,
  searchProviderOptionsPopulated: false,
  suppressNextSearchConfigClick: false,
  suppressNextNotesConfigClick: false,
  suppressNextClick: false,
  cancelledDragCleanup: null,
  // Selected shortcut IDs, each mapped to the cell it occupied when selected
  // or last moved as a group. See syncSelectionWithTiles.
  selection: new Map(),
  selectionChordHeld: false,
  selectionGesture: null,
  selectionPress: null,
  selectionDeleting: false,
  selectionOpening: false,
  shortcutPasting: false,
  // Settles when the latest group move finishes saving.
  groupMoveOperation: Promise.resolve(),
  // Cells a group move is committing, so a render that runs before the move's
  // continuation keeps the selection.
  selectionGroupMoveTargets: null,
  profilesEnabled: false,
  controlBarPosition: DEFAULT_CONTROL_BAR_POSITION,
  autoHideControlBar: false,
  connectedFeaturesConsent: null,
  onboardingStatus: null,
  emptyProfileHintDismissed: false,
  emptyProfileHintHovered: false,
  shouldShowOnboarding: false,
  profiles: [],
  activeProfileId: null,
  // Every commit assigns the committed record here, so the setter is the one
  // place that keeps the service worker's context-menu state current.
  get activeProfile() { return committedActiveProfile; },
  set activeProfile(profile) {
    committedActiveProfile = profile;
    syncContextMenuState();
  },
  profileStorageReady: false,
  profileStorageInitializing: false,
  startupHasPendingAdds: false,
  startupProfileRefreshNeeded: false,
  profileIndexBaseline: null,
  profileStoreGeneration: 0,
  profileRecordCleanupCandidates: new Set(),
  pendingExternalActiveProfile: null,
  deferredExternalStorageChanges: null,
  retryExternalStorageChanges: null,
  compactLayoutQuery: null,
  iconCache: {},
  activeIconAtlas: null,
  iconAtlasBuilds: new Map(),
  iconAtlasBuildTimer: 0,
  transientIconObjectUrls: new Map(),
  remoteIconElements: new Map(),
  iconResponseCache: null,
  iconResponseCachePromise: null,
  backgroundCache: {},
  backgroundDerivatives: {},
  failedIconUrls: new Map(),
  // Network, timeout, and server failures. Memory only, so another tab or a
  // restart retries sooner.
  temporaryIconFailures: new Map(),
  iconFetchQueue: [],
  pendingIconUrls: new Set(),
  pendingIconRequests: new Map(),
  activeIconFetches: 0,
  activeIconRequests: new Map(),
  iconViewGeneration: 0,
  activeIconViewUrls: new Set(),
  stagedIconViewUrls: new Set(),
  stagedProfileAssetRefs: new Set(),
  stagedIconViewToken: null,
  iconPreloadRequestId: 0,
  iconCacheSaveTimer: 0,
  // Per metadata map, the `cachedAt` of every key as this tab last saw it in
  // storage. mergeCacheMetadata tells local removals from other tabs' additions.
  cacheMetadataBaselines: {},
  positionTransitionFrame: 0,
  iconCacheMaintenanceScheduled: false,
  iconCacheMaintenanceTimer: 0,
  failedIconUrlsSaveTimer: 0,
  backgroundUploadRequestId: 0,
  backgroundValidationRequestId: 0,
  backgroundPreloadRequestId: 0,
  // Chromium rejects image decodes and blob reads that are still pending when
  // the document unloads, for example when the tab closes or navigates during
  // a load. Such a failure says nothing about the stored bytes, so cache repair
  // paths check this flag and keep the data for the next page.
  pageUnloading: false,
  backgroundCacheSaveTimer: 0,
  backgroundDerivativeSaveTimer: 0,
  backgroundDerivativeResizeTimer: 0,
  backgroundDerivativeGeneration: 0,
  backgroundDerivativeTask: null,
  backgroundDerivativeOperation: Promise.resolve(),
  backgroundDerivativeStagedKeys: new Set(),
  backgroundResolutionQuery: null,
  displayedBackgroundDerivative: null,
  backgroundFetchController: null,
  shortcutTitleControllers: new Set(),
  backgroundResponseCache: null,
  backgroundResponseCachePromise: null,
  backgroundObjectUrl: "",
  displayedBackgroundKey: "",
  preloadedBackground: null,
  backgroundPreloadError: "",
  profileAssetCache: null,
  profileAssetCachePromise: null,
  profileAssetObjectUrls: new Map(),
  profileAssetObjectUrlPromises: new Map(),
  profileAssetObjectUrlGeneration: 0,
  profileAssetCleanupScheduled: false,
  profileAssetCleanupCandidates: new Set()
};
let _layoutColumns, _layoutRows, _layoutCell, _layoutGap,
    _layoutIconSize;
const preferredColorScheme = globalThis.matchMedia?.("(prefers-color-scheme: dark)") || null;
const reducedMotionQuery = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)") || null;
const scheduleSettingsSave = debounceSettingsUpdate(saveSettings, 200);

const grid = document.querySelector("#grid");
const emptyProfileHint = document.querySelector("#emptyProfileHint");
const emptyProfileHintChip = document.querySelector("#emptyProfileHintChip");
const dismissEmptyProfileHintButton = document.querySelector("#dismissEmptyProfileHintButton");
const shortcutList = document.querySelector("#shortcutList");
const boardWrap = document.querySelector(".board-wrap");
const template = document.querySelector("#tileTemplate");
const backgroundImageLayer = document.querySelector("#backgroundImageLayer");
let gradientCanvas = document.querySelector("#gradientCanvas");
// Created on the first gradient draw; false once WebGL proved unavailable.
let gradientRenderer = null;
const tileElements = new Map();
const renderedTileStates = new Map();
const tileChildRefs = new WeakMap();
const fallbackIconIdentities = new WeakMap();
const fallbackIconElements = new WeakSet();
const monogramLayouts = new Map();
let monogramMeasure = null;
const dialog = document.querySelector("#tileDialog");
const form = document.querySelector("#tileForm");
const dialogIconPreview = document.querySelector("#dialogIconPreview");
const dialogIconActionButton = document.querySelector("#dialogIconActionButton");
const dialogIconRetryButton = document.querySelector("#dialogIconRetryButton");
const monogramColorInput = document.querySelector("#monogramColorInput");
const monogramField = document.querySelector("#monogramField");
const monogramTextInput = document.querySelector("#monogramTextInput");
const monogramFillToggle = document.querySelector("#monogramFillToggle");
let editorMonogramColor = "";
let editorMonogramText = "";
let editorMonogramFill = true;
let monogramTextEdit = null;
let editorColorPickerSessionId = 0;
const iconRefreshStatus = document.querySelector("#iconRefreshStatus");
const addButton = document.querySelector("#addTileButton");
const saveButton = document.querySelector("#saveTileButton");
const tileDialogTitle = document.querySelector("#dialogTitle");
const deleteButton = document.querySelector("#deleteTileButton");
const duplicateButton = document.querySelector("#duplicateTileButton");
const tileDeletedNotice = document.querySelector("#tileDeletedNotice");
const copyTileButton = document.querySelector("#copyTileButton");
const settingsButton = document.querySelector("#settingsButton");
const settingsMenu = document.querySelector("#settingsMenu");
const profileSettingsTitle = document.querySelector("#profileSettingsTitle");
const profileSettingsName = document.querySelector("#profileSettingsName");
const showLabelsToggle = document.querySelector("#showLabelsToggle");
const labelColorModeSelect = document.querySelector("#labelColorModeSelect");
const labelCustomColorInput = document.querySelector("#labelCustomColorInput");
const labelCustomColorOptions = document.querySelector("#labelCustomColorOptions");
const autoHideControlBarToggle = document.querySelector("#autoHideControlBarToggle");
const showSearchWidgetToggle = document.querySelector("#showSearchWidgetToggle");
const showNotesWidgetToggle = document.querySelector("#showNotesWidgetToggle");
const searchWidgetElement = document.querySelector("#searchWidget");
const searchForm = document.querySelector("#searchForm");
const searchInput = document.querySelector("#searchInput");
const searchSubmitButton = document.querySelector("#searchSubmitButton");
const searchModeButton = document.querySelector("#searchModeButton");
const chatModeButton = document.querySelector("#chatModeButton");
const searchModeSwitch = document.querySelector(".search-widget-mode-switch");
const searchProviderMenu = document.querySelector("#searchProviderMenu");
const searchConfigButton = document.querySelector("#searchConfigButton");
const notesWidgetElement = document.querySelector("#notesWidget");
const notesInput = document.querySelector("#notesInput");
const notesSaveStatus = document.querySelector("#notesSaveStatus");
const notesRetryButton = document.querySelector("#notesRetryButton");
const notesConfigButton = document.querySelector("#notesConfigButton");
const widgetResizeSize = document.querySelector("#widgetResizeSize");
const widgetResizeColumns = document.querySelector("#widgetResizeColumns");
const widgetResizeRows = document.querySelector("#widgetResizeRows");
const widgetResizeWarning = document.querySelector("#widgetResizeWarning");
const notesConfigDialog = document.querySelector("#notesConfigDialog");
const notesConfigForm = document.querySelector("#notesConfigForm");
const notesColorModeInputs = [...document.querySelectorAll('input[name="notesColorMode"]')];
const notesTextSizeInputs = [...document.querySelectorAll('input[name="notesTextSize"]')];
const notesCustomColorField = document.querySelector("#notesCustomColorField");
const notesCustomColorInput = document.querySelector("#notesCustomColorInput");
const saveNotesConfigButton = document.querySelector("#saveNotesConfigButton");
const resetNotesConfigButton = document.querySelector("#resetNotesConfigButton");
// Widget sizes are edited in each widget's settings dialog. The draft size
// previews on the board behind the dialog, and only Save persists it.
const widgetSizeDrafts = { notes: null, search: null };
const widgetSizeBases = { notes: null, search: null };
const widgetSizeEditors = {
  notes: {
    name: "Notes",
    peerName: "Search",
    field: document.querySelector("#notesSizeField"),
    status: document.querySelector("#notesSizeStatus"),
    announcement: document.querySelector("#notesSizeAnnouncement"),
    notice: "",
    values: {
      width: document.querySelector("#notesWidthValue"),
      height: document.querySelector("#notesHeightValue")
    }
  },
  search: {
    name: "Search",
    peerName: "Notes",
    field: document.querySelector("#searchSizeField"),
    status: document.querySelector("#searchSizeStatus"),
    announcement: document.querySelector("#searchSizeAnnouncement"),
    notice: "",
    values: { width: document.querySelector("#searchWidthValue") }
  }
};
const searchConfigDialog = document.querySelector("#searchConfigDialog");
const searchConfigForm = document.querySelector("#searchConfigForm");
const searchEngineSelect = document.querySelector("#searchEngineSelect");
const chatbotSelect = document.querySelector("#chatbotSelect");
const customSearchFields = document.querySelector("#customSearchFields");
const customSearchNameInput = document.querySelector("#customSearchName");
const customSearchUrlInput = document.querySelector("#customSearchUrl");
const customChatbotFields = document.querySelector("#customChatbotFields");
const customChatbotNameInput = document.querySelector("#customChatbotName");
const customChatbotUrlInput = document.querySelector("#customChatbotUrl");
const resetSearchConfigButton = document.querySelector("#resetSearchConfigButton");
const saveSearchConfigButton = document.querySelector("#saveSearchConfigButton");
const bulkAddButton = document.querySelector("#bulkAddButton");
const bulkAddDialog = document.querySelector("#bulkAddDialog");
const bulkAddForm = document.querySelector("#bulkAddForm");
const bulkUrlsInput = document.querySelector("#bulkUrlsInput");
const bulkAddStatus = document.querySelector("#bulkAddStatus");
const bulkAddGridSizeButton = document.querySelector("#bulkAddGridSizeButton");
const bulkAddHint = document.querySelector("#bulkAddHint");
const bulkAddList = document.querySelector("#bulkAddList");
const bulkAddAnnouncement = document.querySelector("#bulkAddAnnouncement");
const bulkAddCancelButton = document.querySelector("#bulkAddCancelButton");
const bulkAddSubmitButton = document.querySelector("#bulkAddSubmitButton");
// Every URL field takes the shared URL limit, and bulk add takes a line of it
// for each cell of the largest grid.
for (const input of document.querySelectorAll(
  "#bgUrlInput, #urlPromptInput, #tileUrl, #tileImage, #customSearchUrl, #customChatbotUrl"
)) input.maxLength = MAX_URL_LENGTH;
bulkUrlsInput.maxLength = MAX_GRID_DIMENSION * MAX_GRID_DIMENSION * (MAX_URL_LENGTH + 1);
const controlBar = document.querySelector("#controlBar");
const profilesContainer = document.querySelector("#profilesContainer");
const profilesButton = document.querySelector("#profilesButton");
const profilesMenu = document.querySelector("#profilesMenu");
const profilesList = document.querySelector("#profilesList");
const addProfileButton = document.querySelector("#addProfileButton");
const widgetsButton = document.querySelector("#widgetsButton");
const widgetsMenu = document.querySelector("#widgetsMenu");
const enableProfilesToggle = document.querySelector("#enableProfilesToggle");
const connectedFeaturesToggle = document.querySelector("#connectedFeaturesToggle");
const onboardingDialog = document.querySelector("#onboardingDialog");
const onboardingWelcomeStep = document.querySelector("#onboardingWelcomeStep");
const onboardingSetupStep = document.querySelector("#onboardingSetupStep");
const onboardingConnectedStep = document.querySelector("#onboardingConnectedStep");
const onboardingReadyStep = document.querySelector("#onboardingReadyStep");
const startOnboardingButton = document.querySelector("#startOnboardingButton");
const importOnboardingButton = document.querySelector("#importOnboardingButton");
const useOnboardingDefaultsButton = document.querySelector("#useOnboardingDefaultsButton");
const backOnboardingButton = document.querySelector("#backOnboardingButton");
const backConnectedOnboardingButton = document.querySelector("#backConnectedOnboardingButton");
const backReadyOnboardingButton = document.querySelector("#backReadyOnboardingButton");
const onboardingSearchToggle = document.querySelector("#onboardingSearchToggle");
const onboardingSearchEngineField = document.querySelector("#onboardingSearchEngineField");
const onboardingSearchEngineSelect = document.querySelector("#onboardingSearchEngineSelect");
const onboardingNotesToggle = document.querySelector("#onboardingNotesToggle");
const onboardingProfilesToggle = document.querySelector("#onboardingProfilesToggle");
const onboardingSetupError = document.querySelector("#onboardingSetupError");
const onboardingConnectedError = document.querySelector("#onboardingConnectedError");
const localOnboardingButton = document.querySelector("#localOnboardingButton");
const connectedOnboardingButton = document.querySelector("#connectedOnboardingButton");
const finishOnboardingButton = document.querySelector("#finishOnboardingButton");
const takeTourButton = document.querySelector("#takeTourButton");
const restartTourButton = document.querySelector("#restartTourButton");
const tourBar = document.querySelector("#tourBar");
const tourCount = document.querySelector("#tourCount");
const tourText = document.querySelector("#tourText");
const tourAddForm = document.querySelector("#tourAddForm");
const tourAddInput = document.querySelector("#tourAddInput");
const tourAddButton = document.querySelector("#tourAddButton");
const tourNextButton = document.querySelector("#tourNextButton");
const tourEndButton = document.querySelector("#tourEndButton");
const onboardingReadyMessage = document.querySelector("#onboardingReadyMessage");
const connectedFeaturesDialog = document.querySelector("#connectedFeaturesDialog");
const connectedFeaturesError = document.querySelector("#connectedFeaturesError");
const acceptConnectedFeaturesButton = document.querySelector("#acceptConnectedFeaturesButton");
const declineConnectedFeaturesButton = document.querySelector("#declineConnectedFeaturesButton");
const controlBarPositionInputs = [...document.querySelectorAll('input[name="controlBarPosition"]')];
const glassModeInputs = [...document.querySelectorAll('input[name="glassMode"]')];
const themeInputs = [...document.querySelectorAll('input[name="theme"]')];
const profileDeleteDialog = document.querySelector("#profileDeleteDialog");
const profileDeleteName = document.querySelector("#profileDeleteName");
const confirmProfileDeleteButton = document.querySelector("#confirmProfileDeleteButton");
const shortcutUndoNotification = document.querySelector("#shortcutUndoNotification");
const shortcutUndoMessage = document.querySelector("#shortcutUndoMessage");
const shortcutUndoStatus = document.querySelector("#shortcutUndoStatus");
const shortcutUndoButton = document.querySelector("#shortcutUndoButton");
const shortcutUndoDismissButton = document.querySelector("#shortcutUndoDismissButton");
const selectionBar = document.querySelector("#selectionBar");
const selectionCount = document.querySelector("#selectionCount");
const deleteSelectionButton = document.querySelector("#deleteSelectionButton");
const copySelectionButton = document.querySelector("#copySelectionButton");
const openSelectionButton = document.querySelector("#openSelectionButton");
const openSelectionDialog = document.querySelector("#openSelectionDialog");
const openSelectionTitle = document.querySelector("#openSelectionTitle");
const copyToMenu = document.querySelector("#copyToMenu");
const selectionStatus = document.querySelector("#selectionStatus");
const gridKeyStatus = document.querySelector("#gridKeyStatus");
const selectionMarquee = document.querySelector("#selectionMarquee");
const groupDropPreview = document.querySelector("#groupDropPreview");
const gridPreview = document.querySelector("#gridPreview");
const gridPreviewTray = document.querySelector("#gridPreviewTray");
const gridPreviewSlotLayer = document.querySelector("#gridPreviewSlots");
const gridPreviewSize = document.querySelector("#gridPreviewSize");
const gridPreviewColumns = document.querySelector("#gridPreviewColumns");
const gridPreviewRows = document.querySelector("#gridPreviewRows");
const gridPreviewWarning = document.querySelector("#gridPreviewWarning");
const profileCopyNotification = document.querySelector("#profileCopyNotification");
const profileCopyMessage = document.querySelector("#profileCopyMessage");
const profileCopyStatus = document.querySelector("#profileCopyStatus");
const profileCopyActionButton = document.querySelector("#profileCopyActionButton");
const problemStatus = document.querySelector("#problemStatus");
const problemTemplate = document.querySelector("#problemTemplate");
const profileCopyDismissButton = document.querySelector("#profileCopyDismissButton");
const importExportButton = document.querySelector("#importExportButton");
const keyboardHelpButton = document.querySelector("#keyboardHelpButton");
const keyboardHelpDialog = document.querySelector("#keyboardHelpDialog");
const keyboardHelpSections = document.querySelector("#keyboardHelpSections");
const closeKeyboardHelpButton = document.querySelector("#closeKeyboardHelpButton");
const onboardingHiddenActionsToggle = document.querySelector("#onboardingHiddenActionsToggle");
const onboardingHiddenActionsState = document.querySelector("#onboardingHiddenActionsState");
const onboardingHiddenActionsPanel = document.querySelector("#onboardingHiddenActionsPanel");
const onboardingHiddenActionsList = document.querySelector("#onboardingHiddenActionsList");
const onboardingHiddenActions = onboardingHiddenActionsToggle.closest(".onboarding-hidden-actions");
const onboardingAllShortcutsButton = document.querySelector("#onboardingAllShortcutsButton");
const dataDialog = document.querySelector("#dataDialog");
const importDialog = document.querySelector("#importDialog");
const importDialogTitle = document.querySelector("#importDialogTitle");
const importDropzone = document.querySelector("#importDropzone");
const importDropzoneMessage = document.querySelector("#importDropzoneMessage");
const importFileInput = document.querySelector("#importFileInput");
const exportConfigButton = document.querySelector("#exportConfigButton");
const exportProfileButton = document.querySelector("#exportProfileButton");
const importConfigButton = document.querySelector("#importConfigButton");
const importProfileButton = document.querySelector("#importProfileButton");
const importConfirmDialog = document.querySelector("#importConfirmDialog");
const importConfirmFile = document.querySelector("#importConfirmFile");
const importSummaryNow = document.querySelector("#importSummaryNow");
const importSummaryFile = document.querySelector("#importSummaryFile");
const importExportStatus = document.querySelector("#importExportStatus");
const importExportFirstButton = document.querySelector("#importExportFirstButton");
const noticeDialog = document.querySelector("#noticeDialog");
const noticeTitle = document.querySelector("#noticeTitle");
const noticeBody = document.querySelector("#noticeBody");
const closeNoticeButton = document.querySelector("#closeNoticeButton");
const dataTransferStatus = document.querySelector("#dataTransferStatus");
const dataTransferStatusMessage = document.querySelector("#dataTransferStatusMessage");
const titleAutofillStatus = document.querySelector("#titleAutofillStatus");
const fields = {
  id: document.querySelector("#tileId"),
  title: document.querySelector("#tileTitle"),
  url: document.querySelector("#tileUrl"),
  image: document.querySelector("#tileImage")
};
const tileImageField = document.querySelector("#tileImageField");
// A local icon chosen in the open editor: either the shortcut's saved asset
// or a validated, normalized blob that Save stores.
let editorLocalIcon = null;
let editorLocalIconRequestId = 0;
// True while a chosen icon is still being read.
let editorLocalIconLoading = false;
// The editor's fields as the shortcut opened, to tell when the form has edits.
let editorSavedState = "";
// The title the editor opened with. Saved unchanged, it yields to a title
// that landed meanwhile, such as a page title or another tab's rename.
let editorOpenedTitle = "";
// Dimensions of the current local background, read once per asset. A failed
// read is recorded without dimensions so the field stops waiting.
let backgroundLocalImage = { assetRef: "", width: 0, height: 0 };
let backgroundLocalImageRequest = "";
let titleFetchController = null;
let titleFetchRequestId = 0;
let titleInputRevision = 0;
let importKind = null;
let importReturnToOnboarding = false;
let onboardingUsedSetup = false;
let onboardingDraft = null;
let onboardingConnectedBackStep = "welcome";
let dataTransferInProgress = false;
let editorSessionId = 0;
let pendingAddProcessing = null;
let profileSwitchRequestId = 0;
// Switches that have started but not settled. Re-selecting the visible profile
// cancels them, including ones still flushing Notes before they own a request ID.
const pendingProfileSwitches = new Set();
let profileSwitchStorageOperation = Promise.resolve();
let activeProfileSaveOperation = Promise.resolve();
let searchSelectionChangeOperation = Promise.resolve(true);
let storageChangeProcessing = Promise.resolve();
let pendingShortcutDeletion = null;
// Widget moves and resizes share the shortcut Undo notification. At most one
// of these two pending records is set at a time.
let pendingLayoutUndo = null;
let isControlBarHovered = false;
const shortcutUndoTimer = createNotificationTimer(shortcutUndoNotification, {
  duration: SHORTCUT_UNDO_TIMEOUT_MS,
  onExpire: () => fadeShortcutUndoNotification(),
  onFinish: () => {
    shortcutUndoMessage.textContent = "";
    shortcutUndoNotification.classList.remove("is-problem");
    shortcutUndoButton.disabled = false;
    labelShortcutUndoButton("Undo");
  }
});
const profileCopyTimer = createNotificationTimer(profileCopyNotification, {
  duration: PROFILE_COPY_TIMEOUT_MS,
  onExpire: () => dismissProfileCopyNotification(),
  onFinish: () => {
    profileCopyMessage.textContent = "";
    profileCopyActionButton.hidden = true;
    profileCopyActionButton.onclick = null;
  }
});
let editorIconPreviewRequestId = 0;
let editorIconRefreshRequestId = 0;
let editorIconRefreshFeedbackTimer = 0;
let editorIconPreviewDebounceTimer = 0;
const expectedLocalStorageChanges = new Map();

// A backdrop-filtered ancestor becomes a backdrop root. Keep the flyouts at
// document level so their glass can blur the page itself, not just the bar.
document.body.append(settingsMenu, profilesMenu, widgetsMenu);
// Match the page's semantic order to its primary keyboard journey while the
// fixed-position bar retains its configured visual edge.
grid.insertBefore(controlBar, shortcutList);

addEventListener("unhandledrejection", (event) => {
  if (event.reason?.name === "DataLimitError" || event.reason?.name === "StorageConflictError") {
    event.preventDefault();
    reportProblem(event.reason.message);
    return;
  }
  if (event.reason?.name !== "StorageError") return;
  event.preventDefault();
  reportStorageError(event.reason);
});

init().catch((error) => {
  if (error?.name === "StorageError") {
    console.error(error);
    showFatalStartupError("Lia could not load its saved data. Reload this tab to try again.");
  } else if (error?.name === "DataLimitError") {
    showFatalStartupError(error.message);
  } else {
    console.error("Failed to initialize Lia", error);
    showFatalStartupError("Lia could not start. Reload this tab to try again.");
  }
});

function showFatalStartupError(message) {
  const notice = document.querySelector("#fatalStartupNotice");
  if (!notice) return;
  notice.textContent = message || "Lia could not start. Reload this tab to try again.";
  notice.hidden = false;
  document.body.classList.add("has-fatal-startup-error");
}

async function init() {
  performance.mark("lia:init-start");
  performance.mark("lia:prerequisites-start");
  await loadStartupPrerequisites();
  performance.mark("lia:prerequisites-end");
  if (state.startupHasPendingAdds) await applyStartupPendingAdds();
  performance.mark("lia:asset-preload-start");
  const backgroundCacheLoad = preloadActiveBackground();
  const iconCacheLoad = preloadActiveIcons();
  // Product decision: keep the first render behind both preload barriers so
  // the completed grid appears atomically instead of icons popping in one at
  // a time. See AGENTS.md; revisit only with measured startup evidence.
  const [preparedIconAtlas] = await Promise.all([
    iconCacheLoad,
    backgroundCacheLoad
  ]);
  replaceActiveIconAtlas(preparedIconAtlas);
  performance.mark("lia:asset-preload-end");
  if (!state.settings.bgColorHint && state.preloadedBackground?.colorHint) {
    applyStartupBackgroundColor({
      ...state.settings,
      bgColorHint: state.preloadedBackground.colorHint
    });
  }
  performance.mark("lia:render-start");
  // applySettings can position Notes before the grid layout is known, so the
  // first render must not ease from that position to the final one.
  suppressPositionTransitionsUntilPaint();
  applySettings();
  preferredColorScheme?.addEventListener("change", applyTheme);
  renderSearchWidget();
  renderNotesWidget({ syncDraft: true });
  renderTiles();
  performance.mark("lia:render-end");

  // Critical: interaction listeners that must respond in the first frame.
  document.addEventListener("keydown", handleProfileKeyboardShortcut);
  document.addEventListener("keydown", handleSearchFocusShortcut);
  document.addEventListener("keydown", handleKeyboardHelpShortcut);
  dismissEmptyProfileHintButton.addEventListener("click", dismissEmptyProfileHint);
  emptyProfileHintChip.addEventListener("pointerenter", () => setEmptyProfileHintHovered(true));
  emptyProfileHintChip.addEventListener("pointerleave", () => setEmptyProfileHintHovered(false));
  document.addEventListener("keydown", handleSelectionKeydown);
  document.addEventListener("keyup", handleSelectionKeyup);
  document.addEventListener("keydown", handleGridKeydown);
  document.addEventListener("keyup", handleGridKeyup);
  addEventListener("blur", dropQueuedGridKeys);
  document.addEventListener("pointerdown", handleGridKeyPointerDown, true);
  grid.addEventListener("focusin", handleGridFocusIn);
  document.addEventListener("copy", handleShortcutCopy);
  document.addEventListener("paste", handleShortcutPaste);
  document.addEventListener("pointermove", handleSelectionPointerMove, { passive: true });
  boardWrap.addEventListener("pointerdown", handleSelectionPointerDown, true);
  boardWrap.addEventListener("click", handleSelectionClick, true);
  addEventListener("blur", releaseSelectionChord);
  grid.addEventListener("pointerdown", handlePointerDown);
  grid.addEventListener("click", handleGridClick);
  grid.addEventListener("auxclick", handleGridAuxClick);
  grid.addEventListener("contextmenu", handleGridContextMenu);
  for (const type of ["transitionrun", "transitionend", "transitioncancel"]) {
    grid.addEventListener(type, trackSlidingGridItem);
  }
  searchForm.addEventListener("submit", handleSearchSubmit);
  searchInput.addEventListener("keydown", handleSearchSubmitKeydown);
  searchSubmitButton.addEventListener("click", handleSearchSubmitClick);
  searchSubmitButton.addEventListener("auxclick", handleSearchSubmitClick);
  searchModeButton.addEventListener("click", (event) => {
    handleSearchModeClick(event, "search");
  });
  chatModeButton.addEventListener("click", (event) => {
    handleSearchModeClick(event, "chat");
  });
  searchProviderMenu.addEventListener("click", handleSearchProviderClick);
  searchProviderMenu.addEventListener("keydown", handleSearchProviderMenuKeydown);
  searchConfigButton.addEventListener("pointerdown", handleSearchPointerDown);
  searchConfigButton.addEventListener("click", handleSearchConfigClick);
  notesInput.addEventListener("input", handleNotesInput);
  // Chromium extends a drag selection through whatever element is under the
  // pointer. Over the grid or Search, that maps to unrelated offsets, so the
  // selection jumps to the end or collapses. Capture keeps the textarea as the
  // target, which maps outside points by position. Capturing on pointerdown
  // instead would put a click's caret at the start of the text.
  let notesSelectionPointerId = null;
  notesInput.addEventListener("pointerdown", (event) => {
    notesSelectionPointerId = event.button === 0 ? event.pointerId : null;
  });
  notesInput.addEventListener("pointermove", (event) => {
    if (event.pointerId !== notesSelectionPointerId || !(event.buttons & 1)) return;
    notesSelectionPointerId = null;
    if (!notesInput.hasPointerCapture(event.pointerId)) notesInput.setPointerCapture(event.pointerId);
  });
  const endNotesSelectionPress = () => { notesSelectionPointerId = null; };
  document.addEventListener("pointerup", endNotesSelectionPress, true);
  document.addEventListener("pointercancel", endNotesSelectionPress, true);
  notesRetryButton.addEventListener("click", () => {
    void flushNotesDraft().catch(reportStorageChangeError);
  });
  notesInput.addEventListener("blur", () => { void flushNotesDraft().catch(reportStorageChangeError); });
  notesConfigButton.addEventListener("pointerdown", handleNotesPointerDown);
  searchWidgetElement.addEventListener("pointerdown", handleWidgetResizePointerDown);
  notesWidgetElement.addEventListener("pointerdown", handleWidgetResizePointerDown);
  notesConfigButton.addEventListener("click", handleNotesConfigClick);
  document.addEventListener("keydown", handleGridDragEscape);
  addEventListener("blur", cancelGridDrags);
  // A pointer that is dragging cannot click, so a click during a drag comes
  // from the keyboard, as when it opens Settings. The drag ends first, rather
  // than carry on, and scroll, behind what opens. A selection box ends even
  // before it moves, since its press already ended on pointerup before any
  // click of its own, and its next move would close what opened.
  document.addEventListener("click", () => {
    if (state.dragging?.start.moved || state.searchDragging?.moved || state.notesDragging?.moved
        || state.widgetResizing?.moved || state.selectionGesture) cancelGridDrags();
  }, true);
  // A slider held while the window loses focus may be released outside it,
  // where Lia never hears the release, so its preview ends like a drag.
  addEventListener("blur", clearGridDimensionPreview);
  boardWrap.addEventListener("scroll", positionSearchProviderMenu, { passive: true });
  boardWrap.addEventListener("scroll", replayDragPointer, { passive: true });
  document.addEventListener("input", resetTextFieldFade, true);
  document.addEventListener("scroll", resetTextFieldFade, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      // A hidden tab may never hear the release, so the drag ends here, as on
      // window blur, rather than resume its scroll when the tab comes back.
      cancelGridDrags();
      void flushNotesDraft().catch(reportStorageChangeError);
    }
    updateNewShortcutSeenTimers();
  });

  if (globalThis.chrome?.storage?.onChanged) {
    // Startup recovery can write before this page begins listening. It cannot
    // trigger this listener, so do not leave its expectations around.
    expectedLocalStorageChanges.clear();
    chrome.storage.onChanged.addListener((allChanges, namespace) => {
      if (namespace !== "local") return;
      // New shortcut marks change no profile data and never refresh the view.
      const { [UNSEEN_SHORTCUTS_KEY]: unseenChange, ...changes } = allChanges;
      if (unseenChange) handleUnseenShortcutsStorageChange(unseenChange);
      if (changes[PENDING_NOTICE_KEY]) syncPendingNotice(changes[PENDING_NOTICE_KEY].newValue);
      if (!Object.keys(changes).length) return;
      if (changes[PROFILES_INDEX_KEY] && state.profileRecordCleanupCandidates.size) {
        void removeUnreferencedProfileRecords([]).catch(error => console.warn("Unable to retry deferred profile cleanup", error));
      }
      const externalChanges = filterExpectedLocalStorageChanges(changes);
      if (!Object.keys(externalChanges).length) return;
      syncExternalCacheMetadata(externalChanges);
      storageChangeProcessing = storageChangeProcessing
        .then(() => processExternalStorageChanges(externalChanges))
        .finally(endStaleFadedShortcutUndo)
        .catch(reportStorageChangeError);
    });
    void refreshUnseenShortcuts();
  }

  // Let the grid paint before wiring up secondary UI (dialogs, settings,
  // profiles, panning, resize observers). Human interaction can arrive
  // earlier but the first-frame cost matters more.
  requestAnimationFrame(() => {
    performance.mark("lia:first-frame");
    bindSecondaryListeners();
    scheduleActiveIconAtlasBuild();
    schedulePersistedProfileAssetCleanup();
    performance.mark("lia:secondary-listeners-bound");
  });
}

function bindSecondaryListeners() {
  void startContextMenuStateSync();
  bindLinkDropListeners();
  addButton.addEventListener("click", openUrlPrompt);
  form.addEventListener("submit", handleSave);
  bindDialogBackdropDismiss(dialog, closeEditor);
  // Capture so a press handler that stops propagation still records it.
  document.addEventListener("pointerdown", (event) => { documentPressTarget = event.target; }, true);
  window.addEventListener("pointerdown", handleSelectMenuPress, true);
  window.addEventListener("click", handleSelectMenuPressClick, true);
  window.addEventListener("keydown", () => delete document.documentElement.dataset.pointerInput, true);
  document.addEventListener("click", keepFieldCaptionInert);
  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("keydown", handleControlFlyoutEscape);
  document.addEventListener("keydown", handleControlFlyoutTab);
  setupControlBarAutoHide();
  document.querySelectorAll("dialog").forEach((modal) => {
    modal.addEventListener("close", hideControlBarAfterModal);
    modal.addEventListener("close", () => resetDialogMessages(modal));
  });
  for (const output of document.querySelectorAll(".field-error")) {
    const input = document.getElementById(output.id.replace(/Error$/, ""));
    input.addEventListener("input", () => clearFieldError(input));
  }
  settingsButton.addEventListener("click", toggleSettingsMenu);
  widgetsButton.addEventListener("click", toggleWidgetsMenu);
  startOnboardingButton.addEventListener("click", openOnboardingSetup);
  importOnboardingButton.addEventListener("click", openOnboardingImport);
  useOnboardingDefaultsButton.addEventListener("click", () => {
    discardOnboardingDraft();
    onboardingUsedSetup = false;
    onboardingConnectedBackStep = "welcome";
    showOnboardingStep("connected");
  });
  backOnboardingButton.addEventListener("click", () => showOnboardingStep("welcome"));
  backConnectedOnboardingButton.addEventListener("click", () => {
    showOnboardingStep(onboardingConnectedBackStep);
  });
  backReadyOnboardingButton.addEventListener("click", () => showOnboardingStep("connected"));
  onboardingSetupStep.querySelectorAll('input[name="onboardingTheme"], input[name="onboardingGlass"]').forEach((input) => {
    input.addEventListener("change", handleOnboardingPreviewChange);
  });
  onboardingSearchToggle.addEventListener("change", handleOnboardingPreviewChange);
  onboardingSearchEngineSelect.addEventListener("change", handleOnboardingPreviewChange);
  onboardingNotesToggle.addEventListener("change", handleOnboardingPreviewChange);
  onboardingProfilesToggle.addEventListener("change", handleOnboardingPreviewChange);
  onboardingSetupStep.addEventListener("submit", (event) => {
    event.preventDefault();
    // The step already shows why it failed.
    void applyOnboardingSetup().catch((error) => console.error(error));
  });
  localOnboardingButton.addEventListener("click", () => {
    void chooseOnboardingConnection(CONNECTED_FEATURES_DECLINED);
  });
  connectedOnboardingButton.addEventListener("click", () => {
    void chooseOnboardingConnection(CONNECTED_FEATURES_ACCEPTED);
  });
  finishOnboardingButton.addEventListener("click", () => void finishOnboarding());
  takeTourButton.addEventListener("click", () => void takeTour());
  restartTourButton.addEventListener("click", startTourFromKeyboardHelp);
  tourAddForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void addTourSites().catch(reportStorageChangeError);
  });
  tourAddInput.addEventListener("input", () => clearFieldError(tourAddInput));
  tourAddInput.addEventListener("paste", pasteTourSites);
  tourNextButton.addEventListener("click", () => {
    void continueTour().catch(reportStorageChangeError);
  });
  tourEndButton.addEventListener("click", endTour);
  onboardingDialog.addEventListener("cancel", (event) => event.preventDefault());
  showNotesWidgetToggle.addEventListener("change", () => {
    void handleNotesVisibilityChange().catch(reportStorageChangeError);
  });
  connectedFeaturesToggle.addEventListener("click", handleConnectedFeaturesToggle);
  acceptConnectedFeaturesButton.addEventListener("click", () => {
    void setConnectedFeaturesConsent(CONNECTED_FEATURES_ACCEPTED);
  });
  declineConnectedFeaturesButton.addEventListener("click", () => {
    void setConnectedFeaturesConsent(CONNECTED_FEATURES_DECLINED);
  });
  connectedFeaturesDialog.addEventListener("cancel", (event) => {
    if (!state.connectedFeaturesConsent) event.preventDefault();
  });
  bulkAddButton.addEventListener("click", openBulkAddDialog);
  importExportButton.addEventListener("click", openDataDialog);
  keyboardHelpButton.addEventListener("click", openKeyboardHelp);
  closeKeyboardHelpButton.addEventListener("click", () => keyboardHelpDialog.close());
  bindDialogBackdropDismiss(keyboardHelpDialog, () => keyboardHelpDialog.close());
  onboardingHiddenActionsToggle.addEventListener("click", () => {
    setOnboardingHiddenActionsOpen(onboardingHiddenActionsPanel.hidden);
  });
  // The flyout closes like a menu: on a press anywhere else in the dialog, on
  // Escape, or when focus moves elsewhere in the dialog. A press on Back or
  // Start using Lia closes it and still does its job.
  onboardingDialog.addEventListener("pointerdown", (event) => {
    if (!onboardingHiddenActionsPanel.hidden && !onboardingHiddenActions.contains(event.target)) {
      setOnboardingHiddenActionsOpen(false);
    }
  });
  // Escape is heard on the document because Shift+Tab from the first control
  // can leave focus on the page itself, outside the dialog; Escape in the
  // Help sheet stays the sheet's.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || onboardingHiddenActionsPanel.hidden) return;
    const focused = document.activeElement;
    if (focused && focused !== document.body && !onboardingDialog.contains(focused)) return;
    // Keeps the dialog's own cancel from counting this Escape.
    event.preventDefault();
    const returnFocus = !focused || focused === document.body || onboardingHiddenActions.contains(focused);
    setOnboardingHiddenActionsOpen(false);
    if (returnFocus) onboardingHiddenActionsToggle.focus();
  });
  // Focus reaching any other part of the dialog, from either direction,
  // closes the flyout. A press inside it focuses the panel itself, which has
  // tabindex -1, so reading the list doesn't close it. Focus that leaves for
  // another dialog, such as the sheet that Open Help opens,
  // never enters this one, so the flyout stays open to come back to.
  onboardingDialog.addEventListener("focusin", (event) => {
    if (!onboardingHiddenActionsPanel.hidden && !onboardingHiddenActions.contains(event.target)) {
      setOnboardingHiddenActionsOpen(false);
    }
  });
  onboardingAllShortcutsButton.addEventListener("click", openKeyboardHelp);
  exportConfigButton.addEventListener("click", exportConfig);
  exportProfileButton.addEventListener("click", exportProfile);
  importConfigButton.addEventListener("click", () => openImportDialog("config"));
  importProfileButton.addEventListener("click", () => openImportDialog("profile"));
  importDropzone.addEventListener("click", () => importFileInput.click());
  importFileInput.addEventListener("change", () => handleImportFile(importFileInput.files?.[0]));
  importDropzone.addEventListener("dragover", (event) => {
    event.preventDefault();
    importDropzone.classList.add("is-dragging");
  });
  importDropzone.addEventListener("dragleave", () => importDropzone.classList.remove("is-dragging"));
  importDropzone.addEventListener("drop", (event) => {
    event.preventDefault();
    importDropzone.classList.remove("is-dragging");
    handleImportFile(event.dataTransfer?.files?.[0]);
  });
  document.querySelectorAll("[data-close-data-dialog]").forEach((button) => button.addEventListener("click", closeDataDialog));
  document.querySelectorAll("[data-close-import-dialog]").forEach((button) => button.addEventListener("click", closeImportDialog));
  dataDialog.addEventListener("cancel", preventDialogCloseDuringDataTransfer);
  importDialog.addEventListener("cancel", preventDialogCloseDuringDataTransfer);
  importDialog.addEventListener("close", () => {
    if (!importReturnToOnboarding || dataTransferInProgress) return;
    importReturnToOnboarding = false;
    showOnboardingStep("welcome");
  });
  importConfirmDialog.addEventListener("cancel", preventDialogCloseDuringDataTransfer);
  bindDialogBackdropDismiss(importConfirmDialog, () => {
    if (!dataTransferInProgress) importConfirmDialog.close();
  });
  importExportFirstButton.addEventListener("click", () => {
    void exportBeforeImport().catch(reportStorageChangeError);
  });
  dataTransferStatus.addEventListener("cancel", (event) => event.preventDefault());
  bulkAddForm.addEventListener("submit", (event) => {
    void handleBulkAdd(event).catch(reportStorageChangeError);
  });
  bulkAddGridSizeButton.addEventListener("click", changeGridSizeFromBulkAdd);
  bulkUrlsInput.addEventListener("keydown", handleBulkAddFieldKey);
  bulkUrlsInput.addEventListener("input", handleBulkAddFieldInput);
  bulkUrlsInput.addEventListener("paste", handleBulkAddPaste);
  bulkAddDialog.addEventListener("pointerdown", () => { bulkAddPointerDown = true; }, true);
  for (const type of ["pointerup", "pointercancel"]) {
    addEventListener(type, () => { bulkAddPointerDown = false; }, true);
  }
  deleteButton.addEventListener("click", () => {
    void handleDelete().catch(reportStorageChangeError);
  });
  duplicateButton.addEventListener("click", () => {
    void handleDuplicate().catch(reportStorageChangeError);
  });
  // A composed monogram character settles on compositionend, not input.
  for (const type of ["input", "change", "compositionend"]) {
    form.addEventListener(type, syncEditorEdited);
  }
  copyTileButton.addEventListener("click", () => {
    void toggleCopyToMenu(copyTileButton).catch(reportStorageChangeError);
  });
  copySelectionButton.addEventListener("click", () => {
    void toggleCopyToMenu(copySelectionButton).catch(reportStorageChangeError);
  });
  copyToMenu.addEventListener("click", handleCopyToMenuClick);
  copyToMenu.addEventListener("keydown", handleCopyToMenuKeydown);
  dialog.addEventListener("close", () => closeCopyToMenu());
  shortcutUndoButton.addEventListener("click", runShortcutUndo);
  document.addEventListener("keydown", handleUndoShortcutKeydown);
  // After every other Escape handler, so a drag, selection, or menu gets the
  // key first.
  document.addEventListener("keydown", handleNotificationEscape);
  document.addEventListener("keydown", ignoreHeldNotificationClose);
  document.addEventListener("click", handleNotificationCloseClick);
  labelShortcutUndoButton("Undo");
  shortcutUndoDismissButton.addEventListener("click", closeShortcutUndoNotification);
  deleteSelectionButton.addEventListener("click", () => {
    void deleteSelectedShortcuts().catch(reportStorageChangeError);
  });
  openSelectionButton.addEventListener("click", (event) => {
    void openSelectedShortcuts(event).catch(reportStorageChangeError);
  });
  bindDialogBackdropDismiss(openSelectionDialog, () => openSelectionDialog.close());
  shortcutUndoTimer.bindPauseListeners();
  profileCopyDismissButton.addEventListener("click", () => dismissProfileCopyNotification());
  profileCopyTimer.bindPauseListeners();
  document.querySelectorAll('input[name="imageSource"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      updateImageSourceUI();
      updateFaviconPreview();
    });
  });
  fields.title.addEventListener("input", () => {
    titleInputRevision += 1;
    syncEditorFallbackIcon();
    if (!titleAutofillStatus.hidden) cancelTitleFetch();
  });
  fields.url.addEventListener("input", () => {
    updateFaviconPreview();
    if (!titleAutofillStatus.hidden) cancelTitleFetch();
  });
  fields.image.addEventListener("input", () => {
    setImageFieldMessage(tileImageField, "");
    updateFaviconPreview();
  });
  bindImageField(tileImageField, {
    isBusy: () => form.dataset.saving === "true",
    onImage: handleEditorLocalIcon,
    onUrlPaste: (url) => {
      clearEditorLocalIcon();
      fields.image.value = url;
      syncImageFieldClear(tileImageField);
      updateFaviconPreview();
      syncEditorEdited();
    },
    onClear: () => {
      clearEditorLocalIcon();
      fields.image.value = "";
      syncImageFieldClear(tileImageField);
      updateFaviconPreview();
      syncEditorEdited();
    }
  });
  const monogramPicker = createColorPickerToggle(monogramColorInput, dialogIconActionButton);
  for (const input of [labelCustomColorInput, notesCustomColorInput, document.getElementById("bgColorInput")]) {
    createColorPickerToggle(input);
  }
  dialogIconRetryButton.addEventListener("click", () => {
    if (form.dataset.saving !== "true") handleEditorIconRefresh();
  });
  dialogIconActionButton.addEventListener("click", (event) => {
    if (monogramPicker.dismissed(event)) return;
    if (form.dataset.saving === "true") return;
    if (dialogIconPreview.dataset.iconAction === "color") {
      editorColorPickerSessionId = editorSessionId;
      monogramColorInput.value = fallbackIconFor(fields.title.value, normalizeUrl(fields.url.value), editorMonogram())?.color || "#1a73e8";
      monogramColorInput.showPicker();
      monogramPicker.track();
    } else {
      handleEditorIconRefresh();
    }
  });
  monogramColorInput.addEventListener("input", () => {
    if (!dialog.open || editorColorPickerSessionId !== editorSessionId || form.dataset.saving === "true") return;
    editorMonogramColor = sanitizeMonogramColor(monogramColorInput.value);
    syncEditorFallbackIcon();
  });
  // The box's value and selection just before an edit tell a typed character
  // from a paste that starts with the same character. A composition keeps the
  // value from before it started.
  monogramTextInput.addEventListener("beforeinput", (event) => {
    if (!event.isComposing) rememberMonogramEdit();
  });
  monogramTextInput.addEventListener("compositionstart", rememberMonogramEdit);
  // Rewriting the box mid-composition would cancel an input method's
  // candidate, so a composed character settles when composition ends.
  monogramTextInput.addEventListener("input", (event) => {
    if (!event.isComposing) acceptMonogramTextInput();
  });
  monogramTextInput.addEventListener("compositionend", acceptMonogramTextInput);
  // Coming to the box by pointer selects what it holds, as Tab does, so typing
  // starts over. A press in the focused box places the caret as usual.
  monogramTextInput.addEventListener("mousedown", (event) => {
    if (event.button !== 0 || document.activeElement === monogramTextInput) return;
    event.preventDefault();
    monogramTextInput.focus({ preventScroll: true });
    monogramTextInput.select();
  });
  monogramFillToggle.addEventListener("change", () => {
    if (form.dataset.saving === "true") {
      monogramFillToggle.checked = editorMonogramFill;
      return;
    }
    editorMonogramFill = monogramFillToggle.checked;
    syncEditorFallbackIcon();
    syncEditorIconAction();
  });
  document.querySelectorAll("[data-close-dialog]").forEach((button) => {
    button.addEventListener("click", closeEditor);
  });
  document.querySelectorAll("[data-close-bulk-dialog]").forEach((button) => {
    button.addEventListener("click", () => closeBulkAddDialog());
  });
  // Escape and other native dialog-dismissal paths bypass closeBulkAddDialog.
  // Always clear the page's scroll lock when it closes.
  bulkAddDialog.addEventListener("close", () => {
    // The event arrives a task later; the dialog may be open again.
    if (bulkAddDialog.open) return;
    document.body.classList.remove("modal-open");
    if (bulkAddGridChange) return;
    clearBulkAddRows();
    returnFromBulkAddDialog();
  });
  searchEngineSelect.addEventListener("change", updateCustomProviderFields);
  chatbotSelect.addEventListener("change", updateCustomProviderFields);
  customSearchNameInput.addEventListener("input", handleCustomProviderNameInput);
  customChatbotNameInput.addEventListener("input", handleCustomProviderNameInput);
  customSearchUrlInput.addEventListener("input", handleCustomProviderUrlInput);
  customChatbotUrlInput.addEventListener("input", handleCustomProviderUrlInput);
  searchConfigForm.addEventListener("submit", handleSearchConfigSave);
  resetSearchConfigButton.addEventListener("click", resetSearchConfigForm);
  document.querySelectorAll("[data-close-search-config]").forEach((button) => {
    button.addEventListener("click", closeSearchConfigDialog);
  });
  bindDialogBackdropDismiss(searchConfigDialog, closeSearchConfigDialog);
  searchConfigDialog.addEventListener("cancel", preventConfigDialogCloseWhileSaving);
  searchConfigDialog.addEventListener("close", () => closeWidgetSizeEditor("search"));
  widgetSizeEditors.search.field.addEventListener("click", (event) => handleWidgetSizeStep("search", event));
  notesColorModeInputs.forEach((input) => input.addEventListener("change", updateNotesConfigFields));
  notesTextSizeInputs.forEach((input) => input.addEventListener("change", updateNotesConfigFields));
  notesCustomColorInput.addEventListener("input", updateNotesConfigFields);
  notesConfigForm.addEventListener("submit", handleNotesConfigSave);
  resetNotesConfigButton.addEventListener("click", resetNotesConfigForm);
  document.querySelectorAll("[data-close-notes-config]").forEach((button) => {
    button.addEventListener("click", closeNotesConfigDialog);
  });
  bindDialogBackdropDismiss(notesConfigDialog, closeNotesConfigDialog);
  notesConfigDialog.addEventListener("cancel", preventConfigDialogCloseWhileSaving);
  notesConfigDialog.addEventListener("close", () => {
    applyNotesAppearance(state.notesWidget);
    closeWidgetSizeEditor("notes");
  });
  widgetSizeEditors.notes.field.addEventListener("click", (event) => handleWidgetSizeStep("notes", event));
  if (globalThis.ResizeObserver) {
    const resizeObserver = new ResizeObserver(() => {
      handleResize();
      positionSearchProviderMenu();
      positionOpenControlFlyouts();
      positionCopyToMenu();
    });
    resizeObserver.observe(boardWrap);
    // Toasts shown during a selection sit above the selection bar, whose
    // height depends on the window width and text size (it wraps on narrow
    // windows), so it is measured rather than assumed. A hidden bar measures
    // 0 and keeps the last height.
    new ResizeObserver(([entry]) => {
      const height = entry.borderBoxSize?.[0]?.blockSize;
      if (height) document.body.style.setProperty("--selection-bar-height", `${height}px`);
    }).observe(selectionBar);
    new ResizeObserver(([entry]) => {
      const height = entry.borderBoxSize?.[0]?.blockSize;
      if (height) document.body.style.setProperty("--tour-bar-height", `${height}px`);
      positionOpenControlFlyouts();
    }).observe(tourBar);
  } else {
    addEventListener("resize", debounce(handleResize, 150));
    addEventListener("resize", positionSearchProviderMenu);
    addEventListener("resize", positionOpenControlFlyouts);
    addEventListener("resize", positionCopyToMenu);
  }
  monitorBackgroundResolution();
  addEventListener("resize", drawGradientBackground);
  addEventListener("resize", () => {
    repinDialogTops();
    // A narrower window wraps a notification onto more lines.
    layoutNotificationStack();
  });
  addEventListener("online", retryTemporaryIconFailures);
  document.addEventListener("visibilitychange", recoverGradientCanvas);

  // Profiles toggle
  enableProfilesToggle.checked = state.profilesEnabled;
  enableProfilesToggle.addEventListener("change", async () => {
    const enabled = enableProfilesToggle.checked;
    try {
      await storageSet(PROFILES_ENABLED_KEY, enabled);
      state.profilesEnabled = enabled;
      updateProfilesVisibility();
    } catch (error) {
      enableProfilesToggle.checked = state.profilesEnabled;
      throw error;
    }
  });

  syncConnectedFeaturesToUI();

  controlBarPositionInputs.forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) setControlBarPosition(input.value);
    });
  });

  themeInputs.forEach((input) => {
    input.addEventListener("change", () => {
      if (input.checked) void setTheme(input.value).catch(reportStorageChangeError);
    });
  });

  // Profiles dropdown button
  profilesButton.addEventListener("click", toggleProfilesMenu);

  // Delegated profile row interactions — one set of listeners instead of
  // per-row/per-button handlers, which matters when the menu rebuilds on every
  // profile operation (rename, duplicate, delete, reorder).
  profilesList.addEventListener("click", handleProfilesListClick);
  profilesList.addEventListener("pointerdown", handleProfilesListPointerDown);

  // Add profile button
  addProfileButton.addEventListener("click", handleAddProfile);
  confirmProfileDeleteButton.addEventListener("click", confirmProfileDeletion);
  document.querySelectorAll("[data-close-profile-delete]").forEach((button) => {
    button.addEventListener("click", closeProfileDeleteDialog);
  });
  bindDialogBackdropDismiss(profileDeleteDialog, closeProfileDeleteDialog);

  // Apply profiles UI initial state
  updateProfilesVisibility();
  if (state.profilesEnabled) {
    renderProfilesMenu();
  }

  let panState = null;
  boardWrap.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".tile, .search-widget, .notes-widget, .control-bar, .empty-profile-hint button")) return;
    if (e.button !== 0 || panState || state.selectionGesture) return;
    panState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: boardWrap.scrollLeft,
      scrollTop: boardWrap.scrollTop
    };
    boardWrap.setPointerCapture(e.pointerId);
  });
  boardWrap.addEventListener("pointermove", (e) => {
    if (!panState || e.pointerId !== panState.pointerId) return;
    const dx = e.clientX - panState.startX;
    const dy = e.clientY - panState.startY;
    boardWrap.scrollLeft = panState.scrollLeft - dx;
    boardWrap.scrollTop = panState.scrollTop - dy;
  }, { passive: true });
  const stopPan = (e) => {
    if (!panState || e.pointerId !== panState.pointerId) return;
    if (boardWrap.hasPointerCapture(e.pointerId)) boardWrap.releasePointerCapture(e.pointerId);
    panState = null;
  };
  boardWrap.addEventListener("pointerup", stopPan);
  boardWrap.addEventListener("pointercancel", stopPan);

  if (state.startupProfileRefreshNeeded) {
    state.startupProfileRefreshNeeded = false;
    storageChangeProcessing = storageChangeProcessing
      .then(() => processExternalStorageChanges({ [PROFILES_INDEX_KEY]: { newValue: true } }))
      .catch(reportStorageChangeError);
  }
  // Also acknowledges requests that the startup drain added before rendering.
  void processPendingAddRequests().then(async () => syncPendingNotice(await storageGet(PENDING_NOTICE_KEY))).catch(reportStorageChangeError);
  if (state.shouldShowOnboarding) {
    void startOnboarding();
  } else if (!state.connectedFeaturesConsent) {
    showConnectedFeaturesDialog();
  }
  showProfileRecoveryNotice();
}

function bindLinkDropListeners() {
  // Native fields and dialogs keep their own drop behavior.
  const isExcludedDropTarget = (target) => target instanceof Element && Boolean(target.closest(
    "input, textarea, [contenteditable], dialog, #controlBar, #tourBar"
  ));
  // Text selected in a flyout field is a plain-text drag too. It must not
  // close its own flyout or add a shortcut. The flyouts live outside
  // #controlBar, so each is checked.
  let dragStartedInControls = false;
  document.addEventListener("dragstart", (event) => {
    const source = event.target instanceof Node ? event.target : null;
    dragStartedInControls = Boolean(source) && [controlBar, settingsMenu, profilesMenu, widgetsMenu]
      .some((container) => container.contains(source));
    // Listen on the source itself: a source detached mid-drag still receives
    // dragend, but it no longer bubbles to the document.
    source?.addEventListener("dragend", () => { dragStartedInControls = false; }, { once: true });
  }, true);
  // Only types are readable before the drop; the data is validated on drop.
  const isLinkDrag = (event) => {
    if (dragStartedInControls) return false;
    const types = Array.from(event.dataTransfer?.types || []);
    return types.includes("text/uri-list") || (types.includes("text/plain") && !types.includes("Files"));
  };
  const evaluateTarget = (event) => evaluateLinkDropTarget(
    event.clientX, event.clientY, grid.getBoundingClientRect(),
    gridMetrics().cell, gridMetrics().gap, state.settings.columns, state.settings.rows,
    occupiedGridPositions()
  );
  const handleDragOver = (event) => {
    if (!isLinkDrag(event)) return;
    if (isExcludedDropTarget(event.target)) {
      clearDropPreview();
      return;
    }
    event.preventDefault();
    if (!state.dropPreviewKey) closeFlyoutsForDrag();
    const result = evaluateTarget(event);
    showDropPreview(result);
    event.dataTransfer.dropEffect = result.valid ? "copy" : "none";
  };
  document.addEventListener("dragenter", handleDragOver);
  document.addEventListener("dragover", handleDragOver);
  // Moving between child elements reports the entered element as
  // relatedTarget; only leaving the window, including an Escape-cancelled
  // drag, reports none.
  document.addEventListener("dragleave", (event) => {
    if (event.relatedTarget === null) clearDropPreview();
  });
  document.addEventListener("drop", (event) => {
    if (!isLinkDrag(event) || isExcludedDropTarget(event.target)) return;
    event.preventDefault();
    const { target, valid } = evaluateTarget(event);
    clearDropPreview();
    const url = extractLinkUrl(event.dataTransfer, normalizeUrl, isAddableShortcutUrl);
    if (!url || !target || !valid) return;
    const title = titleFromDroppedLink(event.dataTransfer) || titleFromUrl(new URL(url));
    void persistDroppedShortcut(url, title, target).catch(reportStorageChangeError);
  });
  document.addEventListener("dragend", clearDropPreview);
  addEventListener("blur", clearDropPreview);
}

function titleFromDroppedLink(dataTransfer) {
  const html = dataTransfer?.getData?.("text/html") || "";
  if (!html) return "";
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const title = parsed.querySelector("a")?.textContent?.replace(/\s+/g, " ").trim() || "";
  return truncateCodePoints(title, MAX_SHORTCUT_TITLE_LENGTH);
}

async function persistDroppedShortcut(droppedUrl, title, position) {
  const profileId = state.activeProfileId;
  const url = canonicalShortcutUrl(droppedUrl);
  const parsedUrl = parseUrl(url);
  if (!parsedUrl || !isAddableShortcutUrl(url)) return null;
  const tile = { ...createTileFromUrl(parsedUrl, position, url), title: title || titleFromUrl(parsedUrl) };
  const saved = await saveTiles([...state.tiles, tile]);
  if (saved === false || state.activeProfileId !== profileId) return null;
  const committed = findTile(tile.id);
  if (committed) {
    markNewShortcuts([committed.id]);
    renderChangedTiles([committed]);
    void refineShortcutTitles([committed]).catch(reportStorageChangeError);
  }
  return committed || null;
}

/**
 * A shortcut added by a link drop, a paste of links, or Add multiple
 * shortcuts appears immediately with its link text or hostname. With Online
 * features on, it then takes the page title, the same title the editor's
 * autofill would suggest, unless the shortcut was renamed, changed, or
 * removed in the meantime.
 *
 * Every save rewrites the whole profile record and makes other Lia tabs
 * refresh it, so titles are collected for a while and saved together: the
 * first save waits TITLE_FIRST_SAVE_DELAY_MS, later ones of the same add
 * TITLE_SAVE_INTERVAL_MS, which keeps a 625-link paste to dozens of saves.
 */
async function refineShortcutTitles(tiles) {
  if (!connectedFeaturesEnabled() || !tiles.length) return;
  const entries = tiles.map(({ id, url, title }) => ({ id, url, provisionalTitle: title }));
  const unchanged = ({ id, url, provisionalTitle }) => {
    const tile = findTile(id);
    return Boolean(tile) && tile.url === url && tile.title === provisionalTitle;
  };
  const found = [];
  const saveFound = async () => {
    let batch = found.splice(0);
    let conflictRetries = 0;
    while (true) {
      batch = batch.filter(unchanged);
      if (!batch.length || !connectedFeaturesEnabled()) return;
      const titles = new Map(batch.map((entry) => [entry.id, entry.title]));
      const stillApplies = () => connectedFeaturesEnabled() && batch.every(unchanged);
      let saved;
      try {
        saved = await saveTiles(
          state.tiles.map((tile) => (titles.has(tile.id) ? { ...tile, title: titles.get(tile.id) } : tile)),
          { retainIf: stillApplies }
        );
      } catch (error) {
        if (error?.name !== "StorageConflictError") throw error;
        // Another tab changed this profile. Retry once after the refresh the
        // conflict queued. Nobody asked for these titles, so a second
        // conflict drops them without the message that asks to try again.
        if (conflictRetries++ < 1) {
          await storageChangeProcessing;
          continue;
        }
        console.warn("Shortcut titles were not saved because Lia changed in another tab", error);
        return;
      }
      if (saved !== false) {
        renderChangedTiles(batch.map((entry) => findTile(entry.id)).filter(Boolean));
        return;
      }
      // A shortcut renamed or removed while the save waited keeps that
      // change; the rest of the batch saves again without it. Any other
      // refusal, such as a profile switch, ends the batch.
      if (stillApplies()) return;
    }
  };
  // The first failed save stops further lookups and is reported once, after
  // the lookups in flight end, never as an unhandled rejection meanwhile.
  let failure = null;
  let saving = Promise.resolve();
  let saveScheduled = false;
  let saves = 0;
  const scheduleSave = () => {
    if (saveScheduled) return;
    saveScheduled = true;
    const delay = saves++ ? TITLE_SAVE_INTERVAL_MS : TITLE_FIRST_SAVE_DELAY_MS;
    saving = saving
      .then(() => new Promise((resolve) => setTimeout(resolve, delay)))
      .then(() => {
        saveScheduled = false;
        return failure ? undefined : saveFound();
      })
      .catch((error) => { failure ??= error; });
  };
  let next = 0;
  const lookUpNext = async () => {
    while (next < entries.length && !failure && connectedFeaturesEnabled()) {
      const entry = entries[next++];
      if (!unchanged(entry)) continue;
      const title = await lookUpShortcutTitle(entry.url, () => unchanged(entry));
      if (!title || title === entry.provisionalTitle) continue;
      found.push({ ...entry, title });
      scheduleSave();
    }
  };
  await Promise.all(Array.from({ length: Math.min(TITLE_LOOKUP_CONCURRENCY, entries.length) }, lookUpNext));
  await saving;
  if (failure) throw failure;
}

// Shared by every add in this page, so overlapping adds stay within the limit.
const titleLookupSlots = { active: 0, waiting: [] };

// Resolves to "" when the lookup fails, times out, is cancelled, or is no
// longer needed once a slot frees up.
async function lookUpShortcutTitle(url, stillNeeded = () => true) {
  if (titleLookupSlots.active < TITLE_LOOKUP_CONCURRENCY) titleLookupSlots.active += 1;
  else await new Promise((resolve) => titleLookupSlots.waiting.push(resolve));
  const controller = new AbortController();
  // Tracked so disabling online features aborts the read, not only the result.
  state.shortcutTitleControllers.add(controller);
  const timeoutId = setTimeout(() => controller.abort(), TITLE_FETCH_TIMEOUT_MS);
  try {
    if (!stillNeeded()) return "";
    return await fetchPageTitle(url, controller.signal);
  } catch (error) {
    if (error.name !== "AbortError") console.warn("Shortcut title lookup failed", error);
    return "";
  } finally {
    clearTimeout(timeoutId);
    state.shortcutTitleControllers.delete(controller);
    // The slot passes straight to the next waiting lookup.
    const nextLookup = titleLookupSlots.waiting.shift();
    if (nextLookup) nextLookup();
    else titleLookupSlots.active -= 1;
  }
}

async function loadStartupPrerequisites() {
  // Cache sanitation and maintenance wait until profile recovery is complete
  // because icon reconciliation reads the profile index when deciding which
  // cached responses are still referenced. Cache Storage opens start
  // immediately so they overlap with profile state restoration.
  state.iconResponseCachePromise = globalThis.caches?.open
    ? globalThis.caches.open(ICON_RESPONSE_CACHE_NAME).catch((error) => {
      console.warn("Unable to open persistent icon cache", error);
      return null;
    })
    : Promise.resolve(null);
  state.backgroundResponseCachePromise = globalThis.caches?.open
    ? globalThis.caches.open(BACKGROUND_RESPONSE_CACHE_NAME).catch((error) => {
      console.warn("Unable to open persistent background cache", error);
      return null;
    })
    : Promise.resolve(null);

  const cacheState = await prepareInitialProfileState({ includeCacheState: true });
  recordStoredCacheMetadata({
    icon: cacheState.iconCache?.[ICON_CACHE_KEY],
    background: cacheState.backgroundCache,
    derivative: cacheState.backgroundDerivatives
  });
  await Promise.all([
    loadIconCache(cacheState.iconCache),
    loadFailedIconUrls(cacheState.failedIconUrls),
    loadBackgroundState(cacheState)
  ]);
}

async function prepareInitialProfileState({ includeCacheState = false } = {}) {
  const cacheState = await withProfileStorageLock(async () => {
    state.profileStorageInitializing = true;
    try {
      const loaded = await loadProfilesState({ includeCacheState });
      await ensureDefaultProfile();
      state.profileStorageReady = true;
      return loaded;
    } finally {
      state.profileStorageInitializing = false;
    }
  });
  const initialView = prepareProfileView(state.activeProfile);
  state.settings = initialView.settings;
  state.tiles = initialView.tiles;
  state.searchWidget = initialView.searchWidget;
  state.notesWidget = initialView.notesWidget;
  state.notesDraft = initialView.notesWidget.text;
  applyStartupBackgroundColor(state.settings);
  activateIconView(state.tiles);
  return cacheState ?? null;
}

function isHexColor(value) {
  return typeof value === "string" && /^#[\da-f]{6}$/i.test(value);
}

function sanitizeSettings(raw, trustedUploadedBackgrounds = null) {
  const source = raw && typeof raw === "object" ? raw : {};
  const bgType = BACKGROUND_TYPES.has(source.bgType) ? source.bgType : DEFAULT_SETTINGS.bgType;
  const bgTexture = BACKGROUND_TEXTURES.has(source.bgTexture)
    ? source.bgTexture
    : DEFAULT_SETTINGS.bgTexture;
  let bgVal = "";

  if (bgType === "default") {
    // The "default" type is Gradient; bgVal is its preset ID.
    bgVal = sanitizeGradientId(source.bgVal);
  } else if (bgType === "solid" && isHexColor(source.bgVal)) {
    bgVal = source.bgVal.toLowerCase();
  } else if (bgType === "url"
      && typeof source.bgVal === "string"
      && source.bgVal.length <= MAX_URL_LENGTH
      && isHttpUrl(source.bgVal)) {
    bgVal = new URL(source.bgVal).href;
  } else if (bgType === "upload"
      && (isProfileAssetRef(source.bgVal)
        || trustedUploadedBackgrounds?.has(source.bgVal)
        || isSafeImageDataUrl(source.bgVal))) {
    bgVal = source.bgVal;
  }
  const bgColorHint = (bgType === "url" || bgType === "upload")
    && bgVal
    && isHexColor(source.bgColorHint)
    ? source.bgColorHint.toLowerCase()
    : "";

  const sanitizedLabelColorMode = sanitizeLabelColorMode(source.labelColorMode);
  const sanitizedLabelCustomColor = sanitizeLabelCustomColor(source.labelCustomColor);
  const labelCustomColorSet = source.labelCustomColorSet === true
    && Boolean(sanitizedLabelCustomColor);

  const result = {
    showLabels: typeof source.showLabels === "boolean" ? source.showLabels : DEFAULT_SETTINGS.showLabels,
    columns: clampInteger(source.columns, 1, 25, DEFAULT_SETTINGS.columns),
    rows: clampInteger(source.rows, 1, 25, DEFAULT_SETTINGS.rows),
    bgType,
    bgVal,
    bgColorHint,
    bgTexture,
    // Older profiles shared this pattern between Default and Solid color.
    defaultBgTexture: BACKGROUND_TEXTURES.has(source.defaultBgTexture)
      ? source.defaultBgTexture
      : (source.defaultBgTexture === undefined ? bgTexture : "none"),
    iconSize: clampInteger(source.iconSize, ICON_SIZE_MIN, ICON_SIZE_MAX, DEFAULT_SETTINGS.iconSize),
    labelSize: clampInteger(source.labelSize, 10, 20, DEFAULT_SETTINGS.labelSize),
    theme: sanitizeTheme(source.theme),
    glassMode: sanitizeGlassMode(source.glassMode),
    labelColorMode: sanitizedLabelColorMode === "custom" && !labelCustomColorSet
      ? DEFAULT_LABEL_COLOR_MODE
      : sanitizedLabelColorMode,
    labelCustomColor: labelCustomColorSet
      ? sanitizedLabelCustomColor
      : DEFAULT_LABEL_CUSTOM_COLOR,
    labelCustomColorSet,
    lastSolidColor: isHexColor(source.lastSolidColor)
      ? source.lastSolidColor.toLowerCase()
      : (bgType === "solid" && bgVal ? bgVal : ""),
    lastBgUrl: typeof source.lastBgUrl === "string"
        && source.lastBgUrl.length <= MAX_URL_LENGTH
        && isHttpUrl(source.lastBgUrl)
      ? new URL(source.lastBgUrl).href
      : (bgType === "url" && bgVal ? bgVal : ""),
    lastGradient: typeof source.lastGradient === "string"
      ? sanitizeGradientId(source.lastGradient)
      : (bgType === "default" ? bgVal : "")
  };
  return result;
}

async function saveSettings() {
  const settingsSnapshot = sanitizeSettings(state.settings);
  const profileId = state.activeProfileId;
  return enqueueActiveProfileSave(async () => {
    const profile = state.activeProfile;
    if (!profile || profile.id !== profileId) return;

    const liveSettings = sanitizeSettings(state.settings);
    const settings = backgroundIdentityMatches(settingsSnapshot, liveSettings)
      ? { ...settingsSnapshot, bgColorHint: liveSettings.bgColorHint }
      : settingsSnapshot;
    const previousSettings = sanitizeSettings(profile.settings);
    const nextProfile = { ...profile, settings };
    try {
      assertActiveProfileWithinStorageLimit({ settings });
      await saveProfileRecord(nextProfile);
      state.activeProfile = nextProfile;
    } catch (error) {
      // Do not overwrite a newer preview that the user made while this write
      // was pending. If this is still the failed preview, restore the last
      // committed settings and their visible controls.
      if (settingsSnapshotsMatch(state.settings, settings)) {
        state.settings = previousSettings;
        restoreCommittedSettingsPresentation();
      }
      throw error;
    }
    syncTour();
  });
}

function backgroundIdentityMatches(left, right) {
  return left?.bgType === right?.bgType && left?.bgVal === right?.bgVal;
}

function settingsSnapshotsMatch(left, right) {
  return Object.keys(DEFAULT_SETTINGS).every((key) => left?.[key] === right?.[key]);
}

function restoreCommittedSettingsPresentation() {
  syncSettingsToUI();
  updateBackgroundSettingsUI();
  updateGridLayout();
  renderBackground();
  renderTiles();
  renderSearchWidget();
}

function storageGet(key) {
  return storageGetItems([key]).then((items) => items[key] ?? null);
}

// Whether a key holds a value, without reading it: an uploaded asset's value
// is the whole image.
function storageHasItem(key) {
  return new Promise((resolve, reject) => {
    if (!globalThis.chrome?.storage?.local) {
      resolve(localStorage.getItem(key) !== null);
      return;
    }
    chrome.storage.local.getBytesInUse(key, (bytes) => {
      const error = chromeStorageError("read from");
      if (error) reject(error);
      else resolve(bytes > 0);
    });
  });
}

async function missingProfileAssetRefs(refs) {
  const present = await Promise.all(refs.map((ref) => storageHasItem(profileAssetStorageKey(profileAssetId(ref)))));
  return refs.filter((ref, index) => !present[index]);
}

function storageGetItems(keys) {
  return new Promise((resolve, reject) => {
    if (!globalThis.chrome?.storage?.local) {
      const result = {};
      for (const key of keys) {
        const value = localStorage.getItem(key);
        if (value === null) continue;
        try {
          result[key] = JSON.parse(value);
        } catch {
          // A malformed preview record must not hide other recoverable data.
          console.warn("Ignoring a malformed local preview storage record");
        }
      }
      resolve(result);
      return;
    }

    chrome.storage.local.get(keys, (result) => {
      const error = chromeStorageError("read from");
      if (error) {
        reject(error);
        return;
      }
      resolve(result);
    });
  });
}

function storageSet(key, value) {
  return storageSetItems({ [key]: value });
}

function storageSetItems(items) {
  return new Promise((resolve, reject) => {
    if (!globalThis.chrome?.storage?.local) {
      // Serialize before writing so an invalid value cannot partially replace
      // a batch. Browser quota errors retain their identity for Notes retries.
      const serialized = Object.entries(items).map(([key, value]) => [key, JSON.stringify(value)]);
      try {
        for (const [key, value] of serialized) localStorage.setItem(key, value);
      } catch (cause) {
        const error = new Error("Failed to write to local preview storage", { cause });
        error.name = "StorageError";
        reject(error);
        return;
      }
      resolve();
      return;
    }

    const expectations = trackExpectedLocalStorageChanges(items);
    chrome.storage.local.set(items, () => {
      const error = chromeStorageError("write to");
      if (error) {
        discardExpectedLocalStorageChanges(expectations);
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function storageRemove(key) {
  return storageRemoveItems([key]);
}

function storageRemoveItems(keys) {
  return new Promise((resolve, reject) => {
    if (!globalThis.chrome?.storage?.local) {
      for (const key of keys) localStorage.removeItem(key);
      resolve();
      return;
    }

    const expectations = trackExpectedLocalStorageRemovals(keys);
    chrome.storage.local.remove(keys, () => {
      const error = chromeStorageError("remove data from");
      if (error) {
        discardExpectedLocalStorageChanges(expectations);
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function trackExpectedLocalStorageChanges(items) {
  // The listener handles every change to the unseen-shortcut list, its own
  // included, so nothing would ever consume an expectation for it.
  return Object.entries(items)
    .filter(([key]) => key !== UNSEEN_SHORTCUTS_KEY)
    .map(([key, value]) => trackExpectedLocalStorageChange(key, value));
}

function trackExpectedLocalStorageRemovals(keys) {
  return keys.map((key) => trackExpectedLocalStorageChange(key, undefined));
}

function trackExpectedLocalStorageChange(key, newValue) {
  const now = Date.now();
  const queue = (expectedLocalStorageChanges.get(key) || [])
    .filter((expectation) => expectation.expiresAt > now);
  const expectation = {
    fingerprint: storageChangeFingerprint(newValue),
    expiresAt: now + LOCAL_STORAGE_CHANGE_TTL_MS
  };
  queue.push(expectation);
  // Bound memory even if a browser does not emit change events for identical
  // writes (for example, repeated slider values).
  expectedLocalStorageChanges.set(key, queue.slice(-25));
  return { key, expectation };
}

function discardExpectedLocalStorageChanges(records) {
  for (const { key, expectation } of records) {
    const queue = expectedLocalStorageChanges.get(key);
    if (!queue) continue;
    const remaining = queue.filter((candidate) => candidate !== expectation);
    if (remaining.length) expectedLocalStorageChanges.set(key, remaining);
    else expectedLocalStorageChanges.delete(key);
  }
}

function filterExpectedLocalStorageChanges(changes) {
  const externalChanges = {};
  const now = Date.now();
  for (const [key, change] of Object.entries(changes)) {
    const queue = (expectedLocalStorageChanges.get(key) || [])
      .filter((expectation) => expectation.expiresAt > now);
    const fingerprint = storageChangeFingerprint(change.newValue);
    const expectedIndex = fingerprint === null ? -1
      : queue.findIndex((expectation) => expectation.fingerprint === fingerprint);
    if (expectedIndex === -1) {
      externalChanges[key] = change;
    } else {
      queue.splice(expectedIndex, 1);
    }
    if (queue.length) expectedLocalStorageChanges.set(key, queue);
    else expectedLocalStorageChanges.delete(key);
  }
  return externalChanges;
}

function storageChangeFingerprint(value) {
  try {
    return storageValueFingerprint(value);
  } catch {
    // Unknown values must reach the external-data sanitizer, never match an
    // equally unrepresentable expected write or stop the notification batch.
    return null;
  }
}

function storageValueFingerprint(value) {
  if (value === undefined) return "removed";
  return `value:${JSON.stringify(value, (_key, current) => {
    if (!current || typeof current !== "object" || Array.isArray(current)) return current;
    return Object.fromEntries(Object.keys(current).sort().map(key => [key, current[key]]));
  })}`;
}

async function processExternalStorageChanges(changes) {
  try {
    const synchronized = await synchronizeExternalStorageChanges(changes);
    if (synchronized === false) retainExternalStorageChanges();
  } catch (error) {
    if (state.notesSaveFailed) retainExternalStorageChanges();
    // A failed profile refresh must not skip an independent durable add queue.
    reportStorageChangeError(error);
  }
  if (changes[PENDING_ADD_REQUESTS_KEY]) {
    await processPendingAddRequests();
  }
}

function retainExternalStorageChanges() {
  // Retry a fresh profile read, never replay stale global preference values.
  state.deferredExternalStorageChanges = { [PROFILES_INDEX_KEY]: { newValue: true } };
  state.retryExternalStorageChanges = () => {
    const pending = state.deferredExternalStorageChanges;
    state.deferredExternalStorageChanges = null;
    state.retryExternalStorageChanges = null;
    storageChangeProcessing = storageChangeProcessing
      .then(() => processExternalStorageChanges(pending))
      .catch(reportStorageChangeError);
  };
}

async function synchronizeExternalStorageChanges(changes) {
  if (changes[EMPTY_PROFILE_HINT_DISMISSED_KEY]) {
    state.emptyProfileHintDismissed = changes[EMPTY_PROFILE_HINT_DISMISSED_KEY].newValue === true;
    renderEmptyProfileHint();
  }

  if (changes[PROFILES_ENABLED_KEY]) {
    state.profilesEnabled = changes[PROFILES_ENABLED_KEY].newValue === true;
    updateProfilesVisibility();
    if (state.profilesEnabled) renderProfilesMenu();
  }

  if (changes[CONTROL_BAR_POSITION_KEY]) {
    state.controlBarPosition = sanitizeControlBarPosition(
      changes[CONTROL_BAR_POSITION_KEY].newValue
    );
    applyControlBarPosition();
  }

  if (changes[AUTO_HIDE_CONTROL_BAR_KEY]) {
    state.autoHideControlBar = sanitizeAutoHideControlBar(
      changes[AUTO_HIDE_CONTROL_BAR_KEY].newValue
    );
    syncAutoHideControlBarToUI();
    applyControlBarAutoHide();
  }

  if (changes[CONNECTED_FEATURES_CONSENT_KEY]) {
    const consent = sanitizeConnectedFeaturesConsent(
      changes[CONNECTED_FEATURES_CONSENT_KEY].newValue
    );
    state.connectedFeaturesConsent = consent;
    syncConnectedFeaturesToUI();
    if (!connectedFeaturesEnabled()) {
      stopConnectedFeatureWork();
      if (!consent) showConnectedFeaturesDialog();
    } else {
      renderBackground();
      renderTiles();
      refreshConnectedTileIcons();
      updateFaviconPreview();
    }
  }

  const activeRecordKey = state.activeProfileId ? profileRecordKey(state.activeProfileId) : "";
  const profileStateChanged = changes[ACTIVE_PROFILE_KEY]
    || changes[PROFILES_INDEX_KEY]
    || (activeRecordKey && changes[activeRecordKey]);
  while (profileStateChanged) {
    const externalActiveProfileId = changes[ACTIVE_PROFILE_KEY]?.newValue;
    if (externalActiveProfileId
        && externalActiveProfileId !== state.activeProfileId
        && !await flushNotesDraft()) return false;
    clearGridDimensionPreview();
    // Read external profile storage into a detached candidate. The committed
    // identity and view must remain coherent while destination assets preload;
    // otherwise an intervening user save could combine the new profile's ID
    // with the previously rendered profile's settings or tiles.
    const committedActiveProfileId = state.activeProfileId;
    const committedProfile = state.activeProfile;
    const committedNotesDraft = state.notesDraft;
    const committedSettingsFingerprint = JSON.stringify(state.settings);
    const committedProfiles = state.profiles;
    const committedName = state.activeProfile?.name;
    const committedSettings = state.settings;
    const committedTiles = state.tiles;
    const committedSearchWidget = state.searchWidget;
    const committedNotesWidget = state.notesWidget;
    const viewStillCurrent = () => state.activeProfileId === committedActiveProfileId
      && state.activeProfile === committedProfile
      && state.profiles === committedProfiles
      && state.notesDraft === committedNotesDraft
      && JSON.stringify(state.settings) === committedSettingsFingerprint;
    const candidate = await loadExternalProfileStateCandidate();
    if (state.activeProfileId !== committedActiveProfileId) return;
    if (!viewStillCurrent()) continue;
    if (candidate?.activeProfile) {
      const synchronizedProfile = candidate.activeProfile;
      // Index-only notifications can also reveal a different stored selection.
      if (synchronizedProfile.id !== committedActiveProfileId
          && !await flushNotesDraft()) return false;
      if (!viewStillCurrent()) continue;
      const localNotesDraft = state.notesDraft !== state.notesWidget.text
        && synchronizedProfile.id === committedActiveProfileId
        ? state.notesDraft
        : null;
      const destination = prepareProfileView(synchronizedProfile);
      const identityChanged = committedActiveProfileId !== synchronizedProfile.id;
      const summariesChanged = !profileSummaryListsMatch(committedProfiles, candidate.profiles);
      const pendingExternalActiveProfile = !identityChanged
        ? { baseProfile: state.activeProfile, profile: synchronizedProfile, indexBaseline: candidate.indexBaseline }
        : null;
      if (pendingExternalActiveProfile) {
        state.pendingExternalActiveProfile = pendingExternalActiveProfile;
      }
      try {
        // Skip preload and commit when the destination view is identical to
        // the live committed state. No-op external writes cost nothing.
        if (!identityChanged
            && committedProfile?.unnamed === synchronizedProfile.unnamed
            && !profileViewNeedsCommit(committedName, committedSettings, committedTiles, committedSearchWidget, synchronizedProfile.name, destination, committedNotesWidget)) {
          if (summariesChanged || state.profileIndexBaseline !== candidate.indexBaseline) {
            const committed = await enqueueActiveProfileSave(() => commitExternalProfileSummaries(candidate.profiles, {
              retainIf: viewStillCurrent, indexBaseline: candidate.indexBaseline
            }), () => false);
            if (committed === false && state.activeProfileId === committedActiveProfileId) continue;
          }
        } else {
          const stageToken = stageIconView(destination.tiles);
          try {
            const preloadTiles = changedIconTiles(committedTiles, destination.tiles);
            const preloadBackground = !backgroundConfigEqualForView(committedSettings, destination.settings);
            const backgroundPreload = preloadBackground
              ? preloadActiveBackground(destination.settings) : Promise.resolve();
            const backgroundRequestId = state.backgroundPreloadRequestId;
            const [preparedIconAtlas] = await Promise.all([
              preloadActiveIcons(preloadTiles, {
                atlasTiles: destination.tiles,
                settings: destination.settings
              }),
              backgroundPreload
            ]);
            const storedActiveProfileId = await storageGet(ACTIVE_PROFILE_KEY);
            let committed = false;
            if (storedActiveProfileId === synchronizedProfile.id) {
              committed = await enqueueActiveProfileSave(() => commitProfileView(synchronizedProfile, destination, {
                summaries: candidate.profiles,
                indexBaseline: candidate.indexBaseline,
                iconAtlas: preparedIconAtlas,
                preserveNotesDraft: localNotesDraft !== null,
                retainIf: viewStillCurrent
              }), () => {
                releaseIconAtlas(preparedIconAtlas);
                return false;
              });
              if (committed && localNotesDraft !== null) await flushNotesDraft();
            } else {
              releaseIconAtlas(preparedIconAtlas);
            }
            if (committed === false) {
              if (preloadBackground && state.backgroundPreloadRequestId === backgroundRequestId) {
                releasePreloadedBackground();
              }
              // A local edit won during loading or the animation-frame wait.
              // Re-read storage; never install the detached older record.
              if (state.activeProfileId === committedActiveProfileId && !viewStillCurrent()) continue;
            }
          } finally {
            clearStagedIconView(stageToken);
          }
        }
      } finally {
        if (state.pendingExternalActiveProfile === pendingExternalActiveProfile) {
          state.pendingExternalActiveProfile = null;
        }
      }
    }
    return;
  }
}

async function loadExternalProfileStateCandidate() {
  // Canonical record keys depend on the selected ID. Hold the same lock as
  // writers across both reads instead of loading every inactive profile.
  return withProfileStorageLock(async () => {
    const base = await storageGetItems([PROFILES_INDEX_KEY, ACTIVE_PROFILE_KEY]);
    const profiles = normalizeProfilesIndex(base[PROFILES_INDEX_KEY]);
    const indexBaseline = profileIndexFingerprint(profiles);
    const activeProfileId = base[ACTIVE_PROFILE_KEY];
    if (!profiles.length
        || !profilesIndexIsComplete(base[PROFILES_INDEX_KEY], profiles)
        || !profiles.some((profile) => profile.id === activeProfileId)) {
      console.warn("Ignoring incomplete external profile storage until a coherent snapshot is available");
      return null;
    }
    const rawProfile = await storageGet(profileRecordKey(activeProfileId));
    const activeProfile = rawProfile
      ? sanitizeProfileRecord(rawProfile, activeProfileId, profiles)
      : null;
    if (!activeProfile) {
      console.warn("Ignoring external profile storage with a missing active record");
      return null;
    }
    const activeSummary = profileSummaryFromRecord(activeProfile);
    const summaryIndex = profiles.findIndex((profile) => profile.id === activeProfileId);
    profiles[summaryIndex] = activeSummary;
    return { profiles, activeProfileId, activeProfile, indexBaseline };
  });
}

function profileSummaryListsMatch(left, right) {
  return left.length === right.length
    && left.every((summary, index) => profileSummariesMatch(summary, right[index]));
}

function commitExternalProfileSummaries(profiles, { retainIf = () => true, indexBaseline = null } = {}) {
  return scheduleProfileViewCommit(() => {
    if (!retainIf()) {
      return false;
    }
    state.profiles = profiles;
    if (indexBaseline) state.profileIndexBaseline = indexBaseline;
    renderProfilesMenu();
    return true;
  });
}

function scheduleProfileViewCommit(commit) {
  return new Promise((resolve, reject) => {
    let frameId = null;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (frameId !== null) cancelAnimationFrame(frameId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      try { resolve(commit()); } catch (error) { reject(error); }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") finish();
    };
    // Visible views still commit in one frame. Hidden documents have no paint
    // to coordinate and may suspend rAF, so commit together in this task.
    if (document.visibilityState === "hidden") finish();
    else {
      document.addEventListener("visibilitychange", onVisibilityChange);
      frameId = requestAnimationFrame(finish);
    }
  });
}

function reportStorageChangeError(error) {
  if (error?.name === "DataLimitError" || error?.name === "StorageConflictError"
      || error?.name === "AssetReadError") {
    reportProblem(error.message);
    return;
  }
  if (error?.name === "StorageError") reportStorageError(error);
  else console.error("Failed to synchronize Lia storage changes", error);
}

function chromeStorageError(operation) {
  const lastError = globalThis.chrome?.runtime?.lastError;
  if (!lastError) return null;
  const error = new Error(`Failed to ${operation} Chrome storage: ${lastError.message || "Unknown error"}`);
  error.name = "StorageError";
  return error;
}

function reportStorageError(error) {
  console.error(error);
  // Reloading would lose what the user typed in an open dialog.
  if (setDialogError("Browser storage failed, so this may not be saved. Try again.")) return;
  showProblemNotification("Browser storage failed, so your last change may not be saved. Reload this tab, then try again.");
}

function profileRecordKey(profileId) {
  return `${PROFILE_RECORD_KEY_PREFIX}${profileId}`;
}

async function removeUnreferencedProfileRecords(recordKeys) {
  for (const key of recordKeys) state.profileRecordCleanupCandidates.add(key);
  return withProfileStorageLock(async () => {
    const rawIndex = await storageGet(PROFILES_INDEX_KEY);
    const index = normalizeProfilesIndex(rawIndex);
    if (!index.length || !profilesIndexIsComplete(rawIndex, index)) {
      console.warn("Deferred profile record cleanup skipped because the profile index is incomplete.");
      return;
    }
    const referenced = new Set(index.map(profile => profileRecordKey(profile.id)));
    const candidates = [...state.profileRecordCleanupCandidates];
    const removable = candidates.filter(key => !referenced.has(key));
    if (removable.length) await storageRemoveItems(removable);
    for (const key of candidates) state.profileRecordCleanupCandidates.delete(key);
  });
}

function profileAssetRef(assetId, byteSize) {
  return `${PROFILE_ASSET_REF_PREFIX}${assetId}:${byteSize}`;
}

function isProfileAssetRef(value) {
  return typeof value === "string"
    && /^lia-asset:v1:[\w-]{1,128}:\d{1,9}$/.test(value);
}

function profileAssetId(value) {
  if (!isProfileAssetRef(value)) return "";
  return value.slice(PROFILE_ASSET_REF_PREFIX.length, value.lastIndexOf(":"));
}

function profileAssetByteSize(value) {
  if (!isProfileAssetRef(value)) return 0;
  return Number(value.slice(value.lastIndexOf(":") + 1));
}

function profileAssetRequestUrl(assetId) {
  // Cache Storage only accepts HTTP(S) request keys. The URL is an internal,
  // never-fetched identifier scoped further by PROFILE_ASSET_CACHE_NAME.
  return `${PROFILE_ASSET_CACHE_URL_PREFIX}${encodeURIComponent(assetId)}`;
}

function profileAssetStorageKey(assetId) {
  return `${PROFILE_ASSET_FALLBACK_KEY_PREFIX}${assetId}`;
}

async function getProfileAssetCache() {
  if (state.profileAssetCache) return state.profileAssetCache;
  if (!state.profileAssetCachePromise) {
    state.profileAssetCachePromise = globalThis.caches?.open
      ? globalThis.caches.open(PROFILE_ASSET_CACHE_NAME).catch((error) => {
        console.warn("Unable to open the uploaded-image cache", error);
        return null;
      })
      : Promise.resolve(null);
  }
  state.profileAssetCache = await state.profileAssetCachePromise;
  return state.profileAssetCache;
}

function dataUrlToBlob(dataUrl) {
  const match = /^data:(image\/(?:png|jpeg|webp|x-icon|vnd\.microsoft\.icon));base64,([a-z\d+/=]+)$/i.exec(dataUrl);
  if (!match) throw new Error("Invalid uploaded image data.");
  return new Blob([base64ToBytes(match[2])], {
    type: match[1].toLowerCase()
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result || "")), { once: true });
    reader.addEventListener("error", reject, { once: true });
    reader.readAsDataURL(blob);
  });
}

async function storeProfileAssetBlob(blob) {
  const assetId = crypto.randomUUID();
  const ref = profileAssetRef(assetId, blob.size);
  // User uploads are authoritative extension data. Cache Storage is only a
  // read-through acceleration layer and must never be the sole copy.
  await storageSet(profileAssetStorageKey(assetId), await blobToDataUrl(blob));
  const cache = await getProfileAssetCache();
  if (cache) {
    try {
      await cacheProfileAssetBlob(cache, assetId, blob);
    } catch (error) {
      console.warn("Unable to cache an uploaded image; the durable copy is intact", error);
    }
  }
  return ref;
}

function cacheProfileAssetBlob(cache, assetId, blob) {
  return cache.put(profileAssetRequestUrl(assetId), new Response(blob, {
    headers: {
      "content-type": blob.type,
      "x-lia-byte-size": String(blob.size)
    }
  }));
}

function profileAssetBlobMatchesRef(blob, ref) {
  return blob.size > 0 && blob.size === profileAssetByteSize(ref);
}

async function readProfileAssetBlob(ref) {
  const assetId = profileAssetId(ref);
  if (!assetId) throw new Error("Invalid uploaded-image reference.");
  const cache = await getProfileAssetCache();
  if (cache) {
    try {
      const response = await cache.match(profileAssetRequestUrl(assetId));
      if (response) {
        const blob = await response.blob();
        if (profileAssetBlobMatchesRef(blob, ref)) return blob;
      }
    } catch (error) {
      console.warn("Unable to read an uploaded image cache entry; trying the durable copy", error);
    }
  }
  const dataUrl = await storageGet(profileAssetStorageKey(assetId));
  if (typeof dataUrl !== "string") throw new Error("Uploaded image data is missing.");
  const blob = dataUrlToBlob(dataUrl);
  if (!profileAssetBlobMatchesRef(blob, ref)) throw new Error("Uploaded image data is invalid.");
  if (cache) {
    void cacheProfileAssetBlob(cache, assetId, blob).catch((error) => {
      console.warn("Unable to restore an uploaded image cache entry", error);
    });
  }
  return blob;
}

async function getProfileAssetObjectUrl(ref) {
  const existing = state.profileAssetObjectUrls.get(ref);
  if (existing) return existing;
  const pending = state.profileAssetObjectUrlPromises.get(ref);
  if (pending) return pending;

  const generation = state.profileAssetObjectUrlGeneration;
  const load = readProfileAssetBlob(ref).then(async (blob) => {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (!isSupportedStaticIconBytes(bytes, blob.type)) {
      throw new Error("The stored icon is unsupported or exceeds Lia's pixel-dimension limit.");
    }
    const normalizedBlob = await normalizeIconBlob(
      blob,
      bytes,
      blob.type,
      MAX_STORED_ASSET_ICON_READ_BYTES
    );
    const objectUrl = URL.createObjectURL(normalizedBlob);
    // A full release cannot cancel a Cache Storage or chrome.storage read
    // already in progress. Its continuation must not repopulate the live map.
    if (generation !== state.profileAssetObjectUrlGeneration) {
      URL.revokeObjectURL(objectUrl);
      throw namedError("AbortError", "The uploaded-icon view was released.");
    }
    state.profileAssetObjectUrls.set(ref, objectUrl);
    return objectUrl;
  });
  state.profileAssetObjectUrlPromises.set(ref, load);
  try {
    return await load;
  } finally {
    // A released generation may already have started a newer load for this
    // ref. An older completion must not delete that newer shared promise.
    if (state.profileAssetObjectUrlPromises.get(ref) === load) {
      state.profileAssetObjectUrlPromises.delete(ref);
    }
  }
}

function releaseProfileAssetObjectUrls() {
  state.profileAssetObjectUrlGeneration += 1;
  for (const objectUrl of state.profileAssetObjectUrls.values()) URL.revokeObjectURL(objectUrl);
  state.profileAssetObjectUrls.clear();
  state.profileAssetObjectUrlPromises.clear();
}

function profileAssetRefIsNeeded(
  ref,
  settings = state.settings,
  tiles = state.tiles
) {
  if (!isProfileAssetRef(ref)) return false;
  if (settings?.bgVal === ref) return true;
  if (tiles.some((tile) => tile.image === ref)) return true;
  if (state.stagedProfileAssetRefs.has(ref)) return true;

  // Tile ownership comes from authoritative active/staged state above. Only
  // auxiliary consumers such as an open editor need a DOM-level check; an old
  // tile can remain connected until the atomic profile commit reconciles it.
  for (const element of document.querySelectorAll("[data-profile-asset-ref]")) {
    if (!element.isConnected
        || element.dataset.profileAssetRef !== ref
        || element.closest(".tile")) continue;
    const ownerDialog = element.closest("dialog");
    if (!ownerDialog || ownerDialog.open) return true;
  }
  return false;
}

function releaseProfileAssetObjectUrlIfUnused(
  ref,
  settings = state.settings,
  tiles = state.tiles
) {
  if (profileAssetRefIsNeeded(ref, settings, tiles)) return false;
  const objectUrl = state.profileAssetObjectUrls.get(ref);
  if (!objectUrl) return false;
  URL.revokeObjectURL(objectUrl);
  state.profileAssetObjectUrls.delete(ref);
  return true;
}

function releaseInactiveProfileAssetObjectUrls(settings = state.settings, tiles = state.tiles) {
  for (const ref of state.profileAssetObjectUrls.keys()) {
    releaseProfileAssetObjectUrlIfUnused(ref, settings, tiles);
  }
}

async function prepareProfileAssetFromDataUrl(dataUrl, kind) {
  const valid = kind === "background"
    ? isSafeImageDataUrl(dataUrl)
    : isSafeTileImageDataUrl(dataUrl);
  if (!valid) throw new Error(`Invalid uploaded ${kind} image.`);
  const blob = dataUrlToBlob(dataUrl);
  let normalizedBlob = blob;
  if (kind === "icon") {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    normalizedBlob = await normalizeIconBlob(
      blob,
      bytes,
      blob.type,
      MAX_STORED_ICON_BYTES
    );
  }
  const assetId = crypto.randomUUID();
  const ref = profileAssetRef(assetId, normalizedBlob.size);
  const storageKey = profileAssetStorageKey(assetId);
  const dataUrlForStorage = await blobToDataUrl(normalizedBlob);
  return { ref, storageKey, dataUrlForStorage, assetId, blob: normalizedBlob };
}

async function externalizeProfilesAssets(profiles, { persistPreparedAssets = null } = {}) {
  // Phase 1: collect unique data URLs and their assignment targets.
  const uniqueAssets = new Map();
  for (const profile of profiles) {
    if (profile.settings?.bgType === "upload" && profile.settings.bgVal?.startsWith("data:")) {
      const dataUrl = profile.settings.bgVal;
      let entry = uniqueAssets.get(dataUrl);
      if (!entry) {
        entry = { kind: "background", targets: [] };
        uniqueAssets.set(dataUrl, entry);
      }
      entry.targets.push({ type: "background", profile });
    }
    for (const tile of profile.tiles || []) {
      if (!tile.image?.startsWith("data:")) continue;
      const dataUrl = tile.image;
      let entry = uniqueAssets.get(dataUrl);
      if (!entry) {
        entry = { kind: "icon", targets: [] };
        uniqueAssets.set(dataUrl, entry);
      }
      entry.targets.push({ type: "tile", tile });
    }
  }

  // Phase 2: bound simultaneous decodes. A valid import can contain thousands
  // of compressed icons whose decoded pixel buffers are much larger.
  const results = new Map();
  const storageItems = {};
  const pendingCacheOps = [];
  const assetsToPrepare = [...uniqueAssets.entries()];
  let nextAssetIndex = 0;
  let preparationFailed = false;
  const outcomes = await Promise.allSettled(
    Array.from({ length: Math.min(MAX_CONCURRENT_ICON_FETCHES, assetsToPrepare.length) }, async () => {
      while (!preparationFailed && nextAssetIndex < assetsToPrepare.length) {
        const [dataUrl, { kind }] = assetsToPrepare[nextAssetIndex++];
        let prepared;
        try {
          prepared = await prepareProfileAssetFromDataUrl(dataUrl, kind);
        } catch (error) {
          preparationFailed = true;
          throw error;
        }
        results.set(dataUrl, prepared);
        storageItems[prepared.storageKey] = prepared.dataUrlForStorage;
        pendingCacheOps.push({ assetId: prepared.assetId, blob: prepared.blob });
      }
    })
  );
  for (const outcome of outcomes) {
    if (outcome.status === "rejected") throw outcome.reason;
  }

  // Phase 3: assign refs back to profiles and tiles.
  for (const [dataUrl, { targets }] of uniqueAssets) {
    const prepared = results.get(dataUrl);
    if (!prepared) continue;
    for (const target of targets) {
      if (target.type === "background") {
        target.profile.settings = { ...target.profile.settings, bgVal: prepared.ref };
      } else {
        target.tile.image = prepared.ref;
      }
    }
  }

  const keys = Object.keys(storageItems);
  if (persistPreparedAssets) await persistPreparedAssets(storageItems);
  else if (keys.length > 0) await storageSetItems(storageItems);
  if (keys.length > 0) {
    const cache = await getProfileAssetCache();
    if (cache) {
      await Promise.allSettled(pendingCacheOps.map(({ assetId, blob }) =>
        cacheProfileAssetBlob(cache, assetId, blob).catch((error) => {
          console.warn("Unable to cache an uploaded image; the durable copy is intact", error);
        })
      ));
    }
  }

  return profiles;
}

function createExportAssetContext() {
  return {
    assets: [],
    assetLoadsByRef: new Map(),
    warnings: []
  };
}

function exportAssetIdForRef(ref, context) {
  const existingLoad = context.assetLoadsByRef.get(ref);
  if (existingLoad) return existingLoad;
  const id = `asset-${context.assetLoadsByRef.size + 1}`;
  const load = readProfileAssetBlob(ref).then(async (blob) => {
    context.assets.push({
      id,
      dataUrl: await blobToDataUrl(blob)
    });
    return id;
  });
  context.assetLoadsByRef.set(ref, load);
  return load;
}

async function materializeProfileAssetsForExport(profile, context) {
  const copy = {
    ...profile,
    name: profileDisplayName(profile),
    settings: { ...profile.settings },
    tiles: profile.tiles.map((tile) => ({ ...tile }))
  };
  if (copy.settings.bgType === "upload" && isProfileAssetRef(copy.settings.bgVal)) {
    try {
      copy.settings.bgAssetId = await exportAssetIdForRef(copy.settings.bgVal, context);
      copy.settings.bgVal = "";
    } catch {
      context.warnings.push(`Background of profile "${copy.name}"`);
      copy.settings = { ...copy.settings, bgType: "default", bgVal: "" };
      delete copy.settings.bgAssetId;
    }
  }
  await Promise.all(copy.tiles.map(async (tile) => {
    if (isProfileAssetRef(tile.image)) {
      try {
        tile.imageAssetId = await exportAssetIdForRef(tile.image, context);
        tile.image = "";
      } catch {
        context.warnings.push(`Icon of "${tile.title}" in profile "${copy.name}"`);
        const parsedUrl = parseUrl(tile.url);
        tile.image = parsedUrl ? faviconForUrl(parsedUrl) : "";
        delete tile.imageAssetId;
      }
    }
  }));
  return copy;
}

function scheduleProfileAssetCleanup(candidateRefs) {
  const candidates = typeof candidateRefs === "string" ? [candidateRefs] : candidateRefs;
  const validRefs = [...new Set((candidates || []).filter(isProfileAssetRef))];
  for (const ref of validRefs) state.profileAssetCleanupCandidates.add(ref);
  // The idle callback below never runs when the page closes first, which is
  // common on a new-tab page. Persist the candidates immediately, so the next
  // startup can finish the cleanup. Pagehide reaches this through Undo
  // dismissal, so it records through the same path.
  if (validRefs.length) void recordProfileAssetCleanupCandidates(validRefs);
  if (!state.profileAssetCleanupCandidates.size) return;
  if (state.profileAssetCleanupScheduled) return;
  state.profileAssetCleanupScheduled = true;
  const run = () => {
    state.profileAssetCleanupScheduled = false;
    const pendingCandidates = [...state.profileAssetCleanupCandidates];
    state.profileAssetCleanupCandidates.clear();
    void cleanupProfileAssets(pendingCandidates).catch((error) => {
      console.warn("Unable to clean up unused uploaded images", error);
    });
  };
  if (globalThis.requestIdleCallback) requestIdleCallback(run, { timeout: 5_000 });
  else setTimeout(run, 1_000);
}

function sanitizeProfileAssetCleanupList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isProfileAssetRef))]
    .slice(-MAX_PROFILE_ASSET_CLEANUP_CANDIDATES);
}

// The persisted cleanup list holds refs that this or another tab discarded.
// It is installation-local, never exported or imported, and only a hint: every
// deletion is still decided by referencedProfileAssetRefs. Do not replace it
// with a sweep of unreferenced asset keys. Another tab can hold an uploaded
// image in storage that no profile references yet, and asset values carry no
// timestamp to allow a grace period. Asset IDs are random UUIDs, not content
// hashes, so a discarded ref cannot equal another tab's fresh upload of the
// same image. Callers must hold the profile storage lock.
async function updateProfileAssetCleanupList(update) {
  const stored = await storageGet(PROFILE_ASSET_CLEANUP_KEY);
  const next = sanitizeProfileAssetCleanupList(update(sanitizeProfileAssetCleanupList(stored)));
  if (JSON.stringify(next) === JSON.stringify(stored ?? [])) return;
  if (next.length) await storageSet(PROFILE_ASSET_CLEANUP_KEY, next);
  else await storageRemove(PROFILE_ASSET_CLEANUP_KEY);
}

// Disposable maintenance: a failure is logged, never reported through
// reportStorageError, and never fails the action that discarded the asset.
function recordProfileAssetCleanupCandidates(refs) {
  return withProfileStorageLock(() => updateProfileAssetCleanupList(
    list => [...list.filter(ref => !refs.includes(ref)), ...refs]
  )).catch((error) => {
    console.warn("Unable to record uploaded images for later cleanup", error);
  });
}

function forgetProfileAssetCleanupCandidates(handledRefs) {
  // A ref held only by this page's pending Undo stays listed. If the page
  // closes before Undo, the next startup removes it. A restored ref is dropped
  // by a later pass, which finds it referenced.
  const undoRefs = pendingUndoAssetRefs();
  return updateProfileAssetCleanupList(
    list => list.filter(ref => undoRefs.includes(ref) || !handledRefs.includes(ref))
  );
}

// Runs once after startup. The list is read before taking the lock so an empty
// list costs no lock contention.
async function processPersistedProfileAssetCleanup() {
  const stored = sanitizeProfileAssetCleanupList(await storageGet(PROFILE_ASSET_CLEANUP_KEY));
  if (stored.length) await cleanupProfileAssets();
}

function schedulePersistedProfileAssetCleanup() {
  const run = () => {
    processPersistedProfileAssetCleanup().catch((error) => {
      console.warn("Unable to clean up unused uploaded images", error);
    });
  };
  if (globalThis.requestIdleCallback) requestIdleCallback(run, { timeout: 5_000 });
  else setTimeout(run, 1_000);
}

async function referencedProfileAssetRefs() {
  const rawIndex = await storageGet(PROFILES_INDEX_KEY);
  const index = normalizeProfilesIndex(rawIndex);
  if (!index.length || !profilesIndexIsComplete(rawIndex, index)) {
    throw new Error("Cannot clean uploaded assets while the profile index is incomplete.");
  }
  const records = await storageGetItems(index.map(entry => profileRecordKey(entry.id)));
  const refs = new Set(index.flatMap(entry => entry.assetRefs));
  const collect = profile => {
    if (isProfileAssetRef(profile.settings?.bgVal)) refs.add(profile.settings.bgVal);
    for (const tile of profile.tiles || []) {
      if (isProfileAssetRef(tile?.image)) refs.add(tile.image);
    }
  };
  for (const entry of index) {
    const profile = records[profileRecordKey(entry.id)];
    if (!profile || profile.id !== entry.id || !profile.settings || !Array.isArray(profile.tiles)) {
      throw new Error("Cannot clean uploaded assets while a profile record is incomplete.");
    }
    collect(profile);
  }
  // Storage is authoritative; live previews, staged views, and Undo may also
  // own an asset temporarily without a committed profile reference.
  collect({ settings: state.settings, tiles: state.tiles });
  if (state.activeProfile) collect(state.activeProfile);
  for (const ref of state.stagedProfileAssetRefs) refs.add(ref);
  for (const ref of pendingUndoAssetRefs()) refs.add(ref);
  return refs;
}

// Without candidates, processes the persisted cleanup list. Handled refs,
// whether deleted or found still referenced, leave the list in the same locked
// section. If the reference check throws, the list stays for a later load.
async function cleanupProfileAssets(candidateRefs = null) {
  return withProfileStorageLock(async () => {
    const refs = candidateRefs
      ?? sanitizeProfileAssetCleanupList(await storageGet(PROFILE_ASSET_CLEANUP_KEY));
    if (!refs.length) return;
    await removeUnreferencedProfileAssets(refs);
    await forgetProfileAssetCleanupCandidates(refs);
  });
}

async function removeUnreferencedProfileAssets(candidateRefs) {
  // Called under the writers' lock through deletion, so a restored committed
  // reference cannot appear between this check and removing its original.
  const referencedRefs = await referencedProfileAssetRefs();
  const confirmedRefs = selectUnreferencedAssetRefs(candidateRefs, referencedRefs);
  if (!confirmedRefs.length) return;
  const cache = await getProfileAssetCache();
  if (cache) {
    await Promise.allSettled(confirmedRefs.map((ref) => (
      cache.delete(profileAssetRequestUrl(profileAssetId(ref)))
    )));
  }
  // Current-page owners can change while the cache operation is pending.
  const removableRefs = selectUnreferencedAssetRefs(
    confirmedRefs, await referencedProfileAssetRefs()
  );
  if (!removableRefs.length) return;
  await storageRemoveItems(removableRefs.map((ref) => profileAssetStorageKey(profileAssetId(ref))));

  const derivativeKeys = [];
  for (const ref of removableRefs) {
    const sourceIdentity = `asset:${ref}`;
    const derivative = state.backgroundDerivatives[sourceIdentity];
    if (!derivative) continue;
    derivativeKeys.push(derivative.cacheKey);
    delete state.backgroundDerivatives[sourceIdentity];
  }
  if (derivativeKeys.length) {
    await deleteBackgroundResponses(derivativeKeys);
    scheduleBackgroundDerivativeSave();
  }

  for (const ref of removableRefs) {
    const objectUrl = state.profileAssetObjectUrls.get(ref);
    if (!objectUrl) continue;
    URL.revokeObjectURL(objectUrl);
    state.profileAssetObjectUrls.delete(ref);
  }
}

addEventListener("pagehide", (event) => {
  state.pageUnloading = true;
  if (event.persisted) return;
  clearTimeout(state.iconAtlasBuildTimer);
  clearTimeout(state.backgroundDerivativeResizeTimer);
  state.backgroundDerivativeGeneration += 1;
  state.backgroundDerivativeTask?.cancel();
  dismissShortcutUndoNotification({ immediate: true });
  stopAllIconWork();
  releaseProfileAssetObjectUrls();
  releaseAllIconObjectUrls();
});

addEventListener("pageshow", (event) => {
  if (!event.persisted) return;
  state.pageUnloading = false;
  renderBackground();
  renderTiles();
  renderSearchWidget();
  renderNotesWidget({ syncDraft: false, preserveDraft: true });
});

/**
 * Applies context-menu additions from the background worker. The new-tab page
 * is deliberately the only context that writes profile data, preventing a
 * background add from overwriting an in-progress page save.
 */
function processPendingAddRequests({ startup = false } = {}) {
  if (pendingAddProcessing) return pendingAddProcessing;
  pendingAddProcessing = drainPendingAddRequests({ startup }).finally(() => {
    pendingAddProcessing = null;
  });
  return pendingAddProcessing;
}

/**
 * Adds context-menu shortcuts queued while no Lia page was open before the
 * first render, so they join the atomic grid commit. The background worker
 * usually downloaded their favicons at click time; adopting those validated
 * bytes here lets the preload paint them in the same frame. Nothing here waits
 * on the network.
 */
async function applyStartupPendingAdds() {
  const previousImages = new Set(state.tiles.map((tile) => tile.image));
  try {
    await processPendingAddRequests({ startup: true });
  } catch (error) {
    // The post-render drain retries the queue and reports a lasting failure.
    console.warn("Unable to add queued shortcuts before the first render", error);
    return;
  }
  const addedIconUrls = new Set(state.tiles
    .map((tile) => tile.image)
    .filter((image) => isHttpUrl(image) && !previousImages.has(image)));
  await Promise.all([...addedIconUrls].map(adoptPrefetchedIcon));
}

/**
 * Moves an icon the background worker downloaded for a context-menu add into
 * the icon cache. The worker stores raw bytes in a separate staging cache, so
 * only the page validates, normalizes, and records icons as trusted.
 */
async function adoptPrefetchedIcon(url) {
  let objectUrl = "";
  try {
    const prefetchCache = await globalThis.caches?.open(ICON_PREFETCH_CACHE_NAME);
    const response = await prefetchCache?.match(url);
    if (!response) return;
    await prefetchCache.delete(url);
    if (!connectedFeaturesEnabled() || state.iconCache[url] || iconUrlIsBlocked(url)) return;
    // Keep the download time so the icon refreshes on its usual schedule.
    const fetchedAt = Number(response.headers.get(ICON_PREFETCHED_AT_HEADER));
    const downloadedBlob = await response.blob();
    if (!Number.isFinite(fetchedAt)
        || fetchedAt <= 0
        || !downloadedBlob.size
        || downloadedBlob.size > MAX_ICON_SOURCE_BYTES
        || !SUPPORTED_ICON_TYPES.has(downloadedBlob.type)) return;
    const prepared = await prepareDownloadedIcon(downloadedBlob);
    const { blob, contentType } = prepared;
    objectUrl = prepared.objectUrl;
    const responseCache = await getIconResponseCache();
    if (!responseCache || state.iconCache[url]) return;
    await responseCache.put(url, new Response(blob, {
      headers: {
        "content-type": contentType,
        [ICON_CACHE_BYTE_SIZE_HEADER]: String(blob.size)
      }
    }));
    state.iconCache[url] = {
      cachedAt: Math.min(fetchedAt, Date.now()),
      byteSize: blob.size,
      contentType,
      static: true,
      objectUrl
    };
    objectUrl = "";
    scheduleIconCacheSave();
  } catch (error) {
    // The tile keeps its monogram and the normal icon queue downloads again.
    console.warn("Unable to use a prefetched icon", error);
  } finally {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }
}

async function drainPendingAddRequests({ startup = false } = {}) {
  // Unlike a queued edit, the drain captures no profile data. Even after an
  // import replaces the store, read the durable requests and current routing
  // inside this same serialized slot; do not wait for another storage event.
  const drain = () => drainPendingAddRequestsUnlocked({ startup });
  return enqueueActiveProfileSave(drain, drain);
}

async function drainPendingAddRequestsUnlocked({ startup = false } = {}) {
  let conflictRetries = 0;
  while (true) {
    const rawRequests = await storageGet(PENDING_ADD_REQUESTS_KEY);
    const requests = Array.isArray(rawRequests) ? rawRequests : [];
    if (!requests.length) return;
    // A failed external refresh may leave the visible profile summaries stale.
    // Route against storage without committing a different profile view.
    const stored = await storageGetItems([PROFILES_INDEX_KEY, ACTIVE_PROFILE_KEY]);
    const profiles = normalizeProfilesIndex(stored[PROFILES_INDEX_KEY]);
    const activeProfileId = stored[ACTIVE_PROFILE_KEY];
    if (!profiles.some((profile) => profile.id === activeProfileId)) return;

    const acknowledgedIds = [];
    const addedShortcutIds = [];
    const refusedRequests = [];
    const changedProfiles = new Map();
    const loadedProfiles = new Map();
    const baselineProfiles = new Map();
    const unreadableProfileIds = new Set();
    const loadRoutedProfile = async (profileId) => {
      const known = changedProfiles.get(profileId) || loadedProfiles.get(profileId);
      if (known || !profileId || unreadableProfileIds.has(profileId)) return known || null;
      const rawProfile = await storageGet(profileRecordKey(profileId));
      const loaded = rawProfile ? sanitizeProfileRecord(rawProfile, profileId, profiles) : null;
      if (!loaded) {
        unreadableProfileIds.add(profileId);
        return null;
      }
      loadedProfiles.set(profileId, loaded);
      baselineProfiles.set(profileId, loaded);
      return loaded;
    };

    for (const request of requests) {
      if (!isPendingAddRequest(request)) continue;
      acknowledgedIds.push(request.id);

      const requestedProfileId = profiles.some((candidate) => candidate.id === request.profileId)
        ? request.profileId
        : activeProfileId;
      let profile = await loadRoutedProfile(requestedProfileId);
      // An unreadable record must not swallow a request that was already
      // acknowledged, so it goes to the stored active profile like a deleted one.
      if (!profile && requestedProfileId !== activeProfileId) {
        profile = await loadRoutedProfile(activeProfileId);
      }
      const url = canonicalShortcutUrl(request.url);
      const parsedUrl = parseUrl(url);
      if (!profile || !parsedUrl || !isSupportedShortcutUrl(url)) continue;

      // An acknowledgement can fail after the profile save. Avoid adding the
      // same queued request twice when it is retried.
      if (profile.tiles.some((tile) => tile.pendingAddRequestId === request.id)) continue;

      const requestTitle = [...request.title.trim()].slice(0, MAX_SHORTCUT_TITLE_LENGTH).join("")
        || titleFromUrl(parsedUrl);
      const tiles = Array.isArray(profile.tiles) ? profile.tiles.filter(isTile) : [];
      const profileSettings = sanitizeSettings(profile.settings);
      const profileSearchWidget = sanitizeSearchWidget(profile.searchWidget, profileSettings);
      const profileNotesWidget = sanitizeNotesWidget(profile.notesWidget, profileSettings);
      const position = findOpenPositionForProfile(
        tiles,
        profileSettings,
        profileSearchWidget,
        profileNotesWidget
      );
      if (!position) {
        refusedRequests.push({ id: request.id, title: requestTitle });
        continue;
      }

      const added = {
        ...createTileFromUrl(parsedUrl, position, url),
        title: requestTitle,
        pendingAddRequestId: request.id
      };
      addedShortcutIds.push(added.id);
      const nextTiles = [...tiles, added];
      const nextProfile = { ...profile, tiles: nextTiles };
      changedProfiles.set(profile.id, nextProfile);
      loadedProfiles.set(profile.id, nextProfile);
    }

    if (acknowledgedIds.length) {
      try {
        await saveProfileRecords([...changedProfiles.values()], {
          summaries: profiles, activeProfileId,
          baselineSummaries: profiles, baselineProfiles: [...baselineProfiles.values()]
        });
      } catch (error) {
        // The durable request is still unacknowledged. Retry once with fresh
        // routing and canonical records rather than waiting for another event.
        if (error?.name === "StorageConflictError" && conflictRetries++ < 1) continue;
        throw error;
      }
      conflictRetries = 0;
      // Before the first render too, so queued adds join it with their dots.
      markNewShortcuts(addedShortcutIds);
      const activeProfile = changedProfiles.get(state.activeProfileId);
      if (activeProfile && profileRecordMatchesCommitted(baselineProfiles.get(activeProfile.id), state.activeProfile, profiles)) {
        state.activeProfile = activeProfile;
        state.tiles = activeProfile.tiles;
        state.searchWidget = sanitizeSearchWidget(
          activeProfile.searchWidget,
          sanitizeSettings(activeProfile.settings)
        );
        state.notesWidget = sanitizeNotesWidget(
          activeProfile.notesWidget,
          sanitizeSettings(activeProfile.settings)
        );
        activateIconView(state.tiles);
        // Before the first render, init paints the updated view atomically.
        if (!startup) {
          updateGridLayout();
          renderSearchWidget();
          renderNotesWidget({ syncDraft: false, preserveDraft: true });
          renderTiles();
        }
      } else if (activeProfile && startup) {
        state.startupProfileRefreshNeeded = true;
      } else if (activeProfile) {
        storageChangeProcessing = storageChangeProcessing
          .then(() => processExternalStorageChanges({ [PROFILES_INDEX_KEY]: { newValue: true } }))
          .catch(reportStorageChangeError);
      }
      if (!startup) renderProfilesMenu();
      if (refusedRequests.length) await storePendingNotice(refusedRequests);
      // Acknowledging wakes the background worker, which can take a while, so
      // startup sends it without waiting. A request it misses stays queued; the
      // post-render drain finds its shortcut already present and acknowledges it.
      if (startup) {
        void acknowledgePendingAddRequests(acknowledgedIds);
        return;
      }
      const acknowledged = await acknowledgePendingAddRequests(acknowledgedIds);
      if (!acknowledged) return;
      continue;
    }

    // The worker only writes valid requests. Preserve an unexpected malformed
    // entry rather than deleting data the page cannot safely interpret.
    return;
  }
}

function isPendingAddRequest(request) {
  return request
    && typeof request.id === "string"
    && request.id.length <= MAX_STORED_ID_LENGTH
    && typeof request.title === "string"
    && request.title.length <= MAX_SHORTCUT_TITLE_LENGTH * 2
    && [...request.title].length <= MAX_SHORTCUT_TITLE_LENGTH
    && typeof request.url === "string"
    && request.url.length <= MAX_URL_LENGTH
    && ((typeof request.profileId === "string" && request.profileId.length <= MAX_STORED_ID_LENGTH)
      || request.profileId === null);
}

function findOpenPositionForProfile(tiles, settings, searchWidget, notesWidget) {
  const occupied = new Set(tiles.map((tile) => positionKey(tile.x, tile.y)));
  for (const key of searchCellKeys(searchWidget)) occupied.add(key);
  for (const key of notesCellKeys(notesWidget)) occupied.add(key);
  for (let y = 0; y < settings.rows; y += 1) {
    for (let x = 0; x < settings.columns; x += 1) {
      if (!occupied.has(positionKey(x, y))) return { x, y };
    }
  }
  return null;
}

async function acknowledgePendingAddRequests(ids) {
  if (!globalThis.chrome?.runtime?.sendMessage) return false;
  try {
    const response = await chrome.runtime.sendMessage({ type: "lia:ackPendingAddRequests", ids });
    return response?.ok === true;
  } catch {
    return false;
  }
}

async function saveTiles(tiles, { restoredAssets = [], retainIf = () => true } = {}) {
  if (!Array.isArray(tiles)) {
    throw new TypeError("A proposed shortcut list is required.");
  }

  const profileId = state.activeProfileId;
  const baseTiles = state.tiles;
  return enqueueActiveProfileSave(async () => {
    const profile = state.activeProfile;
    if (!profile || profile.id !== profileId || !retainIf()) return false;
    const nextTiles = rebaseTileChanges(baseTiles, tiles, profile.tiles);
    const occupied = new Set([...searchCellKeys(profile.searchWidget), ...notesCellKeys(profile.notesWidget)]);
    const bounds = sanitizeSettings(profile.settings);
    for (const tile of nextTiles) {
      const key = positionKey(tile.x, tile.y);
      if (!Number.isInteger(tile.x) || !Number.isInteger(tile.y)
          || tile.x < 0 || tile.y < 0 || tile.x >= bounds.columns || tile.y >= bounds.rows
          || occupied.has(key)) {
        throw namedError("StorageConflictError", "The grid changed before this shortcut edit could be saved. Try again.", "queued-layout");
      }
      occupied.add(key);
    }
    assertActiveProfileWithinStorageLimit({ tiles: nextTiles });
    const nextProfile = { ...profile, tiles: nextTiles };
    try {
      await saveProfileRecord(nextProfile, { restoredAssets, retainIf });
    } catch (error) {
      if (error?.name === "AbortError") return false;
      throw error;
    }
    state.activeProfile = nextProfile;
    state.tiles = nextTiles;
    activateIconView(state.tiles);
  });
}

function rebaseTileChanges(baseTiles, proposedTiles, currentTiles) {
  const baseById = new Map(baseTiles.map(tile => [tile.id, tile]));
  const proposedById = new Map(proposedTiles.map(tile => [tile.id, tile]));
  const currentById = new Map(currentTiles.map(tile => [tile.id, tile]));
  const result = [];
  for (const proposed of proposedTiles) {
    const base = baseById.get(proposed.id);
    const current = currentById.get(proposed.id);
    // A preceding deletion must not be undone by an unrelated queued edit.
    if (base && !current) continue;
    const merged = { ...(current || proposed) };
    if (base) {
      for (const key of new Set([...Object.keys(base), ...Object.keys(proposed)])) {
        if (!Object.prototype.hasOwnProperty.call(proposed, key)) delete merged[key];
        else if (proposed[key] !== base[key]) merged[key] = proposed[key];
      }
    }
    result.push(merged);
  }
  // Preserve additions committed since the caller prepared its snapshot.
  for (const current of currentTiles) {
    if (!baseById.has(current.id) && !proposedById.has(current.id)) result.push(current);
  }
  const retainedBaseIds = baseTiles.filter(tile => proposedById.has(tile.id)).map(tile => tile.id);
  const proposedBaseIds = proposedTiles.filter(tile => baseById.has(tile.id)).map(tile => tile.id);
  if (retainedBaseIds.every((id, index) => id === proposedBaseIds[index])) {
    const currentOrder = new Map(currentTiles.map((tile, index) => [tile.id, index]));
    result.sort((left, right) => (currentOrder.get(left.id) ?? Infinity) - (currentOrder.get(right.id) ?? Infinity));
  }
  return result;
}

function enqueueActiveProfileSave(save, onSuperseded = () => undefined) {
  const generation = state.profileStoreGeneration;
  const operation = Promise.all([activeProfileSaveOperation, profileSwitchStorageOperation])
    .then(() => state.profileStoreGeneration === generation ? save() : onSuperseded())
    .finally(() => {
      endStaleFadedShortcutUndo();
    });
  activeProfileSaveOperation = operation.catch((err) => { console.warn('Active profile save serialization failed:', err); });
  return operation;
}

function shouldShowEmptyProfileHint(settings, tiles, searchWidget, notesWidget, dismissed) {
  if (dismissed === true || tiles.length) return false;
  const { x, y } = defaultSearchPosition(settings);
  const row = y + 1;
  return ![
    { ...searchWidget, width: searchWidgetWidth(searchWidget), height: SEARCH_WIDGET_HEIGHT },
    { ...notesWidget, ...notesWidgetSize(notesWidget) }
  ].some(widget => widget.enabled && widget.y < row + 1 && widget.y + widget.height > row
    && widget.x < x + DEFAULT_SEARCH_WIDGET_WIDTH && widget.x + widget.width > x);
}

function renderEmptyProfileHint() {
  // A dragged widget reports the snapped drop target, so the tip yields to what
  // the preview will commit instead of disappearing on the first pointer pixel.
  const searchWidget = state.searchDragging?.dropTarget
    ? { ...state.searchWidget, ...state.searchDragging.dropTarget }
    : state.searchWidget;
  const notesWidget = state.notesDragging?.dropTarget
    ? { ...state.notesWidget, ...state.notesDragging.dropTarget }
    : state.notesWidget;
  // The tour's first step gives the same advice.
  emptyProfileHint.hidden = Boolean(tour) || !shouldShowEmptyProfileHint(
    state.settings, state.tiles, searchWidget, notesWidget, state.emptyProfileHintDismissed
  );
  const row = defaultSearchPosition(state.settings).y + 1;
  emptyProfileHint.style.top = `calc(${row} * (var(--cell) + var(--gap)) + var(--cell) / 2)`;
  if (emptyProfileHint.hidden && state.emptyProfileHintHovered) setEmptyProfileHintHovered(false);
}

function setEmptyProfileHintHovered(hovered) {
  state.emptyProfileHintHovered = hovered;
  addButton.classList.toggle("is-hint-highlighted", hovered);
  if (hovered && state.autoHideControlBar && !document.hidden) {
    controlBar.classList.add("is-revealed");
  } else if (!hovered) {
    scheduleControlBarHide();
  }
}

async function dismissEmptyProfileHint() {
  if (dismissEmptyProfileHintButton.disabled) return;
  dismissEmptyProfileHintButton.disabled = true;
  try {
    await storageSet(EMPTY_PROFILE_HINT_DISMISSED_KEY, true);
    state.emptyProfileHintDismissed = true;
    renderEmptyProfileHint();
  } catch (error) {
    reportStorageChangeError(error);
  } finally {
    dismissEmptyProfileHintButton.disabled = false;
  }
}

/**
 * Reconciles the grid by tile ID. Existing shortcuts retain their DOM nodes,
 * decoded images, focus state, and event delegation; only changed fields are
 * patched, new nodes are inserted, and missing nodes are removed.
 */
function renderTiles() {
  const activeIds = new Set(state.tiles.map((tile) => tile.id));
  // Within one profile, a shortcut that leaves the grid was deleted, here or
  // in another tab. Across a profile switch it only left the view.
  const deletedIds = [];
  const sameProfile = renderedTilesProfileId === state.activeProfileId;
  const hadGridFocus = shortcutList.contains(document.activeElement);
  // A new view starts at its first shortcut, unless focus was in the grid: then
  // it stays near the cell it was on.
  if (!sameProfile && !hadGridFocus) forgetGridTabStop();

  for (const [id, element] of tileElements) {
    if (activeIds.has(id)) continue;
    stopWatchingNewShortcut(id, element);
    clearTileRemoteIconUrl(element);
    element.remove();
    tileElements.delete(id);
    renderedTileStates.delete(id);
    if (sameProfile) deletedIds.push(id);
  }
  renderedTilesProfileId = state.activeProfileId;
  if (deletedIds.length) clearNewShortcuts(deletedIds);

  // Order existing nodes before renderTile moves them: moving a node in the
  // DOM cancels its CSS transition, so settle the moved nodes first. New nodes
  // are inserted by the final pass.
  flushMovedTileStyles(reconcileTileDomOrder());
  for (const tile of state.tiles) renderTile(tile);
  reconcileTileDomOrder();
  syncGridTabStop();
  // Focus on a shortcut that left the grid would drop to the page.
  if (hadGridFocus && !shortcutList.contains(document.activeElement)) {
    gridTabStopLink()?.focus({ preventScroll: true });
  }
  renderEmptyProfileHint();
  syncSelectionWithTiles();
  syncEditorWithBoard();
  syncBulkAdd();
  syncTour();
}

function compareTileReadingOrder(left, right) {
  return left.y - right.y || left.x - right.x || left.id.localeCompare(right.id);
}

function reconcileTileDomOrder() {
  let nextElement = shortcutList.firstElementChild;
  const moved = [];
  const focused = document.activeElement;
  for (const tile of [...state.tiles].sort(compareTileReadingOrder)) {
    const element = tileElements.get(tile.id);
    if (!element) continue;
    if (element !== nextElement) {
      shortcutList.insertBefore(element, nextElement);
      moved.push(element);
    }
    nextElement = element.nextElementSibling;
  }
  // Moving a node in the DOM drops its focus.
  if (moved.some((element) => element.contains(focused))) focused.focus({ preventScroll: true });
  return moved;
}

// Moving a node in the DOM discards its computed style, so a position change
// in the same task can skip the transform transition. Reading the moved
// nodes' current transform commits the move before new positions are written.
function flushMovedTileStyles(moved) {
  for (const element of moved) getComputedStyle(element).transform;
}

function tileChild(element, selector) {
  let refs = tileChildRefs.get(element);
  if (!refs) tileChildRefs.set(element, (refs = {}));
  return refs[selector] || (refs[selector] = element.querySelector(selector));
}

function clearTileRemoteIconUrl(element) {
  const icon = tileChild(element, ".icon-art");
  if (icon) clearRemoteIconUrl(icon);
}

function renderTile(tile, { forcePosition = false } = {}) {
  let element = tileElements.get(tile.id);
  if (!element || element.parentElement !== shortcutList) {
    if (element) clearTileRemoteIconUrl(element);
    element = template.content.firstElementChild.cloneNode(true);
    element.dataset.id = tile.id;
    tileElements.set(tile.id, element);
    renderedTileStates.delete(tile.id);
  }

  const previous = renderedTileStates.get(tile.id);
  const link = tileChild(element, ".tile-link");

  if (!previous || previous.url !== tile.url) link.href = normalizeUrl(tile.url);
  if (!previous || previous.title !== tile.title) {
    link.title = tile.title;
    tileChild(element, ".tile-title").textContent = tile.title;
    tileChild(element, ".tile-edit").setAttribute("aria-label", `Shortcut details for ${tile.title}`);
  }
  if (!previous || previous.title !== tile.title || previous.url !== tile.url
      || previous.monogramColor !== tile.monogramColor || previous.monogramText !== tile.monogramText
      || previous.monogramFill !== tile.monogramFill) {
    setFallbackIconIdentity(tileChild(element, ".icon-art"), tile.title, normalizeUrl(tile.url), tile);
  }
  if (!previous || previous.image !== tile.image || previous.iconMode !== tile.iconMode) {
    const icon = tileChild(element, ".icon-art");
    if (tile.image && tile.iconMode !== "monogram") applyIconToElement(icon, tile.image);
    else applyFallbackIcon(icon);
  }

  const { cell, gap } = gridMetrics();
  const pixelX = tile.x * (cell + gap);
  const pixelY = tile.y * (cell + gap);
  if (forcePosition || !previous || previous.pixelX !== pixelX || previous.pixelY !== pixelY) {
    positionTilePixels(element, pixelX, pixelY);
  }

  syncNewShortcutMark(element, tile.id);

  renderedTileStates.set(tile.id, {
    title: tile.title,
    url: tile.url,
    image: tile.image,
    iconMode: tile.iconMode,
    monogramColor: tile.monogramColor,
    monogramText: tile.monogramText,
    monogramFill: tile.monogramFill,
    pixelX,
    pixelY
  });
  return element;
}

function renderChangedTiles(tiles) {
  // Order existing nodes before renderTile changes their positions, because
  // moving a node in the DOM cancels its running transform transition.
  flushMovedTileStyles(reconcileTileDomOrder());
  for (const tile of tiles) {
    const committedTile = findTile(tile.id);
    if (!committedTile) continue;
    const element = renderTile(committedTile);
    if (element.parentElement !== shortcutList) shortcutList.append(element);
  }
  reconcileTileDomOrder();
  syncGridTabStop();
  renderEmptyProfileHint();
  syncSelectionWithTiles();
  syncTour();
}

function removeRenderedTile(id) {
  const element = tileElements.get(id);
  if (element) {
    stopWatchingNewShortcut(id, element);
    clearTileRemoteIconUrl(element);
    element.remove();
  }
  tileElements.delete(id);
  renderedTileStates.delete(id);
  // Only deletions remove a single tile. Undo must not bring the mark back.
  clearNewShortcuts([id]);
  syncGridTabStop();
  renderEmptyProfileHint();
  syncSelectionWithTiles();
  syncTour();
}

// ── New shortcut marks ────────────────────────────────────────────────────
//
// A shortcut added by the user shows a dot before its label until it is seen.
// The unseen IDs live in one installation-local key, apart from profile
// records, so marking and clearing never trigger a cross-tab profile refresh.
// The mark is cosmetic: its storage failures are logged, never reported.

const NEW_SHORTCUT_SEEN_MS = 1000;
const UNSEEN_SHORTCUTS_RETRY_MS = 1000;
// The share of a shortcut's cell that must be on screen to count as seen.
const NEW_SHORTCUT_VISIBLE_RATIO = 0.5;

// IDs that show the dot in this page. A seen shortcut leaves storage but keeps
// its dot here until the user switches profiles or the page unloads.
const newShortcutIds = new Set();
// IDs this page cleared at once or saw deleted. A storage notification never
// marks them again.
const clearedNewShortcutIds = new Set();
// IDs that are seen but still show their dot here: this page counted them as
// seen, or another tab took them out of storage.
const seenNewShortcutIds = new Set();
// The stored list as this page last read, wrote, or heard of it.
let storedUnseenShortcutIds = new Set();
// Marks and clears not yet written, by ID, in the order they happened.
const pendingUnseenShortcutChanges = new Map();
let unseenShortcutWrite = Promise.resolve();
let unseenShortcutWriteScheduled = false;
const newShortcutSeenTimers = new Map();
const visibleNewShortcutIds = new Set();
let newShortcutObserver = null;
let renderedTilesProfileId = null;

function loadUnseenShortcuts(raw) {
  const ids = sanitizeUnseenShortcutIds(raw);
  storedUnseenShortcutIds = new Set(ids);
  for (const id of ids) newShortcutIds.add(id);
}

// Runs after an add commits, never before, so a failed add shows no dot. The
// storage write happens later and nothing waits for it.
function markNewShortcuts(ids) {
  for (const id of ids) {
    newShortcutIds.add(id);
    queueUnseenShortcutChange(id, "add");
    const element = tileElements.get(id);
    if (element) syncNewShortcutMark(element, id);
  }
}

// Dragging, opening, editing, or selecting a shortcut counts as seeing it at
// once: its dot goes and its ID leaves storage. Deletions come here too. The
// same acts clear a moved mark. Callers may pass an iterator, which can be read
// only once, so it is copied first.
function clearNewShortcuts(ids) {
  ids = [...ids];
  clearMovedShortcuts(ids);
  for (const id of ids) {
    const shown = newShortcutIds.delete(id);
    seenNewShortcutIds.delete(id);
    if (!shown && !storedUnseenShortcutIds.has(id) && !pendingUnseenShortcutChanges.has(id)) continue;
    clearedNewShortcutIds.add(id);
    cancelNewShortcutSeenTimer(id);
    visibleNewShortcutIds.delete(id);
    const element = tileElements.get(id);
    if (element) {
      newShortcutObserver?.unobserve(element);
      syncNewShortcutMark(element, id);
    }
    // Queue the removal even when this page's copy of the list lacks the ID:
    // the mark's own write may still be in flight. Removing an ID that is not
    // stored writes nothing.
    queueUnseenShortcutChange(id, "remove");
  }
}

// A configuration import keeps its shortcuts' IDs. None of them is new or
// moved.
function clearAllNewShortcuts() {
  clearNewShortcuts([...newShortcutIds, ...storedUnseenShortcutIds, ...movedShortcutMarks]);
}

// A completed profile switch clears what a reload would: every moved mark, and
// every new mark already seen. New marks not seen yet stay.
function clearSeenShortcutMarks() {
  clearNewShortcuts(seenNewShortcutIds);
  clearMovedShortcuts([...movedShortcutMarks]);
}

// The dot appears and goes without animation.
function syncNewShortcutMark(element, id) {
  const marked = newShortcutIds.has(id);
  if (element.classList.contains("is-new") !== marked) {
    element.classList.toggle("is-new", marked);
    syncTileDescription(element);
  }
  syncMovedShortcutMark(element, id);
  if (marked && !seenNewShortcutIds.has(id)) observeNewShortcut(element);
}

function observeNewShortcut(element) {
  if (!globalThis.IntersectionObserver) return;
  newShortcutObserver ||= new IntersectionObserver(handleNewShortcutIntersections, {
    threshold: [NEW_SHORTCUT_VISIBLE_RATIO]
  });
  // Observing a target twice is a no-op.
  newShortcutObserver.observe(element);
}

function stopWatchingNewShortcut(id, element) {
  newShortcutObserver?.unobserve(element);
  visibleNewShortcutIds.delete(id);
  cancelNewShortcutSeenTimer(id);
}

function handleNewShortcutIntersections(entries) {
  for (const entry of entries) {
    const id = entry.target.dataset.id;
    // Rounding can report an exact half as slightly less.
    if (entry.isIntersecting && entry.intersectionRatio >= NEW_SHORTCUT_VISIBLE_RATIO - 0.001
        && tileElements.get(id) === entry.target) {
      visibleNewShortcutIds.add(id);
    } else {
      visibleNewShortcutIds.delete(id);
    }
  }
  updateNewShortcutSeenTimers();
}

// The second counts only while the tab is visible and the shortcut stays at
// least half on screen; leaving either restarts it.
function updateNewShortcutSeenTimers() {
  const counting = document.visibilityState === "visible";
  for (const id of newShortcutSeenTimers.keys()) {
    if (!counting || !visibleNewShortcutIds.has(id)) cancelNewShortcutSeenTimer(id);
  }
  if (!counting) return;
  for (const id of visibleNewShortcutIds) {
    if (newShortcutSeenTimers.has(id) || seenNewShortcutIds.has(id) || !newShortcutIds.has(id)) continue;
    newShortcutSeenTimers.set(id, setTimeout(() => {
      newShortcutSeenTimers.delete(id);
      markNewShortcutSeen(id);
    }, NEW_SHORTCUT_SEEN_MS));
  }
}

function cancelNewShortcutSeenTimer(id) {
  clearTimeout(newShortcutSeenTimers.get(id));
  newShortcutSeenTimers.delete(id);
}

// Seen: the ID leaves storage, so tabs opened later show no dot, but this
// page keeps its dot.
function markNewShortcutSeen(id) {
  seenNewShortcutIds.add(id);
  visibleNewShortcutIds.delete(id);
  const element = tileElements.get(id);
  if (element) newShortcutObserver?.unobserve(element);
  queueUnseenShortcutChange(id, "remove");
}

// Another tab's write adds its IDs here. An ID it removed counts as seen: a
// shortcut on this page keeps its dot until it is touched, the user switches
// profiles, or the page reloads. One in another profile loses it now.
function handleUnseenShortcutsStorageChange(change) {
  const stored = sanitizeUnseenShortcutIds(change.newValue);
  storedUnseenShortcutIds = new Set(stored);
  for (const id of addedUnseenShortcutIds(change.oldValue, stored)) {
    if (clearedNewShortcutIds.has(id) || newShortcutIds.has(id)) continue;
    newShortcutIds.add(id);
    const element = tileElements.get(id);
    if (element) syncNewShortcutMark(element, id);
  }
  for (const id of sanitizeUnseenShortcutIds(change.oldValue)) {
    if (storedUnseenShortcutIds.has(id) || !newShortcutIds.has(id)
        || pendingUnseenShortcutChanges.get(id) === "add") continue;
    if (tileElements.has(id)) seenNewShortcutIds.add(id);
    else newShortcutIds.delete(id);
  }
}

// The list was read before this page began listening for changes. Read it
// again once it listens, so marks another tab made in between still show.
async function refreshUnseenShortcuts() {
  try {
    const raw = await storageGet(UNSEEN_SHORTCUTS_KEY);
    handleUnseenShortcutsStorageChange({ oldValue: [...storedUnseenShortcutIds], newValue: raw });
  } catch (error) {
    console.warn("Unable to read new shortcut marks", error);
  }
}

function queueUnseenShortcutChange(id, kind) {
  pendingUnseenShortcutChanges.delete(id);
  pendingUnseenShortcutChanges.set(id, kind);
  if (unseenShortcutWriteScheduled) return;
  unseenShortcutWriteScheduled = true;
  unseenShortcutWrite = unseenShortcutWrite.then(writeUnseenShortcutChanges);
}

// Each write rereads the list and applies only this page's changes, so tabs
// merge rather than replace each other's marks. A lock of its own keeps two
// tabs' read-modify-write cycles from interleaving without ever waiting on a
// profile write.
async function writeUnseenShortcutChanges(retry = false) {
  unseenShortcutWriteScheduled = false;
  const changes = [...pendingUnseenShortcutChanges];
  pendingUnseenShortcutChanges.clear();
  if (!changes.length) return;
  try {
    await withUnseenShortcutsLock(async () => {
      const stored = sanitizeUnseenShortcutIds(await storageGet(UNSEEN_SHORTCUTS_KEY));
      const next = applyUnseenShortcutChanges(stored, changes);
      if (!sameUnseenShortcutIds(stored, next)) await storageSet(UNSEEN_SHORTCUTS_KEY, next);
      storedUnseenShortcutIds = new Set(next);
    });
  } catch (error) {
    if (!retry) {
      // Put the batch back ahead of anything newer for the same IDs, and try
      // once more after a pause.
      const newer = [...pendingUnseenShortcutChanges];
      pendingUnseenShortcutChanges.clear();
      for (const [id, kind] of [...changes, ...newer]) {
        pendingUnseenShortcutChanges.delete(id);
        pendingUnseenShortcutChanges.set(id, kind);
      }
      unseenShortcutWriteScheduled = true;
      await new Promise((resolve) => setTimeout(resolve, UNSEEN_SHORTCUTS_RETRY_MS));
      return writeUnseenShortcutChanges(true);
    }
    // Deliberately not reportStorageError: a lost mark must never raise the
    // storage message or hide a real profile save failure.
    console.warn("Unable to update new shortcut marks", error);
  }
}

function withUnseenShortcutsLock(operation) {
  if (!globalThis.chrome?.storage?.local || !globalThis.navigator?.locks) return operation();
  return navigator.locks.request("lia-unseen-shortcuts", operation);
}

// ── Moved shortcut marks ──────────────────────────────────────────────────
//
// A shortcut that Lia moved to make room for something else shows an amber dot
// before its label, in this page only, until the user touches it the same ways
// that clear a new mark, a profile switch completes, or the page unloads.
// Nothing is stored, so reloads and other tabs never show it. A new mark
// outranks it on the same shortcut.

const movedShortcutMarks = new Set();

// Runs after the move commits. Returns the IDs this call marked, so Undo can
// take back only those and leave marks from earlier moves.
function markMovedShortcuts(ids) {
  const marked = [];
  for (const id of ids) {
    if (movedShortcutMarks.has(id)) continue;
    movedShortcutMarks.add(id);
    marked.push(id);
    const element = tileElements.get(id);
    if (element) syncMovedShortcutMark(element, id);
  }
  return marked;
}

function clearMovedShortcuts(ids) {
  for (const id of ids) {
    if (!movedShortcutMarks.delete(id)) continue;
    const element = tileElements.get(id);
    if (element) syncMovedShortcutMark(element, id);
  }
}

function syncMovedShortcutMark(element, id) {
  const marked = movedShortcutMarks.has(id) && !newShortcutIds.has(id);
  if (element.classList.contains("is-moved") !== marked) {
    element.classList.toggle("is-moved", marked);
    syncTileDescription(element);
  }
}

function updateTilePosition(tile, element) {
  const { cell, gap } = gridMetrics();
  const pixelX = tile.x * (cell + gap);
  const pixelY = tile.y * (cell + gap);
  const previous = renderedTileStates.get(tile.id);
  if (!previous || previous.pixelX !== pixelX || previous.pixelY !== pixelY) {
    positionTilePixels(element, pixelX, pixelY);
  }
  if (previous) {
    previous.pixelX = pixelX;
    previous.pixelY = pixelY;
  }
}

function repositionTiles() {
  // Resizing changes the cell size, not logical positions or reading order, so
  // the reconcile below cannot move a node and cancel these position changes.
  for (const tile of state.tiles) {
    const element = tileElements.get(tile.id);
    if (element) {
      updateTilePosition(tile, element);
    } else {
      renderTile(tile);
    }
  }
  reconcileTileDomOrder();
}

function applySearchWidgetSize(widget) {
  searchWidgetElement.style.setProperty("--search-span", String(widget.width));
}

function applyNotesWidgetSize(widget) {
  notesWidgetElement.style.setProperty("--notes-columns", String(widget.width));
  notesWidgetElement.style.setProperty("--notes-rows", String(widget.height));
}

let searchPlaceholderMeasure = null;

// Narrow bars show only the provider name when "Search with …" would clip.
// The mode switch already says whether the bar searches or chats. A name that
// still clips is marked so CSS can fade its end like overflowing typed text,
// because a placeholder never scrolls and so never drives the scroll fade.
// Refits the placeholder after the bar's width changes, including the size
// preview behind the Search settings dialog.
function updateSearchPlaceholder() {
  const { placeholderLabel: label, placeholderProvider: providerName } = searchInput.dataset;
  if (!label) return;
  const { text, clipped } = fittingSearchPlaceholder(label, providerName);
  searchInput.placeholder = text;
  searchInput.toggleAttribute("data-placeholder-clipped", clipped);
}

function fittingSearchPlaceholder(label, providerName) {
  const style = getComputedStyle(searchInput);
  const available = searchInput.clientWidth
    - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
    - (parseFloat(style.getPropertyValue("--search-clear-size")) || 0)
    - (parseFloat(style.getPropertyValue("--search-clear-gap")) || 0);
  if (!(available > 0)) return { text: label, clipped: false };
  searchPlaceholderMeasure ||= document.createElement("canvas").getContext("2d");
  if (!searchPlaceholderMeasure) return { text: label, clipped: false };
  searchPlaceholderMeasure.font = style.font;
  const fits = (text) => searchPlaceholderMeasure.measureText(text).width <= available;
  if (fits(label)) return { text: label, clipped: false };
  return { text: providerName, clipped: !fits(providerName) };
}

function positionSearchWidgetPixels(element, pixelX, pixelY) {
  element.style.setProperty("--search-x", `${pixelX}px`);
  element.style.setProperty("--search-y", `${pixelY}px`);
}

function populateSearchProviderOptions() {
  customSearchNameInput.maxLength = MAX_CUSTOM_PROVIDER_NAME_LENGTH;
  customChatbotNameInput.maxLength = MAX_CUSTOM_PROVIDER_NAME_LENGTH;
  const engineFragment = document.createDocumentFragment();
  for (const engine of SEARCH_ENGINES) {
    const option = document.createElement("option");
    option.value = engine.id;
    option.textContent = engine.name;
    engineFragment.append(option);
  }
  const customEngineOption = document.createElement("option");
  customEngineOption.value = CUSTOM_PROVIDER_ID;
  customEngineOption.textContent = "Custom search engine…";
  engineFragment.append(customEngineOption);
  searchEngineSelect.replaceChildren(engineFragment);

  const chatbotFragment = document.createDocumentFragment();
  for (const provider of CHATBOTS) {
    const option = document.createElement("option");
    option.value = provider.id;
    option.textContent = provider.name;
    chatbotFragment.append(option);
  }
  const customChatbotOption = document.createElement("option");
  customChatbotOption.value = CUSTOM_PROVIDER_ID;
  customChatbotOption.textContent = "Custom chatbot…";
  chatbotFragment.append(customChatbotOption);
  chatbotSelect.replaceChildren(chatbotFragment);
}

function customProviderInputs(kind) {
  return kind === "search"
    ? {
        fields: customSearchFields,
        nameInput: customSearchNameInput,
        select: searchEngineSelect,
        urlInput: customSearchUrlInput
      }
    : {
        fields: customChatbotFields,
        nameInput: customChatbotNameInput,
        select: chatbotSelect,
        urlInput: customChatbotUrlInput
      };
}

function updateCustomProviderFields() {
  for (const kind of ["search", "chatbot"]) {
    const { fields, nameInput, select, urlInput } = customProviderInputs(kind);
    const active = select.value === CUSTOM_PROVIDER_ID;
    fields.hidden = !active;
    nameInput.disabled = !active;
    urlInput.disabled = !active;
    if (!active) clearFieldError(urlInput);
  }
}

function initializeCustomProviderInputs(kind, name, url) {
  const { nameInput, urlInput } = customProviderInputs(kind);
  nameInput.value = name || "";
  urlInput.value = url || "";
  const derivedName = customProviderNameFromUrl(url);
  nameInput.dataset.customized = String(Boolean(name && name !== derivedName));
}

function handleCustomProviderNameInput(event) {
  event.currentTarget.dataset.customized = String(Boolean(event.currentTarget.value.trim()));
}

function handleCustomProviderUrlInput(event) {
  const kind = event.currentTarget === customSearchUrlInput ? "search" : "chatbot";
  const { nameInput, urlInput } = customProviderInputs(kind);
  if (nameInput.dataset.customized === "true") return;
  nameInput.value = customProviderNameFromUrl(urlInput.value);
}

function validateCustomProviderInput(kind) {
  const { nameInput, select, urlInput } = customProviderInputs(kind);
  if (select.value !== CUSTOM_PROVIDER_ID) return true;
  const error = customProviderUrlError(urlInput.value);
  if (error) {
    setFieldError(urlInput, error);
    urlInput.focus();
    return false;
  }
  if (!nameInput.value.trim()) {
    nameInput.value = customProviderNameFromUrl(urlInput.value);
  }
  return true;
}

function renderSearchWidget() {
  renderEmptyProfileHint();
  const widget = state.searchWidget;
  closeSearchProviderMenu();
  searchWidgetElement.hidden = !widget.enabled;
  showSearchWidgetToggle.checked = widget.enabled;
  const chatMode = widget.mode === "chat";
  const search = searchProvider(widget);
  const chat = chatbotProvider(widget);
  searchModeButton.setAttribute("aria-pressed", String(!chatMode));
  chatModeButton.setAttribute("aria-pressed", String(chatMode));
  searchForm.setAttribute("aria-busy", String(state.searchSelectionSaving));
  updateSearchModeButtonLabels(search, chat);
  if (!widget.enabled) {
    reapplyWidgetPreviews();
    return;
  }

  const { cell, gap } = gridMetrics();
  applySearchWidgetSize(widget);
  positionSearchWidgetPixels(
    searchWidgetElement,
    widget.x * (cell + gap),
    widget.y * (cell + gap)
  );
  const provider = chatMode ? chat : search;
  const action = chatMode ? "Chat" : "Search";
  // The browser never tells Lia which engine it uses, so Browser default
  // reads as a plain web search.
  const browserSearch = usesBrowserSearch(widget);
  const label = browserSearch ? "Search the web" : `${action} with ${provider.name}`;
  const accessibleLabel = `${action} with ${searchProviderPhrase(provider)}`;
  searchInput.dataset.placeholderLabel = label;
  searchInput.dataset.placeholderProvider = browserSearch ? "Search" : provider.name;
  updateSearchPlaceholder();
  searchInput.setAttribute("aria-label", accessibleLabel);
  searchSubmitButton.setAttribute("aria-label", accessibleLabel);
  searchSubmitButton.title = label;
  reapplyWidgetPreviews();
  syncTour();
}

function searchProviderPhrase(provider) {
  return provider.id === BROWSER_SEARCH_ENGINE ? "your browser's search engine" : provider.name;
}

function updateSearchModeButtonLabels(search, chat) {
  if (!search) search = searchProvider(state.searchWidget);
  if (!chat) chat = chatbotProvider(state.searchWidget);
  const searchActive = state.searchWidget.mode === "search";
  const chatActive = state.searchWidget.mode === "chat";
  searchModeButton.setAttribute("aria-haspopup", searchActive ? "menu" : "false");
  chatModeButton.setAttribute("aria-haspopup", chatActive ? "menu" : "false");
  searchModeButton.setAttribute(
    "aria-label",
    searchActive
      ? `Search with ${searchProviderPhrase(search)}; choose search provider`
      : "Search the web"
  );
  searchModeButton.title = searchActive
    ? `Search with ${searchProviderPhrase(search)}. Click to change provider.`
    : "Search the web";
  chatModeButton.setAttribute(
    "aria-label",
    chatActive ? `Chat with ${chat.name}; choose chatbot provider` : "Chat with AI"
  );
  chatModeButton.title = chatActive
    ? `Chat with ${chat.name}. Click to change provider.`
    : "Chat with AI";
  searchModeButton.setAttribute("aria-expanded", String(
    !searchProviderMenu.hidden && searchProviderMenu.dataset.mode === "search"
  ));
  chatModeButton.setAttribute("aria-expanded", String(
    !searchProviderMenu.hidden && searchProviderMenu.dataset.mode === "chat"
  ));
}

function searchProviderOptions(mode) {
  const widget = state.searchWidget;
  const providers = (mode === "chat" ? CHATBOTS : SEARCH_ENGINES).map(({ id, name }) => ({
    id,
    name
  }));
  const customName = mode === "chat" ? widget.customChatbotName : widget.customSearchName;
  const customUrl = mode === "chat" ? widget.customChatbotUrl : widget.customSearchUrl;
  if (!customProviderUrlError(customUrl)) {
    providers.push({
      id: CUSTOM_PROVIDER_ID,
      name: customName || customProviderNameFromUrl(customUrl)
    });
  }
  return providers;
}

function renderSearchProviderMenu(mode) {
  const selectedId = mode === "chat" ? state.searchWidget.chatbot : state.searchWidget.engine;
  const fragment = document.createDocumentFragment();
  for (const provider of searchProviderOptions(mode)) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "search-provider-option";
    button.dataset.providerId = provider.id;
    button.setAttribute("role", "menuitemradio");
    button.setAttribute("aria-checked", String(provider.id === selectedId));

    const check = document.createElement("span");
    check.className = "search-provider-option-check";
    check.setAttribute("aria-hidden", "true");
    check.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`;
    const name = document.createElement("span");
    name.className = "search-provider-option-name";
    name.textContent = provider.name;
    button.append(check, name);
    fragment.append(button);
  }
  searchProviderMenu.dataset.mode = mode;
  searchProviderMenu.setAttribute(
    "aria-label",
    mode === "chat" ? "Chatbot providers" : "Search providers"
  );
  searchProviderMenu.replaceChildren(fragment);
}

function positionSearchProviderMenu() {
  if (searchProviderMenu.hidden) return;
  // Line up with the whole Search/Chat switch rather than the pressed button,
  // so the menu opens in the same place in both modes, and clear the whole bar,
  // which is taller than the switch.
  const switchRect = searchModeSwitch.getBoundingClientRect();
  const barRect = searchForm.getBoundingClientRect();
  const menuRect = searchProviderMenu.getBoundingClientRect();
  const margin = 12;
  const gap = 6;
  const left = Math.min(
    window.innerWidth - menuRect.width - margin,
    Math.max(margin, switchRect.left)
  );
  const below = barRect.bottom + gap;
  const top = below + menuRect.height <= window.innerHeight - margin
    ? below
    : Math.max(margin, barRect.top - menuRect.height - gap);
  searchProviderMenu.style.left = `${left}px`;
  searchProviderMenu.style.top = `${top}px`;
}

function openSearchProviderMenu(mode) {
  if (state.searchSelectionSaving || mode !== state.searchWidget.mode) return;
  renderSearchProviderMenu(mode);
  searchProviderMenu.hidden = false;
  updateSearchModeButtonLabels();
  positionSearchProviderMenu();
  const selected = searchProviderMenu.querySelector('[aria-checked="true"]');
  (selected || searchProviderMenu.querySelector("button"))?.focus({ preventScroll: true });
}

function closeSearchProviderMenu({ restoreFocus = false } = {}) {
  if (searchProviderMenu.hidden) return;
  const mode = searchProviderMenu.dataset.mode;
  searchProviderMenu.hidden = true;
  updateSearchModeButtonLabels();
  if (restoreFocus) {
    const trigger = mode === "chat" ? chatModeButton : searchModeButton;
    trigger.focus({ preventScroll: true });
  }
}

function handleSearchProviderMenuKeydown(event) {
  const options = [...searchProviderMenu.querySelectorAll(".search-provider-option")];
  if (!options.length) return;
  if (event.key === "Escape") {
    event.preventDefault();
    closeSearchProviderMenu({ restoreFocus: true });
    return;
  }
  if (event.key === "Tab") {
    closeSearchProviderMenu();
    return;
  }
  const currentIndex = options.indexOf(document.activeElement);
  let nextIndex;
  if (event.key === "ArrowDown") nextIndex = (currentIndex + 1) % options.length;
  else if (event.key === "ArrowUp") nextIndex = (currentIndex - 1 + options.length) % options.length;
  else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = options.length - 1;
  else return;
  event.preventDefault();
  options[nextIndex].focus({ preventScroll: true });
}

async function persistSearchLayout(prepare) {
  const profileId = state.activeProfileId;
  return enqueueActiveProfileSave(async () => {
    const profile = state.activeProfile;
    if (!profile || profile.id !== profileId) return false;
    const candidate = typeof prepare === "function" ? prepare(profile) : prepare;
    if (!candidate) return false;
    const nextProfile = prepareWidgetLayoutRecord(profile, {
      tiles: candidate.tiles, searchWidget: candidate.searchWidget
    });
    const { tiles, searchWidget } = nextProfile;
    assertActiveProfileWithinStorageLimit({ tiles, searchWidget });
    await saveProfileRecord(nextProfile);
    state.activeProfile = nextProfile;
    state.tiles = tiles;
    state.searchWidget = searchWidget;
    return true;
  });
}

// A candidate with `columns` and `rows` also sets the grid size, which only
// grid-resize Undo does. Live appearance previews in state.settings survive.
async function persistWidgetLayout(prepare, { retainIf = () => true } = {}) {
  const profileId = state.activeProfileId;
  return enqueueActiveProfileSave(async () => {
    const profile = state.activeProfile;
    if (!profile || profile.id !== profileId || !retainIf()) return false;
    const candidate = typeof prepare === "function" ? prepare(profile) : prepare;
    if (!candidate) return false;
    const gridSize = candidate.columns
      ? { columns: candidate.columns, rows: candidate.rows }
      : null;
    const base = gridSize ? { ...profile, settings: { ...profile.settings, ...gridSize } } : profile;
    const nextProfile = prepareWidgetLayoutRecord(base, candidate);
    const { settings, tiles, searchWidget, notesWidget } = nextProfile;
    assertActiveProfileWithinStorageLimit({ settings, tiles, searchWidget, notesWidget });
    // `retainIf` is checked again under the storage lock, just before the
    // write. A write that has started finishes, and the view follows it.
    try {
      await saveProfileRecord(nextProfile, { retainIf });
    } catch (error) {
      if (error?.name === "AbortError") return false;
      throw error;
    }
    state.activeProfile = nextProfile;
    if (gridSize) state.settings = { ...state.settings, ...gridSize };
    state.tiles = tiles;
    state.searchWidget = searchWidget;
    state.notesWidget = notesWidget;
    return true;
  });
}

function prepareWidgetLayoutRecord(profile, candidate) {
  const bounds = sanitizeSettings(profile.settings);
  const tiles = candidate.tiles || profile.tiles;
  const rawSearch = { ...profile.searchWidget, ...candidate.searchWidget };
  // Layout and color edits must not restore text captured before an autosave.
  const rawNotes = { ...profile.notesWidget, ...candidate.notesWidget, text: profile.notesWidget.text };
  const searchWidget = sanitizeSearchWidget(rawSearch, bounds);
  const notesWidget = sanitizeNotesWidget(rawNotes, bounds);
  const invalid = () => namedError("StorageConflictError", "The grid changed before this widget edit could be saved. Try again.", "queued-layout");
  const occupied = new Set();
  for (const [raw, widget, width, height] of [
    [rawSearch, searchWidget, searchWidget.width, SEARCH_WIDGET_HEIGHT],
    [rawNotes, notesWidget, notesWidget.width, notesWidget.height]
  ]) {
    if (!widget.enabled) continue;
    if (!Number.isInteger(raw.x) || !Number.isInteger(raw.y)
        || raw.x !== widget.x || raw.y !== widget.y
        || raw.width !== widget.width || (raw === rawNotes && raw.height !== widget.height)
        || widget.x + width > bounds.columns || widget.y + height > bounds.rows) throw invalid();
    for (let y = widget.y; y < widget.y + height; y++) {
      for (let x = widget.x; x < widget.x + width; x++) {
        const key = positionKey(x, y);
        if (occupied.has(key)) throw invalid();
        occupied.add(key);
      }
    }
  }
  for (const tile of tiles) {
    const key = positionKey(tile.x, tile.y);
    if (!Number.isInteger(tile.x) || !Number.isInteger(tile.y)
        || tile.x < 0 || tile.y < 0 || tile.x >= bounds.columns || tile.y >= bounds.rows
        || occupied.has(key)) throw invalid();
    occupied.add(key);
  }
  return { ...profile, tiles, searchWidget, notesWidget };
}

function widgetUnavailableMessage(name, area, movePeerAdvice, blocker, canGrow = true) {
  const need = `${name} needs a free ${area} area.`;
  if (blocker === "peer") return `${need} ${movePeerAdvice}${canGrow ? ", or increase the grid size" : ""}.`;
  if (blocker === "size") return `${need} Increase the grid size.`;
  return `${need} ${canGrow ? "Increase the grid size or delete shortcuts" : "Delete shortcuts to make room"}.`;
}

// Says under a Widgets menu switch why it turned back off, or clears both
// messages. The menu grows downward, so the switches stay under the pointer,
// unless it would cover a bottom bar or leave the window.
function showWidgetUnavailable(toggle = null, message = "") {
  for (const each of [showSearchWidgetToggle, showNotesWidgetToggle]) {
    fieldErrorOf(each).textContent = each === toggle ? message : "";
  }
  if (widgetsMenu.hidden) return;
  if (state.controlBarPosition === "bottom"
      || widgetsMenu.getBoundingClientRect().bottom > window.innerHeight - 12) {
    positionControlFlyout(widgetsMenu);
  }
}

async function handleSearchVisibilityChange() {
  const enabled = showSearchWidgetToggle.checked;
  showWidgetUnavailable();
  if (enabled === state.searchWidget.enabled) return;
  const candidate = { ...state.searchWidget, enabled };
  const tiles = state.tiles;

  if (enabled) {
    const placement = findRectanglePlacement(
      tiles,
      candidate,
      notesCellKeys(state.notesWidget),
      gridBounds(),
      candidate.width,
      SEARCH_WIDGET_HEIGHT
    );
    if (!placement) {
      showSearchWidgetToggle.checked = false;
      showWidgetUnavailable(showSearchWidgetToggle, widgetUnavailableMessage(
        "Search",
        `${candidate.width}×1`,
        "Move Notes to make room",
        placementBlocker(
          candidate.width, SEARCH_WIDGET_HEIGHT,
          state.notesWidget, state.notesWidget.width, state.notesWidget.height,
          gridBounds()
        ),
        gridCanGrow()
      ));
      return;
    }
  }

  showSearchWidgetToggle.disabled = true;
  const profileId = state.activeProfileId;
  let before = null;
  try {
    const committed = await persistSearchLayout((profile) => {
      const searchWidget = { ...profile.searchWidget, enabled };
      if (!enabled) return { searchWidget };
      const placement = findRectanglePlacement(profile.tiles, searchWidget,
        notesCellKeys(profile.notesWidget), gridBounds(), searchWidget.width, SEARCH_WIDGET_HEIGHT);
      if (!placement) throw new Error("Search no longer fits in the available grid space.");
      before = widgetLayoutOf(profile);
      return { tiles: placement.tiles, searchWidget: placement.widget };
    });
    if (!committed) return;
    updateGridLayout();
    renderTiles();
    renderSearchWidget();
    markShortcutsMovedSince(before, profileId);
  } catch (error) {
    showSearchWidgetToggle.checked = state.searchWidget.enabled;
    throw error;
  } finally {
    showSearchWidgetToggle.disabled = false;
  }
}

function renderNotesWidget({ syncDraft = false, preserveDraft = false } = {}) {
  renderEmptyProfileHint();
  const widget = state.notesWidget;
  notesWidgetElement.hidden = !widget.enabled;
  showNotesWidgetToggle.checked = widget.enabled;
  if (syncDraft && !preserveDraft) {
    state.notesDraft = widget.text;
    notesInput.value = widget.text;
    state.notesSaveFailed = false;
  }
  renderNotesSaveStatus();
  if (notesConfigDialog.open) followNotesAppearanceInDialog();
  else applyNotesAppearance(widget);
  if (!widget.enabled) {
    reapplyWidgetPreviews();
    return;
  }
  const { cell, gap } = gridMetrics();
  applyNotesWidgetSize(widget);
  notesWidgetElement.style.setProperty("--notes-x", `${widget.x * (cell + gap)}px`);
  notesWidgetElement.style.setProperty("--notes-y", `${widget.y * (cell + gap)}px`);
  reapplyWidgetPreviews();
  syncTour();
}

// A grid size preview, including one whose commit is still saving, and either
// size dialog's preview can move both widgets, so rendering either widget
// reapplies whichever preview is showing.
function reapplyWidgetPreviews() {
  const dimensionPreview = state.gridDimensionPreview || state.heldGridDimensionPreview;
  if (dimensionPreview?.profileId === state.activeProfileId && dimensionPreview.candidate.valid) {
    const { candidate } = dimensionPreview;
    previewWidgetPlacements(
      { search: candidate.searchWidget, notes: candidate.notesWidget },
      gridDimensionPreviewOrigin(candidate)
    );
  }
  renderOpenWidgetSizeEditors();
  applyWidgetResizePreview();
}

function renderOpenWidgetSizeEditors() {
  if (widgetSizeDrafts.notes) renderWidgetSizeEditor("notes");
  if (widgetSizeDrafts.search) renderWidgetSizeEditor("search");
}

function applyNotesAppearance(widget, glassMode = state.settings.glassMode) {
  const sharedSurface = widget.colorMode === "default";
  const custom = widget.colorMode === "custom";
  const background = sharedSurface ? "var(--glass-surface-strong)"
    : custom ? widget.customColor : "var(--notes-yellow-background)";
  const ink = sharedSurface ? "var(--ink)"
    : custom ? higherContrastLabelColor(widget.customColor) : "var(--notes-yellow-ink)";
  notesWidgetElement.dataset.background = sharedSurface ? glassMode : widget.colorMode;
  notesWidgetElement.dataset.textSize = widget.textSize || "default";
  notesWidgetElement.style.setProperty("--notes-background", background);
  notesWidgetElement.style.setProperty("--notes-ink", ink);
}

function renderNotesSaveStatus() {
  const failed = state.notesSaveFailed && state.notesDraft !== state.notesWidget.text;
  // The error row takes the bottom of the note, so the text box gets shorter.
  // While the caret is at the end of the text, where typing happens, the note
  // scrolls to its new end so the last line stays in view. Revealing the caret
  // stops short of the bottom padding, so "at the end" can't be read from the
  // scroll position.
  const appearing = failed && notesSaveStatus.hidden;
  const atEnd = appearing && document.activeElement === notesInput
    && notesInput.selectionEnd === notesInput.value.length;
  notesSaveStatus.hidden = !failed;
  notesWidgetElement.classList.toggle("has-save-error", Boolean(failed));
  if (atEnd) notesInput.scrollTop = notesInput.scrollHeight;
  notesRetryButton.disabled = state.notesSaving;
}

function handleNotesInput() {
  state.notesDraft = truncateCodePoints(notesInput.value, MAX_NOTES_TEXT_LENGTH);
  if (notesInput.value !== state.notesDraft) notesInput.value = state.notesDraft;
  state.notesDraftRevision += 1;
  clearTimeout(state.notesSaveTimer);
  state.notesSaveTimer = setTimeout(() => {
    state.notesSaveTimer = 0;
    void flushNotesDraft().catch(reportStorageChangeError);
  }, 400);
}

async function flushNotesDraft() {
  clearTimeout(state.notesSaveTimer);
  state.notesSaveTimer = 0;
  // Blur, autosave, and profile transitions must share the pending outcome.
  if (state.notesSaveOperation) return state.notesSaveOperation;
  if (state.notesDraft === state.notesWidget.text) {
    state.notesSaveFailed = false;
    renderNotesSaveStatus();
    if (state.retryExternalStorageChanges) state.retryExternalStorageChanges();
    return true;
  }
  const operation = saveNotesDraftWithRetry();
  state.notesSaveOperation = operation;
  try {
    const saved = await operation;
    if (saved && state.retryExternalStorageChanges) state.retryExternalStorageChanges();
    return saved;
  } finally {
    if (state.notesSaveOperation === operation) state.notesSaveOperation = null;
  }
}

async function saveNotesDraftWithRetry() {
  const profileId = state.activeProfileId;
  let retried = false;
  state.notesSaving = true;
  renderNotesSaveStatus();
  try {
    while (state.activeProfileId === profileId) {
      try {
        let revision;
        const committed = await enqueueActiveProfileSave(async () => {
          const profile = state.activeProfile;
          if (!profile || profile.id !== profileId) return false;
          // Read at execution time, including typing during the retry delay.
          revision = state.notesDraftRevision;
          const text = truncateCodePoints(state.notesDraft, MAX_NOTES_TEXT_LENGTH);
          if (text === state.notesWidget.text) return true;
          const notesWidget = sanitizeNotesWidget({ ...state.notesWidget, text }, gridBounds());
          const nextProfile = { ...profile, notesWidget };
          assertActiveProfileWithinStorageLimit({ notesWidget });
          await saveProfileRecord(nextProfile);
          if (state.activeProfileId !== profileId) return false;
          state.activeProfile = nextProfile;
          state.notesWidget = notesWidget;
          return true;
        });
        if (!committed) return false;
        if (revision === state.notesDraftRevision) {
          state.notesSaveFailed = false;
          return true;
        }
        // Finish newer typing too before allowing a waiting transition.
      } catch (error) {
        if (state.activeProfileId !== profileId) return false;
        const storageCause = error?.cause || error;
        const quotaFailure = storageCause?.name === "QuotaExceededError"
          || storageCause?.code === 22;
        const transient = error?.name === "StorageError" && !quotaFailure
          && !/quota|exceed|limit|no space|disk.*full/i.test(`${error.message || ""} ${storageCause?.message || ""}`);
        if (retried || !transient) {
          state.notesSaveFailed = true;
          throw error;
        }
        retried = true;
        // This delay is outside the storage queue and independent of the input
        // debounce timer, so typing cannot cancel a transition's awaited save.
        await new Promise(resolve => setTimeout(resolve, 1_000));
      }
    }
    return false;
  } finally {
    state.notesSaving = false;
    renderNotesSaveStatus();
  }
}

async function handleNotesVisibilityChange() {
  const enabled = showNotesWidgetToggle.checked;
  showWidgetUnavailable();
  if (enabled === state.notesWidget.enabled) return;
  try {
    if (!enabled && !await flushNotesDraft()) {
      showNotesWidgetToggle.checked = true;
      return;
    }
  } catch (error) {
    showNotesWidgetToggle.checked = state.notesWidget.enabled;
    throw error;
  }
  const tiles = state.tiles;
  const candidate = { ...state.notesWidget, enabled };
  if (enabled) {
    const placement = findRectanglePlacement(
      tiles,
      candidate,
      searchCellKeys(state.searchWidget),
      gridBounds(),
      candidate.width,
      candidate.height
    );
    if (!placement) {
      showNotesWidgetToggle.checked = false;
      showWidgetUnavailable(showNotesWidgetToggle, widgetUnavailableMessage(
        "Notes",
        `${candidate.width}×${candidate.height}`,
        "Move Search to make room",
        placementBlocker(
          candidate.width, candidate.height,
          state.searchWidget, state.searchWidget.width, SEARCH_WIDGET_HEIGHT,
          gridBounds()
        ),
        gridCanGrow()
      ));
      return;
    }
  }
  showNotesWidgetToggle.disabled = true;
  const profileId = state.activeProfileId;
  let before = null;
  try {
    if (!await persistWidgetLayout((profile) => {
      const notesWidget = { ...profile.notesWidget, enabled };
      if (!enabled) return { notesWidget };
      const placement = findRectanglePlacement(profile.tiles, notesWidget,
        searchCellKeys(profile.searchWidget), gridBounds(), notesWidget.width, notesWidget.height);
      if (!placement) throw new Error("Notes no longer fits in the available grid space.");
      before = widgetLayoutOf(profile);
      return { tiles: placement.tiles, notesWidget: placement.widget };
    })) return;
    renderTiles();
    renderNotesWidget();
    markShortcutsMovedSince(before, profileId);
  } catch (error) {
    showNotesWidgetToggle.checked = state.notesWidget.enabled;
    throw error;
  } finally {
    showNotesWidgetToggle.disabled = false;
  }
}

function widgetSizeLimits(kind, bounds = gridBounds()) {
  return kind === "notes"
    ? {
        width: { min: MIN_NOTES_WIDGET_SIZE, max: bounds.columns },
        height: { min: MIN_NOTES_WIDGET_SIZE, max: bounds.rows }
      }
    : {
        width: { min: MIN_SEARCH_WIDGET_WIDTH, max: bounds.columns },
        height: { min: SEARCH_WIDGET_HEIGHT, max: SEARCH_WIDGET_HEIGHT }
      };
}

// Search records store no height; the resize policy works on rectangles.
function searchWidgetRect(widget) {
  return { ...widget, width: searchWidgetWidth(widget), height: SEARCH_WIDGET_HEIGHT };
}

function searchWidgetFromRect(rect) {
  const { height: _height, ...widget } = rect;
  return widget;
}

/**
 * Resizes the Notes or Search widget of `layout` (tiles and both widgets).
 * Notes grows right and down, Search grows evenly on both sides; either turns
 * toward the open side at the grid edge or the other widget. When every
 * position overlaps the other widget, that widget slides straight out of the
 * way if it can. Covered shortcuts move to the nearest empty cells.
 * Returns `{ widget, peer, push, tiles, changedTiles }` in stored shapes, where
 * `peer` is the other widget's record and `push` is null when it stays put.
 */
function prepareWidgetSizeChange(kind, size, layout, bounds = gridBounds()) {
  const notes = kind === "notes";
  const widget = notes ? layout.notesWidget : searchWidgetRect(layout.searchWidget);
  const peer = notes ? searchWidgetRect(layout.searchWidget) : notesWidgetRect(layout.notesWidget);
  const limits = widgetSizeLimits(kind, bounds);
  if (size.width < limits.width.min || size.height < limits.height.min) return { blocked: "edge" };
  if (size.width === widget.width && size.height === widget.height) {
    return {
      widget: notes ? widget : layout.searchWidget,
      peer: notes ? layout.searchWidget : layout.notesWidget,
      push: null,
      tiles: layout.tiles,
      changedTiles: []
    };
  }
  const result = prepareWidgetResize(
    layout.tiles,
    widget,
    size,
    peer,
    bounds,
    notes ? { x: "start", y: "start" } : { x: "center", y: "start" }
  );
  if (result.blocked) return result;
  return notes
    ? { ...result, peer: searchWidgetFromRect(result.peer) }
    : { ...result, widget: searchWidgetFromRect(result.widget), peer: result.peer };
}

function notesWidgetRect(widget) {
  return { ...widget, ...notesWidgetSize(widget) };
}

function committedWidgetLayout() {
  return { tiles: state.tiles, searchWidget: state.searchWidget, notesWidget: state.notesWidget };
}

function committedWidgetSize(kind) {
  return kind === "notes"
    ? { width: state.notesWidget.width, height: state.notesWidget.height }
    : { width: state.searchWidget.width, height: SEARCH_WIDGET_HEIGHT };
}

// The committed rectangle a dialog's draft started from. Another tab can
// resize or move the widget while the dialog is open; the draft then rebases.
function committedWidgetRect(kind) {
  const widget = kind === "notes" ? state.notesWidget : state.searchWidget;
  const { width, height } = committedWidgetSize(kind);
  return { enabled: Boolean(widget.enabled), x: widget.x, y: widget.y, width, height };
}

function sameWidgetRect(left, right) {
  return left.x === right.x && left.y === right.y && left.width === right.width && left.height === right.height;
}

// The other widget's rectangle in `layout`, which a resize may slide.
function peerWidgetRect(kind, layout) {
  const { enabled, x, y, width, height } = kind === "notes"
    ? searchWidgetRect(layout.searchWidget)
    : notesWidgetRect(layout.notesWidget);
  return { enabled: Boolean(enabled), x, y, width, height };
}

// Same visibility and, when visible, the same rectangle.
function samePlacement(left, right) {
  return left.enabled === right.enabled && (!left.enabled || sameWidgetRect(left, right));
}

function openWidgetSizeEditor(kind) {
  widgetSizeDrafts[kind] = committedWidgetSize(kind);
  widgetSizeBases[kind] = { ...committedWidgetRect(kind), peer: peerWidgetRect(kind, committedWidgetLayout()) };
  widgetSizeEditors[kind].notice = "";
  widgetSizeEditors[kind].announcement.textContent = "";
  renderWidgetSizeEditor(kind);
  pinWidgetSizeDialog(kind);
}

// The size status takes no space while it is empty, so the dialog has no blank
// band above its buttons. Pinning keeps the steppers under the pointer when a
// message appears between presses.
function pinWidgetSizeDialog(kind) {
  pinDialogTop(widgetSizeEditors[kind].field.closest("dialog"));
}

// A save ends the draft before rendering its own commit, so that commit is
// not mistaken for another tab's change.
function endWidgetSizeDraft(kind) {
  widgetSizeDrafts[kind] = null;
  widgetSizeBases[kind] = null;
}

function closeWidgetSizeEditor(kind) {
  endWidgetSizeDraft(kind);
  clearShortcutMovePreview();
  // The preview may have slid the other widget too.
  renderNotesWidget();
  renderSearchWidget();
}

function setWidgetSizeDraft(kind, size) {
  if (!widgetSizeDrafts[kind]) return false;
  if (prepareWidgetSizeChange(kind, size, committedWidgetLayout()).blocked) return false;
  widgetSizeDrafts[kind] = size;
  renderWidgetSizeEditor(kind);
  return true;
}

function handleWidgetSizeStep(kind, event) {
  const button = event.target.closest("[data-size-step]");
  if (!button || !widgetSizeDrafts[kind]) return;
  if (button.getAttribute("aria-disabled") === "true") {
    announceWidgetSizeBlocked(kind);
    return;
  }
  const dimension = button.dataset.sizeStep;
  const draft = widgetSizeDrafts[kind];
  widgetSizeEditors[kind].notice = "";
  setWidgetSizeDraft(kind, { ...draft, [dimension]: draft[dimension] + Number(button.dataset.sizeDelta) });
  announceWidgetSize(kind, dimension);
}

const WIDGET_SIZE_GROWTH = { width: "wider", height: "taller" };
const WIDGET_SIZE_EXTENT = { width: "wide", height: "tall" };

// Explains every disabled increase button in one line. `blockedByDimension`
// maps width/height to "edge", "peer", or "space".
function widgetSizeBlockedMessage(kind, blockedByDimension) {
  const editor = widgetSizeEditors[kind];
  const reasons = {
    peer: `${editor.peerName} can't move`,
    space: "not enough empty cells"
  };
  const byReason = (reason) => Object.keys(blockedByDimension)
    .filter((dimension) => blockedByDimension[dimension] === reason);
  const messages = [];
  const edge = byReason("edge");
  if (edge.length) {
    messages.push(`${editor.name} is as ${edge.map((dimension) => WIDGET_SIZE_EXTENT[dimension]).join(" and ")} as the grid.`);
  }
  const growth = ["peer", "space"].flatMap((reason) => byReason(reason).map((dimension) => ({ dimension, reason })));
  if (growth.length === 1 || (growth.length === 2 && growth[0].reason === growth[1].reason)) {
    const { reason } = growth[0];
    const directions = growth.map(({ dimension }) => WIDGET_SIZE_GROWTH[dimension]).join(" or ");
    messages.push(reason === "peer"
      ? `${editor.name} can't get ${directions} here because ${editor.peerName} can't move.`
      : `There aren't enough empty cells to make ${editor.name} ${directions}.`);
  } else if (growth.length === 2) {
    const clauses = growth.map(({ dimension, reason }) => `${WIDGET_SIZE_GROWTH[dimension]} (${reasons[reason]})`);
    messages.push(`${editor.name} can't get ${clauses.join(" or ")}.`);
  }
  return messages.join(" ");
}

function widgetSizePushPhrase(kind, push) {
  if (!push) return "";
  const cells = push.distance === 1 ? "1 cell" : `${push.distance} cells`;
  return `${widgetSizeEditors[kind].peerName} ${cells} ${push.direction}`;
}

// Names what the draft moves. The board behind the dialog shows where: moved
// shortcuts sit in their new cells with the amber dot, and a sliding widget at
// its new place.
function widgetSizeMovesMessage(kind, moved, push) {
  const pushed = widgetSizePushPhrase(kind, push);
  const shortcuts = moved ? (moved === 1 ? "1 shortcut" : `${moved} shortcuts`) : "";
  const moves = [pushed, shortcuts].filter(Boolean);
  return moves.length ? `Moves ${moves.join(" and ")}.` : "";
}

// Steps are announced through one hidden live region, so a screen reader hears
// the new value and its consequence once, and opening the dialog stays quiet.
function announceWidgetSize(kind, dimensions) {
  const editor = widgetSizeEditors[kind];
  const values = [dimensions].flat().map((dimension) =>
    `${dimension === "width" ? "Width" : "Height"} ${widgetSizeDrafts[kind][dimension]}.`);
  const parts = [
    ...values,
    editor.status.dataset.moves || "",
    editor.notice || editor.status.dataset.blocked || ""
  ];
  editor.announcement.textContent = parts.filter(Boolean).join(" ");
}

// A blocked step stays focusable, so pressing it repeats why. The region is
// cleared first because an unchanged live region is not announced again.
function announceWidgetSizeBlocked(kind) {
  const editor = widgetSizeEditors[kind];
  const reason = editor.notice || editor.status.dataset.blocked;
  if (!reason) return;
  editor.announcement.textContent = "";
  setTimeout(() => {
    if (widgetSizeDrafts[kind]) editor.announcement.textContent = reason;
  }, 50);
}

const DEFAULT_WIDGET_SIZES = {
  notes: { width: DEFAULT_NOTES_WIDGET_WIDTH, height: DEFAULT_NOTES_WIDGET_HEIGHT },
  search: { width: DEFAULT_SEARCH_WIDGET_WIDTH, height: SEARCH_WIDGET_HEIGHT }
};

// Restore defaults in Search and Notes settings drafts the default size like a
// step would, sliding the other widget if needed. When the default would
// overlap a widget that can't move, needs more empty cells than the grid has,
// or doesn't fit the grid, the size stays and the status line says why.
function restoreDefaultWidgetSize(kind) {
  if (!widgetSizeDrafts[kind]) return;
  const editor = widgetSizeEditors[kind];
  const size = DEFAULT_WIDGET_SIZES[kind];
  const target = kind === "notes" ? `${size.width}×${size.height}` : `width ${size.width}`;
  const blocked = prepareWidgetSizeChange(kind, size, committedWidgetLayout()).blocked;
  editor.notice = !blocked ? ""
    : blocked === "peer" ? `${editor.name} can't return to ${target} here because ${editor.peerName} can't move.`
      : blocked === "space" ? `There aren't enough empty cells to return ${editor.name} to ${target}.`
        : `${editor.name} can't return to ${target} in this grid.`;
  if (!blocked) setWidgetSizeDraft(kind, size);
  else renderWidgetSizeEditor(kind);
  announceWidgetSize(kind, Object.keys(editor.values));
}

function renderWidgetSizeEditor(kind) {
  const editor = widgetSizeEditors[kind];
  const layout = committedWidgetLayout();
  const bounds = gridBounds();
  const limits = widgetSizeLimits(kind, bounds);
  let draft = widgetSizeDrafts[kind];
  const base = widgetSizeBases[kind];
  const committed = { ...committedWidgetRect(kind), peer: peerWidgetRect(kind, layout) };
  const edited = draft.width !== base.width || draft.height !== base.height;
  let preview = prepareWidgetSizeChange(kind, draft, layout, bounds);
  // Another tab changed either widget or the grid while the dialog was open.
  // An untouched draft follows silently; an edited one resets and says what
  // changed, so Save never writes a size, or slides the other widget, based
  // on a layout the dialog no longer shows.
  // Hiding counts as a change: a hidden widget reserves no cells, so a draft
  // prepared for it would move nothing.
  const ownChanged = !samePlacement(base, committed);
  const peerChanged = !samePlacement(base.peer, committed.peer);
  if (ownChanged || peerChanged || preview.blocked) {
    if (edited || preview.blocked) {
      // Only another tab can move or resize a widget while this dialog is
      // open, but a shortcut added from the context menu in this tab can also
      // fill the cells a draft needed.
      editor.notice = ownChanged
        ? `${editor.name} changed in another tab, so its size was reset.`
        : peerChanged
          ? `${editor.peerName} changed in another tab, so ${editor.name}'s size was reset.`
          : `The grid changed, so ${editor.name}'s size was reset.`;
      editor.announcement.textContent = editor.notice;
    }
    draft = committedWidgetSize(kind);
    widgetSizeDrafts[kind] = draft;
    widgetSizeBases[kind] = committed;
    preview = prepareWidgetSizeChange(kind, draft, layout, bounds);
  }
  const blockedByDimension = {};
  for (const button of editor.field.querySelectorAll("[data-size-step]")) {
    const dimension = button.dataset.sizeStep;
    const next = draft[dimension] + Number(button.dataset.sizeDelta);
    const { min, max } = limits[dimension];
    let blocked = next < min ? "edge" : next > max ? "edge" : null;
    blocked ||= prepareWidgetSizeChange(kind, { ...draft, [dimension]: next }, layout, bounds).blocked;
    if (blocked && next > draft[dimension]) blockedByDimension[dimension] = blocked;
    // aria-disabled instead of disabled keeps focus on a button that reaches
    // its limit, so a held or repeated key stops there instead of moving to
    // the partner and stepping back, and a blocked button stays focusable so
    // its description (the status line) can say why.
    button.setAttribute("aria-disabled", String(Boolean(blocked)));
  }
  for (const [dimension, output] of Object.entries(editor.values)) {
    output.value = String(draft[dimension]);
  }
  const movesMessage = widgetSizeMovesMessage(kind, preview.changedTiles.length, preview.push);
  const blockedMessage = widgetSizeBlockedMessage(kind, blockedByDimension);
  editor.status.dataset.moves = movesMessage;
  editor.status.dataset.blocked = blockedMessage;
  const status = [movesMessage, editor.notice || blockedMessage]
    .filter(Boolean).join(" ");
  if (editor.status.textContent !== status) editor.status.textContent = status;
  renderWidgetSizePreview(kind, preview);
}

// The widget itself previews the draft size behind the dialog, and covered
// shortcuts move to their destinations as they do during a widget drag.
function renderWidgetSizePreview(kind, preview) {
  previewWidgetPlacements({
    notes: kind === "notes" ? preview.widget : preview.peer,
    search: kind === "notes" ? preview.peer : preview.widget
  });
  previewShortcutMoves(preview.changedTiles);
}

// Shows Search and Notes at a pending size and position. renderSearchWidget
// and renderNotesWidget put them back.
function previewWidgetPlacements({ search, notes }, origin = { x: 0, y: 0 }) {
  const { cell, gap } = gridMetrics();
  const stride = cell + gap;
  if (notes.enabled) {
    applyNotesWidgetSize(notes);
    notesWidgetElement.style.setProperty("--notes-x", `${origin.x + notes.x * stride}px`);
    notesWidgetElement.style.setProperty("--notes-y", `${origin.y + notes.y * stride}px`);
  }
  if (search.enabled) {
    applySearchWidgetSize(search);
    positionSearchWidgetPixels(searchWidgetElement, origin.x + search.x * stride, origin.y + search.y * stride);
    updateSearchPlaceholder();
  }
}

// Recomputes the draft against the profile being saved, so a grid that
// changed in the meantime cannot commit an overlap.
function preparedWidgetSize(kind, profile) {
  const size = widgetSizeDrafts[kind];
  const base = widgetSizeBases[kind];
  if (!size || !base) return null;
  // An unchanged size keeps whatever the stored widget holds, including
  // another tab's newer size or position.
  if (size.width === base.width && size.height === base.height) return null;
  const stored = kind === "notes" ? profile.notesWidget : profile.searchWidget;
  const { width: storedWidth, height: storedHeight } = kind === "notes"
    ? notesWidgetSize(stored)
    : { width: searchWidgetWidth(stored), height: SEARCH_WIDGET_HEIGHT };
  // Both widgets must still be where the dialog showed them, since the resize
  // may slide the other one.
  const storedRect = { enabled: Boolean(stored.enabled), x: stored.x, y: stored.y, width: storedWidth, height: storedHeight };
  if (!samePlacement(base, storedRect) || !samePlacement(base.peer, peerWidgetRect(kind, profile))) {
    throw namedError(
      "StorageConflictError",
      "The grid changed before this size could be saved. Try again.",
      "queued-layout"
    );
  }
  const bounds = sanitizeSettings(profile.settings);
  const result = prepareWidgetSizeChange(kind, size, profile, bounds);
  if (result.blocked) {
    throw namedError(
      "StorageConflictError",
      "The grid changed before this size could be saved. Try again.",
      "queued-layout"
    );
  }
  return result;
}

function openNotesConfigDialog(event) {
  rememberDialogOpener(notesConfigDialog, event, notesConfigButton, { fallback: () => notesInput });
  syncNotesConfigForm();
  showModalDialog(notesConfigDialog);
  openWidgetSizeEditor("notes");
}

// The committed appearance the open Notes settings dialog started from, so a
// render can tell another tab's change from the dialog's own preview.
let notesConfigAppearanceBase = null;

function notesAppearance(widget) {
  return { colorMode: widget.colorMode, customColor: widget.customColor, textSize: widget.textSize || "default" };
}

function sameNotesAppearance(left, right) {
  return left.colorMode === right.colorMode
    && left.customColor.toLowerCase() === right.customColor.toLowerCase()
    && left.textSize === right.textSize;
}

function notesConfigFormAppearance() {
  return {
    colorMode: notesColorModeInputs.find((input) => input.checked)?.value || "default",
    customColor: notesCustomColorInput.value,
    textSize: checkedNotesTextSize()
  };
}

// Renders while the dialog is open keep its preview. When another tab saved a
// different background or text size, an untouched dialog follows it silently;
// an edited one resets and says so, the way the size steppers do, so Save never
// writes choices made against an appearance the dialog no longer shows.
function followNotesAppearanceInDialog() {
  const committed = notesAppearance(state.notesWidget);
  if (notesConfigAppearanceBase && !sameNotesAppearance(notesConfigAppearanceBase, committed)) {
    const edited = !sameNotesAppearance(notesConfigFormAppearance(), notesConfigAppearanceBase);
    syncNotesConfigForm();
    if (edited) {
      const editor = widgetSizeEditors.notes;
      editor.notice = "Notes changed in another tab, so its settings were reset.";
      editor.announcement.textContent = editor.notice;
    }
    return;
  }
  updateNotesConfigFields();
}

function syncNotesConfigForm() {
  notesConfigAppearanceBase = notesAppearance(state.notesWidget);
  const mode = state.notesWidget.colorMode;
  notesColorModeInputs.forEach((input) => { input.checked = input.value === mode; });
  const textSize = state.notesWidget.textSize || "default";
  notesTextSizeInputs.forEach((input) => { input.checked = input.value === textSize; });
  notesCustomColorInput.value = state.notesWidget.customColor;
  updateNotesConfigFields();
}

function handleNotesConfigClick(event) {
  if (state.suppressNextNotesConfigClick) {
    state.suppressNextNotesConfigClick = false;
    event.preventDefault();
    return;
  }
  openNotesConfigDialog(event);
}

function updateNotesConfigFields() {
  notesCustomColorField.hidden = !notesColorModeInputs.some((input) => input.checked && input.value === "custom");
  if (notesConfigDialog.open) {
    applyNotesAppearance({ ...state.notesWidget, ...notesConfigFormAppearance() });
  }
}

// Like Search's Restore defaults, this only drafts the choices; Save applies
// them. The custom color stays stored for the next time Custom is picked, the
// way Search keeps a custom engine.
function resetNotesConfigForm() {
  const defaults = createDefaultNotesWidget(gridBounds());
  notesColorModeInputs.forEach((input) => { input.checked = input.value === defaults.colorMode; });
  notesTextSizeInputs.forEach((input) => { input.checked = input.value === defaults.textSize; });
  updateNotesConfigFields();
  restoreDefaultWidgetSize("notes");
}

function checkedNotesTextSize() {
  return notesTextSizeInputs.find((input) => input.checked)?.value || "default";
}

function closeNotesConfigDialog() {
  if (notesConfigForm.dataset.saving === "true") return;
  notesConfigDialog.close();
}

async function handleNotesConfigSave(event) {
  event.preventDefault();
  if (notesConfigForm.dataset.saving === "true") return;
  const candidate = sanitizeNotesWidget({ ...state.notesWidget, ...notesConfigFormAppearance() }, gridBounds());
  clearDialogError(notesConfigDialog);
  const restoreFocus = focusKeeper([saveNotesConfigButton]);
  notesConfigForm.dataset.saving = "true";
  saveNotesConfigButton.disabled = true;
  resetNotesConfigButton.disabled = true;
  try {
    if (!await persistUndoableWidgetLayout("notes", persistWidgetLayout, (profile) => {
      const resized = preparedWidgetSize("notes", profile);
      const { x, y, width, height } = resized?.widget || profile.notesWidget;
      return {
        tiles: resized?.tiles,
        notesWidget: {
          ...profile.notesWidget,
          colorMode: candidate.colorMode,
          customColor: candidate.customColor,
          textSize: candidate.textSize,
          x, y, width, height
        },
        searchWidget: resized?.push ? { ...profile.searchWidget, x: resized.peer.x, y: resized.peer.y } : undefined
      };
    })) {
      syncNotesConfigForm();
      return;
    }
    endWidgetSizeDraft("notes");
    // This tab's own save, not another tab's change.
    notesConfigAppearanceBase = notesAppearance(state.notesWidget);
    renderTiles();
    renderNotesWidget();
    renderSearchWidget();
    notesConfigDialog.close();
  } catch (error) {
    syncNotesConfigForm();
    throw error;
  } finally {
    notesConfigForm.dataset.saving = "false";
    saveNotesConfigButton.disabled = false;
    resetNotesConfigButton.disabled = false;
    restoreFocus();
  }
}

function handleNotesPointerDown(event) {
  if (event.button !== 0 || !state.notesWidget.enabled
      || state.dragging || state.searchDragging || state.notesDragging || state.widgetResizing || state.selectionGesture) return;
  state.notesDragging = {
    ...widgetDragOrigin(state.notesWidget),
    pointerId: event.pointerId,
    pointerX: event.clientX,
    pointerY: event.clientY,
    scrollLeft: boardWrap.scrollLeft,
    scrollTop: boardWrap.scrollTop
  };
  document.addEventListener("pointermove", handleNotesPointerMove, { passive: true });
  document.addEventListener("pointerup", handleNotesPointerUp);
  document.addEventListener("pointercancel", handleNotesPointerCancel);
}

function handleNotesPointerMove(event) {
  const drag = state.notesDragging;
  if (!drag || event.pointerId !== drag.pointerId) return;
  drag.clientX = event.clientX;
  drag.clientY = event.clientY;
  if (!drag.moved && Math.abs(event.clientX - drag.pointerX) + Math.abs(event.clientY - drag.pointerY) > 6) {
    rebaseDragScroll(drag);
    liftNotes(drag);
  }
  if (!drag.moved) return;
  trackDragAutoScroll(drag, event.clientX, event.clientY);
  const { dx, dy } = boardDragOffset(drag, event);
  moveHeldNotes(drag, dx, dy);
}

// Where a widget drag starts, for a pointer and for the keyboard.
function widgetDragOrigin(widget) {
  const { cell, gap } = gridMetrics();
  return {
    pixelX: widget.x * (cell + gap),
    pixelY: widget.y * (cell + gap),
    moved: false,
    dropTarget: null
  };
}

function liftNotes(drag) {
  drag.moved = true;
  notesWidgetElement.classList.add("dragging");
  notesWidgetElement.classList.toggle("is-keyboard-held", Boolean(drag.keyboard));
  closeFlyoutsForDrag();
}

// Shows Notes held at an offset in grid pixels from where its drag started.
function moveHeldNotes(drag, dx, dy) {
  notesWidgetElement.style.setProperty("--notes-x", `${drag.pixelX + dx}px`);
  notesWidgetElement.style.setProperty("--notes-y", `${drag.pixelY + dy}px`);
  const { cell, gap } = gridMetrics();
  const target = { x: Math.round((drag.pixelX + dx) / (cell + gap)), y: Math.round((drag.pixelY + dy) / (cell + gap)) };
  const targetKey = `${target.x}:${target.y}`;
  if (drag.previewTargetKey === targetKey) return;
  drag.previewTargetKey = targetKey;
  const bounds = gridBounds();
  const { width, height } = state.notesWidget;
  const fits = target.x >= 0 && target.y >= 0
    && target.x + width <= bounds.columns
    && target.y + height <= bounds.rows;
  const drop = fits
    ? prepareNotesDrop(state.tiles, state.notesWidget, searchCellKeys(state.searchWidget), target, bounds)
    : null;
  const valid = Boolean(drop) || (target.x === state.notesWidget.x && target.y === state.notesWidget.y);
  drag.dropTarget = valid ? target : null;
  renderEmptyProfileHint();
  showDropPreview({ target: fits ? target : null, width, height, valid, shape: "notes", render: false });
  previewShortcutMoves(drop?.changedTiles || []);
}

async function handleNotesPointerUp(event) {
  const drag = state.notesDragging;
  if (!drag || event.pointerId !== drag.pointerId) return;
  await holdShortcutMovePreview(() => finishNotesDrag(event, drag));
}

async function finishNotesDrag(event, drag) {
  stopNotesDrag();
  if (!drag.moved) return;
  event.preventDefault();
  state.suppressNextNotesConfigClick = true;
  setTimeout(() => { state.suppressNextNotesConfigClick = false; }, 0);
  const { cell, gap } = gridMetrics();
  const { dx, dy } = boardDragOffset(drag, event);
  await dropNotesAt({
    x: Math.round((drag.pixelX + dx) / (cell + gap)),
    y: Math.round((drag.pixelY + dy) / (cell + gap))
  });
}

async function dropNotesAt(target, options) {
  const drop = prepareNotesDrop(state.tiles, state.notesWidget, searchCellKeys(state.searchWidget), target, gridBounds());
  if (!drop) return renderNotesWidget();
  try {
    if (!await persistUndoableWidgetLayout("notes", persistWidgetLayout, (profile) => prepareNotesDrop(
      profile.tiles, profile.notesWidget, searchCellKeys(profile.searchWidget), target, gridBounds()
    ), options)) return;
    renderTiles();
  } finally {
    renderNotesWidget();
  }
}

function handleNotesPointerCancel(event) {
  if (!state.notesDragging || (event && event.pointerId !== state.notesDragging.pointerId)) return;
  stopNotesDrag();
  renderNotesWidget();
}
function stopNotesDrag() {
  document.removeEventListener("pointermove", handleNotesPointerMove);
  document.removeEventListener("pointerup", handleNotesPointerUp);
  document.removeEventListener("pointercancel", handleNotesPointerCancel);
  stopDragAutoScroll();
  notesWidgetElement.classList.remove("dragging", "is-keyboard-held");
  clearDropPreview({ landed: true });
  state.notesDragging = null;
}

// ── Widget edge resize ────────────────────────────────────────────────────
//
// Dragging an edge or a corner of Notes, or either end of Search, resizes the
// widget a cell at a time. The opposite edges stay put, and the dragged edge
// stops at the grid edge and the minimum size. The other widget moves out of
// the way but keeps its size: it slides along with the dragged edge, and once
// that would take it off the grid it moves to the nearest place that fits,
// favoring places that move fewer shortcuts. Dragging back undoes either.
// Only when no place fits does the edge stop at it. Shortcuts either widget
// would cover move to the nearest empty cells as the drag goes, as they do for
// the settings dialogs' size controls. Release saves both widgets, with Undo
// when anything else moved. Escape, a blur and a
// profile view change cancel it. The size controls in the settings dialogs
// stay the keyboard's way to resize.

// Which edges each band moves.
const WIDGET_RESIZE_EDGES = {
  left: { left: true },
  right: { right: true },
  top: { top: true },
  bottom: { bottom: true },
  "top-left": { top: true, left: true },
  "top-right": { top: true, right: true },
  "bottom-left": { bottom: true, left: true },
  "bottom-right": { bottom: true, right: true }
};
const WIDGET_RESIZE_CURSORS = {
  left: "ew-resize",
  right: "ew-resize",
  top: "ns-resize",
  bottom: "ns-resize",
  "top-left": "nwse-resize",
  "bottom-right": "nwse-resize",
  "top-right": "nesw-resize",
  "bottom-left": "nesw-resize"
};

function widgetElement(kind) {
  return kind === "notes" ? notesWidgetElement : searchWidgetElement;
}

// The pointer's place on the grid in cell lines: line n is the middle of the
// gap before column or row n, so rounding gives the nearest line.
function widgetResizePointerLines(clientX, clientY) {
  const { cell, gap } = gridMetrics();
  const stride = cell + gap;
  const box = grid.getBoundingClientRect();
  return { x: (clientX - box.left + gap / 2) / stride, y: (clientY - box.top + gap / 2) / stride };
}

/**
 * Resizes the Notes or Search widget of `layout` by moving the edges in
 * `edges` (see prepareWidgetEdgeResize). Returns `{ widget, peer, peerWidget, push, tiles,
 * changedTiles, stop }` with the widget in its stored shape and `peerWidget`
 * the other widget's record when it moves, otherwise null, or
 * `{ blocked: "space" }`.
 */
function prepareWidgetEdgeChange(kind, edges, layout, bounds = gridBounds()) {
  const notes = kind === "notes";
  const widget = notes ? notesWidgetRect(layout.notesWidget) : searchWidgetRect(layout.searchWidget);
  const limits = widgetSizeLimits(kind, bounds);
  const result = prepareWidgetEdgeResize(
    layout.tiles,
    widget,
    edges,
    peerWidgetRect(kind, layout),
    bounds,
    { width: limits.width.min, height: limits.height.min }
  );
  if (result.blocked) return result;
  const { x, y, width, height } = result.widget;
  const peer = result.push ? result.peer : null;
  return {
    ...result,
    widget: notes
      ? { ...layout.notesWidget, x, y, width, height }
      : { ...layout.searchWidget, x, y, width },
    peerWidget: peer && (notes
      ? { ...layout.searchWidget, x: peer.x, y: peer.y }
      : { ...layout.notesWidget, x: peer.x, y: peer.y })
  };
}

// Search or Notes as the running resize shows it: the resized widget, or the
// other one where the resize moved it. Null when the resize leaves it alone.
function resizingWidgetPreview(kind) {
  const resize = state.widgetResizing;
  if (!resize?.preview) return null;
  return resize.kind === kind ? resize.preview.widget : resize.preview.peerWidget;
}

function handleWidgetResizePointerDown(event) {
  const zone = event.target.closest?.(".widget-resize-zone");
  if (!zone || event.button !== 0 || !event.isPrimary) return;
  const kind = event.currentTarget === notesWidgetElement ? "notes" : "search";
  const layout = committedWidgetLayout();
  if (!(kind === "notes" ? layout.notesWidget : layout.searchWidget).enabled
      || state.dragging || state.searchDragging || state.notesDragging || state.widgetResizing
      || state.selectionGesture) return;
  // No focus change, text selection, or press on what lies under the band.
  event.preventDefault();
  event.stopPropagation();
  const edge = zone.dataset.edge;
  const start = committedWidgetRect(kind);
  const pointer = widgetResizePointerLines(event.clientX, event.clientY);
  const dragged = WIDGET_RESIZE_EDGES[edge];
  // How far the pointer sits from the edges it holds, so the edges keep that
  // distance and a press slightly off the outline does not jump a cell.
  const offset = {
    x: dragged.left ? start.x - pointer.x : dragged.right ? start.x + start.width - pointer.x : 0,
    y: dragged.top ? start.y - pointer.y : dragged.bottom ? start.y + start.height - pointer.y : 0
  };
  state.widgetResizing = {
    kind,
    edge,
    zone,
    start,
    peer: peerWidgetRect(kind, layout),
    offset,
    pointerId: event.pointerId,
    pointerX: event.clientX,
    pointerY: event.clientY,
    clientX: event.clientX,
    clientY: event.clientY,
    moved: false,
    edges: null,
    edgesKey: null,
    preview: null,
    stop: null
  };
  try {
    zone.setPointerCapture(event.pointerId);
  } catch {
    // A pointer that already went away ends the resize on its own events.
  }
  document.addEventListener("pointermove", handleWidgetResizePointerMove);
  document.addEventListener("pointerup", handleWidgetResizePointerUp);
  document.addEventListener("pointercancel", handleWidgetResizePointerCancel);
}

function handleWidgetResizePointerMove(event) {
  const resize = state.widgetResizing;
  if (!resize || event.pointerId !== resize.pointerId) return;
  resize.clientX = event.clientX;
  resize.clientY = event.clientY;
  if (!resize.moved) {
    if (pointerTravel(resize.pointerX, resize.pointerY, event) < 3) return;
    resize.moved = true;
    closeFlyoutsForDrag();
    const element = widgetElement(resize.kind);
    element.classList.add("is-resizing", "is-resize-raised");
    // The other widget may still be raised from its own resize a moment ago.
    widgetElement(resize.kind === "notes" ? "search" : "notes").classList.remove("is-resize-raised");
    document.documentElement.dataset.resizeCursor = resize.edge;
    document.documentElement.style.setProperty("--resize-cursor", WIDGET_RESIZE_CURSORS[resize.edge]);
    // The slots read from the drop preview's key, like a drag's.
    state.dropPreviewKey = "resize";
    state.dropPreviewTargets = [];
  }
  event.preventDefault();
  trackDragAutoScroll(resize, event.clientX, event.clientY);
  updateWidgetResize();
}

function updateWidgetResize() {
  const resize = state.widgetResizing;
  const pointer = widgetResizePointerLines(resize.clientX, resize.clientY);
  const dragged = WIDGET_RESIZE_EDGES[resize.edge];
  const edges = {};
  if (dragged.left) edges.left = Math.round(pointer.x + resize.offset.x);
  if (dragged.right) edges.right = Math.round(pointer.x + resize.offset.x);
  if (dragged.top) edges.top = Math.round(pointer.y + resize.offset.y);
  if (dragged.bottom) edges.bottom = Math.round(pointer.y + resize.offset.y);
  const key = JSON.stringify(edges);
  if (key === resize.edgesKey) return;
  resize.edgesKey = key;
  const result = prepareWidgetEdgeChange(resize.kind, edges, committedWidgetLayout());
  if (result.blocked) {
    // The widget stays at the last size that fit.
    resize.stop = result.blocked;
  } else {
    resize.edges = edges;
    resize.preview = result;
    resize.stop = result.stop;
  }
  applyWidgetResizePreview();
  if (!result.blocked) previewShortcutMoves(result.changedTiles);
  else renderGridPreview();
}

// Draws the running resize: the widget at its new size, the other widget
// where it moved, the size label on the widget's top edge, and the red stop
// state. Rendering either widget calls this again, so the preview survives a
// render during the drag.
function applyWidgetResizePreview() {
  const resize = state.widgetResizing;
  if (!resize?.moved) return;
  const element = widgetElement(resize.kind);
  const peerKind = resize.kind === "notes" ? "search" : "notes";
  element.classList.toggle("is-resize-stopped", Boolean(resize.stop));
  const widget = resize.preview?.widget;
  if (widget) {
    // The other widget goes back to its own place when a step no longer
    // moves it, so it is placed on every step.
    const peer = resize.preview.peerWidget
      || (peerKind === "notes" ? state.notesWidget : state.searchWidget);
    previewWidgetPlacements(resize.kind === "notes"
      ? { notes: widget, search: peer }
      : { search: widget, notes: peer });
  }
  widgetElement(peerKind).classList.toggle("is-pushed", Boolean(resize.preview?.peerWidget));
  const rect = widget
    ? (resize.kind === "notes" ? notesWidgetRect(widget) : searchWidgetRect(widget))
    : resize.start;
  const { cell, gap } = gridMetrics();
  const stride = cell + gap;
  // The label straddles the widget's top outline, centered on its width:
  // the Notes card's top edge, or the top of the Search bar, which sits
  // centered in its row. Both sides are inset alike, so the cell span's
  // middle is the outline's middle too.
  let outlineTop;
  if (resize.kind === "notes") {
    outlineTop = parseFloat(getComputedStyle(element).getPropertyValue("--notes-inset-top")) || 0;
  } else {
    const barHeight = parseFloat(getComputedStyle(element).getPropertyValue("--search-bar-height")) || 0;
    outlineTop = (cell - barHeight) / 2;
  }
  const single = resize.kind === "search";
  widgetResizeSize.classList.toggle("is-single", single);
  widgetResizeColumns.textContent = single ? `Width ${rect.width}` : String(rect.width);
  widgetResizeRows.textContent = String(rect.height);
  const moves = widget ? resize.preview.changedTiles.length : 0;
  const peerName = widgetName(peerKind);
  const warning = resize.stop === "peer"
    ? `No room for ${peerName}`
    : resize.stop === "space" ? "Not enough empty cells" : "";
  const moved = widget && resize.preview.peerWidget
    ? (moves ? `Moves ${peerName} and ${moves}` : `Moves ${peerName}`)
    : (moves ? `Moves ${moves}` : "");
  const note = warning || moved;
  widgetResizeWarning.textContent = note;
  widgetResizeWarning.hidden = !note;
  widgetResizeSize.classList.toggle("is-invalid", Boolean(warning));
  const placing = !widgetResizeSize.classList.contains("is-visible");
  if (placing) widgetResizeSize.classList.add("is-placing");
  widgetResizeSize.style.setProperty("--resize-size-x", `${rect.x * stride + (rect.width * stride - gap) / 2}px`);
  widgetResizeSize.style.setProperty("--resize-size-y", `${rect.y * stride + outlineTop}px`);
  if (placing) {
    getComputedStyle(widgetResizeSize).left;
    widgetResizeSize.classList.remove("is-placing");
  }
  widgetResizeSize.classList.add("is-visible");
}

async function handleWidgetResizePointerUp(event) {
  const resize = state.widgetResizing;
  if (!resize || event.pointerId !== resize.pointerId) return;
  await holdShortcutMovePreview(() => finishWidgetResize(resize));
}

async function finishWidgetResize(resize) {
  stopWidgetResize();
  const { kind, preview } = resize;
  const rect = preview && (kind === "notes" ? notesWidgetRect(preview.widget) : searchWidgetRect(preview.widget));
  if (!resize.moved || !rect || sameWidgetRect(rect, resize.start)) {
    renderWidgetsAfterResize();
    return;
  }
  try {
    const committed = await persistUndoableWidgetLayout(kind, persistWidgetLayout, (profile) => {
      // Both widgets must still be where the drag started, or the edges the
      // pointer chose no longer mean the same size. Another tab's change then
      // wins and the widget goes back.
      const own = kind === "notes" ? notesWidgetRect(profile.notesWidget) : searchWidgetRect(profile.searchWidget);
      const stored = { enabled: Boolean(own.enabled), x: own.x, y: own.y, width: own.width, height: own.height };
      if (!samePlacement(resize.start, stored) || !samePlacement(resize.peer, peerWidgetRect(kind, profile))) {
        return null;
      }
      const result = prepareWidgetEdgeChange(kind, resize.edges, profile, sanitizeSettings(profile.settings));
      // Another tab can change the shortcuts or the grid after the last
      // preview step but before this tab hears of it. Save only what the
      // preview showed, so nothing lands where the user didn't see it.
      if (result.blocked || !sameWidgetResizeResult(result, preview)) return null;
      return kind === "notes"
        ? { tiles: result.tiles, notesWidget: result.widget, searchWidget: result.peerWidget || undefined }
        : { tiles: result.tiles, searchWidget: result.widget, notesWidget: result.peerWidget || undefined };
    });
    if (committed) renderTiles();
  } finally {
    renderWidgetsAfterResize();
  }
}

function sameWidgetResizeResult(left, right) {
  const placement = (record) => record && [record.x, record.y, record.width, record.height].join();
  const moves = (result) => result.changedTiles.map((tile) => `${tile.id}:${tile.x},${tile.y}`).sort().join();
  return placement(left.widget) === placement(right.widget)
    && placement(left.peerWidget) === placement(right.peerWidget)
    && moves(left) === moves(right);
}

function renderWidgetsAfterResize() {
  renderNotesWidget();
  renderSearchWidget();
}

function handleWidgetResizePointerCancel(event) {
  const resize = state.widgetResizing;
  if (!resize || (event && event.pointerId !== resize.pointerId)) return;
  stopWidgetResize();
  renderWidgetsAfterResize();
}

function stopWidgetResize() {
  const resize = state.widgetResizing;
  document.removeEventListener("pointermove", handleWidgetResizePointerMove);
  document.removeEventListener("pointerup", handleWidgetResizePointerUp);
  document.removeEventListener("pointercancel", handleWidgetResizePointerCancel);
  stopDragAutoScroll();
  if (resize?.zone.hasPointerCapture?.(resize.pointerId)) resize.zone.releasePointerCapture(resize.pointerId);
  for (const element of [notesWidgetElement, searchWidgetElement]) {
    element.classList.remove("is-resizing", "is-resize-stopped", "is-pushed");
  }
  delete document.documentElement.dataset.resizeCursor;
  document.documentElement.style.removeProperty("--resize-cursor");
  widgetResizeSize.classList.remove("is-visible");
  state.widgetResizing = null;
  if (resize?.moved) {
    clearDropPreview();
    lowerResizedWidget(resize.kind);
  }
}

// The held widget covers the shortcuts and the other widget that slide out
// from under its edge. One still on its way at release, or sent home by a
// cancel, would jump on top if the widget dropped back at once, so it stays
// raised until they land.
async function lowerResizedWidget(kind) {
  // A cancel sends the other widget home right after this call.
  await null;
  for (;;) {
    // A newer drag of the same widget keeps it raised and lowers it itself.
    if (state.widgetResizing?.kind === kind && state.widgetResizing.moved) return;
    const slides = [notesWidgetElement, searchWidgetElement, shortcutList]
      .flatMap((element) => element.getAnimations({ subtree: element === shortcutList }))
      .filter((animation) => animation.transitionProperty === "transform");
    if (!slides.length) break;
    // Look again afterwards: a newer resize may have started more slides.
    await Promise.allSettled(slides.map((animation) => animation.finished));
  }
  widgetElement(kind).classList.remove("is-resize-raised");
}

function hasSearchNewTabModifier(event, platform = globalThis.navigator?.userAgentData?.platform
    || globalThis.navigator?.platform || "") {
  const isMac = /mac/i.test(platform);
  return (isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey)
    && !event.altKey
    && !event.shiftKey
    && !event.getModifierState?.("AltGraph");
}

function isSearchNewTabShortcut(event, platform) {
  return event.key === "Enter" && hasSearchNewTabModifier(event, platform);
}

async function handleSearchSubmitKeydown(event) {
  if (event.defaultPrevented || !isSearchNewTabShortcut(event)) return;
  // The modified key must not also trigger the form's current-tab submission.
  event.preventDefault();
  if (event.isComposing || event.keyCode === 229 || event.repeat) return;
  await handleSearchSubmit(event, { openInNewTab: true });
}

// Mirrors link conventions: Cmd/Ctrl-click and middle-click open a background
// tab like Cmd/Ctrl+Enter. A plain click falls through to native submission.
async function handleSearchSubmitClick(event) {
  const middleClick = event.type === "auxclick" && event.button === 1;
  if (event.defaultPrevented || (!middleClick && !hasSearchNewTabModifier(event))) return;
  event.preventDefault();
  // A double click must not open the destination twice.
  if (event.detail > 1) return;
  await handleSearchSubmit(event, { openInNewTab: true });
}

async function handleSearchSubmit(event, { openInNewTab = false } = {}) {
  event.preventDefault();
  // A pending provider or mode save decides which engine runs, so the check
  // waits for it; otherwise it runs now, before anything else.
  if (!state.searchSelectionSaving && !searchSubmissionAllowed()) {
    showConnectedFeaturesDialog();
    return;
  }
  if (state.searchSelectionSaving) {
    try {
      const committed = await searchSelectionChangeOperation;
      if (!committed) return;
    } catch {
      return;
    }
  }
  const submission = searchWidgetSubmission(state.searchWidget, searchInput.value);
  if (!submission) return;
  // The saved provider or the consent may have changed while the save ran.
  if (!searchSubmissionAllowed()) {
    showConnectedFeaturesDialog();
    return;
  }
  if (submission.kind === "browser") {
    await openBrowserSearch(submission.text, { openInNewTab });
  } else if (openInNewTab) {
    try {
      await openBackgroundSearchTab(submission.url);
    } catch {
      showProblemNotification("Lia could not open a new tab. Try again, or press Enter to open it here.");
    }
  } else {
    window.location.assign(submission.url);
  }
}

function searchSubmissionAllowed() {
  return !searchSubmissionNeedsOnlineFeatures(state.searchWidget)
    || connectedFeaturesEnabled();
}

// Background search tabs this page opened, so the next one can go behind them
// without Lia reading the user's other tabs.
const backgroundSearchTabIds = new Set();

// Like a link opened in the background: right after Lia, behind the search
// tabs Lia already opened there. Without Lia's own tab, Chrome adds it at the
// end.
async function backgroundTabPlacement() {
  const lia = await chrome.tabs.getCurrent().catch(() => null);
  if (!lia || !Number.isInteger(lia.index)) return {};
  const taken = new Set();
  for (const id of [...backgroundSearchTabIds]) {
    const tab = await chrome.tabs.get(id).catch(() => null);
    if (!tab) backgroundSearchTabIds.delete(id);
    else if (tab.windowId === lia.windowId) taken.add(tab.index);
  }
  let index = lia.index + 1;
  while (taken.has(index)) index += 1;
  return { windowId: lia.windowId, index, openerTabId: lia.id };
}

async function openBackgroundSearchTab(url) {
  const tab = await chrome.tabs.create({ url, active: false, ...(await backgroundTabPlacement()) });
  if (Number.isInteger(tab?.id)) backgroundSearchTabIds.add(tab.id);
  return tab;
}

// chrome.search has no background disposition, so a background search runs
// in an inactive blank tab that Lia opens first.
async function openBrowserSearch(text, { openInNewTab = false } = {}) {
  if (typeof chrome.search?.query !== "function") {
    showProfileCopyNotification("Lia can't use this browser's own search.", {
      action: { label: "Choose an engine", run: openSearchConfigDialog }
    });
    return;
  }
  if (!openInNewTab) {
    try {
      const tab = await chrome.tabs.getCurrent();
      await chrome.search.query(tab?.id === undefined
        ? { text, disposition: "CURRENT_TAB" }
        : { text, tabId: tab.id });
    } catch {
      showProblemNotification("Lia could not open the search. Try again.");
    }
    return;
  }
  let tab = null;
  try {
    tab = await openBackgroundSearchTab("about:blank");
    if (await waitForTab(tab.id, (current) => current.status === "complete") === "closed") {
      backgroundSearchTabIds.delete(tab.id);
      return;
    }
    if (await runBrowserSearchInTab(text, tab.id) === "timeout") {
      throw new Error("The search did not start");
    }
  } catch {
    // Closing the blank tab first is the user's choice, not a failure.
    if (tab?.id !== undefined && !await chrome.tabs.get(tab.id).catch(() => null)) {
      backgroundSearchTabIds.delete(tab.id);
      return;
    }
    if (tab?.id !== undefined) {
      backgroundSearchTabIds.delete(tab.id);
      chrome.tabs.remove(tab.id).catch(() => {});
    }
    showProblemNotification("Lia could not open a new tab. Try again, or press Enter to open it here.");
  }
}

// Brave can accept a search for a tab that is still settling and then not run
// it, without an error, so Lia checks that the tab left about:blank and tries
// once more before giving up. Returns waitForTab's last outcome.
async function runBrowserSearchInTab(text, tabId, attempts = 2) {
  let outcome = "timeout";
  for (let attempt = 0; attempt < attempts && outcome === "timeout"; attempt += 1) {
    await chrome.search.query({ text, tabId });
    outcome = await waitForTab(tabId, (tab) => /^https?:/i.test(tab.pendingUrl || tab.url || ""));
  }
  return outcome;
}

// Resolves "matched" once the tab matches, "closed" if the tab is gone, and
// "timeout" when the time runs out.
async function waitForTab(tabId, matches, timeout = 1500, interval = 50) {
  const deadline = Date.now() + timeout;
  for (;;) {
    let tab;
    try {
      tab = await chrome.tabs.get(tabId);
    } catch {
      return "closed";
    }
    if (matches(tab)) return "matched";
    if (Date.now() >= deadline) return "timeout";
    await new Promise((resolve) => { setTimeout(resolve, interval); });
  }
}

async function startOnboarding() {
  if (state.onboardingStatus !== ONBOARDING_IN_PROGRESS) {
    await storageSet(ONBOARDING_STATUS_KEY, ONBOARDING_IN_PROGRESS);
    state.onboardingStatus = ONBOARDING_IN_PROGRESS;
  }
  showOnboardingStep("welcome");
}

function showOnboardingStep(step) {
  const steps = {
    welcome: onboardingWelcomeStep,
    setup: onboardingSetupStep,
    connected: onboardingConnectedStep,
    ready: onboardingReadyStep
  };
  for (const element of Object.values(steps)) element.hidden = true;
  const next = steps[step] || onboardingWelcomeStep;
  const titles = {
    welcome: "onboardingTitle",
    setup: "onboardingSetupTitle",
    connected: "onboardingConnectedTitle",
    ready: "onboardingReadyTitle"
  };
  onboardingDialog.setAttribute("aria-labelledby", titles[step] || titles.welcome);
  next.hidden = false;
  onboardingSetupError.hidden = true;
  onboardingConnectedError.hidden = true;

  if (step === "connected") {
    document.querySelector("#onboardingConnectedProgress").hidden = !onboardingUsedSetup;
  }
  if (step === "ready") renderOnboardingHelp();
  next.querySelector(".onboarding-body")?.scrollTo(0, 0);
  // A first open focuses the dialog itself, so a fresh install shows no focus
  // highlight. So do the steps to read before choosing, whose first control may
  // be scrolled out of view. Quick setup starts on its first control.
  if (!onboardingDialog.open) {
    showModalDialog(onboardingDialog);
    return;
  }
  requestAnimationFrame(() => {
    const target = step === "connected" || step === "ready"
      ? onboardingDialog
      : next.querySelector("button:not([disabled]), input:not([disabled])");
    target?.focus({ preventScroll: true });
  });
}

function createOnboardingDraft() {
  return {
    settings: sanitizeSettings(state.settings),
    tiles: state.tiles.map((tile) => ({ ...tile })),
    searchWidget: { ...state.searchWidget },
    notesWidget: { ...state.notesWidget },
    profilesEnabled: state.profilesEnabled
  };
}

function syncOnboardingDraftControls() {
  const input = onboardingSetupStep.querySelector(
    `input[name="onboardingTheme"][value="${onboardingDraft.settings.theme}"]`
  );
  if (input) input.checked = true;
  const glassInput = onboardingSetupStep.querySelector(
    `input[name="onboardingGlass"][value="${onboardingDraft.settings.glassMode}"]`
  );
  if (glassInput) glassInput.checked = true;
  onboardingSearchToggle.checked = onboardingDraft.searchWidget.enabled;
  const engineFragment = document.createDocumentFragment();
  for (const engine of SEARCH_ENGINES) {
    const option = document.createElement("option");
    option.value = engine.id;
    option.textContent = engine.name;
    engineFragment.append(option);
  }
  if (onboardingDraft.searchWidget.engine === CUSTOM_PROVIDER_ID) {
    const option = document.createElement("option");
    option.value = CUSTOM_PROVIDER_ID;
    option.textContent = searchProvider(onboardingDraft.searchWidget).name;
    engineFragment.append(option);
  }
  onboardingSearchEngineSelect.replaceChildren(engineFragment);
  onboardingSearchEngineSelect.value = onboardingDraft.searchWidget.engine;
  onboardingSearchEngineField.hidden = !onboardingDraft.searchWidget.enabled;
  onboardingNotesToggle.checked = onboardingDraft.notesWidget.enabled;
  onboardingProfilesToggle.checked = onboardingDraft.profilesEnabled;
}

function openOnboardingSetup() {
  if (!onboardingDraft) onboardingDraft = createOnboardingDraft();
  syncOnboardingDraftControls();
  applyOnboardingPreviewPresentation();
  showOnboardingStep("setup");
}

function prepareOnboardingDraftFromControls({ choices = null, profile = state.activeProfile } = {}) {
  if (!profile) return null;
  const settings = sanitizeSettings({
    ...profile.settings,
    theme: choices ? choices.settings.theme : onboardingSetupStep.querySelector('input[name="onboardingTheme"]:checked')?.value,
    glassMode: choices ? choices.settings.glassMode : onboardingSetupStep.querySelector('input[name="onboardingGlass"]:checked')?.value
  });
  let tiles = profile.tiles.map((tile) => ({ ...tile }));
  let searchWidget = sanitizeSearchWidget({
    ...profile.searchWidget,
    engine: choices ? choices.searchWidget.engine : onboardingSearchEngineSelect.value || profile.searchWidget.engine,
    enabled: choices ? choices.searchWidget.enabled : onboardingSearchToggle.checked
  }, settings);
  let notesWidget = sanitizeNotesWidget({
    ...profile.notesWidget,
    enabled: choices ? choices.notesWidget.enabled : onboardingNotesToggle.checked
  }, settings);

  if (searchWidget.enabled && !profile.searchWidget.enabled) {
    const placement = findRectanglePlacement(
      tiles,
      searchWidget,
      notesCellKeys(notesWidget),
      settings,
      searchWidget.width,
      SEARCH_WIDGET_HEIGHT
    );
    if (!placement) return null;
    tiles = placement.tiles;
    searchWidget = placement.widget;
  }
  if (notesWidget.enabled && !profile.notesWidget.enabled) {
    const placement = findRectanglePlacement(
      tiles,
      notesWidget,
      searchCellKeys(searchWidget),
      settings,
      notesWidget.width,
      notesWidget.height
    );
    if (!placement) return null;
    tiles = placement.tiles;
    notesWidget = placement.widget;
  }
  return {
    settings,
    tiles,
    searchWidget,
    notesWidget,
    profilesEnabled: choices ? choices.profilesEnabled : onboardingProfilesToggle.checked
  };
}

function applyOnboardingPreviewPresentation() {
  if (!onboardingDraft) return;
  const preview = onboardingDraft;
  document.documentElement.dataset.theme = preview.settings.theme;
  document.documentElement.dataset.glass = preview.settings.glassMode;
  applyStartupBackgroundColor(preview.settings);
  const prefersDark = resolveEffectiveTheme(
    preview.settings.theme,
    preferredColorScheme?.matches === true
  ) === "dark";
  applyTileLabelColor(resolveLabelColor(preview.settings, { prefersDark }));

  searchWidgetElement.hidden = !preview.searchWidget.enabled;
  if (preview.searchWidget.enabled) {
    const { cell, gap } = gridMetrics();
    applySearchWidgetSize(preview.searchWidget);
    positionSearchWidgetPixels(
      searchWidgetElement,
      preview.searchWidget.x * (cell + gap),
      preview.searchWidget.y * (cell + gap)
    );
  }
  notesWidgetElement.hidden = !preview.notesWidget.enabled;
  if (preview.notesWidget.enabled) {
    const { cell, gap } = gridMetrics();
    applyNotesAppearance(preview.notesWidget, preview.settings.glassMode);
    applyNotesWidgetSize(preview.notesWidget);
    notesWidgetElement.style.setProperty("--notes-x", `${preview.notesWidget.x * (cell + gap)}px`);
    notesWidgetElement.style.setProperty("--notes-y", `${preview.notesWidget.y * (cell + gap)}px`);
  }
  profilesContainer.hidden = !preview.profilesEnabled;
}

function restoreCommittedOnboardingPresentation() {
  applyTheme();
  applyGlassMode();
  renderSearchWidget();
  renderNotesWidget({ preserveDraft: true });
  updateProfilesVisibility();
}

function discardOnboardingDraft() {
  onboardingDraft = null;
  restoreCommittedOnboardingPresentation();
}

function handleOnboardingPreviewChange() {
  const previousDraft = onboardingDraft;
  const candidate = prepareOnboardingDraftFromControls();
  if (!candidate) {
    onboardingDraft = previousDraft;
    syncOnboardingDraftControls();
    onboardingSetupError.textContent = "There isn't enough grid space for these widgets.";
    onboardingSetupError.hidden = false;
    return;
  }
  onboardingDraft = candidate;
  onboardingSearchEngineField.hidden = !candidate.searchWidget.enabled;
  onboardingSetupError.hidden = true;
  applyOnboardingPreviewPresentation();
}

function openOnboardingImport() {
  discardOnboardingDraft();
  onboardingConnectedBackStep = "welcome";
  importReturnToOnboarding = true;
  onboardingDialog.close();
  openImportDialog("config");
}

async function applyOnboardingSetup() {
  const candidate = onboardingDraft || prepareOnboardingDraftFromControls();
  if (!candidate) return;
  const profileId = state.activeProfileId;
  const controls = [...onboardingSetupStep.querySelectorAll("button, input, select")];
  const restoreFocus = focusKeeper(controls);
  controls.forEach((control) => { control.disabled = true; });
  const superseded = () => {
    throw namedError("StorageConflictError", "Lia changed before these choices could be saved. Review the current setup and try again.", "onboarding-superseded");
  };
  try {
    await enqueueActiveProfileSave(async () => {
      const profile = state.activeProfile;
      if (!profile || profile.id !== profileId) return superseded();
      const rebased = prepareOnboardingDraftFromControls({ choices: candidate, profile });
      if (!rebased) throw new Error("These widgets no longer fit the current grid. Review the setup choices and try again.");
      const { settings, tiles, searchWidget, notesWidget, profilesEnabled } = rebased;
      const before = widgetLayoutOf(profile);
      const nextProfile = { ...profile, settings, tiles, searchWidget, notesWidget };
      assertActiveProfileWithinStorageLimit({ settings, tiles, searchWidget, notesWidget });
      const nextSummaries = profileSummariesWithRecords([nextProfile], state.profiles);
      assertProfileSummariesWithinStorageLimit(nextSummaries);
      await persistProfileStorage({
        [profileRecordKey(profile.id)]: nextProfile,
        [HOT_PROFILE_RECORD_KEY]: nextProfile,
        [PROFILES_INDEX_KEY]: profileIndexValue(nextSummaries),
        [PROFILES_ENABLED_KEY]: profilesEnabled
      }, { baselineProfiles: [profile] });
      state.activeProfile = nextProfile;
      state.profiles = nextSummaries;
      state.settings = { ...settings };
      state.tiles = tiles;
      state.searchWidget = searchWidget;
      state.notesWidget = notesWidget;
      state.notesDraft = notesWidget.text;
      state.profilesEnabled = profilesEnabled;
      applyTheme();
      applyGlassMode();
      syncSettingsToUI();
      updateProfilesVisibility();
      updateGridLayout();
      renderTiles();
      renderSearchWidget();
      renderNotesWidget({ syncDraft: true });
      // Turning Search or Notes on here moves shortcuts as the same toggle in
      // Settings does, so they get the same moved marks.
      markShortcutsMovedSince(before, profileId);
      onboardingUsedSetup = true;
      onboardingConnectedBackStep = "setup";
      showOnboardingStep("connected");
    }, superseded);
  } catch (error) {
    restoreCommittedOnboardingPresentation();
    onboardingSetupError.textContent = error?.name === "StorageConflictError" || error?.name === "DataLimitError"
      ? error.message
      : "Lia could not save these choices. Try again.";
    onboardingSetupError.hidden = false;
    throw error;
  } finally {
    controls.forEach((control) => { control.disabled = false; });
    restoreFocus();
  }
}

async function chooseOnboardingConnection(consent) {
  const restoreFocus = focusKeeper([localOnboardingButton, connectedOnboardingButton]);
  localOnboardingButton.disabled = true;
  connectedOnboardingButton.disabled = true;
  onboardingConnectedError.hidden = true;
  const saved = await setConnectedFeaturesConsent(consent, {
    errorElement: onboardingConnectedError
  });
  localOnboardingButton.disabled = false;
  connectedOnboardingButton.disabled = false;
  restoreFocus();
  if (!saved) return;
  onboardingReadyMessage.textContent = consent === CONNECTED_FEATURES_DECLINED
    ? localOnlyReadyMessage()
    : "";
  onboardingReadyMessage.hidden = !onboardingReadyMessage.textContent;
  showOnboardingStep("ready");
}

function localOnlyReadyMessage() {
  const widget = state.searchWidget;
  const off = "Online features are off. You can enable them in Settings.";
  if (!widget.enabled) return off;
  return usesBrowserSearch(widget)
    ? `${off} Search still uses your browser's search engine.`
    : `${off} Until then, Search works only with Browser default.`;
}

async function finishOnboarding() {
  finishOnboardingButton.disabled = true;
  takeTourButton.disabled = true;
  try {
    await storageSet(ONBOARDING_STATUS_KEY, ONBOARDING_COMPLETED);
    state.onboardingStatus = ONBOARDING_COMPLETED;
    state.shouldShowOnboarding = false;
    onboardingDialog.close();
  } finally {
    finishOnboardingButton.disabled = false;
    takeTourButton.disabled = false;
  }
}

// ── Tour ──────────────────────────────────────────────────────────────────
//
// An optional bar after setup gives one instruction at a time on the user's
// own page. It exists only in this page: nothing about it is stored, and a
// reload ends it. Each action goes through its ordinary path, and syncTour
// compares what was committed with where the step started, so a failed or
// cancelled action never counts.
const TOUR_STEP_DONE_MS = 900;
// A press meant for the finished step's Next must not skip the step that just
// replaced it.
const TOUR_ADVANCE_GUARD_MS = 500;
let tour = null;

async function takeTour() {
  await finishOnboarding();
  startTour();
}

// The tour takes keyboard focus instead of whatever opened the sheet.
function startTourFromKeyboardHelp() {
  dialogOpeners.delete(keyboardHelpDialog);
  keyboardHelpDialog.close();
  startTour();
  if (!tourBar.contains(document.activeElement)) tourNextButton.focus({ preventScroll: true });
}

function startTour() {
  clearSelection({ announce: false });
  tour = { step: "", shown: 0, done: false, timer: 0, adding: false, copyKey: "", targets: [], advancedAt: -Infinity };
  document.body.classList.add("has-tour");
  tourBar.hidden = false;
  showTourStep(firstTourStep(tourContext()));
  renderEmptyProfileHint();
}

function endTour() {
  if (!tour) return;
  const hadFocus = tourBar.contains(document.activeElement);
  clearTimeout(tour.timer);
  setTourTargets([]);
  tour = null;
  tourBar.hidden = true;
  tourAddInput.value = "";
  clearFieldError(tourAddInput);
  document.body.classList.remove("has-tour");
  renderEmptyProfileHint();
  scheduleControlBarHide();
  // Hiding the focused button would drop keyboard focus to the page.
  if (hadFocus) (gridTabStopLink() || addButton).focus({ preventScroll: true });
}

function tourContext() {
  const { columns, rows } = gridBounds();
  return {
    shortcutCount: state.tiles.length,
    search: state.searchWidget.enabled && columns > MIN_SEARCH_WIDGET_WIDTH,
    notes: state.notesWidget.enabled && Math.max(columns, rows) > MIN_NOTES_WIDGET_SIZE
  };
}

function showTourStep(step) {
  clearTimeout(tour.timer);
  // The next step starts from a page with nothing selected. Clearing renders
  // the selection, which must not advance the step being left a second time.
  tour.done = true;
  if (tour.step === "group") clearSelection({ announce: false });
  tour.step = step;
  tour.done = false;
  tour.shown += 1;
  setTourBaseline();
  tourBar.classList.toggle("is-finish", step === TOUR_FINISH);
  tourBar.classList.remove("is-step-done");
  tourAddForm.hidden = step !== "add";
  clearFieldError(tourAddInput);
  syncTour();
  if (step === "add") tourAddInput.focus({ preventScroll: true });
}

// What the step's result is compared with.
function setTourBaseline() {
  tour.profileId = state.activeProfileId;
  tour.positions = positionsOf(state.tiles);
  tour.shortcutIds = new Set(state.tiles.map(({ id }) => id));
  tour.widgetSizes = tourWidgetSizes();
  tour.background = tourBackground();
}

function tourWidgetSizes() {
  const notes = notesWidgetSize(state.notesWidget);
  return `${searchWidgetWidth(state.searchWidget)}:${notes.width}x${notes.height}`;
}

function tourBackground() {
  const { bgType, bgVal, defaultBgTexture, bgTexture } = sanitizeSettings(state.activeProfile?.settings);
  return JSON.stringify([bgType, bgVal, defaultBgTexture, bgTexture]);
}

// Image starts with nothing chosen, which leaves the page blank.
function tourBackgroundChanged() {
  return tour.background !== tourBackground() && Boolean(state.activeProfile.settings.bgVal);
}

function tourAddedCount() {
  return state.tiles.filter(({ id }) => !tour.shortcutIds.has(id)).length;
}

// Runs after every commit or render that a step can depend on.
function syncTour() {
  if (!tour?.step || tour.done) return;
  // Another profile's shortcuts are a new starting point, not a result.
  if (tour.profileId !== state.activeProfileId) setTourBaseline();
  if (!tourStepAvailable(tour.step, tourContext())) {
    showTourStep(nextTourStep(tour.step, tourContext()));
    return;
  }
  const finished = tourStepFinished();
  tour.positions = positionsOf(state.tiles);
  renderTour();
  if (finished) completeTourStep();
}

function tourStepFinished() {
  if (tour.step === "swap") return swapHappened(tour.positions, positionsOf(state.tiles));
  if (tour.step === "group") return groupMoved(tour.positions, positionsOf(state.tiles), selectedTileIds());
  if (tour.step === "resize") return tour.widgetSizes !== tourWidgetSizes();
  // Adding sites and trying backgrounds go on until the user selects Next.
  return false;
}

function completeTourStep() {
  tour.done = true;
  setTourTargets([]);
  tourBar.classList.add("is-step-done");
  tour.skips = false;
  tourNextButton.textContent = "Next";
  const { step } = tour;
  tour.timer = setTimeout(() => {
    if (tour?.step !== step) return;
    showTourStep(nextTourStep(step, tourContext()));
    tour.advancedAt = performance.now();
  }, TOUR_STEP_DONE_MS);
}

function renderTour() {
  const { step } = tour;
  const context = tourContext();
  if (step !== TOUR_FINISH) tourCount.textContent = tourProgressLabel(step, tour.shown, context);
  const copy = tourInstruction(step, {
    search: context.search,
    selected: state.selection.size,
    settingsOpen: !settingsMenu.hidden,
    background: backgroundTypeChoice(state.settings.bgType)
  });
  // The text is announced when it changes, so an equal one is left alone.
  const copyKey = JSON.stringify(copy);
  if (copyKey !== tour.copyKey) {
    tour.copyKey = copyKey;
    tourText.replaceChildren();
    appendKeyboardHelpParts(tourText, copy.map(tourCopyPart));
  }
  const added = step === "add" ? tourAddedCount() : 0;
  const changed = added > 0 || (step === "background" && tourBackgroundChanged());
  const enough = step === "add" ? added >= TOUR_ENOUGH_SHORTCUTS : changed;
  tour.skips = !changed && step !== TOUR_FINISH;
  tourNextButton.textContent = step === TOUR_FINISH ? "Done" : changed ? "Next" : "Skip step";
  tourNextButton.classList.toggle("primary", enough || step === TOUR_FINISH);
  tourNextButton.classList.toggle("ghost", tour.skips);
  tourAddButton.classList.toggle("primary", !enough);
  setTourTargets(tourTargets(context));
  if (step === "background") applyControlBarAutoHide();
}

function tourCopyPart(part) {
  if (typeof part === "string") return part;
  if (part.keys) {
    return keyboardHelpKeyParts(findKeyboardHelpRow(part.keys), platformKind(currentPlatform()))[0];
  }
  const label = document.createElement("strong");
  label.className = "keep-together";
  if (part.icon === "settings") label.append(settingsButton.querySelector("svg").cloneNode(true));
  label.append(part.label);
  return label;
}

function tourTargets(context) {
  if (tour.step === "swap") {
    return [...state.tiles]
      .sort((left, right) => left.y - right.y || left.x - right.x)
      .slice(0, 2)
      .map(({ id }) => tileElements.get(id));
  }
  if (tour.step === "resize") return [context.search ? searchForm : notesWidgetElement];
  if (tour.step === "background") {
    if (settingsMenu.hidden) return [settingsButton];
    const type = backgroundTypeChoice(state.settings.bgType);
    if (type === "image") return [document.querySelector("#bgImageField")];
    return [document.querySelector(`${type === "solid" ? "#bgSolidOptions" : "#bgGradientOptions"} .settings-row`)];
  }
  return [];
}

// The outline is a class on the control itself, so it follows every move.
function setTourTargets(targets) {
  const next = targets.filter(Boolean);
  for (const element of tour.targets) {
    if (!next.includes(element)) element.classList.remove("is-tour-target");
  }
  for (const element of next) {
    if (element.classList.contains("is-tour-target")) continue;
    element.classList.add("is-tour-target");
    revealTileElement(element);
  }
  tour.targets = next;
}

// The Settings button must stay in view while the tour points at it.
function tourHoldsControlBar() {
  return tour?.step === "background";
}

async function continueTour() {
  if (!tour || (tour.skips && performance.now() - tour.advancedAt < TOUR_ADVANCE_GUARD_MS)) return;
  if (tour.step === TOUR_FINISH) {
    endTour();
    return;
  }
  // Next keeps an address that was typed but not added yet. Skip step doesn't.
  if (tour.step === "add" && tourAddedCount() && tourAddInput.value.trim()) {
    const { step } = tour;
    if (!await addTourSites() || tour?.step !== step) return;
  }
  tourAddInput.value = "";
  showTourStep(nextTourStep(tour.step, tourContext()));
}

// A single-line field joins pasted lines into one word.
function pasteTourSites(event) {
  const text = event.clipboardData?.getData("text/plain") || "";
  if (!/[\r\n]/.test(text)) return;
  event.preventDefault();
  tourAddInput.setRangeText(splitAddresses(text).join(" "), tourAddInput.selectionStart, tourAddInput.selectionEnd, "end");
  clearFieldError(tourAddInput);
}

// The rows under Search, or where Search would be when it is off.
function tourShortcutBand() {
  const { searchWidget } = state;
  if (!searchWidget.enabled) {
    return { ...defaultSearchPosition(gridBounds()), width: DEFAULT_SEARCH_WIDGET_WIDTH };
  }
  return { x: searchWidget.x, y: searchWidget.y + SEARCH_WIDGET_HEIGHT, width: searchWidgetWidth(searchWidget) };
}

// Adds every address in the field that can be added and leaves the others
// there with the reason. Returns whether nothing was left.
async function addTourSites() {
  if (!tour || tour.adding) return false;
  const typed = tourAddInput.value;
  const addresses = splitAddresses(typed);
  if (!addresses.length) {
    tourAddInput.focus({ preventScroll: true });
    return true;
  }
  tour.adding = true;
  try {
    const occupied = occupiedGridPositions();
    const bounds = gridBounds();
    const band = tourShortcutBand();
    const knownUrls = new Set(state.tiles.map((tile) => canonicalShortcutUrl(tile.url)));
    const additions = [];
    const left = [];
    let problem = "";
    for (const address of addresses) {
      const url = canonicalShortcutUrl(address);
      let reason = isSiteName(address) ? siteNameProblem(address, { alone: addresses.length === 1 }) : shortcutUrlProblem(url, MAX_URL_LENGTH);
      if (!reason && knownUrls.has(url)) reason = `${titleFromUrl(parseUrl(url))} is already on this page.`;
      const position = reason ? null : cellUnder(band, occupied, bounds) || findAvailablePositionInSet(occupied);
      if (!reason && !position) reason = gridFullAdvice();
      if (reason) {
        left.push(address);
        problem ||= reason;
        continue;
      }
      occupied.add(positionKey(position.x, position.y));
      knownUrls.add(url);
      additions.push(createTileFromUrl(parseUrl(url), position, url));
    }
    if (additions.length) {
      const nextTiles = [...state.tiles, ...additions];
      assertActiveProfileWithinStorageLimit({ tiles: nextTiles });
      if (await saveTiles(nextTiles) === false) return false;
      const committed = additions.map((tile) => findTile(tile.id)).filter(Boolean);
      markNewShortcuts(committed.map((tile) => tile.id));
      updateGridLayout();
      renderChangedTiles(additions);
      void refineShortcutTitles(committed).catch(reportStorageChangeError);
      revealTileElement(tileElements.get(additions[0].id));
    }
    // Keep what was typed while the shortcuts were being saved.
    const newer = tourAddInput.value.startsWith(typed) ? tourAddInput.value.slice(typed.length).trim() : tourAddInput.value;
    tourAddInput.value = [...left, newer].filter(Boolean).join(" ");
    if (problem) setFieldError(tourAddInput, problem);
    // The user may have moved on to another field while the save ran.
    const focused = document.activeElement;
    if (tour?.step === "add" && (focused === document.body || tourBar.contains(focused))) {
      tourAddInput.focus({ preventScroll: true });
    }
    return !problem;
  } finally {
    if (tour) tour.adding = false;
  }
}

function connectedFeaturesEnabled() {
  return connectedFeaturesAreEnabled(state.connectedFeaturesConsent);
}

function syncConnectedFeaturesToUI() {
  if (!connectedFeaturesToggle) return;
  connectedFeaturesToggle.checked = connectedFeaturesEnabled();
  connectedFeaturesToggle.disabled = false;
}

function showConnectedFeaturesDialog() {
  connectedFeaturesError.hidden = true;
  connectedFeaturesError.textContent = "";
  showModalDialog(connectedFeaturesDialog, { focus: declineConnectedFeaturesButton });
}

function stopConnectedFeatureWork() {
  cancelTitleFetch();
  for (const controller of state.shortcutTitleControllers) controller.abort();
  editorIconPreviewRequestId += 1;
  clearTimeout(editorIconPreviewDebounceTimer);
  editorIconPreviewDebounceTimer = 0;
  state.iconViewGeneration += 1;
  for (const request of state.iconFetchQueue.splice(0)) {
    request.obsolete = true;
    state.pendingIconRequests?.delete(request.url);
    state.pendingIconUrls.delete(request.url);
    settleIconRequest(request, "cancelled");
  }
  for (const request of state.activeIconRequests.values()) {
    request.obsolete = true;
    request.controller?.abort();
  }
  state.backgroundValidationRequestId += 1;
  state.backgroundFetchController?.abort();
  state.backgroundFetchController = null;
  syncEditorIconAction();
}

function refreshConnectedTileIcons(onlyUrls = null) {
  if (!connectedFeaturesEnabled()) return;
  for (const tile of state.tiles) {
    if (!isHttpUrl(tile.image) || (onlyUrls && !onlyUrls.has(tile.image))) continue;
    const element = tileElements.get(tile.id);
    const icon = element ? tileChild(element, ".icon-art") : null;
    if (icon) applyIconToElement(icon, tile.image);
  }
}

async function setConnectedFeaturesConsent(candidate, { errorElement = connectedFeaturesError } = {}) {
  const consent = sanitizeConnectedFeaturesConsent(candidate);
  if (!consent || consent === state.connectedFeaturesConsent) {
    if (consent && connectedFeaturesDialog.open) connectedFeaturesDialog.close();
    syncConnectedFeaturesToUI();
    return Boolean(consent);
  }
  const restoreFocus = focusKeeper([connectedFeaturesToggle, acceptConnectedFeaturesButton, declineConnectedFeaturesButton]);
  connectedFeaturesToggle.disabled = true;
  acceptConnectedFeaturesButton.disabled = true;
  declineConnectedFeaturesButton.disabled = true;
  errorElement.hidden = true;
  try {
    await storageSet(CONNECTED_FEATURES_CONSENT_KEY, consent);
    state.connectedFeaturesConsent = consent;
    syncConnectedFeaturesToUI();
    if (consent === CONNECTED_FEATURES_DECLINED) {
      stopConnectedFeatureWork();
    } else {
      renderBackground();
      renderTiles();
      refreshConnectedTileIcons();
      updateFaviconPreview();
    }
    if (connectedFeaturesDialog.open) connectedFeaturesDialog.close();
    return true;
  } catch (error) {
    syncConnectedFeaturesToUI();
    // The dialog shows the failure itself. Turned off in Settings, there is no
    // dialog to show it in.
    if (errorElement.closest("dialog").open) {
      console.error(error);
      errorElement.textContent = "Lia could not save this choice. Try again.";
      errorElement.hidden = false;
    } else {
      reportStorageChangeError(error);
    }
    return false;
  } finally {
    connectedFeaturesToggle.disabled = false;
    acceptConnectedFeaturesButton.disabled = false;
    declineConnectedFeaturesButton.disabled = false;
    restoreFocus();
  }
}

// A click event, not change: only a click reports whether the keyboard
// (detail 0) or a pointer toggled the switch, which the dialog's close needs.
function handleConnectedFeaturesToggle(event) {
  if (connectedFeaturesToggle.checked && !connectedFeaturesEnabled()) {
    connectedFeaturesToggle.checked = false;
    rememberDialogOpener(connectedFeaturesDialog, event, connectedFeaturesToggle);
    showConnectedFeaturesDialog();
    return;
  }
  // The native checkbox has already toggled. Restore the committed value until
  // storage succeeds so the control never gets ahead of authoritative state.
  connectedFeaturesToggle.checked = connectedFeaturesEnabled();
  void setConnectedFeaturesConsent(CONNECTED_FEATURES_DECLINED);
}

function handleSearchModeClick(event, mode) {
  if (mode === state.searchWidget.mode) {
    if (!searchProviderMenu.hidden && searchProviderMenu.dataset.mode === mode) {
      closeSearchProviderMenu();
      if (event.detail > 0) searchInput.focus({ preventScroll: true });
      return;
    }
    openSearchProviderMenu(mode);
    return;
  }
  closeSearchProviderMenu();
  searchSelectionChangeOperation = handleSearchModeChange(mode);
  // Keyboard-generated clicks use detail 0, so keep their normal button-focus behavior.
  if (event.detail > 0) {
    searchInput.focus({ preventScroll: true });
  }
}

async function handleSearchModeChange(mode) {
  if (state.searchSelectionSaving) return false;
  if (mode === state.searchWidget.mode) return true;
  if (mode !== "search" && mode !== "chat") return false;
  const candidate = sanitizeSearchWidget({
    ...state.searchWidget,
    mode
  }, gridBounds());

  state.searchSelectionSaving = true;
  renderSearchWidget();
  try {
    const committed = await persistSearchLayout((profile) => ({
      searchWidget: { ...profile.searchWidget, mode: candidate.mode }
    }));
    return committed;
  } finally {
    state.searchSelectionSaving = false;
    renderSearchWidget();
  }
}

function handleSearchProviderClick(event) {
  const option = event.target.closest(".search-provider-option");
  if (!option || !searchProviderMenu.contains(option)) return;
  const mode = searchProviderMenu.dataset.mode;
  const providerId = option.dataset.providerId;
  closeSearchProviderMenu();
  searchInput.focus({ preventScroll: true });
  searchSelectionChangeOperation = handleSearchProviderChange(mode, providerId);
}

async function handleSearchProviderChange(mode, providerId) {
  if (state.searchSelectionSaving || mode !== state.searchWidget.mode) return false;
  const available = searchProviderOptions(mode).some((provider) => provider.id === providerId);
  if (!available) return false;
  const field = mode === "chat" ? "chatbot" : "engine";
  if (providerId === state.searchWidget[field]) return true;
  const candidate = sanitizeSearchWidget({
    ...state.searchWidget,
    [field]: providerId
  }, gridBounds());

  state.searchSelectionSaving = true;
  renderSearchWidget();
  try {
    return await persistSearchLayout((profile) => ({
      searchWidget: { ...profile.searchWidget, [field]: candidate[field] }
    }));
  } finally {
    state.searchSelectionSaving = false;
    renderSearchWidget();
  }
}

function openSearchConfigDialog(event) {
  rememberDialogOpener(searchConfigDialog, event, searchConfigButton, { fallback: () => searchInput });
  if (!state.searchProviderOptionsPopulated) {
    populateSearchProviderOptions();
    state.searchProviderOptionsPopulated = true;
  }
  searchEngineSelect.value = state.searchWidget.engine;
  chatbotSelect.value = state.searchWidget.chatbot;
  initializeCustomProviderInputs(
    "search",
    state.searchWidget.customSearchName,
    state.searchWidget.customSearchUrl
  );
  initializeCustomProviderInputs(
    "chatbot",
    state.searchWidget.customChatbotName,
    state.searchWidget.customChatbotUrl
  );
  updateCustomProviderFields();
  showModalDialog(searchConfigDialog);
  openWidgetSizeEditor("search");
}

function handleSearchConfigClick(event) {
  if (state.suppressNextSearchConfigClick) {
    state.suppressNextSearchConfigClick = false;
    event.preventDefault();
    return;
  }
  openSearchConfigDialog(event);
}

function closeSearchConfigDialog() {
  if (searchConfigForm.dataset.saving === "true") return;
  searchConfigDialog.close();
}

// Search and chat mode belongs to the switch on the widget, not to this
// dialog, so Restore defaults leaves it as it is.
function resetSearchConfigForm() {
  searchEngineSelect.value = DEFAULT_SEARCH_ENGINE;
  chatbotSelect.value = DEFAULT_CHATBOT;
  updateCustomProviderFields();
  restoreDefaultWidgetSize("search");
}

async function handleSearchConfigSave(event) {
  event.preventDefault();
  if (searchConfigForm.dataset.saving === "true") return;
  clearDialogError(searchConfigDialog);
  if (!validateCustomProviderInput("search") || !validateCustomProviderInput("chatbot")) return;
  const customSearchSelected = searchEngineSelect.value === CUSTOM_PROVIDER_ID;
  const customChatbotSelected = chatbotSelect.value === CUSTOM_PROVIDER_ID;
  const candidate = sanitizeSearchWidget({
    ...state.searchWidget,
    engine: searchEngineSelect.value,
    chatbot: chatbotSelect.value,
    customSearchName: customSearchSelected
      ? customSearchNameInput.value
      : state.searchWidget.customSearchName,
    customSearchUrl: customSearchSelected
      ? customSearchUrlInput.value
      : state.searchWidget.customSearchUrl,
    customChatbotName: customChatbotSelected
      ? customChatbotNameInput.value
      : state.searchWidget.customChatbotName,
    customChatbotUrl: customChatbotSelected
      ? customChatbotUrlInput.value
      : state.searchWidget.customChatbotUrl
  }, gridBounds());

  const restoreFocus = focusKeeper([saveSearchConfigButton]);
  searchConfigForm.dataset.saving = "true";
  saveSearchConfigButton.disabled = true;
  resetSearchConfigButton.disabled = true;
  try {
    // The layout writer, because a resize can also move Notes.
    const committed = await persistUndoableWidgetLayout("search", persistWidgetLayout, (profile) => {
      const resized = preparedWidgetSize("search", profile);
      const { x, y, width } = resized?.widget || profile.searchWidget;
      return {
        tiles: resized?.tiles,
        searchWidget: { ...candidate, enabled: profile.searchWidget.enabled, x, y, width },
        notesWidget: resized?.push ? { ...profile.notesWidget, x: resized.peer.x, y: resized.peer.y } : undefined
      };
    });
    if (!committed) return;
    endWidgetSizeDraft("search");
    renderTiles();
    renderSearchWidget();
    renderNotesWidget();
    searchConfigDialog.close();
  } finally {
    searchConfigForm.dataset.saving = "false";
    saveSearchConfigButton.disabled = false;
    resetSearchConfigButton.disabled = false;
    restoreFocus();
  }
}

function handleSearchPointerDown(event) {
  if (event.button !== 0 || !state.searchWidget.enabled
      || state.dragging || state.searchDragging || state.notesDragging || state.widgetResizing || state.selectionGesture) return;
  state.searchDragging = {
    ...widgetDragOrigin(state.searchWidget),
    pointerId: event.pointerId,
    pointerX: event.clientX,
    pointerY: event.clientY,
    scrollLeft: boardWrap.scrollLeft,
    scrollTop: boardWrap.scrollTop
  };
  document.addEventListener("pointermove", handleSearchPointerMove);
  document.addEventListener("pointerup", handleSearchPointerUp);
  document.addEventListener("pointercancel", handleSearchPointerCancel);
}

function handleSearchPointerMove(event) {
  const drag = state.searchDragging;
  if (!drag || event.pointerId !== drag.pointerId) return;
  drag.clientX = event.clientX;
  drag.clientY = event.clientY;
  if (!drag.moved && Math.abs(event.clientX - drag.pointerX) + Math.abs(event.clientY - drag.pointerY) > 6) {
    rebaseDragScroll(drag);
    liftSearch(drag);
  }
  if (!drag.moved) return;
  event.preventDefault();
  trackDragAutoScroll(drag, event.clientX, event.clientY);
  const { dx, dy } = boardDragOffset(drag, event);
  moveHeldSearch(drag, dx, dy);
}

function liftSearch(drag) {
  drag.moved = true;
  searchWidgetElement.classList.add("dragging");
  searchWidgetElement.classList.toggle("is-keyboard-held", Boolean(drag.keyboard));
  closeFlyoutsForDrag();
}

// Shows Search held at an offset in grid pixels from where its drag started.
function moveHeldSearch(drag, dx, dy) {
  positionSearchWidgetPixels(searchWidgetElement, drag.pixelX + dx, drag.pixelY + dy);
  updateSearchDropPreview(drag, dx, dy);
}

async function handleSearchPointerUp(event) {
  const drag = state.searchDragging;
  if (!drag || event.pointerId !== drag.pointerId) return;
  await holdShortcutMovePreview(() => finishSearchDrag(event, drag));
}

async function finishSearchDrag(event, drag) {
  stopSearchDrag();
  if (!drag.moved) return;

  event.preventDefault();
  state.suppressNextSearchConfigClick = true;
  setTimeout(() => {
    state.suppressNextSearchConfigClick = false;
  }, 0);
  const { dx, dy } = boardDragOffset(drag, event);
  await dropSearchAt(searchDragTarget(drag, dx, dy));
}

async function dropSearchAt(target, options) {
  const drop = prepareSearchDrop(
    state.tiles,
    state.searchWidget,
    notesCellKeys(state.notesWidget),
    target,
    gridBounds()
  );
  if (!drop) {
    renderSearchWidget();
    return;
  }

  try {
    const committed = await persistUndoableWidgetLayout("search", persistSearchLayout, (profile) => prepareSearchDrop(
      profile.tiles, profile.searchWidget, notesCellKeys(profile.notesWidget), target, gridBounds()
    ), options);
    if (!committed) return;
    renderTiles();
  } finally {
    renderSearchWidget();
  }
}

function handleSearchPointerCancel(event) {
  if (!state.searchDragging || (event && event.pointerId !== state.searchDragging.pointerId)) return;
  stopSearchDrag();
  renderSearchWidget();
}

function stopSearchDrag() {
  document.removeEventListener("pointermove", handleSearchPointerMove);
  document.removeEventListener("pointerup", handleSearchPointerUp);
  document.removeEventListener("pointercancel", handleSearchPointerCancel);
  stopDragAutoScroll();
  searchWidgetElement.classList.remove("dragging", "is-keyboard-held");
  clearDropPreview({ landed: true });
  state.searchDragging = null;
}

function searchDragTarget(drag, dx, dy) {
  const { cell, gap } = gridMetrics();
  const stride = cell + gap;
  return {
    x: Math.round((drag.pixelX + dx) / stride),
    y: Math.round((drag.pixelY + dy) / stride)
  };
}

function updateSearchDropPreview(drag, dx, dy) {
  const target = searchDragTarget(drag, dx, dy);
  const targetKey = `${target.x}:${target.y}`;
  if (drag.previewTargetKey === targetKey) return;
  drag.previewTargetKey = targetKey;
  const bounds = gridBounds();
  const fits = searchPositionFits(target, bounds, state.searchWidget.width);
  const drop = fits
    ? prepareSearchDrop(
      state.tiles,
      state.searchWidget,
      notesCellKeys(state.notesWidget),
      target,
      bounds
    )
    : null;
  const valid = Boolean(drop)
    || (target.x === state.searchWidget.x && target.y === state.searchWidget.y);
  drag.dropTarget = valid ? target : null;
  renderEmptyProfileHint();
  showDropPreview({
    target: fits ? target : null,
    width: state.searchWidget.width,
    height: SEARCH_WIDGET_HEIGHT,
    valid,
    shape: "search",
    render: false
  });
  previewShortcutMoves(drop?.changedTiles || []);
}

/**
 * Applies an icon to a DOM element, serving from cache when available and
 * triggering a background refresh when the entry is missing or stale.
 * @param {HTMLElement} el - The icon element to update
 * @param {string} imageUrl - The image URL to cache/display
 */
function indexRemoteIconElement(el, url) {
  let elements = state.remoteIconElements.get(url);
  if (!elements) {
    elements = new Set();
    state.remoteIconElements.set(url, elements);
  }
  elements.add(el);
}

function unindexRemoteIconElement(el) {
  const url = el.dataset.remoteIconUrl;
  if (!url) return;
  const elements = state.remoteIconElements.get(url);
  if (!elements) return;
  elements.delete(el);
  if (!elements.size) state.remoteIconElements.delete(url);
}

// data-remote-icon-url assignments go through these helpers so the reverse
// index stays in sync. Readers tolerate staleness via element.isConnected and
// re-check the dataset, so a missed helper call cannot silently serve stale
// work; it would only be filtered at read time.
function setRemoteIconUrl(el, url) {
  if (el.dataset.remoteIconUrl === url) return;
  unindexRemoteIconElement(el);
  el.dataset.remoteIconUrl = url;
  indexRemoteIconElement(el, url);
}

function clearRemoteIconUrl(el) {
  unindexRemoteIconElement(el);
  delete el.dataset.remoteIconUrl;
}

function clearIconAtlasStyles(el) {
  delete el.dataset.iconAtlasFingerprint;
  el.style.backgroundSize = "";
  el.style.backgroundPosition = "";
}

function applyActiveIconAtlasToElement(el, imageUrl, iconSize = state.activeIconAtlas?.plan.iconSize) {
  const atlas = state.activeIconAtlas;
  const cell = atlas?.cellByUrl.get(imageUrl);
  if (!atlas?.objectUrl || !cell) return false;
  setRemoteIconUrl(el, imageUrl);
  el.dataset.iconAtlasFingerprint = atlas.fingerprint;
  paintIconImage(el, atlas.objectUrl);
  el.style.backgroundSize = `${atlas.plan.columns * iconSize}px ${atlas.plan.rows * iconSize}px`;
  el.style.backgroundPosition = `${-cell.column * iconSize}px ${-cell.row * iconSize}px`;
  return true;
}

function applyIconToElement(el, imageUrl, { atlasIconSize = 0 } = {}) {
  const allowAuxiliary = !el.closest(".tile");
  const previousRemoteIconUrl = el.dataset.remoteIconUrl;
  // Invalidate async work for a previously rendered source before reusing the
  // icon element for a changed tile.
  clearRemoteIconUrl(el);
  clearIconAtlasStyles(el);
  delete el.dataset.profileAssetRef;
  if (allowAuxiliary && previousRemoteIconUrl) {
    queueMicrotask(pruneObsoleteAuxiliaryIconWork);
  }
  if (isProfileAssetRef(imageUrl)) {
    el.dataset.profileAssetRef = imageUrl;
    const objectUrl = state.profileAssetObjectUrls.get(imageUrl);
    if (objectUrl) {
      paintIconImage(el, objectUrl);
    } else {
      applyFallbackIcon(el);
      // applyFallbackIcon clears source bookkeeping. Restore this marker
      // while the uploaded asset loads so a late result can prove ownership.
      el.dataset.profileAssetRef = imageUrl;
      void getProfileAssetObjectUrl(imageUrl).then((resolvedObjectUrl) => {
        if (!el.isConnected || el.dataset.profileAssetRef !== imageUrl) {
          releaseProfileAssetObjectUrlIfUnused(imageUrl);
          return;
        }
        paintIconImage(el, resolvedObjectUrl);
      }).catch(() => {
        if (el.dataset.profileAssetRef === imageUrl) applyFallbackIcon(el);
      });
    }
    return;
  }
  // Inline uploads are already bounded and validated before reaching here.
  if (!imageUrl.startsWith("http://") && !imageUrl.startsWith("https://")) {
    if (isSafeTileImageDataUrl(imageUrl)) {
      clearRemoteIconUrl(el);
      paintIconImage(el, imageUrl);
    } else {
      applyFallbackIcon(el);
    }
    return;
  }
  if (!isValidTileImage(imageUrl)) {
    applyFallbackIcon(el);
    return;
  }

  if ((!allowAuxiliary || atlasIconSize) && applyActiveIconAtlasToElement(el, imageUrl,
    atlasIconSize || state.activeIconAtlas?.plan.iconSize)) {
    const cached = state.iconCache[imageUrl];
    if (cached && Date.now() - cached.cachedAt > ICON_CACHE_TTL
        && !iconUrlIsBlocked(imageUrl)) {
      queueIconRefresh(imageUrl, { allowAuxiliary });
    }
    return;
  }

  const cached = state.iconCache[imageUrl];
  const transientObjectUrl = state.transientIconObjectUrls.get(imageUrl);
  const now = Date.now();

  if (transientObjectUrl) {
    setRemoteIconUrl(el, imageUrl);
    paintIconImage(el, transientObjectUrl);
  } else if (cached) {
    setRemoteIconUrl(el, imageUrl);
    if (cached.objectUrl) {
      paintIconImage(el, cached.objectUrl);
    } else {
      applyFallbackIcon(el);
      setRemoteIconUrl(el, imageUrl);
      void preloadIconUrl(imageUrl, {
        allowAuxiliary,
        retainIf: () => iconElementStillNeedsUrl(el, imageUrl, allowAuxiliary)
      }).then(() => {
        if (el.dataset.remoteIconUrl !== imageUrl || !state.iconCache[imageUrl]?.objectUrl) return;
        paintIconImage(el, state.iconCache[imageUrl].objectUrl);
      }).catch((error) => {
        // The fallback already paints here and a concurrent refresh may have
        // committed a real icon; only log so neither is overwritten.
        console.warn("Unable to preload cached icon", error);
      });
    }

    // Kick off a background refresh if the entry is stale
    if (now - cached.cachedAt > ICON_CACHE_TTL && !iconUrlIsBlocked(imageUrl)) {
      queueIconRefresh(imageUrl, { allowAuxiliary });
    }
  } else {
    // Never assign an unvalidated remote URL to CSS: doing so would trigger a
    // second browser-managed request outside the queue, timeout, and size/MIME
    // checks. Keep the local fallback visible until the controlled fetch wins.
    applyFallbackIcon(el);
    setRemoteIconUrl(el, imageUrl);
    queueIconRefresh(imageUrl, { allowAuxiliary });
  }
}

/**
 * Whether a recent failure stops Lia from fetching this icon. Lasting failures
 * block for 24 hours and temporary ones for five minutes. Expired entries are
 * removed here, so a long-lived tab retries once a block ends.
 */
function iconUrlIsBlocked(imageUrl) {
  const now = Date.now();
  const blockedUntil = (failedAt, duration) => failedAt !== undefined
    && failedAt <= now && now - failedAt < duration;
  const lastingFailure = state.failedIconUrls.get(imageUrl);
  if (blockedUntil(lastingFailure, FAILED_ICON_URLS_TTL)) return true;
  if (lastingFailure !== undefined) {
    state.failedIconUrls.delete(imageUrl);
    scheduleFailedIconUrlsSave();
  }
  const temporaryFailure = state.temporaryIconFailures.get(imageUrl);
  if (blockedUntil(temporaryFailure, TEMPORARY_ICON_FAILURE_BACKOFF)) return true;
  state.temporaryIconFailures.delete(imageUrl);
  return false;
}

function recordIconFailure(imageUrl, lifetime) {
  if (lifetime === "lasting") {
    state.failedIconUrls.set(imageUrl, Date.now());
    scheduleFailedIconUrlsSave();
    return;
  }
  state.temporaryIconFailures.delete(imageUrl);
  state.temporaryIconFailures.set(imageUrl, Date.now());
  while (state.temporaryIconFailures.size > MAX_FAILED_ICON_URLS) {
    state.temporaryIconFailures.delete(state.temporaryIconFailures.keys().next().value);
  }
}

function clearIconFailures(imageUrl) {
  state.temporaryIconFailures.delete(imageUrl);
  if (state.failedIconUrls.delete(imageUrl)) scheduleFailedIconUrlsSave();
}

// Back online, a network or server failure no longer predicts the next one.
// Retry the tiles that showed the fallback because of it.
function retryTemporaryIconFailures() {
  if (!state.temporaryIconFailures.size) return;
  const retryUrls = new Set(state.temporaryIconFailures.keys());
  state.temporaryIconFailures.clear();
  refreshConnectedTileIcons(retryUrls);
}

/**
 * Queues an icon download so a large shortcut grid cannot flood the network.
 */
function queueIconRefresh(imageUrl, { allowAuxiliary = false } = {}) {
  if (!connectedFeaturesEnabled()) {
    return Promise.resolve("consent-required");
  }
  if (iconUrlIsBlocked(imageUrl)) return Promise.resolve("blocked");
  const pendingIconRequests = state.pendingIconRequests || (state.pendingIconRequests = new Map());
  const existingRequest = state.activeIconRequests.get(imageUrl) || pendingIconRequests.get(imageUrl);
  if (existingRequest) return existingRequest.completion || Promise.resolve("pending");
  if (!iconUrlIsNeeded(imageUrl, allowAuxiliary)) return Promise.resolve("cancelled");
  let resolveCompletion;
  const completion = new Promise((resolve) => {
    resolveCompletion = resolve;
  });
  const request = {
    url: imageUrl,
    generation: state.iconViewGeneration,
    allowAuxiliary,
    controller: null,
    obsolete: false,
    completion,
    resolveCompletion
  };
  state.pendingIconUrls.add(imageUrl);
  pendingIconRequests.set(imageUrl, request);
  state.iconFetchQueue.push(request);
  processIconFetchQueue();
  return completion;
}

function settleIconRequest(request, result) {
  if (!request.resolveCompletion) return;
  request.resolveCompletion(result);
  request.resolveCompletion = null;
}

function processIconFetchQueue() {
  while (
    state.activeIconFetches < MAX_CONCURRENT_ICON_FETCHES
    && state.iconFetchQueue.length > 0
  ) {
    const request = state.iconFetchQueue.shift();
    state.pendingIconRequests?.delete(request.url);
    if (!iconRequestIsCurrent(request)) {
      state.pendingIconUrls.delete(request.url);
      settleIconRequest(request, "cancelled");
      continue;
    }
    state.activeIconFetches += 1;
    refreshIconCache(request).then(
      (result) => finishIconFetch(request, result),
      () => finishIconFetch(request, "failed")
    );
  }
}

function finishIconFetch(request, result) {
  state.activeIconFetches -= 1;
  state.pendingIconUrls.delete(request.url);
  if (state.activeIconViewUrls.has(request.url)
      && !state.iconCache[request.url]
      && !iconUrlIsBlocked(request.url)) {
    queueIconRefresh(request.url);
  }
  scheduleIconCacheMaintenance();
  processIconFetchQueue();
  // Resolve observers only after queue bookkeeping, so an immediate manual
  // retry cannot overlap the request that just finished.
  settleIconRequest(request, result);
  if (result === "refreshed") scheduleActiveIconAtlasBuild();
}

/**
 * Validates untrusted downloaded icon bytes, normalizes them to the stored
 * limits, and decodes the result. The caller owns the returned object URL.
 */
async function prepareDownloadedIcon(downloadedBlob) {
  const contentType = downloadedBlob.type;
  const iconBytes = new Uint8Array(await downloadedBlob.arrayBuffer());
  if (!isSupportedStaticIconBytes(iconBytes, contentType)) {
    throw new Error("unsupported or animated icon data");
  }
  const blob = await normalizeIconBlob(
    downloadedBlob,
    iconBytes,
    contentType,
    MAX_STORED_ICON_BYTES
  );
  return { blob, contentType: blob.type || contentType, objectUrl: await decodeIconBlob(blob) };
}

/** Downloads, validates, and caches a single remote icon. */
async function refreshIconCache(request) {
  const { url: imageUrl } = request;
  if (!connectedFeaturesEnabled()) return "consent-required";
  const controller = new AbortController();
  request.controller = controller;
  state.activeIconRequests.set(imageUrl, request);
  let replacementObjectUrl = "";
  let accessingPersistentCache = false;
  let timedOut = false;
  try {
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ICON_FETCH_TIMEOUT_MS);
    let downloadedBlob;
    try {
      // Revalidate with the origin instead of forcing a full re-download. A 304
      // resolves to the cached body, which is re-validated and re-cached below.
      if (!connectedFeaturesEnabled()) throw new DOMException("Online features disabled", "AbortError");
      const resp = await fetchRemote(imageUrl, { cache: "no-cache", signal: controller.signal });
      if (!resp.ok) {
        throw Object.assign(new Error(`Icon request failed with status ${resp.status}`), {
          iconHttpStatus: resp.status
        });
      }

      const contentType = resp.headers.get("content-type")?.split(";", 1)[0].toLowerCase();
      if (!SUPPORTED_ICON_TYPES.has(contentType)) throw new Error("unsupported icon content type");

      const contentLength = Number(resp.headers.get("content-length"));
      if (Number.isFinite(contentLength) && contentLength > MAX_ICON_SOURCE_BYTES) {
        throw new Error("icon response exceeds the size limit");
      }

      downloadedBlob = await readLimitedImageBlob(
        resp,
        contentType,
        MAX_ICON_SOURCE_BYTES,
        "icon"
      );
    } finally {
      clearTimeout(timeoutId);
    }
    const prepared = await prepareDownloadedIcon(downloadedBlob);
    const { blob, contentType: normalizedContentType } = prepared;
    replacementObjectUrl = prepared.objectUrl;

    if (!connectedFeaturesEnabled() || !iconRequestIsCurrent(request)) {
      URL.revokeObjectURL(replacementObjectUrl);
      replacementObjectUrl = "";
      return "cancelled";
    }

    accessingPersistentCache = true;
    const responseCache = await getIconResponseCache();
    if (!responseCache) throw new Error("persistent icon caching is unavailable");
    await responseCache.put(imageUrl, new Response(blob, {
      headers: {
        "content-type": normalizedContentType,
        [ICON_CACHE_BYTE_SIZE_HEADER]: String(blob.size)
      }
    }));
    const previousObjectUrl = state.iconCache[imageUrl]?.objectUrl;
    const transientObjectUrl = state.transientIconObjectUrls.get(imageUrl);
    state.transientIconObjectUrls.delete(imageUrl);
    const retainObjectUrl = iconRequestIsCurrent(request);
    const entry = {
      cachedAt: Date.now(),
      byteSize: blob.size,
      contentType: normalizedContentType,
      // The blob was just validated and normalized above. Record the verdict so
      // a later preload can trust it instead of re-scanning the stored bytes;
      // reconcileIconCacheEntry still re-validates independently.
      static: true
    };
    if (retainObjectUrl) entry.objectUrl = replacementObjectUrl;
    state.iconCache[imageUrl] = entry;
    state.activeIconAtlas?.cellByUrl.delete(imageUrl);
    clearIconFailures(imageUrl);
    scheduleIconCacheSave();

    // Commit the replacement only after it has downloaded, validated, decoded,
    // reached persistent cache storage, and is still needed by the live view.
    if (retainObjectUrl) {
      const elements = state.remoteIconElements.get(imageUrl);
      if (elements) {
        for (const el of elements) {
          if (el.isConnected && el.dataset.remoteIconUrl === imageUrl) {
            clearIconAtlasStyles(el);
            paintIconImage(el, replacementObjectUrl);
          }
        }
      }
    } else {
      URL.revokeObjectURL(replacementObjectUrl);
    }
    revokeObjectUrlsAfterPaint([previousObjectUrl, transientObjectUrl]);
    replacementObjectUrl = "";
    scheduleIconCacheMaintenance();
    return "refreshed";
  } catch (error) {
    if (replacementObjectUrl) URL.revokeObjectURL(replacementObjectUrl);
    if (!iconRequestIsCurrent(request)) return "cancelled";
    if (accessingPersistentCache) console.warn("Unable to cache a refreshed icon", error);
    recordIconFailure(imageUrl, classifyIconFailure(
      iconFailureKind(error, { timedOut, storage: accessingPersistentCache }),
      error?.iconHttpStatus
    ));
    // A previously cached icon remains useful when a refresh temporarily fails.
    if (!state.iconCache[imageUrl] && !state.transientIconObjectUrls.has(imageUrl)) {
      // Iterate a copy: applyFallbackIcon removes elements from the index.
      const elements = state.remoteIconElements.get(imageUrl);
      if (elements) {
        for (const el of [...elements]) {
          if (el.isConnected && el.dataset.remoteIconUrl === imageUrl) applyFallbackIcon(el);
        }
      }
    }
    return "failed";
  } finally {
    if (state.activeIconRequests.get(imageUrl) === request) {
      state.activeIconRequests.delete(imageUrl);
    }
  }
}

function activateIconView(tiles = state.tiles) {
  const generation = state.iconViewGeneration + 1;
  const activeUrls = new Set(tiles.map((tile) => tile.image).filter(isHttpUrl));
  state.iconViewGeneration = generation;
  state.activeIconViewUrls = activeUrls;
  state.iconPreloadRequestId += 1;

  state.iconFetchQueue = state.iconFetchQueue.filter((request) => {
    if (!iconUrlIsNeeded(request.url, request.allowAuxiliary)) {
      settleIconRequest(request, "cancelled");
      return false;
    }
    request.generation = generation;
    return true;
  });

  for (const request of state.activeIconRequests.values()) {
    if (!request.controller?.signal.aborted
        && iconUrlIsNeeded(request.url, request.allowAuxiliary)) {
      request.generation = generation;
      continue;
    }
    request.obsolete = true;
    request.controller?.abort();
  }

  state.pendingIconUrls = new Set([
    ...state.iconFetchQueue.map((request) => request.url),
    ...state.activeIconRequests.keys()
  ]);
  state.pendingIconRequests = new Map(
    state.iconFetchQueue.map((request) => [request.url, request])
  );
  processIconFetchQueue();
}

function stageIconView(tiles) {
  const token = {};
  state.stagedIconViewToken = token;
  state.stagedIconViewUrls = new Set(tiles.map((tile) => tile.image).filter(isHttpUrl));
  state.stagedProfileAssetRefs = new Set(
    tiles.map((tile) => tile.image).filter(isProfileAssetRef)
  );
  return token;
}

function clearStagedIconView(token = null) {
  if (token && state.stagedIconViewToken !== token) return;
  state.stagedIconViewToken = null;
  state.stagedIconViewUrls.clear();
  state.stagedProfileAssetRefs.clear();
  releaseInactiveIconObjectUrls();
  releaseInactiveProfileAssetObjectUrls();
}

function iconRequestIsCurrent(request) {
  return !request.obsolete
    && request.generation === state.iconViewGeneration
    && iconUrlIsNeeded(request.url, request.allowAuxiliary);
}

function iconUrlIsNeeded(imageUrl, allowAuxiliary = false) {
  if (state.activeIconViewUrls.has(imageUrl)) return true;
  if (!allowAuxiliary) return false;
  const elements = state.remoteIconElements.get(imageUrl);
  if (!elements) return false;
  for (const element of elements) {
    if (element.closest(".tile")
        || element.dataset.remoteIconUrl !== imageUrl) {
      continue;
    }
    const ownerDialog = element.closest("dialog");
    if (!ownerDialog || ownerDialog.open) return true;
  }
  return false;
}

function iconElementStillNeedsUrl(element, imageUrl, allowAuxiliary = false) {
  return element.isConnected
    && element.dataset.remoteIconUrl === imageUrl
    && iconUrlIsNeeded(imageUrl, allowAuxiliary);
}

function pruneObsoleteAuxiliaryIconWork() {
  state.iconFetchQueue = state.iconFetchQueue.filter((request) => {
    const keep = !request.allowAuxiliary || iconUrlIsNeeded(request.url, true);
    if (!keep) settleIconRequest(request, "cancelled");
    return keep;
  });
  for (const request of state.activeIconRequests.values()) {
    if (!request.allowAuxiliary || iconUrlIsNeeded(request.url, true)) continue;
    request.obsolete = true;
    request.controller?.abort();
  }
  state.pendingIconUrls = new Set([
    ...state.iconFetchQueue.map((request) => request.url),
    ...state.activeIconRequests.keys()
  ]);
  state.pendingIconRequests = new Map(
    state.iconFetchQueue.map((request) => [request.url, request])
  );
  releaseInactiveIconObjectUrls();
  processIconFetchQueue();
}

function stopAllIconWork() {
  state.iconViewGeneration += 1;
  state.iconPreloadRequestId += 1;
  state.activeIconViewUrls.clear();
  clearStagedIconView();
  state.iconFetchQueue.forEach((request) => settleIconRequest(request, "cancelled"));
  state.iconFetchQueue = [];
  state.pendingIconUrls.clear();
  state.pendingIconRequests?.clear();
  for (const request of state.activeIconRequests.values()) {
    request.obsolete = true;
    request.controller?.abort();
  }
}

async function decodeIconBlob(blob) {
  const objectUrl = URL.createObjectURL(blob);
  try {
    await decodeBackgroundSource(objectUrl);
    return objectUrl;
  } catch {
    URL.revokeObjectURL(objectUrl);
    throw new Error("Chromium could not decode the icon image.");
  }
}

async function iconAtlasFingerprint(plan) {
  const bytes = new TextEncoder().encode(plan.fingerprintInput);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function iconAtlasRequestUrl(fingerprint) {
  return `${ICON_ATLAS_URL_PREFIX}${fingerprint}`;
}

function isIconAtlasRequest(request) {
  const url = typeof request === "string" ? request : request?.url;
  return typeof url === "string" && url.startsWith(ICON_ATLAS_URL_PREFIX);
}

function iconAtlasPlan(tiles = state.tiles, settings = state.settings) {
  return planIconAtlas(
    tiles.map((tile) => tile.image).filter(isHttpUrl),
    state.iconCache,
    {
      iconSize: settings.iconSize,
      pixelRatio: globalThis.devicePixelRatio || 1
    }
  );
}

function releaseIconAtlas(atlas) {
  if (atlas?.objectUrl) URL.revokeObjectURL(atlas.objectUrl);
}

function replaceActiveIconAtlas(atlas) {
  const previous = state.activeIconAtlas;
  state.activeIconAtlas = atlas || null;
  if (previous?.objectUrl && previous.objectUrl !== atlas?.objectUrl) {
    // A visible editor can share the old atlas with the grid. Rebind it before
    // retiring that object URL, without resetting in-flight refresh feedback.
    if (dialog.open && dialogIconPreview.dataset.iconAtlasFingerprint === previous.fingerprint) {
      applyIconToElement(dialogIconPreview, dialogIconPreview.dataset.remoteIconUrl, {
        atlasIconSize: parseFloat(getComputedStyle(dialogIconPreview).width)
      });
    }
    revokeObjectUrlsAfterPaint([previous.objectUrl]);
  }
}

async function loadCachedIconAtlas(plan, responseCache, retainIf) {
  if (!plan.eligible || !responseCache) return null;
  const fingerprint = await iconAtlasFingerprint(plan);
  if (!retainIf()) return null;
  const requestUrl = iconAtlasRequestUrl(fingerprint);
  const response = await responseCache.match(requestUrl);
  if (!response) return null;
  const blob = await response.blob();
  const headerByteSize = Number(response.headers.get(ICON_CACHE_BYTE_SIZE_HEADER));
  const dimensions = blob.size > 0 && blob.size <= ICON_ATLAS_MAX_BYTES
    && headerByteSize === blob.size
    && blob.type === ICON_ATLAS_CONTENT_TYPE
    ? readRasterDimensions(new Uint8Array(await blob.arrayBuffer()), blob.type)[0]
    : null;
  if (!dimensions || dimensions.width !== plan.width || dimensions.height !== plan.height) {
    await responseCache.delete(requestUrl);
    return null;
  }
  let objectUrl;
  try {
    objectUrl = await decodeIconBlob(blob);
  } catch {
    if (!state.pageUnloading) await responseCache.delete(requestUrl);
    return null;
  }
  if (!retainIf()) {
    URL.revokeObjectURL(objectUrl);
    return null;
  }
  return {
    fingerprint,
    objectUrl,
    plan: { ...plan, iconSize: Number(plan.iconSize) || Number(state.settings.iconSize) },
    cellByUrl: new Map(plan.cells.map((cell) => [cell.url, cell]))
  };
}

function scheduleActiveIconAtlasBuild() {
  clearTimeout(state.iconAtlasBuildTimer);
  const generation = state.iconViewGeneration;
  state.iconAtlasBuildTimer = setTimeout(() => {
    const run = () => {
      if (generation !== state.iconViewGeneration) return;
      void buildActiveIconAtlas(generation).catch((error) => {
        console.warn("Unable to build icon atlas", error);
      });
    };
    if (globalThis.requestIdleCallback) requestIdleCallback(run, { timeout: 5_000 });
    else run();
  }, 500);
}

async function buildActiveIconAtlas(generation) {
  const plan = iconAtlasPlan();
  if (!plan.eligible || generation !== state.iconViewGeneration) return null;
  const fingerprint = await iconAtlasFingerprint(plan);
  const existingBuild = state.iconAtlasBuilds.get(fingerprint);
  if (existingBuild) return existingBuild;
  const build = buildIconAtlas(plan, fingerprint, generation);
  state.iconAtlasBuilds.set(fingerprint, build);
  try {
    return await build;
  } finally {
    if (state.iconAtlasBuilds.get(fingerprint) === build) {
      state.iconAtlasBuilds.delete(fingerprint);
    }
  }
}

async function buildIconAtlas(plan, fingerprint, generation) {
  const responseCache = await getIconResponseCache();
  if (!responseCache) return null;
  const requestUrl = iconAtlasRequestUrl(fingerprint);
  if (await responseCache.match(requestUrl)) return null;
  const canvas = document.createElement("canvas");
  canvas.width = plan.width;
  canvas.height = plan.height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  for (let start = 0; start < plan.cells.length; start += 4) {
    if (generation !== state.iconViewGeneration) return null;
    const batch = plan.cells.slice(start, start + 4);
    const decoded = await Promise.all(batch.map(async (cell) => {
      if (generation !== state.iconViewGeneration) return { cell, obsolete: true };
      try {
        const entry = state.iconCache[cell.url];
        const response = await responseCache.match(cell.url);
        if (!iconCacheResponseMetadataMatchesEntry(cell.url, response, entry)) {
          throw new Error("Atlas source no longer matches validated icon metadata.");
        }
        return { cell, bitmap: await createImageBitmap(await response.blob()) };
      } catch (error) {
        return { cell, error };
      }
    }));
    try {
      if (generation !== state.iconViewGeneration || decoded.some((item) => item.obsolete)) return null;
      const failed = decoded.find((item) => item.error);
      if (failed) throw failed.error;
      for (const { cell, bitmap } of decoded) {
        const scale = Math.min(plan.cellSize / bitmap.width, plan.cellSize / bitmap.height);
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const x = cell.column * plan.cellSize + Math.round((plan.cellSize - width) / 2);
        const y = cell.row * plan.cellSize + Math.round((plan.cellSize - height) / 2);
        context.drawImage(bitmap, x, y, width, height);
      }
    } finally {
      for (const { bitmap } of decoded) {
        if (bitmap) bitmap.close();
      }
    }
    await Promise.resolve();
  }

  const blob = await canvasToBlob(canvas, ICON_ATLAS_CONTENT_TYPE);
  if (!blob?.size || blob.size > ICON_ATLAS_MAX_BYTES) return null;
  const currentPlan = iconAtlasPlan();
  if (!currentPlan.eligible
      || generation !== state.iconViewGeneration
      || await iconAtlasFingerprint(currentPlan) !== fingerprint) return null;
  await responseCache.put(requestUrl, new Response(blob, {
    headers: {
      "content-type": ICON_ATLAS_CONTENT_TYPE,
      [ICON_CACHE_BYTE_SIZE_HEADER]: String(blob.size),
      [ICON_ATLAS_CREATED_AT_HEADER]: String(Date.now())
    }
  }));
  const objectUrl = await decodeIconBlob(blob);
  try {
    const decodedPlan = iconAtlasPlan();
    if (!decodedPlan.eligible
        || generation !== state.iconViewGeneration
        || await iconAtlasFingerprint(decodedPlan) !== fingerprint) {
      URL.revokeObjectURL(objectUrl);
      return null;
    }
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
  const atlas = {
    fingerprint,
    objectUrl,
    plan,
    cellByUrl: new Map(plan.cells.map((cell) => [cell.url, cell]))
  };
  requestAnimationFrame(() => {
    if (generation !== state.iconViewGeneration) {
      releaseIconAtlas(atlas);
      return;
    }
    replaceActiveIconAtlas(atlas);
    refreshConnectedTileIcons();
  });
  scheduleIconCacheMaintenance();
  return atlas;
}

async function normalizeIconBlob(blob, bytes, contentType, maxBytes) {
  if (!isSupportedStaticIconFormat(bytes, contentType)) {
    throw namedError("ImageResizeError", "Lia could not read the selected icon.");
  }
  if (!iconDimensionsAreSafeToDecode(bytes, contentType)) {
    throw namedError(
      "ImageDimensionError",
      "Use an icon no larger than 4 megapixels, with neither side longer than 4096 pixels."
    );
  }
  if (!imageNeedsNormalization(
    bytes,
    contentType,
    blob.size,
    ICON_OUTPUT_LIMITS,
    maxBytes
  )) return blob;

  const dimensions = readRasterDimensions(bytes, contentType);
  if (!dimensions.length) {
    throw namedError("ImageResizeError", "Lia could not read the selected icon.");
  }

  const sourceUrl = URL.createObjectURL(blob);
  try {
    const image = await decodeBackgroundSource(sourceUrl);
    const sourceWidth = image.naturalWidth || image.width;
    const sourceHeight = image.naturalHeight || image.height;
    if (!sourceWidth || !sourceHeight) {
      throw new Error("The decoded icon has no dimensions.");
    }

    const scale = Math.min(
      1,
      ICON_OUTPUT_LIMITS.maxDimension / sourceWidth,
      ICON_OUTPUT_LIMITS.maxDimension / sourceHeight,
      Math.sqrt(ICON_OUTPUT_LIMITS.maxPixels / (sourceWidth * sourceHeight))
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas resizing is unavailable.");
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const preferredType = contentType === "image/x-icon"
      || contentType === "image/vnd.microsoft.icon"
      ? "image/png"
      : contentType;
    const encodings = [
      [preferredType, preferredType === "image/png" ? undefined : 0.94],
      ["image/webp", 0.92],
      ["image/webp", 0.82],
      ["image/webp", 0.72]
    ];
    const tried = new Set();
    for (const [outputType, quality] of encodings) {
      const encodingKey = `${outputType}:${quality ?? "lossless"}`;
      if (tried.has(encodingKey)) continue;
      tried.add(encodingKey);
      const resizedBlob = await canvasToBlob(canvas, outputType, quality);
      if (resizedBlob?.size && resizedBlob.size <= maxBytes) return resizedBlob;
    }
    throw new Error("The optimized icon still exceeds its storage limit.");
  } catch {
    throw namedError(
      "ImageResizeError",
      "Lia could not prepare this icon. Try a smaller PNG, JPEG, WebP, or ICO image."
    );
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

function canvasToBlob(canvas, contentType, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, contentType, quality));
}

function namedError(name, message, code = null) {
  const error = new Error(message);
  error.name = name;
  if (code) error.code = code;
  return error;
}

function revokeObjectUrlsAfterPaint(objectUrls) {
  const urls = [...new Set(objectUrls.filter(Boolean))];
  if (!urls.length) return;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      for (const objectUrl of urls) URL.revokeObjectURL(objectUrl);
    });
  });
}

function paintIconImage(el, imageUrl) {
  fallbackIconElements.delete(el);
  delete el.dataset.fallbackLetter;
  delete el.dataset.monogramEmoji;
  delete el.dataset.monogramFill;
  delete el.dataset.monogramMeasured;
  el.style.backgroundImage = `url("${cssUrl(imageUrl)}")`;
  el.style.backgroundColor = "transparent";
  if (el.id === "dialogIconPreview") syncEditorIconAction();
}

/**
 * Records the title, URL, and custom monogram fields a fallback icon
 * represents, and repaints the fallback when it is already showing so renames
 * update in place.
 */
function setFallbackIconIdentity(el, title, url, monogram = {}) {
  fallbackIconIdentities.set(el, fallbackIconFor(title, url, monogram));
  if (fallbackIconElements.has(el)) paintFallbackIcon(el);
}

// The monogram is plain CSS (a fill and a text letter), so it needs no image
// decode and paints in the same frame as the rest of the startup grid.
function paintFallbackIcon(el) {
  const identity = fallbackIconIdentities.get(el);
  fallbackIconElements.add(el);
  el.style.backgroundImage = "none";
  // Without its fill, a monogram stands on the background as a favicon does.
  el.style.backgroundColor = identity && !identity.fill
    ? "transparent" : identity?.color || BLANK_FALLBACK_ICON_COLOR;
  el.style.setProperty("--monogram-text-color", identity?.textColor || "#ffffff");
  if (identity?.letter) el.dataset.fallbackLetter = identity.letter;
  else delete el.dataset.fallbackLetter;
  if (identity?.emoji) el.dataset.monogramEmoji = "";
  else delete el.dataset.monogramEmoji;
  if (identity && !identity.fill) el.dataset.monogramFill = "off";
  else delete el.dataset.monogramFill;
  if (identity?.measured) {
    const { scale, shift } = measuredMonogramLayout(identity.letter);
    el.style.setProperty("--monogram-scale", scale);
    el.style.setProperty("--monogram-shift", `${shift}em`);
    el.dataset.monogramMeasured = "";
  } else delete el.dataset.monogramMeasured;
  if (el.id === "dialogIconPreview") syncEditorIconAction();
}

/** Measures at 100px in the page's font, so one result serves every icon size. */
function measuredMonogramLayout(text) {
  let layout = monogramLayouts.get(text);
  if (layout) return layout;
  if (!monogramMeasure) {
    monogramMeasure = document.createElement("canvas").getContext("2d");
    monogramMeasure.font = `600 100px ${getComputedStyle(document.body).fontFamily}`;
  }
  const metrics = monogramMeasure.measureText(text);
  layout = monogramLayout(text, {
    width: metrics.width / 100,
    ascent: metrics.actualBoundingBoxAscent / 100,
    descent: metrics.actualBoundingBoxDescent / 100,
    capHeight: monogramMeasure.measureText("H").actualBoundingBoxAscent / 100
  });
  monogramLayouts.set(text, layout);
  return layout;
}

function applyFallbackIcon(el) {
  clearRemoteIconUrl(el);
  clearIconAtlasStyles(el);
  delete el.dataset.profileAssetRef;
  paintFallbackIcon(el);
}

/** Loads lightweight icon metadata. Image bytes stay in Cache Storage until
 * the active profile references them. */
async function loadIconCache(stored) {
  const raw = stored[ICON_CACHE_KEY];
  state.iconCache = {};
  let changed = false;
  if (raw && typeof raw === "object") {
    for (const [url, entry] of Object.entries(raw)) {
      if (isValidIconCacheEntry(url, entry)) state.iconCache[url] = entry;
      else changed = true;
    }
  }
  if (changed) scheduleIconCacheSave();
  scheduleIconCacheMaintenance();
}

async function getIconResponseCache() {
  if (state.iconResponseCache) return state.iconResponseCache;
  state.iconResponseCache = await state.iconResponseCachePromise;
  return state.iconResponseCache;
}

const ICON_CACHE_MAINTENANCE_DEBOUNCE_MS = 250;
const ICON_RECONCILE_BATCH_SIZE = 4;
function scheduleIconCacheMaintenance() {
  if (state.iconCacheMaintenanceScheduled) return;
  state.iconCacheMaintenanceScheduled = true;
  // A fetch burst can complete several requests in quick succession. Coalesce
  // them into one maintenance pass so a full cache reconcile does not run once
  // per completion. The single delayed pass also lets reconcileIconCache's
  // reference scan feed trimRemoteIconCache instead of reading every profile a
  // second time.
  const run = () => {
    state.iconCacheMaintenanceScheduled = false;
    void reconcileIconCache()
      .then((referencedUrls) => trimRemoteIconCache(referencedUrls))
      .catch((error) => {
        console.warn("Unable to reconcile icon cache", error);
      });
  };
  clearTimeout(state.iconCacheMaintenanceTimer);
  state.iconCacheMaintenanceTimer = setTimeout(() => {
    if (globalThis.requestIdleCallback) requestIdleCallback(run, { timeout: 5_000 });
    else setTimeout(run, 2_000);
  }, ICON_CACHE_MAINTENANCE_DEBOUNCE_MS);
}

async function reconcileIconCache() {
  const responseCache = await getIconResponseCache();
  if (!responseCache) return new Set();
  const reconciliationStartedAt = Date.now();
  const allRequests = await responseCache.keys();
  const atlasRequests = allRequests.filter(isIconAtlasRequest);
  const requests = allRequests.filter((request) => !isIconAtlasRequest(request));
  const cachedUrls = new Set(requests.map((request) => request.url));
  const profiles = await loadAllProfileRecords();
  const referencedUrls = await referencedRemoteIconUrls(profiles);
  let changed = false;
  // The first loop is fully synchronous, so one visible-URL snapshot is
  // exactly equivalent to re-deriving it per eviction. The await-heavy loop
  // below keeps a fresh default because the DOM may change between awaits.
  const visibleUrls = visibleRemoteIconUrls();
  for (const url of Object.keys(state.iconCache)) {
    if (cachedUrls.has(url) || state.iconCache[url].cachedAt >= reconciliationStartedAt) continue;
    preserveOrRevokeEvictedIconObjectUrl(url, state.iconCache[url], visibleUrls);
    delete state.iconCache[url];
    changed = true;
    if (referencedUrls.has(url)) queueIconRefresh(url);
  }
  // Reconcile in small bounded batches so many cached entries cannot drive an
  // unbounded burst of blob reads and Cache Storage writes on the main thread.
  for (let start = 0; start < requests.length; start += ICON_RECONCILE_BATCH_SIZE) {
    const batch = requests.slice(start, start + ICON_RECONCILE_BATCH_SIZE);
    const results = await Promise.allSettled(batch.map((request) => (
      reconcileIconCacheEntry(responseCache, request, referencedUrls)
    )));
    for (const result of results) {
      if (result.status === "rejected") {
        console.warn("Unable to reconcile an icon cache entry", result.reason);
        continue;
      }
      if (result.value) changed = true;
    }
  }
  if (changed) scheduleIconCacheSave();
  await reconcileIconAtlasCache(responseCache, atlasRequests, profiles);
  return referencedUrls;
}

async function reconcileIconAtlasCache(responseCache, requests, profiles) {
  const entries = [];
  for (const request of requests) {
    const response = await responseCache.match(request);
    const blob = await response?.blob();
    const createdAt = Number(response?.headers.get(ICON_ATLAS_CREATED_AT_HEADER));
    const headerByteSize = Number(response?.headers.get(ICON_CACHE_BYTE_SIZE_HEADER));
    const dimensions = blob?.size && blob.size <= ICON_ATLAS_MAX_BYTES
        && blob.type === ICON_ATLAS_CONTENT_TYPE
        && headerByteSize === blob.size
      ? readRasterDimensions(new Uint8Array(await blob.arrayBuffer()), blob.type)[0]
      : null;
    if (!Number.isFinite(createdAt)
        || createdAt <= 0
        || !dimensions
        || dimensions.width > 4_096
        || dimensions.height > 4_096
        || dimensions.width * dimensions.height > 16_000_000) {
      await responseCache.delete(request);
      continue;
    }
    entries.push({ key: request.url, createdAt, byteSize: blob.size });
  }
  const originalBytes = Object.values(state.iconCache)
    .reduce((total, entry) => total + (Number(entry.byteSize) || 0), 0);
  const availableBytes = Math.max(0, MAX_ICON_CACHE_BYTES - originalBytes);
  const activeKey = state.activeIconAtlas
    ? iconAtlasRequestUrl(state.activeIconAtlas.fingerprint)
    : "";
  const validKeys = new Set();
  for (const profile of profiles) {
    const view = prepareProfileView(profile);
    const plan = iconAtlasPlan(view.tiles, view.settings);
    if (plan.eligible) validKeys.add(iconAtlasRequestUrl(await iconAtlasFingerprint(plan)));
  }
  const evicted = selectIconAtlasEvictions(entries, {
    protectedKeys: activeKey ? [activeKey] : [],
    validKeys,
    maxEntries: ICON_ATLAS_MAX_ENTRIES,
    maxBytes: availableBytes
  });
  await Promise.allSettled(evicted.map((url) => responseCache.delete(url)));
}

async function reconcileIconCacheEntry(responseCache, request, referencedUrls) {
  if (state.activeIconRequests.has(request.url)) return false;
  const response = await responseCache.match(request);
  const existing = state.iconCache[request.url];
  if (iconCacheResponseMetadataMatchesEntry(request.url, response, existing)) return false;
  const blob = await response?.blob();
  const contentType = blob?.type;
  if (!blob?.size
      || blob.size > MAX_STORED_ICON_BYTES
      || !SUPPORTED_ICON_TYPES.has(contentType)
      || !isSupportedStaticIconBytes(new Uint8Array(await blob.arrayBuffer()), contentType)) {
    await responseCache.delete(request);
    if (existing) {
      preserveOrRevokeEvictedIconObjectUrl(request.url, existing);
      delete state.iconCache[request.url];
    }
    if (referencedUrls.has(request.url)) queueIconRefresh(request.url);
    return Boolean(existing);
  }
  await responseCache.put(request, new Response(blob, {
    headers: {
      "content-type": contentType,
      [ICON_CACHE_BYTE_SIZE_HEADER]: String(blob.size)
    }
  }));
  state.iconCache[request.url] = {
    ...existing,
    cachedAt: existing?.cachedAt || 0,
    byteSize: blob.size,
    contentType,
    // The blob was fully re-validated above, so the reconciled entry keeps the
    // validated-static verdict for later preloads.
    static: true
  };
  return true;
}

function iconCacheResponseMetadataMatchesEntry(url, response, entry) {
  if (!response || !entry) return false;
  const byteSize = Number(response.headers.get(ICON_CACHE_BYTE_SIZE_HEADER));
  const contentType = response.headers.get("content-type")?.split(";", 1)[0].toLowerCase();
  return Number.isFinite(byteSize)
    && byteSize > 0
    && byteSize === entry.byteSize
    && contentType === entry.contentType
    && isValidIconCacheEntry(url, entry);
}

async function preloadActiveIcons(tiles = state.tiles, {
  retainIf: viewStillCurrent = () => true,
  atlasTiles = tiles,
  settings = state.settings
} = {}) {
  const preloadRequestId = ++state.iconPreloadRequestId;
  const remoteUrls = new Set();
  const uploadedRefs = new Set();
  for (const tile of tiles) {
    if (isHttpUrl(tile.image) && state.iconCache[tile.image]) remoteUrls.add(tile.image);
    else if (isProfileAssetRef(tile.image)) uploadedRefs.add(tile.image);
  }

  const responseCache = await getIconResponseCache();
  const retainIf = () => (
    preloadRequestId === state.iconPreloadRequestId
    && viewStillCurrent()
  );

  const atlas = await loadCachedIconAtlas(
    iconAtlasPlan(atlasTiles, settings),
    responseCache,
    retainIf
  ).catch((error) => {
    console.warn("Unable to preload cached icon atlas", error);
    return null;
  });
  if (!retainIf()) {
    releaseIconAtlas(atlas);
    return null;
  }
  const atlasUrls = atlas?.cellByUrl || new Map();

  await Promise.allSettled([
    ...[...remoteUrls].map(async (url) => {
      if (atlasUrls.has(url)) return;
      const entry = state.iconCache[url];
      if (!entry || entry.objectUrl) return;
      const response = await responseCache?.match(url);
      if (!response) {
        if (state.iconCache[url] !== entry) return;
        delete state.iconCache[url];
        scheduleIconCacheSave();
        queueIconRefresh(url);
        return;
      }
      const blob = await response.blob();
      return processCachedIconBlob(url, entry, blob, responseCache, { retainIf });
    }),
    ...[...uploadedRefs].map(async (ref) => {
      const objectUrl = await getProfileAssetObjectUrl(ref);
      await warmIconDecode(objectUrl);
      if (!retainIf()) releaseProfileAssetObjectUrlIfUnused(ref);
    })
  ]);
  if (!retainIf()) {
    releaseIconAtlas(atlas);
    return null;
  }
  return atlas;
}

async function preloadIconUrl(url, {
  allowAuxiliary = false,
  retainIf = () => iconUrlIsNeeded(url, allowAuxiliary)
} = {}) {
  const entry = state.iconCache[url];
  if (!entry || entry.objectUrl) return Boolean(entry?.objectUrl);
  const responseCache = await getIconResponseCache();
  const response = await responseCache?.match(url);
  if (!response) {
    if (state.iconCache[url] !== entry) return Boolean(state.iconCache[url]?.objectUrl);
    delete state.iconCache[url];
    scheduleIconCacheSave();
    queueIconRefresh(url, { allowAuxiliary });
    return false;
  }
  const blob = await response.blob();
  return processCachedIconBlob(url, entry, blob, responseCache, { retainIf, allowAuxiliary });
}

async function processCachedIconBlob(url, entry, cachedBlob, responseCache, {
  retainIf = () => true,
  allowAuxiliary = false
} = {}) {
  // Entries recorded as static were validated, normalized, and re-encoded
  // at write time. Their stored bytes already satisfy the output limits and
  // format checks, so we can skip the arrayBuffer copy, header rescan, and
  // normalization step here. reconcileIconCacheEntry re-validates stored
  // bytes independently during periodic maintenance.
  const trustedStatic = entry.static === true;
  // Untrusted or legacy metadata without the static flag is fully re-scanned
  // to reject unsupported or animated data before any decode, and may still
  // need renormalization to satisfy the output limits.
  const bytes = trustedStatic ? null : new Uint8Array(await cachedBlob.arrayBuffer());
  if (cachedBlob.size
      && cachedBlob.size <= MAX_STORED_ICON_BYTES
      && SUPPORTED_ICON_TYPES.has(cachedBlob.type)
      && (trustedStatic || isSupportedStaticIconBytes(bytes, cachedBlob.type))) {
    try {
      // Stored blobs were normalized before caching. Reuse the already-validated
      // blob when no further normalization is needed instead of re-running the
      // format and pre-decode dimension checks inside normalizeIconBlob. The same
      // header-based decision keeps oversized legacy blobs on the resize path.
      const blob = !trustedStatic && imageNeedsNormalization(
        bytes,
        cachedBlob.type,
        cachedBlob.size,
        ICON_OUTPUT_LIMITS,
        MAX_STORED_ICON_BYTES
      )
        ? await normalizeIconBlob(
          cachedBlob,
          bytes,
          cachedBlob.type,
          MAX_STORED_ICON_BYTES
        )
        : cachedBlob;
      if (blob !== cachedBlob) {
        await responseCache.put(url, new Response(blob, {
          headers: {
            "content-type": blob.type,
            [ICON_CACHE_BYTE_SIZE_HEADER]: String(blob.size)
          }
        }));
        entry.byteSize = blob.size;
        entry.contentType = blob.type;
        entry.static = true;
        scheduleIconCacheSave();
      }
      const objectUrl = await decodeIconBlob(blob);
      if (!retainIf()) {
        URL.revokeObjectURL(objectUrl);
        return false;
      }
      // A concurrent refresh may have replaced this cache entry while the blob
      // was being decoded. Never attach a stale object URL to the new entry.
      if (state.iconCache[url] !== entry || entry.objectUrl) {
        URL.revokeObjectURL(objectUrl);
        return Boolean(state.iconCache[url]?.objectUrl);
      }
      entry.objectUrl = objectUrl;
      return true;
    } catch {
      if (state.pageUnloading) return false;
    }
  }

  // Rejected or unreadable bytes: evict the entry and download it again, unless
  // another load or refresh has already taken over this URL.
  if (state.iconCache[url] !== entry || entry.objectUrl) return Boolean(state.iconCache[url]?.objectUrl);
  delete state.iconCache[url];
  await responseCache.delete(url);
  scheduleIconCacheSave();
  queueIconRefresh(url, { allowAuxiliary });
  return false;
}

function activeRemoteIconUrls() {
  return new Set(state.tiles.map((tile) => tile.image).filter(isHttpUrl));
}

function visibleRemoteIconUrls() {
  const urls = activeRemoteIconUrls();
  for (const [url, elements] of state.remoteIconElements) {
    for (const element of elements) {
      if (element.closest(".tile")) continue;
      const ownerDialog = element.closest("dialog");
      if (ownerDialog && !ownerDialog.open) continue;
      if (isHttpUrl(url)) urls.add(url);
      break;
    }
  }
  return urls;
}

function releaseInactiveIconObjectUrls() {
  const activeUrls = visibleRemoteIconUrls();
  for (const [url, entry] of Object.entries(state.iconCache)) {
    if (!entry.objectUrl || activeUrls.has(url)) continue;
    URL.revokeObjectURL(entry.objectUrl);
    delete entry.objectUrl;
  }
  for (const [url, objectUrl] of state.transientIconObjectUrls) {
    if (activeUrls.has(url)) continue;
    URL.revokeObjectURL(objectUrl);
    state.transientIconObjectUrls.delete(url);
  }
}

function releaseAllIconObjectUrls() {
  for (const entry of Object.values(state.iconCache)) {
    if (entry.objectUrl) URL.revokeObjectURL(entry.objectUrl);
  }
  for (const objectUrl of state.transientIconObjectUrls.values()) URL.revokeObjectURL(objectUrl);
  state.transientIconObjectUrls.clear();
  releaseIconAtlas(state.activeIconAtlas);
  state.activeIconAtlas = null;
}

/** Restores URLs whose icon failed for a lasting reason, so they show the
 * local fallback immediately. iconUrlIsBlocked drops each entry once its 24
 * hours pass, and the next request for the URL then retries it. Older versions
 * also stored temporary failures here; they age out the same way. */
async function loadFailedIconUrls(raw) {
  state.failedIconUrls.clear();
  const now = Date.now();
  let changed = false;
  if (Array.isArray(raw)) {
    if (raw.length > MAX_FAILED_ICON_URLS) changed = true;
    for (const entry of raw.slice(-MAX_FAILED_ICON_URLS)) {
      if (Array.isArray(entry) && typeof entry[0] === "string"
          && entry[0].length <= MAX_URL_LENGTH && isHttpUrl(entry[0])
          && Number.isFinite(entry[1]) && entry[1] <= now && now - entry[1] <= FAILED_ICON_URLS_TTL) {
        state.failedIconUrls.set(entry[0], entry[1]);
      } else {
        changed = true;
      }
    }
  } else if (raw !== null) {
    changed = true;
  }
  if (changed) scheduleFailedIconUrlsSave();
}

function isValidIconCacheEntry(url, entry) {
  return isHttpUrl(url)
    && entry
    && Number.isFinite(entry.cachedAt)
    && Number.isFinite(entry.byteSize)
    && entry.byteSize > 0
    && entry.byteSize <= MAX_STORED_ICON_BYTES
    && SUPPORTED_ICON_TYPES.has(entry.contentType);
}

async function referencedRemoteIconUrls(profiles = null) {
  const records = profiles || await loadAllProfileRecords();
  return new Set(records.flatMap((profile) => (
    (profile.tiles || []).map((tile) => tile.image).filter(isHttpUrl)
  )));
}

async function trimRemoteIconCache(referencedUrls = null) {
  const responseCache = await getIconResponseCache();
  if (!responseCache) return;
  // Live-view protection is resolved immediately before selection. References
  // normally come from the reconciliation pass's own scan (the caller avoids
  // reading every profile twice per maintenance pass); a standalone call still
  // derives them fresh.
  const referenced = referencedUrls || await referencedRemoteIconUrls();
  const visibleUrls = visibleRemoteIconUrls();
  const protectedUrls = new Set([
    ...visibleUrls,
    ...state.stagedIconViewUrls
  ]);
  const evictedUrls = selectIconEvictions(
    state.iconCache,
    {
      referencedUrls: referenced,
      protectedUrls,
      // A response currently being replaced must not race a Cache Storage
      // deletion. Its completion schedules another maintenance pass.
      excludedUrls: state.activeIconRequests.keys(),
      maxEntries: MAX_ICON_CACHE_ENTRIES,
      maxBytes: MAX_ICON_CACHE_BYTES
    }
  );
  for (const url of evictedUrls) {
    const entry = state.iconCache[url];
    preserveOrRevokeEvictedIconObjectUrl(url, entry, visibleUrls);
    delete state.iconCache[url];
  }
  if (!evictedUrls.length) return;
  await deleteIconResponses(evictedUrls, responseCache);
  scheduleIconCacheSave();
}

function preserveOrRevokeEvictedIconObjectUrl(url, entry, visibleUrls = visibleRemoteIconUrls()) {
  if (!entry.objectUrl) return;
  if (visibleUrls.has(url)) {
    state.transientIconObjectUrls.set(url, entry.objectUrl);
  } else {
    URL.revokeObjectURL(entry.objectUrl);
  }
}

async function deleteIconResponses(urls, cache = null) {
  if (!urls.length) return;
  const responseCache = cache || await getIconResponseCache();
  await Promise.allSettled(urls.map((url) => responseCache?.delete(url)));
}

function iconCacheMetadata() {
  return Object.fromEntries(Object.entries(state.iconCache).map(([url, entry]) => [url, {
    cachedAt: entry.cachedAt,
    byteSize: entry.byteSize,
    contentType: entry.contentType,
    // Persist the validated-static verdict only when it is known.
    ...(entry.static === true ? { static: true } : {})
  }]));
}

function scheduleIconCacheSave() {
  clearTimeout(state.iconCacheSaveTimer);
  state.iconCacheSaveTimer = setTimeout(() => saveCacheMetadata("icon"), 250);
}

/**
 * Cache metadata is shared by every Lia tab, but each tab only holds what it
 * loaded or created. Saving merges this tab's changes into the stored copy
 * (see mergeCacheMetadata), and a change from another tab merges into this
 * tab's memory without writing. The merge takes its own Web Lock instead of the
 * profile lock, so these frequent, disposable writes never wait on profile
 * saves, imports, or switches. Failed reads and writes are logged. Cache
 * metadata is recoverable, so they never reach the storage message
 * reserved for real profile-data failures. See AGENTS.md.
 */
function cacheMetadataKind(name) {
  switch (name) {
    case "icon":
      return {
        key: ICON_CACHE_KEY,
        failure: "Failed to persist icon cache metadata",
        entries: () => state.iconCache,
        project: iconCacheMetadata,
        sanitize: (url, entry) => (isValidIconCacheEntry(url, entry) ? entry : null),
        // Keep what the visible or staged view paints and what is downloading.
        keepKeys: () => [
          ...visibleRemoteIconUrls(),
          ...state.stagedIconViewUrls,
          ...state.activeIconViewUrls,
          ...state.activeIconRequests.keys()
        ],
        volatileFields: ["objectUrl"],
        release: (url, entry) => preserveOrRevokeEvictedIconObjectUrl(url, entry),
        // Other tabs' entries can push the shared cache past its budget. The
        // maintenance pass evicts in the usual order and deletes the responses.
        afterSync: ({ adopted }) => {
          const entries = Object.values(state.iconCache);
          const bytes = entries.reduce((total, entry) => total + entry.byteSize, 0);
          if (adopted.length
              && (entries.length > MAX_ICON_CACHE_ENTRIES || bytes > MAX_ICON_CACHE_BYTES)) {
            scheduleIconCacheMaintenance();
          }
        }
      };
    case "background":
      return {
        key: BACKGROUND_CACHE_KEY,
        failure: "Failed to persist background cache metadata",
        entries: () => state.backgroundCache,
        project: () => state.backgroundCache,
        sanitize: (url, entry) => (isValidBackgroundCacheEntry(url, entry) ? entry : null),
        keepKeys: () => currentBackgroundIdentities()
          .filter((identity) => identity?.startsWith("url:")).map((identity) => identity.slice(4)),
        volatileFields: [],
        release() {},
        afterSync: ({ adopted }) => (adopted.length ? trimBackgroundCache() : undefined)
      };
    case "derivative":
      return {
        key: BACKGROUND_DERIVATIVE_CACHE_KEY,
        failure: "Failed to persist background derivative metadata",
        entries: () => state.backgroundDerivatives,
        project: () => state.backgroundDerivatives,
        sanitize: (identity, entry) => {
          let usable = entry;
          if (usable && typeof usable === "object" && "sourceContentType" in usable
              && !BACKGROUND_UPLOAD_TYPES.has(usable.sourceContentType)) {
            // Invalid optional provenance does not invalidate usable bytes.
            const { sourceContentType, ...withoutProvenance } = usable;
            usable = withoutProvenance;
          }
          return isValidBackgroundDerivativeEntry(identity, usable) ? usable : null;
        },
        keepKeys: currentBackgroundIdentities,
        volatileFields: [],
        release() {},
        afterSync: ({ adopted }) => (adopted.length ? trimBackgroundCache() : undefined)
      };
    default:
      throw new Error(`Unknown cache metadata map ${name}`);
  }
}

function currentBackgroundIdentities() {
  return [
    backgroundSourceIdentity(state.settings?.bgType, state.settings?.bgVal),
    state.preloadedBackground?.sourceIdentity
  ];
}

// Entries from other tabs can push the shared background cache past its budget.
async function trimBackgroundCache() {
  const evictedUrls = await enforceBackgroundCacheLimit();
  if (!evictedUrls.length) return;
  await deleteBackgroundResponses(evictedUrls);
  scheduleBackgroundCacheSave();
  scheduleBackgroundDerivativeSave();
}

function withCacheMetadataLock(operation) {
  if (!globalThis.chrome?.storage?.local || !globalThis.navigator?.locks) return operation();
  return navigator.locks.request("lia-cache-metadata", operation);
}

function recordCacheMetadataBaseline(name, entries) {
  state.cacheMetadataBaselines[name] = new Map(
    Object.entries(entries).map(([key, entry]) => [key, entry.cachedAt])
  );
}

// The baseline is the stored state this tab loaded, before startup trimming
// removes anything from memory, so the next save sends those removals.
function recordStoredCacheMetadata(rawByName) {
  for (const [name, raw] of Object.entries(rawByName)) {
    recordCacheMetadataBaseline(name, mergeCacheMetadata({
      stored: raw, sanitizeEntry: cacheMetadataKind(name).sanitize
    }).stored);
  }
}

/**
 * Merges this tab's metadata with the stored copy and applies what other tabs
 * changed to memory. With `write`, the merged map is also stored, and the
 * baseline becomes what was stored.
 */
async function syncCacheMetadata(name, { write }) {
  const kind = cacheMetadataKind(name);
  const result = await withCacheMetadataLock(async () => {
    const stored = await storageGet(kind.key);
    const entries = kind.entries();
    const merge = mergeCacheMetadata({
      local: kind.project(),
      stored,
      baseline: state.cacheMetadataBaselines[name],
      keepKeys: kind.keepKeys(),
      sanitizeEntry: kind.sanitize
    });
    for (const key of merge.dropped) {
      kind.release(key, entries[key]);
      delete entries[key];
    }
    for (const key of merge.adopted) {
      const current = entries[key];
      if (current) {
        for (const field of Object.keys(current)) {
          if (!kind.volatileFields.includes(field)) delete current[field];
        }
        Object.assign(current, merge.merged[key]);
      } else {
        entries[key] = { ...merge.merged[key] };
      }
    }
    if (write) {
      if (storageValueFingerprint(stored ?? {}) !== storageValueFingerprint(merge.merged)) {
        await storageSet(kind.key, merge.merged);
      }
      recordCacheMetadataBaseline(name, merge.merged);
    } else {
      recordCacheMetadataBaseline(name, merge.stored);
    }
    return merge;
  });
  await kind.afterSync(result);
}

function saveCacheMetadata(name) {
  return syncCacheMetadata(name, { write: true }).catch((error) => {
    console.warn(cacheMetadataKind(name).failure, error);
  });
}

// Applies other tabs' cache metadata writes. This tab's own writes were
// already filtered out by filterExpectedLocalStorageChanges.
function syncExternalCacheMetadata(changes) {
  for (const name of ["icon", "background", "derivative"]) {
    if (!changes[cacheMetadataKind(name).key]) continue;
    state.cacheMetadataSync = (state.cacheMetadataSync || Promise.resolve())
      .then(() => syncCacheMetadata(name, { write: false }))
      .catch((error) => console.warn("Unable to merge cache metadata from another tab", error));
  }
}

function scheduleFailedIconUrlsSave() {
  clearTimeout(state.failedIconUrlsSaveTimer);
  state.failedIconUrlsSaveTimer = setTimeout(() => {
    const failed = [...state.failedIconUrls.entries()].slice(-MAX_FAILED_ICON_URLS);
    storageSet(FAILED_ICON_URLS_KEY, failed).catch((error) => {
      console.warn("Failed to persist failed icon URLs", error);
    });
  }, 250);
}

function positionTilePixels(element, x, y) {
  element.style.setProperty("--tile-x", `${x}px`);
  element.style.setProperty("--tile-y", `${y}px`);
}

// A shortcut or widget that slides between cells is lifted above resting
// widgets while its transform transition runs (styles.css has the layers),
// so it never passes behind one on the way. The class follows the browser's
// transition events, so every path that moves an item, such as a drop, a
// preview, a cancel, Undo, or another tab's change, lifts it without tracking
// its own slides. A transition that is replaced mid-slide reports its cancel
// next to the new one's start, in either order, so an end or cancel keeps the
// class while another transform transition is still running.
function trackSlidingGridItem(event) {
  const element = event.target;
  if (event.propertyName !== "transform" || !element.matches(".tile, .search-widget, .notes-widget")) return;
  const sliding = event.type === "transitionrun"
    || element.getAnimations().some((animation) => animation.transitionProperty === "transform");
  element.classList.toggle("is-sliding", sliding);
}



function handleGridClick(event) {
  if (state.suppressNextClick) {
    event.preventDefault();
    state.suppressNextClick = false;
    return;
  }

  const link = event.target.closest(".tile-link");
  if (link) {
    // A pointer click leaves no focus behind. A key press (detail 0) keeps it, so
    // Cmd/Ctrl+Enter, which opens a background tab, leaves the arrow keys here.
    if (event.detail !== 0) link.blur();
    if (!event.defaultPrevented) clearNewShortcuts([link.closest(".tile").dataset.id]);
  }

  const editButton = event.target.closest(".tile-edit");
  if (!editButton) return;

  event.preventDefault();
  const tile = findTile(editButton.closest(".tile")?.dataset.id);
  if (tile) {
    rememberDialogOpener(dialog, event, editButton, {
      blurOnPointerClose: true,
      fallback: () => gridTabStopLink() || addButton
    });
    openEditor(tile, { focusTitle: event.detail === 0 });
  }
}

function handleGridAuxClick(event) {
  const link = event.target.closest(".tile-link");
  if (link) {
    link.blur();
    // A middle click opens the shortcut in a background tab.
    if (event.button === 1 && !event.defaultPrevented) clearNewShortcuts([link.closest(".tile").dataset.id]);
  }
}

// Lia cannot tell which item the browser's menu runs, and "Open link in new
// tab" there never reaches the click handlers. Opening the menu on a shortcut,
// by right-click or the menu key, is a deliberate action on it, so it clears
// the dot even when the menu is dismissed or used only to copy the link.
function handleGridContextMenu(event) {
  const link = event.target.closest(".tile-link");
  if (link) clearNewShortcuts([link.closest(".tile").dataset.id]);
}

function handlePointerDown(event) {
  // A second pointer, such as a pen or a touch beside a mouse, starts nothing
  // while a drag or a selection box holds the board.
  if (state.dragging || state.searchDragging || state.notesDragging || state.widgetResizing || state.selectionGesture) return;
  const tileElement = event.target.closest(".tile");
  if (!tileElement || event.button !== 0) return;

  const tile = findTile(tileElement.dataset.id);
  if (!tile) return;

  const start = {
    ...tileDragOrigin(tile),
    pointerX: event.clientX,
    pointerY: event.clientY,
    scrollLeft: boardWrap.scrollLeft,
    scrollTop: boardWrap.scrollTop
  };

  state.dragging = { tile, tileElement, start, pointerId: event.pointerId };
  document.addEventListener("pointermove", handlePointerMove, { passive: true });
  document.addEventListener("pointerup", handlePointerUp);
  document.addEventListener("pointercancel", handlePointerCancel);
}

// Where a shortcut or group drag starts, for a pointer and for the keyboard.
function tileDragOrigin(tile) {
  const stride = gridMetrics().cell + gridMetrics().gap;
  return {
    tileX: tile.x,
    tileY: tile.y,
    pixelX: tile.x * stride,
    pixelY: tile.y * stride,
    moved: false,
    searchCells: reservedWidgetCells(),
    // A press on a selected shortcut drags the whole selection.
    group: state.selection.has(tile.id)
      ? selectedTileIds().map((id) => {
        const member = findTile(id);
        const element = tileElements.get(id);
        return member && element
          ? { id, element, tileX: member.x, tileY: member.y, pixelX: member.x * stride, pixelY: member.y * stride }
          : null;
      }).filter(Boolean)
      : null
  };
}

function handlePointerMove(event) {
  if (!state.dragging || event.pointerId !== state.dragging.pointerId) return;

  const { start } = state.dragging;
  state.dragging.clientX = event.clientX;
  state.dragging.clientY = event.clientY;

  if (!start.moved && Math.abs(event.clientX - start.pointerX)
      + Math.abs(event.clientY - start.pointerY) > TILE_DRAG_THRESHOLD) {
    rebaseDragScroll(start);
    liftTiles(state.dragging);
  }

  if (!start.moved) return;
  trackDragAutoScroll(start, event.clientX, event.clientY);
  const { dx, dy } = boardDragOffset(start, event);
  moveHeldTiles(state.dragging, dx, dy);
}

function liftTiles({ tile, tileElement, start, keyboard }) {
  start.moved = true;
  clearNewShortcuts(start.group ? start.group.map(({ id }) => id) : [tile.id]);
  for (const { element } of start.group || [{ element: tileElement }]) {
    element.classList.add("dragging");
    element.classList.toggle("is-keyboard-held", Boolean(keyboard));
    element.style.willChange = "transform";
  }
  closeFlyoutsForDrag();
}

// Shows the held shortcut or group at an offset in grid pixels from where its
// drag started.
function moveHeldTiles(drag, dx, dy) {
  const { tile, tileElement, start } = drag;
  if (start.group) {
    for (const member of start.group) {
      positionTilePixels(member.element, member.pixelX + dx, member.pixelY + dy);
    }
    updateGroupDropPreview(drag, dx, dy);
    return;
  }
  positionTilePixels(tileElement, start.pixelX + dx, start.pixelY + dy);
  updateTileDropPreview(tile, start, dx, dy);
}

function applySettings() {
  document.body.classList.toggle("hide-labels", !state.settings.showLabels);
  applyLabelColor();
  applyControlBarPosition();
  applyTheme();
  applyGlassMode();
  applyControlBarAutoHide();
  const columnsInput = settingsElement("columnsInput");
  const rowsInput = settingsElement("rowsInput");
  const columnsValue = settingsElement("columnsValue");
  const rowsValue = settingsElement("rowsValue");
  const iconSizeSlider = settingsElement("iconSizeSlider");
  const iconSizeValue = settingsElement("iconSizeValue");
  const labelSizeSlider = settingsElement("labelSizeSlider");
  const labelSizeValue = settingsElement("labelSizeValue");

  showLabelsToggle.checked = state.settings.showLabels;

  showLabelsToggle.addEventListener("change", async () => {
    state.settings.showLabels = showLabelsToggle.checked;
    document.body.classList.toggle("hide-labels", !state.settings.showLabels);
    syncLabelSettingsDisabled(state.settings.showLabels);
    await saveSettings();
  });

  syncLabelSettingsDisabled(state.settings.showLabels);

  autoHideControlBarToggle.checked = state.autoHideControlBar;
  autoHideControlBarToggle.addEventListener("change", () => {
    void setAutoHideControlBarEnabled(autoHideControlBarToggle.checked)
      .catch(reportStorageChangeError);
  });

  showSearchWidgetToggle.checked = state.searchWidget.enabled;
  showSearchWidgetToggle.addEventListener("change", handleSearchVisibilityChange);

  columnsInput.value = state.settings.columns;
  columnsValue.textContent = columnsInput.value;
  columnsInput.addEventListener("input", () => {
    columnsValue.textContent = columnsInput.value;
    previewGridDimension("columns", columnsInput);
  });
  columnsInput.addEventListener("change", () => {
    void updateGridDimension("columns", columnsInput).catch(reportStorageChangeError);
  });
  columnsInput.addEventListener("pointerup", () => {
    clearUnchangedGridDimensionPreview("columns", columnsInput);
  });
  columnsInput.addEventListener("blur", clearGridDimensionPreview);

  rowsInput.value = state.settings.rows;
  rowsValue.textContent = rowsInput.value;
  rowsInput.addEventListener("input", () => {
    rowsValue.textContent = rowsInput.value;
    previewGridDimension("rows", rowsInput);
  });
  rowsInput.addEventListener("change", () => {
    void updateGridDimension("rows", rowsInput).catch(reportStorageChangeError);
  });
  rowsInput.addEventListener("pointerup", () => {
    clearUnchangedGridDimensionPreview("rows", rowsInput);
  });
  rowsInput.addEventListener("blur", clearGridDimensionPreview);

  // Icon size slider snaps to 5px steps, including from older custom values.
  const syncIconSizeControls = () => {
    const iconSize = state.settings.iconSize ?? DEFAULT_SETTINGS.iconSize;
    iconSizeSlider.value = snapIconSizeToSliderStep(iconSize);
    iconSizeValue.textContent = iconSize;
  };

  syncIconSizeControls();
  applyIconSize({ render: false });
  iconSizeSlider.addEventListener("input", () => {
    suppressPositionTransitionsUntilPaint();
    state.settings.iconSize = snapIconSizeToSliderStep(iconSizeSlider.value);
    syncIconSizeControls();
    applyIconSize();
    scheduleSettingsSave();
  });
  iconSizeSlider.addEventListener("change", () => scheduleSettingsSave.flush());
  iconSizeSlider.addEventListener("blur", () => scheduleSettingsSave.flush());

  // Label size slider
  labelSizeSlider.value = state.settings.labelSize ?? 12;
  labelSizeValue.textContent = labelSizeSlider.value;
  applyLabelSize();
  labelSizeSlider.addEventListener("input", () => {
    state.settings.labelSize = parseInt(labelSizeSlider.value, 10);
    labelSizeValue.textContent = labelSizeSlider.value;
    applyLabelSize();
    scheduleSettingsSave();
  });
  labelSizeSlider.addEventListener("change", () => scheduleSettingsSave.flush());
  labelSizeSlider.addEventListener("blur", () => scheduleSettingsSave.flush());

  labelColorModeSelect.value = state.settings.labelColorMode;
  labelCustomColorInput.value = labelCustomColorInputValue();
  updateLabelColorSettingsUI();
  labelColorModeSelect.addEventListener("change", async () => {
    const nextMode = sanitizeLabelColorMode(labelColorModeSelect.value);
    const inheritedColor = appliedLabelColor();
    state.settings.labelColorMode = nextMode;
    if (nextMode === "custom" && !state.settings.labelCustomColorSet) {
      state.settings.labelCustomColor = inheritedColor;
      state.settings.labelCustomColorSet = true;
      labelCustomColorInput.value = inheritedColor;
    }
    updateLabelColorSettingsUI();
    applyLabelColor();
    await saveSettings();
  });

  const updateCustomLabelColor = async () => {
    state.settings.labelCustomColor = sanitizeLabelCustomColor(labelCustomColorInput.value);
    state.settings.labelCustomColorSet = Boolean(state.settings.labelCustomColor);
    if (state.settings.labelColorMode === "custom") applyLabelColor();
    await saveSettings();
  };
  const scheduleCustomLabelColorUpdate = debounceSettingsUpdate(updateCustomLabelColor, 50);
  labelCustomColorInput.addEventListener("input", scheduleCustomLabelColorUpdate);
  labelCustomColorInput.addEventListener("change", () => scheduleCustomLabelColorUpdate.flush());
  labelCustomColorInput.addEventListener("blur", () => scheduleCustomLabelColorUpdate.flush());

  for (const input of glassModeInputs) {
    input.checked = input.value === state.settings.glassMode;
    input.addEventListener("change", async () => {
      if (!input.checked) return;
      state.settings.glassMode = sanitizeGlassMode(input.value);
      applyGlassMode();
      await saveSettings();
    });
  }

  // Background Settings DOM Elements
  const bgTypeSelect = document.getElementById("bgTypeSelect");
  const bgColorInput = document.getElementById("bgColorInput");
  const bgTextureSelect = document.getElementById("bgTextureSelect");
  const bgUrlInput = document.getElementById("bgUrlInput");
  const bgImageField = document.getElementById("bgImageField");

  // Populate from settings state
  bgTypeSelect.value = backgroundTypeChoice(state.settings.bgType);
  bgColorInput.value = (state.settings.bgType === "solid" && state.settings.bgVal)
    ? state.settings.bgVal
    : (state.settings.lastSolidColor || DEFAULT_SOLID_BACKGROUND_COLOR);
  bgTextureSelect.value = state.settings.bgType === "default"
    ? state.settings.defaultBgTexture
    : state.settings.bgTexture;
  bgUrlInput.value = backgroundUrlFieldValue(state.settings);
  renderGradientSwatches();

  // Show/Hide relevant options & Apply current background
  updateBackgroundSettingsUI();
  renderBackground();

  // Background Type change
  bgTypeSelect.addEventListener("change", async () => {
    state.backgroundUploadRequestId += 1;
    scheduleRemoteBackgroundUpdate.flush();
    // Image covers both stored URL and local-image backgrounds; choosing it
    // starts from the remembered URL, if any.
    const val = bgTypeSelect.value === "image" ? "url" : bgTypeSelect.value;
    const previousBackground = state.settings.bgVal;
    const previousBackgroundType = state.settings.bgType;
    state.settings.bgType = val;
    setImageFieldMessage(bgImageField, "");

    if (val === "solid") {
      state.settings.bgVal = bgColorInput.value || DEFAULT_SOLID_BACKGROUND_COLOR;
      state.settings.lastSolidColor = state.settings.bgVal;
    } else if (val === "url") {
      let url = bgUrlInput.value.trim();
      if (!url && state.settings.lastBgUrl) {
        url = state.settings.lastBgUrl;
        bgUrlInput.value = url;
      }
      state.settings.bgVal = url.length <= MAX_URL_LENGTH && isHttpUrl(url) ? new URL(url).href : "";
      setBackgroundStatus(url && !state.settings.bgVal
        ? "Enter a valid HTTP(S) background URL."
        : "");
    } else {
      state.settings.bgVal = state.settings.lastGradient;
    }
    if (val !== previousBackgroundType || state.settings.bgVal !== previousBackground) {
      state.settings.bgColorHint = "";
    }

    updateBackgroundSettingsUI();
    renderBackground();
    await saveSettings();
    if (isProfileAssetRef(previousBackground) && previousBackground !== state.settings.bgVal) {
      scheduleProfileAssetCleanup(previousBackground);
    }
  });

  // Color picker change
  const updateSolidBackground = async () => {
    if (state.settings.bgType === "solid") {
      state.settings.bgVal = bgColorInput.value;
      state.settings.lastSolidColor = bgColorInput.value;
      renderBackground();
      await saveSettings();
    }
  };
  const scheduleSolidBackgroundUpdate = debounceSettingsUpdate(updateSolidBackground, 50);
  bgColorInput.addEventListener("input", scheduleSolidBackgroundUpdate);
  bgColorInput.addEventListener("change", () => scheduleSolidBackgroundUpdate.flush());
  bgColorInput.addEventListener("blur", () => scheduleSolidBackgroundUpdate.flush());

  document.getElementById("bgGradientSwatches").addEventListener("change", async (event) => {
    if (state.settings.bgType !== "default" || event.target.name !== "bgGradient") return;
    state.settings.bgVal = sanitizeGradientId(event.target.value);
    state.settings.lastGradient = state.settings.bgVal;
    renderBackground();
    await saveSettings();
  });

  // Texture change
  bgTextureSelect.addEventListener("change", async () => {
    const type = state.settings.bgType;
    if (type !== "default" && type !== "solid") return;
    state.settings[type === "default" ? "defaultBgTexture" : "bgTexture"] = bgTextureSelect.value;
    renderBackground();
    await saveSettings();
  });

  // Custom URL change
  const updateRemoteBackground = async () => {
    const previousType = state.settings.bgType;
    const url = bgUrlInput.value.trim();
    // A local image keeps the URL text empty; only pasted text replaces it.
    if (previousType !== "url" && !(previousType === "upload" && url)) return;
    const previousBackground = state.settings.bgVal;
    const nextUrl = url.length <= MAX_URL_LENGTH && isHttpUrl(url) ? new URL(url).href : "";
    if (previousType !== "url" || nextUrl !== previousBackground) state.settings.bgColorHint = "";
    state.settings.bgType = "url";
    state.settings.bgVal = nextUrl;
    if (nextUrl) state.settings.lastBgUrl = nextUrl;
    else if (url === "") state.settings.lastBgUrl = "";
    if (previousType !== "url") {
      state.backgroundUploadRequestId += 1;
      updateBackgroundSettingsUI();
    }
    setBackgroundStatus(url && !state.settings.bgVal
      ? "Enter a valid HTTP(S) background URL."
      : "");
    renderBackground();
    await saveSettings();
    if (isProfileAssetRef(previousBackground) && previousBackground !== state.settings.bgVal) {
      scheduleProfileAssetCleanup(previousBackground);
    }
  };
  const scheduleRemoteBackgroundUpdate = debounceSettingsUpdate(updateRemoteBackground, 300);
  bgUrlInput.addEventListener("input", () => {
    setImageFieldMessage(bgImageField, "");
    scheduleRemoteBackgroundUpdate();
  });
  bgUrlInput.addEventListener("change", () => scheduleRemoteBackgroundUpdate.flush());
  bgUrlInput.addEventListener("blur", () => scheduleRemoteBackgroundUpdate.flush());

  // Clearing forgets the remembered URL too, so choosing Image again later
  // does not bring it back.
  const clearBackgroundImage = async () => {
    scheduleRemoteBackgroundUpdate.cancel();
    state.backgroundUploadRequestId += 1;
    const previousBackground = state.settings.bgVal;
    bgUrlInput.value = "";
    state.settings.bgType = "url";
    state.settings.bgVal = "";
    state.settings.lastBgUrl = "";
    state.settings.bgColorHint = "";
    setBackgroundStatus("");
    updateBackgroundSettingsUI();
    renderBackground();
    await saveSettings();
    if (isProfileAssetRef(previousBackground)) scheduleProfileAssetCleanup(previousBackground);
  };

  bindImageField(bgImageField, {
    isBusy: () => false,
    onImage: (file) => {
      // Commit a pending URL edit first so the image replaces what is shown.
      scheduleRemoteBackgroundUpdate.flush();
      void handleBackgroundUpload(file).catch(reportStorageChangeError);
    },
    onUrlPaste: (url) => {
      scheduleRemoteBackgroundUpdate.cancel();
      bgUrlInput.value = url;
      void updateRemoteBackground().catch(reportStorageChangeError);
    },
    onClear: () => void clearBackgroundImage().catch(reportStorageChangeError)
  });
}

function backgroundTypeChoice(bgType) {
  return bgType === "url" || bgType === "upload" ? "image" : bgType || "default";
}

function backgroundUrlFieldValue(settings) {
  if (settings.bgType === "upload") return "";
  return settings.bgType === "url"
    ? (settings.bgVal || settings.lastBgUrl || "")
    : (settings.lastBgUrl || "");
}

async function handleBackgroundUpload(file) {
  const requestId = ++state.backgroundUploadRequestId;
  const profileId = state.activeProfileId;
  const sourceSettings = state.settings;
  const previousBackground = sourceSettings.bgVal;
  const field = settingsElement("bgImageField");
  const isCurrent = () => requestId === state.backgroundUploadRequestId
    && state.activeProfileId === profileId
    && state.settings === sourceSettings
    && (state.settings.bgType === "upload" || state.settings.bgType === "url")
    && state.settings.bgVal === previousBackground;
  if (!isCurrent() || !file) return;
  setImageFieldMessage(field, "");

  let decoded = null;
  let assetRef = "";
  let adopted = false;
  try {
    if (!BACKGROUND_UPLOAD_TYPES.has(file.type) || file.size > MAX_BACKGROUND_SOURCE_BYTES) {
      throw new Error(`Use a static PNG, JPEG, or WebP background no larger than ${formatByteLimit(MAX_BACKGROUND_SOURCE_BYTES)}.`);
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isCurrent()) return;
    const contentType = staticBackgroundFormatContentType(bytes);
    if (!contentType) throw new Error("Use a static PNG, JPEG, or WebP background.");
    if (!backgroundDimensionsAreSafe(bytes, contentType)) {
      throw new Error("Use a background no larger than 40 megapixels, with neither side longer than 16,384 pixels.");
    }
    let blob = new Blob([bytes], { type: contentType });
    const needsCompaction = blob.size > MAX_BACKGROUND_UPLOAD_BYTES;
    setBackgroundStatus(needsCompaction ? "Processing image…" : "Loading background…", "loading");
    if (needsCompaction) {
      blob = await compactBackgroundUpload(blob);
      if (!isCurrent()) return;
    }
    decoded = await decodeBackgroundBlob(blob, { deriveColorHint: true });
    if (!isCurrent()) return;
    assetRef = await storeProfileAssetBlob(blob);
    if (!isCurrent()) return;

    await enqueueActiveProfileSave(async () => {
      if (!isCurrent()) return;
      const profile = state.activeProfile;
      // The image replaces whatever the field held, including a remembered URL.
      const settings = sanitizeSettings({
        ...state.settings, bgType: "upload", bgVal: assetRef, bgColorHint: decoded.colorHint, lastBgUrl: ""
      });
      const nextProfile = { ...profile, settings };
      assertActiveProfileWithinStorageLimit({ settings });
      await saveProfileRecord(nextProfile);
      if (state.activeProfileId !== profileId) return;
      state.activeProfile = nextProfile;
      if (!isCurrent()) return;
      // Adopt the prepared image only while its original selection still owns
      // the view. Image processing never changes another profile's settings.
      state.settings = { ...settings };
      releasePreloadedBackground();
      state.preloadedBackground = {
        assetRef,
        sourceIdentity: backgroundSourceIdentity("upload", assetRef),
        ...decoded
      };
      adopted = true;
      backgroundLocalImage = {
        assetRef,
        width: decoded.image.naturalWidth,
        height: decoded.image.naturalHeight
      };
      state.backgroundPreloadError = "";
      setBackgroundStatus("");
      settingsElement("bgUrlInput").value = "";
      updateBackgroundSettingsUI();
      renderBackground();
      if (isProfileAssetRef(previousBackground) && previousBackground !== assetRef) {
        scheduleProfileAssetCleanup(previousBackground);
      }
    });
  } catch (error) {
    if (!isCurrent()) return;
    if (error?.name === "StorageError" || error?.name === "DataLimitError") {
      setBackgroundStatus("Lia could not save the selected background. Try again.");
      throw error;
    }
    setBackgroundStatus("");
    setImageFieldMessage(field, error instanceof Error && error.message
      ? error.message
      : "Lia could not read this background image. Use a static PNG, JPEG, or WebP.");
  } finally {
    if (!adopted) {
      if (decoded?.objectUrl) URL.revokeObjectURL(decoded.objectUrl);
      if (assetRef) scheduleProfileAssetCleanup(assetRef);
    }
  }
}

// Chrome puts a copied image on the clipboard as a PNG, often several times
// the size of the JPEG it came from. Instead of rejecting a local image over
// the stored limit, Lia stores a full-resolution lossy copy of it. JPEG
// encodes a 40-megapixel image in a fraction of a second, where WebP takes
// several seconds, so only an image with transparency becomes WebP. The
// caller has already checked the source's format and pre-decode dimensions.
async function compactBackgroundUpload(blob) {
  const objectUrl = URL.createObjectURL(blob);
  const canvas = document.createElement("canvas");
  try {
    let image;
    try {
      image = await decodeBackgroundSource(objectUrl);
    } catch {
      throw new Error("Lia could not read this background image. Try another static PNG, JPEG, or WebP.");
    }
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Lia could not prepare this background image. Try a smaller image.");
    context.drawImage(image, 0, 0);
    const contentType = blob.type === "image/jpeg" || canvasIsOpaque(context)
      ? "image/jpeg"
      : "image/webp";
    for (const quality of [0.92, 0.85, 0.75]) {
      const compacted = await canvasToBlob(canvas, contentType, quality);
      // Chrome encodes a format it cannot produce, such as WebP wider than
      // 16,383 pixels, as PNG instead.
      if (compacted?.type !== contentType) break;
      if (compacted.size <= MAX_BACKGROUND_UPLOAD_BYTES) return compacted;
    }
    throw new Error(`This image is still larger than ${formatByteLimit(MAX_BACKGROUND_UPLOAD_BYTES)} after compression. Use a smaller or less detailed image.`);
  } finally {
    URL.revokeObjectURL(objectUrl);
    // Release the bitmap now instead of when the canvas is collected.
    canvas.width = 0;
    canvas.height = 0;
  }
}

// Reads alpha in strips of about 16 MB so a 40-megapixel image never needs a
// second full-size pixel buffer.
function canvasIsOpaque(context) {
  const { width, height } = context.canvas;
  const rows = Math.max(1, Math.floor(4_194_304 / width));
  for (let y = 0; y < height; y += rows) {
    const { data } = context.getImageData(0, y, width, Math.min(rows, height - y));
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] !== 255) return false;
    }
  }
  return true;
}

function updateBackgroundSettingsUI() {
  const type = state.settings.bgType || "default";
  document.getElementById("bgPatternOptions").hidden = type !== "default" && type !== "solid";
  document.getElementById("bgTextureSelect").value = type === "default"
    ? state.settings.defaultBgTexture
    : state.settings.bgTexture;
  document.getElementById("bgSolidOptions").hidden = type !== "solid";
  document.getElementById("bgImageOptions").hidden = type !== "url" && type !== "upload";
  document.getElementById("bgGradientOptions").hidden = type !== "default";
  syncBackgroundImageField();
  syncGradientSwatches();
}

// The thumbnail mirrors the background layer, so it never decodes the image
// again. Dimensions come from the stored original, not a display-sized copy,
// and are read only while Settings is open.
function syncBackgroundImageField() {
  const field = settingsElement("bgImageField");
  if (!field) return;
  const assetRef = state.settings.bgType === "upload" ? state.settings.bgVal : "";
  if (!assetRef) {
    setImageFieldLocal(field, null);
    return;
  }
  const known = backgroundLocalImage.assetRef === assetRef ? backgroundLocalImage : null;
  setImageFieldLocal(field, {
    thumbnailUrl: state.displayedBackgroundKey === `upload:${assetRef}` ? state.backgroundObjectUrl : "",
    width: known?.width,
    height: known?.height,
    loading: !known
  });
  if (!known && !settingsMenu.hidden) void loadBackgroundImageDimensions(assetRef);
}

async function loadBackgroundImageDimensions(assetRef) {
  if (backgroundLocalImageRequest === assetRef) return;
  backgroundLocalImageRequest = assetRef;
  let dimensions = { width: 0, height: 0 };
  try {
    const blob = await readProfileAssetBlob(assetRef);
    await validateStoredBackgroundBlob(blob);
    dimensions = await readImageDimensions(URL.createObjectURL(blob), { revoke: true });
  } catch (error) {
    console.warn("Unable to read the background image's dimensions", error);
  } finally {
    if (backgroundLocalImageRequest === assetRef) backgroundLocalImageRequest = "";
  }
  backgroundLocalImage = { assetRef, ...dimensions };
  syncBackgroundImageField();
}

// The load event reports natural dimensions, with EXIF orientation applied,
// before the browser decodes any pixels.
async function readImageDimensions(url, { revoke = false } = {}) {
  const image = new Image();
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
      image.src = url;
    });
    return { width: image.naturalWidth, height: image.naturalHeight };
  } finally {
    if (revoke) URL.revokeObjectURL(url);
  }
}

// Each swatch carries its preset's light and dark colors, so styles.css shows
// the variant for the effective theme, as it does for the page artwork.
function renderGradientSwatches() {
  const container = document.getElementById("bgGradientSwatches");
  container.replaceChildren(...GRADIENT_PRESETS.map((preset) => {
    const label = document.createElement("label");
    label.title = preset.name;
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "bgGradient";
    input.value = preset.id;
    input.setAttribute("aria-label", preset.name);
    const swatch = document.createElement("span");
    swatch.className = "gradient-swatch";
    swatch.setAttribute("aria-hidden", "true");
    for (const [name, color] of Object.entries(gradientCustomProperties(preset.id))) {
      swatch.style.setProperty(name, color);
    }
    label.append(input, swatch);
    return label;
  }));
  syncGradientSwatches();
}

function syncGradientSwatches() {
  const selected = state.settings.bgType === "default" ? state.settings.bgVal : state.settings.lastGradient;
  for (const input of document.querySelectorAll('#bgGradientSwatches input[name="bgGradient"]')) {
    input.checked = input.value === selected;
  }
}

function updateLabelColorSettingsUI() {
  labelCustomColorOptions.hidden = state.settings.labelColorMode !== "custom";
}

function appliedLabelColor() {
  const applied = document.documentElement.style.getPropertyValue("--tile-label-color").trim();
  return sanitizeLabelCustomColor(applied)
    || resolveLabelColor({ ...state.settings, labelColorMode: "auto" }, {
      prefersDark: effectiveThemeIsDark()
    });
}

function labelCustomColorInputValue() {
  return state.settings.labelCustomColorSet
    ? state.settings.labelCustomColor
    : appliedLabelColor();
}

function setBackgroundStatus(message, tone = "error") {
  const status = document.getElementById("bgStatus");
  if (!status) return;
  status.textContent = message;
  status.dataset.tone = tone;
  status.hidden = !message;
}

function startupBackgroundColor(settings) {
  if (settings.bgType === "solid" && isHexColor(settings.bgVal)) {
    return settings.bgVal.toLowerCase();
  }
  if ((settings.bgType === "url" || settings.bgType === "upload")
      && settings.bgVal
      && isHexColor(settings.bgColorHint)) {
    return settings.bgColorHint.toLowerCase();
  }
  const effective = resolveEffectiveTheme(
    settings.theme,
    preferredColorScheme?.matches === true
  );
  if (settings.bgType === "default") return gradientBaseColor(settings.bgVal, effective);
  // Image backgrounds without a usable hint fall back to the effective theme's
  // neutral color, matching --bg in styles.css.
  return effective === "dark" ? STARTUP_BACKGROUND_DARK : STARTUP_BACKGROUND_LIGHT;
}

// Draws synchronously, so the canvas presents in the same frame as the rest
// of an atomic view commit. Without WebGL, or while its context is lost, the
// layer keeps the CSS gradient.
function drawGradientBackground() {
  if (!backgroundImageLayer || !gradientCanvas) return;
  if (state.settings.bgType !== "default") {
    if (gradientRenderer) gradientRenderer.release();
    backgroundImageLayer.classList.remove("has-gradient-canvas");
    return;
  }
  if (gradientRenderer === null) {
    gradientRenderer = createGradientRenderer(gradientCanvas, drawGradientBackground) || false;
  }
  const preset = gradientPreset(state.settings.bgVal);
  const scale = globalThis.devicePixelRatio || 1;
  const drawn = gradientRenderer !== false && gradientRenderer.draw(
    effectiveThemeIsDark() ? preset.dark : preset.light,
    Math.round(innerWidth * scale),
    Math.round(innerHeight * scale)
  );
  backgroundImageLayer.classList.toggle("has-gradient-canvas", drawn);
}

// Chromium allows 16 live WebGL contexts per renderer process and drops the
// oldest tab's context for a 17th, without ever firing webglcontextrestored.
// That tab keeps its CSS gradient until it becomes visible, then swaps in a
// fresh canvas. Recovering only on becoming visible stops two visible windows
// from taking each other's contexts in a loop. A pending profile switch draws
// the gradient in its own commit, so recovery stays out of its way.
function recoverGradientCanvas() {
  if (document.visibilityState !== "visible" || pendingProfileSwitches.size) return;
  // gradientRenderer is false when WebGL was never available.
  if (state.settings.bgType !== "default" || !gradientRenderer || !gradientRenderer.isContextLost()) return;
  const canvas = document.createElement("canvas");
  canvas.id = gradientCanvas.id;
  canvas.className = gradientCanvas.className;
  const renderer = createGradientRenderer(canvas, drawGradientBackground);
  if (!renderer) return;
  gradientRenderer.release();
  gradientCanvas.replaceWith(canvas);
  gradientCanvas = canvas;
  gradientRenderer = renderer;
  drawGradientBackground();
}

function applyStartupBackgroundColor(settings) {
  document.body.style.backgroundColor = startupBackgroundColor(settings);
}

function renderBackground() {
  const { bgType, bgVal } = state.settings;
  const bgTexture = bgType === "default" ? state.settings.defaultBgTexture : state.settings.bgTexture;
  document.body.classList.toggle("bg-gradient", bgType === "default");
  if (bgType === "default" && backgroundImageLayer) {
    for (const [name, color] of Object.entries(gradientCustomProperties(bgVal))) {
      backgroundImageLayer.style.setProperty(name, color);
    }
  }
  drawGradientBackground();
  applyLabelColor({ backgroundColorHint: preloadedBackgroundColorHint() });
  const backgroundRequestId = ++state.backgroundValidationRequestId;
  state.backgroundFetchController?.abort();
  state.backgroundFetchController = null;
  const bgKey = `${bgType}:${bgVal}`;
  if (state.backgroundDerivativeTask
      && state.backgroundDerivativeTask.sourceIdentity !== backgroundSourceIdentity(bgType, bgVal)) {
    state.backgroundDerivativeGeneration += 1;
    state.backgroundDerivativeTask.cancel();
  }

  // If the image config is unchanged from what is already displayed and a
  // decoded object URL is in hand, reuse it instead of re-decoding. Cross-tab
  // tile drags and other no-image changes flow through this path.
  if (state.backgroundObjectUrl && state.displayedBackgroundKey === bgKey
      && (bgType === "url" || bgType === "upload")) {
    setBackgroundStatus("");
  } else {
    releaseBackgroundObjectUrl();

    // Reset body background styles
    document.body.style.backgroundColor = "";
    document.body.style.backgroundImage = "";
    document.body.style.backgroundSize = "";
    document.body.style.backgroundPosition = "";
    document.body.style.backgroundAttachment = "";
    if (backgroundImageLayer) {
      backgroundImageLayer.style.backgroundImage = "";
      backgroundImageLayer.style.backgroundSize = "";
      backgroundImageLayer.style.backgroundPosition = "";
      backgroundImageLayer.style.backgroundAttachment = "";
    }
    applyStartupBackgroundColor(state.settings);

    for (const texture of BACKGROUND_TEXTURES) document.body.classList.remove(`bg-texture-${texture}`);

    // Apply new background based on type
    if (bgType === "solid") {
      setBackgroundStatus("");
      document.body.style.backgroundColor = bgVal || DEFAULT_SOLID_BACKGROUND_COLOR;
    } else if (bgType === "url") {
      if (bgVal) applyRemoteBackground(bgVal, backgroundRequestId);
    } else if (bgType === "upload") {
      if (bgVal) {
        if (state.preloadedBackground?.assetRef === bgVal) {
          const preloaded = state.preloadedBackground;
          const colorHint = preloaded.colorHint;
          state.backgroundObjectUrl = preloaded.objectUrl;
          state.displayedBackgroundDerivative = preloaded.derivative
            ? {
                sourceIdentity: preloaded.sourceIdentity,
                width: preloaded.derivative.width,
                height: preloaded.derivative.height
              }
            : null;
          state.preloadedBackground = null;
          setBackgroundStatus(state.backgroundPreloadError);
          applyBackgroundImage(state.backgroundObjectUrl);
          rememberDisplayedBackground(bgType, bgVal);
          queueBackgroundColorHintPersistence(colorHint, "upload", bgVal);
          scheduleBackgroundDerivativeFromDecoded(preloaded, preloaded.sourceIdentity);
        } else if (isProfileAssetRef(bgVal)) {
          setBackgroundStatus("Loading background…", "loading");
          void loadAndApplyUploadedBackground(bgVal, backgroundRequestId);
        } else {
          setBackgroundStatus(state.backgroundPreloadError);
          applyBackgroundImage(bgVal);
          rememberDisplayedBackground(bgType, bgVal);
        }
      }
    } else {
      setBackgroundStatus("");
    }
  }

  // Textures can be applied on Default and Solid backgrounds
  if ((bgType === "default" || bgType === "solid") && bgTexture && bgTexture !== "none") {
    document.body.classList.add(`bg-texture-${bgTexture}`);
  }
  syncBackgroundImageField();
}

function rememberDisplayedBackground(bgType, bgVal) {
  state.displayedBackgroundKey = `${bgType}:${bgVal}`;
  syncBackgroundImageField();
}

function applyBackgroundImage(imageUrl) {
  if (!backgroundImageLayer) return;
  backgroundImageLayer.style.backgroundImage = `url("${cssUrl(imageUrl)}")`;
  backgroundImageLayer.style.backgroundSize = "cover";
  backgroundImageLayer.style.backgroundPosition = "center";
  backgroundImageLayer.style.backgroundAttachment = "scroll";
}

function applyRemoteBackground(imageUrl, requestId) {
  const cacheKey = backgroundCacheKey(imageUrl);
  if (state.preloadedBackground?.cacheKey === cacheKey) {
    const decodedBackground = state.preloadedBackground;
    state.preloadedBackground = null;
    applyDecodedBackground(decodedBackground, imageUrl, requestId);
    return;
  }
  const cached = state.backgroundCache[cacheKey];
  if (cached) {
    setBackgroundStatus("Loading background…", "loading");
    void applyCachedBackground(imageUrl, cacheKey, requestId);
    return;
  }
  if (!connectedFeaturesEnabled()) {
    setBackgroundStatus("Enable online features to download this background.");
    return;
  }
  setBackgroundStatus("Loading background…", "loading");
  void refreshBackgroundCache(imageUrl, cacheKey, requestId);
}

async function preloadActiveBackground(settings = state.settings) {
  const preloadRequestId = ++state.backgroundPreloadRequestId;
  releasePreloadedBackground();
  if (settings.bgType === "upload" && settings.bgVal) {
    try {
      if (isProfileAssetRef(settings.bgVal)) {
        const sourceIdentity = backgroundSourceIdentity("upload", settings.bgVal);
        const derivative = await readBackgroundDerivative(
          sourceIdentity,
          currentBackgroundDerivativeRequirement()
        );
        if (derivative) {
          if (preloadRequestId !== state.backgroundPreloadRequestId) {
            URL.revokeObjectURL(derivative.objectUrl);
            return;
          }
          state.preloadedBackground = {
            assetRef: settings.bgVal,
            ...derivative,
            colorHint: settings.bgColorHint || derivative.colorHint
          };
          state.backgroundPreloadError = "";
          return;
        }
        const blob = await readProfileAssetBlob(settings.bgVal);
        await validateStoredBackgroundBlob(blob);
        const decoded = await decodeBackgroundBlob(blob, {
          deriveColorHint: !settings.bgColorHint
        });
        if (preloadRequestId !== state.backgroundPreloadRequestId) {
          URL.revokeObjectURL(decoded.objectUrl);
          return;
        }
        state.preloadedBackground = {
          assetRef: settings.bgVal,
          sourceIdentity,
          ...decoded
        };
      } else {
        const image = await decodeBackgroundSource(settings.bgVal);
        if (preloadRequestId !== state.backgroundPreloadRequestId) return;
        state.preloadedBackground = {
          dataUrl: settings.bgVal,
          image,
          colorHint: settings.bgColorHint || deriveBackgroundColorHint(image)
        };
      }
      state.backgroundPreloadError = "";
    } catch {
      if (preloadRequestId === state.backgroundPreloadRequestId) {
        state.backgroundPreloadError = "Lia could not read the saved background image. Select it again or choose another image.";
      }
    }
    return;
  }
  if (settings.bgType !== "url" || !settings.bgVal) return;
  const cacheKey = backgroundCacheKey(settings.bgVal);
  if (!state.backgroundCache[cacheKey]) return;
  try {
    const sourceIdentity = backgroundSourceIdentity("url", settings.bgVal);
    const derivative = await readBackgroundDerivative(
      sourceIdentity,
      currentBackgroundDerivativeRequirement()
    );
    if (derivative) {
      if (preloadRequestId !== state.backgroundPreloadRequestId) {
        URL.revokeObjectURL(derivative.objectUrl);
        return;
      }
      state.preloadedBackground = {
        cacheKey,
        ...derivative,
        colorHint: settings.bgColorHint || derivative.colorHint
      };
      return;
    }
    const responseCache = await getBackgroundResponseCache();
    const response = await responseCache?.match(cacheKey);
    if (!response) throw new Error("cached background data is missing");
    const blob = await response.blob();
    if (!blob.size || blob.size > MAX_REMOTE_BACKGROUND_BYTES
        || !BACKGROUND_UPLOAD_TYPES.has(blob.type)) {
      throw new Error("cached background data is invalid");
    }
    await validateStoredBackgroundBlob(blob);
    const decoded = await decodeBackgroundBlob(blob, {
      deriveColorHint: !settings.bgColorHint
    });
    if (preloadRequestId !== state.backgroundPreloadRequestId) {
      URL.revokeObjectURL(decoded.objectUrl);
      return;
    }
    state.preloadedBackground = {
      cacheKey,
      sourceIdentity,
      ...decoded
    };
  } catch {
    if (preloadRequestId !== state.backgroundPreloadRequestId || state.pageUnloading) return;
    delete state.backgroundCache[cacheKey];
    scheduleBackgroundCacheSave();
    const responseCache = await getBackgroundResponseCache();
    await responseCache?.delete(cacheKey);
  }
}

function releasePreloadedBackground() {
  if (state.preloadedBackground?.objectUrl) {
    URL.revokeObjectURL(state.preloadedBackground.objectUrl);
  }
  state.preloadedBackground = null;
}

async function loadAndApplyUploadedBackground(assetRef, requestId) {
  try {
    const blob = await readProfileAssetBlob(assetRef);
    await validateStoredBackgroundBlob(blob);
    const decoded = await decodeBackgroundBlob(blob, {
      deriveColorHint: !state.settings.bgColorHint
    });
    if (requestId !== state.backgroundValidationRequestId
        || state.settings.bgType !== "upload"
        || state.settings.bgVal !== assetRef) {
      URL.revokeObjectURL(decoded.objectUrl);
      return;
    }
    releaseBackgroundObjectUrl();
    state.backgroundObjectUrl = decoded.objectUrl;
    setBackgroundStatus("");
    applyBackgroundImage(decoded.objectUrl);
    rememberDisplayedBackground("upload", assetRef);
    state.displayedBackgroundDerivative = null;
    applyLabelColor({ backgroundColorHint: decoded.colorHint });
    queueBackgroundColorHintPersistence(decoded.colorHint, "upload", assetRef);
    scheduleBackgroundDerivativeFromDecoded(
      decoded,
      backgroundSourceIdentity("upload", assetRef)
    );
  } catch {
    if (requestId === state.backgroundValidationRequestId
        && state.settings.bgType === "upload"
        && state.settings.bgVal === assetRef) {
      setBackgroundStatus("The uploaded background is unavailable. Select the image again.");
    }
  }
}

async function applyCachedBackground(imageUrl, cacheKey, requestId) {
  try {
    const responseCache = await getBackgroundResponseCache();
    const response = await responseCache?.match(cacheKey);
    if (!response) throw new Error("cached background data is missing");
    const blob = await response.blob();
    if (!blob.size || blob.size > MAX_REMOTE_BACKGROUND_BYTES
        || !BACKGROUND_UPLOAD_TYPES.has(blob.type)) {
      throw new Error("cached background data is invalid");
    }
    await validateStoredBackgroundBlob(blob);
    await decodeAndApplyBackgroundBlob(blob, imageUrl, requestId);
  } catch {
    if (state.pageUnloading) return;
    delete state.backgroundCache[cacheKey];
    scheduleBackgroundCacheSave();
    if (requestId === state.backgroundValidationRequestId
        && state.settings.bgType === "url"
        && state.settings.bgVal === imageUrl) {
      setBackgroundStatus("Downloading the background again…", "loading");
      void refreshBackgroundCache(imageUrl, cacheKey, requestId);
    }
  }
}

async function refreshBackgroundCache(imageUrl, cacheKey, requestId) {
  if (!connectedFeaturesEnabled()) {
    if (requestId === state.backgroundValidationRequestId) {
      setBackgroundStatus("Enable online features to download this background.");
    }
    return;
  }
  const controller = new AbortController();
  state.backgroundFetchController = controller;
  const timeoutId = setTimeout(() => controller.abort(), BACKGROUND_FETCH_TIMEOUT_MS);
  try {
    if (!connectedFeaturesEnabled()) throw new DOMException("Online features disabled", "AbortError");
    const response = await fetchRemote(imageUrl, { cache: "no-cache", signal: controller.signal });
    if (!response.ok) throw new Error(backgroundHttpErrorMessage(response.status));

    const contentLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > MAX_REMOTE_BACKGROUND_BYTES) {
      throw new Error(`The background is larger than ${formatByteLimit(MAX_REMOTE_BACKGROUND_BYTES)}.`);
    }
    const blob = await readLimitedImageBlob(
      response,
      "",
      MAX_REMOTE_BACKGROUND_BYTES,
      "background"
    );
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const contentType = staticBackgroundFormatContentType(bytes);
    if (!contentType) {
      throw new Error("The background must be a static PNG, JPEG, or WebP image.");
    }
    if (!backgroundDimensionsAreSafe(bytes, contentType)) {
      throw new Error("Use a background no larger than 40 megapixels, with neither side longer than 16,384 pixels.");
    }
    const validatedBlob = new Blob([bytes], { type: contentType });
    const decodedBackground = await decodeBackgroundBlob(validatedBlob, {
      deriveColorHint: !state.settings.bgColorHint
    });

    if (!connectedFeaturesEnabled() || requestId !== state.backgroundValidationRequestId) {
      URL.revokeObjectURL(decodedBackground.objectUrl);
      return;
    }

    let cacheWarning = "";
    const responseCache = await getBackgroundResponseCache();
    if (responseCache) {
      try {
        await responseCache.put(cacheKey, new Response(validatedBlob, {
          headers: { "content-type": contentType }
        }));
        state.backgroundCache[cacheKey] = {
          cachedAt: Date.now(),
          byteSize: validatedBlob.size,
          contentType
        };
        const evictedUrls = await enforceBackgroundCacheLimit(`url:${cacheKey}`);
        await deleteBackgroundResponses(evictedUrls);
        scheduleBackgroundCacheSave();
      } catch (error) {
        console.warn("Unable to persist background cache", error);
        cacheWarning = "Background loaded, but Lia could not save an offline copy.";
      }
    } else {
      cacheWarning = "Background loaded, but this browser cannot save an offline copy here.";
    }

    if (requestId === state.backgroundValidationRequestId
        && state.settings.bgType === "url"
        && state.settings.bgVal === imageUrl) {
      applyDecodedBackground(decodedBackground, imageUrl, requestId);
      setBackgroundStatus(cacheWarning);
    } else {
      URL.revokeObjectURL(decodedBackground.objectUrl);
    }
  } catch (error) {
    const requestIsCurrent = requestId === state.backgroundValidationRequestId
      && state.settings.bgType === "url"
      && state.settings.bgVal === imageUrl;
    if (requestIsCurrent && !state.backgroundCache[cacheKey]) {
      const message = error?.name === "AbortError"
        ? "The background took too long to load. Check the URL and try again."
        : backgroundLoadErrorMessage(error);
      setBackgroundStatus(message);
    }
    if (error?.name !== "AbortError") {
      console.warn("Unable to cache background image", error);
    }
  } finally {
    clearTimeout(timeoutId);
    if (state.backgroundFetchController === controller) state.backgroundFetchController = null;
  }
}

async function decodeAndApplyBackgroundBlob(blob, imageUrl, requestId) {
  if (requestId !== state.backgroundValidationRequestId
      || state.settings.bgType !== "url"
      || state.settings.bgVal !== imageUrl) return;
  const decodedBackground = await decodeBackgroundBlob(blob, {
    deriveColorHint: !state.settings.bgColorHint
  });
  applyDecodedBackground(decodedBackground, imageUrl, requestId);
}

function deriveBackgroundColorHint(image) {
  const sourceWidth = image.naturalWidth || image.width;
  const sourceHeight = image.naturalHeight || image.height;
  if (!sourceWidth || !sourceHeight) return "";

  try {
    const sampleSize = 32;
    const canvas = document.createElement("canvas");
    canvas.width = sampleSize;
    canvas.height = sampleSize;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return "";

    const viewportWidth = document.documentElement?.clientWidth || sourceWidth;
    const viewportHeight = document.documentElement?.clientHeight || sourceHeight;
    const targetAspect = viewportWidth / viewportHeight;
    const sourceAspect = sourceWidth / sourceHeight;
    let sourceX = 0;
    let sourceY = 0;
    let cropWidth = sourceWidth;
    let cropHeight = sourceHeight;
    if (sourceAspect > targetAspect) {
      cropWidth = sourceHeight * targetAspect;
      sourceX = (sourceWidth - cropWidth) / 2;
    } else if (sourceAspect < targetAspect) {
      cropHeight = sourceWidth / targetAspect;
      sourceY = (sourceHeight - cropHeight) / 2;
    }
    context.drawImage(
      image,
      sourceX,
      sourceY,
      cropWidth,
      cropHeight,
      0,
      0,
      sampleSize,
      sampleSize
    );

    const pixels = context.getImageData(0, 0, sampleSize, sampleSize).data;
    let alphaTotal = 0;
    let redTotal = 0;
    let greenTotal = 0;
    let blueTotal = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      const alpha = pixels[index + 3] / 255;
      if (!alpha) continue;
      alphaTotal += alpha;
      redTotal += pixels[index] * alpha;
      greenTotal += pixels[index + 1] * alpha;
      blueTotal += pixels[index + 2] * alpha;
    }
    if (!alphaTotal) return "";
    return `#${[redTotal, greenTotal, blueTotal]
      .map((total) => Math.round(total / alphaTotal).toString(16).padStart(2, "0"))
      .join("")}`;
  } catch {
    return "";
  }
}

function queueBackgroundColorHintPersistence(colorHint, bgType, bgVal) {
  if (!isHexColor(colorHint)) return;
  void persistBackgroundColorHint(colorHint.toLowerCase(), bgType, bgVal).catch((error) => {
    if (error?.name === "StorageError") reportStorageError(error);
    else console.warn("Unable to save the background startup color", error);
  });
}

async function persistBackgroundColorHint(colorHint, bgType, bgVal) {
  const profileId = state.activeProfileId;
  await enqueueActiveProfileSave(async () => {
    const profile = state.activeProfile;
    const currentSettings = sanitizeSettings(state.settings);
    if (!profile
        || profile.id !== profileId
        || currentSettings.bgType !== bgType
        || currentSettings.bgVal !== bgVal
        || currentSettings.bgColorHint === colorHint) return;

    const nextSettings = { ...currentSettings, bgColorHint: colorHint };
    const nextProfile = { ...profile, settings: nextSettings };
    assertActiveProfileWithinStorageLimit({ settings: nextSettings });
    await saveProfileRecord(nextProfile);
    state.activeProfile = nextProfile;
    if (state.activeProfileId === profileId
        && state.settings.bgType === bgType
        && state.settings.bgVal === bgVal) {
      state.settings = { ...state.settings, bgColorHint: colorHint };
      applyLabelColor();
    }
  });
}

async function decodeBackgroundBlob(blob, { deriveColorHint = false } = {}) {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const image = await decodeBackgroundSource(objectUrl);
    return {
      objectUrl,
      image,
      sourceContentType: blob.type,
      colorHint: deriveColorHint ? deriveBackgroundColorHint(image) : ""
    };
  } catch {
    URL.revokeObjectURL(objectUrl);
    throw new Error("Lia could not read this background image. Try another static PNG, JPEG, or WebP.");
  }
}

async function validateStoredBackgroundBlob(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (!isSupportedStaticBackgroundBytes(bytes, blob.type)) {
    throw new Error("The stored background is unsupported or exceeds Lia's pixel-dimension limit.");
  }
}

async function decodeBackgroundSource(imageUrl) {
  const image = new Image();
  image.src = imageUrl;
  if (typeof image.decode === "function") {
    await image.decode();
  } else {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = reject;
    });
  }
  return image;
}

// Decode warming makes an icon's bitmap ready before the atomic grid render so
// the browser can paint uploaded and fallback icons in the same frame as their
// remote counterparts instead of one frame later. Failures are non-fatal: the
// source still renders through its normal asynchronous path.
function warmIconDecode(imageUrl) {
  if (!imageUrl) return Promise.resolve();
  return decodeBackgroundSource(imageUrl).catch((err) => { console.warn('Icon decode warming failed:', err); });
}

function applyDecodedBackground(decodedBackground, imageUrl, requestId) {
  if (requestId !== state.backgroundValidationRequestId
      || state.settings.bgType !== "url"
      || state.settings.bgVal !== imageUrl) {
    URL.revokeObjectURL(decodedBackground.objectUrl);
    return;
  }
  releaseBackgroundObjectUrl();
  state.backgroundObjectUrl = decodedBackground.objectUrl;
  state.displayedBackgroundDerivative = decodedBackground.derivative
    ? {
        sourceIdentity: decodedBackground.sourceIdentity,
        width: decodedBackground.derivative.width,
        height: decodedBackground.derivative.height
      }
    : null;
  setBackgroundStatus("");
  applyBackgroundImage(decodedBackground.objectUrl);
  rememberDisplayedBackground("url", imageUrl);
  applyLabelColor({ backgroundColorHint: decodedBackground.colorHint });
  queueBackgroundColorHintPersistence(decodedBackground.colorHint, "url", imageUrl);
  scheduleBackgroundDerivativeFromDecoded(
    decodedBackground,
    backgroundSourceIdentity("url", imageUrl)
  );
}

function releaseBackgroundObjectUrl() {
  if (state.backgroundObjectUrl) URL.revokeObjectURL(state.backgroundObjectUrl);
  state.backgroundObjectUrl = "";
  state.displayedBackgroundDerivative = null;
}

// Bot challenges (such as Cloudflare's) answer 403 even after the user passes
// them in a tab: Lia's cross-site fetch does not send that tab's clearance
// cookie, so retrying cannot succeed. Adding the saved file from the device always works.
function backgroundHttpErrorMessage(status) {
  if (status === 401 || status === 403) {
    return `The site blocked Lia from downloading this image (HTTP ${status}). Save the image, then paste, drop, or choose it in the Image field.`;
  }
  if (status === 429) {
    return "The site is limiting downloads (HTTP 429). Try again later, or save the image and paste, drop, or choose it in the Image field.";
  }
  return `The background could not load (HTTP ${status}). Check the URL and try again.`;
}

function backgroundLoadErrorMessage(error) {
  const message = error instanceof Error ? error.message : "";
  if (error instanceof TypeError || error?.name === "NetworkError") {
    return "Lia could not download this background. Check your connection and the URL, then try again.";
  }
  if (message === "background exceeds the size limit") {
    return `The background is larger than ${formatByteLimit(MAX_REMOTE_BACKGROUND_BYTES)}.`;
  }
  if (message === "empty background response") {
    return "The background URL returned an empty response.";
  }
  return message || "Lia could not load the background image. Check the URL and try again.";
}

async function loadBackgroundState(cacheState) {
  loadBackgroundDerivatives(cacheState.backgroundDerivatives);
  await loadBackgroundCache(cacheState.backgroundCache);
}

function loadBackgroundDerivatives(raw) {
  state.backgroundDerivatives = {};
  let changed = false;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [sourceIdentity, storedEntry] of Object.entries(raw)) {
      let entry = storedEntry;
      if (entry && typeof entry === "object" && "sourceContentType" in entry
          && !BACKGROUND_UPLOAD_TYPES.has(entry.sourceContentType)) {
        // Invalid optional provenance does not invalidate otherwise usable bytes.
        const { sourceContentType, ...withoutProvenance } = entry;
        entry = withoutProvenance;
        changed = true;
      }
      if (isValidBackgroundDerivativeEntry(sourceIdentity, entry)) {
        state.backgroundDerivatives[sourceIdentity] = entry;
      } else {
        changed = true;
      }
    }
  } else if (raw != null) {
    changed = true;
  }
  if (changed) scheduleBackgroundDerivativeSave();
}

function isValidBackgroundDerivativeEntry(sourceIdentity, entry) {
  return typeof sourceIdentity === "string"
    && sourceIdentity.length <= MAX_URL_LENGTH + 32
    && (sourceIdentity.startsWith("url:") || sourceIdentity.startsWith("asset:"))
    && entry
    && typeof entry.cacheKey === "string"
    && entry.cacheKey.startsWith(BACKGROUND_DERIVATIVE_URL_PREFIX)
    && Number.isInteger(entry.width)
    && entry.width > 0
    && entry.width <= BACKGROUND_DIMENSION_LIMITS.maxDimension
    && Number.isInteger(entry.height)
    && entry.height > 0
    && entry.height <= BACKGROUND_DIMENSION_LIMITS.maxDimension
    && Number.isFinite(entry.cachedAt)
    && Number.isFinite(entry.byteSize)
    && entry.byteSize > 0
    && entry.byteSize <= MAX_REMOTE_BACKGROUND_BYTES
    && BACKGROUND_UPLOAD_TYPES.has(entry.contentType)
    && (!("sourceContentType" in entry) || BACKGROUND_UPLOAD_TYPES.has(entry.sourceContentType));
}

async function loadBackgroundCache(raw) {
  state.backgroundCache = {};
  let changed = false;
  if (raw && typeof raw === "object") {
    for (const [url, entry] of Object.entries(raw)) {
      if (isValidBackgroundCacheEntry(url, entry)) state.backgroundCache[url] = entry;
      else changed = true;
    }
  }
  const evictedUrls = await enforceBackgroundCacheLimit();
  if (evictedUrls.length) {
    changed = true;
    void deleteBackgroundResponses(evictedUrls).catch((error) => {
      console.warn("Unable to evict background cache entries", error);
    });
  }
  if (changed) {
    scheduleBackgroundCacheSave();
    scheduleBackgroundDerivativeSave();
  }
  scheduleBackgroundCacheMaintenance();
}

function scheduleBackgroundCacheMaintenance() {
  const runMaintenance = () => {
    void reconcileBackgroundCache().catch((error) => {
      console.warn("Unable to reconcile background cache", error);
    });
  };
  if (globalThis.requestIdleCallback) {
    globalThis.requestIdleCallback(runMaintenance, { timeout: 5_000 });
  } else {
    setTimeout(runMaintenance, 2_000);
  }
}

async function getBackgroundResponseCache() {
  if (state.backgroundResponseCache) return state.backgroundResponseCache;
  state.backgroundResponseCache = await state.backgroundResponseCachePromise;
  return state.backgroundResponseCache;
}

async function reconcileBackgroundCache() {
  const responseCache = await getBackgroundResponseCache();
  if (!responseCache) return;
  const reconciliationStartedAt = Date.now();
  const cachedRequests = await responseCache.keys();
  const cachedUrls = new Set(cachedRequests.map((request) => request.url));
  let changed = false;
  for (const url of Object.keys(state.backgroundCache)) {
    if (!cachedUrls.has(url)
        && state.backgroundCache[url].cachedAt < reconciliationStartedAt) {
      delete state.backgroundCache[url];
      const sourceIdentity = `url:${url}`;
      if (state.backgroundDerivatives[sourceIdentity]?.cachedAt < reconciliationStartedAt) {
        delete state.backgroundDerivatives[sourceIdentity];
      }
      changed = true;
    }
  }
  for (const [sourceIdentity, entry] of Object.entries(state.backgroundDerivatives)) {
    if (cachedUrls.has(entry.cacheKey) || entry.cachedAt >= reconciliationStartedAt) continue;
    delete state.backgroundDerivatives[sourceIdentity];
    changed = true;
  }
  // An adoption can land while an earlier deletion or the stored-metadata read
  // yields, so the local check runs again right before each delete.
  const knownLocally = (url) => Boolean(state.backgroundCache[url])
    || Object.values(state.backgroundDerivatives).some((entry) => entry.cacheKey === url)
    || state.backgroundDerivativeStagedKeys?.has(url);
  for (const request of cachedRequests) {
    if (knownLocally(request.url) || await storedBackgroundMetadataKnows(request.url)
        || knownLocally(request.url)) {
      continue;
    }
    await responseCache.delete(request);
  }
  if (changed) {
    scheduleBackgroundCacheSave();
    scheduleBackgroundDerivativeSave();
  }
}

// Another tab may have cached a response and not yet shared it with this tab.
// Before deleting a response as an orphan, check the stored metadata, which
// holds every tab's saved entries. An unreadable store counts as known.
async function storedBackgroundMetadataKnows(responseUrl) {
  try {
    const stored = await storageGetItems([BACKGROUND_CACHE_KEY, BACKGROUND_DERIVATIVE_CACHE_KEY]);
    const sources = stored[BACKGROUND_CACHE_KEY];
    const derivatives = stored[BACKGROUND_DERIVATIVE_CACHE_KEY];
    return Boolean(sources && typeof sources === "object" && Object.hasOwn(sources, responseUrl))
      || Boolean(derivatives && typeof derivatives === "object"
        && Object.values(derivatives).some((entry) => entry?.cacheKey === responseUrl));
  } catch (error) {
    console.warn("Unable to check stored background metadata", error);
    return true;
  }
}

function isValidBackgroundCacheEntry(url, entry) {
  return isHttpUrl(url)
    && entry
    && Number.isFinite(entry.cachedAt)
    && Number.isFinite(entry.byteSize)
    && entry.byteSize > 0
    && entry.byteSize <= MAX_REMOTE_BACKGROUND_BYTES
    && BACKGROUND_UPLOAD_TYPES.has(entry.contentType);
}

function backgroundEntryByteSize(entry) {
  return Number.isFinite(entry?.byteSize) && entry.byteSize > 0 ? entry.byteSize : 0;
}

async function enforceBackgroundCacheLimit(stagedSourceIdentity = "") {
  let sourceCount = Object.keys(state.backgroundCache).length;
  let totalBytes = [...Object.values(state.backgroundCache), ...Object.values(state.backgroundDerivatives)]
    .reduce((total, entry) => total + backgroundEntryByteSize(entry), 0);
  if (sourceCount <= MAX_BACKGROUND_CACHE_ENTRIES && totalBytes <= MAX_BACKGROUND_CACHE_BYTES) return [];
  const records = await loadAllProfileRecords();
  const referenced = new Set(records.map((profile) => backgroundSourceIdentity(profile.settings.bgType, profile.settings.bgVal)));
  const protectedSources = new Set([
    stagedSourceIdentity,
    backgroundSourceIdentity(state.settings?.bgType, state.settings?.bgVal),
    state.preloadedBackground?.sourceIdentity
  ]);
  // Re-read after the reference scan: another cache write may have completed.
  sourceCount = Object.keys(state.backgroundCache).length;
  const candidates = [
    ...Object.entries(state.backgroundCache).map(([key, entry]) => ({ key, entry, source: `url:${key}`, derivative: false })),
    ...Object.entries(state.backgroundDerivatives).map(([key, entry]) => ({ key, entry, source: key, derivative: true }))
  ];
  const priority = (candidate) => protectedSources.has(candidate.source) ? 2 : referenced.has(candidate.source) ? 1 : 0;
  candidates.sort((a, b) => priority(a) - priority(b)
    || Number(b.derivative) - Number(a.derivative) || a.entry.cachedAt - b.entry.cachedAt);
  totalBytes = candidates.reduce((total, candidate) => total + backgroundEntryByteSize(candidate.entry), 0);
  const evicted = [];
  for (const candidate of candidates) {
    if (sourceCount <= MAX_BACKGROUND_CACHE_ENTRIES && totalBytes <= MAX_BACKGROUND_CACHE_BYTES) break;
    if (candidate.derivative && totalBytes <= MAX_BACKGROUND_CACHE_BYTES) continue;
    const entries = candidate.derivative ? state.backgroundDerivatives : state.backgroundCache;
    if (entries[candidate.key] !== candidate.entry) continue;
    delete entries[candidate.key];
    totalBytes -= backgroundEntryByteSize(candidate.entry);
    evicted.push(candidate.derivative ? candidate.entry.cacheKey : candidate.key);
    if (!candidate.derivative) sourceCount -= 1;
  }
  return evicted;
}

async function deleteBackgroundResponses(urls) {
  if (!urls.length) return;
  const responseCache = await getBackgroundResponseCache();
  if (!responseCache) return;
  await Promise.allSettled(urls.map((url) => responseCache.delete(url)));
}

function backgroundCacheKey(imageUrl) {
  const url = new URL(imageUrl);
  url.hash = "";
  return url.href;
}

function backgroundSourceIdentity(bgType, bgVal) {
  if (bgType === "url" && isHttpUrl(bgVal)) return `url:${backgroundCacheKey(bgVal)}`;
  if (bgType === "upload" && isProfileAssetRef(bgVal)) return `asset:${bgVal}`;
  return "";
}

function currentBackgroundDerivativeRequirement() {
  return backgroundDerivativeRequirement({
    width: document.documentElement?.clientWidth || globalThis.innerWidth,
    height: document.documentElement?.clientHeight || globalThis.innerHeight,
    pixelRatio: globalThis.devicePixelRatio || 1
  }, BACKGROUND_DERIVATIVE_BUCKET_SIZE);
}

async function readBackgroundDerivative(sourceIdentity, requirement) {
  const entry = state.backgroundDerivatives[sourceIdentity];
  if (!entry || !backgroundDerivativeCovers(entry, requirement)) return null;
  let responseCache, response, blob;
  try {
    responseCache = await getBackgroundResponseCache();
    response = await responseCache?.match(entry.cacheKey);
    if (response) blob = await response.blob();
  } catch (error) {
    console.warn("Unable to read a background derivative; trying the original image", error);
    return null;
  }
  if (blob?.size && blob.size === entry.byteSize
      && blob.type === entry.contentType && blob.size <= MAX_REMOTE_BACKGROUND_BYTES) {
    try {
      const decoded = await decodeBackgroundBlob(blob);
      return { ...decoded, sourceContentType: entry.sourceContentType || "", derivative: entry, sourceIdentity };
    } catch {
      if (state.pageUnloading) return null;
      // Invalid derivatives are disposable; the original source remains usable.
    }
  }
  if (state.backgroundDerivatives[sourceIdentity] === entry) {
    delete state.backgroundDerivatives[sourceIdentity];
    scheduleBackgroundDerivativeSave();
  }
  if (response) {
    try {
      await responseCache.delete(entry.cacheKey);
    } catch (error) {
      console.warn("Unable to remove an invalid background derivative", error);
    }
  }
  return null;
}

function backgroundDerivativeCacheKey() {
  return `${BACKGROUND_DERIVATIVE_URL_PREFIX}${crypto.randomUUID()}`;
}

async function createBackgroundDerivative(image, sourceIdentity, requirement, {
  sourceContentType = "",
  replaceEntry = null,
  retainIf = () => true
} = {}) {
  const previous = state.backgroundDerivatives[sourceIdentity];
  const canAdopt = () => retainIf()
    && state.backgroundDerivatives[sourceIdentity] === previous
    && (replaceEntry ? previous === replaceEntry
      : !backgroundDerivativeCovers(previous, requirement));
  if (!canAdopt()) return null;
  const source = {
    width: image.naturalWidth || image.width,
    height: image.naturalHeight || image.height
  };
  const dimensions = backgroundDerivativeDimensions(source, requirement);
  if (!dimensions
      || (dimensions.width === source.width && dimensions.height === source.height)) return null;
  // Only validated JPEG originals are opaque. PNG/WebP must retain alpha.
  const contentType = sourceContentType === "image/jpeg" ? "image/jpeg" : "image/webp";
  const canvas = document.createElement("canvas");
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, dimensions.width, dimensions.height);
  // JPEG needs a higher quality setting to retain the texture of the WebP
  // copies it replaces; the smaller dimensions still reduce decode cost.
  let quality = contentType === "image/jpeg" ? 0.97 : 0.92;
  let blob;
  for (let attempt = 0; attempt < 4; attempt++) {
    blob = await canvasToBlob(canvas, contentType, quality);
    if (!canAdopt() || !blob?.size || blob.type !== contentType) return null;
    if (blob.size <= MAX_REMOTE_BACKGROUND_BYTES) break;
    if (contentType !== "image/jpeg" || quality === 0.25 || attempt === 3) {
      console.warn("Unable to fit a background derivative within the cache byte limit");
      return null;
    }
    // High-resolution JPEG copies can exceed the budget even when their original
    // fits. Bound extra encoding work and keep the durable original unchanged.
    // Quality and encoded size are nonlinear; reserve the last attempt for the floor.
    quality = attempt === 2 ? 0.25 : Math.max(0.25, Math.min(
      quality - 0.05, quality * Math.sqrt(MAX_REMOTE_BACKGROUND_BYTES / blob.size) * 0.95
    ));
  }
  const responseCache = await getBackgroundResponseCache();
  if (!responseCache || !canAdopt()) return null;
  const cacheKey = backgroundDerivativeCacheKey();
  // This tab's maintenance must not delete a candidate during its cache write.
  // Other tabs can still evict disposable bytes; reads recover from the original.
  const stagedKeys = state.backgroundDerivativeStagedKeys ||= new Set();
  stagedKeys.add(cacheKey);
  try {
    await responseCache.put(cacheKey, new Response(blob, {
      headers: { "content-type": blob.type }
    }));
    if (!canAdopt()) {
      await responseCache.delete(cacheKey);
      stagedKeys.delete(cacheKey);
      return null;
    }
  } catch (error) {
    // A rejected or obsolete write never removes the last usable copy.
    try { await responseCache.delete(cacheKey); } catch {}
    stagedKeys.delete(cacheKey);
    throw error;
  }
  const entry = {
    cacheKey,
    width: dimensions.width,
    height: dimensions.height,
    cachedAt: Date.now(),
    byteSize: blob.size,
    contentType: blob.type,
    ...(BACKGROUND_UPLOAD_TYPES.has(sourceContentType) ? { sourceContentType } : {})
  };
  state.backgroundDerivatives[sourceIdentity] = entry;
  stagedKeys.delete(cacheKey);
  // Publish adoption even if asynchronous cleanup fails or takes longer than the save timer.
  scheduleBackgroundDerivativeSave();
  if (previous?.cacheKey && previous.cacheKey !== cacheKey) {
    try { await responseCache.delete(previous.cacheKey); }
    catch (error) { console.warn("Unable to remove an old background derivative", error); }
  }
  try {
    const evictedUrls = await enforceBackgroundCacheLimit(sourceIdentity);
    await deleteBackgroundResponses(evictedUrls);
  } catch (error) {
    console.warn("Unable to maintain the background cache", error);
  }
  scheduleBackgroundCacheSave();
  // Eviction can change derivative metadata after the earlier save has already run.
  scheduleBackgroundDerivativeSave();
  return state.backgroundDerivatives[sourceIdentity] === entry ? { blob, entry } : null;
}

function backgroundDerivativeNeedsFormatUpgrade(entry) {
  return entry?.contentType === "image/webp"
    && (!BACKGROUND_UPLOAD_TYPES.has(entry.sourceContentType)
      || entry.sourceContentType === "image/jpeg");
}

function scheduleBackgroundDerivativeTask(sourceIdentity, requirement, operation) {
  state.backgroundDerivativeTask?.cancel();
  const generation = ++state.backgroundDerivativeGeneration;
  let frameId = null, idleId = null, timerId = null;
  let disposed = false, queued = false, started = false;
  let paintEpoch = 0;
  const retainIf = () => !disposed
    && generation === state.backgroundDerivativeGeneration
    && sourceIdentity === backgroundSourceIdentity(state.settings.bgType, state.settings.bgVal);
  const clearPending = () => {
    if (frameId !== null) cancelAnimationFrame(frameId);
    if (idleId !== null) globalThis.cancelIdleCallback?.(idleId);
    if (timerId !== null) clearTimeout(timerId);
    frameId = idleId = timerId = null;
  };
  const cancel = () => {
    disposed = true;
    clearPending();
    document.removeEventListener("visibilitychange", onVisibilityChange);
    if (state.backgroundDerivativeTask === task) state.backgroundDerivativeTask = null;
  };
  const enqueue = () => {
    idleId = timerId = null;
    if (!retainIf()) return cancel();
    if (document.visibilityState === "hidden") return;
    queued = true;
    const readyEpoch = paintEpoch;
    // Serialize large canvas jobs, including replacements of legacy copies.
    state.backgroundDerivativeOperation = (state.backgroundDerivativeOperation || Promise.resolve())
      .then(async () => {
        queued = false;
        if (!retainIf()) return cancel();
        if (document.visibilityState === "hidden" || readyEpoch !== paintEpoch) return scheduleFrames();
        started = true;
        document.removeEventListener("visibilitychange", onVisibilityChange);
        await operation(retainIf);
      })
      .catch(error => console.warn("Unable to cache a display-sized background", error))
      .finally(() => { if (started || !retainIf()) cancel(); });
  };
  const scheduleFrames = () => {
    clearPending();
    if (!retainIf()) return cancel();
    if (queued || started || document.visibilityState === "hidden") return;
    // The first callback may precede the committed view's paint. Cross a second
    // visible frame before requesting disposable canvas work.
    frameId = requestAnimationFrame(() => {
      frameId = requestAnimationFrame(() => {
        frameId = null;
        if (!retainIf()) return cancel();
        if (document.visibilityState === "hidden") return;
        if (globalThis.requestIdleCallback) idleId = requestIdleCallback(enqueue, { timeout: 2_000 });
        else timerId = setTimeout(enqueue, 0);
      });
    });
  };
  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden") {
      paintEpoch += 1;
      clearPending();
    } else scheduleFrames();
  };
  const task = { sourceIdentity, requirement, cancel };
  state.backgroundDerivativeTask = task;
  document.addEventListener("visibilitychange", onVisibilityChange);
  scheduleFrames();
}

function scheduleBackgroundDerivativeFromDecoded(decoded, sourceIdentity) {
  if (decoded.derivative) {
    if (backgroundDerivativeNeedsFormatUpgrade(decoded.derivative)) scheduleActiveBackgroundDerivativeUpgrade();
    return;
  }
  const requirement = currentBackgroundDerivativeRequirement();
  const existing = state.backgroundDerivatives[sourceIdentity];
  const sourceDimensions = {
    width: decoded.image?.naturalWidth || decoded.image?.width,
    height: decoded.image?.naturalHeight || decoded.image?.height
  };
  const desired = backgroundDerivativeDimensions(sourceDimensions, requirement);
  if (!sourceIdentity || !requirement || !desired
      || backgroundDerivativeCovers(existing, requirement)
      || (desired.width === sourceDimensions.width && desired.height === sourceDimensions.height)) return;
  scheduleBackgroundDerivativeTask(sourceIdentity, requirement, retainIf => (
    createBackgroundDerivative(decoded.image, sourceIdentity, requirement, {
      sourceContentType: decoded.sourceContentType, retainIf
    })
  ));
}

function scheduleActiveBackgroundDerivativeUpgrade() {
  clearTimeout(state.backgroundDerivativeResizeTimer);
  state.backgroundDerivativeResizeTimer = setTimeout(() => {
    upgradeActiveBackgroundDerivative();
  }, BACKGROUND_DERIVATIVE_RESIZE_DEBOUNCE_MS);
}

function upgradeActiveBackgroundDerivative() {
  const { bgType, bgVal } = state.settings;
  const sourceIdentity = backgroundSourceIdentity(bgType, bgVal);
  const requirement = currentBackgroundDerivativeRequirement();
  if (!sourceIdentity || !requirement) return;
  const existing = state.backgroundDerivatives[sourceIdentity];
  const covered = backgroundDerivativeCovers(existing, requirement);
  if (covered && !backgroundDerivativeNeedsFormatUpgrade(existing)) return;
  // A format-only replacement must not shrink a larger useful cached copy.
  const target = covered ? {
    width: Math.max(requirement.width, existing.width),
    height: Math.max(requirement.height, existing.height)
  } : requirement;
  const pending = state.backgroundDerivativeTask;
  // Every queued creation uses the validated original's MIME type, including resizes.
  if (pending?.sourceIdentity === sourceIdentity
      && pending.requirement.width >= target.width
      && pending.requirement.height >= target.height) return;
  scheduleBackgroundDerivativeTask(sourceIdentity, target, retainIf => (
    regenerateBackgroundDerivative(bgType, bgVal, sourceIdentity, target, existing, covered, retainIf)
  ));
}

async function regenerateBackgroundDerivative(bgType, bgVal, sourceIdentity, requirement, existing, covered, retainIf) {
  let blob;
  if (bgType === "upload") blob = await readProfileAssetBlob(bgVal);
  else {
    const responseCache = await getBackgroundResponseCache();
    const response = await responseCache?.match(backgroundCacheKey(bgVal));
    blob = await response?.blob();
  }
  if (!blob || !retainIf() || state.backgroundDerivatives[sourceIdentity] !== existing) return;
  if (!BACKGROUND_UPLOAD_TYPES.has(blob.type) || !blob.size
      || blob.size > MAX_REMOTE_BACKGROUND_BYTES) return;
  // Legacy provenance is learned from validated bytes. Known originals retain
  // the existing resize fast path instead of repeating header inspection.
  if (existing?.sourceContentType !== blob.type) await validateStoredBackgroundBlob(blob);
  if (!retainIf() || state.backgroundDerivatives[sourceIdentity] !== existing) return;
  if (covered && blob.type !== "image/jpeg") {
    // Remember legacy PNG/WebP provenance once, without decoding another copy.
    state.backgroundDerivatives[sourceIdentity] = { ...existing, sourceContentType: blob.type };
    scheduleBackgroundDerivativeSave();
    return;
  }
  const requestId = state.backgroundValidationRequestId;
  const decodedSource = await decodeBackgroundBlob(blob);
  try {
    if (!retainIf()) return;
    const created = await createBackgroundDerivative(decodedSource.image, sourceIdentity, requirement, {
      sourceContentType: blob.type, replaceEntry: covered ? existing : null, retainIf
    });
    if (!created || !retainIf() || requestId !== state.backgroundValidationRequestId
        || !state.displayedBackgroundDerivative || covered) return;
    const decodedDerivative = await decodeBackgroundBlob(created.blob);
    if (!retainIf() || requestId !== state.backgroundValidationRequestId) {
      URL.revokeObjectURL(decodedDerivative.objectUrl);
      return;
    }
    releaseBackgroundObjectUrl();
    state.backgroundObjectUrl = decodedDerivative.objectUrl;
    state.displayedBackgroundDerivative = {
      sourceIdentity, width: created.entry.width, height: created.entry.height
    };
    applyBackgroundImage(decodedDerivative.objectUrl);
    syncBackgroundImageField();
  } finally {
    URL.revokeObjectURL(decodedSource.objectUrl);
  }
}

function monitorBackgroundResolution() {
  const rebind = () => {
    state.backgroundResolutionQuery?.removeEventListener?.("change", rebind);
    state.backgroundResolutionQuery = matchMedia(`(resolution: ${globalThis.devicePixelRatio || 1}dppx)`);
    state.backgroundResolutionQuery.addEventListener?.("change", rebind, { once: true });
    scheduleActiveBackgroundDerivativeUpgrade();
    drawGradientBackground();
  };
  rebind();
}

function scheduleBackgroundCacheSave() {
  clearTimeout(state.backgroundCacheSaveTimer);
  state.backgroundCacheSaveTimer = setTimeout(() => saveCacheMetadata("background"), 250);
}

function scheduleBackgroundDerivativeSave() {
  clearTimeout(state.backgroundDerivativeSaveTimer);
  state.backgroundDerivativeSaveTimer = setTimeout(() => saveCacheMetadata("derivative"), 250);
}

function prepareGridDimensionCandidate(dimension, value) {
  const previous = state.settings[dimension];
  const requested = clampInteger(value, 1, 25, previous);
  const columns = dimension === "columns" ? requested : state.settings.columns;
  const rows = dimension === "rows" ? requested : state.settings.rows;
  const bounds = { columns, rows };
  if (state.searchWidget.enabled && columns < MIN_SEARCH_WIDGET_WIDTH) {
    return {
      valid: false,
      dimension,
      requested,
      bounds,
      message: `Search needs at least ${MIN_SEARCH_WIDGET_WIDTH} columns.`
    };
  }
  if (state.notesWidget.enabled
      && (columns < MIN_NOTES_WIDGET_SIZE || rows < MIN_NOTES_WIDGET_SIZE)) {
    return {
      valid: false,
      dimension,
      requested,
      bounds,
      message: `Notes needs at least a ${MIN_NOTES_WIDGET_SIZE}×${MIN_NOTES_WIDGET_SIZE} grid.`
    };
  }
  const nextSearchWidget = sanitizeSearchWidget(state.searchWidget, bounds);
  const nextNotesWidget = sanitizeNotesWidget(state.notesWidget, bounds);
  if (!gridCanFitTiles(columns, rows, state.tiles, nextSearchWidget, nextNotesWidget)) {
    return {
      valid: false,
      dimension,
      requested,
      bounds,
      message: "This grid is too small to keep every shortcut and visible widget."
    };
  }

  const settings = { ...state.settings, [dimension]: requested };
  // Widgets settle first, from the shortcuts that still fit. Then every
  // shortcut outside the grid or under a widget moves to the nearest free
  // cell, the rule widget resizes use. Loading and imports keep
  // normalizeTilePositions, which repairs invalid records rather than resizes.
  const stayingTiles = state.tiles.filter((tile) => (
    tile.x >= 0 && tile.y >= 0 && tile.x < columns && tile.y < rows
  ));
  const layout = normalizeSearchLayout(stayingTiles, nextSearchWidget, bounds);
  if (state.searchWidget.enabled && !layout.searchWidget.enabled) {
    return {
      valid: false,
      dimension,
      requested,
      bounds,
      message: "Search cannot fit in this grid."
    };
  }
  const notesLayout = normalizeNotesLayout(
    stayingTiles,
    nextNotesWidget,
    searchCellKeys(layout.searchWidget),
    bounds
  );
  if (state.notesWidget.enabled && !notesLayout.notesWidget.enabled) {
    const searchBlocks = placementBlocker(
      nextNotesWidget.width, nextNotesWidget.height,
      layout.searchWidget, layout.searchWidget.width, SEARCH_WIDGET_HEIGHT,
      bounds
    ) === "peer";
    return {
      valid: false,
      dimension,
      requested,
      bounds,
      message: searchBlocks
        ? "Notes cannot fit in this grid with Search where it is. Move Search first."
        : "Notes cannot fit in this grid."
    };
  }
  const relocated = relocateTilesToNearest(state.tiles, new Set([
    ...searchCellKeys(layout.searchWidget),
    ...notesCellKeys(notesLayout.notesWidget)
  ]), bounds);
  // Unreachable after the capacity check above; kept so a change to it cannot
  // commit a partial layout.
  if (!relocated) {
    return {
      valid: false,
      dimension,
      requested,
      bounds,
      message: "This grid is too small to keep every shortcut and visible widget."
    };
  }
  const movedTileIds = relocated.tiles
    .filter((tile, index) => (
      tile.x !== state.tiles[index]?.x || tile.y !== state.tiles[index]?.y
    ))
    .map((tile) => tile.id);
  // A widget larger than the new grid shrinks to fit, and that size is saved.
  const searchShrunk = state.searchWidget.enabled
    && layout.searchWidget.width < state.searchWidget.width;
  const notesShrunk = state.notesWidget.enabled
    && (notesLayout.notesWidget.width < state.notesWidget.width
      || notesLayout.notesWidget.height < state.notesWidget.height);
  // A hidden widget's stored rectangle still clamps into the new grid, but
  // nothing visible moves, so the preview and Undo both ignore it.
  const searchMoved = state.searchWidget.enabled && !searchShrunk
    && (layout.searchWidget.x !== state.searchWidget.x
      || layout.searchWidget.y !== state.searchWidget.y);
  const notesMoved = state.notesWidget.enabled && !notesShrunk
    && (notesLayout.notesWidget.x !== state.notesWidget.x
      || notesLayout.notesWidget.y !== state.notesWidget.y);
  return {
    valid: true,
    dimension,
    requested,
    bounds,
    settings,
    tiles: relocated.tiles,
    searchWidget: layout.searchWidget,
    notesWidget: notesLayout.notesWidget,
    movedTileIds,
    searchMoved,
    notesMoved,
    searchShrunk,
    notesShrunk
  };
}

function joinNames(names) {
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
}

function gridDimensionPreviewMessage(candidate) {
  if (!candidate.valid) return candidate.message;
  const shortcutCount = candidate.movedTileIds.length;
  const parts = [];
  if (shortcutCount) {
    parts.push(`${shortcutCount} ${shortcutCount === 1 ? "shortcut" : "shortcuts"}`);
  }
  if (candidate.searchMoved) parts.push("Search");
  if (candidate.notesMoved) parts.push("Notes");
  const shrunk = [];
  if (candidate.searchShrunk) shrunk.push("Search");
  if (candidate.notesShrunk) shrunk.push("Notes");
  const actions = [];
  if (parts.length) actions.push(`move ${joinNames(parts)}`);
  if (shrunk.length) actions.push(`shrink ${joinNames(shrunk)}`);
  if (!actions.length) return "";
  return `Releasing will ${actions.join(" and ")}.`;
}

// The grid sits centered in the board by auto margins, which shrink to zero
// once the grid outgrows the board, and a shrinking grid can pull the board's
// scroll position back. This is where the resized grid's origin lands, in the
// current grid's coordinates, so the commit puts every item where the preview
// showed it.
function gridDimensionPreviewOrigin(candidate) {
  const { cell, gap } = gridMetrics();
  const span = (count) => count * cell + (count - 1) * gap;
  const style = getComputedStyle(boardWrap);
  const axis = (current, next, client, paddingStart, paddingEnd, scroll) => {
    const available = client - parseFloat(paddingStart) - parseFloat(paddingEnd);
    const start = (size, scrolled) => Math.max(0, (available - size) / 2) - scrolled;
    const nextScroll = Math.min(scroll, Math.max(0, next - available));
    return start(next, nextScroll) - start(current, scroll);
  };
  return {
    x: axis(span(state.settings.columns), span(candidate.bounds.columns), boardWrap.clientWidth,
      style.paddingLeft, style.paddingRight, boardWrap.scrollLeft),
    y: axis(span(state.settings.rows), span(candidate.bounds.rows), boardWrap.clientHeight,
      style.paddingTop, style.paddingBottom, boardWrap.scrollTop)
  };
}

function renderGridDimensionPreview(candidate) {
  const origin = gridDimensionPreviewOrigin(candidate);
  if (candidate.valid) {
    previewShortcutMoves(candidate.tiles, {
      origin: () => gridDimensionPreviewOrigin(candidate),
      markedIds: new Set(candidate.movedTileIds)
    });
    previewWidgetPlacements({ search: candidate.searchWidget, notes: candidate.notesWidget }, origin);
  } else {
    restoreGridDimensionPreviewItems();
    // A held release's moves stay drawn, so clearing them may not render.
    renderGridPreview();
  }

  const status = settingsElement("gridDimensionStatus");
  const message = gridDimensionPreviewMessage(candidate);
  status.textContent = message;
  status.hidden = !message;
  status.dataset.tone = candidate.valid ? "warning" : "invalid";
}

function previewGridDimension(dimension, input) {
  const candidate = prepareGridDimensionCandidate(dimension, input.value);
  input.value = candidate.requested;
  const generation = ++state.gridDimensionPreviewGeneration;
  state.gridDimensionPreview = {
    profileId: state.activeProfileId,
    generation,
    candidate
  };
  renderGridDimensionPreview(candidate);
}

function clearUnchangedGridDimensionPreview(dimension, input) {
  if (clampInteger(input.value, 1, 25, state.settings[dimension])
      !== state.settings[dimension]) return;
  clearGridDimensionPreview();
}

function restoreGridDimensionPreviewItems() {
  clearShortcutMovePreview();
  renderSearchWidget();
  renderNotesWidget();
}

function clearGridDimensionPreview() {
  if (!state.gridDimensionPreview) return;
  state.gridDimensionPreview = null;
  state.gridDimensionPreviewGeneration += 1;
  restoreGridDimensionPreviewItems();
  renderGridPreview();
  // Leaving the slider without a change puts its value back too.
  syncGridDimensionInputs();
  const status = settingsElement("gridDimensionStatus");
  status.hidden = true;
  status.textContent = "";
  delete status.dataset.tone;
}

function takeGridDimensionPreview(dimension, input) {
  const active = state.gridDimensionPreview;
  const prepared = active?.profileId === state.activeProfileId
    && active.candidate.dimension === dimension
    && active.candidate.requested === clampInteger(
      input.value,
      1,
      25,
      state.settings[dimension]
    )
    ? active
    : {
        profileId: state.activeProfileId,
        generation: ++state.gridDimensionPreviewGeneration,
        candidate: prepareGridDimensionCandidate(dimension, input.value)
      };
  // The board keeps showing the result until updateGridDimension settles.
  state.gridDimensionPreview = null;
  state.heldGridDimensionPreview = prepared.candidate.valid ? prepared : null;
  renderGridPreview();
  const status = settingsElement("gridDimensionStatus");
  status.hidden = true;
  status.textContent = "";
  delete status.dataset.tone;
  return prepared;
}

async function updateGridDimension(dimension, input) {
  try {
    await holdShortcutMovePreview(() => commitGridDimension(dimension, input));
  } finally {
    // Puts back widgets the preview moved when the change did not commit.
    state.heldGridDimensionPreview = null;
    renderSearchWidget();
    renderNotesWidget();
  }
}

async function commitGridDimension(dimension, input) {
  const previous = state.settings[dimension];
  const preview = takeGridDimensionPreview(dimension, input);
  const candidate = preview.candidate;
  input.value = candidate.requested;
  const valueLabel = document.getElementById(`${dimension}Value`);
  if (valueLabel) valueLabel.textContent = candidate.requested;
  if (!candidate.valid) {
    input.value = previous;
    if (valueLabel) valueLabel.textContent = previous;
    return;
  }

  const profileId = state.activeProfileId;
  const columnsInput = settingsElement("columnsInput");
  const rowsInput = settingsElement("rowsInput");
  let before = null;
  try {
    await withControlsDisabled([columnsInput, rowsInput], () => enqueueActiveProfileSave(async () => {
      const profile = state.activeProfile;
      if (!profile || profile.id !== profileId
          || preview.generation !== state.gridDimensionPreviewGeneration) return;
      before = widgetLayoutOf(profile);
      const currentCandidate = prepareGridDimensionCandidate(dimension, candidate.requested);
      if (!currentCandidate.valid) throw new Error("The requested grid size no longer fits its contents.");
      const { settings, tiles, searchWidget } = currentCandidate;
      const notesWidget = { ...currentCandidate.notesWidget, text: profile.notesWidget.text };
      const nextProfile = { ...profile, settings, tiles, searchWidget, notesWidget };
      assertActiveProfileWithinStorageLimit({ settings, tiles, searchWidget, notesWidget });
      await saveProfileRecord(nextProfile);
      if (profileId !== state.activeProfileId) return;
      state.activeProfile = nextProfile;
      state.settings = { ...settings };
      state.tiles = tiles;
      state.searchWidget = searchWidget;
      state.notesWidget = notesWidget;
      state.heldGridDimensionPreview = null;
      // The grid re-centers at once, so easing would start each item from
      // the old origin instead of where the preview already shows it.
      suppressPositionTransitionsUntilPaint();
      updateGridLayout();
      renderTiles();
      renderSearchWidget();
      renderNotesWidget();
      // A queued Undo may have reset the sliders to its size in the meantime.
      syncGridDimensionInputs();
    }));
  } catch (error) {
    input.value = previous;
    if (valueLabel) valueLabel.textContent = previous;
    throw error;
  }
  if (before && state.activeProfileId === profileId) {
    offerLayoutUndo("grid", before, widgetLayoutOf(state.activeProfile), profileId);
  }
}

function toggleSettingsMenu() {
  const willOpen = settingsMenu.hidden;
  if (!willOpen) clearGridDimensionPreview();
  if (willOpen) {
    closeProfilesMenu();
    closeWidgetsMenu();
  }
  settingsMenu.hidden = !willOpen;
  if (willOpen) {
    positionControlFlyout(settingsMenu);
    syncBackgroundImageField();
  }
  settingsButton.setAttribute("aria-expanded", String(willOpen));
  if (!willOpen) {
    scheduleControlBarHide();
    scheduleBulkAddResume();
  }
  syncTour();
}

function closeSettingsMenu({ restoreFocus = false } = {}) {
  clearGridDimensionPreview();
  if (!settingsMenu.hidden) scheduleBulkAddResume();
  settingsMenu.hidden = true;
  settingsButton.setAttribute("aria-expanded", "false");
  if (restoreFocus) settingsButton.focus({ preventScroll: true });
  scheduleControlBarHide();
  syncTour();
}

function positionControlFlyout(menu) {
  const controlBarRect = controlBar.getBoundingClientRect();
  const gap = 12;
  const viewportPadding = 12;
  // The tour bar stays readable below an open flyout.
  const floor = tour ? tourBar.getBoundingClientRect().top - gap : window.innerHeight - viewportPadding;
  let availableWidth = window.innerWidth - viewportPadding * 2;
  let availableHeight = floor - viewportPadding;
  if (state.controlBarPosition === "left") {
    availableWidth = window.innerWidth - controlBarRect.right - gap - viewportPadding;
  } else if (state.controlBarPosition === "right") {
    availableWidth = controlBarRect.left - gap - viewportPadding;
  } else if (state.controlBarPosition === "top") {
    availableHeight = floor - controlBarRect.bottom - gap;
  } else if (state.controlBarPosition === "bottom") {
    availableHeight = Math.min(floor, controlBarRect.top - gap) - viewportPadding;
  }
  // Constrain before measuring so viewport clamping never covers the bar.
  menu.style.setProperty("--flyout-available-width", `${Math.max(1, availableWidth)}px`);
  menu.style.setProperty("--flyout-available-height", `${Math.max(1, availableHeight)}px`);
  const menuRect = menu.getBoundingClientRect();
  let left;
  let top;

  if (state.controlBarPosition === "left") {
    left = controlBarRect.right + gap;
    top = controlBarRect.top + controlBarRect.height / 2 - menuRect.height / 2;
  } else if (state.controlBarPosition === "top") {
    left = controlBarRect.left + controlBarRect.width / 2 - menuRect.width / 2;
    top = controlBarRect.bottom + gap;
  } else if (state.controlBarPosition === "bottom") {
    left = controlBarRect.left + controlBarRect.width / 2 - menuRect.width / 2;
    top = controlBarRect.top - gap - menuRect.height;
  } else {
    left = controlBarRect.left - gap - menuRect.width;
    top = controlBarRect.top + controlBarRect.height / 2 - menuRect.height / 2;
  }

  const maxLeft = Math.max(viewportPadding, window.innerWidth - menuRect.width - viewportPadding);
  const maxTop = Math.max(viewportPadding, floor - menuRect.height);
  menu.style.left = `${Math.min(Math.max(viewportPadding, left), maxLeft)}px`;
  menu.style.top = `${Math.min(Math.max(viewportPadding, top), maxTop)}px`;
  menu.style.right = "auto";
  menu.style.bottom = "auto";
  menu.style.transform = "none";
}

function positionOpenControlFlyouts() {
  if (!settingsMenu.hidden) positionControlFlyout(settingsMenu);
  if (!profilesMenu.hidden) positionControlFlyout(profilesMenu);
  if (!widgetsMenu.hidden) positionControlFlyout(widgetsMenu);
}

function setupControlBarAutoHide() {
  const revealMargin = 16;

  const revealControlBar = () => {
    // The omnibar takes document focus, but pointer reveal must still work.
    if (document.hidden) return;
    controlBar.classList.add("is-revealed");
  };

  document.addEventListener("pointermove", (event) => {
    if (!state.autoHideControlBar || document.hidden) return;
    // Shortcut and widget drags and selection boxes often pass the edge; the
    // bar would cover the cells being targeted. Hide it until they end.
    if (state.dragging || state.searchDragging || state.notesDragging || state.widgetResizing || state.selectionGesture) {
      scheduleControlBarHide({ force: true });
      return;
    }
    // A held button keeps delivering pointer moves after the pointer leaves
    // the window. One-sided edge tests would treat any position beyond the
    // selected edge as near it.
    if (event.clientX < 0 || event.clientY < 0
      || event.clientX > window.innerWidth || event.clientY > window.innerHeight) {
      return;
    }
    const verticalPosition = state.controlBarPosition === "left"
      || state.controlBarPosition === "right";
    // Transforms hide the bar offscreen, but its dimensions still describe
    // its revealed footprint. Include the CSS inset and an equal outer margin.
    const barRect = controlBar.getBoundingClientRect();
    const edgeInset = parseFloat(getComputedStyle(controlBar)
      .getPropertyValue("--control-bar-edge-offset")) || 0;
    const revealDistance = edgeInset + revealMargin
      + (verticalPosition ? barRect.width : barRect.height);
    const revealHalfSpan = revealMargin
      + (verticalPosition ? barRect.height : barRect.width) / 2;
    const nearSelectedEdge = state.controlBarPosition === "left"
      ? event.clientX <= revealDistance
      : state.controlBarPosition === "top"
        ? event.clientY <= revealDistance
        : state.controlBarPosition === "bottom"
          ? window.innerHeight - event.clientY <= revealDistance
          : window.innerWidth - event.clientX <= revealDistance;
    const nearEdgeMiddle = verticalPosition
      ? Math.abs(event.clientY - window.innerHeight / 2) <= revealHalfSpan
      : Math.abs(event.clientX - window.innerWidth / 2) <= revealHalfSpan;
    if (nearSelectedEdge && nearEdgeMiddle) {
      revealControlBar();
    } else if (!isControlBarHovered) {
      scheduleControlBarHide();
    }
  });

  // Pointer movement stops once the cursor leaves the browser window. Force a
  // hide here because :hover can remain true until the pointer re-enters.
  document.addEventListener("pointerout", (event) => {
    if (event.relatedTarget === null) {
      isControlBarHovered = false;
      setEmptyProfileHintHovered(false);
      scheduleControlBarHide({ force: true });
    }
  });

  controlBar.addEventListener("pointerenter", () => {
    if (state.dragging || state.searchDragging || state.notesDragging || state.widgetResizing || state.selectionGesture) return;
    isControlBarHovered = true;
    revealControlBar();
  });
  controlBar.addEventListener("pointerleave", () => {
    isControlBarHovered = false;
    scheduleControlBarHide();
  });
  // Switching windows need not send pointerleave, and browsers can retain
  // :hover and the active element while the document is unfocused. An open
  // menu stays open, since its fields are often filled from another window,
  // and keeps the bar revealed with it.
  const hideInactiveControlBar = () => {
    isControlBarHovered = false;
    setEmptyProfileHintHovered(false);
    scheduleControlBarHide({ force: true });
  };
  window.addEventListener("blur", hideInactiveControlBar);
  window.addEventListener("focus", applyControlBarAutoHide);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hideInactiveControlBar();
  });

  // Chromium refocuses a clicked bar button when the window regains focus,
  // which delivers focusin with the pointer anywhere. Like the window focus
  // check, only keyboard focus reveals the bar; pointer use reveals by hover.
  controlBar.addEventListener("focusin", (event) => {
    if (document.hasFocus() && event.target.matches(":focus-visible")) revealControlBar();
  });
  controlBar.addEventListener("focusout", scheduleControlBarHide);
  controlBar.addEventListener("transitionend", (event) => {
    if (event.propertyName === "transform") positionOpenControlFlyouts();
  });
}

function sanitizeControlBarPosition(value) {
  return CONTROL_BAR_POSITIONS.has(value) ? value : DEFAULT_CONTROL_BAR_POSITION;
}

function sanitizeAutoHideControlBar(value) {
  return value === true;
}

function syncAutoHideControlBarToUI() {
  if (autoHideControlBarToggle) autoHideControlBarToggle.checked = state.autoHideControlBar;
}

// Disabling a focused control drops focus to the page, which strands keyboard
// users mid-way through a radio group, toggle, or slider. When the controls
// held focus and nothing else claimed it during the task, refocus the selected
// radio, or else the control that had focus.
async function withControlsDisabled(controls, task) {
  const restoreFocus = focusKeeper(controls);
  for (const control of controls) control.disabled = true;
  try {
    return await task();
  } finally {
    for (const control of controls) control.disabled = false;
    restoreFocus();
  }
}

// Call before disabling `controls`, and the returned function once they are
// enabled again. In a closed dialog the control cannot take focus, so it
// stays where closing put it.
function focusKeeper(controls) {
  const focused = document.activeElement;
  const hadFocus = controls.includes(focused);
  return () => {
    const focusLost = !document.activeElement || document.activeElement === document.body;
    if (hadFocus && focusLost) {
      const selected = focused.type === "radio"
        && controls.find((control) => control.checked && control.type === "radio" && control.name === focused.name);
      (selected || focused).focus({ preventScroll: true });
    }
  };
}

async function setAutoHideControlBarEnabled(value) {
  const candidate = sanitizeAutoHideControlBar(value);
  if (candidate === state.autoHideControlBar) {
    syncAutoHideControlBarToUI();
    return;
  }

  await withControlsDisabled([autoHideControlBarToggle], async () => {
    const previous = state.autoHideControlBar;
    state.autoHideControlBar = candidate;
    applyControlBarAutoHide();
    try {
      await storageSet(AUTO_HIDE_CONTROL_BAR_KEY, candidate);
    } catch (error) {
      if (state.autoHideControlBar === candidate) {
        state.autoHideControlBar = previous;
        applyControlBarAutoHide();
      }
      syncAutoHideControlBarToUI();
      throw error;
    }
  });
}

function syncControlBarPositionToUI() {
  for (const input of controlBarPositionInputs) {
    input.checked = input.value === state.controlBarPosition;
  }
}

function applyControlBarPosition() {
  controlBar.dataset.position = state.controlBarPosition;
  syncControlBarPositionToUI();
  if (!settingsMenu.hidden || !profilesMenu.hidden || !widgetsMenu.hidden) {
    positionOpenControlFlyouts();
  }
}

async function setControlBarPosition(value) {
  const candidate = sanitizeControlBarPosition(value);
  if (candidate === state.controlBarPosition) {
    syncControlBarPositionToUI();
    return;
  }

  await withControlsDisabled(controlBarPositionInputs, async () => {
    try {
      await storageSet(CONTROL_BAR_POSITION_KEY, candidate);
      state.controlBarPosition = candidate;
      applyControlBarPosition();
    } catch (error) {
      syncControlBarPositionToUI();
      throw error;
    }
  });
}

function effectiveThemeIsDark() {
  return resolveEffectiveTheme(state.settings.theme, preferredColorScheme?.matches === true) === "dark";
}

function syncThemeToUI() {
  for (const input of themeInputs) {
    input.checked = input.value === state.settings.theme;
  }
}

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme;
  syncThemeToUI();
  applyLabelColor();
  // The theme selects a gradient's base color and the neutral backdrop for
  // images without a validated hint, so re-derive it whenever the theme or OS
  // scheme changes. Solid and hinted backgrounds resolve to their own colors.
  applyStartupBackgroundColor(state.settings);
  drawGradientBackground();
  renderNotesWidget();
}

function syncGlassModeToUI() {
  for (const input of glassModeInputs) {
    input.checked = input.value === state.settings.glassMode;
  }
}

function applyGlassMode() {
  document.documentElement.dataset.glass = state.settings.glassMode;
  syncGlassModeToUI();
  applyNotesAppearance(state.notesWidget);
}

async function setTheme(value) {
  const candidate = sanitizeTheme(value);
  if (candidate === state.settings.theme) {
    syncThemeToUI();
    return;
  }

  // Like the other appearance controls, the radios stay enabled: saveSettings
  // queues writes in order and restores the committed theme if this one fails.
  state.settings.theme = candidate;
  applyTheme();
  await saveSettings();
}

function applyControlBarAutoHide() {
  controlBar.classList.toggle("is-auto-hiding", state.autoHideControlBar);
  if (!state.autoHideControlBar) {
    controlBar.classList.remove("is-revealed");
    return;
  }

  const menuIsOpen = !settingsMenu.hidden || !profilesMenu.hidden || !widgetsMenu.hidden
    || tourHoldsControlBar();
  // A clicked bar button keeps focus after its menu closes. Only keyboard
  // focus should hold the bar open when Lia regains window focus.
  const barHasInteraction = state.emptyProfileHintHovered || isControlBarHovered
    || controlBar.querySelector(":focus-visible") !== null;
  controlBar.classList.toggle("is-revealed", menuIsOpen
    || (document.hasFocus() && !document.hidden && barHasInteraction));
}

function scheduleControlBarHide({ force = false } = {}) {
  if (!state.autoHideControlBar) return;
  const menuIsOpen = !settingsMenu.hidden || !profilesMenu.hidden || !widgetsMenu.hidden
    || tourHoldsControlBar();
  if ((force || (!isControlBarHovered && !state.emptyProfileHintHovered)) && !menuIsOpen) {
    controlBar.classList.remove("is-revealed");
  }
}

// How each modal was opened, so closing it can send keyboard focus back.
// Keyed by dialog; an entry exists only for dialogs opened by a click.
const dialogOpeners = new WeakMap();

// Record the opener from a click handler. A click with detail 0 came from the
// keyboard (or a script); a pointer click always reports at least 1. Do not
// read :focus-visible at close time, since it reflects the closing input
// rather than the opener. Openers inside a flyout also record the flyout's
// control-bar button, because closing a dialog closes the flyout.
function rememberDialogOpener(modal, event, opener, { blurOnPointerClose = false, fallback = null } = {}) {
  dialogOpeners.set(modal, {
    keyboard: event?.detail === 0,
    opener,
    flyoutButton: controlFlyouts().find(({ menu }) => menu.contains(opener))?.button || null,
    blurOnPointerClose,
    fallback
  });
}

// Every modal opens here. On its own, showModal() focuses the dialog's first
// control, usually a Close button that Chrome rings after a keyboard open.
// Focus starts on the dialog itself (it needs tabindex="-1"), or on the
// control a dialog names: its text field, or the safe choice in a confirm.
// An already open dialog keeps its focus.
function showModalDialog(modal, { focus = modal } = {}) {
  if (modal.open) return;
  modal.showModal();
  focus.focus({ preventScroll: true });
}

// ── Messages in dialogs ─────────────────────────────────────────────────

// An open modal makes the page behind it inert, so a problem that happens
// while one is open shows inside it: under the field it is about, or above
// the dialog's buttons.

// A centered dialog that grows would move its controls under the pointer, so
// it keeps the top it had and grows downward instead.
function pinDialogTop(modal) {
  modal.classList.remove("is-top-pinned");
  modal.style.setProperty("--pinned-top", `${modal.getBoundingClientRect().top}px`);
  modal.classList.add("is-top-pinned");
}

// A window resize centers an open dialog again before pinning it.
function repinDialogTops() {
  for (const modal of document.querySelectorAll("dialog.is-top-pinned[open]")) pinDialogTop(modal);
}

// Runs `change`, which adds a message to `modal`. The dialog moves up only as
// far as it must to keep its buttons in the window.
function growDialog(modal, change) {
  if (!modal?.open) {
    change();
    return;
  }
  if (!modal.classList.contains("is-top-pinned")) pinDialogTop(modal);
  change();
  const overflow = modal.scrollHeight - modal.clientHeight;
  if (overflow <= 0) return;
  const top = parseFloat(modal.style.getPropertyValue("--pinned-top"));
  modal.style.setProperty("--pinned-top", `${Math.max(14, top - overflow)}px`);
}

function fieldErrorOf(input) {
  return document.getElementById(`${input.id}Error`);
}

// Typing in the field clears its message.
function setFieldError(input, message) {
  const output = fieldErrorOf(input);
  growDialog(input.closest("dialog"), () => { output.textContent = message; });
  input.setAttribute("aria-invalid", "true");
  output.scrollIntoView({ block: "nearest" });
}

function clearFieldError(input) {
  fieldErrorOf(input).textContent = "";
  input.removeAttribute("aria-invalid");
}

// Shows `message` in the front dialog that has room for one. Returns whether
// one did. The next attempt and closing the dialog clear it.
function setDialogError(message) {
  const output = [...document.querySelectorAll("dialog[open] .dialog-error")].at(-1);
  if (!output) return false;
  growDialog(output.closest("dialog"), () => { output.textContent = message; });
  output.scrollIntoView({ block: "nearest" });
  return true;
}

function clearDialogError(modal) {
  modal.querySelector(".dialog-error").textContent = "";
}

function resetDialogMessages(modal) {
  modal.classList.remove("is-top-pinned");
  modal.style.removeProperty("--pinned-top");
  for (const output of modal.querySelectorAll(".field-error, .dialog-error")) output.textContent = "";
  for (const input of modal.querySelectorAll("[aria-invalid]")) input.removeAttribute("aria-invalid");
}

function reportProblem(message) {
  if (!setDialogError(message)) showProblemNotification(message);
}

// For something that already happened and must be read before going on.
function showNotice(title, paragraphs, items = []) {
  noticeTitle.textContent = title;
  noticeBody.replaceChildren(...paragraphs.map((text) => {
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    return paragraph;
  }));
  if (items.length) {
    const list = document.createElement("ul");
    list.setAttribute("aria-labelledby", noticeTitle.id);
    for (const text of items) {
      const item = document.createElement("li");
      item.textContent = text;
      list.append(item);
    }
    noticeBody.append(list);
  }
  showModalDialog(noticeDialog, { focus: closeNoticeButton });
  // Older browsers don't let the keyboard reach a scrolling list by itself.
  const list = noticeBody.querySelector("ul");
  if (list && list.scrollHeight > list.clientHeight) list.tabIndex = 0;
}

// Chained dialogs (Add, then the editor; data, then import) keep one opener.
function inheritDialogOpener(modal, from) {
  const record = dialogOpeners.get(from);
  if (record) dialogOpeners.set(modal, record);
}

function hideControlBarAfterModal(event) {
  const modal = event.currentTarget;
  const record = dialogOpeners.get(modal);
  dialogOpeners.delete(modal);
  // Native dialogs restore focus to their opener after firing close. Wait one
  // frame, then clear a pointer-opened opener so focus does not pin the
  // control bar or a hover-only edit button onscreen.
  requestAnimationFrame(() => {
    closeSettingsMenu();
    closeProfilesMenu();
    closeWidgetsMenu();
    controlBar.classList.remove("is-revealed");
    // A chained dialog is already open and owns focus.
    if (document.querySelector("dialog[open]")) return;
    if (record?.next) {
      record.next();
      return;
    }
    if (record?.keyboard) {
      restoreFocusAfterModal(record);
      return;
    }
    if (controlBar.contains(document.activeElement)) document.activeElement.blur();
    if (record?.blurOnPointerClose && document.activeElement === record.opener) record.opener.blur();
  });
}

function restoreFocusAfterModal({ opener, flyoutButton, fallback }) {
  const active = document.activeElement;
  // A flyout button that just hid can still be the active element until the
  // browser runs focus fixup, so count an unfocusable active element as lost.
  const focusWasLost = !active || active === document.body || active === document.documentElement
    || !isFocusableNow(active);
  if (focusWasLost) {
    // Closing a flyout hides its controls, so the opener may no longer be
    // focusable. Prefer the flyout's own button, then the caller's fallback.
    const target = [opener, flyoutButton, fallback?.()].find((candidate) => (
      candidate && isFocusableNow(candidate)
    ));
    target?.focus({ preventScroll: true });
  }
  // A keyboard-focused bar button reveals an auto-hidden bar on purpose.
  applyControlBarAutoHide();
}

// ── Help ─────────────────────────────────────────────────────────────────

function keyboardHelpFeatures() {
  return {
    search: state.searchWidget.enabled,
    widgets: state.searchWidget.enabled || state.notesWidget.enabled,
    profileSwitching: state.profilesEnabled
  };
}

// Appends text and key caps. A macOS symbol cap carries its spoken name for
// screen readers, which read the symbols poorly.
function appendKeyboardHelpParts(container, parts) {
  parts.forEach((part) => {
    if (part instanceof Node) {
      container.append(part);
      return;
    }
    if (typeof part === "string") {
      // A hyphenated word such as "middle-click" stays on one line. CSS keeps
      // it together so copied text keeps its plain hyphen.
      part.split(/(\S+-\S+)/).forEach((text, index) => {
        if (!text) return;
        if (index % 2 === 0) {
          container.append(text);
          return;
        }
        const word = document.createElement("span");
        word.className = "keep-together";
        word.textContent = text;
        container.append(word);
      });
      return;
    }
    if (part.icon === "three-dot" && part.spoken) {
      const spoken = document.createElement("span");
      spoken.className = "visually-hidden";
      spoken.textContent = part.spoken;
      container.append(threeDotChip(), spoken);
      return;
    }
    if (part.icon === "three-dot") {
      const word = document.createElement("span");
      word.className = "keep-together";
      word.append(`${part.word} `, threeDotChip());
      container.append(word);
      return;
    }
    const cap = document.createElement("kbd");
    if (part.visual === part.spoken) {
      cap.textContent = part.visual;
    } else {
      const visual = document.createElement("span");
      visual.setAttribute("aria-hidden", "true");
      visual.textContent = part.visual;
      const spoken = document.createElement("span");
      spoken.className = "visually-hidden";
      spoken.textContent = part.spoken;
      cap.append(visual, spoken);
    }
    container.append(cap);
  });
}

// The three-dot button's icon, shown inline. Hidden from screen readers, which
// hear the words "three-dot button" beside it.
function threeDotChip() {
  const template = document.querySelector("#threeDotChipTemplate");
  return template.content.firstElementChild.cloneNode(true);
}

function keyboardHelpRowElement(row, platform) {
  const item = document.createElement("div");
  item.className = "keyboard-help-row";
  const action = document.createElement("dt");
  action.textContent = row.action;
  const keys = document.createElement("dd");
  // Separate the caps and words with spaces, as "⌘⌥ + click" and "Alt+1 to Alt+5".
  appendKeyboardHelpParts(keys, keyboardHelpKeyParts(row, platform)
    .flatMap((part, index) => (index ? [" ", part] : [part])));
  item.append(action, keys);
  const note = keyboardHelpRowNote(row, platform);
  if (note) {
    const line = document.createElement("dd");
    line.className = "keyboard-help-note";
    line.textContent = note;
    item.append(line);
  }
  return item;
}

// Rebuilt on every open so it hides rows for features that are off now.
function renderKeyboardHelp() {
  const platform = platformKind(currentPlatform());
  keyboardHelpSections.replaceChildren(...visibleKeyboardHelpSections(keyboardHelpFeatures()).map((section) => {
    const element = document.createElement("section");
    element.className = "keyboard-help-section";
    const heading = document.createElement("h3");
    heading.textContent = section.title;
    const list = document.createElement("dl");
    list.append(...section.rows.map((row) => keyboardHelpRowElement(row, platform)));
    element.append(heading, list);
    return element;
  }));
}

// The ready step's tips and More hidden actions list follow the platform and
// the choices just saved, so turning Search off leaves out its rows.
function renderOnboardingHelp() {
  const platform = platformKind(currentPlatform());
  for (const tip of SETUP_TIPS) {
    const element = onboardingReadyStep.querySelector(`[data-setup-tip="${tip.hint}"]`);
    element.replaceChildren();
    appendKeyboardHelpParts(element, setupTipParts(tip, platform));
  }
  onboardingHiddenActionsList.replaceChildren(...keyboardHelpHighlightRows(keyboardHelpFeatures())
    .map((row) => keyboardHelpRowElement(row, platform)));
  setOnboardingHiddenActionsOpen(false);
}

function setOnboardingHiddenActionsOpen(open) {
  onboardingHiddenActionsPanel.hidden = !open;
  onboardingHiddenActionsToggle.setAttribute("aria-expanded", String(open));
  onboardingHiddenActionsState.textContent = open ? "Hide" : "Show";
}

function openKeyboardHelp(event) {
  const opener = event?.type === "keydown" ? document.activeElement : event?.currentTarget || keyboardHelpButton;
  rememberDialogOpener(keyboardHelpDialog, event, opener);
  closeSettingsMenu();
  closeWidgetsMenu();
  closeProfilesMenu();
  renderKeyboardHelp();
  // Setup has its own button, and a tour under way is already on the page.
  restartTourButton.hidden = Boolean(tour) || onboardingDialog.open;
  showModalDialog(keyboardHelpDialog);
}

// "?" opens the sheet wherever the selection keys work: not while typing,
// dragging, or with a dialog or menu open.
function handleKeyboardHelpShortcut(event) {
  if (event.key !== "?" || event.repeat || selectionShortcutsBlocked(event)) return;
  if ((event.ctrlKey || event.metaKey) && !event.getModifierState?.("AltGraph")) return;
  event.preventDefault();
  openKeyboardHelp(event);
}

// ── Import / export ──────────────────────────────────────────────────────

function openDataDialog(event) {
  rememberDialogOpener(dataDialog, event, importExportButton);
  closeSettingsMenu();
  closeWidgetsMenu();
  showModalDialog(dataDialog);
}

function closeDataDialog() {
  if (dataTransferInProgress) return;
  dataDialog.close();
}

function openImportDialog(kind) {
  importKind = kind;
  inheritDialogOpener(importDialog, dataDialog);
  closeDataDialog();
  importFileInput.value = "";
  importDialogTitle.textContent = kind === "config" ? "Import configuration" : "Import profile";
  importDropzoneMessage.textContent = kind === "config"
    ? "Drop a configuration file here or choose a file."
    : "Drop a profile file here or choose a file.";
  showModalDialog(importDialog);
}

function closeImportDialog() {
  if (dataTransferInProgress) return;
  importDialog.close();
  importKind = null;
  importDropzone.classList.remove("is-dragging");
}

function preventDialogCloseDuringDataTransfer(event) {
  if (dataTransferInProgress) event.preventDefault();
}

function dataTransferErrorMessage(error, fallback) {
  if (error?.name === "StorageError") {
    console.error(error);
    return "Lia could not access browser storage. Try again.";
  }
  return error instanceof Error ? error.message : fallback;
}

/** Returns whether the file was created. */
async function exportConfig() {
  clearDialogError(dataDialog);
  try {
    const context = createExportAssetContext();
    let unreadableProfiles = 0;
    await runDataTransfer(
      "Preparing configuration export…",
      async () => {
        if (!await flushNotesDraft()) throw new Error("Notes could not be saved. Use Retry in Notes before exporting the configuration.");
        await Promise.all([activeProfileSaveOperation, profileSwitchStorageOperation]);
        const storedProfiles = await loadAllProfileRecords();
        unreadableProfiles = state.profiles.length - storedProfiles.length;
        const profiles = await Promise.all(storedProfiles.map((profile) => (
          materializeProfileAssetsForExport(profile, context)
        )));
        downloadExport({
          format: EXPORT_FORMAT,
          version: EXPORT_VERSION,
          type: "config",
          exportedAt: new Date().toISOString(),
          profilesEnabled: state.profilesEnabled,
          controlBarPosition: state.controlBarPosition,
          autoHideControlBar: state.autoHideControlBar,
          activeProfileId: state.activeProfileId,
          assets: sortedExportAssets(context.assets),
          profiles
        }, "lia-configuration.json");
      },
      { showImmediately: estimatedExportAssetBytes(state.profiles) > LARGE_TRANSFER_INDICATOR_BYTES }
    );
    inheritDialogOpener(noticeDialog, dataDialog);
    closeDataDialog();
    reportExportWarnings(context.warnings, unreadableProfiles);
    return true;
  } catch (error) {
    reportProblem(dataTransferErrorMessage(error, "Lia could not create the configuration export."));
    return false;
  }
}

async function exportProfile() {
  if (!state.activeProfile) return;
  clearDialogError(dataDialog);
  const context = createExportAssetContext();
  try {
    await runDataTransfer(
      "Preparing profile export…",
      async () => {
        if (!await flushNotesDraft()) throw new Error("Notes could not be saved. Use Retry in Notes before exporting the profile.");
        await Promise.all([activeProfileSaveOperation, profileSwitchStorageOperation]);
        const profile = state.activeProfile;
        const exportedProfile = await materializeProfileAssetsForExport(profile, context);
        downloadExport({
          format: EXPORT_FORMAT,
          version: EXPORT_VERSION,
          type: "profile",
          exportedAt: new Date().toISOString(),
          assets: sortedExportAssets(context.assets),
          profile: exportedProfile
        }, `${safeFileName(exportedProfile.name)}-lia-profile.json`);
      },
      {
        showImmediately: estimatedExportAssetBytes([
          profileSummaryFromRecord(state.activeProfile)
        ]) > LARGE_TRANSFER_INDICATOR_BYTES
      }
    );
    inheritDialogOpener(noticeDialog, dataDialog);
    closeDataDialog();
    reportExportWarnings(context.warnings);
  } catch (error) {
    reportProblem(dataTransferErrorMessage(error, "Lia could not create the profile export."));
  }
}

function downloadExport(payload, filename) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  if (blob.size > MAX_EXPORT_FILE_BYTES) {
    throw namedError(
      "DataLimitError",
      `This export exceeds Lia's ${formatByteLimit(MAX_EXPORT_FILE_BYTES)} file limit. Remove uploaded images or shortcuts and try again.`
    );
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function sortedExportAssets(assets) {
  return [...assets].sort((left, right) => (
    Number(left.id.slice("asset-".length)) - Number(right.id.slice("asset-".length))
  ));
}

function estimatedExportAssetBytes(summaries) {
  const refs = new Set(summaries.flatMap((summary) => summary.assetRefs || []));
  return [...refs].reduce((total, ref) => total + profileAssetByteSize(ref), 0);
}

function reportExportWarnings(warnings, unreadableProfileCount = 0) {
  const items = [...warnings];
  if (unreadableProfileCount) {
    items.unshift(unreadableProfileCount === 1
      ? "1 profile that could not be read"
      : `${unreadableProfileCount} profiles that could not be read`);
  }
  if (items.length) showNotice("This export is incomplete", ["Lia created the file, but it leaves out:"], items);
}

async function runDataTransfer(message, operation, { showImmediately = false } = {}) {
  if (dataTransferInProgress) {
    throw new Error("Another import or export is already in progress.");
  }
  dataTransferInProgress = true;
  const controls = [
    exportConfigButton,
    exportProfileButton,
    importConfigButton,
    importProfileButton,
    importDropzone,
    ...document.querySelectorAll("[data-close-data-dialog], [data-close-import-dialog], #importConfirmDialog button")
  ];
  const focused = controls.find((control) => control === document.activeElement);
  controls.forEach((control) => {
    control.disabled = true;
  });
  let shown = false;
  const show = () => {
    shown = true;
    dataTransferStatusMessage.textContent = message;
    showModalDialog(dataTransferStatus);
    document.body.setAttribute("aria-busy", "true");
  };
  const timer = showImmediately
    ? 0
    : setTimeout(show, DATA_TRANSFER_INDICATOR_DELAY_MS);
  if (showImmediately) show();
  try {
    if (showImmediately) await scheduleProfileViewCommit(() => {});
    return await operation();
  } finally {
    if (timer) clearTimeout(timer);
    if (shown && dataTransferStatus.open) dataTransferStatus.close();
    document.body.removeAttribute("aria-busy");
    controls.forEach((control) => {
      control.disabled = false;
    });
    // Disabling a control drops its focus. After an error the dialog is still
    // open, so the keyboard continues from the same control.
    if (focused?.closest("dialog[open]")) focused.focus({ preventScroll: true });
    dataTransferInProgress = false;
  }
}

async function handleImportFile(file) {
  if (!file || !importKind) return;
  clearDialogError(importDialog);
  let result = "";
  let resultMs;
  try {
    if (file.size > MAX_IMPORT_FILE_BYTES) {
      throw new Error(`Import files must be ${formatByteLimit(MAX_IMPORT_FILE_BYTES)} or smaller.`);
    }
    const requestedKind = importKind;
    const imported = await runDataTransfer(
      "Checking import file…",
      async () => {
        let text;
        try {
          text = await file.text();
        } catch {
          throw new Error("Lia could not read the selected file. Select it again and try again.");
        }
        let payload;
        try {
          payload = JSON.parse(text);
        } catch {
          throw new Error("This isn't a Lia export file.");
        }
        return requestedKind === "config"
          ? validateConfigExport(payload)
          : validateProfileExport(payload);
      },
      { showImmediately: file.size > LARGE_TRANSFER_INDICATOR_BYTES }
    );
    if (requestedKind === "config") {
      if (!await confirmConfigImport(imported, file.name)) return;
      const committed = await runDataTransfer(
        "Importing configuration…",
        () => applyImportedConfig(imported),
        { showImmediately: file.size > LARGE_TRANSFER_INDICATOR_BYTES }
      );
      if (!committed) return;
      // Setup goes on to its next step instead, which shows it worked.
      if (!importReturnToOnboarding) result = "Configuration imported.";
    } else {
      if (state.profiles.length >= MAX_PROFILES) {
        throw new Error(`Lia supports up to ${MAX_PROFILES} profiles. Delete a profile before importing another.`);
      }
      const profile = imported;
      await runDataTransfer(
        "Importing profile…",
        () => enqueueProfileIndexMutation(async () => {
          if (state.profiles.length >= MAX_PROFILES) {
            throw new Error(`Lia supports up to ${MAX_PROFILES} profiles. Delete a profile before importing another.`);
          }
          profile.id = crypto.randomUUID();
          profile.name = profile.unnamed
            ? `Profile ${state.profiles.length + 1}`
            : uniqueProfileName(profile.name);
          profile.tiles = profile.tiles.map((tile) => ({ ...tile, id: crypto.randomUUID() }));
          const storedProfiles = await loadAllProfileRecords();
          assertProfilesWithinStorageLimit([...storedProfiles, profile]);
          try {
            await externalizeProfilesAssets([profile]);
            await saveProfileRecord(profile);
          } catch (error) {
            scheduleProfileAssetCleanup(profileSummaryFromRecord(profile).assetRefs);
            throw error;
          }
        }),
        { showImmediately: file.size > LARGE_TRANSFER_INDICATOR_BYTES }
      );
      renderProfilesMenu();
      result = `Imported "${profileDisplayName(profile)}". ${state.profilesEnabled
        ? "Open it from Profiles."
        : "Turn on Enable profiles in Settings to open it."}`;
      // It says what to do next, so it stays as long as one with a button.
      resultMs = SHORTCUT_UNDO_TIMEOUT_MS;
    }
    const continueOnboarding = requestedKind === "config" && importReturnToOnboarding;
    importReturnToOnboarding = false;
    closeImportDialog();
    if (result) showProfileCopyNotification(result, { duration: resultMs });
    if (continueOnboarding) {
      onboardingUsedSetup = false;
      showOnboardingStep("connected");
    }
  } catch (error) {
    reportProblem(dataTransferErrorMessage(error, "The selected file could not be imported."));
  } finally {
    importFileInput.value = "";
  }
}

// The dialog takes the Import dialog's place. Resolves true only for Replace
// everything; every other way out returns to Import.
async function confirmConfigImport(imported, fileName) {
  const profiles = await loadAllProfileRecords();
  const shortcutsIn = (records) => records.reduce((total, { tiles }) => total + tiles.length, 0);
  importConfirmFile.textContent = fileName;
  importSummaryNow.textContent = importSummary(state.profiles.length, shortcutsIn(profiles));
  importSummaryFile.textContent = importSummary(
    imported.profiles.length, shortcutsIn(imported.profiles), imported.exportedAt
  );
  importExportStatus.textContent = "";
  // Escape and the backdrop close without a value; a stale one must not count.
  importConfirmDialog.returnValue = "";
  return new Promise((resolve) => {
    importConfirmDialog.addEventListener("close", () => {
      resolve(importConfirmDialog.returnValue === "replace");
    }, { once: true });
    showModalDialog(importConfirmDialog, { focus: importConfirmDialog.querySelector("button[value='cancel']") });
  });
}

function importSummary(profileCount, shortcutCount, exportedAt) {
  const count = (value, noun) => `${value.toLocaleString("en-US")} ${noun}${value === 1 ? "" : "s"}`;
  const summary = `${count(profileCount, "profile")}, ${count(shortcutCount, "shortcut")}`;
  const time = typeof exportedAt === "string" ? Date.parse(exportedAt) : NaN;
  if (!Number.isFinite(time)) return summary;
  const date = new Date(time).toLocaleDateString("en-US", { dateStyle: "medium" }).replaceAll(" ", "\u00a0");
  return `${summary}, exported ${date}`;
}

async function exportBeforeImport() {
  clearDialogError(importConfirmDialog);
  importExportStatus.textContent = "";
  if (!await exportConfig()) return;
  growDialog(importConfirmDialog, () => {
    importExportStatus.textContent = "Export created. Check that it's in your downloads before you replace everything.";
  });
}

function validateExportHeader(payload, type) {
  if (payload?.format !== EXPORT_FORMAT || !["config", "profile"].includes(payload.type)) {
    throw new Error("This isn't a Lia export file.");
  }
  if (payload.version !== EXPORT_VERSION) {
    throw new Error("This export was made by a version of Lia that this one can't read.");
  }
  if (payload.type === type) return;
  if (type === "profile") {
    throw new Error("This file holds a full configuration, not one profile. Import it under Everything instead.");
  }
  // Setup imports only a full configuration.
  throw new Error(`This file holds one profile, not a full configuration. ${importReturnToOnboarding
    ? "Finish setup, then import it from Settings."
    : "Import it under One profile instead."}`);
}

function hydrateImportedAssets(payload, rawProfiles) {
  if (!Array.isArray(payload.assets) || payload.assets.length > 4_000) {
    throw new Error("The export file contains invalid uploaded-image data.");
  }
  const assets = new Map();
  let totalBytes = 0;
  for (const entry of payload.assets) {
    if (!entry
        || typeof entry !== "object"
        || !/^asset-[1-9]\d{0,5}$/.test(entry.id)
        || assets.has(entry.id)) {
      throw new Error("The export file contains invalid uploaded-image data.");
    }
    const byteSize = dataUrlDecodedByteSize(entry.dataUrl);
    if (byteSize < 1) {
      throw new Error("The export file contains an invalid uploaded image.");
    }
    totalBytes += byteSize;
    if (totalBytes > MAX_TOTAL_UPLOADED_ASSET_BYTES) {
      throw new Error(
        `The export contains more than ${formatByteLimit(MAX_TOTAL_UPLOADED_ASSET_BYTES)} of uploaded images.`
      );
    }
    assets.set(entry.id, entry.dataUrl);
  }

  const usedAssetIds = new Set();
  const trustedBackgrounds = new Set();
  const trustedIcons = new Set();
  const profiles = rawProfiles.map((rawProfile) => {
    if (!rawProfile || typeof rawProfile !== "object") return rawProfile;
    const settings = { ...rawProfile.settings };
    const bgAssetId = settings.bgAssetId;
    if (bgAssetId != null) {
      const dataUrl = assets.get(bgAssetId);
      if (settings.bgType !== "upload"
          || !dataUrl
          || (!trustedBackgrounds.has(dataUrl) && !isSafeImageDataUrl(dataUrl))) {
        throw new Error("The export file contains an invalid uploaded background.");
      }
      usedAssetIds.add(bgAssetId);
      trustedBackgrounds.add(dataUrl);
      settings.bgVal = dataUrl;
      delete settings.bgAssetId;
    } else if (settings.bgType === "upload") {
      throw new Error("The export file is missing an uploaded background.");
    }

    const tiles = Array.isArray(rawProfile.tiles)
      ? rawProfile.tiles.map((rawTile) => {
          if (!rawTile || typeof rawTile !== "object" || rawTile.imageAssetId == null) {
            return rawTile;
          }
          const dataUrl = assets.get(rawTile.imageAssetId);
          if (!dataUrl
              || (!trustedIcons.has(dataUrl) && !isSafeTileImageDataUrl(dataUrl))) {
            throw new Error("The export file contains an invalid uploaded shortcut icon.");
          }
          usedAssetIds.add(rawTile.imageAssetId);
          trustedIcons.add(dataUrl);
          const tile = { ...rawTile, image: dataUrl };
          delete tile.imageAssetId;
          return tile;
        })
      : rawProfile.tiles;
    return { ...rawProfile, settings, tiles };
  });
  if (usedAssetIds.size !== assets.size) {
    throw new Error("The export file contains uploaded images that no profile uses.");
  }
  return { profiles, trustedBackgrounds, trustedIcons };
}

function sanitizeImportedProfile(raw, trustedAssets, { legacyGlobalTheme = null } = {}) {
  if (!raw || typeof raw !== "object" || typeof raw.name !== "string" || !raw.name.trim()) {
    throw new Error("The export file contains an invalid profile.");
  }
  if (raw.settings?.bgType === "upload"
      && !trustedAssets?.trustedBackgrounds?.has(raw.settings.bgVal)
      && !isSafeImageDataUrl(raw.settings.bgVal)) {
    throw new Error("The export file contains an invalid uploaded background.");
  }
  // Older exports stored theme as a single top-level field on the configuration
  // rather than per profile. Carry it into each profile that did not set its
  // own theme, so importing an older file preserves the prior preference.
  const rawHasTheme = raw.settings && Object.prototype.hasOwnProperty.call(raw.settings, "theme");
  const settings = rawHasTheme || !legacyGlobalTheme
    ? sanitizeSettings(raw.settings, trustedAssets?.trustedBackgrounds)
    : { ...sanitizeSettings(raw.settings, trustedAssets?.trustedBackgrounds),
        theme: legacyGlobalTheme };
  const tiles = Array.isArray(raw.tiles) ? raw.tiles : null;
  if (!tiles) throw new Error("The export file contains invalid shortcuts.");
  const bounds = { columns: settings.columns, rows: settings.rows };
  const hasSearchWidget = Object.prototype.hasOwnProperty.call(raw, "searchWidget");
  const hasNotesWidget = Object.prototype.hasOwnProperty.call(raw, "notesWidget");
  const searchWidget = sanitizeSearchWidget(raw.searchWidget, bounds);
  const notesWidget = sanitizeNotesWidget(raw.notesWidget, bounds);
  if (hasSearchWidget && (
    !importedSearchWidgetMatches(raw.searchWidget, searchWidget)
    || (searchWidget.enabled && !searchPositionFits(searchWidget, bounds))
  )) {
    throw new Error("The export file contains invalid Search settings.");
  }
  const capacitySearchWidget = hasSearchWidget
    ? searchWidget
    : { ...searchWidget, enabled: false };
  if (!gridCanFitTiles(settings.columns, settings.rows, tiles, capacitySearchWidget,
      hasNotesWidget ? notesWidget : { ...notesWidget, enabled: false })) {
    throw new Error("The export file has more shortcuts than its grid can hold.");
  }
  const tileIds = new Set();
  const occupiedPositions = hasSearchWidget ? searchCellKeys(searchWidget) : new Set();
  if (hasNotesWidget) {
    if (!importedNotesWidgetMatches(raw.notesWidget, notesWidget)
        || [...notesCellKeys(notesWidget)].some((key) => occupiedPositions.has(key))) {
      throw new Error("The export file contains invalid Notes settings.");
    }
    for (const key of notesCellKeys(notesWidget)) occupiedPositions.add(key);
  }
  const sanitizedTiles = tiles.map((tile) => sanitizeImportedTile(
    tile,
    settings,
    tileIds,
    occupiedPositions,
    trustedAssets?.trustedIcons
  ));
  let layout;
  if (hasSearchWidget) {
    layout = { tiles: sanitizedTiles, searchWidget };
  } else {
    const placement = findRectanglePlacement(
      sanitizedTiles,
      searchWidget,
      hasNotesWidget ? notesCellKeys(notesWidget) : new Set(),
      bounds,
      searchWidget.width,
      SEARCH_WIDGET_HEIGHT
    );
    layout = placement
      ? { tiles: placement.tiles, searchWidget: placement.widget }
      : { tiles: sanitizedTiles, searchWidget: { ...searchWidget, enabled: false } };
  }
  const notesLayout = hasNotesWidget
    ? { tiles: layout.tiles, notesWidget }
    : normalizeNotesLayout(layout.tiles, notesWidget, searchCellKeys(layout.searchWidget), bounds);
  const rawId = typeof raw.id === "string" ? raw.id.trim() : "";
  return {
    id: rawId && rawId.length <= MAX_STORED_ID_LENGTH ? rawId : crypto.randomUUID(),
    name: [...raw.name.trim()].slice(0, 32).join(""),
    ...unnamedMarker(raw),
    tiles: notesLayout.tiles,
    settings,
    searchWidget: layout.searchWidget,
    notesWidget: notesLayout.notesWidget
  };
}

function importedNotesWidgetMatches(raw, sanitized) {
  return Boolean(raw && typeof raw === "object" && !Array.isArray(raw)
    && Object.keys(sanitized).every((key) => raw[key] === sanitized[key]
      || (key === "colorMode" && raw[key] === "glass" && sanitized[key] === "default")
      // Exports from before Notes text sizes have none and keep the default.
      || (key === "textSize" && !Object.prototype.hasOwnProperty.call(raw, key) && sanitized[key] === "default")
      // Exports from before resizable Notes have no size and keep 3×3.
      || ((key === "width" || key === "height") && !Object.prototype.hasOwnProperty.call(raw, key))));
}

function importedSearchWidgetMatches(raw, sanitized) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  return Object.keys(sanitized).every((key) => {
    if (raw[key] === sanitized[key]) return true;
    const legacyOptional = key === "mode"
      || key === "chatbot"
      || key === "customSearchName"
      || key === "customSearchUrl"
      || key === "customChatbotName"
      || key === "customChatbotUrl"
      || key === "width";
    return legacyOptional && !Object.prototype.hasOwnProperty.call(raw, key);
  });
}

function sanitizeImportedTile(
  rawTile,
  settings,
  tileIds,
  occupiedPositions,
  trustedUploadedIcons
) {
  if (!isStoredTileShape(rawTile) || isProfileAssetRef(rawTile.image)) {
    throw new Error("The export file contains invalid shortcuts.");
  }
  const id = rawTile.id.trim();
  const title = [...rawTile.title.trim()].slice(0, MAX_SHORTCUT_TITLE_LENGTH).join("");
  const url = normalizeUrl(rawTile.url);
  if (!id || tileIds.has(id) || !title || !isSupportedShortcutUrl(url)) {
    throw new Error("The export file contains invalid shortcuts.");
  }
  if (rawTile.x < 0 || rawTile.x >= settings.columns || rawTile.y < 0 || rawTile.y >= settings.rows) {
    throw new Error("The export file contains shortcut positions outside its grid.");
  }
  const position = positionKey(rawTile.x, rawTile.y);
  if (occupiedPositions.has(position)) {
    throw new Error("The export file contains overlapping shortcut positions.");
  }
  tileIds.add(id);
  occupiedPositions.add(position);
  const tile = {
    id,
    title,
    url,
    image: normalizeTileImage(rawTile.image, trustedUploadedIcons),
    ...sanitizeTileMonogram(rawTile),
    ...sanitizeTileLastImageUrl(rawTile),
    x: rawTile.x,
    y: rawTile.y
  };
  if (tile.iconMode === "monogram") tile.image = "";
  if (typeof rawTile.pendingAddRequestId === "string"
      && rawTile.pendingAddRequestId.length <= MAX_STORED_ID_LENGTH) {
    tile.pendingAddRequestId = rawTile.pendingAddRequestId;
  }
  return tile;
}

function validateConfigExport(payload) {
  validateExportHeader(payload, "config");
  if (!Array.isArray(payload.profiles) || !payload.profiles.length || payload.profiles.length > MAX_PROFILES) {
    throw new Error(`Configuration must contain between 1 and ${MAX_PROFILES} profiles.`);
  }
  // Valid v2 exports may store the theme once at the configuration root. Carry it
  // into each profile that lacks its own theme field during sanitization.
  const importedRootTheme = payload.theme !== undefined && payload.theme !== null
    ? sanitizeTheme(payload.theme)
    : null;
  const hydrated = hydrateImportedAssets(payload, payload.profiles);
  const profiles = hydrated.profiles.map(
    (profile) => sanitizeImportedProfile(profile, hydrated, { legacyGlobalTheme: importedRootTheme })
  );
  if (new Set(profiles.map((profile) => profile.id)).size !== profiles.length) {
    throw new Error("The export file contains duplicate profile IDs.");
  }
  const activeProfileId = profiles.some((profile) => profile.id === payload.activeProfileId)
    ? payload.activeProfileId
    : profiles[0].id;
  assertProfilesWithinStorageLimit(profiles);
  // Valid v2 exports may carry auto-hide at the configuration root or on a
  // profile. Prefer the explicit root value, then the active (or first) profile.
  const autoHideControlBar = payload.autoHideControlBar !== undefined
    ? payload.autoHideControlBar === true
    : resolveImportedAutoHideControlBar(payload.profiles, activeProfileId);
  return {
    exportedAt: payload.exportedAt,
    profiles,
    activeProfileId,
    profilesEnabled: payload.profilesEnabled === true,
    controlBarPosition: sanitizeControlBarPosition(payload.controlBarPosition),
    autoHideControlBar
  };
}

function resolveImportedAutoHideControlBar(rawProfiles, activeProfileId) {
  const active = rawProfiles.find((profile) => profile?.id === activeProfileId)
    ?? rawProfiles[0];
  return active?.settings?.autoHideControlBar === true;
}

function validateProfileExport(payload) {
  validateExportHeader(payload, "profile");
  const hydrated = hydrateImportedAssets(payload, [payload.profile]);
  return sanitizeImportedProfile(hydrated.profiles[0], hydrated);
}

async function applyImportedConfig(config) {
  editorSessionId += 1;
  if (!await flushNotesDraft()) return false;
  // A configuration import replaces the complete profile store. Invalidate
  // any destination that is still preloading before the replacement write so
  // stale switch work cannot commit over the imported view afterward.
  profileSwitchRequestId += 1;
  clearStagedIconView();
  return enqueueActiveProfileSave(() => applyImportedConfigUnlocked(config));
}

async function applyImportedConfigUnlocked(config) {
  const previousProfileIds = state.profiles.map((profile) => profile.id);
  const previousAssetRefs = state.profiles.flatMap((profile) => profile.assetRefs);
  let nextActiveProfile;
  let nextView;
  try {
    // Capture every original record before preparation, including unopened or
    // missing inactive records. Readers and sanitizers never advance baselines.
    const baselineRecords = await withProfileStorageLock(async () => {
      const stored = await storageGetItems(previousProfileIds.map(profileRecordKey));
      return new Map(previousProfileIds.map(id => [id, stored[profileRecordKey(id)]]));
    });
    await externalizeProfilesAssets(config.profiles, {
      persistPreparedAssets: async (assetItems) => {
        nextActiveProfile = config.profiles.find((profile) => profile.id === config.activeProfileId) || null;
        nextView = prepareProfileView(nextActiveProfile);
        // Prepared uploads and their references share the guarded write. A
        // conflict cannot strand an asset batch ahead of profile persistence.
        await saveAllProfileRecords(config.profiles, {
          activeProfileId: config.activeProfileId,
          baselineRecords,
          additionalItems: {
            ...assetItems,
            [PROFILES_ENABLED_KEY]: config.profilesEnabled,
            [CONTROL_BAR_POSITION_KEY]: config.controlBarPosition,
            [AUTO_HIDE_CONTROL_BAR_KEY]: config.autoHideControlBar
          }
        });
      }
    });
  } catch (error) {
    scheduleProfileAssetCleanup(config.profiles.flatMap(
      (profile) => profileSummaryFromRecord(profile).assetRefs
    ));
    throw error;
  }

  // The page can close during the preload below, so clean up what the import
  // replaced from here. The old board still shows its uploaded images, so only
  // list them now, for the next startup, and delete them after the commit.
  const staleProfileKeys = previousProfileIds
    .filter((id) => !state.profiles.some((profile) => profile.id === id))
    .map(profileRecordKey);
  if (staleProfileKeys.length) {
    removeUnreferencedProfileRecords(staleProfileKeys).catch((error) => {
      console.error("Failed to remove unreferenced imported profile records", error);
    });
  }
  void recordProfileAssetCleanupCandidates(previousAssetRefs);

  // The replacement is stored, so nothing below may stop the view from
  // following it. The preload holds the save queue, so it is also bounded. A
  // failed or slow one only costs the images it would have readied.
  const stageToken = stageIconView(nextView.tiles);
  try {
    const [iconAtlas] = await Promise.race([
      Promise.all([
        preloadActiveIcons(nextView.tiles, { atlasTiles: nextView.tiles, settings: nextView.settings }),
        preloadActiveBackground(nextView.settings)
      ]),
      new Promise((resolve) => setTimeout(resolve, IMPORT_PRELOAD_TIMEOUT_MS, []))
    ]).catch((error) => {
      console.warn("Unable to prepare every imported image before showing the import", error);
      return [];
    });
    // Discard a background that finishes later. The icon view does the same.
    state.backgroundPreloadRequestId += 1;
    await commitProfileView(nextActiveProfile, nextView, {
      iconAtlas,
      beforeCommit: () => {
        // Supersede every save and switch requested before this frame, because
        // they were made against the replaced profiles.
        state.profileStoreGeneration = (state.profileStoreGeneration || 0) + 1;
        profileSwitchRequestId += 1;
        // The import replaced the board, even when the active profile keeps its
        // ID, so the Undo ends and nothing slides, as on a profile switch.
        dismissShortcutUndoNotification({ immediate: true });
        suppressPositionTransitionsUntilPaint();
        clearAllNewShortcuts();
        state.profilesEnabled = config.profilesEnabled;
        state.controlBarPosition = config.controlBarPosition;
        state.autoHideControlBar = config.autoHideControlBar;
        enableProfilesToggle.checked = state.profilesEnabled;
        updateProfilesVisibility();
      }
    });
  } finally {
    clearStagedIconView(stageToken);
  }
  scheduleProfileAssetCleanup(previousAssetRefs);
  return true;
}

// A new profile is unnamed until the user names it, and shows its place in the
// list instead of the name stored with it. That stored name is only for older
// versions, which do not know the marker.
function profileDisplayName(profile, profiles = state.profiles) {
  if (!profile.unnamed) return profile.name;
  const index = profiles.findIndex((entry) => entry.id === profile.id);
  return `Profile ${(index === -1 ? profiles.length : index) + 1}`;
}

// Only an unnamed profile carries the marker, so records and exports from
// before it existed count as named.
function unnamedMarker(profile) {
  return profile.unnamed === true ? { unnamed: true } : {};
}

function uniqueProfileName(name) {
  const names = new Set(state.profiles.map((profile) => profileDisplayName(profile).toLocaleLowerCase()));
  if (!names.has(name.toLocaleLowerCase())) return name;
  let number = 2;
  let candidate = name;
  do {
    const suffix = ` ${number}`;
    candidate = `${name.slice(0, 32 - suffix.length)}${suffix}`;
    number += 1;
  } while (names.has(candidate.toLocaleLowerCase()));
  return candidate;
}

function safeFileName(name) {
  return (name || "profile").replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "profile";
}

const settingsElementCache = {};
function settingsElement(id) {
  return settingsElementCache[id]
    || (settingsElementCache[id] = document.getElementById(id));
}

function syncLabelSettingsDisabled(showLabels) {
  const disabled = !showLabels;
  const labelSizeSlider = settingsElement("labelSizeSlider");
  const labelSizeValue = settingsElement("labelSizeValue");
  const labelSizeLabel = settingsElement("labelSizeLabel");
  const labelColorModeLabel = settingsElement("labelColorModeLabel");
  if (labelSizeSlider) labelSizeSlider.disabled = disabled;
  if (labelSizeValue) labelSizeValue.style.opacity = disabled ? "0.5" : "1";
  if (labelSizeLabel) labelSizeLabel.classList.toggle("disabled", disabled);
  if (labelColorModeSelect) labelColorModeSelect.disabled = disabled;
  if (labelCustomColorInput) labelCustomColorInput.disabled = disabled;
  if (labelColorModeLabel) labelColorModeLabel.classList.toggle("disabled", disabled);
}

function syncGridDimensionInputs() {
  const columnsInput = settingsElement("columnsInput");
  const rowsInput = settingsElement("rowsInput");
  const columnsValue = settingsElement("columnsValue");
  const rowsValue = settingsElement("rowsValue");
  if (columnsInput) columnsInput.value = state.settings.columns;
  if (columnsValue) columnsValue.textContent = state.settings.columns;
  if (rowsInput) rowsInput.value = state.settings.rows;
  if (rowsValue) rowsValue.textContent = state.settings.rows;
}

function syncSettingsToUI() {
  clearGridDimensionPreview();
  const bgTypeSelect = settingsElement("bgTypeSelect");
  const bgColorInput = settingsElement("bgColorInput");
  const bgTextureSelect = settingsElement("bgTextureSelect");
  const bgUrlInput = settingsElement("bgUrlInput");
  const iconSizeSlider = settingsElement("iconSizeSlider");
  const iconSizeValue = settingsElement("iconSizeValue");
  const labelSizeSlider = settingsElement("labelSizeSlider");
  const labelSizeValue = settingsElement("labelSizeValue");

  syncGridDimensionInputs();
  if (showLabelsToggle) showLabelsToggle.checked = state.settings.showLabels;
  if (autoHideControlBarToggle) autoHideControlBarToggle.checked = state.autoHideControlBar;
  if (showSearchWidgetToggle) showSearchWidgetToggle.checked = state.searchWidget.enabled;
  if (showNotesWidgetToggle) showNotesWidgetToggle.checked = state.notesWidget.enabled;
  if (bgTypeSelect) bgTypeSelect.value = backgroundTypeChoice(state.settings.bgType);
  if (bgColorInput) {
    bgColorInput.value = (state.settings.bgType === "solid" && state.settings.bgVal)
      ? state.settings.bgVal
      : (state.settings.lastSolidColor || DEFAULT_SOLID_BACKGROUND_COLOR);
  }
  if (bgTextureSelect) bgTextureSelect.value = state.settings.bgType === "default"
    ? state.settings.defaultBgTexture
    : state.settings.bgTexture;
  if (bgUrlInput) {
    bgUrlInput.value = backgroundUrlFieldValue(state.settings);
    syncImageFieldClear(settingsElement("bgImageField"));
  }
  if (iconSizeSlider) {
    const iconSize = state.settings.iconSize ?? DEFAULT_SETTINGS.iconSize;
    iconSizeSlider.value = snapIconSizeToSliderStep(iconSize);
    if (iconSizeValue) iconSizeValue.textContent = iconSize;
  }
  if (labelSizeSlider) {
    labelSizeSlider.value = state.settings.labelSize ?? 12;
    if (labelSizeValue) labelSizeValue.textContent = labelSizeSlider.value;
  }
  if (labelColorModeSelect) labelColorModeSelect.value = state.settings.labelColorMode;
  if (labelCustomColorInput) labelCustomColorInput.value = labelCustomColorInputValue();
  updateLabelColorSettingsUI();
  document.body.classList.toggle("hide-labels", !state.settings.showLabels);
  syncLabelSettingsDisabled(state.settings.showLabels);
  applyControlBarPosition();
  applyTheme();
  applyGlassMode();
  applyControlBarAutoHide();
  applyLabelSize();
  applyLabelColor();
}

// ── Profiles ──────────────────────────────────────────────────────────────

function extractCacheState(base) {
  return {
    iconCache: base,
    failedIconUrls: base[FAILED_ICON_URLS_KEY],
    backgroundCache: base[BACKGROUND_CACHE_KEY],
    backgroundDerivatives: base[BACKGROUND_DERIVATIVE_CACHE_KEY]
  };
}

async function loadProfilesState({ includeCacheState = false } = {}) {
  const base = await storageGetItems([
    PROFILES_ENABLED_KEY,
    CONTROL_BAR_POSITION_KEY,
    AUTO_HIDE_CONTROL_BAR_KEY,
    RETIRED_PROFILE_KEYBOARD_SHORTCUTS_KEY,
    CONNECTED_FEATURES_CONSENT_KEY,
    ONBOARDING_STATUS_KEY,
    EMPTY_PROFILE_HINT_DISMISSED_KEY,
    PROFILES_INDEX_KEY,
    ACTIVE_PROFILE_KEY,
    HOT_PROFILE_RECORD_KEY,
    ...(includeCacheState
      ? [
          PENDING_ADD_REQUESTS_KEY,
          UNSEEN_SHORTCUTS_KEY,
          ICON_CACHE_KEY,
          FAILED_ICON_URLS_KEY,
          BACKGROUND_CACHE_KEY,
          BACKGROUND_DERIVATIVE_CACHE_KEY
        ]
      : [])
  ]);
  state.emptyProfileHintDismissed = base[EMPTY_PROFILE_HINT_DISMISSED_KEY] === true;
  if (includeCacheState) {
    state.startupHasPendingAdds = Array.isArray(base[PENDING_ADD_REQUESTS_KEY])
      && base[PENDING_ADD_REQUESTS_KEY].length > 0;
    // Read with the rest of startup so the dots join the first render.
    loadUnseenShortcuts(base[UNSEEN_SHORTCUTS_KEY]);
  }
  state.profilesEnabled = base[PROFILES_ENABLED_KEY] === true;
  state.controlBarPosition = sanitizeControlBarPosition(base[CONTROL_BAR_POSITION_KEY]);
  if (base[RETIRED_PROFILE_KEYBOARD_SHORTCUTS_KEY] !== undefined) {
    // Nothing reads the old switch, so a failed removal only leaves it for the
    // next load to try again.
    storageRemove(RETIRED_PROFILE_KEYBOARD_SHORTCUTS_KEY).catch((error) => {
      console.warn("Failed to remove the retired profile shortcut setting:", error);
    });
  }
  state.connectedFeaturesConsent = sanitizeConnectedFeaturesConsent(
    base[CONNECTED_FEATURES_CONSENT_KEY]
  );
  state.onboardingStatus = [ONBOARDING_IN_PROGRESS, ONBOARDING_COMPLETED].includes(
    base[ONBOARDING_STATUS_KEY]
  ) ? base[ONBOARDING_STATUS_KEY] : null;
  const hasStoredProfileIndex = base[PROFILES_INDEX_KEY] !== undefined
    && base[PROFILES_INDEX_KEY] !== null;
  state.shouldShowOnboarding = state.onboardingStatus === ONBOARDING_IN_PROGRESS
    || (!hasStoredProfileIndex && state.onboardingStatus !== ONBOARDING_COMPLETED);
  state.autoHideControlBar = sanitizeAutoHideControlBar(base[AUTO_HIDE_CONTROL_BAR_KEY]);
  const rawActiveProfileId = base[ACTIVE_PROFILE_KEY] ?? null;
  const index = normalizeProfilesIndex(base[PROFILES_INDEX_KEY]);
  state.profileIndexBaseline = profileIndexFingerprint(index);

  if (index.length) {
    if (!profilesIndexIsComplete(base[PROFILES_INDEX_KEY], index)) {
      const cacheState = includeCacheState ? extractCacheState(base) : null;
      await recoverCurrentIndexedProfiles(index, rawActiveProfileId);
      return cacheState;
    }
    state.activeProfile = null;
    state.profiles = index;
    state.activeProfileId = index.some((entry) => entry.id === rawActiveProfileId)
      ? rawActiveProfileId
      : index[0].id;

    let cacheState;
    let mirroredSummary = null;
    let mirrorRejected = false;
    if (includeCacheState) {
      cacheState = extractCacheState(base);
      const hotRecord = base[HOT_PROFILE_RECORD_KEY];
      if (hotRecord?.id === state.activeProfileId) {
        // The mirror can lag the record when another tab saved the stored-active
        // profile. Trust it only while its summary agrees with the index, so a
        // stale mirror never rewrites the index below.
        const mirrored = sanitizeProfileRecord(hotRecord, state.activeProfileId);
        if (mirrored) {
          mirroredSummary = profileSummaryFromRecord(mirrored);
          if (profileSummariesMatch(
            state.profiles.find((entry) => entry.id === state.activeProfileId),
            mirroredSummary
          )) {
            state.activeProfile = mirrored;
          }
        }
      }
      if (!state.activeProfile) {
        const record = await storageGet(profileRecordKey(state.activeProfileId));
        mirrorRejected = Boolean(hotRecord);
        mirroredSummary = null;
        state.activeProfile = record
          ? sanitizeProfileRecord(record, state.activeProfileId)
          : null;
      }
    } else {
      state.activeProfile = await loadProfileRecord(state.activeProfileId);
    }

    if (!state.activeProfile) {
      // cacheState is already populated from extractCacheState when
      // includeCacheState is true; the branch that sets profile to null
      // above (missing record) still has it.
      await recoverCurrentIndexedProfiles(index, rawActiveProfileId);
      return includeCacheState ? cacheState : null;
    }
    // Leave view preparation to the caller so storage restoration does not
    // mutate rendered settings, tiles, or search state.
    const activeSummary = mirroredSummary || profileSummaryFromRecord(state.activeProfile);
    const summaryIndex = state.profiles.findIndex((entry) => entry.id === state.activeProfileId);
    // A rejected mirror is rewritten with the active write, so later loads can
    // use the single-read fast path again.
    const indexChanged = !profileSummariesMatch(state.profiles[summaryIndex], activeSummary)
      || state.activeProfileId !== rawActiveProfileId
      || mirrorRejected;
    state.profiles[summaryIndex] = activeSummary;
    if (profilesContainInlineAssets([state.activeProfile])) {
      await externalizeProfilesAssets([state.activeProfile]);
      await saveProfileRecord(state.activeProfile, { includeActiveProfile: indexChanged });
    } else if (indexChanged) {
      await saveProfilesIndex({ includeActiveProfile: true });
    }
    return cacheState;
  }

  if (hasStoredProfileIndex) {
    const recovery = await preserveCorruptProfilesBackup(base[PROFILES_INDEX_KEY], rawActiveProfileId);
    reportProfileRecovery(recovery.backupPreserved);
  }

  state.profiles = [];
  state.activeProfileId = null;
  state.activeProfile = null;

  return includeCacheState ? extractCacheState(base) : null;
}

function normalizeProfilesIndex(rawIndex) {
  if (!Array.isArray(rawIndex)) return [];
  const entries = [];
  const ids = new Set();
  for (const entry of rawIndex) {
    const id = entry?.id;
    if (typeof id !== "string" || !id || id.length > MAX_STORED_ID_LENGTH || ids.has(id)) continue;
    const name = typeof entry.name === "string" && entry.name.trim()
      ? [...entry.name.trim()].slice(0, 32).join("")
      : `Profile ${entries.length + 1}`;
    const metadataBytes = Number.isFinite(entry.metadataBytes)
      && entry.metadataBytes >= 0
      && entry.metadataBytes <= MAX_PROFILES_STORAGE_BYTES
      ? Math.trunc(entry.metadataBytes)
      : 0;
    const assetRefs = Array.isArray(entry.assetRefs)
      ? [...new Set(entry.assetRefs.filter(isProfileAssetRef))].slice(0, 626)
      : [];
    ids.add(id);
    entries.push({ id, name, ...unnamedMarker(entry), metadataBytes, assetRefs });
    if (entries.length >= MAX_PROFILES) break;
  }
  return entries;
}

function profilesIndexIsComplete(rawIndex, normalizedIndex) {
  return Array.isArray(rawIndex)
    && rawIndex.length === normalizedIndex.length
    && rawIndex.every((entry) => entry
      && typeof entry.id === "string"
      && typeof entry.name === "string"
      && entry.name.trim().length > 0
      && Number.isFinite(entry.metadataBytes)
      && entry.metadataBytes > 0
      && entry.metadataBytes <= MAX_PROFILES_STORAGE_BYTES
      && Array.isArray(entry.assetRefs)
      && entry.assetRefs.every(isProfileAssetRef));
}

async function recoverCurrentIndexedProfiles(index, rawActiveProfileId) {
  const records = await storageGetItems(index.map((entry) => profileRecordKey(entry.id)));
  const rawProfiles = index
    .map((entry) => records[profileRecordKey(entry.id)])
    .filter((profile) => profile != null);
  const recovered = recoverStoredProfiles(rawProfiles, rawActiveProfileId);
  const recovery = recovered.repaired
    ? await preserveCorruptProfilesBackup(rawProfiles, rawActiveProfileId)
    : null;
  await externalizeProfilesAssets(recovered.profiles);
  if (recovered.profiles.length) {
    await saveAllProfileRecords(recovered.profiles, {
      activeProfileId: recovered.activeProfileId
    });
  } else {
    state.profiles = [];
  }
  state.activeProfileId = recovered.activeProfileId;
  state.activeProfile = recovered.profiles.find(
    (profile) => profile.id === recovered.activeProfileId
  ) || null;
  if (recovery) reportProfileRecovery(recovery.backupPreserved);
}

async function preserveCorruptProfilesBackup(rawProfiles, rawActiveProfileId) {
  const backupPreserved = storedValueFitsWithinBytes(
    [rawProfiles ?? null, rawActiveProfileId ?? null],
    MAX_RECOVERY_BACKUP_BYTES
  );
  await storageSet(CORRUPT_PROFILES_BACKUP_KEY, {
    recoveredAt: new Date().toISOString(),
    profiles: backupPreserved ? (rawProfiles ?? null) : null,
    activeProfileId: backupPreserved ? (rawActiveProfileId ?? null) : null,
    omittedBecauseOversized: !backupPreserved
  });
  return { backupPreserved };
}

function profilesContainInlineAssets(profiles) {
  return profiles.some((profile) => (
    (profile.settings?.bgType === "upload" && profile.settings.bgVal?.startsWith("data:"))
    || profile.tiles?.some((tile) => tile.image?.startsWith("data:"))
  ));
}

function recoverStoredProfiles(rawProfiles, rawActiveProfileId) {
  const sourceProfiles = Array.isArray(rawProfiles) ? rawProfiles : [];
  const profiles = [];
  const profileIds = new Set();
  const embeddedImageBudget = { remaining: MAX_TOTAL_UPLOADED_ASSET_BYTES };

  for (const rawProfile of sourceProfiles) {
    if (profiles.length >= MAX_PROFILES) break;
    const profile = sanitizeStoredProfile(
      rawProfile,
      profileIds,
      profiles.length,
      embeddedImageBudget
    );
    if (profile) profiles.push(profile);
  }
  trimRecoveredProfilesToStorageLimit(profiles);

  const activeProfileId = typeof rawActiveProfileId === "string"
    && profiles.some((profile) => profile.id === rawActiveProfileId)
    ? rawActiveProfileId
    : (profiles[0]?.id || null);
  const hadStoredState = rawProfiles != null || rawActiveProfileId != null;
  const repaired = hadStoredState && (
    !storedProfilesMatch(rawProfiles, profiles)
    || rawActiveProfileId !== activeProfileId
  );
  return { profiles, activeProfileId, repaired };
}

function storedProfilesMatch(rawProfiles, profiles) {
  if (!Array.isArray(rawProfiles) || rawProfiles.length !== profiles.length) return false;
  return profiles.every((profile, index) => storedProfileMatches(rawProfiles[index], profile));
}

function storedProfileMatches(rawProfile, profile) {
  if (!rawProfile || typeof rawProfile !== "object" || Array.isArray(rawProfile)) return false;
  if (rawProfile.id !== profile.id || rawProfile.name !== profile.name) return false;
  const rawSettings = rawProfile.settings;
  if (!rawSettings || typeof rawSettings !== "object" || Array.isArray(rawSettings)) return false;
  if (!Object.keys(profile.settings).every((key) => rawSettings[key] === profile.settings[key])) return false;
  const rawSearchWidget = rawProfile.searchWidget;
  if (!rawSearchWidget || typeof rawSearchWidget !== "object" || Array.isArray(rawSearchWidget)) {
    return false;
  }
  if (!Object.keys(profile.searchWidget).every((key) => {
    if (rawSearchWidget[key] === profile.searchWidget[key]) return true;
    const optionalCustomField = key === "customSearchName"
      || key === "customSearchUrl"
      || key === "customChatbotName"
      || key === "customChatbotUrl";
    const absent = !Object.prototype.hasOwnProperty.call(rawSearchWidget, key);
    if (key === "width") return absent && profile.searchWidget.width === DEFAULT_SEARCH_WIDGET_WIDTH;
    return optionalCustomField && profile.searchWidget[key] === "" && absent;
  })) return false;
  const rawNotesWidget = rawProfile.notesWidget;
  if (rawNotesWidget) {
    // Records from before resizable Notes have no size and keep 3×3, and
    // records from before text sizes have none and keep the default.
    const defaults = { width: DEFAULT_NOTES_WIDGET_WIDTH, height: DEFAULT_NOTES_WIDGET_HEIGHT, textSize: "default" };
    if (!Object.keys(profile.notesWidget).every((key) => rawNotesWidget[key] === profile.notesWidget[key]
      || (key in defaults && profile.notesWidget[key] === defaults[key]
        && !Object.prototype.hasOwnProperty.call(rawNotesWidget, key)))) return false;
  } else if (profile.notesWidget.enabled || profile.notesWidget.text) {
    return false;
  }
  if (!Array.isArray(rawProfile.tiles) || rawProfile.tiles.length !== profile.tiles.length) return false;
  return profile.tiles.every((tile, index) => {
    const rawTile = rawProfile.tiles[index];
    return rawTile?.id === tile.id
      && rawTile.title === tile.title
      && rawTile.url === tile.url
      && rawTile.image === tile.image
      && rawTile.iconMode === tile.iconMode
      && rawTile.monogramColor === tile.monogramColor
      && rawTile.monogramText === tile.monogramText
      && rawTile.monogramFill === tile.monogramFill
      && rawTile.lastImageUrl === tile.lastImageUrl
      && rawTile.x === tile.x
      && rawTile.y === tile.y
      && rawTile.pendingAddRequestId === tile.pendingAddRequestId;
  });
}

function sanitizeStoredProfile(rawProfile, profileIds, profileIndex, embeddedImageBudget) {
  if (!rawProfile || typeof rawProfile !== "object" || Array.isArray(rawProfile)) return null;

  let id = typeof rawProfile.id === "string" ? rawProfile.id.trim() : "";
  if (!id || id.length > MAX_STORED_ID_LENGTH || profileIds.has(id)) id = crypto.randomUUID();
  profileIds.add(id);

  let settings = sanitizeSettings(rawProfile.settings);
  if (settings.bgType === "upload") {
    const byteSize = settings.bgVal.startsWith("data:")
      ? dataUrlDecodedByteSize(settings.bgVal)
      : 0;
    if (byteSize > embeddedImageBudget.remaining) {
      settings = { ...settings, bgType: "default", bgVal: "" };
    } else if (byteSize > 0) {
      embeddedImageBudget.remaining -= byteSize;
    }
  }
  const name = typeof rawProfile.name === "string" && rawProfile.name.trim()
    ? [...rawProfile.name.trim()].slice(0, 32).join("")
    : `Profile ${profileIndex + 1}`;
  const tiles = sanitizeStoredTiles(rawProfile.tiles, settings, embeddedImageBudget);
  const layout = normalizeSearchLayout(
    tiles,
    rawProfile.searchWidget,
    { columns: settings.columns, rows: settings.rows }
  );
  const notesLayout = normalizeNotesLayout(
    layout.tiles,
    rawProfile.notesWidget,
    searchCellKeys(layout.searchWidget),
    { columns: settings.columns, rows: settings.rows }
  );
  return {
    id,
    name,
    ...unnamedMarker(rawProfile),
    tiles: notesLayout.tiles,
    settings,
    searchWidget: layout.searchWidget,
    notesWidget: notesLayout.notesWidget
  };
}

function sanitizeStoredTiles(rawTiles, settings, embeddedImageBudget) {
  if (!Array.isArray(rawTiles)) return [];

  const tiles = [];
  const tileIds = new Set();
  const occupied = new Set();
  const capacity = settings.columns * settings.rows;

  for (const rawTile of rawTiles) {
    if (tiles.length >= capacity || !isStoredTileShape(rawTile)) continue;
    const url = normalizeUrl(rawTile.url);
    const parsedUrl = parseUrl(url);
    if (!parsedUrl || !isSupportedShortcutUrl(url)) continue;

    let id = rawTile.id.trim();
    if (!id || tileIds.has(id)) id = crypto.randomUUID();
    tileIds.add(id);

    let x = clamp(Math.trunc(rawTile.x), 0, settings.columns - 1);
    let y = clamp(Math.trunc(rawTile.y), 0, settings.rows - 1);
    if (occupied.has(positionKey(x, y))) {
      const position = findStoredTilePosition(occupied, settings);
      if (!position) continue;
      ({ x, y } = position);
    }
    occupied.add(positionKey(x, y));

    const monogram = sanitizeTileMonogram(rawTile);
    let image = "";
    // Inactive image bytes must not consume the recovery budget.
    if (monogram.iconMode !== "monogram") {
      if (typeof rawTile.image === "string" && rawTile.image.startsWith("data:")) {
        const byteSize = dataUrlDecodedByteSize(rawTile.image);
        if (byteSize > 0
            && byteSize <= embeddedImageBudget.remaining
            && isSafeTileImageDataUrl(rawTile.image)) {
          image = rawTile.image;
          embeddedImageBudget.remaining -= byteSize;
        }
      } else if (isValidTileImage(rawTile.image)) {
        image = rawTile.image || "";
      }
    }
    const tile = {
      id,
      title: [...rawTile.title.trim()].slice(0, MAX_SHORTCUT_TITLE_LENGTH).join("")
        || titleFromUrl(parsedUrl),
      url,
      image,
      ...monogram,
      ...sanitizeTileLastImageUrl(rawTile),
      x,
      y
    };
    if (typeof rawTile.pendingAddRequestId === "string"
        && rawTile.pendingAddRequestId.length <= MAX_STORED_ID_LENGTH) {
      tile.pendingAddRequestId = rawTile.pendingAddRequestId;
    }
    tiles.push(tile);
  }
  return tiles;
}

function findStoredTilePosition(occupied, settings) {
  for (let y = 0; y < settings.rows; y += 1) {
    for (let x = 0; x < settings.columns; x += 1) {
      if (!occupied.has(positionKey(x, y))) return { x, y };
    }
  }
  return null;
}

function trimRecoveredProfilesToStorageLimit(profiles) {
  if (profilesStorageBytes(profiles) <= MAX_PROFILES_STORAGE_BYTES) return;

  for (const profile of profiles) {
    for (const tile of profile.tiles) tile.image = "";
  }
  if (profilesStorageBytes(profiles) <= MAX_PROFILES_STORAGE_BYTES) return;

  for (const profile of profiles) {
    if (profile.settings.bgType === "upload") {
      profile.settings = { ...profile.settings, bgType: "default", bgVal: "" };
    }
  }
  if (profilesStorageBytes(profiles) <= MAX_PROFILES_STORAGE_BYTES) return;

  // URLs and object overhead are bounded individually, so reaching this path
  // requires a maximally adversarial payload. Retain the profiles and settings
  // while dropping shortcuts rather than allowing startup to fail again.
  for (const profile of profiles) profile.tiles = [];
}

function storedValueFitsWithinBytes(value, limit) {
  let estimatedBytes = 0;
  const pending = [value];
  const seen = new WeakSet();
  while (pending.length) {
    const current = pending.pop();
    if (typeof current === "string") estimatedBytes += current.length * 3 + 2;
    else if (current == null || typeof current === "boolean") estimatedBytes += 5;
    else if (typeof current === "number") estimatedBytes += 24;
    else if (typeof current === "object") {
      if (seen.has(current)) return false;
      seen.add(current);
      for (const [key, child] of Object.entries(current)) {
        estimatedBytes += key.length * 3 + 4;
        pending.push(child);
      }
    }
    if (estimatedBytes > limit) return false;
  }
  return true;
}

let profileRecovery = null;

// Damaged data is found while profiles load, before the first render. The
// notice waits for the complete page to show behind it.
function reportProfileRecovery(backupPreserved) {
  profileRecovery ??= { backupPreserved, shown: false };
}

function showProfileRecoveryNotice() {
  if (!profileRecovery || profileRecovery.shown) return;
  profileRecovery.shown = true;
  showNotice("Lia repaired damaged data", [
    "Some saved data was damaged, so shortcuts or settings may be missing.",
    profileRecovery.backupPreserved
      ? "The original is kept in browser storage as a recovery backup."
      : "The original was too large to keep as a backup."
  ]);
}

function profileIndexValue(profiles = state.profiles) {
  return profiles.map((profile) => ({
    id: profile.id,
    name: profile.name,
    ...unnamedMarker(profile),
    metadataBytes: profile.metadataBytes,
    assetRefs: [...profile.assetRefs]
  }));
}

function profileSummaryFromRecord(profile) {
  const assetRefs = new Set();
  if (isProfileAssetRef(profile.settings?.bgVal)) assetRefs.add(profile.settings.bgVal);
  for (const tile of profile.tiles || []) {
    if (isProfileAssetRef(tile.image)) assetRefs.add(tile.image);
  }
  return {
    id: profile.id,
    name: profile.name,
    ...unnamedMarker(profile),
    metadataBytes: utf8ByteLength(JSON.stringify(profile)),
    assetRefs: [...assetRefs]
  };
}

function profileSummariesMatch(left, right) {
  return left?.id === right?.id
    && left.name === right.name
    && left.unnamed === right.unnamed
    && left.metadataBytes === right.metadataBytes
    && left.assetRefs.length === right.assetRefs.length
    && left.assetRefs.every((ref, index) => ref === right.assetRefs[index]);
}

function profileSummariesWithRecords(profiles, currentSummaries = state.profiles) {
  const nextSummaries = [...currentSummaries];
  for (const profile of profiles) {
    const summary = profileSummaryFromRecord(profile);
    const index = nextSummaries.findIndex((entry) => entry.id === profile.id);
    if (index === -1) nextSummaries.push(summary);
    else nextSummaries[index] = summary;
  }
  return nextSummaries;
}

async function loadProfileRecord(profileId) {
  if (state.activeProfile?.id === profileId) return state.activeProfile;
  const rawProfile = await storageGet(profileRecordKey(profileId));
  if (!rawProfile) return null;
  return sanitizeProfileRecord(rawProfile, profileId);
}

function sanitizeProfileRecord(rawProfile, profileId, summaries = state.profiles) {
  const profileIndex = Math.max(0, summaries.findIndex((entry) => entry.id === profileId));
  const profile = sanitizeStoredProfile(
    rawProfile,
    new Set(),
    profileIndex,
    { remaining: MAX_TOTAL_UPLOADED_ASSET_BYTES }
  );
  if (!profile) return null;
  profile.id = profileId;
  return profile;
}

function profileStorageFingerprint(value) {
  return storageValueFingerprint(value);
}

function profileIndexFingerprint(index) {
  return profileStorageFingerprint(normalizeProfilesIndex(index).map(summary => ({
    ...summary, assetRefs: [...summary.assetRefs].sort()
  })));
}

function withProfileStorageLock(operation) {
  if (!globalThis.chrome?.storage?.local || !globalThis.navigator?.locks) return operation();
  return navigator.locks.request("lia-profile-store", operation);
}

function profileRecordMatchesCommitted(raw, profile, summaries = state.profiles) {
  if (!profile) return false;
  const sanitized = sanitizeProfileRecord(raw, profile.id, summaries);
  const baseline = sanitizeProfileRecord(profile, profile.id, summaries);
  if (!sanitized || !baseline) return false;
  return profileStorageFingerprint(sanitized) === profileStorageFingerprint(baseline);
}

async function persistProfileStorage(requestedItems, {
  baselineSummaries = null, baselineIndex = state.profileIndexBaseline, baselineProfiles = [],
  baselineRecords = new Map(), replaceAll = false, requiredAssetRefs = [], retainIf = () => true
} = {}) {
  if (!Array.isArray(requestedItems[PROFILES_INDEX_KEY])) {
    throw new Error("Profile storage writes require a profile index.");
  }
  // The locked section drops unchanged keys and adjusts the mirror, so it must
  // not alter the caller's object.
  const items = { ...requestedItems };
  if (!retainIf()) throw namedError("AbortError", "The prepared change was canceled.");
  if (state.profileStorageInitializing) {
    await storageSetItems(items);
    state.profileIndexBaseline = profileIndexFingerprint(items[PROFILES_INDEX_KEY]);
    return;
  }
  const expectedIndexFingerprint = baselineSummaries
    ? profileIndexFingerprint(baselineSummaries)
    : (baselineIndex || profileIndexFingerprint(state.profiles));
  const expectedIndex = baselineSummaries || state.profiles;
  const expectedActiveProfile = state.activeProfile;
  const explicitBaselines = new Map(baselineProfiles.map(profile => [profile.id, profile]));
  const expectedRecords = new Map(baselineRecords);
  const indexBaseline = profileIndexFingerprint(items[PROFILES_INDEX_KEY]);
  return withProfileStorageLock(async () => {
    if (!retainIf()) throw namedError("AbortError", "The prepared change was canceled.");
    if (state.profileStorageReady) {
      const recordKeys = Object.keys(items).filter(key => key.startsWith(PROFILE_RECORD_KEY_PREFIX));
      recordKeys.push(...[...expectedRecords.keys()].map(profileRecordKey));
      const hotRecord = items[HOT_PROFILE_RECORD_KEY];
      if (hotRecord) recordKeys.push(profileRecordKey(hotRecord.id));
      const stored = await storageGetItems([
        PROFILES_INDEX_KEY, ACTIVE_PROFILE_KEY, HOT_PROFILE_RECORD_KEY, ...new Set(recordKeys)
      ]);
      let conflict = profileIndexFingerprint(stored[PROFILES_INDEX_KEY])
        !== expectedIndexFingerprint;
      for (const key of recordKeys) {
        const id = key.slice(PROFILE_RECORD_KEY_PREFIX.length);
        const baseline = explicitBaselines.get(id)
          || (id === expectedActiveProfile?.id ? expectedActiveProfile : null)
          || (!Object.prototype.hasOwnProperty.call(items, key) && hotRecord?.id === id ? hotRecord : null);
        if (expectedIndex.some(summary => summary.id === id)) {
          const matches = expectedRecords.has(id)
            ? profileStorageFingerprint(stored[key]) === profileStorageFingerprint(expectedRecords.get(id))
            : Boolean(baseline && profileRecordMatchesCommitted(stored[key], baseline, expectedIndex));
          if (!matches) conflict = true;
        } else if (!replaceAll && stored[key] != null) {
          conflict = true;
        }
      }
      if (hotRecord && !items[profileRecordKey(hotRecord.id)]
          && !profileRecordMatchesCommitted(stored[profileRecordKey(hotRecord.id)], hotRecord, expectedIndex)) conflict = true;
      if (conflict) {
        // Do not await a refresh here: Notes flushing may need the save queue
        // currently occupied by this write. Retain drafts and refresh afterward.
        storageChangeProcessing = storageChangeProcessing
          .then(() => processExternalStorageChanges({ [PROFILES_INDEX_KEY]: { newValue: true } }))
          .catch(reportStorageChangeError);
        throw namedError("StorageConflictError", "Lia changed in another tab, so this was not saved. Try again.", "external-storage");
      }
      // A tab may still display the previous selection while another tab has
      // switched. Saving that profile must not replace the new selection's mirror.
      if (!Object.prototype.hasOwnProperty.call(items, ACTIVE_PROFILE_KEY)
          && hotRecord?.id !== stored[ACTIVE_PROFILE_KEY]) delete items[HOT_PROFILE_RECORD_KEY];
      // The mirror must follow the stored-active profile's record even when this
      // tab shows another profile (for example a rename from a lagging tab).
      const storedActiveId = Object.prototype.hasOwnProperty.call(items, ACTIVE_PROFILE_KEY)
        ? items[ACTIVE_PROFILE_KEY] : stored[ACTIVE_PROFILE_KEY];
      const activeRecord = typeof storedActiveId === "string"
        ? items[profileRecordKey(storedActiveId)] : null;
      if (activeRecord && !Object.prototype.hasOwnProperty.call(items, HOT_PROFILE_RECORD_KEY)) {
        items[HOT_PROFILE_RECORD_KEY] = activeRecord;
      }
      // Chrome emits no change event for an unchanged value, so an identical
      // write would leave an expectation that could swallow a later external
      // change back to this value. Storage already holds these values.
      for (const key of [PROFILES_INDEX_KEY, ACTIVE_PROFILE_KEY, HOT_PROFILE_RECORD_KEY, ...recordKeys]) {
        if (Object.prototype.hasOwnProperty.call(items, key)
            && stored[key] !== undefined
            && profileStorageFingerprint(stored[key]) === profileStorageFingerprint(items[key])) {
          delete items[key];
        }
      }
    }
    // Asset cleanup holds this lock, so an uploaded icon found here cannot be
    // removed before the record that references it is written. The durable
    // record is the authority, not its Cache Storage copy.
    if (requiredAssetRefs.length) {
      const missingAssetRefs = await missingProfileAssetRefs(requiredAssetRefs);
      if (missingAssetRefs.length) {
        throw Object.assign(namedError("MissingAssetError", "An uploaded icon no longer exists."), { refs: missingAssetRefs });
      }
    }
    if (!retainIf()) throw namedError("AbortError", "The prepared change was canceled.");
    if (Object.keys(items).length) await storageSetItems(items);
    state.profileIndexBaseline = indexBaseline;
  });
}

async function loadAllProfileRecords() {
  const summaries = state.profiles;
  const recordKeys = summaries
    .filter((summary) => !(summary.id === state.activeProfileId && state.activeProfile))
    .map((summary) => profileRecordKey(summary.id));
  const stored = recordKeys.length
    ? await storageGetItems(recordKeys)
    : {};
  const profiles = [];
  for (const summary of summaries) {
    if (summary.id === state.activeProfileId && state.activeProfile) {
      profiles.push(state.activeProfile);
      continue;
    }
    const rawProfile = stored[profileRecordKey(summary.id)];
    if (!rawProfile) continue;
    const profile = sanitizeProfileRecord(rawProfile, summary.id);
    if (profile) profiles.push(profile);
  }
  return profiles;
}

function assertProfileHasNoInlineAssets(profile) {
  if (profile.settings?.bgType === "upload" && profile.settings.bgVal?.startsWith("data:")) {
    throw new Error("Uploaded backgrounds must be stored outside profile metadata.");
  }
  if (profile.tiles?.some((tile) => tile.image?.startsWith("data:"))) {
    throw new Error("Uploaded icons must be stored outside profile metadata.");
  }
}

async function saveProfileRecord(profile, options) {
  return saveProfileRecords([profile], options);
}

async function saveProfileRecords(profiles, {
  includeActiveProfile = false,
  activeProfileId = state.activeProfileId,
  summaries = state.profiles,
  hotProfileRecord = null,
  baselineSummaries = null,
  baselineIndex = state.profileIndexBaseline,
  baselineProfiles = [],
  baselineRecords = new Map(),
  restoredAssets = [],
  requiredAssetRefs = [],
  retainIf = () => true
} = {}) {
  const nextSummaries = profileSummariesWithRecords(profiles, summaries);
  const items = {};
  for (const restoredAsset of restoredAssets) {
    if (!profiles.some(profile => profile.tiles.some(tile => tile.image === restoredAsset.ref))) continue;
    if (!isProfileAssetRef(restoredAsset.ref)
        || profileAssetByteSize(restoredAsset.ref) > MAX_STORED_ASSET_ICON_READ_BYTES
        || !isSafeTileImageDataUrl(restoredAsset.dataUrl)
        || !profileAssetBlobMatchesRef(dataUrlToBlob(restoredAsset.dataUrl), restoredAsset.ref)) {
      throw new Error("The retained uploaded icon is invalid.");
    }
    // Restore the existing ID with its profile in one write. Another tab may
    // have reclaimed the original while this page still offered Undo.
    items[profileAssetStorageKey(profileAssetId(restoredAsset.ref))] = restoredAsset.dataUrl;
  }
  for (const profile of profiles) {
    assertProfileHasNoInlineAssets(profile);
    items[profileRecordKey(profile.id)] = profile;
  }
  assertProfileSummariesWithinStorageLimit(nextSummaries);
  items[PROFILES_INDEX_KEY] = profileIndexValue(nextSummaries);
  if (includeActiveProfile) {
    items[ACTIVE_PROFILE_KEY] = activeProfileId;
  }
  const activeRecord = hotProfileRecord || profiles.find((p) => p.id === activeProfileId);
  if (activeRecord) {
    if (activeRecord.id !== activeProfileId) {
      throw new Error("The hot profile record must match the active profile ID.");
    }
    assertProfileHasNoInlineAssets(activeRecord);
    items[HOT_PROFILE_RECORD_KEY] = activeRecord;
  }
  await persistThenCommit(
    { items, summaries: nextSummaries },
    (candidate) => persistProfileStorage(candidate.items, {
      baselineSummaries, baselineIndex, baselineProfiles, baselineRecords, requiredAssetRefs, retainIf
    }),
    (candidate) => {
      state.profiles = candidate.summaries;
    }
  );
  return nextSummaries;
}

async function saveProfilesIndex({
  includeActiveProfile = false,
  activeProfileId = state.activeProfileId,
  summaries = state.profiles,
  hotProfileRecord = null
} = {}) {
  assertProfileSummariesWithinStorageLimit(summaries);
  const items = { [PROFILES_INDEX_KEY]: profileIndexValue(summaries) };
  if (includeActiveProfile) {
    items[ACTIVE_PROFILE_KEY] = activeProfileId;
    const activeRecord = hotProfileRecord
      || (state.activeProfile?.id === activeProfileId ? state.activeProfile : null);
    if (activeRecord) {
      if (activeRecord.id !== activeProfileId) {
        throw new Error("The hot profile record must match the active profile ID.");
      }
      assertProfileHasNoInlineAssets(activeRecord);
      items[HOT_PROFILE_RECORD_KEY] = activeRecord;
    }
  }
  await persistThenCommit(
    { items, summaries },
    (candidate) => persistProfileStorage(candidate.items),
    (candidate) => {
      state.profiles = candidate.summaries;
    }
  );
  return summaries;
}

async function saveAllProfileRecords(profiles, {
  activeProfileId = state.activeProfileId,
  baselineRecords = new Map(),
  additionalItems = {}
} = {}) {
  assertProfilesWithinStorageLimit(profiles);
  const summaries = profiles.map(profileSummaryFromRecord);
  const items = {
    ...additionalItems,
    [PROFILES_INDEX_KEY]: profileIndexValue(summaries),
    [ACTIVE_PROFILE_KEY]: activeProfileId
  };
  const activeRecord = profiles.find((p) => p.id === activeProfileId);
  if (activeRecord) items[HOT_PROFILE_RECORD_KEY] = activeRecord;
  for (const profile of profiles) {
    assertProfileHasNoInlineAssets(profile);
    items[profileRecordKey(profile.id)] = profile;
  }
  await persistThenCommit(
    { items, summaries },
    (candidate) => persistProfileStorage(candidate.items, { replaceAll: true, baselineRecords }),
    (candidate) => {
      state.profiles = candidate.summaries;
    }
  );
  return summaries;
}

function assertActiveProfileWithinStorageLimit(updates) {
  if (!state.activeProfile) return;
  const updated = { ...state.activeProfile, ...updates };
  const summaries = state.profiles.map((summary) => summary.id === state.activeProfileId
    ? profileSummaryFromRecord(updated)
    : summary);
  assertProfileSummariesWithinStorageLimit(summaries);
}

function assertProfileSummariesWithinStorageLimit(summaries) {
  const metadataBytes = summaries.reduce((total, summary) => total + summary.metadataBytes, 0);
  if (metadataBytes > MAX_PROFILES_STORAGE_BYTES) {
    const error = new Error(
      `This change exceeds Lia's ${formatByteLimit(MAX_PROFILES_STORAGE_BYTES)} profile storage limit. Remove shortcuts or shorten Notes, then try again.`
    );
    error.name = "DataLimitError";
    throw error;
  }
  const assetRefs = new Set(summaries.flatMap((summary) => summary.assetRefs));
  const assetBytes = [...assetRefs].reduce((total, ref) => (
    total + profileAssetByteSize(ref)
  ), 0);
  if (assetBytes <= MAX_TOTAL_UPLOADED_ASSET_BYTES) return;
  const error = new Error(
    `This change exceeds Lia's ${formatByteLimit(MAX_TOTAL_UPLOADED_ASSET_BYTES)} limit for uploaded images. Remove uploaded backgrounds or icons and try again.`
  );
  error.name = "DataLimitError";
  throw error;
}

function assertProfilesWithinStorageLimit(profiles) {
  assertEmbeddedImagesWithinStorageLimit(profiles);
  const bytes = profileMetadataStorageBytes(profiles);
  if (bytes <= MAX_PROFILES_STORAGE_BYTES) return;
  const error = new Error(
    `This change exceeds Lia's ${formatByteLimit(MAX_PROFILES_STORAGE_BYTES)} profile storage limit. Remove shortcuts or shorten Notes, then try again.`
  );
  error.name = "DataLimitError";
  throw error;
}

function assertEmbeddedImagesWithinStorageLimit(profiles) {
  let totalBytes = 0;
  const countedAssets = new Set();
  for (const profile of profiles) {
    const background = profile?.settings?.bgVal;
    if (profile?.settings?.bgType === "upload" && background?.startsWith("data:")
        && !countedAssets.has(background)) {
      countedAssets.add(background);
      totalBytes += Math.max(0, dataUrlDecodedByteSize(background));
    } else if (profile?.settings?.bgType === "upload" && isProfileAssetRef(background)
        && !countedAssets.has(background)) {
      countedAssets.add(background);
      totalBytes += profileAssetByteSize(background);
    }
    for (const tile of Array.isArray(profile?.tiles) ? profile.tiles : []) {
      if (typeof tile.image === "string" && tile.image.startsWith("data:")
          && !countedAssets.has(tile.image)) {
        countedAssets.add(tile.image);
        totalBytes += Math.max(0, dataUrlDecodedByteSize(tile.image));
      } else if (isProfileAssetRef(tile.image) && !countedAssets.has(tile.image)) {
        countedAssets.add(tile.image);
        totalBytes += profileAssetByteSize(tile.image);
      }
    }
    if (totalBytes > MAX_TOTAL_UPLOADED_ASSET_BYTES) break;
  }
  if (totalBytes <= MAX_TOTAL_UPLOADED_ASSET_BYTES) return;
  const error = new Error(
    `This change exceeds Lia's ${formatByteLimit(MAX_TOTAL_UPLOADED_ASSET_BYTES)} limit for uploaded images. Remove uploaded backgrounds or icons and try again.`
  );
  error.name = "DataLimitError";
  throw error;
}

function profilesStorageBytes(profiles) {
  return utf8ByteLength(JSON.stringify(profiles));
}

function utf8ByteLength(string) {
  let bytes = 0;
  for (let index = 0; index < string.length; index += 1) {
    const code = string.charCodeAt(index);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdfff) {
      bytes += 4;
      index += 1;
    } else bytes += 3;
  }
  return bytes;
}

function profileMetadataStorageBytes(profiles) {
  const metadataOnly = profiles.map((profile) => ({
    ...profile,
    settings: profile?.settings?.bgVal?.startsWith("data:")
      ? { ...profile.settings, bgVal: "" }
      : profile.settings,
    tiles: Array.isArray(profile?.tiles)
      ? profile.tiles.map((tile) => (
          tile.image?.startsWith("data:") ? { ...tile, image: "" } : tile
        ))
      : profile?.tiles
  }));
  return utf8ByteLength(JSON.stringify(metadataOnly));
}

function formatByteLimit(bytes) {
  return `${Math.round(bytes / 1_000_000)} MB`;
}

/** Create the first profile when no valid profile storage exists. */
async function ensureDefaultProfile() {
  if (state.profiles.length > 0) return;

  const existingSettings = createDefaultSettings();
  const existingTiles = [];

  const defaultProfile = {
    id: crypto.randomUUID(),
    name: "Default",
    tiles: existingTiles,
    settings: existingSettings,
    searchWidget: createDefaultSearchWidget(existingSettings),
    notesWidget: createDefaultNotesWidget(existingSettings)
  };

  await saveAllProfileRecords([defaultProfile], { activeProfileId: defaultProfile.id });
  state.activeProfileId = defaultProfile.id;
  state.activeProfile = defaultProfile;
  state.tiles = normalizeTilePositions(existingTiles);
  state.settings = { ...existingSettings };
  state.searchWidget = { ...defaultProfile.searchWidget };
  state.notesWidget = { ...defaultProfile.notesWidget };
  state.notesDraft = defaultProfile.notesWidget.text;
  renderProfilesMenu();
}

function updateProfilesVisibility() {
  profilesContainer.classList.remove("is-loading");
  // Commit the saved auto-hide position while transitions are disabled. Without
  // this read, Chromium can coalesce both class changes and animate the bar from
  // its visible default position when a new tab first becomes ready.
  if (controlBar.classList.contains("is-loading")) {
    controlBar.getBoundingClientRect();
  }
  controlBar.classList.remove("is-loading");
  markStartupOnce("lia:atomic-view-committed");
  profilesContainer.hidden = !state.profilesEnabled;
  updateProfileSwitcher();
  if (!state.profilesEnabled) {
    closeProfilesMenu();
  }
}

function updateProfileSwitcher() {
  const activeProfile = state.profiles.find((profile) => profile.id === state.activeProfileId);
  const activeName = activeProfile ? profileDisplayName(activeProfile) : "";
  profilesButton.setAttribute("aria-label", `Profiles${activeName ? `: ${activeName}` : ""}`);
  profilesButton.title = "Profiles";
  // With profiles on, the settings panel names the profile its settings change.
  const namedProfile = state.profilesEnabled ? activeName : "";
  profileSettingsName.textContent = namedProfile || "Profile";
  profileSettingsName.title = namedProfile;
  profileSettingsTitle.setAttribute("aria-label", `${namedProfile || "Profile"} settings`);
  syncCopyToControls();
  refreshOpenProfileNames();
}

// An unnamed profile's number follows the list. When another tab changes the
// list, an open delete dialog or Copy to menu would otherwise keep a number
// that now belongs to a different profile.
function refreshOpenProfileNames() {
  for (const profile of state.profiles) {
    if (profileDeleteDialog.open && profileDeleteDialog.dataset.profileId === profile.id) {
      profileDeleteName.textContent = profileDisplayName(profile);
    }
    const option = [...copyToMenu.children].find((item) => item.dataset.profileId === profile.id);
    if (option) labelCopyToOption(option, profile);
  }
}

function toggleProfilesMenu() {
  const willOpen = profilesMenu.hidden;
  if (willOpen) {
    closeSettingsMenu(); // Only one dropdown open at a time
    closeWidgetsMenu();
    profilesMenu.hidden = false;
    renderProfilesMenu();
    positionControlFlyout(profilesMenu);
  } else {
    abandonProfileDrag();
    profilesMenu.hidden = true;
  }
  profilesButton.setAttribute("aria-expanded", String(willOpen));
}

function toggleWidgetsMenu() {
  const willOpen = widgetsMenu.hidden;
  if (willOpen) {
    closeProfilesMenu();
    closeSettingsMenu();
    widgetsMenu.hidden = false;
    positionControlFlyout(widgetsMenu);
  } else {
    closeWidgetsMenu();
  }
  widgetsButton.setAttribute("aria-expanded", String(willOpen));
  applyControlBarAutoHide();
}

function closeWidgetsMenu({ restoreFocus = false } = {}) {
  if (widgetsMenu.hidden) return;
  widgetsMenu.hidden = true;
  showWidgetUnavailable();
  widgetsButton.setAttribute("aria-expanded", "false");
  if (restoreFocus) widgetsButton.focus({ preventScroll: true });
  scheduleControlBarHide();
}

function closeProfilesMenu({ restoreFocus = false } = {}) {
  abandonProfileDrag();
  profilesMenu.hidden = true;
  profilesButton.setAttribute("aria-expanded", "false");
  if (restoreFocus) profilesButton.focus({ preventScroll: true });
  scheduleControlBarHide();
}

function handleProfilesListClick(event) {
  const actionBtn = event.target.closest("[data-profile-action]");
  if (actionBtn) {
    const row = actionBtn.closest(".profile-row");
    if (!row) return;
    const profileId = row.dataset.profileId;
    const profile = state.profiles.find((p) => p.id === profileId);
    if (!profile) return;
    const action = actionBtn.dataset.profileAction;
    if (action === "rename") {
      startInlineRename(row, profile);
    } else if (action === "duplicate") {
      void handleDuplicateProfile(profileId).catch(reportStorageChangeError);
    } else if (action === "delete") {
      openProfileDeleteDialog(profileId, event, actionBtn);
    }
    event.stopPropagation();
    return;
  }

  // Row-level click outside the actions region and the inline rename input
  // switches to that profile. The name <button> is inside the row but not inside
  // .profile-row-actions, so it is covered by this delegated handler.
  const row = event.target.closest(".profile-row");
  if (!row) return;
  if (event.target.closest(".profile-row-actions")) return;
  if (event.target.closest(".profile-rename-field")) return;
  const profileId = row.dataset.profileId;
  if (profileId) void switchProfile(profileId).catch(reportStorageChangeError);
}

// A press on a row's handle. The row lifts once the pointer moves, then follows
// it while the other rows slide to show the order a release would save.
function handleProfilesListPointerDown(event) {
  const handle = event.target.closest(".profile-drag-handle");
  if (!handle || event.button !== 0 || !event.isPrimary || state.profileDragging) return;
  const drag = startProfileDrag(handle, {
    pointerId: event.pointerId,
    canHover: event.pointerType !== "touch",
    startX: event.clientX,
    startY: event.clientY,
    clientX: event.clientX,
    clientY: event.clientY
  });
  drag.grabOffset = event.clientY - profilesList.getBoundingClientRect().top - drag.slots[drag.from].top;
  try {
    handle.setPointerCapture(event.pointerId);
  } catch {
    // A pointer that already went away ends the drag on its own events.
  }
  const { signal } = drag.listeners;
  const forThisPointer = (listener) => (pointerEvent) => {
    if (pointerEvent.pointerId === drag.pointerId) listener(pointerEvent);
  };
  document.addEventListener("pointermove", forThisPointer(handleProfileDragMove), { signal });
  document.addEventListener("pointerup", forThisPointer(() => releaseProfileDrag()), { signal });
  document.addEventListener("pointercancel", forThisPointer(cancelProfileDrag), { signal });
  profilesMenu.addEventListener("scroll", () => { if (drag.lifted) updateProfileDrag(); }, { signal });
}

// Holds a row for a pointer or for the keyboard.
function startProfileDrag(handle, input) {
  const row = handle.closest(".profile-row");
  const rows = [...profilesList.children];
  const listTop = profilesList.getBoundingClientRect().top;
  // Where each row sits in the list before anything moves. Positions are
  // relative to the list, so scrolling the menu does not change them.
  const slots = rows.map((item) => {
    const { top, height } = item.getBoundingClientRect();
    return { top: top - listTop, height };
  });
  const from = rows.indexOf(row);
  const listeners = new AbortController();
  const drag = {
    handle,
    row,
    rows,
    slots,
    from,
    to: from,
    ...input,
    lifted: false,
    away: false,
    returnTimer: 0,
    settling: false,
    renderPending: false,
    listeners
  };
  state.profileDragging = drag;
  const { signal } = listeners;
  // A hidden or unfocused window may never hear the release, so the drag ends.
  addEventListener("blur", cancelProfileDrag, { signal });
  document.addEventListener("visibilitychange", cancelProfileDrag, { signal });
  // A click during a drag comes from the keyboard. It only ends the drag: the
  // control it landed on could switch profiles or open a dialog.
  document.addEventListener("click", (clickEvent) => {
    if (drag.lifted) {
      clickEvent.preventDefault();
      clickEvent.stopImmediatePropagation();
    }
    cancelProfileDrag();
  }, { signal, capture: true });
  return drag;
}

function handleProfileDragMove(event) {
  const drag = state.profileDragging;
  drag.clientX = event.clientX;
  drag.clientY = event.clientY;
  if (!drag.lifted) {
    if (pointerTravel(drag.startX, drag.startY, event) < 3) return;
    liftProfileRow(drag);
  }
  updateProfileDrag();
}

function liftProfileRow(drag) {
  drag.lifted = true;
  profilesList.classList.add("is-reordering");
  drag.row.classList.add("is-lifted");
}

function updateProfileDrag() {
  const drag = state.profileDragging;
  const { slots, from } = drag;
  const menu = profilesMenu.getBoundingClientRect();
  const away = drag.clientX < menu.left - PROFILE_DRAG_AWAY_DISTANCE
    || drag.clientX > menu.right + PROFILE_DRAG_AWAY_DISTANCE
    || drag.clientY < menu.top - PROFILE_DRAG_AWAY_DISTANCE
    || drag.clientY > menu.bottom + PROFILE_DRAG_AWAY_DISTANCE;
  if (away !== drag.away) {
    // The row glides home and back to the pointer instead of jumping.
    drag.away = away;
    clearTimeout(drag.returnTimer);
    drag.row.classList.add("is-returning");
    if (!away) {
      drag.returnTimer = setTimeout(() => drag.row.classList.remove("is-returning"), PROFILE_DRAG_SETTLE_MS);
    }
  }
  if (away) {
    drag.to = from;
    placeProfileRows(drag, from);
    return;
  }
  const last = slots.at(-1);
  const pointerTop = drag.clientY - drag.grabOffset - profilesList.getBoundingClientRect().top;
  const top = Math.min(Math.max(pointerTop, slots[0].top), last.top + last.height - slots[from].height);
  drag.to = profileDropIndex(slots, from, top);
  placeProfileRows(drag, drag.to, top);

  // In a window too short for the whole menu, a row held past its edge scrolls
  // it. The scroll event runs this again, so it continues until the row fits
  // inside the menu's padding, where its shadow is not cut off.
  const row = drag.row.getBoundingClientRect();
  const inset = parseFloat(getComputedStyle(profilesMenu).paddingTop);
  const overflow = Math.max(0, row.bottom + inset - menu.bottom) || Math.min(0, row.top - inset - menu.top);
  if (overflow) profilesMenu.scrollTop += Math.sign(overflow) * Math.min(Math.ceil(Math.abs(overflow)), 10);
}

// The place in the list a row held at `top` would take: another row gives way
// once the held row's leading edge passes its middle.
function profileDropIndex(slots, from, top) {
  const bottom = top + slots[from].height;
  let index = from;
  slots.forEach((slot, other) => {
    const middle = slot.top + slot.height / 2;
    if (other > from && bottom > middle) index = Math.max(index, other);
    if (other < from && top < middle) index = Math.min(index, other);
  });
  return index;
}

// The same for the held row's handle. Rows only move vertically, so the handle
// keeps its left and right edges and its place within the row.
function pointerOverProfileHandle(drag, index) {
  const handle = drag.handle.getBoundingClientRect();
  const top = profilesList.getBoundingClientRect().top + restingProfileRowTop(drag, index)
    + handle.top - drag.row.getBoundingClientRect().top;
  return drag.clientX >= handle.left && drag.clientX < handle.right
    && drag.clientY >= top && drag.clientY < top + handle.height;
}

function restingProfileRowTop({ slots, from }, to) {
  return to > from ? slots[to].top + slots[to].height - slots[from].height : slots[to].top;
}

// Shows the order with the held row moved to `to`, with that row at `top`, or
// resting in its new place when no `top` is given.
function placeProfileRows(drag, to, top = restingProfileRowTop(drag, to)) {
  const { rows, slots, from } = drag;
  const held = slots[from];
  const step = held.height + (slots.length > 1 ? slots[1].top - slots[0].top - slots[0].height : 0);
  rows.forEach((row, index) => {
    let offset = 0;
    if (index === from) offset = top - held.top;
    else if (index > from && index <= to) offset = -step;
    else if (index < from && index >= to) offset = step;
    row.style.translate = `0 ${offset}px`;
  });
}

// Ends the held state: the row settles into `to` while the new order saves.
// The menu re-renders only after both, so the slide is never cut short. A
// failed save slides every row back.
async function releaseProfileDrag(to = state.profileDragging.to) {
  const drag = state.profileDragging;
  stopProfileDragInput(drag);
  if (!drag.lifted) {
    state.profileDragging = null;
    return;
  }
  drag.settling = true;
  drag.row.classList.remove("is-lifted", "is-returning");
  drag.row.classList.add("is-settling");
  profilesList.classList.add("is-settling");
  // The list ignores the pointer until the rows are replaced, so the row takes
  // its hover fill here, and the menu behind it the handle's cursor. Otherwise
  // the fill would fade to none and back, and the arrow would show in between.
  let restingIndex = to;
  const updateHover = (event) => {
    if (event) {
      drag.clientX = event.clientX;
      drag.clientY = event.clientY;
    }
    const hovered = drag.canHover && pointerOverProfileSlot(drag, restingIndex);
    drag.row.classList.toggle("is-hovered", hovered);
    profilesMenu.classList.toggle("is-over-handle", hovered && pointerOverProfileHandle(drag, restingIndex));
  };
  const hoverTracking = new AbortController();
  document.addEventListener("pointermove", updateHover, { signal: hoverTracking.signal });
  const settle = (index) => {
    restingIndex = index;
    updateHover();
    placeProfileRows(drag, index);
    return new Promise((resolve) => {
      setTimeout(resolve, reducedMotionQuery?.matches ? 0 : PROFILE_DRAG_SETTLE_MS);
    });
  };
  let settled = settle(to);
  if (to !== drag.from) {
    try {
      await reorderProfiles(drag.row.dataset.profileId, drag.rows[to].dataset.profileId);
    } catch (error) {
      reportStorageChangeError(error);
      settled = settle(drag.from);
    }
  }
  await settled;
  hoverTracking.abort();
  // Closing the menu ended this drag, and opening it again rendered new rows.
  if (state.profileDragging !== drag) return;
  const hovered = drag.row.classList.contains("is-hovered");
  state.profileDragging = null;
  clearProfileDragStyles(drag);
  if (drag.renderPending) renderProfilesMenu();
  const row = [...profilesList.children].find((item) => item.dataset.profileId === drag.row.dataset.profileId);
  if (row && hovered) {
    // The browser notices a row under a still pointer only a moment later. By
    // the pointer's next move, its own hover state is right.
    row.classList.add("is-hovered");
    // The render already laid the new row out, so the fill would fade in.
    for (const animation of row.getAnimations()) animation.finish();
    document.addEventListener("pointermove", () => row.classList.remove("is-hovered"), { once: true });
  }
}

// Whether the pointer is over the place the held row rests in at `index`.
function pointerOverProfileSlot(drag, index) {
  const list = profilesList.getBoundingClientRect();
  const top = list.top + restingProfileRowTop(drag, index);
  return drag.clientX >= list.left && drag.clientX < list.right
    && drag.clientY >= top && drag.clientY < top + drag.slots[drag.from].height;
}

function profileRowHeld() {
  return Boolean(state.profileDragging?.lifted && !state.profileDragging.settling);
}

function cancelProfileDrag() {
  const drag = state.profileDragging;
  if (!drag || drag.settling) return;
  // The pointer may still be down. Its release must not click what is under it.
  if (drag.lifted && !drag.keyboard) suppressCancelledDragClick(drag.pointerId);
  if (drag.keyboard) gridKeyStatus.textContent = "Move canceled.";
  void releaseProfileDrag(drag.from);
}

// Ends a drag at once, without a slide, when its rows are about to go away. A
// save already started carries on.
function abandonProfileDrag() {
  const drag = state.profileDragging;
  if (!drag) return;
  if (profileRowHeld()) {
    if (drag.keyboard) gridKeyStatus.textContent = "Move canceled.";
    else suppressCancelledDragClick(drag.pointerId);
  }
  stopProfileDragInput(drag);
  state.profileDragging = null;
  clearProfileDragStyles(drag);
}

function stopProfileDragInput(drag) {
  drag.listeners.abort();
  clearTimeout(drag.returnTimer);
  if (!drag.keyboard && drag.handle.hasPointerCapture(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId);
}

function clearProfileDragStyles(drag) {
  profilesList.classList.remove("is-reordering", "is-settling");
  profilesMenu.classList.remove("is-over-handle");
  drag.row.classList.remove("is-lifted", "is-returning", "is-settling", "is-hovered");
  for (const row of drag.rows) row.style.translate = "";
}

function renderProfilesMenu() {
  updateProfileSwitcher();
  if (profilesMenu.hidden) return;
  if (state.profileDragging?.settling) {
    state.profileDragging.renderPending = true;
    return;
  }
  // The list changed under a held row, such as from another tab.
  abandonProfileDrag();
  const focusedHandle = document.activeElement?.closest(".profile-drag-handle");
  const focusedProfileId = focusedHandle?.closest(".profile-row").dataset.profileId;
  const atLimit = state.profiles.length >= MAX_PROFILES;
  const fragment = document.createDocumentFragment();
  // Option/Alt + 1–5 picks a profile by its place in this list. With one
  // profile there is nothing to switch to.
  const announceKeys = state.profiles.length > 1;

  for (const [index, profile] of state.profiles.entries()) {
    const isActive = profile.id === state.activeProfileId;
    const name = profileDisplayName(profile);
    const row = document.createElement("div");
    row.className = "profile-row" + (isActive ? " active" : "");
    row.dataset.profileId = profile.id;

    // Name button (keyboard accessibility + explicit affordance).
    // Row-level clicks outside .profile-row-actions switch the profile via the
    // delegated handler on profilesList, so the name button needs no listener.
    const nameBtn = document.createElement("button");
    nameBtn.className = "profile-row-name";
    nameBtn.type = "button";
    nameBtn.textContent = name;
    nameBtn.title = name;
    if (isActive) nameBtn.setAttribute("aria-current", "true");

    if (announceKeys) nameBtn.setAttribute("aria-keyshortcuts", `Alt+${index + 1}`);

    // Action buttons
    const actions = document.createElement("div");
    actions.className = "profile-row-actions";

    // Rename button
    const renameBtn = document.createElement("button");
    renameBtn.className = "profile-icon-btn";
    renameBtn.type = "button";
    renameBtn.dataset.profileAction = "rename";
    renameBtn.title = "Rename";
    renameBtn.setAttribute("aria-label", `Rename ${name}`);
    renameBtn.innerHTML = `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.828 2.828 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>`;

    actions.append(renameBtn);

    // Duplicate button (only when below the profile limit)
    if (!atLimit) {
      const dupBtn = document.createElement("button");
      dupBtn.className = "profile-icon-btn";
      dupBtn.type = "button";
      dupBtn.dataset.profileAction = "duplicate";
      dupBtn.title = "Duplicate";
      dupBtn.setAttribute("aria-label", `Duplicate ${name}`);
      dupBtn.innerHTML = `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`;
      actions.append(dupBtn);
    }

    // Delete button (only if more than 1 profile)
    if (state.profiles.length > 1) {
      const deleteBtn = document.createElement("button");
      deleteBtn.className = "profile-icon-btn danger";
      deleteBtn.type = "button";
      deleteBtn.dataset.profileAction = "delete";
      deleteBtn.title = "Delete";
      deleteBtn.setAttribute("aria-label", `Delete ${name}`);
      deleteBtn.innerHTML = `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>`;
      actions.append(deleteBtn);

      const dragHandle = document.createElement("button");
      dragHandle.className = "profile-drag-handle";
      dragHandle.type = "button";
      dragHandle.setAttribute("aria-label", `Drag ${name} to reorder profiles`);
      dragHandle.title = "Drag to reorder";
      dragHandle.setAttribute("aria-keyshortcuts", "Shift+ArrowUp Shift+ArrowDown");
      dragHandle.innerHTML = `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="5" r="1.5"/><circle cx="15" cy="5" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="15" cy="19" r="1.5"/></svg>`;
      actions.append(dragHandle);
    }

    row.append(nameBtn, actions);
    fragment.append(row);
  }

  // Batch: clear + insert in one reflow instead of appendChild per row
  profilesList.innerHTML = "";
  profilesList.append(fragment);
  // The new rows replace a focused handle, so its profile's new one takes over.
  if (focusedHandle) {
    const row = [...profilesList.children].find((item) => item.dataset.profileId === focusedProfileId);
    (row || profilesList).querySelector(".profile-drag-handle")?.focus({ preventScroll: true });
  }

  // Update add button
  addProfileButton.disabled = atLimit;
  addProfileButton.title = atLimit ? `Maximum of ${MAX_PROFILES} profiles reached` : "";

  // Show/hide limit note
  let limitNote = profilesMenu.querySelector(".profiles-limit-note");
  if (atLimit) {
    if (!limitNote) {
      limitNote = document.createElement("p");
      limitNote.className = "profiles-limit-note";
      limitNote.innerHTML = `<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4"/><path d="M12 17h.01"/><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/></svg><span>${MAX_PROFILES}/${MAX_PROFILES} profiles</span>`;
      profilesMenu.insertBefore(limitNote, addProfileButton);
    }
  } else if (limitNote) {
    limitNote.remove();
  }
  positionControlFlyout(profilesMenu);
}

async function reorderProfiles(draggedProfileId, targetProfileId) {
  return enqueueProfileIndexMutation(async () => {
    const fromIndex = state.profiles.findIndex((profile) => profile.id === draggedProfileId);
    const targetIndex = state.profiles.findIndex((profile) => profile.id === targetProfileId);
    if (fromIndex === -1 || targetIndex === -1 || fromIndex === targetIndex) return;

    const nextProfiles = [...state.profiles];
    const [draggedProfile] = nextProfiles.splice(fromIndex, 1);
    nextProfiles.splice(targetIndex, 0, draggedProfile);
    await saveProfilesIndex({ summaries: nextProfiles });
    renderProfilesMenu();
  });
}

function enqueueProfileIndexMutation(mutation) {
  const generation = state.profileStoreGeneration;
  const operation = Promise.all([activeProfileSaveOperation, profileSwitchStorageOperation])
    .then(() => state.profileStoreGeneration === generation ? mutation() : undefined);
  profileSwitchStorageOperation = operation.catch((error) => {
    console.warn("Profile index serialization failed:", error);
  });
  return operation;
}

function startInlineRename(row, profile) {
  // Replace the name button with an input
  const existingInput = row.querySelector(".profile-rename-input");
  if (existingInput) return; // Already editing

  const nameBtn = row.querySelector(".profile-row-name");
  const input = document.createElement("input");
  input.className = "profile-rename-input";
  input.type = "text";
  if (profile.unnamed) input.placeholder = profileDisplayName(profile);
  else input.value = profile.name;
  input.maxLength = 32;
  input.setAttribute("aria-label", "Profile name");
  const field = document.createElement("span");
  field.className = "text-field profile-rename-field";
  field.append(input);

  // Replace name button actions with save/cancel
  const actions = row.querySelector(".profile-row-actions");
  actions.innerHTML = "";

  const saveBtn = document.createElement("button");
  saveBtn.className = "profile-icon-btn";
  saveBtn.type = "button";
  saveBtn.title = "Save";
  saveBtn.setAttribute("aria-label", "Save name");
  saveBtn.innerHTML = `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`;

  const cancelBtn = document.createElement("button");
  cancelBtn.className = "profile-icon-btn";
  cancelBtn.type = "button";
  cancelBtn.title = "Cancel";
  cancelBtn.setAttribute("aria-label", "Cancel rename");
  cancelBtn.innerHTML = `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6 6 18"/></svg>`;

  const commitRename = async () => {
    const newName = input.value.trim();
    if (newName && (profile.unnamed || newName !== profile.name)) {
      await renameProfile(profile.id, newName);
    } else {
      renderProfilesMenu();
    }
  };

  const cancelRename = () => renderProfilesMenu();

  // Re-rendering removes the focused input. Keyboard users land on the row's
  // rename button, or on the first menu control if the profile is gone.
  const restoreFocusAfterRename = () => {
    if (input.isConnected) return; // The save failed and the input is still editable.
    const rows = Array.from(profilesList.querySelectorAll(".profile-row"));
    const renameButton = rows.find((item) => item.dataset.profileId === profile.id)
      ?.querySelector('[data-profile-action="rename"]');
    (renameButton || profilesList.querySelector("button") || addProfileButton)
      .focus({ preventScroll: true });
  };

  saveBtn.addEventListener("click", (e) => { e.stopPropagation(); commitRename(); });
  cancelBtn.addEventListener("click", (e) => { e.stopPropagation(); cancelRename(); });
  input.addEventListener("keydown", (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.repeat) return;
      void commitRename()
        .catch(reportStorageChangeError)
        .finally(restoreFocusAfterRename);
    } else if (e.key === "Escape") {
      // Cancel only the rename. The document handler would close the menu.
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      cancelRename();
      restoreFocusAfterRename();
    }
  });

  actions.append(saveBtn, cancelBtn);
  nameBtn.replaceWith(field);
  positionControlFlyout(profilesMenu);
  input.focus();
  input.select();
}

/**
 * Re-selecting the visible profile cancels any pending switch. A cancelled
 * switch may already have stored its destination as active (between its write
 * and its commit frame), so the stored selection is restored through the same
 * serialized save path when it no longer names this profile.
 */
async function reselectActiveProfile(profileId) {
  if (!pendingProfileSwitches.size) return true;
  for (const pendingSwitch of pendingProfileSwitches) pendingSwitch.cancelled = true;
  pendingProfileSwitches.clear();
  profileSwitchRequestId += 1;
  clearStagedIconView();
  return enqueueActiveProfileSave(async () => {
    if (state.activeProfileId !== profileId || !state.activeProfile) return false;
    if (await storageGet(ACTIVE_PROFILE_KEY) === profileId) return true;
    const { source, profile, baselineIndex } = snapshotActiveProfileForSave();
    await saveProfileRecords([profile], {
      includeActiveProfile: true,
      activeProfileId: profileId,
      summaries: state.profiles,
      hotProfileRecord: source,
      baselineIndex,
      baselineProfiles: [source]
    });
    // The cancelled switch may have added a profile to the stored index.
    renderProfilesMenu();
    return true;
  }, () => false);
}

// The committed active profile as a switch persists it. An external update that
// is still waiting to render is already stored, so it is the baseline instead of
// the older rendered record.
function snapshotActiveProfileForSave() {
  const pendingCurrent = state.pendingExternalActiveProfile;
  const usePendingCurrent = pendingCurrent?.profile?.id === state.activeProfileId
    && pendingCurrent.baseProfile === state.activeProfile;
  const source = usePendingCurrent ? pendingCurrent.profile : state.activeProfile;
  const view = source ? prepareProfileView(source) : null;
  const profile = source
    ? {
        ...source,
        tiles: [...(view?.tiles || state.tiles)],
        settings: { ...(view?.settings || state.settings) },
        searchWidget: { ...(view?.searchWidget || state.searchWidget) },
        notesWidget: { ...(view?.notesWidget || state.notesWidget) }
      }
    : null;
  return {
    source,
    profile,
    baselineIndex: usePendingCurrent ? pendingCurrent.indexBaseline : state.profileIndexBaseline
  };
}

async function switchProfile(profileId, {
  persistProfiles = [],
  summaries = null,
  insertAfterProfileId = null
} = {}) {
  if (profileId === state.activeProfileId) return reselectActiveProfile(profileId);
  let settleSwitch;
  const pendingSwitch = { cancelled: false, settled: new Promise((resolve) => { settleSwitch = resolve; }) };
  pendingProfileSwitches.add(pendingSwitch);
  let stageToken = null;
  try {
    if (!await flushNotesDraft()) return false;
    if (pendingSwitch.cancelled) return false;
    clearGridDimensionPreview();
    dismissShortcutUndoNotification({ immediate: true });
    dismissProfileCopyNotification({ immediate: true });
    closeCopyToMenu();
    const switchRequestId = ++profileSwitchRequestId;
    clearStagedIconView();
    await Promise.all([activeProfileSaveOperation, profileSwitchStorageOperation]);
    if (switchRequestId !== profileSwitchRequestId) return false;
    // Load only the destination record. Newly created/duplicated profiles are
    // passed in directly so they do not need a storage round-trip.
    const newProfile = persistProfiles.find((profile) => profile.id === profileId)
      || await loadProfileRecord(profileId);
    if (switchRequestId !== profileSwitchRequestId) return false;
    if (!newProfile) {
      showProblemNotification("Lia could not open this profile. Its saved data may be damaged.");
      return false;
    }
    const destination = prepareProfileView(newProfile);
    stageToken = stageIconView(destination.tiles);

    const [preparedIconAtlas] = await Promise.all([
      preloadActiveIcons(destination.tiles, {
        retainIf: () => switchRequestId === profileSwitchRequestId,
        atlasTiles: destination.tiles,
        settings: destination.settings
      }),
      preloadActiveBackground(destination.settings)
    ]);
    if (switchRequestId !== profileSwitchRequestId) {
      releaseIconAtlas(preparedIconAtlas);
      return false;
    }

    // Serialize the persistence and atomic view commit with all active saves.
    // Preloading stays outside the queue so a newer switch can supersede it.
    return await enqueueActiveProfileSave(async () => {
      if (switchRequestId !== profileSwitchRequestId) {
        releaseIconAtlas(preparedIconAtlas);
        return false;
      }
      // Derive creation placement after preceding index mutations have committed.
      let targetSummaries = summaries || state.profiles;
      if (persistProfiles.length && !summaries) {
        if (state.profiles.length >= MAX_PROFILES
            || (insertAfterProfileId && !state.profiles.some(p => p.id === insertAfterProfileId))) {
          releaseIconAtlas(preparedIconAtlas);
          return false;
        }
        targetSummaries = [...state.profiles];
        const index = insertAfterProfileId
          ? targetSummaries.findIndex(p => p.id === insertAfterProfileId) + 1
          : targetSummaries.length;
        targetSummaries.splice(index, 0, profileSummaryFromRecord(newProfile));
      }

      // Keep the currently rendered profile untouched while the destination is
      // loaded, persisted, and preloaded off-screen.
      const { source: currentSource, profile: currentProfile, baselineIndex } = snapshotActiveProfileForSave();

      const changedProfiles = [...new Map(
        [currentProfile, ...persistProfiles].filter(Boolean).map((profile) => [profile.id, profile])
      ).values()];
      try {
        if (changedProfiles.length) {
          await saveProfileRecords(changedProfiles, {
            includeActiveProfile: true,
            activeProfileId: profileId,
            summaries: targetSummaries,
            hotProfileRecord: newProfile,
            baselineIndex,
            baselineProfiles: [currentSource, newProfile].filter(Boolean)
          });
        } else {
          await saveProfilesIndex({
            includeActiveProfile: true,
            activeProfileId: profileId,
            summaries: targetSummaries,
            hotProfileRecord: newProfile
          });
        }
        return await commitProfileView(newProfile, destination, {
          closeMenu: true,
          iconAtlas: preparedIconAtlas,
          retainIf: () => switchRequestId === profileSwitchRequestId
        });
      } catch (error) {
        releaseIconAtlas(preparedIconAtlas);
        throw error;
      }
    }, () => {
      releaseIconAtlas(preparedIconAtlas);
      return false;
    });
  } finally {
    pendingProfileSwitches.delete(pendingSwitch);
    if (stageToken) clearStagedIconView(stageToken);
    settleSwitch();
  }
}

function profileViewNeedsCommit(currentName, currentSettings, currentTiles, currentSearchWidget, destinationName, destination, currentNotesWidget) {
  if (!destination) return true;
  if ((currentName ?? "") !== (destinationName ?? "")) return true;
  if (!settingsEqualForView(currentSettings, destination.settings)) return true;
  if (!searchWidgetEqualForView(currentSearchWidget, destination.searchWidget)) return true;
  if ((currentNotesWidget || destination.notesWidget)
      && !searchWidgetEqualForView(currentNotesWidget, destination.notesWidget)) return true;
  const currentById = new Map();
  for (const tile of currentTiles) currentById.set(tile.id, tile);
  if (currentById.size !== destination.tiles.length) return true;
  for (const tile of destination.tiles) {
    const current = currentById.get(tile.id);
    if (!current
        || current.title !== tile.title
        || current.url !== tile.url
        || current.image !== tile.image
        || current.iconMode !== tile.iconMode
        || current.monogramColor !== tile.monogramColor
        || current.monogramText !== tile.monogramText
        || current.monogramFill !== tile.monogramFill
        || current.lastImageUrl !== tile.lastImageUrl
        || current.x !== tile.x
        || current.y !== tile.y
        || current.pendingAddRequestId !== tile.pendingAddRequestId) {
      return true;
    }
  }
  return false;
}

function changedIconTiles(currentTiles, destinationTiles) {
  const currentById = new Map();
  for (const tile of currentTiles) currentById.set(tile.id, tile);
  const changed = [];
  for (const tile of destinationTiles) {
    const current = currentById.get(tile.id);
    if (!current || current.image !== tile.image) changed.push(tile);
  }
  return changed;
}

function settingsEqualForView(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function searchWidgetEqualForView(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

function backgroundConfigEqualForView(a, b) {
  if (!a || !b) return false;
  return a.bgType === b.bgType && a.bgVal === b.bgVal;
}

function prepareProfileView(profile) {
  const settings = sanitizeSettings(profile.settings);
  const bounds = { columns: settings.columns, rows: settings.rows };
  const tiles = normalizeTilePositions((profile.tiles || []).filter(isTile), bounds);
  const layout = normalizeSearchLayout(tiles, profile.searchWidget, bounds);
  const notesLayout = normalizeNotesLayout(
    layout.tiles,
    profile.notesWidget,
    searchCellKeys(layout.searchWidget),
    bounds
  );
  return {
    settings,
    tiles: notesLayout.tiles,
    searchWidget: layout.searchWidget,
    notesWidget: notesLayout.notesWidget
  };
}

function commitProfileView(profile, view, {
  closeMenu = false,
  iconAtlas = null,
  summaries = null,
  indexBaseline = null,
  preserveNotesDraft = false,
  retainIf = () => true,
  // Changes beyond the profile itself that must land in the same frame.
  beforeCommit = () => {}
} = {}) {
  return scheduleProfileViewCommit(() => {
    if (!retainIf()) {
      releaseIconAtlas(iconAtlas);
      return false;
    }
    beforeCommit();
    // A drag's coordinates and tile snapshot belong to the departing view.
    // Restore it before reconciliation, including refreshes of the same profile.
    if (state.dragging || state.searchDragging || state.notesDragging || state.widgetResizing || state.selectionGesture) cancelGridDrags();
    const isProfileSwitch = profile.id !== state.activeProfileId;
    if (isProfileSwitch) {
      suppressPositionTransitionsUntilPaint();
      editorSessionId += 1;
      // Only another tab can switch under an open editor. Its shortcut belongs
      // to the departing profile, so it could never save, and a save or copy
      // still in flight would leave it disabled.
      if (dialog.open) closeEditor();
      clearSelection();
      clearSeenShortcutMarks();
      // A save queued before the switch can offer Undo for the departing
      // profile while the destination preloads, after the switch dismissed it.
      dismissShortcutUndoNotification({ immediate: true });
      searchInput.value = "";
      closeSearchProviderMenu();
      // The menu would still list the new profile as a destination.
      closeCopyToMenu();
      // Their controls show the departing profile's choices, and Save writes
      // the active profile. Any save they started finished before this commit,
      // because saves and switches share one queue.
      if (notesConfigDialog.open) notesConfigDialog.close();
      if (searchConfigDialog.open) searchConfigDialog.close();
    }
    state.activeProfileId = profile.id;
    state.activeProfile = profile;
    if (summaries) state.profiles = summaries;
    if (indexBaseline) state.profileIndexBaseline = indexBaseline;
    state.settings = view.settings;
    state.tiles = view.tiles;
    state.searchWidget = view.searchWidget;
    if (view.notesWidget) {
      state.notesWidget = view.notesWidget;
      if (!preserveNotesDraft) state.notesDraft = view.notesWidget.text;
    }
    activateIconView(state.tiles);
    replaceActiveIconAtlas(iconAtlas);

    releaseInactiveProfileAssetObjectUrls(view.settings, view.tiles);
    releaseInactiveIconObjectUrls();
    syncSettingsToUI();
    updateBackgroundSettingsUI();
    hideGridPreviewNow();
    updateGridLayout();
    renderBackground();
    renderTiles();
    renderSearchWidget();
    renderNotesWidget({ syncDraft: !preserveNotesDraft, preserveDraft: preserveNotesDraft });
    renderProfilesMenu();
    if (closeMenu) closeProfilesMenu();
    scheduleActiveIconAtlasBuild();
    return true;
  });
}

async function handleAddProfile() {
  await Promise.all([activeProfileSaveOperation, profileSwitchStorageOperation]);
  if (state.profiles.length >= MAX_PROFILES) return;

  const newProfile = {
    id: crypto.randomUUID(),
    name: `Profile ${state.profiles.length + 1}`,
    unnamed: true,
    tiles: [],
    settings: createDefaultSettings(),
    searchWidget: createDefaultSearchWidget(DEFAULT_SETTINGS),
    notesWidget: createDefaultNotesWidget(DEFAULT_SETTINGS)
  };

  await switchProfile(newProfile.id, { persistProfiles: [newProfile] });
}

async function renameProfile(profileId, newName) {
  return enqueueProfileIndexMutation(async () => {
    const profile = profileId === state.activeProfileId
      ? state.activeProfile
      : await loadProfileRecord(profileId);
    if (!profile || !state.profiles.some((summary) => summary.id === profileId)) return;
    const { unnamed, ...namedProfile } = profile;
    const name = truncateCodePoints(newName, 32);
    const nextProfile = name ? { ...namedProfile, name } : profile;
    await saveProfileRecord(nextProfile, { summaries: state.profiles, baselineProfiles: [profile] });
    if (profileId === state.activeProfileId) state.activeProfile = nextProfile;
    renderProfilesMenu();
  });
}

// Returns false when it said why the profile stays, so the dialog stays too.
async function handleDeleteProfile(profileId) {
  dismissShortcutUndoNotification({ immediate: true });
  await Promise.all([activeProfileSaveOperation, profileSwitchStorageOperation]);
  if (state.profiles.length <= 1) return; // Cannot delete last profile

  const idx = state.profiles.findIndex((p) => p.id === profileId);
  if (idx === -1) return;

  const deletedSummary = state.profiles[idx];
  const nextProfiles = state.profiles.filter((profile) => profile.id !== profileId);

  const removeDeletedProfileRecord = () => {
    removeUnreferencedProfileRecords([profileRecordKey(profileId)]).catch((error) => {
      console.error("Failed to remove an unreferenced profile record", error);
    });
  };
  // Asset cleanup rechecks references across every profile before deleting, so
  // scheduling it before the branch keeps orphaned uploads collectable even
  // when the delete is superseded by a newer switch before it finishes.
  scheduleProfileAssetCleanup(deletedSummary.assetRefs);

  // If we're deleting the active profile, switch to the nearest readable one. The index
  // save and view commit are request-id guarded so a newer profile switch
  // during the delete's preload cannot be overwritten by stale delete work.
  if (state.activeProfileId === profileId) {
    const deleteSwitchRequestId = ++profileSwitchRequestId;
    clearStagedIconView();
    // A neighbor whose record is missing or damaged cannot be opened, so try
    // the others, nearest first and the left one on a tie.
    const candidates = nextProfiles
      .map(({ id }, index) => ({ id, distance: index < idx ? idx - index : index - idx + 1 }))
      .sort((a, b) => a.distance - b.distance);
    let fallback = null;
    for (const { id } of candidates) {
      fallback = await loadProfileRecord(id);
      if (deleteSwitchRequestId !== profileSwitchRequestId) return;
      if (fallback) break;
    }
    if (!fallback) {
      setDialogError("This profile was not deleted, because Lia could not open another one to replace it. Add a new profile, then delete this one.");
      return false;
    }
    const destination = prepareProfileView(fallback);
    const stageToken = stageIconView(destination.tiles);

    try {
      const [preparedIconAtlas] = await Promise.all([
        preloadActiveIcons(destination.tiles, {
          atlasTiles: destination.tiles,
          settings: destination.settings,
          retainIf: () => deleteSwitchRequestId === profileSwitchRequestId
        }),
        preloadActiveBackground(destination.settings)
      ]);
      try {
        await enqueueActiveProfileSave(async () => {
          if (deleteSwitchRequestId !== profileSwitchRequestId) {
            releaseIconAtlas(preparedIconAtlas);
            return;
          }
          const summaries = state.profiles.filter((profile) => profile.id !== profileId);
          await saveProfilesIndex({
            includeActiveProfile: true,
            activeProfileId: fallback.id,
            summaries,
            hotProfileRecord: fallback
          });
          removeDeletedProfileRecord();
          await commitProfileView(fallback, destination, {
            closeMenu: true,
            iconAtlas: preparedIconAtlas,
            retainIf: () => deleteSwitchRequestId === profileSwitchRequestId
          });
        }, () => releaseIconAtlas(preparedIconAtlas));
      } catch (error) {
        releaseIconAtlas(preparedIconAtlas);
        throw error;
      }
    } finally {
      clearStagedIconView(stageToken);
    }
  } else {
    await enqueueActiveProfileSave(async () => {
      if (state.profiles.length <= 1 || state.activeProfileId === profileId
          || !state.profiles.some(profile => profile.id === profileId)) return;
      const summaries = state.profiles.filter(profile => profile.id !== profileId);
      await saveProfilesIndex({ includeActiveProfile: true, summaries });
      removeDeletedProfileRecord();
    });
    renderProfilesMenu();
  }
}

function openProfileDeleteDialog(profileId, event, opener) {
  const profile = state.profiles.find((candidate) => candidate.id === profileId);
  if (!profile || state.profiles.length <= 1) return;

  rememberDialogOpener(profileDeleteDialog, event, opener);
  profileDeleteDialog.dataset.profileId = profileId;
  profileDeleteName.textContent = profileDisplayName(profile);
  showModalDialog(profileDeleteDialog, { focus: profileDeleteDialog.querySelector("[data-close-profile-delete]") });
}

function closeProfileDeleteDialog() {
  profileDeleteDialog.close();
  delete profileDeleteDialog.dataset.profileId;
}

async function confirmProfileDeletion() {
  const profileId = profileDeleteDialog.dataset.profileId;
  if (!profileId || confirmProfileDeleteButton.disabled) return;
  clearDialogError(profileDeleteDialog);
  confirmProfileDeleteButton.disabled = true;
  try {
    if (await handleDeleteProfile(profileId) !== false) closeProfileDeleteDialog();
  } finally {
    confirmProfileDeleteButton.disabled = false;
  }
}

async function handleDuplicateProfile(profileId) {
  if (profileId === state.activeProfileId && !await flushNotesDraft()) {
    showProblemNotification(state.activeProfileId === profileId
      ? "Notes could not be saved. Use Retry in Notes before duplicating this profile."
      : "The profile changed before it could be duplicated. Try again.");
    return;
  }
  await Promise.all([activeProfileSaveOperation, profileSwitchStorageOperation]);
  if (state.profiles.length >= MAX_PROFILES) return;

  const source = profileId === state.activeProfileId
    ? {
        ...state.activeProfile,
        tiles: [...state.tiles],
        settings: { ...state.settings },
        searchWidget: { ...state.searchWidget },
        notesWidget: { ...state.notesWidget }
      }
    : await loadProfileRecord(profileId);
  if (!source) return;

  const copy = {
    id: crypto.randomUUID(),
    name: copyTitle(
      profileDisplayName(source),
      state.profiles.map((profile) => profileDisplayName(profile)),
      32
    ),
    tiles: source.tiles.map((t) => ({ ...t, id: crypto.randomUUID() })),
    settings: { ...source.settings },
    searchWidget: sanitizeSearchWidget(source.searchWidget, source.settings),
    notesWidget: sanitizeNotesWidget(source.notesWidget, source.settings)
  };

  const copied = await switchProfile(copy.id, {
    persistProfiles: [copy],
    insertAfterProfileId: source.id
  });
  if (copied) showProfileCopyNotification();
}

function isEditableKeyboardTarget(target) {
  if (!target || typeof target.closest !== "function") return false;
  return Boolean(target.closest(
    'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]'
  ));
}

function profileIdForKeyboardShortcut(event, profiles) {
  if (
    !event
    || event.defaultPrevented
    || event.repeat
    || event.isComposing
    || !event.altKey
    || event.ctrlKey
    || event.metaKey
    || event.shiftKey
    || event.getModifierState?.("AltGraph")
    || isEditableKeyboardTarget(event.target)
  ) {
    return null;
  }

  const match = /^Digit([1-5])$/.exec(event.code);
  if (!match) return null;
  return profiles[Number(match[1]) - 1]?.id || null;
}

function handleProfileKeyboardShortcut(event) {
  if (!state.profilesEnabled
      || document.querySelector("dialog[open]") || state.dragging || state.searchDragging || state.notesDragging || state.widgetResizing
      || profileRowHeld()) return;
  const profileId = profileIdForKeyboardShortcut(event, state.profiles);
  if (!profileId) return;

  event.preventDefault();
  void switchProfile(profileId).catch(reportStorageChangeError);
}

function isSearchFocusShortcut(event) {
  return Boolean(
    event
    && !event.defaultPrevented
    && !event.repeat
    && !event.isComposing
    && event.key === "/"
    && !event.altKey
    && !event.ctrlKey
    && !event.metaKey
    && !event.getModifierState?.("AltGraph")
    && !isEditableKeyboardTarget(event.target)
  );
}

function handleSearchFocusShortcut(event) {
  if (
    !isSearchFocusShortcut(event)
    || !state.searchWidget.enabled
    || searchWidgetElement.hidden
    || document.activeElement === searchInput
    || document.querySelector("dialog[open]")
    || !settingsMenu.hidden
    || !profilesMenu.hidden
    || !widgetsMenu.hidden
    || !searchProviderMenu.hidden
    || !copyToMenu.hidden
    || state.dragging
    || state.searchDragging
    || state.notesDragging
    || state.widgetResizing
  ) {
    return;
  }

  event.preventDefault();
  searchInput.focus({ preventScroll: true });
}

function handleControlFlyoutEscape(event) {
  if (event.key !== "Escape" || document.querySelector("dialog[open]") || hasOpenSelectMenu()) return;
  if (!widgetsMenu.hidden) {
    event.preventDefault();
    closeWidgetsMenu({ restoreFocus: true });
  } else if (profileRowHeld()) {
    // Cancel only the drag; the menu stays open.
    event.preventDefault();
    cancelProfileDrag();
  } else if (!profilesMenu.hidden) {
    event.preventDefault();
    closeProfilesMenu({ restoreFocus: true });
  } else if (!settingsMenu.hidden) {
    event.preventDefault();
    closeSettingsMenu({ restoreFocus: true });
  }
}

function controlFlyouts() {
  return [
    { button: profilesButton, menu: profilesMenu },
    { button: widgetsButton, menu: widgetsMenu },
    { button: settingsButton, menu: settingsMenu }
  ];
}

// Rendered, enabled, and not inert: an element focus() can actually reach.
function isFocusableNow(element) {
  return element.isConnected
    && !element.matches(":disabled")
    && !element.closest("[inert]")
    && element.getClientRects().length > 0
    && getComputedStyle(element).visibility === "visible";
}

// Tab stops under a root in document order, as the browser would visit them.
// A radio group is one stop: its checked radio, or its first if none is checked.
// The page uses no positive tabindex values.
function tabStopsWithin(root, excluded = []) {
  const candidates = [...root.querySelectorAll("a[href], button, input, select, textarea, [tabindex]")]
    .filter((element) => (
      element.tabIndex >= 0
      && !excluded.some((menu) => menu.contains(element))
      && isFocusableNow(element)
    ));
  const radioGroupKey = (radio) => `${radio.form ? "form" : "document"}:${radio.name}`;
  const radiosByGroup = new Map();
  for (const element of candidates) {
    if (element.type !== "radio" || !element.name) continue;
    const key = radioGroupKey(element);
    if (!radiosByGroup.has(key)) radiosByGroup.set(key, []);
    radiosByGroup.get(key).push(element);
  }
  return candidates.filter((element) => {
    if (element.type !== "radio" || !element.name) return true;
    const group = radiosByGroup.get(radioGroupKey(element));
    return element === (group.find((radio) => radio.checked) || group[0]);
  });
}

function isSameTabStop(element, stop) {
  return element === stop || (
    element.type === "radio" && stop.type === "radio" && element.name === stop.name
    && element.form === stop.form
  );
}

// The flyouts live at the end of <body> so their glass can blur the page, so
// the browser's Tab order would visit every tile before reaching an open one.
// Splice an open flyout into the order right after its bar button. Focus is
// never moved into a flyout on open: Settings starts with a Theme radio, and
// an arrow key there would change and save the theme.
function handleControlFlyoutTab(event) {
  if (event.key !== "Tab" || event.defaultPrevented
    || event.altKey || event.ctrlKey || event.metaKey
    || document.querySelector("dialog[open]")) {
    return;
  }
  const flyouts = controlFlyouts();
  const open = flyouts.find(({ menu }) => !menu.hidden);
  if (!open) return;
  const { button, menu } = open;
  const target = event.target;
  const stops = tabStopsWithin(menu);
  if (!stops.length) return;
  // An open flyout holds an auto-hidden bar revealed, including while focus
  // is in the flyout and outside the bar.
  applyControlBarAutoHide();

  if (!event.shiftKey && target === button) {
    event.preventDefault();
    stops[0].focus({ preventScroll: true });
  } else if (menu.contains(target) && event.shiftKey && isSameTabStop(target, stops[0])) {
    event.preventDefault();
    button.focus({ preventScroll: true });
  } else if (menu.contains(target) && !event.shiftKey && isSameTabStop(target, stops[stops.length - 1])) {
    // Leave without preventing the default: the browser then continues from
    // the button, to the next bar control, or past the bar when this button is
    // last (Settings), to the first shortcut.
    button.focus({ preventScroll: true });
  } else if (event.shiftKey && !menu.contains(target)) {
    // Mirror of the forward rule: the control the flyout hands off to goes
    // back into the flyout's last stop.
    const pageStops = tabStopsWithin(document.body, flyouts.map((flyout) => flyout.menu));
    const buttonIndex = pageStops.indexOf(button);
    const next = buttonIndex >= 0 ? pageStops[buttonIndex + 1] : null;
    if (next && isSameTabStop(target, next)) {
      event.preventDefault();
      stops[stops.length - 1].focus({ preventScroll: true });
    }
  }
}

// Open flyouts can cover drop cells and hold the auto-hiding control bar open.
// Close them once a press becomes a drag; an ordinary click closes them in
// handleDocumentClick instead.
function closeFlyoutsForDrag() {
  closeSearchProviderMenu();
  closeCopyToMenu();
  closeSettingsMenu();
  closeProfilesMenu();
  closeWidgetsMenu();
}

// A text selection that starts in a flyout field and ends outside it sends
// its click to their common ancestor. Like dialog backdrops, a flyout closes
// only when the press also started outside it.
let documentPressTarget = null;

// A native select menu consumes the Escape or outside press that closes it.
// The in-page menu lets both reach the page, where they would also close the
// flyout behind it, discard a dialog's draft, or use the control under the
// pointer. Older browsers keep native menus and reject the :open selector.
const HAS_IN_PAGE_SELECT_MENUS = CSS.supports("appearance", "base-select")
  && CSS.supports("selector(select:open)");
let pressClosesSelectMenu = false;

function hasOpenSelectMenu() {
  return HAS_IN_PAGE_SELECT_MENUS && Boolean(document.querySelector("select:open"));
}

function handleSelectMenuPress(event) {
  // Selects can match :focus-visible after a mouse press that follows keyboard
  // use, so the stylesheet hides the rings on a closed field and on the menu's
  // rows until the next key press.
  document.documentElement.dataset.pointerInput = "";
  pressClosesSelectMenu = false;
  if (!hasOpenSelectMenu()) return;
  const select = event.target.closest?.("select");
  if (select) {
    // The menu's padding targets the select itself. Pressing it would move
    // focus off the rows, and the arrow keys would stop working.
    const field = select.getBoundingClientRect();
    const onField = event.clientX >= field.left && event.clientX <= field.right
      && event.clientY >= field.top && event.clientY <= field.bottom;
    if (event.target === select && select.matches(":open") && !onField) event.preventDefault();
    return;
  }
  pressClosesSelectMenu = true;
  // Also cancels the mousedown, which moves sliders and focus.
  event.preventDefault();
  event.stopPropagation();
}

function handleSelectMenuPressClick(event) {
  if (!pressClosesSelectMenu) return;
  pressClosesSelectMenu = false;
  // A press that ended without a click must not consume a later keyboard click.
  if (event.detail === 0) return;
  event.preventDefault();
  event.stopPropagation();
}

// A field's caption is only its name: clicking it must not focus the field or
// open its menu or picker. Switches, checkboxes, and radio choices keep their
// labels clickable, because there the label is part of the control.
function keepFieldCaptionInert(event) {
  const control = event.target.closest?.("label")?.control;
  if (!control || control.contains(event.target) || control.matches('[type="checkbox"], [type="radio"]')) return;
  event.preventDefault();
}

function handleDocumentClick(event) {
  const pressTarget = documentPressTarget;
  documentPressTarget = null;
  const isOutside = (...elements) => elements.every((element) => (
    !element.contains(event.target) && !(pressTarget instanceof Node && element.contains(pressTarget))
  ));
  // A notification reports what the user just did, often in an open flyout:
  // a Columns or Rows change offers its Undo while Settings is open. Using the
  // notification continues that work, so it closes nothing.
  if (!isOutside(shortcutUndoNotification, profileCopyNotification)
      || [event.target, pressTarget].some((target) => target?.closest?.(".problem-notification"))) return;
  if (!searchProviderMenu.hidden && isOutside(searchProviderMenu, searchModeButton, chatModeButton)) {
    closeSearchProviderMenu();
  }
  if (!copyToMenu.hidden && isOutside(copyToMenu, copyTileButton, copySelectionButton)) {
    closeCopyToMenu();
  }
  if (!settingsMenu.hidden && isOutside(settingsMenu, settingsButton)) {
    closeSettingsMenu();
  }
  if (!profilesMenu.hidden && isOutside(profilesMenu, profilesButton)) {
    closeProfilesMenu();
  }
  if (!widgetsMenu.hidden && isOutside(widgetsMenu, widgetsButton)) {
    closeWidgetsMenu();
  }
}

async function handlePointerUp(event) {
  const drag = state.dragging;
  if (!drag || event.pointerId !== drag.pointerId) return;
  await holdShortcutMovePreview(() => finishTileDrag(event, drag));
}

async function finishTileDrag(event, drag) {
  stopTileDrag();
  const { dx, dy } = boardDragOffset(drag.start, event);

  if (drag.start.moved) {
    event.preventDefault();
    state.suppressNextClick = true;
    setTimeout(() => { state.suppressNextClick = false; }, 0);
    // Like a click, a pointer's drop leaves no focus behind.
    if (drag.tileElement?.contains(document.activeElement)) document.activeElement.blur();
    await dropHeldTiles(drag, dx, dy);
  }
}

async function dropHeldTiles(drag, dx, dy) {
  const { tile, start } = drag;
  if (start.group) {
    await finishGroupDrop(drag, dx, dy);
    return;
  }
  const drop = prepareTileDrop(tile, start, dx, dy);
  if (!drop) return;
  try {
    await saveTiles(drop.tiles);
    renderChangedTiles(drop.changedTiles);
  } catch (error) {
    renderTile(tile, { forcePosition: true });
    throw error;
  }
}

function handlePointerCancel(event) {
  const drag = state.dragging;
  if (!drag || (event && event.pointerId !== drag.pointerId)) return;

  stopTileDrag();
  if (!drag.start.moved) return;
  if (drag.start.group) restoreGroupDragPositions(drag.start.group);
  else renderTile(drag.tile, { forcePosition: true });
}

// A drag's offset from where it started, in grid pixels. It adds how far the
// board scrolled since then, so the dragged item stays under the pointer and
// its target follows the board when it scrolls under a pointer that holds
// still.
function boardDragOffset(origin, { clientX, clientY }) {
  return {
    dx: clientX - origin.pointerX + boardWrap.scrollLeft - origin.scrollLeft,
    dy: clientY - origin.pointerY + boardWrap.scrollTop - origin.scrollTop
  };
}

// A press that has not become a drag yet moves nothing when the board
// scrolls, so the drag counts scroll only from the moment it starts, and the
// item moves with the pointer from where the scroll left it.
function rebaseDragScroll(origin) {
  origin.scrollLeft = boardWrap.scrollLeft;
  origin.scrollTop = boardWrap.scrollTop;
}

// A scroll during a drag, from auto-scroll, a wheel or a trackpad, replays the
// last pointer position, so the dragged item, its drop target, the slots and
// the move previews follow the board without waiting for the pointer to move.
// A selection box grows the same way.
function replayDragPointer() {
  const [drag, move] = state.dragging ? [state.dragging, handlePointerMove]
    : state.searchDragging ? [state.searchDragging, handleSearchPointerMove]
      : state.notesDragging ? [state.notesDragging, handleNotesPointerMove]
        : state.widgetResizing ? [state.widgetResizing, handleWidgetResizePointerMove]
          : state.selectionGesture ? [state.selectionGesture, handleSelectionGestureMove]
          : [];
  if (drag?.clientX === undefined) return;
  move({ pointerId: drag.pointerId, clientX: drag.clientX, clientY: drag.clientY, preventDefault() {} });
}

// The pointer's distance from each edge of the board's visible area.
function dragEdgeDistances(edges, x, y) {
  return { left: x - edges.left, right: edges.right - x, top: y - edges.top, bottom: edges.bottom - y };
}

// Pixels per second toward one edge: none outside the zone, rising with the
// square of the depth, so the zone's outer part creeps, and the cap at or past
// the edge, where a pointer that left the window ends up.
function dragAutoScrollSpeed(distance, zone) {
  if (!(distance < zone)) return 0;
  const depth = Math.min(1, 1 - distance / zone);
  return DRAG_AUTO_SCROLL_MAX_SPEED * depth * depth;
}

// An edge that held the drag's start in its zone stays off until the pointer
// leaves that zone or moves nearer the edge, so picking up an item near the
// edge and moving it sideways does not scroll the board. A start closer to the
// edge than the arm distance needs only half the way there, so the edge can
// still be reached inside a window that fills the screen.
function armDragAutoScrollEdges(armed, distances, startDistances, zone) {
  for (const edge of Object.keys(distances)) {
    const nearer = Math.min(DRAG_AUTO_SCROLL_ARM_DISTANCE, startDistances[edge] / 2);
    if (!armed[edge] && (distances[edge] >= zone || distances[edge] <= startDistances[edge] - nearer)) {
      armed[edge] = true;
    }
  }
}

// Scroll velocity in pixels per second on each axis, toward the nearer edge
// of each pair, and only where the board has room left to scroll that way.
function dragAutoScrollVelocity(distances, zone, armed, room) {
  const axis = (start, end) => {
    const edge = distances[start] < distances[end] ? start : end;
    if (!armed[edge] || !(room[edge] > 0)) return 0;
    const speed = dragAutoScrollSpeed(distances[edge], zone);
    return edge === start ? -speed : speed;
  };
  return { x: axis("left", "right"), y: axis("top", "bottom") };
}

function dragAutoScrollEdges(box) {
  const left = box.left + boardWrap.clientLeft;
  const top = box.top + boardWrap.clientTop;
  return {
    left: Math.max(0, left),
    top: Math.max(0, top),
    right: Math.min(innerWidth, left + boardWrap.clientWidth),
    bottom: Math.min(innerHeight, top + boardWrap.clientHeight)
  };
}

// How far the board can still scroll toward each edge. The far limit is the
// grid's own edge plus the board's padding: a dragged item past the grid
// widens the scroll range, and scrolling into that would carry the item on
// with the pointer for as long as the drag lasts.
// A wheel scroll into the range that a hanging item adds can leave the board
// past that limit, so the far room never counts below zero: a scroll on the
// other axis then leaves this one where it is.
function dragAutoScrollRoom(box, padding) {
  const gridBox = grid.getBoundingClientRect();
  const contentWidth = Math.min(boardWrap.scrollWidth, gridBox.right - box.left - boardWrap.clientLeft
    + boardWrap.scrollLeft + padding.right);
  const contentHeight = Math.min(boardWrap.scrollHeight, gridBox.bottom - box.top - boardWrap.clientTop
    + boardWrap.scrollTop + padding.bottom);
  return {
    left: boardWrap.scrollLeft,
    top: boardWrap.scrollTop,
    right: Math.max(0, Math.floor(contentWidth - boardWrap.clientWidth - boardWrap.scrollLeft)),
    bottom: Math.max(0, Math.floor(contentHeight - boardWrap.clientHeight - boardWrap.scrollTop))
  };
}

let dragAutoScroll = null;

// Most moves happen away from the edges, so the grid is measured only when
// the pointer is in an armed edge zone.
function measureDragAutoScroll() {
  const scroller = dragAutoScroll;
  const box = boardWrap.getBoundingClientRect();
  const distances = dragEdgeDistances(dragAutoScrollEdges(box), scroller.x, scroller.y);
  armDragAutoScrollEdges(scroller.armed, distances, scroller.startDistances, scroller.zone);
  const inZone = Object.keys(distances).some((edge) => scroller.armed[edge] && distances[edge] < scroller.zone);
  if (!inZone) return { velocity: { x: 0, y: 0 }, room: null };
  const room = dragAutoScrollRoom(box, scroller.padding);
  return { velocity: dragAutoScrollVelocity(distances, scroller.zone, scroller.armed, room), room };
}

// Each move of an active drag reports the pointer. The scroll loop runs only
// while the pointer is in an armed edge zone with room left to scroll.
function trackDragAutoScroll(origin, clientX, clientY) {
  if (!dragAutoScroll) {
    const edges = dragAutoScrollEdges(boardWrap.getBoundingClientRect());
    const style = getComputedStyle(boardWrap);
    const zone = Math.min(DRAG_AUTO_SCROLL_ZONE,
      (edges.right - edges.left) / 4, (edges.bottom - edges.top) / 4);
    const startDistances = dragEdgeDistances(edges, origin.pointerX, origin.pointerY);
    dragAutoScroll = {
      zone,
      startDistances,
      padding: { right: Number.parseFloat(style.paddingRight), bottom: Number.parseFloat(style.paddingBottom) },
      armed: Object.fromEntries(Object.entries(startDistances).map(([edge, distance]) => [edge, distance >= zone])),
      frame: 0,
      time: 0,
      carryX: 0,
      carryY: 0
    };
  }
  dragAutoScroll.x = clientX;
  dragAutoScroll.y = clientY;
  if (dragAutoScroll.frame) return;
  const { velocity } = measureDragAutoScroll();
  if (!velocity.x && !velocity.y) return;
  dragAutoScroll.time = performance.now();
  dragAutoScroll.frame = requestAnimationFrame(stepDragAutoScroll);
}

function stepDragAutoScroll(now) {
  const scroller = dragAutoScroll;
  if (!scroller) return;
  const { velocity, room } = measureDragAutoScroll();
  // A long gap between frames, as when the page is busy, never turns into a jump.
  const seconds = Math.min(Math.max(0, now - scroller.time), 50) / 1000;
  scroller.time = now;
  if (!velocity.x && !velocity.y) {
    Object.assign(scroller, { frame: 0, carryX: 0, carryY: 0 });
    return;
  }
  // Scroll positions are whole pixels, so the fractions carry to later frames.
  scroller.carryX += velocity.x * seconds;
  scroller.carryY += velocity.y * seconds;
  const stepX = Math.max(-room.left, Math.min(room.right, Math.trunc(scroller.carryX)));
  const stepY = Math.max(-room.top, Math.min(room.bottom, Math.trunc(scroller.carryY)));
  scroller.carryX -= Math.trunc(scroller.carryX);
  scroller.carryY -= Math.trunc(scroller.carryY);
  if (stepX || stepY) {
    boardWrap.scrollLeft += stepX;
    boardWrap.scrollTop += stepY;
    // The scroll event comes a frame later; replaying now keeps the dragged
    // item from riding one frame with the board.
    replayDragPointer();
  }
  scroller.frame = requestAnimationFrame(stepDragAutoScroll);
}

// Every way a drag ends (release, Escape, a cancelled pointer, window blur, a
// hidden tab, a click from the keyboard, a profile view commit) goes through
// the drag's stop function, which calls this.
function stopDragAutoScroll() {
  if (dragAutoScroll?.frame) cancelAnimationFrame(dragAutoScroll.frame);
  dragAutoScroll = null;
}

function cancelGridDrags() {
  if (keyboardDrag()) gridKeyStatus.textContent = "Move canceled.";
  const drag = state.dragging || state.searchDragging || state.notesDragging || state.widgetResizing;
  if (drag?.pointerId !== undefined) suppressCancelledDragClick(drag.pointerId);
  handlePointerCancel();
  handleSearchPointerCancel();
  handleNotesPointerCancel();
  handleWidgetResizePointerCancel();
  cancelSelectionGesture();
}

function suppressCancelledDragClick(pointerId) {
  state.cancelledDragCleanup?.();
  let suppressClick = false;
  let timer = 0;
  const cleanup = () => {
    document.removeEventListener("pointerup", finish, true);
    document.removeEventListener("pointercancel", finish, true);
    document.removeEventListener("pointerdown", restart, true);
    document.removeEventListener("click", suppress, true);
    document.removeEventListener("auxclick", suppress, true);
    if (timer) clearTimeout(timer);
    if (state.cancelledDragCleanup === cleanup) state.cancelledDragCleanup = null;
  };
  const finish = (event) => {
    if (event.pointerId !== pointerId) return;
    if (event.type === "pointercancel") return cleanup();
    // Escape or a view commit can happen while the pointer is still held.
    // Expire only after its release click, even if release is outside the grid.
    suppressClick = true;
    timer = setTimeout(cleanup, 0);
  };
  const restart = (event) => {
    // A release outside the document may never reach us. A fresh press by the
    // same pointer starts an intentional interaction and clears this guard.
    if (event.pointerId === pointerId) cleanup();
  };
  const suppress = (event) => {
    if (!suppressClick || (event.pointerId !== undefined && event.pointerId !== pointerId)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cleanup();
  };
  state.cancelledDragCleanup = cleanup;
  document.addEventListener("pointerup", finish, true);
  document.addEventListener("pointercancel", finish, true);
  document.addEventListener("pointerdown", restart, true);
  document.addEventListener("click", suppress, true);
  document.addEventListener("auxclick", suppress, true);
}

function handleGridDragEscape(event) {
  if (event.key !== "Escape") return;
  if (state.selectionGesture) {
    event.preventDefault();
    cancelSelectionGesture();
    return;
  }
  if (!(state.dragging || state.searchDragging || state.notesDragging || state.widgetResizing)) return;
  event.preventDefault();
  const fromKeyboard = Boolean(keyboardDrag());
  cancelGridDrags();
  if (fromKeyboard) revealFocusedGridItem();
}

function bindDialogBackdropDismiss(modal, close) {
  const isBackdrop = (event) => {
    if (event.target !== modal) return false;
    // The dialog itself also receives clicks on its padding and border.
    const bounds = modal.getBoundingClientRect();
    return event.clientX < bounds.left || event.clientX > bounds.right
      || event.clientY < bounds.top || event.clientY > bounds.bottom;
  };
  let downOnBackdrop = false;
  modal.addEventListener("mousedown", (event) => { downOnBackdrop = isBackdrop(event); });
  modal.addEventListener("click", (event) => {
    if (downOnBackdrop && isBackdrop(event)) close();
    downOnBackdrop = false;
  });
}

function preventConfigDialogCloseWhileSaving(event) {
  if (event.currentTarget.querySelector("form")?.dataset.saving === "true") event.preventDefault();
}

function stopTileDrag() {
  const drag = state.dragging;
  if (!drag) return;
  stopDragAutoScroll();

  document.removeEventListener("pointermove", handlePointerMove);
  document.removeEventListener("pointerup", handlePointerUp);
  document.removeEventListener("pointercancel", handlePointerCancel);
  for (const { element } of drag.start.group || [{ element: drag.tileElement }]) {
    element.classList.remove("dragging", "is-keyboard-held");
    element.style.willChange = "";
  }
  clearDropPreview({ landed: true });
  state.dragging = null;
}

function evaluateTileDrop(tile, start, dx, dy, searchCells = start.searchCells) {
  const { cell, gap } = gridMetrics();
  const { columns, rows } = gridBounds();
  const stride = cell + gap;
  const pixelX = start.pixelX + dx;
  const pixelY = start.pixelY + dy;
  const gridWidth = (columns - 1) * stride + cell;
  const gridHeight = (rows - 1) * stride + cell;
  const centerX = pixelX + cell / 2;
  const centerY = pixelY + cell / 2;
  // Center-based bounds preserve the full drop area of edge cells while
  // still rejecting a shortcut whose center has left the physical grid.
  const isInsideGrid = (
    centerX >= 0
    && centerX <= gridWidth
    && centerY >= 0
    && centerY <= gridHeight
  );

  if (!isInsideGrid) {
    return { valid: false, target: null };
  }

  const targetX = Math.round(pixelX / stride);
  const targetY = Math.round(pixelY / stride);
  const target = { x: targetX, y: targetY };
  if (targetX === start.tileX && targetY === start.tileY) {
    return { valid: true, target };
  }
  if (searchCells.has(positionKey(targetX, targetY))) {
    return { valid: false, target };
  }
  return { valid: true, target };
}

function prepareTileDrop(tile, start, dx, dy) {
  const evaluation = evaluateTileDrop(tile, start, dx, dy, reservedWidgetCells());
  if (
    !evaluation.valid
    || !evaluation.target
    || (evaluation.target.x === start.tileX && evaluation.target.y === start.tileY)
  ) {
    renderTile(tile, { forcePosition: true });
    return null;
  }
  const { x: targetX, y: targetY } = evaluation.target;
  const occupant = state.tiles.find((candidate) => (
    candidate.id !== tile.id && candidate.x === targetX && candidate.y === targetY
  ));
  const changedTiles = [];
  const tiles = state.tiles.map((candidate) => {
    if (candidate.id === tile.id) {
      const moved = { ...candidate, x: targetX, y: targetY };
      changedTiles.push(moved);
      return moved;
    }
    if (candidate.id === occupant?.id) {
      const swapped = { ...candidate, x: start.tileX, y: start.tileY };
      changedTiles.push(swapped);
      return swapped;
    }
    return candidate;
  });
  return { tiles, changedTiles };
}

function updateTileDropPreview(tile, start, dx, dy) {
  const evaluation = evaluateTileDrop(tile, start, dx, dy);
  showDropPreview({
    target: evaluation.target,
    valid: evaluation.valid
  });
}

// render false leaves the grid preview to a previewShortcutMoves call that
// follows at once, so it draws once, with the new moves.
// The target takes the shape of what lands there: "slot" is a shortcut's
// icon, "search" the Search bar and "notes" the Notes card, each where it
// will sit in its cells.
function showDropPreview({ target, width = 1, height = 1, valid, shape = "slot", render = true }) {
  const previewKey = target
    ? `${target.x}:${target.y}:${width}:${height}:${valid}:${shape}`
    : "outside";
  if (previewKey === state.dropPreviewKey) return;
  state.dropPreviewKey = previewKey;
  state.dropPreviewTargets = target ? [{ x: target.x, y: target.y, width, height }] : [];
  grid.classList.add("is-drop-previewing");
  grid.classList.toggle("has-drop-target", Boolean(target));
  grid.classList.toggle("has-invalid-drop-target", Boolean(target) && !valid);
  // The shape stays while a target that goes away fades out.
  if (target) {
    ["slot", "search", "notes"].forEach((name) => grid.classList.toggle(`has-${name}-target`, name === shape));
  }
  positionDropTargets();
  if (render) renderGridPreview();
}

// Writes the pixel geometry of the drop targets from their cells, on each
// new target and again when a window resize changes the cell size.
function positionDropTargets() {
  const { cell, gap } = gridMetrics();
  const stride = cell + gap;
  const targets = state.dropPreviewTargets;
  if (grid.classList.contains("has-drop-target") && targets.length === 1) {
    const [{ x, y, width, height }] = targets;
    grid.style.setProperty("--drop-preview-x", `${x * stride}px`);
    grid.style.setProperty("--drop-preview-y", `${y * stride}px`);
    grid.style.setProperty("--drop-preview-width", `${width * cell + (width - 1) * gap}px`);
    grid.style.setProperty("--drop-preview-height", `${height * cell + (height - 1) * gap}px`);
  }
  [...groupDropPreview.children].forEach((element, index) => {
    const target = targets[index];
    element.hidden = !target;
    if (!target) return;
    element.style.left = `${target.x * stride}px`;
    element.style.top = `${target.y * stride}px`;
  });
}

// A pending drop, widget resize or grid resize shows its result before it
// commits. Each shortcut it would move sits in its destination cell, and those
// that change cells show the moved dot. origin offsets every cell when the
// grid itself would change size and re-center, and can be a function so a
// redraw after a window resize measures it again. Clearing writes each
// shortcut's committed position back, so after a commit nothing moves and
// after a cancel or a failed save the shortcuts slide home. Each call starts a
// new preview, which a later interaction's preview replaces. A keyboard move
// shows no dot, because each step is seen as it happens.
function previewShortcutMoves(moves, { origin = { x: 0, y: 0 }, markedIds = keyboardDrag() ? new Set() : null } = {}) {
  const { cell, gap } = gridMetrics();
  const stride = cell + gap;
  const next = new Map(moves.map(({ id, x, y }) => [id, { x, y }]));
  const leaving = [...state.shortcutMovePreview.moves.keys()].filter((id) => !next.has(id));
  if (leaving.length) {
    const committed = new Map(state.tiles.map((tile) => [tile.id, tile]));
    for (const id of leaving) {
      const element = tileElements.get(id);
      if (!element) continue;
      element.classList.remove("will-move");
      const tile = committed.get(id);
      if (tile) positionTilePixels(element, tile.x * stride, tile.y * stride);
    }
  }
  state.shortcutMovePreview = { moves: next, origin, markedIds, holds: 0 };
  drawShortcutMovePreview();
  // Slots follow where shortcuts are drawn, not where they are saved.
  renderGridPreview();
}

function drawShortcutMovePreview() {
  const { cell, gap } = gridMetrics();
  const stride = cell + gap;
  const { moves, markedIds } = state.shortcutMovePreview;
  const origin = typeof state.shortcutMovePreview.origin === "function"
    ? state.shortcutMovePreview.origin()
    : state.shortcutMovePreview.origin;
  for (const [id, { x, y }] of moves) {
    const element = tileElements.get(id);
    if (!element) continue;
    positionTilePixels(element, origin.x + x * stride, origin.y + y * stride);
    element.classList.toggle("will-move", !markedIds || markedIds.has(id));
  }
}

function clearShortcutMovePreview() {
  if (!state.shortcutMovePreview.holds) previewShortcutMoves([]);
}

// A release keeps its preview until its save settles. Clearing first would
// slide the shortcuts home and then back to the cells they already show. The
// hold covers only the preview shown at release, so a newer drag's preview
// clears and stays as usual.
async function holdShortcutMovePreview(operation) {
  const held = state.shortcutMovePreview;
  held.holds += 1;
  try {
    return await operation();
  } finally {
    held.holds -= 1;
    if (state.shortcutMovePreview === held) clearShortcutMovePreview();
  }
}

// ── Grid preview ──────────────────────────────────────────────────────────
//
// While a drag or a grid size slider is active, the grid shows an icon-shaped
// slot in each cell that nothing will cover, and a size too small shows a red
// tray behind the dimmed board. The rectangle and
// the free cells come from state on every call, so the callers that change a
// drop target, a previewed move or a candidate size each call
// renderGridPreview, and the slots it already drew stay in place.

const gridPreviewSlots = new Map();
// The preview's fade-out in styles.css.
const GRID_PREVIEW_FADE_MS = 160;
let gridPreviewSettleTimer = 0;
// The rectangle last written to the preview, so moving the hidden preview onto
// the committed grid costs nothing when it is already there.
let gridPreviewRect = "";

function setGridPreviewRect(x, y, width, height) {
  const rect = `${x} ${y} ${width} ${height}`;
  if (rect === gridPreviewRect) return false;
  gridPreviewRect = rect;
  gridPreview.style.setProperty("--grid-preview-x", `${x}px`);
  gridPreview.style.setProperty("--grid-preview-y", `${y}px`);
  gridPreview.style.setProperty("--grid-preview-width", `${width}px`);
  gridPreview.style.setProperty("--grid-preview-height", `${height}px`);
  return true;
}

// Every "x:y" cell that a shortcut, a visible widget or a drop target covers.
function gridPreviewCoveredCells(tiles, searchWidget, notesWidget, targets = []) {
  const covered = new Set(tiles.map(({ x, y }) => `${x}:${y}`));
  for (const key of searchCellKeys(searchWidget)) covered.add(key);
  for (const key of notesCellKeys(notesWidget)) covered.add(key);
  for (const { x, y, width = 1, height = 1 } of targets) {
    for (let row = y; row < y + height; row += 1) {
      for (let column = x; column < x + width; column += 1) covered.add(`${column}:${row}`);
    }
  }
  return covered;
}

// The cells of a columns by rows grid that covered leaves free, in reading
// order. A size too small to keep everything shows no slots.
function gridPreviewFreeCells(columns, rows, covered) {
  const free = [];
  if (!covered) return free;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      if (!covered.has(`${x}:${y}`)) free.push({ x, y });
    }
  }
  return free;
}

// What the preview shows now, or null when nothing previews. A grid size
// preview shows its candidate at the origin it will take. A drag shows the
// committed grid, with each shortcut at its previewed cell, the dragged
// shortcuts and widget left out so the cells they leave read as free, and
// the drop targets covered.
function gridPreviewLayout() {
  const candidate = state.gridDimensionPreview?.candidate;
  if (candidate) {
    const origin = gridDimensionPreviewOrigin(candidate);
    return {
      sizing: true,
      valid: candidate.valid,
      origin,
      columns: candidate.bounds.columns,
      rows: candidate.bounds.rows,
      covered: candidate.valid
        ? gridPreviewCoveredCells(candidate.tiles, candidate.searchWidget, candidate.notesWidget)
        : null
    };
  }
  if (!state.dropPreviewKey) return null;
  const dragged = new Set(state.dragging
    ? (state.dragging.start.group || [state.dragging.tile]).map(({ id }) => id)
    : []);
  // A released slider's preview, still held while its save runs, places
  // shortcuts on the candidate grid, so a drag started meanwhile goes by the
  // committed cells instead.
  const held = state.shortcutMovePreview;
  const moves = held.holds && typeof held.origin === "function" ? new Map() : held.moves;
  const tiles = state.tiles
    .filter((tile) => !dragged.has(tile.id))
    .map((tile) => moves.get(tile.id) || tile);
  const { columns, rows } = gridBounds();
  return {
    sizing: false,
    valid: state.dropPreviewKey !== "outside",
    origin: { x: 0, y: 0 },
    columns,
    rows,
    covered: gridPreviewCoveredCells(
      tiles,
      state.searchDragging ? null : resizingWidgetPreview("search") || state.searchWidget,
      state.notesDragging ? null : resizingWidgetPreview("notes") || state.notesWidget,
      state.dropPreviewTargets
    )
  };
}

function renderGridPreview() {
  const layout = gridPreviewLayout();
  const showing = gridPreview.classList.contains("is-visible");
  if (!layout) {
    // Classes, geometry and slots stay while the preview fades out. Then the
    // hidden preview moves onto the committed grid, because one left larger
    // than the grid would still widen the board's scroll range.
    if (showing) {
      gridPreview.classList.remove("is-visible");
      clearTimeout(gridPreviewSettleTimer);
      // With reduced motion nothing fades, so nothing waits.
      if (reducedMotionQuery?.matches) settleGridPreview();
      else gridPreviewSettleTimer = setTimeout(settleGridPreview, GRID_PREVIEW_FADE_MS);
    }
    return;
  }
  clearTimeout(gridPreviewSettleTimer);
  const { cell, gap } = gridMetrics();
  const stride = cell + gap;
  // A preview that appears eases from the committed grid with the shortcuts,
  // which start there too. One that comes back while a cancelled scrub's
  // preview is still fading takes its rectangle at once instead of easing from
  // that stale one.
  const placing = !showing && gridPreviewRect !== committedGridPreviewRect(stride, gap);
  if (placing) gridPreview.classList.add("is-placing");
  setGridPreviewRect(
    layout.origin.x - gap / 2,
    layout.origin.y - gap / 2,
    layout.columns * stride,
    layout.rows * stride
  );
  gridPreview.classList.toggle("is-invalid", !layout.valid);
  gridPreview.classList.toggle("is-sizing", layout.sizing);
  if (layout.sizing) {
    gridPreviewColumns.textContent = String(layout.columns);
    gridPreviewRows.textContent = String(layout.rows);
    gridPreviewWarning.hidden = layout.valid;
    placeGridPreviewSize(layout, stride, gap);
  }
  renderGridPreviewSlots(gridPreviewFreeCells(layout.columns, layout.rows, layout.covered));
  if (placing) {
    // Reading the property applies the rectangle before transitions return.
    getComputedStyle(gridPreview).getPropertyValue("--grid-preview-x");
    gridPreview.classList.remove("is-placing");
  }
  gridPreview.classList.add("is-visible");
}

// A hidden preview sits on the grid as committed. A grid size commit moves and
// resizes the grid while the released preview fades: left at its offset from
// the old grid, the fading preview would sit past a smaller grid and hold the
// board's scroll range open, so it moves at once onto the committed grid,
// which is where the preview showed it. A cancelled scrub moves it there once
// its fade ends.
function placeFadingGridPreview() {
  if (gridPreview.classList.contains("is-visible")) return;
  const { cell, gap } = gridMetrics();
  const stride = cell + gap;
  gridPreview.classList.add("is-placing");
  const moved = setGridPreviewRect(
    -gap / 2,
    -gap / 2,
    state.settings.columns * stride,
    state.settings.rows * stride
  );
  if (moved) getComputedStyle(gridPreview).getPropertyValue("--grid-preview-x");
  gridPreview.classList.remove("is-placing");
}

function committedGridPreviewRect(stride, gap) {
  return `${-gap / 2} ${-gap / 2} ${state.settings.columns * stride} ${state.settings.rows * stride}`;
}

// The size label sits centered on the preview's top edge, moved sideways only
// as far as it takes to stay in the board's visible area and clear of the
// open Settings menu, where the slider being held is.
function placeGridPreviewSize(layout, stride, gap) {
  const gridBox = grid.getBoundingClientRect();
  const boardBox = boardWrap.getBoundingClientRect();
  const width = gridPreviewSize.offsetWidth;
  const height = gridPreviewSize.offsetHeight;
  const margin = 12;
  const center = gridBox.left + layout.origin.x - gap / 2 + layout.columns * stride / 2;
  const middle = gridBox.top + layout.origin.y - gap / 2;
  let spans = [[
    Math.max(boardBox.left, 0) + margin,
    Math.min(boardBox.right, document.documentElement.clientWidth) - margin
  ]];
  const menuBox = settingsMenu.hidden ? null : settingsMenu.getBoundingClientRect();
  if (menuBox && menuBox.top < middle + height / 2 && menuBox.bottom > middle - height / 2) {
    spans = spans.flatMap(([start, end]) => [
      [start, Math.min(end, menuBox.left - margin)],
      [Math.max(start, menuBox.right + margin), end]
    ]);
  }
  let best = null;
  for (const [start, end] of spans) {
    if (end - start < width) continue;
    const placed = Math.min(Math.max(center, start + width / 2), end - width / 2);
    if (!best || Math.abs(placed - center) < Math.abs(best - center)) best = placed;
  }
  const shift = best === null ? 0 : Math.round(best - center);
  gridPreviewSize.style.setProperty("--grid-preview-size-shift", `${shift}px`);
}

// A preview from a view that is going away, as on a profile switch, goes
// with it instead of fading over the view that replaces it.
function hideGridPreviewNow() {
  if (gridPreviewLayout()) return;
  clearTimeout(gridPreviewSettleTimer);
  gridPreview.classList.add("is-hiding");
  gridPreview.classList.remove("is-visible", "is-invalid", "is-sizing");
  settleGridPreview();
  getComputedStyle(gridPreviewTray).opacity;
  gridPreview.classList.remove("is-hiding");
}

// Once the fade ends, nothing of the preview may reach past the committed
// grid: the preview moves onto it, and the slots go, because a cancelled
// scrub's slots sit in cells the grid no longer has. The next preview draws
// its own.
function settleGridPreview() {
  if (gridPreview.classList.contains("is-visible")) return;
  renderGridPreviewSlots([]);
  placeFadingGridPreview();
}

// Keeps the slot of each cell that stays free, so only newly freed cells
// fade in, and removes the slots of cells that become covered.
function renderGridPreviewSlots(cells) {
  const keys = new Set(cells.map(({ x, y }) => `${x}:${y}`));
  for (const [key, slot] of gridPreviewSlots) {
    if (keys.has(key)) continue;
    slot.remove();
    gridPreviewSlots.delete(key);
  }
  for (const { x, y } of cells) {
    const key = `${x}:${y}`;
    if (gridPreviewSlots.has(key)) continue;
    const slot = document.createElement("span");
    slot.className = "grid-preview-slot";
    slot.style.setProperty("--slot-x", String(x));
    slot.style.setProperty("--slot-y", String(y));
    gridPreviewSlotLayer.append(slot);
    gridPreviewSlots.set(key, slot);
  }
}

// A target that goes away fades out, as when a link drag leaves the window.
// When a drag of a shortcut or widget ends, the held item drops below the
// target's layer at the moment it lands on it or starts back from it, so the
// target goes at once instead of fading over that item (landed: true).
function clearDropPreview({ landed = false } = {}) {
  state.dropPreviewKey = "";
  state.dropPreviewTargets = [];
  if (landed) grid.classList.add("is-drop-landing");
  grid.classList.remove(
    "is-drop-previewing",
    "has-drop-target",
    "has-invalid-drop-target"
  );
  if (landed) {
    // Reading the style applies the hidden target before its fade returns.
    getComputedStyle(grid, "::after").opacity;
    grid.classList.remove("is-drop-landing");
  }
  // Retain the last geometry while the pseudo-element fades out. Clearing
  // these variables here would briefly move the still-visible target to 0,0.
  groupDropPreview.replaceChildren();
  groupDropPreview.classList.remove("is-invalid");
  clearShortcutMovePreview();
  // A held move preview keeps its shortcuts in place, but the drag is over.
  renderGridPreview();
}

// ── Shortcut selection ────────────────────────────────────────────────────
//
// Holding the selection chord (Cmd+Option on macOS, Ctrl+Alt elsewhere) lets
// the pointer select shortcuts; releasing it keeps the selection. A plain
// click ends the selection and otherwise does what it always does, and a plain
// drag from a selected shortcut moves the whole group.

function currentPlatform() {
  return globalThis.navigator?.userAgentData?.platform || globalThis.navigator?.platform || "";
}

function selectionChordFrom(event) {
  return isSelectionChord(event, currentPlatform());
}

// On Windows and Linux, AltGr reports Ctrl+Alt while someone types into a
// field. Showing selection feedback there would flicker circles over the grid
// on every accented character, so a focused field suppresses the feedback.
// Clicks with the chord still select.
function selectionFeedbackAllowed() {
  return /mac/i.test(currentPlatform()) || !isEditableKeyboardTarget(document.activeElement);
}

function updateSelectionChordHeld(event) {
  setSelectionChordHeld(selectionChordFrom(event) && selectionFeedbackAllowed());
  setOpenInWindowShown(Boolean(event.shiftKey));
}

// Shift turns Open into "open in a new window"; its glyph says so while Open
// is hovered or focused. It follows the same key and pointer events as the
// chord feedback, so it tracks exactly what a click would do.
function setOpenInWindowShown(shown) {
  openSelectionButton.classList.toggle("opens-window", shown);
}

function setSelectionChordHeld(held) {
  if (state.selectionChordHeld === held) return;
  state.selectionChordHeld = held;
  boardWrap.classList.toggle("is-selection-armed", held);
}

function selectedTileIds() {
  return [...state.selection.keys()];
}

function setSelection(ids, { announce = true } = {}) {
  const next = new Map();
  for (const id of ids) {
    const tile = findTile(id);
    if (tile) next.set(id, positionKey(tile.x, tile.y));
  }
  const changed = next.size !== state.selection.size
    || [...next.keys()].some((id) => !state.selection.has(id));
  state.selection = next;
  clearNewShortcuts(next.keys());
  renderSelection();
  if (changed && announce) selectionStatus.textContent = selectionCountMessage(next.size);
}

function clearSelection(options) {
  if (state.selection.size) setSelection([], options);
}

function toggleTileSelection(id) {
  const ids = new Set(state.selection.keys());
  if (ids.has(id)) ids.delete(id);
  else ids.add(id);
  setSelection(ids);
}

// Records where selected shortcuts now are, after a move this tab made on
// purpose (a group move or its Undo).
function recordSelectionPositions() {
  setSelection(selectedTileIds(), { announce: false });
}

// Screen readers hear "Selected" and "New" or "Moved" after a shortcut's name.
function syncTileDescription(element) {
  const link = tileChild(element, ".tile-link");
  const descriptions = [];
  if (element.classList.contains("is-selected")) descriptions.push("tileSelectedDescription");
  if (element.classList.contains("is-new")) descriptions.push("tileNewDescription");
  if (element.classList.contains("is-moved")) descriptions.push("tileMovedDescription");
  if (descriptions.length) link.setAttribute("aria-describedby", descriptions.join(" "));
  else link.removeAttribute("aria-describedby");
}

// A box drag previews its result without committing it.
function renderSelection(shown = state.selection) {
  for (const [id, element] of tileElements) {
    const selected = shown.has(id);
    if (element.classList.contains("is-selected") === selected) continue;
    element.classList.toggle("is-selected", selected);
    syncTileDescription(element);
  }
  // A box in progress shows its result; the live region announces only the
  // committed selection.
  const count = state.selection.size;
  selectionCount.textContent = shown.size ? `${shown.size} selected` : "";
  if (!count && selectionBar.contains(document.activeElement)) {
    // Hiding the focused Delete button would drop focus to the page.
    (shortcutUndoNotification.hidden ? gridTabStopLink() : shortcutUndoButton)
      ?.focus({ preventScroll: true });
  }
  selectionBar.hidden = !count;
  if (!count && copyToMenu.dataset.source === "selection") closeCopyToMenu();
  // Its count would no longer match what Open would open.
  if (!count && openSelectionDialog.open) openSelectionDialog.close();
  document.body.classList.toggle("has-shortcut-selection", count > 0);
  syncTour();
}

// A selection must not outlive a change it did not make. When another tab, a
// widget drop or resize, or a grid change removes or moves a selected
// shortcut, the whole selection ends rather than covering other cells.
function syncSelectionWithTiles() {
  if (!state.selection.size) return;
  for (const [id, key] of state.selection) {
    const tile = findTile(id);
    const at = tile && positionKey(tile.x, tile.y);
    if (!tile || (at !== key && at !== state.selectionGroupMoveTargets?.get(id))) {
      clearSelection();
      return;
    }
  }
  renderSelection(state.selectionGesture?.preview || state.selection);
}

function gridPoint(event) {
  const bounds = grid.getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
}

function pointerTravel(fromX, fromY, event) {
  return Math.abs(event.clientX - fromX) + Math.abs(event.clientY - fromY);
}

// Runs in the capture phase on the board, before tile drags and panning.
function handleSelectionPointerDown(event) {
  if (event.button !== 0 || !event.isPrimary) return;
  state.selectionPress = null;
  if (state.dragging || state.searchDragging || state.notesDragging || state.widgetResizing || state.selectionGesture) return;
  if (event.target.closest(".control-bar, .empty-profile-hint button")) return;
  const tileElement = event.target.closest(".tile");
  const tileId = tileElement && findTile(tileElement.dataset.id) ? tileElement.dataset.id : null;
  if (selectionChordFrom(event)) {
    // No focus change, text selection, tile drag, widget drag, or pan.
    event.preventDefault();
    event.stopPropagation();
    // Preventing the press also keeps focus where it was. A field left focused
    // would take Delete and Escape as text edits, so selecting leaves it. AltGr
    // typing makes no pointer presses, so this never interrupts typing.
    const focused = document.activeElement;
    if (isEditableKeyboardTarget(focused) && !focused.contains(event.target)) focused.blur();
    // Cmd/Ctrl+C copies highlighted page text before a selection, so an old
    // highlight must not outlast the start of one.
    if (!isEditableKeyboardTarget(document.activeElement)) document.getSelection()?.removeAllRanges();
    if (selectionFeedbackAllowed()) setSelectionChordHeld(true);
    startSelectionGesture(event, tileId, !tileElement && !event.target.closest(".search-widget, .notes-widget"));
    return;
  }
  if (!state.selection.size || event.target.closest(".search-widget, .notes-widget")) return;
  state.selectionPress = {
    kind: "plain", pointerId: event.pointerId, x: event.clientX, y: event.clientY, tileId
  };
  // A drag from an unselected shortcut moves only that shortcut.
  if (tileId && !state.selection.has(tileId)) clearSelection();
}

// Runs in the capture phase, so a chord click can keep a link from opening
// and the shortcut menu button from opening the editor. A plain click ends the
// selection and otherwise does what it always does.
function handleSelectionClick(event) {
  const press = state.selectionPress;
  // Keyboard activation reports no matching pointer and is left alone.
  if (!press || event.pointerId !== press.pointerId) return;
  state.selectionPress = null;
  if (press.kind === "chord") {
    event.preventDefault();
    event.stopImmediatePropagation();
    return;
  }
  // A drag or pan ends with a click too, even one dropped back where it
  // started; those keep the selection.
  if (press.moved || pointerTravel(press.x, press.y, event) > TILE_DRAG_THRESHOLD) return;
  clearSelection();
}

function startSelectionGesture(event, tileId, onEmptySpace) {
  state.selectionPress = { kind: "chord", pointerId: event.pointerId };
  state.selectionGesture = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    // Auto-scroll reads where the gesture started from these, as for a drag.
    pointerX: event.clientX,
    pointerY: event.clientY,
    origin: gridPoint(event),
    tileId,
    onEmptySpace,
    additive: event.shiftKey,
    base: new Set(state.selection.keys()),
    moved: false,
    preview: null
  };
  document.addEventListener("pointermove", handleSelectionGestureMove, { passive: true });
  document.addEventListener("pointerup", handleSelectionGestureUp);
  document.addEventListener("pointercancel", cancelSelectionGesture);
}

function handleSelectionGestureMove(event) {
  const gesture = state.selectionGesture;
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  gesture.clientX = event.clientX;
  gesture.clientY = event.clientY;
  if (!gesture.moved) {
    if (pointerTravel(gesture.startX, gesture.startY, event) <= TILE_DRAG_THRESHOLD) return;
    gesture.moved = true;
    closeFlyoutsForDrag();
    selectionMarquee.hidden = false;
  }
  // The box's start is a grid point, so it stays put while the board scrolls
  // and the box grows to the pointer, here or on a replay after a scroll.
  trackDragAutoScroll(gesture, event.clientX, event.clientY);
  updateSelectionBox(gesture, event);
}

function updateSelectionBox(gesture, pointer) {
  const point = gridPoint(pointer);
  const box = { x1: gesture.origin.x, y1: gesture.origin.y, x2: point.x, y2: point.y };
  selectionMarquee.style.left = `${Math.min(box.x1, box.x2)}px`;
  selectionMarquee.style.top = `${Math.min(box.y1, box.y2)}px`;
  selectionMarquee.style.width = `${Math.abs(box.x2 - box.x1)}px`;
  selectionMarquee.style.height = `${Math.abs(box.y2 - box.y1)}px`;
  gesture.preview = selectionAfterBox(gesture.base, tilesInBox(state.tiles, box, gridMetrics()), gesture.additive);
  renderSelection(gesture.preview);
}

function handleSelectionGestureUp(event) {
  const gesture = state.selectionGesture;
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  // A wheel or auto-scroll step may have moved the board since the last
  // replay, so the box is measured once more at the pointer's last position.
  if (gesture.moved) updateSelectionBox(gesture, { clientX: gesture.clientX, clientY: gesture.clientY });
  stopSelectionGesture();
  if (gesture.moved) setSelection(gesture.preview || []);
  else if (gesture.tileId && findTile(gesture.tileId)) toggleTileSelection(gesture.tileId);
  // Like a box around nothing: it clears the selection unless Shift adds to it.
  else if (gesture.onEmptySpace && !gesture.additive) clearSelection();
  updateSelectionChordHeld(event);
}

function cancelSelectionGesture(event) {
  const gesture = state.selectionGesture;
  if (!gesture || (event?.pointerId !== undefined && event.pointerId !== gesture.pointerId)) return;
  stopSelectionGesture();
  renderSelection();
}

function stopSelectionGesture() {
  document.removeEventListener("pointermove", handleSelectionGestureMove);
  document.removeEventListener("pointerup", handleSelectionGestureUp);
  document.removeEventListener("pointercancel", cancelSelectionGesture);
  selectionMarquee.hidden = true;
  state.selectionGesture = null;
  stopDragAutoScroll();
}

function handleSelectionKeyup(event) {
  updateSelectionChordHeld(event);
}

function handleSelectionPointerMove(event) {
  if (event.pointerType !== "touch") updateSelectionChordHeld(event);
  const press = state.selectionPress;
  if (press?.kind === "plain" && press.pointerId === event.pointerId && !press.moved
    && pointerTravel(press.x, press.y, event) > TILE_DRAG_THRESHOLD) {
    press.moved = true;
  }
}

function releaseSelectionChord() {
  setSelectionChordHeld(false);
  setOpenInWindowShown(false);
  cancelSelectionGesture();
}

function selectionShortcutsBlocked(event) {
  return event.defaultPrevented
    || event.isComposing
    || isEditableKeyboardTarget(event.target)
    || document.querySelector("dialog[open]")
    || !settingsMenu.hidden
    || !profilesMenu.hidden
    || !widgetsMenu.hidden
    || !searchProviderMenu.hidden
    || !copyToMenu.hidden
    || state.dragging
    || state.searchDragging
    || state.notesDragging
    || state.widgetResizing
    || state.selectionGesture;
}

function handleSelectionKeydown(event) {
  updateSelectionChordHeld(event);
  if (event.key === "Enter" && !event.repeat && selectionChordFrom(event)) {
    const tileElement = event.target.closest?.(".tile");
    if (!tileElement || !findTile(tileElement.dataset.id) || selectionShortcutsBlocked(event)) return;
    event.preventDefault();
    toggleTileSelection(tileElement.dataset.id);
    return;
  }
  if (!state.selection.size || selectionShortcutsBlocked(event)) return;
  if (event.key === "Escape") {
    event.preventDefault();
    clearSelection();
  } else if ((event.key === "Delete" || event.key === "Backspace") && !event.repeat) {
    event.preventDefault();
    void deleteSelectedShortcuts().catch(reportStorageChangeError);
  }
}

// Opens every selected shortcut in a background tab, in reading order, right
// after Lia's tab, the way Cmd/Ctrl-click opens one. With Shift, as with a
// Shift-click on a link, they open together in a new window instead. Like a
// click, this is ordinary navigation: it needs no online-features consent and
// Lia itself requests nothing. The selection and the view stay as they are.
async function openSelectedShortcuts(event) {
  if (state.selectionOpening || !state.selection.size) return;
  state.selectionOpening = true;
  // Read now: the confirmation's own click must not change the choice.
  const inWindow = Boolean(event?.shiftKey);
  try {
    const count = state.selection.size;
    if (count > OPEN_SELECTION_CONFIRM_LIMIT && !await confirmOpenSelection(count, event, { inWindow })) {
      openSelectionButton.focus({ preventScroll: true });
      return;
    }
    // A change elsewhere while the dialog was open ends the selection.
    clearNewShortcuts(selectedTileIds());
    const urls = selectedInReadingOrder(state.tiles, selectedTileIds())
      .map((tile) => normalizeUrl(tile.url))
      .filter((url) => isSupportedShortcutUrl(url));
    if (!urls.length) return;
    let opened = 0;
    await withControlsDisabled([openSelectionButton], async () => {
      opened = await (inWindow ? openWindow(urls) : openTabsAfterLia(urls));
    });
    const message = openResultMessage(opened, urls.length, { inWindow });
    if (opened === urls.length) selectionStatus.textContent = message;
    else showProblemNotification(message);
    if (!openSelectionButton.closest("[hidden]")) openSelectionButton.focus({ preventScroll: true });
  } finally {
    state.selectionOpening = false;
  }
}

function confirmOpenSelection(count, event, { inWindow }) {
  return new Promise((resolve) => {
    rememberDialogOpener(openSelectionDialog, event, openSelectionButton);
    openSelectionTitle.textContent = `Open ${count} shortcuts in ${inWindow ? "a new window" : "new tabs"}?`;
    // Escape and the backdrop close without a value; a stale one must not
    // count as Open.
    openSelectionDialog.returnValue = "";
    openSelectionDialog.addEventListener("close", () => {
      resolve(openSelectionDialog.returnValue === "open");
    }, { once: true });
    showModalDialog(openSelectionDialog, { focus: openSelectionDialog.querySelector("button[value='cancel']") });
  });
}

// Returns how many tabs opened. Stops at the first failure without retrying,
// so the tabs that opened stay and none open out of order.
async function openTabsAfterLia(urls) {
  // Without Lia's own tab, Chrome places each tab at the end of the window.
  const lia = await chrome.tabs.getCurrent().catch(() => null);
  const placement = (offset) => (lia && Number.isInteger(lia.index)
    ? { windowId: lia.windowId, index: lia.index + 1 + offset, openerTabId: lia.id }
    : {});
  let opened = 0;
  for (const url of urls) {
    try {
      await chrome.tabs.create({ url, active: false, ...placement(opened) });
    } catch (error) {
      console.warn("Lia could not open a selected shortcut", error);
      break;
    }
    opened += 1;
  }
  return opened;
}

// One call creates the window with every tab, in order, so it opens all of
// them or none. Like a Shift-clicked link, the new window comes to the front.
async function openWindow(urls) {
  try {
    await chrome.windows.create({ url: urls, focused: true });
    return urls.length;
  } catch (error) {
    console.warn("Lia could not open the selected shortcuts in a new window", error);
    return 0;
  }
}

async function deleteSelectedShortcuts() {
  if (state.selectionDeleting || !state.selection.size) return;
  state.selectionDeleting = true;
  const fromBar = selectionBar.contains(document.activeElement);
  try {
    // Refocuses the bar's Delete button if the delete fails or is canceled.
    await withControlsDisabled([deleteSelectionButton], async () => {
      await state.groupMoveOperation;
      await deleteSelectedShortcutsNow();
    });
  } finally {
    state.selectionDeleting = false;
  }
  // The bar hides once its shortcuts are gone; the toast's Undo takes focus.
  if (fromBar && selectionBar.hidden && !shortcutUndoNotification.hidden) {
    shortcutUndoButton.focus({ preventScroll: true });
  }
}

async function deleteSelectedShortcutsNow() {
  const profileId = state.activeProfileId;
  const ids = new Set(state.selection.keys());
  const deleted = state.tiles
    .map((tile, index) => ({ tile, index }))
    .filter(({ tile }) => ids.has(tile.id));
  if (!deleted.length) return;
  const refs = [...new Set(deleted.map(({ tile }) => tile.image).filter(isProfileAssetRef))];
  const assetSnapshots = [];
  for (const ref of refs) assetSnapshots.push(await captureShortcutUndoAsset(ref, deleted.length));
  const retainIf = () => state.activeProfileId === profileId
    && deleted.every(({ tile }) => findTile(tile.id) === tile);
  if (!retainIf()) return;
  const saved = await saveTiles(state.tiles.filter((tile) => !ids.has(tile.id)), { retainIf });
  if (saved === false || state.activeProfileId !== profileId
      || state.tiles.some((tile) => ids.has(tile.id))) return;
  const focusInDeleted = deleted.some(({ tile }) => tileElements.get(tile.id)?.contains(document.activeElement));
  updateGridLayout();
  showShortcutUndoNotification(deleted, profileId, assetSnapshots);
  clearSelection({ announce: false });
  for (const { tile } of deleted) removeRenderedTile(tile.id);
  if (focusInDeleted) shortcutUndoButton.focus({ preventScroll: true });
  for (const ref of refs) scheduleProfileAssetCleanup(ref);
}

function reservedWidgetCells(profile = state) {
  return new Set([...searchCellKeys(profile.searchWidget), ...notesCellKeys(profile.notesWidget)]);
}

function groupDropOffset(drag, dx, dy) {
  const { target } = evaluateTileDrop(drag.tile, drag.start, dx, dy, new Set());
  return target ? { x: target.x - drag.start.tileX, y: target.y - drag.start.tileY } : null;
}

function updateGroupDropPreview(drag, dx, dy) {
  const offset = groupDropOffset(drag, dx, dy);
  const key = offset ? `${offset.x}:${offset.y}` : "outside";
  if (key === state.dropPreviewKey) return;
  state.dropPreviewKey = key;
  const drop = offset && prepareGroupDrop(
    state.tiles, drag.start.group.map(({ id }) => id), offset, drag.start.searchCells, gridBounds()
  );
  grid.classList.add("is-drop-previewing");
  groupDropPreview.classList.toggle("is-invalid", !drop?.valid);
  const { columns, rows } = gridBounds();
  const targets = (drop?.targets || []).filter(({ x, y }) => x >= 0 && y >= 0 && x < columns && y < rows);
  state.dropPreviewTargets = targets;
  while (groupDropPreview.children.length < targets.length) {
    groupDropPreview.append(document.createElement("span"));
  }
  positionDropTargets();
  // One selected shortcut dropped on another is a swap, which shows no
  // preview, like an unselected one.
  const previewed = drop?.valid && drag.start.group.length > 1;
  const displacedIds = new Set(previewed ? drop.displacedIds : []);
  previewShortcutMoves(previewed ? drop.tiles.filter((tile) => displacedIds.has(tile.id)) : []);
}

function restoreGroupDragPositions(group) {
  for (const { id } of group) {
    const tile = findTile(id);
    if (tile) renderTile(tile, { forcePosition: true });
  }
}

function finishGroupDrop(drag, dx, dy) {
  const operation = persistGroupDrop(drag, dx, dy);
  // Delete waits for a move still saving, so it acts on the moved shortcuts
  // instead of finding them changed and doing nothing.
  state.groupMoveOperation = operation.catch(() => undefined);
  return operation;
}

async function persistGroupDrop(drag, dx, dy) {
  const ids = drag.start.group.map(({ id }) => id);
  const offset = groupDropOffset(drag, dx, dy);
  const drop = offset && prepareGroupDrop(state.tiles, ids, offset, reservedWidgetCells(), gridBounds());
  if (!drop?.valid || !drop.moved) return restoreGroupDragPositions(drag.start.group);
  const profileId = state.activeProfileId;
  let before = null;
  try {
    const committed = await persistWidgetLayout((profile) => {
      const queued = prepareGroupDrop(
        profile.tiles, ids, offset, reservedWidgetCells(profile), sanitizeSettings(profile.settings)
      );
      if (!queued?.valid || !queued.moved) return null;
      before = widgetLayoutOf(profile);
      // Lets a render that runs before this continuation keep the selection.
      state.selectionGroupMoveTargets = new Map(queued.targets.map(({ id, x, y }) => [id, positionKey(x, y)]));
      return { tiles: queued.tiles };
    });
    if (!committed || state.activeProfileId !== profileId) {
      restoreGroupDragPositions(drag.start.group);
      return;
    }
    recordSelectionPositions();
    renderTiles();
    restoreGroupDragPositions(drag.start.group);
    offerLayoutUndo("shortcuts", before, widgetLayoutOf(state.activeProfile), profileId, {
      groupIds: ids, keyboard: drag.keyboard
    });
  } catch (error) {
    restoreGroupDragPositions(drag.start.group);
    throw error;
  } finally {
    state.selectionGroupMoveTargets = null;
  }
}

// ── Keyboard on the grid ──────────────────────────────────────────────────
//
// Arrow keys go from one shortcut to the next, so the whole grid is one Tab
// stop, followed by that shortcut's three-dot button. Shift with the arrows
// holds the focused shortcut, the selection it belongs to, a widget from its
// three-dot button, or a profile from its handle. Letting go of Shift drops
// it. A held item is an ordinary drag (state.dragging, searchDragging,
// notesDragging or profileDragging) marked `keyboard`, so previews, drops,
// Undo, and every guard that waits for a drag treat it like one from a pointer.

// The shortcut Tab reaches, and its cell, which outlives it.
let gridTabStopId = null;
let gridTabStopCell = null;
// The column Up and Down aim for, kept while they pass through rows that are
// shorter there.
let gridColumnGoal = null;
// Keys pressed while a dropped item saves. They run once its new place is
// committed, so quick presses act on what the board shows.
let gridDropSaving = false;
let queuedGridKeys = [];
let gridMoveHintGiven = false;
const GRID_MOVED_BACK = "Back where it was.";

function gridTabStopLink() {
  const element = gridTabStopId && tileElements.get(gridTabStopId);
  return element ? tileChild(element, ".tile-link") : null;
}

function forgetGridTabStop() {
  setGridTabStop(null);
  gridTabStopCell = null;
}

function setGridTabStop(tile) {
  const setReachable = (id, reachable) => {
    const element = id && tileElements.get(id);
    if (!element) return;
    tileChild(element, ".tile-link").tabIndex = reachable ? 0 : -1;
    tileChild(element, ".tile-edit").tabIndex = reachable ? 0 : -1;
  };
  if (gridTabStopId !== tile?.id) setReachable(gridTabStopId, false);
  gridTabStopId = tile?.id || null;
  if (!tile) return;
  gridTabStopCell = { x: tile.x, y: tile.y };
  setReachable(tile.id, true);
}

// Runs after every render, because the stop can move, leave, or come back as
// a new element.
function syncGridTabStop() {
  setGridTabStop(findTile(gridTabStopId) || nearestShortcut(state.tiles, gridTabStopCell));
}

function handleGridFocusIn(event) {
  const element = event.target.closest(".tile");
  const tile = element && findTile(element.dataset.id);
  if (tile) setGridTabStop(tile);
}

// What the arrow keys act on for a focused element: { kind, rect, id }, or null.
function gridItemFor(target) {
  const tile = findTile(target?.closest?.(".tile")?.dataset.id);
  if (tile) return { kind: "shortcut", id: tile.id, rect: { x: tile.x, y: tile.y } };
  if (target === searchConfigButton) return { kind: "search", rect: searchWidgetRect(state.searchWidget) };
  if (target === notesConfigButton) return { kind: "notes", rect: notesWidgetRect(state.notesWidget) };
  return null;
}

function keyboardDrag() {
  return [state.dragging, state.searchDragging, state.notesDragging].find((drag) => drag?.keyboard) || null;
}

function gridKeysBlocked(event) {
  return event.defaultPrevented
    || document.querySelector("dialog[open]")
    || !searchProviderMenu.hidden
    || !copyToMenu.hidden
    || state.dragging
    || state.searchDragging
    || state.notesDragging
    || state.widgetResizing
    || state.selectionGesture
    || state.gridDimensionPreview;
}

function handleGridKeydown(event) {
  if (event.isComposing || event.keyCode === 229) return;
  const profileHandle = event.target.closest?.(".profile-drag-handle");
  const profile = state.profileDragging;
  if (keyboardDrag() || (profile?.keyboard && !profile.settling)) return handleHeldItemKeydown(event);
  if (gridDropSaving) return queueGridKey(event);
  const press = gridKey(event);
  if (!press || gridKeysBlocked(event)) return;
  if (profileHandle) {
    if (!press.moving || state.profileDragging || !["up", "down"].includes(press.to)) return;
    event.preventDefault();
    stepHeldProfile(press.to, profileHandle);
    return;
  }
  if (runGridKey(press, event.target)) event.preventDefault();
}

// Keeps a key pressed while a drop saves, so it acts on the saved board.
function queueGridKey(event) {
  if (event.key === "Escape" || event.key === "Tab") return dropQueuedGridKeys();
  // A field or slider used meanwhile keeps its own arrows.
  const { target } = event;
  if (!target.closest?.(".profile-drag-handle") && !gridItemFor(target) && target !== document.body) return;
  const press = gridKey(event);
  // Enter and Space drop what the waiting keys hold, as they do otherwise.
  const drops = !press && queuedGridKeys.length && (event.key === "Enter" || event.key === " ");
  if ((!press && !drops) || gridKeysBlocked(event)) return;
  event.preventDefault();
  queuedGridKeys.push(press ? () => runQueuedGridKey(press) : dropHeldItem);
}

function runQueuedGridKey(press) {
  if (!keyboardDrag() && !state.profileDragging?.keyboard) runGridKey(press, document.activeElement);
  else if (press.moving) stepHeldItem(press.to);
  else {
    dropHeldItem();
    queuedGridKeys.unshift(() => runQueuedGridKey(press));
  }
}

function stepHeldItem(direction) {
  if (state.profileDragging?.keyboard) stepHeldProfile(direction);
  else stepHeldGridItem(direction);
}

// Returns whether the key belongs to the board from this element.
function runGridKey({ to, moving }, target) {
  const item = gridItemFor(target);
  if (moving) {
    if (target?.closest?.(".profile-drag-handle")) return stepHeldProfile(to, target.closest(".profile-drag-handle"));
    return Boolean(item) && holdGridItem(item, to);
  }
  if (!item) return enterGrid(to, target);
  const next = to === "home" || to === "end"
    ? rowEndShortcut(state.tiles, item.rect.y, to)
    : nextShortcutFrom(item, to);
  if (next) focusGridShortcut(next);
  return true;
}

function nextShortcutFrom(item, to) {
  const vertical = to === "up" || to === "down";
  // A widget's three-dot button sits at its right end.
  const column = gridColumnGoal && gridColumnGoal.id === item.id
    ? gridColumnGoal.column
    : item.rect.x + (item.rect.width || 1) - 1;
  const next = nextShortcut(state.tiles, item.rect, to, column);
  if (next) gridColumnGoal = vertical ? { id: next.id, column } : null;
  return next;
}

// With nothing focused, an arrow starts at the grid's Tab stop. From an empty
// Search box, Up and Down go to the nearest shortcut above or below; with text
// in it, every key stays the box's own.
function enterGrid(to, target) {
  let next = null;
  if (to === "home" || to === "end") return false;
  if (target === searchInput) {
    if (searchInput.value || to === "left" || to === "right") return false;
    const rect = searchWidgetRect(state.searchWidget);
    next = nextShortcut(state.tiles, rect, to, rect.x + Math.floor(rect.width / 2));
  } else if (!target || target === document.body || target === document.documentElement) {
    if (!settingsMenu.hidden || !profilesMenu.hidden || !widgetsMenu.hidden) return false;
    next = findTile(gridTabStopId);
  }
  if (next) focusGridShortcut(next);
  return Boolean(next);
}

function focusGridShortcut(tile) {
  const element = tileElements.get(tile.id);
  if (!element) return;
  tileChild(element, ".tile-link").focus({ preventScroll: true });
  revealGridCells(tile);
}

// Scrolls a grid larger than the window just enough to show these cells, or
// where they don't fit, the `focus` cell among them, which for a widget is the
// one beside its three-dot button. It works from cells, because a held item may
// still be sliding to its own, and it jumps, because a smooth scroll falls
// behind a held key.
function revealGridCells({ x, y, width = 1, height = 1 }, focus = { x: x + width - 1, y }) {
  const { cell, gap } = gridMetrics();
  const stride = cell + gap;
  const board = boardWrap.getBoundingClientRect();
  const origin = grid.getBoundingClientRect();
  const travel = (start, size, boardStart, boardSize) => {
    const before = start - gap - boardStart;
    const after = start + size + gap - boardStart - boardSize;
    return before < 0 ? before : Math.min(Math.max(after, 0), before);
  };
  const reveal = (start, count, focused, boardStart, boardSize) => (count * stride + gap > boardSize
    ? travel(start + focused * stride, cell, boardStart, boardSize)
    : travel(start, count * stride - gap, boardStart, boardSize));
  const left = reveal(origin.left + x * stride, width, focus.x - x, board.left, boardWrap.clientWidth);
  const top = reveal(origin.top + y * stride, height, focus.y - y, board.top, boardWrap.clientHeight);
  if (left || top) boardWrap.scrollBy({ left, top, behavior: "instant" });
}

// A held item that goes back home may have left the board scrolled away from it.
function revealFocusedGridItem() {
  const item = gridItemFor(document.activeElement);
  if (item) revealGridCells(item.rect);
}

function handleHeldItemKeydown(event) {
  // The Escape handlers cancel it, as they do a pointer's drag.
  if (event.key === "Shift" || event.key === "Escape") return;
  if (event.key === "Tab") {
    cancelGridDrags();
    cancelProfileDrag();
    return;
  }
  const press = gridKey(event);
  if (press?.moving) {
    event.preventDefault();
    stepHeldItem(press.to);
    return;
  }
  // Enter and Space drop it, rather than open what is held. An arrow without
  // Shift means the page never heard Shift go up.
  if (!press && event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  dropHeldItem();
  if (press) queuedGridKeys.push(() => runQueuedGridKey(press));
}

function handleGridKeyup(event) {
  if (event.shiftKey || event.key !== "Shift") return;
  if (gridDropSaving) queuedGridKeys.push(dropHeldItem);
  else dropHeldItem();
}

function dropQueuedGridKeys() {
  queuedGridKeys = [];
}

// A press takes over from the keyboard: waiting keys must not act under it, and
// a click that puts a held item back activates nothing.
function handleGridKeyPointerDown(event) {
  dropQueuedGridKeys();
  if (!keyboardDrag()) return;
  cancelGridDrags();
  suppressCancelledDragClick(event.pointerId);
}

// Starts holding the item at its first step. A step with no room starts nothing.
function holdGridItem(item, direction) {
  const { kind, id, rect } = item;
  if (kind === "shortcut") {
    const tile = findTile(id);
    state.dragging = { tile, tileElement: tileElements.get(id), start: tileDragOrigin(tile), keyboard: true };
  } else if (kind === "search") {
    state.searchDragging = { ...widgetDragOrigin(state.searchWidget), keyboard: true };
  } else {
    state.notesDragging = { ...widgetDragOrigin(state.notesWidget), keyboard: true };
  }
  keyboardDrag().held = heldGridItem(kind, rect);
  stepHeldGridItem(direction);
  return true;
}

// What a held item covers and where it may land. `place` is the corner of its
// rectangle, which for a group spans every member.
function heldGridItem(kind, rect) {
  const bounds = gridBounds();
  if (kind !== "shortcut") {
    const search = kind === "search";
    const widget = search ? state.searchWidget : state.notesWidget;
    const dropAt = (target) => (search
      ? prepareSearchDrop(state.tiles, widget, notesCellKeys(state.notesWidget), target, bounds)
      : prepareNotesDrop(state.tiles, widget, searchCellKeys(state.searchWidget), target, bounds));
    return {
      kind,
      name: widgetName(kind),
      origin: { x: widget.x, y: widget.y },
      place: { x: widget.x, y: widget.y },
      size: { width: rect.width, height: rect.height },
      allowed: (place) => (place.x === widget.x && place.y === widget.y) || Boolean(dropAt(place)),
      displaced: (place) => dropAt(place)?.changedTiles.length || 0
    };
  }
  const { tile, start } = state.dragging;
  const members = start.group || [{ id: tile.id, tileX: tile.x, tileY: tile.y }];
  const origin = {
    x: Math.min(...members.map(({ tileX }) => tileX)),
    y: Math.min(...members.map(({ tileY }) => tileY))
  };
  const ids = members.map(({ id }) => id);
  const dropAt = ({ x, y }) => prepareGroupDrop(
    state.tiles, ids, { x: x - origin.x, y: y - origin.y }, start.searchCells, bounds
  );
  return {
    kind,
    name: groupName(tile.title || "Shortcut", members.length),
    origin,
    place: { ...origin },
    size: {
      width: Math.max(...members.map(({ tileX }) => tileX)) - origin.x + 1,
      height: Math.max(...members.map(({ tileY }) => tileY)) - origin.y + 1
    },
    // Spoken places name the focused shortcut's own cell.
    anchor: { x: tile.x - origin.x, y: tile.y - origin.y },
    single: members.length === 1,
    allowed: (place) => Boolean(dropAt(place)?.valid),
    displaced: (place) => dropAt(place)?.displacedIds?.length || 0
  };
}

function stepHeldGridItem(direction) {
  const drag = keyboardDrag();
  const { held } = drag;
  const lifted = held.kind === "shortcut" ? drag.start.moved : drag.moved;
  const next = nextPlace({ ...held.place, ...held.size }, direction, gridBounds(), held.allowed);
  if (!next) {
    gridKeyStatus.textContent = GRID_NO_ROOM[direction];
    if (!lifted) {
      // Nothing was lifted yet, so there is nothing to put back.
      state.dragging = null;
      state.searchDragging = null;
      state.notesDragging = null;
    }
    return;
  }
  if (!lifted) {
    // As for a pointer: a selected shortcut brings its selection, and holding
    // any other one ends the selection.
    if (held.kind === "shortcut" && !drag.start.group) clearSelection();
    ({ shortcut: liftTiles, search: liftSearch, notes: liftNotes })[held.kind](drag);
    gridColumnGoal = null;
  }
  held.place = next;
  showKeyboardHeldItem();
  revealGridCells({ ...next, ...held.size }, held.kind === "shortcut" ? heldPlace(held) : undefined);
  const spoken = heldPlace(held);
  const swapped = held.single ? swappedWithHeld(held) : null;
  const message = heldMessage(held.name, spoken, {
    swapsWith: swapped ? swapped.title || "a shortcut" : "",
    displaced: held.displaced(next)
  });
  gridKeyStatus.textContent = gridMoveHintGiven
    ? message : `${message} Let go of Shift to place it, or press Escape to cancel.`;
  gridMoveHintGiven = true;
}

function heldPlace({ place, anchor = { x: 0, y: 0 } }) {
  return { x: place.x + anchor.x, y: place.y + anchor.y };
}

function swappedWithHeld({ place }) {
  const { tile } = state.dragging;
  return state.tiles.find((other) => other.id !== tile.id && other.x === place.x && other.y === place.y) || null;
}

function heldOffset({ origin, place }) {
  const { cell, gap } = gridMetrics();
  return { dx: (place.x - origin.x) * (cell + gap), dy: (place.y - origin.y) * (cell + gap) };
}

function showKeyboardHeldItem() {
  const drag = keyboardDrag();
  const { held } = drag;
  const { dx, dy } = heldOffset(held);
  if (held.kind === "search") moveHeldSearch(drag, dx, dy);
  else if (held.kind === "notes") moveHeldNotes(drag, dx, dy);
  else {
    moveHeldTiles(drag, dx, dy);
    // A pointer leaves the other shortcut of a swap visible beside the held
    // one. Here the held one covers it, so it shows where it will go.
    const swapped = held.single ? swappedWithHeld(held) : null;
    if (held.single) {
      previewShortcutMoves(swapped ? [{ id: swapped.id, ...held.origin }] : []);
    }
  }
}

function dropHeldItem() {
  const profile = state.profileDragging;
  if (profile?.keyboard && !profile.settling) {
    const name = profileDisplayName(state.profiles[profile.from]);
    const place = profile.to + 1;
    const moved = profile.to !== profile.from;
    void finishKeyboardDrop(async () => {
      await releaseProfileDrag();
      if (moved && state.profiles[place - 1]?.id === profile.row.dataset.profileId) {
        gridKeyStatus.textContent = `Moved ${name} to position ${place}.`;
      } else {
        gridKeyStatus.textContent = GRID_MOVED_BACK;
      }
    });
    return;
  }
  const drag = keyboardDrag();
  if (!drag) return;
  const { held } = drag;
  const { dx, dy } = heldOffset(held);
  const swapped = held.single ? swappedWithHeld(held) : null;
  const message = placedMessage(held.name, heldPlace(held), swapped ? swapped.title || "a shortcut" : "");
  const unmoved = held.place.x === held.origin.x && held.place.y === held.origin.y;
  // When others made room, the Undo notification says what moved.
  const announced = unmoved || (!held.single && held.displaced(held.place));
  const committedPlace = () => {
    if (held.kind === "search") return state.searchWidget;
    if (held.kind === "notes") return state.notesWidget;
    return findTile(drag.tile.id);
  };
  void finishKeyboardDrop(() => holdShortcutMovePreview(async () => {
    if (held.kind === "search") {
      stopSearchDrag();
      await dropSearchAt(held.place, { keyboard: true });
    } else if (held.kind === "notes") {
      stopNotesDrag();
      await dropNotesAt(held.place, { keyboard: true });
    } else {
      stopTileDrag();
      await dropHeldTiles(drag, dx, dy);
    }
    const now = committedPlace();
    const target = heldPlace(held);
    const landed = now?.x === target.x && now.y === target.y;
    if (unmoved) gridKeyStatus.textContent = GRID_MOVED_BACK;
    else if (now && !landed) gridKeyStatus.textContent = "Move canceled.";
    else if (landed && !announced) gridKeyStatus.textContent = message;
  }));
}

async function finishKeyboardDrop(drop) {
  gridDropSaving = true;
  // The held item's instructions no longer apply.
  gridKeyStatus.textContent = "";
  try {
    await drop();
  } catch (error) {
    dropQueuedGridKeys();
    gridKeyStatus.textContent = GRID_MOVED_BACK;
    revealFocusedGridItem();
    reportStorageChangeError(error);
  } finally {
    gridDropSaving = false;
    // A queued key can start another drop, which queues the rest again.
    while (queuedGridKeys.length && !gridDropSaving) queuedGridKeys.shift()();
  }
}

// Moves a profile's row one place, as dragging its handle does.
function stepHeldProfile(direction, handle) {
  const step = { up: -1, down: 1 }[direction];
  let drag = state.profileDragging;
  if (!step || drag?.settling) return Boolean(step);
  const from = drag ? drag.to : [...profilesList.children].indexOf(handle.closest(".profile-row"));
  const to = from + step;
  if (to < 0 || to >= profilesList.children.length) {
    gridKeyStatus.textContent = GRID_NO_ROOM[direction];
    return true;
  }
  if (!drag) {
    drag = startProfileDrag(handle, { keyboard: true, canHover: false });
    liftProfileRow(drag);
    // The held row glides from place to place instead of following a pointer.
    drag.row.classList.add("is-returning");
  }
  drag.to = to;
  placeProfileRows(drag, to);
  drag.row.scrollIntoView({ block: "nearest" });
  gridKeyStatus.textContent = `${profileDisplayName(state.profiles[drag.from])}: position ${to + 1} of ${drag.rows.length}.`;
  return true;
}

function openEditor(tile = null, { focusTitle = true } = {}) {
  editorSessionId += 1;
  if (tile) clearNewShortcuts([tile.id]);
  editorMonogramColor = sanitizeMonogramColor(tile?.monogramColor);
  editorMonogramText = sanitizeMonogramText(tile?.monogramText);
  editorMonogramFill = tile?.monogramFill !== false;
  monogramTextInput.value = editorMonogramText;
  monogramTextEdit = null;
  monogramFillToggle.checked = editorMonogramFill;
  // An icon still being read for an earlier session belongs to that session.
  editorLocalIconLoading = false;
  setTileEditorSaving(false);
  cancelTitleFetch();
  const nextPosition = findOpenPosition();
  if (!tile && !nextPosition) {
    showGridFullMessage();
    return;
  }
  fields.id.value = tile?.id || "";
  delete form.dataset.restoringId;
  tileDeletedNotice.hidden = true;
  fields.title.value = tile?.title || "";
  fields.url.value = tile?.url || "";
  const hasUploadedImage = tile?.image?.startsWith("data:") || isProfileAssetRef(tile?.image);
  const isCustomUrl = tile?.image && !hasUploadedImage && !tile.image.includes("google.com/s2/favicons");
  // Only a chosen icon URL fills the field; a favicon's lookup URL is not one.
  // A shortcut saved on another source offers its last icon URL again.
  fields.image.value = isCustomUrl ? tile.image : (tile?.lastImageUrl || "");
  editorLocalIconRequestId += 1;
  editorLocalIcon = hasUploadedImage ? { image: tile.image } : null;
  void showEditorLocalIcon(editorLocalIcon);
  setImageFieldMessage(tileImageField, "");
  form.dataset.x = String(tile?.x ?? nextPosition.x);
  form.dataset.y = String(tile?.y ?? nextPosition.y);
  deleteButton.hidden = !tile?.id;
  duplicateButton.hidden = !tile?.id;
  syncCopyToControls();
  tileDialogTitle.textContent = tile?.id ? "Shortcut details" : "Add shortcut";
  saveButton.textContent = tile?.id ? "Save" : "Add";

  // Initialize icon source selection
  if (tile?.iconMode === "monogram") {
    document.getElementById("sourceMonogram").checked = true;
  } else if (hasUploadedImage || isCustomUrl) {
    document.getElementById("sourceImage").checked = true;
  } else {
    document.getElementById("sourceNone").checked = true;
  }
  updateImageSourceUI();
  editorSavedState = editorFormState();
  editorOpenedTitle = truncateCodePoints(fields.title.value.trim(), MAX_SHORTCUT_TITLE_LENGTH);
  syncEditorEdited();

  updateFaviconPreview();

  // A pointer-opened editor focuses the dialog so no field looks selected
  // before the user picks one; keyboard and Add flows start in Name.
  openDialog(focusTitle ? fields.title : dialog);
}

// ── URL Prompt (two-step add shortcut) ────────────────────────────────────

const urlPromptDialog = document.querySelector("#urlPromptDialog");
const urlPromptInput  = document.querySelector("#urlPromptInput");
const urlPromptForm   = document.querySelector("#urlPromptForm");

function openUrlPrompt(event) {
  closeSettingsMenu();
  closeProfilesMenu();
  if (!findOpenPosition()) {
    showGridFullMessage();
    return;
  }
  urlPromptInput.value = "";
  rememberDialogOpener(urlPromptDialog, event, addButton);
  showModalDialog(urlPromptDialog, { focus: urlPromptInput });
}

function closeUrlPrompt() {
  urlPromptDialog.close();
}

urlPromptForm?.addEventListener("submit", (e) => {
  e.preventDefault();
  const raw = urlPromptInput.value.trim();
  clearDialogError(urlPromptDialog);
  const problem = shortcutUrlProblem(canonicalShortcutUrl(raw), MAX_URL_LENGTH);
  if (problem) {
    setFieldError(urlPromptInput, problem);
    urlPromptInput.focus();
    return;
  }
  // Another tab can fill the grid meanwhile. Say so before this closes, so
  // the address isn't lost.
  const nextPosition = findOpenPosition();
  if (!nextPosition) {
    showGridFullMessage();
    return;
  }
  const url = normalizeUrl(raw);
  inheritDialogOpener(dialog, urlPromptDialog);
  closeUrlPrompt();

  const parsedUrl = parseUrl(url);
  const initialTitle = parsedUrl ? titleFromUrl(parsedUrl) : url;
  const faviconUrl = parsedUrl ? faviconForUrl(parsedUrl) : "";

  const syntheticTile = {
    id: "",
    title: initialTitle,
    url: url,
    image: faviconUrl,
    x: nextPosition.x,
    y: nextPosition.y
  };

  // Open editor immediately
  openEditor(syntheticTile);

  startTitleAutofill(url, parsedUrl);
});

document.querySelectorAll("[data-close-url-prompt]").forEach((btn) =>
  btn.addEventListener("click", closeUrlPrompt)
);

if (urlPromptDialog) bindDialogBackdropDismiss(urlPromptDialog, closeUrlPrompt);

function updateImageSourceUI() {
  const source = document.querySelector('input[name="imageSource"]:checked').value;
  const usesImage = source === "image";
  // The hidden field stays disabled so it cannot take part in validation or
  // submission.
  document.getElementById("tileImageField").hidden = !usesImage;
  document.getElementById("tileImage").disabled = !usesImage;
  // The character and fill also shape a favicon's fallback, but they are
  // edited only where the monogram is the chosen icon.
  monogramField.hidden = source !== "monogram";
}

function setEditorIconRefreshState(refreshState, statusMessage = "") {
  dialogIconPreview.dataset.refreshState = refreshState;
  syncEditorIconAction();
  iconRefreshStatus.textContent = statusMessage;
}

/**
 * Lets a second press on a color picker's trigger dismiss the open picker
 * instead of reopening it. The trigger is the input itself unless the picker
 * opens through showPicker() from a separate control.
 *
 * Chrome reports an open picker through :open (Chrome 133+) but fires no event
 * when it closes, so a short poll notices Escape or an outside click. A popup
 * picker closes itself before the page sees the trigger press, so the state
 * tracked before the press decides. Older versions reject :open; a second
 * press then reopens the picker as before.
 */
function createColorPickerToggle(input, trigger = input) {
  let open = false;
  let openAtPress = false;
  let watchTimer = 0;

  const sync = () => {
    try {
      open = input.matches(":open");
    } catch {
      open = false;
    }
    if (!open) clearInterval(watchTimer);
    return open;
  };
  const track = () => {
    clearInterval(watchTimer);
    if (sync()) watchTimer = setInterval(sync, 100);
  };
  // There is no hidePicker(); Chrome ends an input's color chooser when the
  // input is removed from the document.
  const close = () => {
    clearInterval(watchTimer);
    open = false;
    const focused = document.activeElement === input;
    const { parentNode, nextSibling } = input;
    input.remove();
    parentNode.insertBefore(input, nextSibling);
    if (focused) input.focus({ preventScroll: true });
  };
  const dismissed = (event) => {
    const wasOpen = event.detail > 0 ? openAtPress : open;
    openAtPress = false;
    if (!wasOpen) return false;
    event.preventDefault();
    close();
    return true;
  };

  trigger.addEventListener("pointerdown", () => {
    openAtPress = open;
  });
  // A press elsewhere, or a key that closed the picker from inside it, may have
  // just dismissed it; resample at once so a quick press on the trigger reopens it.
  document.addEventListener("pointerdown", (event) => {
    if (open && !trigger.contains(event.target)) sync();
  }, true);
  document.addEventListener("keydown", () => {
    if (open) sync();
  }, true);
  if (trigger === input) {
    // The native picker opens in the click's default action, after listeners run.
    input.addEventListener("click", (event) => {
      if (!dismissed(event)) setTimeout(track);
    });
  }
  return { dismissed, track };
}

function syncEditorIconAction() {
  const source = document.querySelector('input[name="imageSource"]:checked')?.value;
  // An empty Image field saves as the monogram, so it offers the same color.
  const emptyImage = source === "image" && !editorLocalIcon && !fields.image.value.trim();
  const usesMonogram = (source === "none" || source === "monogram" || emptyImage)
    && fallbackIconElements.has(dialogIconPreview) && !!dialogIconPreview.dataset.fallbackLetter;
  const refreshState = dialogIconPreview.dataset.refreshState;
  const refreshable = connectedFeaturesEnabled() && refreshState !== "unavailable";
  const busy = refreshState === "loading";
  const feedbackVisible = refreshState === "successful" || refreshState === "failed";
  dialogIconPreview.dataset.iconAction = usesMonogram ? "color" : "refresh";
  // A monogram without its fill has no color to change.
  dialogIconActionButton.hidden = usesMonogram && !editorMonogramFill;
  dialogIconActionButton.disabled = !usesMonogram && !refreshable;
  dialogIconActionButton.setAttribute("aria-busy", String(!usesMonogram && busy));
  dialogIconActionButton.setAttribute("aria-disabled", String(!usesMonogram && (!refreshable || busy || feedbackVisible)));
  const label = usesMonogram ? "Change monogram color" : "Refresh icon";
  dialogIconActionButton.setAttribute("aria-label", label);
  dialogIconActionButton.title = label;

  // The palette owns the main button while a favicon fallback shows. Offer a
  // retry only once the favicon has failed, not while it is still loading.
  const retryFocused = document.activeElement === dialogIconRetryButton;
  const faviconFailed = refreshState === "idle"
    && iconUrlIsBlocked(dialogIconPreview.dataset.editorRemoteIconUrl);
  dialogIconRetryButton.hidden = !(usesMonogram && source === "none" && (busy || feedbackVisible || faviconFailed));
  dialogIconRetryButton.disabled = !refreshable;
  dialogIconRetryButton.setAttribute("aria-busy", String(busy));
  dialogIconRetryButton.setAttribute("aria-disabled", String(!refreshable || busy || feedbackVisible));
  // A hidden or disabled button can't take focus, so the chosen icon source
  // keeps it instead.
  if (retryFocused && dialogIconRetryButton.hidden) {
    if (!dialogIconActionButton.hidden && !dialogIconActionButton.disabled) {
      dialogIconActionButton.focus({ preventScroll: true });
    } else {
      document.querySelector('input[name="imageSource"]:checked')?.focus({ preventScroll: true });
    }
  }
}

function resetEditorIconRefresh() {
  editorIconRefreshRequestId += 1;
  clearTimeout(editorIconRefreshFeedbackTimer);
  editorIconRefreshFeedbackTimer = 0;
  delete dialogIconPreview.dataset.editorRemoteIconUrl;
  setEditorIconRefreshState("unavailable");
}

function requestManualIconRefresh(imageUrl) {
  clearIconFailures(imageUrl);
  return queueIconRefresh(imageUrl, { allowAuxiliary: true });
}

async function handleEditorIconRefresh() {
  if (!connectedFeaturesEnabled()) return;
  const imageUrl = dialogIconPreview.dataset.editorRemoteIconUrl;
  if (!isHttpUrl(imageUrl) || dialogIconPreview.dataset.refreshState !== "idle") return;

  const requestId = ++editorIconRefreshRequestId;
  clearTimeout(editorIconRefreshFeedbackTimer);
  // A failed uncached request removes the pipeline's display marker. Restore it
  // so an explicit retry remains eligible while this preview still owns the URL.
  setRemoteIconUrl(dialogIconPreview, imageUrl);
  setEditorIconRefreshState("loading", "Refreshing icon.");
  const result = await requestManualIconRefresh(imageUrl);
  if (requestId !== editorIconRefreshRequestId
      || !dialog.open
      || dialogIconPreview.dataset.editorRemoteIconUrl !== imageUrl) return;

  if (result === "refreshed") {
    setEditorIconRefreshState("successful", "Icon refreshed.");
    editorIconRefreshFeedbackTimer = setTimeout(() => {
      if (requestId !== editorIconRefreshRequestId
          || dialogIconPreview.dataset.editorRemoteIconUrl !== imageUrl) return;
      setEditorIconRefreshState("idle");
      editorIconRefreshFeedbackTimer = 0;
    }, 1200);
    return;
  }
  if (result !== "failed") {
    setEditorIconRefreshState("idle");
    return;
  }

  setEditorIconRefreshState("failed", "Icon refresh failed. Try again.");
  editorIconRefreshFeedbackTimer = setTimeout(() => {
    if (requestId !== editorIconRefreshRequestId
        || dialogIconPreview.dataset.editorRemoteIconUrl !== imageUrl) return;
    setEditorIconRefreshState("idle");
    editorIconRefreshFeedbackTimer = 0;
  }, 1400);
}

function editorMonogram() {
  return { monogramColor: editorMonogramColor, monogramText: editorMonogramText, monogramFill: editorMonogramFill };
}

function syncEditorFallbackIcon() {
  const url = normalizeUrl(fields.url.value.trim());
  setFallbackIconIdentity(dialogIconPreview, fields.title.value, url, editorMonogram());
  // An empty box means automatic, so it shows the automatic letter muted.
  monogramTextInput.placeholder = fallbackIconFor(fields.title.value, url)?.letter || "";
}

function rememberMonogramEdit() {
  const before = monogramTextInput.value;
  monogramTextEdit = {
    before,
    start: monogramTextInput.selectionStart ?? before.length,
    end: monogramTextInput.selectionEnd ?? before.length
  };
}

function acceptMonogramTextInput() {
  const edit = monogramTextEdit;
  monogramTextEdit = null;
  if (form.dataset.saving === "true") {
    monogramTextInput.value = editorMonogramText;
    return;
  }
  const { value, selectionStart } = monogramTextInput;
  editorMonogramText = nextMonogramText(value, edit);
  if (value !== editorMonogramText) {
    // Setting the value moves the caret to the end, so put it back after what
    // was typed.
    const caret = sanitizeMonogramText(value.slice(0, selectionStart ?? value.length)).length;
    monogramTextInput.value = editorMonogramText;
    monogramTextInput.setSelectionRange(caret, caret);
  }
  syncEditorFallbackIcon();
}

async function updateFaviconPreview() {
  const previewRequestId = ++editorIconPreviewRequestId;
  clearTimeout(editorIconPreviewDebounceTimer);
  editorIconPreviewDebounceTimer = 0;
  resetEditorIconRefresh();
  syncEditorFallbackIcon();

  const selectedSource = document.querySelector('input[name="imageSource"]:checked')?.value || "none";
  let imageSrc = "";

  if (selectedSource === "image") {
    imageSrc = editorLocalIcon?.image || fields.image.value.trim();
  } else if (selectedSource !== "monogram") {
    // Default Favicon
    const tileUrl = normalizeUrl(fields.url.value.trim());
    if (tileUrl) {
      const parsed = parseUrl(tileUrl);
      if (parsed) {
        imageSrc = faviconForUrl(parsed);
      }
    }
  }

  if (previewRequestId !== editorIconPreviewRequestId) return;
  if (isHttpUrl(imageSrc) && isValidTileImage(imageSrc)) {
    dialogIconPreview.dataset.editorRemoteIconUrl = imageSrc;
    setEditorIconRefreshState("idle");
    if (state.iconCache[imageSrc]?.objectUrl
        || state.transientIconObjectUrls.has(imageSrc)
        || state.activeIconAtlas?.cellByUrl.has(imageSrc)) {
      // Atlas-backed startup deliberately skips decoding individual icons. Reuse
      // its decoded pixels at the editor size instead of flashing the fallback.
      applyIconToElement(dialogIconPreview, imageSrc, {
        atlasIconSize: parseFloat(getComputedStyle(dialogIconPreview).width)
      });
      return;
    }
    // Show the local fallback until the URL stabilizes; defer the actual
    // fetch (and any TTL-driven cache refresh) so each keystroke does not
    // start a remote download.
    applyFallbackIcon(dialogIconPreview);
    setRemoteIconUrl(dialogIconPreview, imageSrc);
    if (!connectedFeaturesEnabled()) {
      setEditorIconRefreshState("unavailable", "Enable online features to download this icon.");
      return;
    }
    editorIconPreviewDebounceTimer = setTimeout(() => {
      editorIconPreviewDebounceTimer = 0;
      if (previewRequestId !== editorIconPreviewRequestId || !dialog.open) return;
      applyIconToElement(dialogIconPreview, imageSrc);
    }, EDITOR_ICON_PREVIEW_DEBOUNCE_MS);
    return;
  }
  if (imageSrc) applyIconToElement(dialogIconPreview, imageSrc);
  else {
    applyFallbackIcon(dialogIconPreview);
    queueMicrotask(pruneObsoleteAuxiliaryIconWork);
  }
}

// The fields Save would store, as one value, so the editor can tell when the
// form differs from the shortcut it opened with. Input that Save stores the
// same way, such as a link that canonicalizes to the saved one or Image with
// an empty field on a monogram, is no edit. Follows readEditorDraft and
// editorDraftTile without their checks.
function editorFormState() {
  const source = document.querySelector('input[name="imageSource"]:checked')?.value;
  const imageText = fields.image.value.trim();
  const localIcon = source === "image" ? editorLocalIcon : null;
  const image = source === "image" ? (localIcon?.image || imageText) : "";
  const usesMonogram = source === "monogram" || (source === "image" && !image);
  return JSON.stringify([
    truncateCodePoints(fields.title.value.trim(), MAX_SHORTCUT_TITLE_LENGTH),
    canonicalShortcutUrl(fields.url.value.trim()),
    usesMonogram ? "monogram" : image ? "image" : "favicon",
    usesMonogram ? "" : image,
    Boolean(localIcon?.blob),
    editorMonogramColor,
    editorMonogramText,
    editorMonogramFill,
    source === "image" ? "" : rememberedIconUrl(imageText)
  ]);
}

function editorHasEdits() {
  return Boolean(fields.id.value) && editorFormState() !== editorSavedState;
}

// With unsaved edits, Duplicate reads Save new and Copy to reads Save to,
// because both then store the form instead of the saved shortcut.
function syncEditorEdited() {
  form.dataset.edited = String(editorHasEdits());
}

// Another tab can delete the shortcut open in the editor. The editor then
// turns into an Add that puts it back, with any edits, in its old cell when
// that is still free. If the shortcut comes back, as after Undo there, the
// editor edits it again.
function syncEditorWithBoard() {
  if (!dialog.open) return;
  const restoringId = form.dataset.restoringId;
  if (restoringId) {
    if (findTile(restoringId)) setEditorRestoring(false);
    return;
  }
  if (fields.id.value && !findTile(fields.id.value)) setEditorRestoring(true);
}

function setEditorRestoring(restoring) {
  const hadFocus = restoring
    && [deleteButton, duplicateButton, copyTileButton].includes(document.activeElement);
  if (restoring) {
    form.dataset.restoringId = fields.id.value;
    fields.id.value = "";
    if (copyToMenu.dataset.source === "editor") closeCopyToMenu();
  } else {
    fields.id.value = form.dataset.restoringId;
    delete form.dataset.restoringId;
  }
  tileDeletedNotice.hidden = !restoring;
  saveButton.textContent = restoring ? "Add" : "Save";
  deleteButton.hidden = restoring;
  duplicateButton.hidden = restoring;
  syncCopyToControls();
  syncEditorEdited();
  if (hadFocus) saveButton.focus({ preventScroll: true });
}

// Returns a check that is true while this editor session stays open on the
// same profile. The close event that ends a session arrives a task after
// Escape closes the dialog, so a closed dialog also ends it.
function currentEditorSession() {
  const profileId = state.activeProfileId;
  const sessionId = editorSessionId;
  return () => dialog.open && state.activeProfileId === profileId && editorSessionId === sessionId;
}

// Reads the form the way Save stores it. When it cannot be stored, marks every
// field to fix, focuses the first, and returns null.
function readEditorDraft() {
  clearDialogError(dialog);
  // The limit applies to the stored form, which can be longer than the input.
  const url = canonicalShortcutUrl(fields.url.value.trim());
  const title = truncateCodePoints(fields.title.value.trim(), MAX_SHORTCUT_TITLE_LENGTH);
  const source = document.querySelector('input[name="imageSource"]:checked').value;
  const localIcon = source === "image" ? editorLocalIcon : null;
  const image = source === "image" && !localIcon ? fields.image.value.trim() : "";
  const invalid = [];
  if (!title) {
    setFieldError(fields.title, "Enter a name.");
    invalid.push(fields.title);
  }
  const urlProblem = shortcutUrlProblem(url, MAX_URL_LENGTH);
  if (urlProblem) {
    setFieldError(fields.url, urlProblem);
    invalid.push(fields.url);
  }
  if (image && (image.length > MAX_URL_LENGTH || !isHttpUrl(image))) {
    setImageFieldMessage(tileImageField, image.length > MAX_URL_LENGTH
      ? `This image link has ${image.length.toLocaleString("en-US")} characters. The limit is ${MAX_URL_LENGTH.toLocaleString("en-US")}.`
      : "Enter an image link that starts with http:// or https://.", { invalid: true });
    invalid.push(fields.image);
  }
  if (invalid.length) {
    invalid[0].focus();
    return null;
  }
  return {
    title, url, source, localIcon, image,
    monogramColor: editorMonogramColor,
    monogramText: editorMonogramText,
    monogramFill: editorMonogramFill,
    lastImageUrl: source === "image" ? "" : rememberedIconUrl(fields.image.value)
  };
}

// Turns a draft into the shortcut fields Save stores, storing a newly chosen
// icon first. `tile` is null when that failed or the editor moved on. A stored
// icon is returned as `uploadedImage` either way, so a caller that commits
// nothing can schedule its cleanup.
async function editorDraftTile(draft, isCurrent) {
  let image = draft.image;
  let uploadedImage = "";
  if (draft.localIcon?.blob) {
    try {
      uploadedImage = await storeProfileAssetBlob(draft.localIcon.blob);
    } catch (error) {
      console.error("Failed to store an uploaded icon", error);
      if (isCurrent()) {
        setImageFieldMessage(tileImageField, "Lia could not save this icon. Try again, or choose another image.");
      }
      return { tile: null, uploadedImage };
    }
    if (!isCurrent()) return { tile: null, uploadedImage };
    image = uploadedImage;
  } else if (draft.localIcon) {
    image = draft.localIcon.image;
  }
  // A cleared Image field leaves the shortcut on its monogram fallback.
  const usesMonogram = draft.source === "monogram" || (draft.source === "image" && !image);
  if (!image && !usesMonogram) image = faviconForUrl(new URL(draft.url));
  return {
    uploadedImage,
    tile: {
      title: draft.title, url: draft.url, image,
      iconMode: usesMonogram ? "monogram" : "",
      monogramColor: draft.monogramColor,
      monogramText: draft.monogramText,
      monogramFill: draft.monogramFill,
      lastImageUrl: draft.lastImageUrl
    }
  };
}

async function handleSave(event) {
  event.preventDefault();
  if (form.dataset.saving === "true") return;
  const sessionId = editorSessionId;
  const isCurrent = currentEditorSession();
  const existing = findTile(fields.id.value);
  const previousImage = existing?.image || "";
  const draft = readEditorDraft();
  if (!draft) return;

  let uploadedImage = "";
  let committed = false;
  setTileEditorSaving(true);
  try {
    const resolved = await editorDraftTile(draft, isCurrent);
    uploadedImage = resolved.uploadedImage;
    if (!resolved.tile) return;
    // A shortcut another tab deleted goes back to its old cell if it is free.
    const cell = { x: Number(form.dataset.x), y: Number(form.dataset.y) };
    const preferred = !existing && form.dataset.restoringId
      && Number.isInteger(cell.x) && Number.isInteger(cell.y) ? cell : null;
    const savedTile = await persistEditorTile({
      id: existing?.id || crypto.randomUUID(), ...resolved.tile
    }, existing?.id || null, isCurrent, preferred, {
      keepNewerTitle: Boolean(existing) && draft.title === editorOpenedTitle
    });
    if (!savedTile) return;
    committed = true;
    if (isProfileAssetRef(previousImage) && previousImage !== resolved.tile.image) {
      scheduleProfileAssetCleanup(previousImage);
    }
    if (isCurrent()) {
      updateGridLayout();
      closeEditor();
    }
  } finally {
    if (!committed && uploadedImage) scheduleProfileAssetCleanup(uploadedImage);
    if (editorSessionId === sessionId) setTileEditorSaving(false);
  }
}

// Switching a shortcut to Favicon or Monogram keeps the URL in its Image field,
// so choosing Image again later restores it, as a background keeps lastBgUrl.
// Clearing the field or adding a local image forgets it.
function rememberedIconUrl(value) {
  const url = String(value || "").trim();
  return url.length <= MAX_URL_LENGTH && isHttpUrl(url) ? url : "";
}

function sanitizeTileLastImageUrl(rawTile) {
  const url = typeof rawTile.lastImageUrl === "string" ? rememberedIconUrl(rawTile.lastImageUrl) : "";
  return url && url === rawTile.lastImageUrl ? { lastImageUrl: url } : {};
}

async function persistEditorTile(tile, existingId, retainIf, preferred = null, { keepNewerTitle = false } = {}) {
  const profileId = state.activeProfileId;
  return enqueueActiveProfileSave(async () => {
    if (state.activeProfileId !== profileId || !retainIf()) return null;
    const existing = existingId ? findTile(existingId) : null;
    // An external deletion during image processing must not resurrect the tile.
    if (existingId && !existing) return null;
    const occupied = new Set([
      ...searchCellKeys(state.searchWidget), ...notesCellKeys(state.notesWidget),
      ...state.tiles.filter(candidate => candidate.id !== existingId)
        .map(candidate => positionKey(candidate.x, candidate.y))
    ]);
    let position = existing ? { x: existing.x, y: existing.y } : preferred;
    if (!position || occupied.has(positionKey(position.x, position.y))
        || position.x < 0 || position.x >= state.settings.columns
        || position.y < 0 || position.y >= state.settings.rows) {
      position = findOpenPosition(occupied);
    }
    if (!position) { showGridFullMessage(); return null; }
    const savedTile = { ...existing, ...tile, ...position };
    if (keepNewerTitle && existing) savedTile.title = existing.title;
    if (!savedTile.lastImageUrl) delete savedTile.lastImageUrl;
    const tiles = existing
      ? state.tiles.map(candidate => candidate.id === existingId ? savedTile : candidate)
      : [...state.tiles, savedTile];
    const profile = state.activeProfile;
    const nextProfile = { ...profile, tiles };
    assertActiveProfileWithinStorageLimit({ tiles });
    await saveProfileRecord(nextProfile);
    if (state.activeProfileId !== profileId) return null;
    state.activeProfile = nextProfile;
    state.tiles = tiles;
    activateIconView(tiles);
    if (!existing) markNewShortcuts([savedTile.id]);
    // Closing the dialog during the storage write does not undo that write.
    renderChangedTiles([savedTile]);
    if (!existing) revealTileElement(tileElements.get(savedTile.id));
    return savedTile;
  });
}

async function handleDelete() {
  if (form.dataset.saving === "true") return;
  const id = fields.id.value;
  const deletedIndex = state.tiles.findIndex((tile) => tile.id === id);
  if (deletedIndex === -1) return;
  const deleted = state.tiles[deletedIndex];
  const profileId = state.activeProfileId;
  setTileEditorSaving(true);
  try {
    const assetSnapshot = isProfileAssetRef(deleted.image)
      ? await captureShortcutUndoAsset(deleted.image) : null;
    const retainIf = () => state.activeProfileId === profileId
      && state.tiles.find(tile => tile.id === id) === deleted;
    if (!retainIf()) return;
    const nextTiles = state.tiles.filter((tile) => tile.id !== id);
    const saved = await saveTiles(nextTiles, { retainIf });
    if (saved === false || state.activeProfileId !== profileId
        || state.tiles.some(tile => tile.id === id)) return;
    updateGridLayout();
    removeRenderedTile(id);
    closeEditor();
    showShortcutUndoNotification(
      [{ tile: deleted, index: deletedIndex }], profileId, assetSnapshot ? [assetSnapshot] : []
    );
    if (isProfileAssetRef(deleted.image)) scheduleProfileAssetCleanup(deleted.image);
  } finally {
    setTileEditorSaving(false);
  }
}

async function captureShortcutUndoAsset(ref, deletedCount = 1) {
  try {
    if (!isProfileAssetRef(ref)
        || profileAssetByteSize(ref) > MAX_STORED_ASSET_ICON_READ_BYTES) {
      throw new Error("The uploaded icon exceeds the retained-icon limit.");
    }
    const blob = await readProfileAssetBlob(ref);
    if (blob.size > MAX_STORED_ASSET_ICON_READ_BYTES
        || !profileAssetBlobMatchesRef(blob, ref)) {
      throw new Error("The uploaded icon has invalid bytes.");
    }
    const dataUrl = await blobToDataUrl(blob);
    if (!isSafeTileImageDataUrl(dataUrl)) throw new Error("The uploaded icon is unsupported.");
    return { ref, dataUrl };
  } catch (error) {
    if (error?.name === "StorageError") throw error;
    throw namedError("AssetReadError", deletedCount === 1
      ? "Lia could not read this uploaded icon. The shortcut was not deleted. Change the icon or reload this tab, then try again."
      : "Lia could not read an uploaded icon. The shortcuts were not deleted. Change that icon or reload this tab, then try again.");
  }
}

// Names one shortcut by title and a group by count, in the toast and in the
// status announcement.
function deletedShortcutsLabel(entries, quoted) {
  if (entries.length !== 1) return `${entries.length} shortcuts`;
  return quoted ? `"${entries[0].tile.title}"` : entries[0].tile.title;
}

// Visible notifications, oldest first. The newest sits at the bottom and each
// older one stacks above the newer ones, so the result of the latest action
// always appears in the same place.
const notificationStack = [];
const NOTIFICATION_STACK_GAP = 10;

function showStackedNotification(notification) {
  const index = notificationStack.indexOf(notification);
  if (index !== -1) notificationStack.splice(index, 1);
  notificationStack.push(notification);
  notification.hidden = false;
  layoutNotificationStack();
}

function removeStackedNotification(notification) {
  const index = notificationStack.indexOf(notification);
  if (index !== -1) notificationStack.splice(index, 1);
  notification.style.removeProperty("--notice-stack");
  layoutNotificationStack();
}

function layoutNotificationStack() {
  let offset = 0;
  for (let index = notificationStack.length - 1; index >= 0; index -= 1) {
    const notification = notificationStack[index];
    notification.style.setProperty("--notice-stack", `${offset}px`);
    offset += notification.offsetHeight + NOTIFICATION_STACK_GAP;
  }
}

function newestNotification() {
  return notificationStack.findLast((notification) => !notification.classList.contains("is-leaving"));
}

// Escape presses the close button of the notification that has focus, or else
// of the newest one. Each press closes one, so holding the key cannot clear
// failures nobody has read. It gives way wherever the selection keys do, so
// text fields, dialogs, menus, and drags keep their own Escape.
function handleNotificationEscape(event) {
  if (event.key !== "Escape" || event.repeat || selectionShortcutsBlocked(event)) return;
  const focused = notificationStack.find((notification) => notification.contains(document.activeElement));
  const notification = focused && !focused.classList.contains("is-leaving") ? focused : newestNotification();
  if (!notification) return;
  event.preventDefault();
  notificationCloseButton(notification).click();
  // Hiding the focused button would drop focus to the page.
  if (focused && !focusNewestNotification()) gridTabStopLink()?.focus({ preventScroll: true });
}

function focusNewestNotification() {
  const notification = newestNotification();
  if (!notification) return false;
  notificationCloseButton(notification).focus({ preventScroll: true });
  return true;
}

function closeButtonNotification(target) {
  return notificationStack.find((notification) => notificationCloseButton(notification).contains(target));
}

// Enter or Space on a close button moves on to the newest notification left.
// After the last one, focus goes nowhere, so another Enter cannot open a
// shortcut. A pointer click, which has a click count, moves no focus.
function handleNotificationCloseClick(event) {
  const closed = closeButtonNotification(event.target);
  if (closed && event.detail === 0 && closed.contains(document.activeElement)) focusNewestNotification();
}

// A held Enter clicks again on every repeat, which would close each
// notification that focus moves to.
function ignoreHeldNotificationClose(event) {
  if (event.key === "Enter" && event.repeat && closeButtonNotification(event.target)) event.preventDefault();
}

function notificationCloseButton(notification) {
  return notification.querySelector(".icon-button");
}

// Timing for a bottom-edge notification: a countdown that hover and focus
// pause, and a short exit before it leaves the stack. The caller owns what the
// notification says and offers.
function createNotificationTimer(notification, { duration, onExpire, onFinish }) {
  let timerId = 0;
  let exitTimerId = 0;
  let startedAt = 0;
  let remainingMs = 0;
  let held = false;

  function stop() {
    clearTimeout(timerId);
    timerId = 0;
    held = false;
    startedAt = 0;
    remainingMs = 0;
  }

  function pause() {
    if (!timerId) return;
    clearTimeout(timerId);
    timerId = 0;
    remainingMs = Math.max(0, remainingMs - (performance.now() - startedAt));
    startedAt = 0;
  }

  function resume() {
    if (notification.hidden || notification.classList.contains("is-leaving") || timerId || held) return;
    if (remainingMs <= 0) {
      onExpire();
      return;
    }
    startedAt = performance.now();
    timerId = setTimeout(onExpire, remainingMs);
  }

  // Call once the notification shows.
  function start(ms = duration) {
    stop();
    remainingMs = ms;
    resume();
    // The pointer or focus can already be on it, with no event to say so.
    queueMicrotask(() => {
      if (notification.matches(":hover") || notification.contains(document.activeElement)) pause();
    });
  }

  // Keeps it up until the user closes it or it starts again.
  function hold() {
    stop();
    held = true;
  }

  // Ends the exit at once.
  function finish() {
    clearTimeout(exitTimerId);
    exitTimerId = 0;
    notification.hidden = true;
    removeStackedNotification(notification);
    notification.classList.remove("is-leaving");
    onFinish();
  }

  function dismiss({ immediate = false } = {}) {
    stop();
    if (notification.hidden || immediate) {
      finish();
      return;
    }
    notification.classList.add("is-leaving");
    clearTimeout(exitTimerId);
    exitTimerId = setTimeout(finish, NOTIFICATION_EXIT_MS);
  }

  function bindPauseListeners() {
    notification.addEventListener("pointerenter", pause);
    notification.addEventListener("pointerleave", resume);
    notification.addEventListener("focusin", pause);
    notification.addEventListener("focusout", () => {
      queueMicrotask(() => {
        if (!notification.contains(document.activeElement)) resume();
      });
    });
  }

  return { start, pause, hold, dismiss, finish, bindPauseListeners };
}

// One Undo restores every shortcut a single delete removed. `entries` holds
// each removed shortcut with its index in the committed list.
function showShortcutUndoNotification(entries, profileId, assetSnapshots = []) {
  dismissShortcutUndoNotification({ immediate: true });
  pendingShortcutDeletion = {
    entries: entries.map(({ tile, index }) => ({ tile: { ...tile }, index })),
    profileId,
    assetSnapshots,
    // The board as the delete left it. After the notification fades, Undo
    // works only while the board still matches.
    after: profileId === state.activeProfileId ? widgetLayoutOf(state.activeProfile) : null
  };
  shortcutUndoMessage.textContent = `Deleted ${deletedShortcutsLabel(entries, true)}`;
  shortcutUndoStatus.textContent = `Deleted ${deletedShortcutsLabel(entries, false)}. Undo is available for five seconds.`;
  labelShortcutUndoButton("Undo");
  shortcutUndoButton.disabled = false;
  showStackedNotification(shortcutUndoNotification);
  startShortcutUndoTimer();
}

function startShortcutUndoTimer(duration) {
  shortcutUndoTimer.start(duration);
}

function pauseShortcutUndoTimer() {
  shortcutUndoTimer.pause();
}

// `keepUndo` hides the notification but keeps what it would undo, for
// Cmd/Ctrl+Z after it fades. Every other dismissal ends the Undo.
function dismissShortcutUndoNotification({ cleanup = true, immediate = false, keepUndo = false } = {}) {
  if (!keepUndo) {
    const pending = pendingShortcutDeletion;
    pendingShortcutDeletion = null;
    pendingLayoutUndo = null;
    if (cleanup) {
      for (const ref of undoAssetRefs(pending)) scheduleProfileAssetCleanup(ref);
    }
  }
  shortcutUndoStatus.textContent = "";
  shortcutUndoTimer.dismiss({ immediate });
}

// The notification's time ran out. Its Undo stays for Cmd/Ctrl+Z until the
// board changes, another action offers its own Undo, the profile switches, or
// the page closes. One the board has already moved past ends here.
function fadeShortcutUndoNotification() {
  dismissShortcutUndoNotification({ keepUndo: shortcutUndoRunning || fadedShortcutUndoCurrent() });
}

// The close button and Escape only put the message away, so the Undo stays as
// it does after a fade. Closing during an Undo's save cancels that Undo.
function closeShortcutUndoNotification() {
  dismissShortcutUndoNotification({ keepUndo: !shortcutUndoRunning && fadedShortcutUndoCurrent() });
}

function finishShortcutUndoDismissal() {
  shortcutUndoTimer.finish();
}

// The Undo can't work any more, so its notification gives way to the reason.
function showShortcutUndoFailure(message) {
  dismissShortcutUndoNotification({ immediate: true });
  showProblemNotification(message);
}

// The Undo failed but can still work, so it stays, with the failure mark,
// until the user tries again or closes it.
function offerShortcutUndoRetry(message, status) {
  reshowShortcutUndoNotification();
  shortcutUndoNotification.classList.add("is-problem");
  shortcutUndoMessage.textContent = message;
  shortcutUndoStatus.textContent = `${status}. Try again.`;
  labelShortcutUndoButton("Try again");
  shortcutUndoButton.disabled = false;
  shortcutUndoTimer.hold();
  layoutNotificationStack();
}

// Also reports the result of copying shortcuts to another profile or to the
// clipboard, a paste, an import, and a full grid. `action` adds a button and the time to press it;
// `status` is what a screen reader hears when the button's place can't tell it
// what to do.
function showProfileCopyNotification(message = "Profile duplicated.", {
  action = null, status = message, duration = action ? SHORTCUT_UNDO_TIMEOUT_MS : PROFILE_COPY_TIMEOUT_MS
} = {}) {
  dismissProfileCopyNotification({ immediate: true });
  profileCopyMessage.textContent = message;
  profileCopyStatus.textContent = status;
  if (action) {
    profileCopyActionButton.textContent = action.label;
    profileCopyActionButton.hidden = false;
    profileCopyActionButton.onclick = (event) => {
      dismissProfileCopyNotification();
      action.run(event);
    };
  }
  showStackedNotification(profileCopyNotification);
  profileCopyTimer.start(duration);
}

// Failures, from oldest to newest, keyed by message. A failure has a mark and
// stays until the user closes it, because it can happen while they look
// elsewhere. An ordinary refusal, such as a full grid, is not one.
const problemNotifications = new Map();
const MAX_PROBLEM_NOTIFICATIONS = 3;

const problemsToAnnounce = new Set();

// The region announces a repeated message only if it was empty in between.
// Failures in the same frame are announced together, or the last would win.
function announceProblem(message) {
  problemStatus.textContent = "";
  if (!problemsToAnnounce.size) {
    requestAnimationFrame(() => {
      problemStatus.textContent = [...problemsToAnnounce].join(" ");
      problemsToAnnounce.clear();
    });
  }
  problemsToAnnounce.add(message);
}

// Returns the function that removes it. A failure that happens again moves to
// the front instead of stacking a copy.
function showProblemNotification(message, { onDismiss = () => {}, keep = false } = {}) {
  announceProblem(message);
  const repeated = problemNotifications.get(message);
  if (repeated) {
    repeated.remove();
  } else if (problemNotifications.size >= MAX_PROBLEM_NOTIFICATIONS) {
    [...problemNotifications.values()].find((entry) => !entry.keep).remove();
  }
  const notification = problemTemplate.content.firstElementChild.cloneNode(true);
  notification.querySelector(".profile-copy-message").textContent = message;
  const timer = createNotificationTimer(notification, { onFinish: () => notification.remove() });
  const entry = {
    notification,
    keep,
    remove(options = { immediate: true }) {
      if (problemNotifications.get(message) !== entry) return;
      problemNotifications.delete(message);
      timer.dismiss(options);
    }
  };
  const dismissButton = notification.querySelector("button");
  dismissButton.setAttribute("aria-label", `Dismiss notification: ${message}`);
  dismissButton.addEventListener("click", () => {
    entry.remove({});
    onDismiss();
  });
  problemNotifications.set(message, entry);
  problemStatus.before(notification);
  showStackedNotification(notification);
  return entry.remove;
}

function dismissProfileCopyNotification({ immediate = false } = {}) {
  profileCopyStatus.textContent = "";
  profileCopyTimer.dismiss({ immediate });
}

function undoAssetRefs(pending) {
  return [...new Set((pending?.entries || [])
    .map(({ tile }) => tile.image)
    .filter(isProfileAssetRef))];
}

// Uploaded icons that only the pending Undo still references.
function pendingUndoAssetRefs() {
  return undoAssetRefs(pendingShortcutDeletion);
}

// Restores every shortcut at its old cell when that cell is still free, and
// otherwise at the first free cell. All or nothing: a grid without room for
// every shortcut restores none of them.
function placeRestoredShortcuts(entries) {
  const occupied = occupiedGridPositions();
  const placed = new Map();
  for (const { tile } of entries) {
    const key = positionKey(tile.x, tile.y);
    if (occupied.has(key)) continue;
    occupied.add(key);
    placed.set(tile.id, { ...tile });
  }
  for (const { tile } of entries) {
    if (placed.has(tile.id)) continue;
    const position = findAvailablePositionInSet(occupied);
    if (!position) return null;
    occupied.add(positionKey(position.x, position.y));
    placed.set(tile.id, { ...tile, ...position });
  }
  return entries.map(({ tile, index }) => ({ tile: placed.get(tile.id), index }));
}

// One Undo saves at a time. The button's disabled state is not enough: a
// notification that faded can still finish its exit and re-enable it.
let shortcutUndoRunning = false;

async function runShortcutUndo() {
  if (shortcutUndoRunning) return;
  shortcutUndoRunning = true;
  // An Undo pressed during the exit animation finishes it now, so its timer
  // cannot run mid-save.
  if (shortcutUndoNotification.classList.contains("is-leaving")) finishShortcutUndoDismissal();
  try {
    await (pendingLayoutUndo ? handleUndoWidgetLayout() : handleUndoShortcutDeletion());
  } finally {
    shortcutUndoRunning = false;
  }
}

// The button keeps its visible word; the tooltip and accessible shortcut name
// the key that presses it.
function labelShortcutUndoButton(text) {
  const isMac = /mac/i.test(currentPlatform());
  shortcutUndoButton.textContent = text;
  shortcutUndoButton.title = `${text} (${isMac ? "\u2318Z" : "Ctrl+Z"})`;
  shortcutUndoButton.setAttribute("aria-keyshortcuts", isMac ? "Meta+Z" : "Control+Z");
}

// An Undo moves focus to what it restored only when focus was on the
// notification or nowhere. Cmd/Ctrl+Z from elsewhere leaves focus where it is,
// and the status region reports the result instead.
function shortcutUndoFocusMayMove() {
  const focus = document.activeElement;
  return !focus || focus === document.body || shortcutUndoNotification.contains(focus);
}

// Only fields that edit text have a native undo. A slider, checkbox, or select
// does not, so Cmd/Ctrl+Z there still undoes the board, as it must for the
// Columns and Rows sliders whose change the notification offers to undo.
function isTextEntryTarget(target) {
  if (!target || typeof target.closest !== "function") return false;
  if (target.closest('textarea, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]')) {
    return true;
  }
  const input = target.closest("input");
  if (!input) return false;
  const nonText = ["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"];
  return !nonText.includes(String(input.type || "text").toLowerCase());
}

// Cmd+Z on macOS, Ctrl+Z elsewhere, without Shift (redo) or Alt. The key that
// types z counts wherever the layout puts it. A layout without Latin letters,
// such as Cyrillic, types another letter there, so the Z key counts instead.
function isUndoShortcut(event, platform = currentPlatform()) {
  if (!event || event.defaultPrevented || event.isComposing || event.keyCode === 229) return false;
  const isMac = /mac/i.test(platform);
  const modifier = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  const key = String(event.key || "");
  const isZ = key.toLowerCase() === "z" || (/^\p{L}$/u.test(key) && !/^[a-z]$/i.test(key) && event.code === "KeyZ");
  return modifier && isZ
    && !event.altKey
    && !event.shiftKey
    && !event.getModifierState?.("AltGraph")
    && !isTextEntryTarget(event.target);
}

function shortcutUndoShowing() {
  return !shortcutUndoNotification.hidden && !shortcutUndoNotification.classList.contains("is-leaving");
}

// An Undo whose notification has gone applies only while the board is exactly
// as the action left it, so Cmd/Ctrl+Z never reverts something the user can no
// longer see named.
function fadedShortcutUndoCurrent() {
  const pending = pendingLayoutUndo || pendingShortcutDeletion;
  return Boolean(pending?.after && state.activeProfile)
    && pending.profileId === state.activeProfileId
    && sameWidgetLayout(widgetLayoutOf(state.activeProfile), pending.after);
}

// What Cmd/Ctrl+Z would undo right now: the notification's Undo while it
// shows, or the faded one while the board is unchanged. Nothing while an Undo
// is saving.
function shortcutUndoAvailable() {
  if (!pendingLayoutUndo && !pendingShortcutDeletion) return false;
  if (shortcutUndoRunning || shortcutUndoButton.disabled) return false;
  return shortcutUndoShowing() || fadedShortcutUndoCurrent();
}

// Cmd/Ctrl+Z presses the notification's Undo. Like a click on the
// notification, it works with a flyout such as Settings open and closes
// nothing. A dialog or an open menu has the keys to itself, and a drag,
// selection box, or held grid slider is a change still in progress. With
// nothing to undo the key stays the browser's.
function handleUndoShortcutKeydown(event) {
  if (event.repeat || !isUndoShortcut(event)) return;
  if (document.querySelector("dialog[open]")
      || !copyToMenu.hidden || !searchProviderMenu.hidden
      || state.dragging || state.searchDragging || state.notesDragging || state.widgetResizing || state.selectionGesture
      || state.profileDragging || state.gridDimensionPreview || state.heldGridDimensionPreview) return;
  if (!shortcutUndoAvailable()) {
    endStaleFadedShortcutUndo();
    return;
  }
  event.preventDefault();
  void runShortcutUndo();
}

// A faded Undo the board has moved past can never apply again, even if the
// board later returns to how the action left it. Every committed save and
// every change from another tab checks, so a move and its reversal end it.
function endStaleFadedShortcutUndo() {
  if (!pendingLayoutUndo && !pendingShortcutDeletion) return;
  if (shortcutUndoRunning || shortcutUndoShowing() || shortcutUndoButton.disabled) return;
  if (fadedShortcutUndoCurrent()) return;
  dismissShortcutUndoNotification({ immediate: true });
}

// A faded Undo reports its result in a new notification, because nothing on
// screen named what it would undo.
function confirmFadedShortcutUndo(message) {
  showProfileCopyNotification(message);
}

// A failure that needs the user, such as Try again, brings a faded
// notification back.
function reshowShortcutUndoNotification() {
  if (shortcutUndoShowing()) return;
  finishShortcutUndoDismissal();
  showStackedNotification(shortcutUndoNotification);
}

async function handleUndoShortcutDeletion() {
  const pending = pendingShortcutDeletion;
  if (!pending || shortcutUndoButton.disabled) return;
  const faded = !shortcutUndoShowing();
  if (pending.profileId !== state.activeProfileId) {
    dismissShortcutUndoNotification({ immediate: true });
    return;
  }
  const missing = pending.entries.filter(({ tile }) => !findTile(tile.id));
  if (!missing.length) {
    dismissShortcutUndoNotification({ cleanup: false });
    return;
  }

  const restored = placeRestoredShortcuts(missing);
  if (!restored) {
    showShortcutUndoFailure(`Could not restore ${deletedShortcutsLabel(missing, true)} because the grid is full.`);
    return;
  }

  // Ascending original indices rebuild the original order around the
  // shortcuts that stayed.
  const nextTiles = [...state.tiles];
  for (const { tile, index } of [...restored].sort((left, right) => left.index - right.index)) {
    nextTiles.splice(Math.min(index, nextTiles.length), 0, tile);
  }
  shortcutUndoButton.disabled = true;
  pauseShortcutUndoTimer();
  try {
    const saved = await saveTiles(nextTiles, {
      restoredAssets: pending.assetSnapshots,
      retainIf: () => pendingShortcutDeletion === pending
        && state.activeProfileId === pending.profileId
    });
    if (saved === false || state.activeProfileId !== pending.profileId) return;
    if (!restored.some(({ tile }) => findTile(tile.id))) {
      if (pendingShortcutDeletion === pending) dismissShortcutUndoNotification();
      return;
    }
    if (pendingShortcutDeletion === pending) {
      dismissShortcutUndoNotification({ cleanup: false });
      if (faded) confirmFadedShortcutUndo(`Restored ${deletedShortcutsLabel(restored, true)}.`);
      else shortcutUndoStatus.textContent = `Restored ${deletedShortcutsLabel(restored, false)}.`;
    }
    updateGridLayout();
    renderTiles();
    if (shortcutUndoFocusMayMove()) {
      const first = [...restored].sort((left, right) => compareTileReadingOrder(left.tile, right.tile))[0];
      tileElements.get(first.tile.id)?.querySelector(".tile-link")?.focus();
    }
  } catch (error) {
    if (error?.name === "AbortError") return;
    if (pendingShortcutDeletion === pending) {
      offerShortcutUndoRetry(
        `Could not restore ${deletedShortcutsLabel(missing, true)}`,
        `Could not restore ${deletedShortcutsLabel(missing, false)}`
      );
    }
    console.error("Failed to restore deleted shortcuts", error);
  }
}

function widgetLayoutOf(profile) {
  return widgetLayoutSnapshot(profile, sanitizeSettings(profile.settings));
}

// Showing Search or Notes moves the shortcuts it covers but offers no Undo, so
// its moved marks are made here rather than in offerLayoutUndo.
function markShortcutsMovedSince(before, profileId) {
  if (before && state.activeProfileId === profileId) {
    markMovedShortcuts(movedShortcutIds(before, widgetLayoutOf(state.activeProfile)));
  }
}

// Offers Undo only when the action also moved shortcuts or the other widget.
// Moving or resizing a widget into empty cells is easy to reverse by hand.
async function persistUndoableWidgetLayout(kind, persist, prepare, { keyboard = false } = {}) {
  const profileId = state.activeProfileId;
  let before = null;
  const committed = await persist((profile) => {
    const candidate = prepare(profile);
    before = candidate ? widgetLayoutOf(profile) : null;
    return candidate;
  });
  if (committed && before && state.activeProfileId === profileId) {
    offerLayoutUndo(kind, before, widgetLayoutOf(state.activeProfile), profileId, { keyboard });
  }
  return committed;
}

// Names what the grid resize did besides resizing, in the order the slider's
// preview line uses.
function gridUndoMessage({ shortcutsMoved, movedWidgets, shrunkWidgets }) {
  const moved = movedWidgets.map(widgetName);
  if (shortcutsMoved) {
    moved.unshift(`${shortcutsMoved} ${shortcutsMoved === 1 ? "shortcut" : "shortcuts"}`);
  }
  const actions = [];
  if (moved.length) actions.push(`moved ${joinNames(moved)}`);
  if (shrunkWidgets.length) actions.push(`shrank ${joinNames(shrunkWidgets.map(widgetName))}`);
  const message = actions.join(" and ");
  return message[0].toUpperCase() + message.slice(1);
}

// Names only the side effects. The user just moved or resized the widget, and
// Undo reverts that too.
function layoutUndoMessage(kind, { peerMoved, shortcutsMoved }, groupSize) {
  const shortcuts = shortcutsMoved
    ? `${shortcutsMoved} ${shortcutsMoved === 1 ? "shortcut" : "shortcuts"}` : "";
  if (kind === "shortcuts") {
    // Shortcuts the group landed on are named separately from the group.
    const others = shortcutsMoved - groupSize;
    const group = `${groupSize} ${groupSize === 1 ? "shortcut" : "shortcuts"}`;
    return `Moved ${group} and ${others} ${others === 1 ? "other" : "others"}`;
  }
  const peer = peerMoved ? widgetName(kind === "notes" ? "search" : "notes") : "";
  return `Moved ${[peer, shortcuts].filter(Boolean).join(" and ")}`;
}

// Undo is offered only when the action moved something besides itself. A
// group move counts its own shortcuts as moved, so it qualifies only when it
// displaced others; a move into empty cells is undone by dragging back.
// A grid resize qualifies when it moved shortcuts or moved or shrank a visible
// widget. Consecutive grid resizes while the notification shows merge into one
// Undo, because each slider key press saves on its own.
// Every committed layout action comes here, so this is also where shortcuts it
// moved besides the dragged ones get their moved mark, whether or not Undo is
// offered.
function offerLayoutUndo(kind, before, after, profileId, { groupIds = [], keyboard = false } = {}) {
  // Dragging one selected shortcut onto another is a swap, like dragging an
  // unselected one, so it marks nothing either. Nor does a keyboard move, where
  // each step was seen as it happened.
  const unmarked = keyboard || (kind === "shortcuts" && groupIds.length === 1);
  let markedIds = unmarked ? [] : markMovedShortcuts(movedShortcutIds(before, after, groupIds));
  let message;
  if (kind === "grid") {
    const previous = pendingLayoutUndo;
    // A faded grid Undo stays separate: the next step offers its own.
    const merged = previous?.kind === "grid" && previous.profileId === profileId
      && shortcutUndoShowing() && sameWidgetLayout(previous.after, before);
    if (merged) {
      before = previous.before;
      markedIds = [...previous.markedIds, ...markedIds];
    }
    const effects = gridResizeSideEffects(before, after);
    if (!effects.shortcutsMoved && !effects.movedWidgets.length && !effects.shrunkWidgets.length) {
      // Every shortcut is back where the first step found it, so none of
      // these steps' marks still holds.
      clearMovedShortcuts(markedIds);
      if (merged) dismissShortcutUndoNotification({ immediate: true });
      return;
    }
    message = gridUndoMessage(effects);
  } else {
    const effects = widgetLayoutSideEffects(kind, before, after);
    const othersMoved = kind === "shortcuts"
      ? effects.shortcutsMoved > groupIds.length
      : effects.peerMoved || effects.shortcutsMoved;
    if (!othersMoved) return;
    message = layoutUndoMessage(kind, effects, groupIds.length);
  }
  dismissShortcutUndoNotification({ immediate: true });
  pendingLayoutUndo = { kind, before, after, profileId, groupIds, markedIds };
  shortcutUndoMessage.textContent = message;
  shortcutUndoStatus.textContent = `${message}. Undo is available for five seconds.`;
  labelShortcutUndoButton("Undo");
  shortcutUndoButton.disabled = false;
  showStackedNotification(shortcutUndoNotification);
  startShortcutUndoTimer();
}

function widgetName(kind) {
  return kind === "notes" ? "Notes" : "Search";
}

// Undo is a new write, so it applies only while the layout still matches what
// the action left. Any later move, add, grid change, or other tab's edit makes
// it stale instead of being overwritten.
async function handleUndoWidgetLayout() {
  const pending = pendingLayoutUndo;
  if (!pending || shortcutUndoButton.disabled) return;
  const faded = !shortcutUndoShowing();
  if (pending.profileId !== state.activeProfileId) {
    dismissShortcutUndoNotification({ immediate: true });
    return;
  }
  const stale = () => {
    if (pendingLayoutUndo === pending) showShortcutUndoFailure("Could not undo because the layout changed.");
  };
  shortcutUndoButton.disabled = true;
  pauseShortcutUndoTimer();
  let changed = false;
  try {
    const committed = await persistWidgetLayout((profile) => {
      if (pendingLayoutUndo !== pending) return null;
      if (!sameWidgetLayout(widgetLayoutOf(profile), pending.after)) {
        changed = true;
        return null;
      }
      if (pending.kind === "shortcuts") {
        // As for the move itself, a render before this continuation keeps the
        // selection at the cells the group returns to.
        state.selectionGroupMoveTargets = new Map([...pending.before.tiles]
          .map(([id, { x, y }]) => [id, positionKey(x, y)]));
      }
      const restored = restoreWidgetLayout(profile, pending.before);
      return pending.kind === "grid"
        ? { ...restored, columns: pending.before.columns, rows: pending.before.rows }
        : restored;
    }, {
      // Closing the notification, a new offer, an import, or a profile switch
      // cancels an Undo still waiting to save.
      retainIf: () => pendingLayoutUndo === pending && state.activeProfileId === pending.profileId
    });
    if (changed) return stale();
    if (!committed || state.activeProfileId !== pending.profileId) return;
    // Shortcuts the action moved are back where they were. Marks from earlier
    // moves stay.
    clearMovedShortcuts(pending.markedIds);
    if (pendingLayoutUndo === pending) {
      dismissShortcutUndoNotification();
      if (faded) {
        confirmFadedShortcutUndo(pending.kind === "grid"
          ? "Restored the grid size and layout." : "Restored the layout.");
      } else {
        shortcutUndoStatus.textContent = pending.kind === "grid"
          ? "Grid size and layout restored." : "Layout restored.";
      }
    }
    if (pending.kind === "shortcuts") {
      // Undoing a group move keeps the group selected where it returns to.
      recordSelectionPositions();
      renderTiles();
      if (shortcutUndoFocusMayMove()) {
        const [first] = pending.groupIds.map(findTile).filter(Boolean).sort(compareTileReadingOrder);
        if (first) tileElements.get(first.id)?.querySelector(".tile-link")?.focus({ preventScroll: true });
      }
      return;
    }
    if (pending.kind === "grid") {
      clearGridDimensionPreview();
      updateGridLayout();
      syncGridDimensionInputs();
    }
    renderTiles();
    renderSearchWidget();
    renderNotesWidget();
    if (!shortcutUndoFocusMayMove()) return;
    // Focus returns to the control that made the change: the slider while
    // Settings is still open, otherwise the button that opens the resized
    // control.
    let target = { grid: settingsButton, notes: notesConfigButton }[pending.kind] ?? searchConfigButton;
    if (pending.kind === "grid" && !settingsMenu.hidden) {
      target = settingsElement(pending.before.columns !== pending.after.columns ? "columnsInput" : "rowsInput");
    }
    target.focus({ preventScroll: true });
  } catch (error) {
    if (error?.name === "StorageConflictError") return stale();
    if (pendingLayoutUndo === pending) {
      offerShortcutUndoRetry("Could not undo", "Could not undo");
    }
    console.error("Failed to undo a widget layout change", error);
  } finally {
    state.selectionGroupMoveTargets = null;
  }
}

// Copies the saved shortcut. With unsaved edits the button reads Save new,
// and the new shortcut takes the form as Save would store it, under the name
// typed, while the original keeps its saved fields.
async function handleDuplicate() {
  if (form.dataset.saving === "true" || editorLocalIconLoading) return;
  const id = fields.id.value;
  const opened = findTile(id);
  if (!opened) return;
  const edited = editorHasEdits();
  const draft = edited ? readEditorDraft() : null;
  if (edited && !draft) return;
  if (!nearestFreeCell(findTile(id), occupiedGridPositions(), gridBounds())) {
    showGridFullMessage();
    return;
  }

  const sessionId = editorSessionId;
  const isCurrent = currentEditorSession();
  let uploadedImage = "";
  setTileEditorSaving(true);
  try {
    let edits = {};
    if (draft) {
      const resolved = await editorDraftTile(draft, isCurrent);
      uploadedImage = resolved.uploadedImage;
      if (!resolved.tile) return;
      edits = resolved.tile;
    }
    // Storing an icon can take a moment, so the grid is read again after it.
    // Save new stores the form, so it still places the new shortcut if
    // another tab deleted the original meanwhile.
    const original = findTile(id) || (draft ? opened : null);
    if (!original || !isCurrent()) return;
    const nextPosition = nearestFreeCell(original, occupiedGridPositions(), gridBounds());
    if (!nextPosition) {
      showGridFullMessage();
      return;
    }
    const duplicate = {
      ...original,
      title: copyTitle(original.title, state.tiles.map((tile) => tile.title)),
      ...edits,
      id: crypto.randomUUID(),
      x: nextPosition.x,
      y: nextPosition.y
    };
    if (!duplicate.lastImageUrl) delete duplicate.lastImageUrl;

    const nextTiles = [...state.tiles, duplicate];
    assertActiveProfileWithinStorageLimit({ tiles: nextTiles });
    await saveTiles(nextTiles);
    if (findTile(duplicate.id)) markNewShortcuts([duplicate.id]);
    updateGridLayout();
    renderChangedTiles([duplicate]);
    closeEditor();
    const copyElement = tileElements.get(duplicate.id);
    // Reveal before the copy starts sliding: the scroll target includes the
    // animation's offset.
    revealTileElement(copyElement);
    animateDuplicateEmerging(copyElement, tileElements.get(original.id));
  } finally {
    // Cleanup keeps the icon if the new shortcut was saved with it.
    if (uploadedImage) scheduleProfileAssetCleanup(uploadedImage);
    if (editorSessionId === sessionId) setTileEditorSaving(false);
  }
}

// ── Copy to another profile ───────────────────────────────────────────────

// The trigger that opened the Copy to menu, and a counter that drops a menu
// whose readability check finished after it was closed or reopened.
let copyToMenuTrigger = null;
let copyToMenuRequestId = 0;

function syncCopyToControls() {
  const available = state.profilesEnabled && state.profiles.length >= 2;
  copySelectionButton.hidden = !available;
  copyTileButton.hidden = !available || !fields.id.value;
  if (!available) closeCopyToMenu();
}

function labelCopyToOption(option, profile) {
  const name = profileDisplayName(profile);
  option.textContent = name;
  if (option.getAttribute("aria-disabled") === "true") {
    option.setAttribute("aria-label", `${name}, could not be read`);
  }
}

async function toggleCopyToMenu(trigger) {
  if (!copyToMenu.hidden && copyToMenuTrigger === trigger) {
    closeCopyToMenu();
    return;
  }
  closeCopyToMenu();
  const requestId = ++copyToMenuRequestId;
  const destinations = state.profiles.filter((profile) => profile.id !== state.activeProfileId);
  // An unreadable record stays listed, disabled, so the menu keeps the order
  // of the Profiles menu. Reading the records costs one local storage call.
  const records = await storageGetItems(destinations.map((profile) => profileRecordKey(profile.id)));
  if (requestId !== copyToMenuRequestId || trigger.hidden || trigger.disabled
      || !document.contains(trigger) || !trigger.checkVisibility()) return;
  const fragment = document.createDocumentFragment();
  for (const profile of destinations) {
    const raw = records[profileRecordKey(profile.id)];
    const readable = Boolean(raw && sanitizeProfileRecord(raw, profile.id));
    const option = document.createElement("button");
    option.type = "button";
    option.className = "copy-to-option";
    option.dataset.profileId = profile.id;
    option.setAttribute("role", "menuitem");
    if (!readable) {
      option.setAttribute("aria-disabled", "true");
      option.title = "Lia could not read this profile.";
    }
    labelCopyToOption(option, profile);
    fragment.append(option);
  }
  copyToMenu.replaceChildren(fragment);
  // A modal dialog makes everything outside it inert, so the menu opens
  // inside the editor when the editor opened it.
  const container = trigger.closest("dialog") || document.body;
  if (copyToMenu.parentElement !== container) container.append(copyToMenu);
  copyToMenuTrigger = trigger;
  copyToMenu.dataset.source = trigger === copyTileButton ? "editor" : "selection";
  copyToMenu.setAttribute("aria-label",
    trigger === copyTileButton && editorHasEdits() ? "Save to profile" : "Copy to profile");
  copyToMenu.hidden = false;
  trigger.setAttribute("aria-expanded", "true");
  positionCopyToMenu();
  const options = [...copyToMenu.querySelectorAll(".copy-to-option")];
  (options.find((option) => !option.hasAttribute("aria-disabled")) || options[0])
    ?.focus({ preventScroll: true });
}

// Opens above its trigger, which sits at the bottom of the screen or of the
// editor, and stays inside the editor, whose overflow would clip it. In the
// editor its left edge lines up with Copy to. From the selection bar it ends
// at the bar's right edge, so a long profile name grows it to the left
// instead of past the bar.
function positionCopyToMenu() {
  const trigger = copyToMenuTrigger;
  if (copyToMenu.hidden || !trigger) return;
  // Glass dialogs use a backdrop filter, which makes the dialog the
  // containing block of a fixed child. Measure that origin at 0,0.
  copyToMenu.style.left = "0px";
  copyToMenu.style.top = "0px";
  const origin = copyToMenu.getBoundingClientRect();
  const fromBar = trigger === copySelectionButton;
  const anchor = (fromBar ? selectionBar : trigger).getBoundingClientRect();
  const host = trigger.closest("dialog");
  const bounds = host
    ? host.getBoundingClientRect()
    : { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
  const margin = host ? 8 : 12;
  const gap = 6;
  const preferredLeft = fromBar ? anchor.right - origin.width : anchor.left;
  const left = Math.max(bounds.left + margin,
    Math.min(preferredLeft, bounds.right - origin.width - margin));
  const above = anchor.top - gap - origin.height;
  const top = above >= bounds.top + margin
    ? above
    : Math.min(anchor.bottom + gap, bounds.bottom - origin.height - margin);
  copyToMenu.style.left = `${left - origin.left}px`;
  copyToMenu.style.top = `${top - origin.top}px`;
}

function closeCopyToMenu({ restoreFocus = false } = {}) {
  copyToMenuRequestId += 1;
  const trigger = copyToMenuTrigger;
  copyToMenuTrigger = null;
  delete copyToMenu.dataset.source;
  copyTileButton.setAttribute("aria-expanded", "false");
  copySelectionButton.setAttribute("aria-expanded", "false");
  if (copyToMenu.hidden) return;
  copyToMenu.hidden = true;
  if (restoreFocus && trigger && !trigger.hidden) trigger.focus({ preventScroll: true });
}

function handleCopyToMenuKeydown(event) {
  const options = [...copyToMenu.querySelectorAll(".copy-to-option")];
  if (event.key === "Escape") {
    // Escape closes only the menu, not the editor or the selection.
    event.preventDefault();
    event.stopPropagation();
    closeCopyToMenu({ restoreFocus: true });
    return;
  }
  if (event.key === "Tab") {
    // Focus returns to the trigger first, so Tab continues from there.
    closeCopyToMenu({ restoreFocus: true });
    return;
  }
  const currentIndex = options.indexOf(document.activeElement);
  let nextIndex;
  if (event.key === "ArrowDown") nextIndex = (currentIndex + 1) % options.length;
  else if (event.key === "ArrowUp") nextIndex = (currentIndex - 1 + options.length) % options.length;
  else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = options.length - 1;
  else return;
  event.preventDefault();
  options[nextIndex]?.focus({ preventScroll: true });
}

function handleCopyToMenuClick(event) {
  const option = event.target.closest(".copy-to-option");
  if (!option || !copyToMenu.contains(option) || option.hasAttribute("aria-disabled")) return;
  const fromEditor = copyToMenu.dataset.source === "editor";
  const ids = fromEditor ? [fields.id.value] : selectedTileIds();
  closeCopyToMenu({ restoreFocus: true });
  const copy = fromEditor
    ? copyFromEditor(ids, option.dataset.profileId)
    : withControlsDisabled([copySelectionButton], () => copyShortcuts(ids, option.dataset.profileId));
  void copy.catch(reportStorageChangeError);
}

// Copies the saved shortcut, like Duplicate, or with unsaved edits, when the
// button reads Save to, the form as Save would store it. The shortcut here
// keeps its saved fields either way. Closes the editor once the result is
// known so the notification is not hidden behind the dialog, unless Save to
// stored nothing: the editor then stays open with its edits.
async function copyFromEditor(ids, destinationId) {
  if (form.dataset.saving === "true" || editorLocalIconLoading) return;
  const edited = editorHasEdits();
  const draft = edited ? readEditorDraft() : null;
  if (edited && !draft) return;
  const session = editorSessionId;
  const isCurrent = currentEditorSession();
  setTileEditorSaving(true);
  let result = { reported: false, copied: 0 };
  let uploadedImage = "";
  try {
    let edits = null;
    if (draft) {
      const resolved = await editorDraftTile(draft, isCurrent);
      uploadedImage = resolved.uploadedImage;
      if (!resolved.tile) return;
      edits = resolved.tile;
    }
    result = await copyShortcuts(ids, destinationId, edits);
  } finally {
    // Cleanup keeps the icon if the copy was saved with it.
    if (uploadedImage) scheduleProfileAssetCleanup(uploadedImage);
    if (session === editorSessionId) {
      if (result.reported && (!draft || result.copied)) closeEditor();
      else setTileEditorSaving(false);
    }
  }
}

// Reports the result and returns whether it did and how many shortcuts it
// copied. `edits` replace the copied shortcut's saved fields, for Save to.
// When Save to stores nothing the editor stays open, so the reason shows in
// it, as Save's do, instead of a notification behind the dialog.
async function copyShortcuts(ids, destinationId, edits = null) {
  const result = await copyShortcutsToProfile(ids, destinationId, edits);
  if (result.status === "stale") return { reported: false, copied: 0 };
  renderProfilesMenu();
  const copied = result.status === "copied" ? result.plan.placements.length : 0;
  let message;
  if (result.status === "unreadable") {
    message = `Lia could not read ${result.name}. Nothing was copied.`;
  } else if (result.status === "no-room") {
    message = noRoomMessage(result.plan, result.name);
  } else {
    message = copyResultMessage({
      copied,
      duplicates: result.plan.duplicates,
      edited: Boolean(edits)
    }, result.name);
  }
  if (edits && !copied) setDialogError(message);
  else if (result.status === "unreadable") showProblemNotification(message);
  else showProfileCopyNotification(message);
  return { reported: true, copied };
}

// Adds copies of the active profile's shortcuts `ids` to another profile's
// stored record, the way a context-menu add writes to a profile that is not
// open. The source profile and the view stay as they are. The write checks
// the stored index, the destination record, and the source record whose
// uploaded icons the copies share, so another tab's change is never replaced.
function copyShortcutsToProfile(ids, destinationId, edits = null) {
  const sourceProfileId = state.activeProfileId;
  return enqueueActiveProfileSave(
    () => copyShortcutsToProfileUnlocked(sourceProfileId, ids, destinationId, edits),
    () => ({ status: "stale" })
  );
}

async function copyShortcutsToProfileUnlocked(sourceProfileId, ids, destinationId, edits = null) {
  let conflictRetries = 0;
  while (true) {
    const source = state.activeProfile;
    if (!source || source.id !== sourceProfileId || destinationId === sourceProfileId) {
      return { status: "stale" };
    }
    const wanted = new Set(ids);
    const shortcuts = source.tiles.filter((tile) => wanted.has(tile.id))
      .map((tile) => (edits ? withEditorEdits(tile, edits) : tile));
    if (!shortcuts.length) return { status: "stale" };

    const sourceKey = profileRecordKey(sourceProfileId);
    const destinationKey = profileRecordKey(destinationId);
    const stored = await storageGetItems([PROFILES_INDEX_KEY, sourceKey, destinationKey]);
    const profiles = normalizeProfilesIndex(stored[PROFILES_INDEX_KEY]);
    const summary = profiles.find((profile) => profile.id === destinationId);
    // Another tab removed a profile or changed the shortcuts being copied.
    // This tab must show that change before it copies anything.
    if (!summary || !profiles.some((profile) => profile.id === sourceProfileId)
        || !profileRecordMatchesCommitted(stored[sourceKey], source, profiles)) {
      storageChangeProcessing = storageChangeProcessing
        .then(() => processExternalStorageChanges({ [PROFILES_INDEX_KEY]: { newValue: true } }))
        .catch(reportStorageChangeError);
      throw namedError("StorageConflictError", "Lia changed in another tab, so this was not saved. Try again.", "external-storage");
    }

    const rawDestination = stored[destinationKey];
    const destination = rawDestination ? sanitizeProfileRecord(rawDestination, destinationId, profiles) : null;
    const name = profileDisplayName(summary, profiles);
    if (!destination) return { status: "unreadable", name };
    const settings = sanitizeSettings(destination.settings);
    const plan = planShortcutCopy({
      shortcuts,
      destinationShortcuts: destination.tiles,
      blockedKeys: [
        ...searchCellKeys(sanitizeSearchWidget(destination.searchWidget, settings)),
        ...notesCellKeys(sanitizeNotesWidget(destination.notesWidget, settings))
      ],
      columns: settings.columns,
      rows: settings.rows,
      canonicalUrl: canonicalShortcutUrl
    });
    if (!plan.fits) return { status: "no-room", name, plan };
    if (!plan.placements.length) return { status: "copied", name, plan };

    // A copy keeps every field, including an uploaded icon's asset ID, which
    // cleanup keeps while any profile references it. A context-menu add's
    // request ID belongs to the original only.
    const copies = plan.placements.map(({ shortcut, x, y }) => {
      const { pendingAddRequestId, ...fields } = shortcut;
      return { ...fields, id: crypto.randomUUID(), x, y };
    });
    const nextDestination = { ...destination, tiles: [...destination.tiles, ...copies] };
    try {
      await saveProfileRecords([nextDestination], {
        summaries: profiles,
        baselineSummaries: profiles,
        baselineProfiles: [destination],
        baselineRecords: new Map([[sourceProfileId, stored[sourceKey]]]),
        retainIf: () => state.activeProfileId === sourceProfileId
      });
    } catch (error) {
      if (error?.name === "AbortError") return { status: "stale" };
      // Retry once against fresh records; a second conflict reaches the user.
      if (error?.name === "StorageConflictError" && conflictRetries++ < 1) continue;
      throw error;
    }
    // The dots wait in the destination for when the user opens it.
    markNewShortcuts(copies.map((copy) => copy.id));
    return { status: "copied", name, plan };
  }
}

function withEditorEdits(tile, edits) {
  const edited = { ...tile, ...edits };
  if (!edited.lastImageUrl) delete edited.lastImageUrl;
  return edited;
}

// Settles when the latest Cmd/Ctrl+C has stored Lia's full copy, so a paste
// that follows at once still finds it.
let shortcutClipboardWrite = Promise.resolve();
// Numbers each copy, so a slower, older write never removes a newer copy or
// replaces its notification.
let shortcutClipboardSequence = 0;

// Cmd/Ctrl+C with a selection puts the selected shortcuts' URLs on the
// clipboard, one per line in reading order, for any app to paste. Lia keeps
// the full shortcuts in session storage, tied to that exact text, so a paste
// into any Lia tab or window keeps titles and icons. With nothing selected,
// or while a field or menu has the keys, the browser copies as usual.
function handleShortcutCopy(event) {
  if (!state.selection.size || !event.clipboardData || selectionShortcutsBlocked(event)) return;
  // Text the user highlighted on the page is copied as text. Starting a
  // selection clears any highlight, so one here was made afterward.
  if (document.getSelection()?.toString().trim()) return;
  const shortcuts = selectedInReadingOrder(state.tiles, selectedTileIds());
  if (!shortcuts.length) return;
  const text = shortcuts.map((tile) => normalizeUrl(tile.url)).join("\n");
  event.preventDefault();
  event.clipboardData.setData("text/plain", text);
  // A context-menu add's request ID belongs to the original only.
  const entries = shortcuts.map(({ pendingAddRequestId, ...fields }) => fields);
  shortcutClipboardWrite = writeShortcutClipboard({ text, shortcuts: entries }, ++shortcutClipboardSequence);
}

// The links are already on the clipboard. The notification, like a paste's,
// waits for the stored copy, so it says once whether names and icons will
// paste too. The write takes milliseconds. Its status region announces it.
async function writeShortcutClipboard(value, sequence) {
  const session = globalThis.chrome?.storage?.session;
  let kept = Boolean(session);
  if (session) {
    try {
      await session.set({ [SHORTCUT_CLIPBOARD_KEY]: value });
    } catch (error) {
      kept = false;
      console.warn("Unable to keep a full copy of the copied shortcuts; pasting adds their links", error);
      // An older copy with the same text must not stand in for this one,
      // unless a newer copy has replaced it.
      if (sequence === shortcutClipboardSequence) {
        await session.remove(SHORTCUT_CLIPBOARD_KEY).catch(() => {});
      }
    }
  }
  if (sequence === shortcutClipboardSequence) {
    showProfileCopyNotification(clipboardCopyMessage(value.shortcuts.length, { linksOnly: !kept }));
  }
}

// Returns the stored shortcuts when `text` is exactly what Lia put on the
// clipboard with them, sanitized like any stored record, or null.
async function readShortcutClipboard(text) {
  await shortcutClipboardWrite;
  const session = globalThis.chrome?.storage?.session;
  if (!session) return null;
  let stored;
  try {
    stored = (await session.get(SHORTCUT_CLIPBOARD_KEY))[SHORTCUT_CLIPBOARD_KEY];
  } catch (error) {
    console.warn("Unable to read the full copy of the copied shortcuts", error);
    return null;
  }
  if (!stored || typeof stored !== "object" || !sameClipboardText(stored.text, text)
      || !Array.isArray(stored.shortcuts) || !stored.shortcuts.length
      || stored.shortcuts.length > MAX_CLIPBOARD_SHORTCUTS) return null;
  // Positions are the source's cells, which keep its reading order. Inline
  // image bytes never belong in a profile record, so none are kept.
  const shortcuts = sanitizeStoredTiles(
    stored.shortcuts, { columns: MAX_GRID_DIMENSION, rows: MAX_GRID_DIMENSION }, { remaining: 0 }
  );
  return shortcuts.length === stored.shortcuts.length ? shortcuts : null;
}

// Cmd/Ctrl+V on the page, with or without a selection, adds Lia's full copy
// or the clipboard's links to the open profile. A field, menu, dialog, or drag
// keeps the browser's own paste.
function handleShortcutPaste(event) {
  if (!event.clipboardData || selectionShortcutsBlocked(event)) return;
  event.preventDefault();
  const text = event.clipboardData.getData("text/plain");
  void pasteShortcuts(text).catch(reportStorageChangeError);
}

async function pasteShortcuts(text) {
  // A held Cmd/Ctrl+V repeats; a second paste of the same text would replace
  // the result with "already added".
  if (state.shortcutPasting) return;
  state.shortcutPasting = true;
  try {
    if (tooManyPastedLines(text, MAX_CLIPBOARD_SHORTCUTS)) {
      showProfileCopyNotification(tooManyLinesMessage(MAX_CLIPBOARD_SHORTCUTS));
      return;
    }
    let candidates = await readShortcutClipboard(text);
    // Lia's own copy keeps its titles; plain links start with their hostname.
    const pastedLinks = !candidates;
    if (!candidates) {
      const links = linksFromText(text, {
        canonicalUrl: canonicalShortcutUrl,
        isSupportedUrl: isAddableShortcutUrl,
        maxLineLength: MAX_URL_LENGTH
      });
      if (!links) {
        showProfileCopyNotification("Only links can be pasted as shortcuts.");
        return;
      }
      // Positions only order the batch; the plan assigns the cells.
      candidates = links.map((url, index) => createTileFromUrl(parseUrl(url), { x: index, y: 0 }, url));
    }
    // A switch pressed before the paste loads its profile outside the save
    // queue, so the paste would otherwise land in the profile being left.
    // Wait for it: the paste goes to the profile the user switched to.
    while (pendingProfileSwitches.size) {
      await Promise.all([...pendingProfileSwitches].map((pendingSwitch) => pendingSwitch.settled));
    }
    const pressedIn = state.activeProfileId;
    let result = await pasteIntoActiveProfile(candidates);
    // A switch queued by another path, such as deleting the open profile,
    // committed first. The paste goes to the profile now open.
    if (result.status === "stale" && state.activeProfileId !== pressedIn) {
      result = await pasteIntoActiveProfile(candidates);
    }
    if (result.status === "stale") return;
    if (result.status === "no-room") {
      showProfileCopyNotification(pasteNoRoomMessage(result.plan, { canGrow: result.canGrow }));
      return;
    }
    if (result.copies.length) {
      updateGridLayout();
      renderChangedTiles(result.copies);
      // Copies fill free cells in reading order; show where they start.
      revealTileElement(tileElements.get(result.copies[0].id));
      if (pastedLinks) void refineShortcutTitles(result.copies).catch(reportStorageChangeError);
    }
    showProfileCopyNotification(pasteResultMessage({
      pasted: result.copies.length,
      duplicates: result.plan.duplicates
    }));
  } finally {
    state.shortcutPasting = false;
  }
}

// Plans against the committed record inside the save queue, so the paste
// lands after earlier edits and never moves what is already on the grid.
// Copies get new IDs and keep every other field except a context-menu add's
// request ID, as Copy to does. An uploaded icon whose asset is gone (its
// original was deleted and cleaned up) falls back to the URL's favicon, the
// same fallback an export uses.
function pasteIntoActiveProfile(candidates) {
  const profileId = state.activeProfileId;
  return enqueueActiveProfileSave(async () => {
    // Known before the storage-limit check, which counts an uploaded icon's
    // bytes: a gone asset must fall back, not fail the paste. The check
    // inside the write lock catches cleanup that runs after this.
    const missingAssetRefs = new Set(await missingProfileAssetRefs(
      [...new Set(candidates.map((candidate) => candidate.image).filter(isProfileAssetRef))]
    ));
    while (true) {
      const profile = state.activeProfile;
      if (!profile || profile.id !== profileId) return { status: "stale" };
      const bounds = sanitizeSettings(profile.settings);
      const plan = planShortcutCopy({
        shortcuts: candidates,
        destinationShortcuts: profile.tiles,
        blockedKeys: [...searchCellKeys(profile.searchWidget), ...notesCellKeys(profile.notesWidget)],
        columns: bounds.columns,
        rows: bounds.rows,
        canonicalUrl: canonicalShortcutUrl
      });
      if (!plan.fits) {
        const canGrow = bounds.columns < MAX_GRID_DIMENSION || bounds.rows < MAX_GRID_DIMENSION;
        return { status: "no-room", plan, canGrow };
      }
      if (!plan.placements.length) return { status: "pasted", plan, copies: [] };
      const copies = plan.placements.map(({ shortcut, x, y }) => {
        const { pendingAddRequestId, ...fields } = shortcut;
        const copy = { ...fields, id: crypto.randomUUID(), x, y };
        if (missingAssetRefs.has(copy.image)) {
          const parsedUrl = parseUrl(copy.url);
          copy.image = parsedUrl ? faviconForUrl(parsedUrl) : "";
        }
        return copy;
      });
      const tiles = [...profile.tiles, ...copies];
      assertActiveProfileWithinStorageLimit({ tiles });
      const nextProfile = { ...profile, tiles };
      try {
        await saveProfileRecord(nextProfile, {
          requiredAssetRefs: [...new Set(copies.map((copy) => copy.image).filter(isProfileAssetRef))]
        });
      } catch (error) {
        if (error?.name === "AbortError") return { status: "stale" };
        if (error?.name === "MissingAssetError") {
          for (const ref of error.refs) missingAssetRefs.add(ref);
          continue;
        }
        throw error;
      }
      state.activeProfile = nextProfile;
      state.tiles = tiles;
      activateIconView(tiles);
      markNewShortcuts(copies.map((copy) => copy.id));
      return { status: "pasted", plan, copies };
    }
  }, () => ({ status: "stale" }));
}

// On a grid larger than the window, a new shortcut's cell can sit past the
// visible edge. Scroll the board just enough to show it.
function revealTileElement(element) {
  element?.scrollIntoView({
    block: "nearest",
    inline: "nearest",
    behavior: reducedMotionQuery?.matches ? "auto" : "smooth"
  });
}

// The copy slides out of its original into its own cell. The individual
// `translate` property composes with the `transform` that positions every
// tile, so the animation needs no grid coordinates. The global
// reduced-motion rule in styles.css does not reach Web Animations, so this
// checks the preference itself.
function animateDuplicateEmerging(copyElement, originalElement) {
  if (!copyElement || !originalElement || document.hidden || reducedMotionQuery?.matches) return;
  const from = originalElement.getBoundingClientRect();
  const to = copyElement.getBoundingClientRect();
  const offset = `${from.left - to.left}px ${from.top - to.top}px`;
  // Kept above other shortcuts and widgets on the way, so a copy that lands
  // past a neighbor never passes behind it.
  copyElement.classList.add("is-emerging");
  const animation = copyElement.animate([
    { translate: offset, opacity: 0 },
    { translate: offset, opacity: 1, offset: 0.15 },
    { translate: "0px 0px" }
  ], { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  const settle = () => copyElement.classList.remove("is-emerging");
  animation.addEventListener("finish", settle);
  animation.addEventListener("cancel", settle);
}

let restoreEditorFocus = () => {};

function setTileEditorSaving(saving) {
  form.dataset.saving = String(saving);
  if (saving) {
    clearDialogError(dialog);
    restoreEditorFocus = focusKeeper([saveButton, duplicateButton, copyTileButton, deleteButton]);
  }
  deleteButton.disabled = saving;
  syncEditorStoreButtons();
  if (!saving) {
    restoreEditorFocus();
    restoreEditorFocus = () => {};
  }
}

// Save, Duplicate and Copy to wait while the editor saves and while a chosen
// icon is still being read, since each would store the form without it.
function syncEditorStoreButtons() {
  const busy = form.dataset.saving === "true" || editorLocalIconLoading;
  saveButton.disabled = busy;
  duplicateButton.disabled = busy;
  copyTileButton.disabled = busy;
  if (busy && copyToMenu.dataset.source === "editor") closeCopyToMenu();
}

// Set while bulk add is open from the Add dialog, which it replaces on screen.
// Holds Add's opener record, since closing a dialog forgets its record.
let bulkAddReturn = null;

// The list in Add multiple shortcuts. Each row keeps the text it was entered
// with, its plan (see bulk-add-policy.js), and its elements. `session`
// changes when the dialog closes, so a save that ends later leaves a newly
// opened list alone.
const bulkAdd = { rows: [], added: 0, notice: "", saving: false, session: 0 };
let bulkAddPointerDown = false;
// Set while the list waits for a grid size change in Settings. Holds the
// dialog's opener record, since closing a dialog forgets its record.
let bulkAddGridChange = null;
// The largest grid holds no more.
const MAX_BULK_ADD_ROWS = MAX_GRID_DIMENSION * MAX_GRID_DIMENSION;

function openBulkAddDialog() {
  // The button sits in the Add dialog, so the chain keeps Add's opener.
  inheritDialogOpener(bulkAddDialog, urlPromptDialog);
  bulkAddReturn = urlPromptDialog.open ? { record: dialogOpeners.get(urlPromptDialog) } : null;
  closeSettingsMenu();
  closeUrlPrompt();
  // A list still waiting from a grid size change comes back.
  if (!bulkAddGridChange) clearBulkAddRows();
  bulkAddCancelButton.textContent = "Cancel";
  showBulkAddDialog();
}

function showBulkAddDialog() {
  const resumed = Boolean(bulkAddGridChange);
  bulkAddGridChange = null;
  showModalDialog(bulkAddDialog, { focus: bulkUrlsInput });
  document.body.classList.add("modal-open");
  if (!resumed) return;
  bulkAdd.added = 0;
  bulkAdd.notice = "";
  bulkAddAnnouncement.textContent = "";
  // Icon downloads stop while the dialog is closed, so ask again.
  for (const row of bulkAdd.rows) row.iconUrl = null;
  renderBulkAdd();
}

// Opens Columns and Rows in Settings and keeps the list. Closing Settings
// brings it back.
function changeGridSizeFromBulkAdd(event) {
  if (bulkAdd.saving) return;
  for (const row of [...bulkAdd.rows]) commitBulkAddRow(row);
  const record = dialogOpeners.get(bulkAddDialog);
  bulkAddGridChange = { record, settingsOpen: false };
  // Settings can open only after the dialog's closing work, which closes it.
  dialogOpeners.set(bulkAddDialog, {
    ...record,
    next: () => {
      if (!bulkAddGridChange) return;
      openGridSizeSettings(event);
      bulkAddGridChange.settingsOpen = true;
    }
  });
  bulkAddDialog.close();
}

// Runs as Settings closes. When that opened something else, such as another
// menu or dialog, the list waits for the next Add multiple shortcuts.
function scheduleBulkAddResume() {
  if (!bulkAddGridChange?.settingsOpen) return;
  bulkAddGridChange.settingsOpen = false;
  setTimeout(() => {
    if (!bulkAddGridChange || document.querySelector("dialog[open]")
        || controlFlyouts().some(({ menu }) => !menu.hidden)) return;
    const { record } = bulkAddGridChange;
    if (record) dialogOpeners.set(bulkAddDialog, record);
    showBulkAddDialog();
  });
}

// Dismissing bulk add returns to the Add dialog, keeping its typed URL.
// Once it has added something, closing it closes both.
function closeBulkAddDialog({ completed = false } = {}) {
  if (completed) bulkAddReturn = null;
  bulkAddDialog.close();

  document.body.classList.remove("modal-open");
}

function returnFromBulkAddDialog() {
  const pending = bulkAddReturn;
  bulkAddReturn = null;
  // Another tab can fill the grid meanwhile; then the Add button's own
  // full-grid rule applies and focus returns to the original opener instead.
  if (!pending || urlPromptDialog.open || !findOpenPosition()) return;
  if (pending.record) dialogOpeners.set(urlPromptDialog, pending.record);
  showModalDialog(urlPromptDialog, { focus: bulkAddButton });
}

function clearBulkAddRows() {
  bulkAdd.session += 1;
  for (const row of bulkAdd.rows) discardBulkAddRow(row);
  Object.assign(bulkAdd, { rows: [], added: 0, notice: "", saving: false });
  bulkUrlsInput.value = "";
  bulkAddAnnouncement.textContent = "";
  bulkAddCancelButton.textContent = "Cancel";
  renderBulkAdd();
}

function isLinkText(text) {
  return Boolean(linksFromText(text, {
    canonicalUrl: canonicalShortcutUrl,
    isSupportedUrl: isAddableShortcutUrl,
    maxLineLength: MAX_URL_LENGTH
  }));
}

function bulkAddEntries(text, limit = Infinity) {
  return splitBulkAddEntries(text, { splitAddresses, isLink: isLinkText, limit });
}

function planBulkAdd(entries) {
  const { columns, rows } = gridBounds();
  const occupied = occupiedGridPositions();
  let room = 0;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) if (!occupied.has(positionKey(x, y))) room += 1;
  }
  return planBulkAddEntries(entries, {
    // Existing tiles may hold older, non-canonical strings.
    knownUrls: state.tiles.map((tile) => canonicalShortcutUrl(tile.url)),
    room,
    canonicalUrl: canonicalShortcutUrl,
    maxLength: MAX_URL_LENGTH,
    isSiteName,
    siteNameProblem,
    shortcutUrlProblem
  });
}

function bulkAddListRoom() {
  return MAX_BULK_ADD_ROWS - bulkAdd.rows.length;
}

// Puts the entries the list has room for at `index` and returns their rows.
function insertBulkAddRows(entries, index = bulkAdd.rows.length) {
  const room = bulkAddListRoom();
  const rows = entries.slice(0, room).map(createBulkAddRow);
  bulkAdd.rows.splice(index, 0, ...rows);
  bulkAdd.added = 0;
  bulkAdd.notice = entries.length > room
    ? `The list is full. Lia can hold up to ${MAX_BULK_ADD_ROWS} shortcuts.` : "";
  return rows;
}

// Moves entered text into the list. A list with a mistake in it shows the
// first one; otherwise the newest row shows. Text a full list has no room for
// stays in the field.
function enterBulkAddText(text) {
  const entries = bulkAddEntries(text);
  const rows = insertBulkAddRows(entries);
  bulkUrlsInput.value = entries.slice(rows.length).join("\n");
  renderBulkAdd();
  if (!rows.length) {
    bulkAddAnnouncement.textContent = bulkAdd.notice;
    return;
  }
  (rows.find(({ plan }) => plan.status === "invalid") || rows.at(-1)).element.scrollIntoView({ block: "nearest" });
  const [{ plan }] = rows;
  bulkAddAnnouncement.textContent = rows.length > 1
    ? `${rows.length} addresses in the list. ${bulkAddStatus.textContent}`.trim()
    : `${plan.label}: ${plan.note || "in the list"}.`;
}

function enterBulkAddDraft() {
  enterBulkAddText(bulkUrlsInput.value);
}

function handleBulkAddFieldKey(event) {
  if (event.key !== "Enter" || event.isComposing) return;
  event.preventDefault();
  if (event.repeat) return;
  // With nothing typed, Enter adds the list.
  if (bulkUrlsInput.value.trim()) enterBulkAddDraft();
  else if (!bulkAddSubmitButton.disabled) bulkAddForm.requestSubmit();
}

// Dropped and dictated text can bring line breaks without a paste event.
function handleBulkAddFieldInput() {
  if (/[\r\n]/.test(bulkUrlsInput.value)) enterBulkAddDraft();
  else syncBulkAddSubmit();
}

// A pasted link or list goes straight into the list. Anything else, such as
// part of an address, lands in the field as usual.
function handleBulkAddPaste(event) {
  const text = event.clipboardData?.getData("text/plain") || "";
  const { value, selectionStart, selectionEnd } = bulkUrlsInput;
  const kept = `${value.slice(0, selectionStart)}${value.slice(selectionEnd)}`.trim();
  const entries = bulkAddEntries(text, 2);
  if (entries.length < 2 && (kept || !isLinkText(text))) return;
  event.preventDefault();
  enterBulkAddText(kept ? `${kept}\n${text}` : text);
}

function createBulkAddRow(text) {
  const element = document.createElement("li");
  element.className = "bulk-add-row";
  const icon = document.createElement("span");
  icon.className = "icon-art bulk-add-icon";
  icon.setAttribute("aria-hidden", "true");
  const openButton = document.createElement("button");
  openButton.type = "button";
  openButton.className = "bulk-add-address";
  const label = document.createElement("span");
  label.className = "bulk-add-label";
  const note = document.createElement("span");
  note.className = "bulk-add-note";
  openButton.append(label, note);
  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "icon-button ghost";
  removeButton.title = "Remove";
  removeButton.append(bulkAddDialog.querySelector(".dialog-head svg").cloneNode(true));
  element.append(icon, openButton, removeButton);
  const row = { text, element, icon, openButton, label, note, removeButton, plan: null, iconUrl: null, editor: null };
  openButton.addEventListener("click", () => editBulkAddRow(row));
  removeButton.addEventListener("click", () => removeBulkAddRow(row, { focusNext: true }));
  return row;
}

// Ends the row's icon download, if one is still waiting.
function discardBulkAddRow(row) {
  closeBulkAddRowEditor(row);
  applyIconToElement(row.icon, "");
  row.element.remove();
}

function renderBulkAdd() {
  const plans = planBulkAdd(bulkAdd.rows.map(({ text }) => text));
  let previous = null;
  for (const [index, row] of bulkAdd.rows.entries()) {
    row.plan = plans[index];
    // Moving a row would close its open field, so only misplaced ones move.
    const next = previous ? previous.nextElementSibling : bulkAddList.firstElementChild;
    if (next !== row.element) bulkAddList.insertBefore(row.element, next);
    previous = row.element;
  }
  const empty = !bulkAdd.rows.length;
  bulkAddHint.hidden = !empty;
  bulkAddList.hidden = empty;
  // Icons load only for rows that are in an open dialog.
  for (const row of bulkAdd.rows) renderBulkAddRow(row);
  const message = bulkAdd.notice || bulkAddStatusMessage(plans, { added: bulkAdd.added });
  if (bulkAddStatus.textContent !== message) bulkAddStatus.textContent = message;
  bulkAddGridSizeButton.hidden = !countBulkAddStatus(plans, "no-room") || !gridCanGrow();
  syncBulkAddSubmit();
}

function renderBulkAddRow(row) {
  const { status, url, label, note } = row.plan;
  row.element.dataset.status = status;
  row.label.textContent = label;
  row.note.textContent = note;
  row.openButton.setAttribute("aria-label", `Edit ${label}${note ? `. ${note}` : ""}`);
  row.removeButton.setAttribute("aria-label", `Remove ${label}`);
  if (row.iconUrl === url) return;
  row.iconUrl = url;
  const parsed = url ? parseUrl(url) : null;
  if (parsed) setFallbackIconIdentity(row.icon, titleFromUrl(parsed), url);
  applyIconToElement(row.icon, parsed ? faviconForUrl(parsed) : "");
}

// The button counts what it would add, with the address still in the field.
function syncBulkAddSubmit() {
  const draft = bulkAddEntries(bulkUrlsInput.value, bulkAddListRoom());
  const plans = draft.length
    ? planBulkAdd([...bulkAdd.rows.map(({ text }) => text), ...draft])
    : bulkAdd.rows.map(({ plan }) => plan);
  const ready = countBulkAddStatus(plans, "ready");
  bulkAddSubmitButton.textContent = bulkAddSubmitLabel(ready);
  // With only a bad address typed, selecting the button says what is wrong.
  bulkAddSubmitButton.disabled = bulkAdd.saving || (!ready && !draft.length);
}

// Another tab, or a grid change, can take a cell or add a listed address.
function syncBulkAdd() {
  if (bulkAddDialog.open && !bulkAdd.saving) renderBulkAdd();
}

function removeBulkAddRow(row, { focusNext = false } = {}) {
  const index = bulkAdd.rows.indexOf(row);
  if (index < 0 || bulkAdd.saving) return;
  bulkAdd.rows.splice(index, 1);
  bulkAdd.added = 0;
  bulkAdd.notice = "";
  discardBulkAddRow(row);
  renderBulkAdd();
  if (focusNext) (bulkAdd.rows[index] || bulkAdd.rows[index - 1])?.removeButton.focus({ preventScroll: true });
  if (focusNext && !bulkAdd.rows.length) bulkUrlsInput.focus();
}

// Turns the row into a field. Enter or leaving the field keeps the change,
// Escape drops it, and clearing the field removes the row.
function editBulkAddRow(row) {
  if (row.editor || bulkAdd.saving) return;
  const field = document.createElement("span");
  field.className = "text-field";
  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "url";
  input.autocomplete = "off";
  input.autocapitalize = "off";
  input.spellcheck = false;
  input.maxLength = MAX_URL_LENGTH;
  input.value = row.text;
  input.id = `bulkAddRow-${crypto.randomUUID()}`;
  input.setAttribute("aria-label", "Web address");
  input.setAttribute("aria-describedby", `${input.id}Error`);
  field.append(input);
  const error = document.createElement("p");
  error.className = "field-error";
  error.id = `${input.id}Error`;
  error.setAttribute("role", "alert");
  row.editor = { input, field, error };
  row.element.classList.add("is-editing");
  row.openButton.hidden = true;
  row.openButton.after(field);
  row.element.append(error);
  showBulkAddRowProblem(row);
  input.focus({ preventScroll: true });
  input.select();
  row.element.scrollIntoView({ block: "nearest" });

  input.addEventListener("input", () => clearFieldError(input));
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (!event.repeat) commitBulkAddRow(row, { entered: true });
    } else if (event.key === "Escape") {
      // Only the edit ends; the dialog stays open.
      event.preventDefault();
      event.stopPropagation();
      closeBulkAddRowEditor(row, { focus: true });
    }
  });
  input.addEventListener("blur", () => {
    // Switching windows, such as to copy the right address, keeps the field.
    if (document.activeElement === input) return;
    if (!bulkAddPointerDown) {
      commitBulkAddRow(row);
      return;
    }
    // Closing the field now can move the rows before the press ends, and the
    // click would miss. The click comes first, then the edit is kept.
    const { session } = bulkAdd;
    const finish = () => setTimeout(() => {
      if (session === bulkAdd.session && row.editor?.input === input && document.activeElement !== input) commitBulkAddRow(row);
    });
    addEventListener("pointerup", finish, { once: true });
    addEventListener("pointercancel", finish, { once: true });
  });
}

function showBulkAddRowProblem(row) {
  const { input, error } = row.editor;
  error.textContent = row.plan.problem;
  if (row.plan.problem) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
}

function closeBulkAddRowEditor(row, { focus = false } = {}) {
  if (!row.editor) return;
  const { field, error } = row.editor;
  // Cleared first: removing a focused field fires its blur handler.
  row.editor = null;
  field.remove();
  error.remove();
  row.openButton.hidden = false;
  row.element.classList.remove("is-editing");
  if (focus) row.openButton.focus({ preventScroll: true });
}

function commitBulkAddRow(row, { entered = false } = {}) {
  if (!row.editor || bulkAdd.saving) return;
  const entries = bulkAddEntries(row.editor.input.value);
  if (!entries.length) {
    removeBulkAddRow(row);
    if (entered) bulkUrlsInput.focus();
    return;
  }
  // A full list has no room for the pieces, so the text stays whole.
  const [text, ...others] = entries.length - 1 > bulkAddListRoom() ? [row.editor.input.value.trim()] : entries;
  if (text !== row.text || others.length) {
    row.text = text;
    bulkAdd.added = 0;
    bulkAdd.notice = "";
    if (others.length) insertBulkAddRows(others, bulkAdd.rows.indexOf(row) + 1);
    renderBulkAdd();
  }
  if (entered && row.plan.status === "invalid") {
    showBulkAddRowProblem(row);
    row.element.scrollIntoView({ block: "nearest" });
    return;
  }
  closeBulkAddRowEditor(row, { focus: entered });
}

async function handleBulkAdd(event) {
  event.preventDefault();
  if (bulkAdd.saving) return;
  for (const row of [...bulkAdd.rows]) commitBulkAddRow(row);
  if (bulkUrlsInput.value.trim()) enterBulkAddDraft();
  // The page can have changed since the list was last drawn.
  renderBulkAdd();
  const ready = bulkAdd.rows.filter(({ plan }) => plan.status === "ready");
  if (!ready.length) {
    bulkUrlsInput.focus();
    return;
  }

  clearDialogError(bulkAddDialog);
  const { session } = bulkAdd;
  const restoreFocus = focusKeeper([bulkAddSubmitButton]);
  bulkAdd.saving = true;
  bulkAddSubmitButton.disabled = true;

  try {
    const occupied = occupiedGridPositions();
    const additions = ready.map(({ plan: { url } }) => {
      const position = findAvailablePositionInSet(occupied);
      occupied.add(positionKey(position.x, position.y));
      return createTileFromUrl(parseUrl(url), position, url);
    });
    const nextTiles = [...state.tiles, ...additions];
    assertActiveProfileWithinStorageLimit({ tiles: nextTiles });
    if (await saveTiles(nextTiles) === false) return;
    const committed = additions.map((tile) => findTile(tile.id)).filter(Boolean);
    markNewShortcuts(committed.map((tile) => tile.id));
    updateGridLayout();
    renderChangedTiles(additions);
    void refineShortcutTitles(committed).catch(reportStorageChangeError);
    // Additions fill free cells in reading order; show where they start.
    revealTileElement(tileElements.get(additions[0].id));
    if (session !== bulkAdd.session) return;

    // What could not be added stays, so it can be corrected. Duplicates are
    // on the page now, so they go too.
    const left = bulkAdd.rows.filter((row) => !ready.includes(row) && row.plan.status !== "duplicate");
    if (!left.length && !bulkUrlsInput.value.trim()) {
      closeBulkAddDialog({ completed: true });
      return;
    }
    for (const row of bulkAdd.rows) if (!left.includes(row)) discardBulkAddRow(row);
    bulkAdd.rows = left;
    bulkAdd.added = additions.length;
    bulkAdd.notice = "";
    bulkAddReturn = null;
    bulkAddCancelButton.textContent = "Done";
    bulkUrlsInput.focus();
  } finally {
    if (session === bulkAdd.session) {
      bulkAdd.saving = false;
      renderBulkAdd();
      if (bulkAdd.added) bulkAddAnnouncement.textContent = bulkAddStatus.textContent;
      restoreFocus();
    }
  }
}


function openDialog(focus) {
  showModalDialog(dialog, { focus });
  document.body.classList.add("modal-open");
}

function closeEditor() {
  editorSessionId += 1;
  setTileEditorSaving(false);
  cancelTitleFetch();
  dialog.close();

  document.body.classList.remove("modal-open");
}

// A pointer-opened editor starts focused on the dialog itself. Send the first
// forward Tab to Name rather than through the header and icon controls.
dialog.addEventListener("keydown", (event) => {
  if (event.key !== "Tab" || event.shiftKey || event.target !== dialog) return;
  event.preventDefault();
  fields.title.focus();
});

// Native dialogs can be dismissed with Escape, which does not invoke the
// button handlers above. Keep the page state in sync for every close path.
dialog.addEventListener("close", () => {
  // The close event arrives a task after close(). If the editor reopened in
  // between, openEditor already reset this state for the new session.
  if (dialog.open) return;
  editorSessionId += 1;
  setTileEditorSaving(false);
  cancelTitleFetch();
  editorLocalIconRequestId += 1;
  editorLocalIcon = null;
  editorIconPreviewRequestId += 1;
  clearTimeout(editorIconPreviewDebounceTimer);
  editorIconPreviewDebounceTimer = 0;
  resetEditorIconRefresh();
  pruneObsoleteAuxiliaryIconWork();
  document.body.classList.remove("modal-open");
});

async function startTitleAutofill(url, parsedUrl) {
  if (!connectedFeaturesEnabled()) {
    setTitleAutofillLoading(false);
    updateFaviconPreview();
    return;
  }
  if (!parsedUrl || !/^https?:$/.test(parsedUrl.protocol)) {
    setTitleAutofillLoading(false);
    updateFaviconPreview();
    return;
  }

  const requestId = ++titleFetchRequestId;
  const initialTitle = fields.title.value;
  const initialTitleRevision = titleInputRevision;
  setTitleAutofillLoading(true);

  try {
    const controller = new AbortController();
    titleFetchController = controller;
    const timeoutId = setTimeout(() => controller.abort(), TITLE_FETCH_TIMEOUT_MS);
    try {
      const title = await fetchPageTitle(url, controller.signal);
      if (connectedFeaturesEnabled() && title && titleAutofillCanApply(
        requestId,
        url,
        initialTitle,
        initialTitleRevision
      )) {
        fields.title.value = title;
        syncEditorFallbackIcon();
      }
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (error) {
    if (error.name !== "AbortError") console.warn("Autofill fetch failed", error);
  } finally {
    if (requestId !== titleFetchRequestId) return;
    titleFetchController = null;
    setTitleAutofillLoading(false);
    updateFaviconPreview();
  }
}

// Shared by editor autofill and link drops so both derive the same title.
async function fetchPageTitle(url, signal) {
  if (!connectedFeaturesEnabled()) throw new DOMException("Online features disabled", "AbortError");
  // fetch rejects a URL with credentials, and its error message repeats the
  // whole URL, password included, into the console log. Skip such lookups.
  const { username, password } = new URL(url);
  if (username || password) throw new DOMException("URL includes credentials", "AbortError");
  const response = await fetchRemote(url, {
    headers: { Accept: "text/html,application/xhtml+xml" },
    signal
  });
  if (!response.ok) throw new Error(`Title lookup failed with status ${response.status}`);
  if (!isHtmlResponse(response)) throw new Error("Title lookup did not return HTML");
  return readTitleFromResponse(response, MAX_TITLE_RESPONSE_BYTES);
}

function titleRequestIsCurrent(requestId, url) {
  return requestId === titleFetchRequestId && dialog.open && fields.url.value === url;
}

function titleAutofillCanApply(requestId, url, initialTitle, initialTitleRevision) {
  return titleRequestIsCurrent(requestId, url)
    && titleInputRevision === initialTitleRevision
    && fields.title.value === initialTitle;
}

function setTitleAutofillLoading(loading) {
  titleAutofillStatus.hidden = !loading;
}

function cancelTitleFetch() {
  titleFetchRequestId += 1;
  titleFetchController?.abort();
  titleFetchController = null;
  setTitleAutofillLoading(false);
}

function findTile(id) {
  return state.tiles.find((tile) => tile.id === id);
}

function findOpenPosition(occupied = occupiedGridPositions()) {
  return findAvailablePositionInSet(occupied);
}

function occupiedGridPositions(
  tiles = state.tiles,
  searchWidget = state.searchWidget,
  notesWidget = state.notesWidget
) {
  const occupied = new Set(tiles.map((tile) => positionKey(tile.x, tile.y)));
  for (const key of searchCellKeys(searchWidget)) occupied.add(key);
  for (const key of notesCellKeys(notesWidget)) occupied.add(key);
  return occupied;
}

function gridCanGrow() {
  return state.settings.columns < MAX_GRID_DIMENSION || state.settings.rows < MAX_GRID_DIMENSION;
}

function gridFullAdvice() {
  return gridCanGrow()
    ? "The grid is full. Increase the grid size in Settings, or delete a shortcut."
    : "The grid is full and can't get any larger. Delete a shortcut to make room.";
}

function showGridFullMessage() {
  const advice = gridFullAdvice();
  if (setDialogError(advice)) return;
  if (!gridCanGrow()) {
    showProfileCopyNotification(advice, { duration: SHORTCUT_UNDO_TIMEOUT_MS });
    return;
  }
  showProfileCopyNotification("The grid is full.", {
    status: advice,
    action: { label: "Change grid size", run: openGridSizeSettings }
  });
}

function openGridSizeSettings(event) {
  if (settingsMenu.hidden) toggleSettingsMenu();
  applyControlBarAutoHide();
  document.querySelector("#layoutSettingsTitle").scrollIntoView({ block: "center" });
  // A keyboard press continues on the first slider.
  if (event.detail === 0) settingsElement("columnsInput").focus({ preventScroll: true });
}

// Chromium keeps a scroll-driven animation's last value when its scroller
// stops overflowing, so a field that once scrolled kept its edge fade after
// shrinking to a short value or its placeholder. Restarting the animation
// against the now-inactive timeline clears the fade. Shortening a scrolled
// value scrolls it back, so the scroll event also covers value changes made
// in code.
function resetTextFieldFade(event) {
  const input = event.target;
  if (!(input instanceof HTMLElement)
      || !input.matches(".text-field > :is(input, textarea), .search-widget-input")
      || input.scrollWidth > input.clientWidth) return;
  input.style.animation = "none";
  void input.offsetWidth;
  input.style.animation = "";
}

// Image fields take a URL as text, or a local image pasted, dropped, or chosen
// with the file picker. Paste stays a native text-field action, so Chrome's
// context menu offers it without the clipboard-read permission.
function bindImageField(root, { isBusy, onImage, onUrlPaste, onClear }) {
  const input = root.querySelector(".image-field-box > input");
  const fileInput = root.querySelector(".image-field-file");
  const isLocal = () => root.dataset.state === "local";
  const acceptFile = (file) => {
    if (file && !isBusy()) onImage(file);
  };
  root.querySelector(".image-field-choose").addEventListener("click", () => {
    if (!isBusy()) fileInput.click();
  });
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    acceptFile(file);
  });
  input.addEventListener("paste", (event) => {
    const file = event.clipboardData?.files?.[0];
    if (file) {
      event.preventDefault();
      acceptFile(file);
      return;
    }
    if (!isLocal()) return;
    // Pasted text replaces a local image, as it would replace selected text.
    event.preventDefault();
    const text = event.clipboardData?.getData("text/plain").trim() || "";
    if (!text || isBusy()) return;
    if (!isHttpUrl(text)) {
      setImageFieldMessage(root, "Paste an image or an HTTP(S) image URL.");
      return;
    }
    setImageFieldMessage(root, "");
    onUrlPaste(text);
  });
  // A local image takes no typing; only a paste, drop, or Clear replaces it.
  input.addEventListener("beforeinput", (event) => {
    if (isLocal()) event.preventDefault();
  });
  input.addEventListener("input", () => syncImageFieldClear(root));
  root.querySelector(".image-field-clear").addEventListener("click", () => {
    if (isBusy()) return;
    setImageFieldMessage(root, "");
    onClear();
    input.focus();
  });

  const isFileDrag = (event) => Array.from(event.dataTransfer?.types || []).includes("Files");
  root.addEventListener("dragover", (event) => {
    if (!isFileDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    root.classList.add("is-dragging");
  });
  root.addEventListener("dragleave", (event) => {
    if (!root.contains(event.relatedTarget)) root.classList.remove("is-dragging");
  });
  root.addEventListener("drop", (event) => {
    root.classList.remove("is-dragging");
    if (!isFileDrag(event)) return;
    event.preventDefault();
    acceptFile(event.dataTransfer.files?.[0]);
  });
  // A file that misses the field would otherwise make the browser open it in
  // place of Lia, discarding the dialog.
  const container = root.closest("dialog, .settings-menu");
  for (const type of ["dragover", "drop"]) {
    container?.addEventListener(type, (event) => {
      if (!isFileDrag(event) || event.defaultPrevented) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "none";
    });
  }
}

// A local image shows as a thumbnail, "Custom image", and its stored
// dimensions. Lia does not keep file names, so the chip reads the same before
// and after a reload. It appears once its dimensions are read, never partly
// filled in.
function setImageFieldLocal(root, image) {
  root.dataset.state = image ? "local" : "url";
  const chip = root.querySelector(".image-field-chip");
  chip.hidden = !image || Boolean(image.loading);
  chip.classList.toggle("has-thumbnail", Boolean(image?.thumbnailUrl));
  chip.querySelector(".image-field-thumbnail").style.backgroundImage = image?.thumbnailUrl
    ? `url("${cssUrl(image.thumbnailUrl)}")`
    : "";
  const name = root.querySelector(".image-field-name");
  if (!image) {
    name.replaceChildren();
  } else if (image.width && image.height) {
    const dimensions = document.createElement("span");
    dimensions.className = "image-field-dimensions";
    dimensions.textContent = `${image.width} × ${image.height}`;
    name.replaceChildren(`${CUSTOM_IMAGE_NAME} `, dimensions);
  } else {
    name.replaceChildren(CUSTOM_IMAGE_NAME);
  }
  if (image) root.querySelector(".image-field-box > input").value = "";
  syncImageFieldClear(root);
}

function syncImageFieldClear(root) {
  root.querySelector(".image-field-clear").hidden = root.dataset.state !== "local"
    && !root.querySelector(".image-field-box > input").value;
}

// `invalid` marks the typed text itself as wrong, not a rejected image that
// left the field as it was.
function setImageFieldMessage(root, message, { invalid = false } = {}) {
  const hint = root.querySelector(".image-field-hint");
  const input = root.querySelector(".image-field-box > input");
  if (invalid) input.setAttribute("aria-invalid", "true");
  else input.removeAttribute("aria-invalid");
  if (!message) {
    hint.textContent = IMAGE_FIELD_HINT;
    delete hint.dataset.tone;
    return;
  }
  hint.dataset.tone = "error";
  growDialog(root.closest("dialog"), () => { hint.textContent = message; });
}

async function handleEditorLocalIcon(file) {
  const requestId = ++editorLocalIconRequestId;
  const isCurrent = () => requestId === editorLocalIconRequestId && dialog.open;
  setImageFieldMessage(tileImageField, "");
  // Save, Save new and Save to wait for the image they would store; a
  // disabled default button also blocks Enter submission.
  editorLocalIconLoading = true;
  syncEditorStoreButtons();
  let blob = null;
  let image = "";
  try {
    blob = await normalizeUploadedIcon(file);
    image = await blobToDataUrl(blob);
    if (!isSafeTileImageDataUrl(image)) throw new Error();
  } catch (error) {
    if (!isCurrent()) return;
    setImageFieldMessage(tileImageField, error?.name === "ImageResizeError" && error.message
      ? error.message
      : "Lia could not read this icon image. Use a static PNG, JPEG, WebP, or ICO.");
    return;
  } finally {
    if (requestId === editorLocalIconRequestId) {
      editorLocalIconLoading = false;
      syncEditorStoreButtons();
    }
  }
  if (!isCurrent()) return;
  editorLocalIcon = { blob, image };
  void showEditorLocalIcon(editorLocalIcon);
  updateFaviconPreview();
  syncEditorEdited();
}

// Shows the icon Lia will store, so a new and a saved icon read the same.
async function showEditorLocalIcon(icon) {
  if (!icon) {
    setImageFieldLocal(tileImageField, null);
    return;
  }
  const isCurrent = () => editorLocalIcon === icon;
  setImageFieldLocal(tileImageField, { loading: true });
  let thumbnailUrl = "";
  let dimensions = {};
  try {
    thumbnailUrl = isProfileAssetRef(icon.image)
      ? await getProfileAssetObjectUrl(icon.image)
      : icon.image;
    dimensions = await readImageDimensions(thumbnailUrl);
  } catch (error) {
    console.warn("Unable to read the icon's dimensions", error);
  }
  if (isCurrent()) setImageFieldLocal(tileImageField, { thumbnailUrl, ...dimensions });
}

function clearEditorLocalIcon() {
  editorLocalIconRequestId += 1;
  editorLocalIconLoading = false;
  syncEditorStoreButtons();
  editorLocalIcon = null;
  setImageFieldLocal(tileImageField, null);
  syncEditorEdited();
}

async function normalizeUploadedIcon(file) {
  if (!file) return null;
  if (file.size < 1 || file.size > MAX_ICON_SOURCE_BYTES) {
    throw namedError("ImageResizeError", `Use an icon image no larger than ${formatByteLimit(MAX_ICON_SOURCE_BYTES)}.`);
  }
  const contentType = file.type.toLowerCase();
  if (!SUPPORTED_ICON_TYPES.has(contentType)) {
    throw namedError("ImageResizeError", "Use a static PNG, JPEG, WebP, or ICO icon.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isSupportedStaticIconFormat(bytes, contentType)) {
    throw namedError("ImageResizeError", "Lia could not read this icon image. Use a static PNG, JPEG, WebP, or ICO.");
  }
  return normalizeIconBlob(
    new Blob([bytes], { type: contentType }),
    bytes,
    contentType,
    MAX_STORED_ICON_BYTES
  );
}

function normalizeUrl(value) {
  return normalizeShortcutUrl(value);
}

function parseUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

// Callers validate canonicalShortcutUrl(input) and pass it as url, so the
// length limit applies to the string that is stored.
function createTileFromUrl(parsedUrl, position, url) {
  return {
    id: crypto.randomUUID(),
    title: titleFromUrl(parsedUrl),
    url,
    image: faviconForUrl(parsedUrl),
    x: position.x,
    y: position.y
  };
}

function titleFromUrl(parsedUrl) {
  const hostname = parsedUrl.hostname.replace(/^www\./, "");
  return [...(hostname || parsedUrl.href)].slice(0, MAX_SHORTCUT_TITLE_LENGTH).join("");
}

function gridMetrics() {
  // state.layout already carries the live cell/gap. Returning the reference
  // avoids allocating a fresh object on every tile render and drag frame;
  // callers only destructure cell and gap.
  return state.layout;
}

function handleResize() {
  updateGridLayout();
  repositionTiles();
  // repositionTiles writes committed cells at the new size, so a drag's or a
  // pending release's preview is drawn again over them.
  drawShortcutMovePreview();
  renderSearchWidget();
  renderNotesWidget();
  scheduleActiveBackgroundDerivativeUpgrade();
  scheduleActiveIconAtlasBuild();
  positionDropTargets();
  // The shortcuts and slots take the new cell size at once, so the preview
  // does too instead of easing to it.
  gridPreview.classList.add("is-placing");
  if (state.gridDimensionPreview) {
    renderGridDimensionPreview(state.gridDimensionPreview.candidate);
  } else {
    renderGridPreview();
  }
  getComputedStyle(gridPreview).getPropertyValue("--grid-preview-x");
  gridPreview.classList.remove("is-placing");
  rebaseDragToLayout();
}

// A drag keeps its origin in pixels, and the rebuild above put the held item
// back in its committed cell. Moving the origin to the new cell size and
// replaying the pointer puts the held item back the same distance from its
// cell and works the target out again, so release lands where the target shows.
function rebaseDragToLayout() {
  const { cell, gap } = gridMetrics();
  const stride = cell + gap;
  if (state.dragging) {
    const { start } = state.dragging;
    start.pixelX = start.tileX * stride;
    start.pixelY = start.tileY * stride;
    for (const member of start.group || []) {
      member.pixelX = member.tileX * stride;
      member.pixelY = member.tileY * stride;
    }
  }
  for (const [drag, widget] of [[state.searchDragging, state.searchWidget], [state.notesDragging, state.notesWidget]]) {
    if (!drag) continue;
    drag.pixelX = widget.x * stride;
    drag.pixelY = widget.y * stride;
    drag.previewTargetKey = null;
  }
  // An edge resize works from the pointer's place on the grid, so it needs
  // only to draw again at the new cell size.
  if (state.widgetResizing) state.widgetResizing.edgesKey = null;
  if (keyboardDrag()) showKeyboardHeldItem();
  else replayDragPointer();
}

function gridBounds() {
  return {
    columns: state.settings.columns,
    rows: state.settings.rows
  };
}

function updateGridLayout() {
  const compactQuery = state.compactLayoutQuery
    || (state.compactLayoutQuery = matchMedia("(max-width: 760px)"));
  const compact = compactQuery.matches;
  const iconSize = state.settings.iconSize ?? 64;
  // Keep a fixed margin around the icon (matches the original 92-64=28 / 82-58=24)
  const cellPad = compact ? 24 : 28;
  const cell = iconSize + cellPad;
  const gap = compact ? 6 : 8;
  
  const columns = state.settings.columns;
  const rows = state.settings.rows;

  state.layout = { columns, rows, cell, gap };
  if (_layoutColumns !== columns) {
    document.documentElement.style.setProperty("--columns", String(columns));
    _layoutColumns = columns;
  }
  if (_layoutRows !== rows) {
    document.documentElement.style.setProperty("--rows", String(rows));
    _layoutRows = rows;
  }
  if (_layoutCell !== cell) {
    document.documentElement.style.setProperty("--cell", `${cell}px`);
    _layoutCell = cell;
  }
  if (_layoutGap !== gap) {
    document.documentElement.style.setProperty("--gap", `${gap}px`);
    _layoutGap = gap;
  }
  if (_layoutIconSize !== iconSize) {
    document.documentElement.style.setProperty("--icon", `${iconSize}px`);
    _layoutIconSize = iconSize;
  }
  placeFadingGridPreview();
}

/**
 * Applies the current iconSize setting by recalculating the full grid layout
 * (--icon, --cell, state.layout) and updating only tile transforms. The tile
 * nodes and their already-decoded images remain untouched.
 */
function applyIconSize({ render = true } = {}) {
  updateGridLayout();
  if (state.activeIconAtlas) {
    state.activeIconAtlas.plan.iconSize = state.settings.iconSize;
    refreshConnectedTileIcons();
    scheduleActiveIconAtlasBuild();
  }
  if (render) {
    repositionTiles();
    renderSearchWidget();
    renderNotesWidget();
  }
}

/**
 * Places tiles and widgets without their transform transitions until the next
 * paint, so they appear in their final positions instead of easing there.
 * Live icon resizing needs this because the centered grid changes its own
 * origin immediately. The first render and profile switches need it because
 * Search and Notes keep their elements and only change position. Two frames
 * ensure the update is painted before interaction transitions resume. Nothing
 * waits on these frames, so a hidden tab still commits at once.
 */
function suppressPositionTransitionsUntilPaint() {
  grid.classList.add("is-repositioning");
  if (state.positionTransitionFrame) {
    cancelAnimationFrame(state.positionTransitionFrame);
  }
  state.positionTransitionFrame = requestAnimationFrame(() => {
    state.positionTransitionFrame = requestAnimationFrame(() => {
      grid.classList.remove("is-repositioning");
      state.positionTransitionFrame = 0;
    });
  });
}

function applyLabelSize() {
  const labelSize = state.settings.labelSize ?? 12;
  document.documentElement.style.setProperty("--label-size", `${labelSize}px`);
}

function preloadedBackgroundColorHint() {
  const preloaded = state.preloadedBackground;
  if (!preloaded?.colorHint || state.settings.bgColorHint) return "";
  if (state.settings.bgType === "url"
      && preloaded.cacheKey === backgroundCacheKey(state.settings.bgVal)) {
    return preloaded.colorHint;
  }
  if (state.settings.bgType === "upload"
      && (preloaded.assetRef === state.settings.bgVal
        || preloaded.dataUrl === state.settings.bgVal)) {
    return preloaded.colorHint;
  }
  return "";
}

// The label shadow has to contrast with the label rather than the page, so
// the stylesheet picks it from whether the applied label color is light or dark.
function applyTileLabelColor(color) {
  const root = document.documentElement;
  root.style.setProperty("--tile-label-color", color);
  root.dataset.labelTone = higherContrastLabelColor(color) === LIGHT_LABEL_COLOR ? "dark" : "light";
}

function applyLabelColor({ backgroundColorHint = "" } = {}) {
  const settings = backgroundColorHint && !state.settings.bgColorHint
    ? { ...state.settings, bgColorHint: backgroundColorHint }
    : state.settings;
  const color = resolveLabelColor(settings, {
    prefersDark: effectiveThemeIsDark()
  });
  applyTileLabelColor(color);
  document.documentElement.style.setProperty("--tile-edit-color", resolveLabelColor({
    ...settings, labelColorMode: "auto"
  }, { prefersDark: effectiveThemeIsDark() }));
}

function isTile(tile) {
  return (
    tile &&
    typeof tile.id === "string" &&
    tile.id.length <= MAX_STORED_ID_LENGTH &&
    typeof tile.title === "string" &&
    tile.title.length <= MAX_SHORTCUT_TITLE_LENGTH * 2 &&
    [...tile.title].length <= MAX_SHORTCUT_TITLE_LENGTH &&
    isSupportedShortcutUrl(tile.url) &&
    isValidTileImage(tile.image) &&
    Number.isInteger(tile.x) &&
    Number.isInteger(tile.y)
  );
}

function isStoredTileShape(tile) {
  return tile
    && typeof tile.id === "string"
    && tile.id.length <= MAX_STORED_ID_LENGTH
    && typeof tile.title === "string"
    && tile.title.length <= MAX_SHORTCUT_TITLE_LENGTH * 2
    && [...tile.title].length <= MAX_SHORTCUT_TITLE_LENGTH
    && isSupportedShortcutUrl(tile.url)
    && Number.isInteger(tile.x)
    && Number.isInteger(tile.y);
}

function normalizeTilePositions(tiles, bounds = gridBounds()) {
  const occupied = new Set();
  const { columns, rows } = bounds;
  const normalized = new Array(tiles.length);

  // In-bounds tiles keep their cells first. Otherwise a clamped overflow tile
  // that reaches a cell before its owner would displace the owner, and the
  // displaced tile would cascade into cells that later tiles own.
  tiles.forEach((tile, index) => {
    if (tile.x < 0 || tile.x >= columns || tile.y < 0 || tile.y >= rows) return;
    const key = positionKey(tile.x, tile.y);
    if (occupied.has(key)) return;
    occupied.add(key);
    normalized[index] = { ...tile };
  });

  tiles.forEach((tile, index) => {
    if (normalized[index]) return;
    let x = clamp(tile.x, 0, columns - 1);
    let y = clamp(tile.y, 0, rows - 1);
    if (occupied.has(positionKey(x, y))) {
      const open = findAvailablePositionInSet(occupied, bounds) || { x: 0, y: 0 };
      x = open.x;
      y = open.y;
    }
    occupied.add(positionKey(x, y));
    normalized[index] = { ...tile, x, y };
  });
  return normalized;
}

function gridCanFitTiles(
  columns,
  rows,
  tiles = state.tiles,
  searchWidget = state.searchWidget,
  notesWidget = state.notesWidget
) {
  return combinedProfileLayoutHasSpace(tiles, [
    { widget: searchWidget, width: searchWidgetWidth(searchWidget), height: SEARCH_WIDGET_HEIGHT },
    { widget: notesWidget, ...notesWidgetSize(notesWidget) }
  ], { columns, rows });
}

function findAvailablePositionInSet(occupied, bounds = gridBounds()) {
  const { columns, rows } = bounds;
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < columns; x += 1) {
      if (!occupied.has(positionKey(x, y))) return { x, y };
    }
  }
  return null;
}

function positionKey(x, y) {
  return `${x}:${y}`;
}

function cssUrl(value) {
  return String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function clampInteger(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isInteger(numeric)) return fallback;
  return clamp(numeric, min, max);
}

function snapIconSizeToSliderStep(value) {
  const iconSize = clampInteger(value, ICON_SIZE_MIN, ICON_SIZE_MAX, DEFAULT_SETTINGS.iconSize);
  const stepOffset = Math.round((iconSize - ICON_SIZE_MIN) / ICON_SIZE_SLIDER_STEP);
  return ICON_SIZE_MIN + stepOffset * ICON_SIZE_SLIDER_STEP;
}

function isHttpUrl(value) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:")
      && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function isAddableShortcutUrl(value) {
  return shortcutUrlIsAddable(value, MAX_URL_LENGTH);
}

function isSupportedShortcutUrl(value) {
  return shortcutUrlIsSupported(value, MAX_URL_LENGTH);
}

function isValidTileImage(value) {
  if (value == null || value === "") return true;
  if (typeof value !== "string") return false;
  if (isProfileAssetRef(value)) return true;
  if (value.startsWith("data:")) return isSafeTileImageDataUrl(value);
  return value.length <= MAX_URL_LENGTH && isHttpUrl(value);
}

function normalizeTileImage(value, trustedUploadedIcons = null) {
  const image = typeof value === "string" ? value.trim() : "";
  if (trustedUploadedIcons?.has(image)) return image;
  if (isValidTileImage(image)) return image;
  throw new Error("The export file contains an invalid or oversized shortcut image.");
}

// Pages that Add page to Lia could not add, because the grid was full after a
// right-click that the greyed-out menu could not prevent. The user is on
// another page then, so the notice stays stored until they close it.
function storePendingNotice(requests) {
  // Two tabs can refuse different requests at once, and neither may drop the
  // other's. The lock is the one that closing the notice takes too.
  return withProfileStorageLock(() => mergePendingNotice(requests));
}

async function mergePendingNotice(requests) {
  const stored = await storageGet(PENDING_NOTICE_KEY);
  const known = Array.isArray(stored?.requestIds)
    ? stored.requestIds.filter((id) => typeof id === "string" && id.length <= MAX_STORED_ID_LENGTH)
    : [];
  // A request that is retried counts once.
  const requestIds = [...new Set([...known, ...requests.map(({ id }) => id)])].slice(-MAX_PENDING_NOTICE_REQUESTS);
  await storageSet(PENDING_NOTICE_KEY, {
    message: requestIds.length === 1
      ? `"${requests[0].title}" was not added because the grid is full.`
      : `${requestIds.length} pages were not added because the grid is full.`,
    requestIds
  });
}

let removePendingNotice = () => {};

// Every open tab shows the stored notice, and closing it in one tab closes it
// in all of them.
function syncPendingNotice(notice) {
  removePendingNotice();
  removePendingNotice = () => {};
  if (typeof notice?.message !== "string" || !notice.message || notice.message.length > 1_000) return;
  removePendingNotice = showProblemNotification(notice.message, {
    // It stays stored, so newer failures must not push it off the screen.
    keep: true,
    onDismiss: () => {
      withProfileStorageLock(() => storageRemove(PENDING_NOTICE_KEY)).catch((error) => {
        console.warn("Unable to clear a closed notice", error);
      });
    }
  });
}

/** Starts keeping the context-menu state current once the first view is up. */
function startContextMenuStateSync() {
  contextMenuStateSyncActive = true;
  return syncContextMenuState();
}

/** Whether the profile's committed grid has no free cell for a new shortcut. */
function profileGridIsFull(profile) {
  const settings = sanitizeSettings(profile.settings);
  const tiles = Array.isArray(profile.tiles) ? profile.tiles.filter(isTile) : [];
  return !findOpenPositionForProfile(
    tiles,
    settings,
    sanitizeSearchWidget(profile.searchWidget, settings),
    sanitizeNotesWidget(profile.notesWidget, settings)
  );
}

/**
 * Records whether the active profile's grid is full so the service worker can
 * grey out "Add page to Lia". The value derives from the committed profile
 * record and is rewritten only when it changes. A failed write is logged, not
 * reported: the worker treats a missing or stale flag as enabled, and this
 * must never mask a real profile-data save failure.
 */
function syncContextMenuState() {
  if (!contextMenuStateSyncActive || !globalThis.chrome?.storage?.local) return contextMenuStateSync;
  contextMenuStateSync = contextMenuStateSync.then(async () => {
    const stored = await storageGet(CONTEXT_MENU_STATE_KEY);
    // Read the page state after the await so the latest commit always wins.
    const profile = state.activeProfile;
    if (!profile || profile.id !== state.activeProfileId) return;
    const next = { profileId: profile.id, full: profileGridIsFull(profile) };
    if (stored?.profileId === next.profileId && stored?.full === next.full) return;
    await storageSet(CONTEXT_MENU_STATE_KEY, next);
  }).catch((error) => console.warn("Unable to update the context-menu state", error));
  return contextMenuStateSync;
}

function debounceSettingsUpdate(update, delay) {
  return debounce(() => update().catch(reportStorageChangeError), delay);
}

function debounce(callback, delay) {
  let timeout = 0;
  let pendingArgs = null;
  let pendingThis;

  const invoke = () => {
    const args = pendingArgs;
    const thisArg = pendingThis;
    timeout = 0;
    pendingArgs = null;
    pendingThis = undefined;
    return callback.apply(thisArg, args);
  };

  const debounced = function (...args) {
    pendingArgs = args;
    pendingThis = this;
    clearTimeout(timeout);
    timeout = setTimeout(invoke, delay);
  };

  debounced.flush = () => {
    if (!timeout) return undefined;
    clearTimeout(timeout);
    return invoke();
  };

  debounced.cancel = () => {
    clearTimeout(timeout);
    timeout = 0;
    pendingArgs = null;
    pendingThis = undefined;
  };

  return debounced;
}
