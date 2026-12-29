const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const extensionPath = process.env.LIA_EXTENSION_PATH
  ? path.resolve(process.env.LIA_EXTENSION_PATH)
  : path.resolve(__dirname, "../..");
const measuredRuns = positiveInteger(process.env.LIA_PERF_RUNS, 7);
const warmupRuns = positiveInteger(process.env.LIA_PERF_WARMUPS, 1, { allowZero: true });
const PROFILE_INDEX_KEY = "liaProfilesIndex:v3";
const ACTIVE_PROFILE_KEY = "liaActiveProfileId:v1";
const HOT_PROFILE_KEY = "liaHotProfileRecord:v1";
const PROFILE_KEY_PREFIX = "liaProfile:v2:";
const ICON_METADATA_KEY = "liaIconCacheMetadata:v2";
const BACKGROUND_METADATA_KEY = "liaBackgroundCacheMetadata:v2";
const BACKGROUND_DERIVATIVE_METADATA_KEY = "liaBackgroundDerivativeMetadata:v1";
const ICON_CACHE_NAME = "lia-icons-v2";
const BACKGROUND_CACHE_NAME = "lia-backgrounds-v2";
const PROFILE_ASSET_CACHE_NAME = "lia-profile-assets-v1";
const ICON_ATLAS_URL_PREFIX = "https://lia-icon-atlases.invalid/";
const BACKGROUND_DERIVATIVE_URL_PREFIX = "https://lia-background-derivatives.invalid/";
const REQUIRED_STARTUP_MARKS = [
  "lia:script-start", "lia:init-start", "lia:prerequisites-start", "lia:prerequisites-end",
  "lia:asset-preload-start", "lia:asset-preload-end", "lia:render-start", "lia:render-end",
  "lia:atomic-view-committed", "lia:first-frame", "lia:secondary-listeners-bound"
];
const expectAtlas = process.env.LIA_EXPECT_ATLAS !== "0";
const coldAtlas = process.env.LIA_PERF_COLD_ATLAS === "1";
const missingDerivative = process.env.LIA_PERF_MISSING_DERIVATIVE === "1";
const headless = process.env.LIA_PERF_HEADFUL !== "1";
const newTabNavigation = process.env.LIA_PERF_NEWTAB === "1";
const deviceScaleFactor = boundedNumber(process.env.LIA_PERF_DPR, 1, 1, 4);
const cpuSlowdown = boundedNumber(process.env.LIA_PERF_CPU_SLOWDOWN, 1, 1, 20);
const postStartupMs = positiveInteger(process.env.LIA_PERF_POST_STARTUP_MS, 500, { allowZero: true });
const viewport = {
  width: positiveInteger(process.env.LIA_PERF_WIDTH, 1280),
  height: positiveInteger(process.env.LIA_PERF_HEIGHT, 720)
};

const allScenarios = [
  { id: "default", label: "Default profile" },
  { id: "dense-fallback", label: "77 fallback-icon shortcuts", tileCount: 77 },
  { id: "cached-icons-8", label: "8 cached 128px icons", tileCount: 8, iconSize: 128 },
  { id: "cached-icons-16", label: "16 cached 128px icons", tileCount: 16, iconSize: 128 },
  {
    id: "cached-icons-35-plus-3-uploaded",
    label: "35 cached 128px icons and 3 uploaded icons",
    tileCount: 38,
    remoteIconCount: 35,
    iconSize: 128,
    displayIconSize: 200,
    uploadedIconSizes: [305, 554, 1000]
  },
  {
    id: "dense-cached-icons",
    label: "77 cached 128px icons",
    tileCount: 77,
    iconSize: 128
  },
  {
    id: "large-cached-icons",
    label: "40 cached 1000px icons",
    tileCount: 40,
    iconSize: 1000
  },
  {
    id: "full-hd-background",
    label: "Cached 1920x1080 background",
    tileCount: 2,
    background: { width: 1920, height: 1080 }
  },
  {
    id: "four-k-background",
    label: "Cached 3840x2160 background",
    tileCount: 2,
    background: { width: 3840, height: 2160 }
  },
  {
    id: "four-k-textured-jpeg",
    label: "Cached textured 3840x2160 JPEG (grain)",
    tileCount: 2,
    background: { width: 3840, height: 2160, texture: "grain", contentType: "image/jpeg" }
  },
  {
    id: "four-k-textured-jpeg-ridges",
    label: "Cached textured 3840x2160 JPEG (ridges)",
    tileCount: 2,
    background: { width: 3840, height: 2160, texture: "ridges", contentType: "image/jpeg" }
  },
  {
    id: "realistic",
    // A full 11x7 grid minus the Search (5x1) and Notes (3x3) footprints.
    label: "Realistic: Search, Notes, 63 cached icons, uploaded 4K background, Glass, 5 profiles",
    tileCount: 11 * 7 - 5 - 9,
    iconSize: 128,
    background: { width: 3840, height: 2160, upload: true },
    glass: true,
    notesText: "Synthetic benchmark note.\nShopping list\nCall back\nDraft outline",
    extraProfiles: 4
  }
];
const selectedScenarioIds = new Set(
  (process.env.LIA_PERF_SCENARIOS || "").split(",").filter(Boolean)
);
const scenarios = selectedScenarioIds.size
  ? allScenarios.filter((scenario) => selectedScenarioIds.has(scenario.id))
  : allScenarios;

function positiveInteger(value, fallback, { allowZero = false } = {}) {
  if (value == null || value === "") return fallback;
  const number = Number(value);
  const minimum = allowZero ? 0 : 1;
  if (!Number.isInteger(number) || number < minimum) {
    throw new Error(`Expected an integer of at least ${minimum}, received ${value}.`);
  }
  return number;
}

function boundedNumber(value, fallback, minimum, maximum) {
  if (value == null || value === "") return fallback;
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum || number > maximum) {
    throw new Error(`Expected a number between ${minimum} and ${maximum}, received ${value}.`);
  }
  return number;
}

function percentile(values, percentileValue) {
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.max(0, Math.ceil((percentileValue / 100) * sorted.length) - 1);
  return sorted[index];
}

function rounded(value) {
  return Math.round(value * 10) / 10;
}

async function configureScenario(page, baseline, scenario) {
  return page.evaluate(async ({
    baseline,
    scenario,
    keys
  }) => {
    const iconCache = await caches.open(keys.iconCacheName);
    const backgroundCache = await caches.open(keys.backgroundCacheName);
    const profileAssetCache = await caches.open(keys.profileAssetCacheName);
    await Promise.all([
      Promise.all((await iconCache.keys()).map((request) => iconCache.delete(request))),
      Promise.all((await backgroundCache.keys()).map((request) => backgroundCache.delete(request))),
      Promise.all((await profileAssetCache.keys()).map((request) => profileAssetCache.delete(request)))
    ]);

    const profile = structuredClone(baseline.profile);
    const iconMetadata = {};
    const backgroundMetadata = {};
    let cachedSourceBytes = 0;
    let decodedPixelBytes = 0;
    let backgroundSourceIdentity = "";

    const extraProfiles = [];
    const assetRefs = [];

    if (scenario.id !== "default") {
      const realistic = Boolean(scenario.notesText);
      if (realistic) {
        profile.searchWidget = { ...profile.searchWidget, enabled: true };
        profile.notesWidget = {
          ...LiaWidgetLayoutPolicy.createDefaultNotesWidget(profile.settings),
          enabled: true,
          text: scenario.notesText
        };
      } else {
        profile.searchWidget = { ...profile.searchWidget, enabled: false };
      }
      const occupied = new Set();
      if (realistic) {
        const { columns, rows } = profile.settings;
        const cover = (widget, width, height) => {
          for (let dy = 0; dy < height; dy += 1) {
            for (let dx = 0; dx < width; dx += 1) occupied.add(`${widget.x + dx},${widget.y + dy}`);
          }
        };
        cover(profile.searchWidget, 5, 1);
        cover(profile.notesWidget, 3, 3);
        if (occupied.size !== 14) throw new Error("Search and Notes footprints overlap or leave the grid");
        scenario.freeCells = [];
        for (let y = 0; y < rows; y += 1) {
          for (let x = 0; x < columns; x += 1) {
            if (!occupied.has(`${x},${y}`)) scenario.freeCells.push({ x, y });
          }
        }
        if (scenario.freeCells.length !== scenario.tileCount) {
          throw new Error(`Expected ${scenario.tileCount} free cells, found ${scenario.freeCells.length}`);
        }
      }
      profile.tiles = Array.from({ length: scenario.tileCount }, (_, index) => ({
        id: `perf-tile-${index}`,
        title: `Performance ${index + 1}`,
        url: `https://example.invalid/${index}`,
        image: "",
        ...(realistic
          ? scenario.freeCells[index]
          : { x: index % 11, y: Math.floor(index / 11) })
      }));
    }

    if (scenario.glass) {
      profile.settings = { ...profile.settings, glassMode: "glass" };
    }

    if (scenario.displayIconSize) {
      profile.settings = { ...profile.settings, iconSize: scenario.displayIconSize };
    }

    if (scenario.iconSize) {
      const remoteIconCount = scenario.remoteIconCount ?? scenario.tileCount;
      for (let index = 0; index < remoteIconCount; index += 1) {
        const canvas = document.createElement("canvas");
        canvas.width = scenario.iconSize;
        canvas.height = scenario.iconSize;
        const context = canvas.getContext("2d");
        context.fillStyle = `hsl(${(index * 47) % 360} 65% 45%)`;
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = "rgba(255, 255, 255, 0.9)";
        context.fillRect(index % canvas.width, index % canvas.height, 2, 2);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
        const url = `https://lia-perf.invalid/icons/${scenario.id}/${index}.png`;
        await iconCache.put(url, new Response(blob, {
          headers: {
            "content-type": "image/png",
            "x-lia-byte-size": String(blob.size)
          }
        }));
        iconMetadata[url] = {
          cachedAt: Date.now(),
          byteSize: blob.size,
          contentType: "image/png",
          static: true
        };
        profile.tiles[index].image = url;
        cachedSourceBytes += blob.size;
        decodedPixelBytes += scenario.iconSize * scenario.iconSize * 4;
      }
    }

    for (let index = 0; index < (scenario.uploadedIconSizes?.length || 0); index += 1) {
      const iconSize = scenario.uploadedIconSizes[index];
      const canvas = document.createElement("canvas");
      canvas.width = iconSize;
      canvas.height = iconSize;
      const context = canvas.getContext("2d");
      context.fillStyle = `hsl(${(index * 97 + 20) % 360} 60% 40%)`;
      context.fillRect(0, 0, iconSize, iconSize);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      // Match real uploads: durable browser storage plus the disposable read-through cache.
      const assetRef = await storeProfileAssetBlob(blob);
      const tileIndex = (scenario.remoteIconCount ?? 0) + index;
      profile.tiles[tileIndex].image = assetRef;
      cachedSourceBytes += blob.size;
      decodedPixelBytes += iconSize * iconSize * 4;
    }

    if (scenario.background) {
      const { width, height } = scenario.background;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      const gradient = context.createLinearGradient(0, 0, width, height);
      gradient.addColorStop(0, "#17324d");
      gradient.addColorStop(0.5, "#769bb8");
      gradient.addColorStop(1, "#d7b47a");
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);
      if (scenario.background.texture) {
        // Fixed-seed pixel detail avoids the unrealistically cheap decode of a gradient.
        // These fixtures are synthetic; no personal wallpapers enter the benchmark.
        const pixels = context.getImageData(0, 0, width, height);
        let seed = 0x1a2b3c4d;
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            seed ^= seed << 13;
            seed ^= seed >>> 17;
            seed ^= seed << 5;
            const noise = ((seed >>> 0) / 0xffffffff - 0.5) * 48;
            const detail = scenario.background.texture === "ridges"
              ? Math.sin(x * 0.13 + Math.sin(y * 0.04) * 5) * 24 + noise * 0.4
              : noise;
            const offset = (y * width + x) * 4;
            for (let channel = 0; channel < 3; channel += 1) {
              pixels.data[offset + channel] += detail;
            }
          }
        }
        context.putImageData(pixels, 0, 0);
      }
      const contentType = scenario.background.contentType || "image/png";
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, contentType, 0.92));
      if (!blob || blob.type !== contentType) throw new Error("Background fixture encoding failed");
      if (scenario.background.upload) {
        // Match real uploads: durable browser storage plus the read-through cache.
        const assetRef = await storeProfileAssetBlob(blob);
        backgroundSourceIdentity = `asset:${assetRef}`;
        assetRefs.push(assetRef);
        profile.settings = {
          ...profile.settings,
          bgType: "upload",
          bgVal: assetRef,
          bgColorHint: "#769bb8"
        };
      } else {
        const extension = contentType === "image/jpeg" ? "jpg" : "png";
        const url = `https://lia-perf.invalid/backgrounds/${scenario.id}.${extension}`;
        backgroundSourceIdentity = `url:${url}`;
        await backgroundCache.put(url, new Response(blob, {
          headers: { "content-type": blob.type }
        }));
        backgroundMetadata[url] = {
          cachedAt: Date.now(),
          byteSize: blob.size,
          contentType: blob.type
        };
        profile.settings = {
          ...profile.settings,
          bgType: "url",
          bgVal: url,
          bgColorHint: "#769bb8"
        };
      }
      cachedSourceBytes += blob.size;
      decodedPixelBytes += width * height * 4;
    }

    const byteLength = (value) => new TextEncoder().encode(JSON.stringify(value)).length;
    const metadataBytes = byteLength(profile);
    const index = baseline.index.map((entry) => (
      entry.id === profile.id ? { ...entry, metadataBytes, assetRefs } : entry
    ));
    const extraRecords = {};
    for (let number = 1; number <= (scenario.extraProfiles || 0); number += 1) {
      // Small synthetic profiles keep the index and storage realistic without
      // adding assets; only the active profile is read at startup.
      const extra = structuredClone(baseline.profile);
      extra.id = `perf-profile-${number}`;
      extra.name = `Profile ${number + 1}`;
      extra.tiles = Array.from({ length: 4 }, (_, tileIndex) => ({
        id: `perf-profile-${number}-tile-${tileIndex}`,
        title: `Extra ${number}.${tileIndex + 1}`,
        url: `https://example.invalid/profile-${number}/${tileIndex}`,
        image: "",
        x: tileIndex,
        y: 0
      }));
      extraRecords[`${keys.profilePrefix}${extra.id}`] = extra;
      index.push({ id: extra.id, name: extra.name, metadataBytes: byteLength(extra), assetRefs: [] });
    }
    await chrome.storage.local.set({
      ...extraRecords,
      [`${keys.profilePrefix}${profile.id}`]: profile,
      [keys.hotProfileKey]: profile,
      [keys.profileIndexKey]: index,
      [keys.activeProfileKey]: profile.id,
      [keys.iconMetadataKey]: iconMetadata,
      [keys.backgroundMetadataKey]: backgroundMetadata,
      [keys.backgroundDerivativeMetadataKey]: {},
      "liaOnboardingStatus:v1": "completed",
      "liaConnectedFeaturesConsent:v1": "declined"
    });
    return { cachedSourceBytes, decodedPixelBytes, backgroundSourceIdentity };
  }, {
    baseline,
    scenario,
    keys: {
      profileIndexKey: PROFILE_INDEX_KEY,
      activeProfileKey: ACTIVE_PROFILE_KEY,
      hotProfileKey: HOT_PROFILE_KEY,
      profilePrefix: PROFILE_KEY_PREFIX,
      iconMetadataKey: ICON_METADATA_KEY,
      backgroundMetadataKey: BACKGROUND_METADATA_KEY,
      backgroundDerivativeMetadataKey: BACKGROUND_DERIVATIVE_METADATA_KEY,
      iconCacheName: ICON_CACHE_NAME,
      backgroundCacheName: BACKGROUND_CACHE_NAME,
      profileAssetCacheName: PROFILE_ASSET_CACHE_NAME
    }
  });
}

function validateStartupMeasurement(measurement, pageErrors, completionError) {
  const missingMarks = REQUIRED_STARTUP_MARKS.filter((name) => (
    !Number.isFinite(measurement.startupMarks?.[name])
  ));
  const errors = [measurement.observationError, ...pageErrors].filter(Boolean);
  if (missingMarks.length) {
    const detail = errors.length ? `; page errors: ${errors.join("; ")}` : "";
    throw new Error(`Missing startup marks: ${missingMarks.join(", ")}${detail}`, {
      cause: completionError
    });
  }
  if (errors.length) throw new Error(errors.join("; "), { cause: completionError });
  if (completionError) {
    throw new Error("Startup observation did not complete after the atomic view commit", {
      cause: completionError
    });
  }
  if (measurement.onboardingVisible) throw new Error("Benchmark accidentally measured onboarding");
}

async function measureNavigation(context, extensionUrl, { cpuThrottle = cpuSlowdown } = {}) {
  const page = await context.newPage();
  const pageErrors = [];
  let session;
  let navigationError;
  page.on("pageerror", (error) => pageErrors.push(error.message));
  try {
    if (cpuThrottle !== 1) {
      session = await context.newCDPSession(page);
      await session.send("Emulation.setCPUThrottlingRate", { rate: cpuThrottle });
    }
    await page.addInitScript(({ postStartupMs }) => {
      const measurement = { longTasks: [], startupMarks: {}, readyMs: null, nextFrameMs: null };
      globalThis.__liaPerfMeasurement = measurement;
      const marks = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.name.startsWith("lia:")) continue;
          measurement.startupMarks[entry.name] = entry.startTime;
          if (entry.name !== "lia:atomic-view-committed" || measurement.readyMs !== null) continue;
          measurement.readyMs = entry.startTime;
          // A frame callback is an opportunity to paint, not evidence that a paint occurred.
          requestAnimationFrame(() => {
            try {
              measurement.nextFrameMs = performance.now();
              measurement.tileCount = document.querySelectorAll(".tile").length;
              measurement.iconAtlasActive = Boolean(state.activeIconAtlas?.objectUrl);
              measurement.backgroundDerivative = structuredClone(state.displayedBackgroundDerivative);
              measurement.backgroundRequirement = currentBackgroundDerivativeRequirement();
              measurement.searchVisible = !document.querySelector("#searchWidget")?.hidden;
              measurement.notesVisible = !document.querySelector("#notesWidget")?.hidden;
              measurement.glassMode = document.documentElement.dataset.glass;
              measurement.backgroundType = state.settings.bgType;
              measurement.profileCount = state.profiles.length;
              measurement.onboardingVisible = Boolean(document.querySelector("#onboardingDialog")?.open);
            } catch (error) {
              measurement.observationError = error.message;
              document.documentElement.dataset.liaPerfComplete = "true";
              return;
            }
            setTimeout(() => {
              measurement.observationEndMs = performance.now();
              measurement.complete = true;
              document.documentElement.dataset.liaPerfComplete = "true";
            }, postStartupMs);
          });
        }
      });
      marks.observe({ type: "mark", buffered: true });
      if (PerformanceObserver.supportedEntryTypes.includes("longtask")) {
        const longTasks = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            measurement.longTasks.push({ startTime: entry.startTime, duration: entry.duration });
          }
        });
        longTasks.observe({ type: "longtask", buffered: true });
      }
    }, { postStartupMs });
    await page.goto(newTabNavigation ? "chrome://newtab" : extensionUrl, { waitUntil: "domcontentloaded" });
    let completionError;
    try {
      await page.locator('html[data-lia-perf-complete="true"]').waitFor({ state: "attached" });
    } catch (error) {
      completionError = error;
    }
    const measurement = await page.evaluate(() => ({
      ...globalThis.__liaPerfMeasurement,
      paints: performance.getEntriesByType("paint").map((entry) => ({
        name: entry.name, startTime: entry.startTime
      }))
    }));
    validateStartupMeasurement(measurement, pageErrors, completionError);
    return measurement;
  } catch (error) {
    navigationError = error;
    throw error;
  } finally {
    // Keep throttling attached throughout measurement; detaching earlier can reset it.
    try {
      await session?.detach();
    } catch (error) {
      // A closed target may already have detached. Preserve the navigation failure.
      if (!navigationError) throw error;
    } finally {
      await page.close();
    }
  }
}

async function resetGeneratedCaches(serviceWorker) {
  await serviceWorker.evaluate(async ({ coldAtlas, missingDerivative, keys }) => {
    if (coldAtlas) {
      const cache = await caches.open(keys.iconCacheName);
      await Promise.all((await cache.keys())
        .filter((request) => request.url.startsWith(keys.iconAtlasUrlPrefix))
        .map((request) => cache.delete(request)));
    }
    if (missingDerivative) {
      const cache = await caches.open(keys.backgroundCacheName);
      await Promise.all((await cache.keys())
        .filter((request) => request.url.startsWith(keys.backgroundDerivativeUrlPrefix))
        .map((request) => cache.delete(request)));
      await chrome.storage.local.set({ [keys.backgroundDerivativeMetadataKey]: {} });
    }
  }, {
    coldAtlas,
    missingDerivative,
    keys: {
      iconCacheName: ICON_CACHE_NAME,
      backgroundCacheName: BACKGROUND_CACHE_NAME,
      iconAtlasUrlPrefix: ICON_ATLAS_URL_PREFIX,
      backgroundDerivativeUrlPrefix: BACKGROUND_DERIVATIVE_URL_PREFIX,
      backgroundDerivativeMetadataKey: BACKGROUND_DERIVATIVE_METADATA_KEY
    }
  });
}

async function main() {
  const unknownScenarios = [...selectedScenarioIds].filter((id) => !allScenarios.some((scenario) => scenario.id === id));
  if (unknownScenarios.length) throw new Error(`Unknown scenarios: ${unknownScenarios.join(", ")}`);
  // Loaded here because the unit tests import this file, and they must run
  // without installing packages.
  const { chromium } = require("@playwright/test");
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lia-perf-"));
  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless,
      viewport,
      deviceScaleFactor,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`
      ]
    });
    await context.route(/^https?:\/\//, (route) => route.abort());
    let [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) serviceWorker = await context.waitForEvent("serviceworker");
    const extensionUrl = `chrome-extension://${new URL(serviceWorker.url()).host}/newtab.html`;
    // Navigation to the first Lia script mark takes about 150 ms with no other
    // page open and about 60 ms with one. This idle page stays open so the
    // headline readiness number reflects the usual browser state.
    const idlePage = context.pages()[0] || await context.newPage();
    if (idlePage.url() !== "about:blank") await idlePage.goto("about:blank");
    let setupPage = await context.newPage();
    await setupPage.goto(extensionUrl);
    await setupPage.locator("#controlBar:not(.is-loading)").waitFor();
    const baseline = await setupPage.evaluate(async (keys) => {
      const stored = await chrome.storage.local.get([
        keys.profileIndexKey,
        keys.activeProfileKey,
        keys.hotProfileKey
      ]);
      return {
        index: stored[keys.profileIndexKey],
        profile: stored[keys.hotProfileKey]
      };
    }, {
      profileIndexKey: PROFILE_INDEX_KEY,
      activeProfileKey: ACTIVE_PROFILE_KEY,
      hotProfileKey: HOT_PROFILE_KEY
    });

    await setupPage.close();
    const results = [];
    for (const selectedScenario of scenarios) {
      const scenario = selectedScenario.id === "default"
        ? { ...selectedScenario, tileCount: baseline.profile.tiles.length }
        : selectedScenario;
      setupPage = await context.newPage();
      await setupPage.goto(extensionUrl);
      await setupPage.locator("#controlBar:not(.is-loading)").waitFor();
      const resources = await configureScenario(setupPage, baseline, scenario);
      await setupPage.reload();
      await setupPage.locator("#controlBar:not(.is-loading)").waitFor();
      resources.iconAtlasPlan = await setupPage.evaluate(() => {
        const plan = iconAtlasPlan();
        return {
          eligible: plan.eligible,
          reason: plan.reason || null,
          cellSize: plan.cellSize || null,
          width: plan.width || null,
          height: plan.height || null
        };
      });
      if (resources.backgroundSourceIdentity && !missingDerivative) {
        const preparation = await setupPage.evaluate(async ({
          metadataKey,
          sourceIdentity
        }) => {
          const blob = sourceIdentity.startsWith("asset:")
            ? await readProfileAssetBlob(sourceIdentity.slice("asset:".length))
            : await (await (await getBackgroundResponseCache())
              .match(sourceIdentity.slice("url:".length))).blob();
          const decoded = await decodeBackgroundBlob(blob);
          try {
            const source = {
              width: decoded.image.naturalWidth || decoded.image.width,
              height: decoded.image.naturalHeight || decoded.image.height
            };
            const requirement = currentBackgroundDerivativeRequirement();
            const dimensions = backgroundDerivativeDimensions(source, requirement);
            const derivativeExpected = Boolean(dimensions
              && (dimensions.width !== source.width || dimensions.height !== source.height));
            await createBackgroundDerivative(
              decoded.image,
              sourceIdentity,
              requirement,
              { sourceContentType: blob.type }
            );
            await chrome.storage.local.set({
              [metadataKey]: state.backgroundDerivatives
            });
            const entry = state.backgroundDerivatives[sourceIdentity];
            return {
              derivativeExpected,
              generatedDerivative: entry ? {
                width: entry.width,
                height: entry.height,
                byteSize: entry.byteSize,
                contentType: entry.contentType
              } : null
            };
          } finally {
            URL.revokeObjectURL(decoded.objectUrl);
          }
        }, {
          metadataKey: BACKGROUND_DERIVATIVE_METADATA_KEY,
          sourceIdentity: resources.backgroundSourceIdentity
        });
        resources.generatedDerivative = preparation.generatedDerivative;
        if (preparation.derivativeExpected && !resources.generatedDerivative) {
          throw new Error(`Failed to prepare ${scenario.label} derivative`);
        }
      }
      if (expectAtlas && !coldAtlas && resources.iconAtlasPlan.eligible) {
        for (let attempt = 0; attempt < 100; attempt += 1) {
          const generated = await setupPage.evaluate(async (keys) => (
            (await (await caches.open(keys.iconCacheName)).keys())
              .some((request) => request.url.startsWith(keys.iconAtlasUrlPrefix))
          ), { iconCacheName: ICON_CACHE_NAME, iconAtlasUrlPrefix: ICON_ATLAS_URL_PREFIX });
          if (generated) break;
          await setupPage.waitForTimeout(100);
        }
      }
      // Only the measured page and the idle blank page stay open. A setup
      // renderer otherwise changes focus, GPU and cache contention, and can
      // generate derivatives during a cold sample.
      await setupPage.close();
      const samples = [];
      const warmupSamples = [];
      for (let run = 0; run < warmupRuns + measuredRuns; run += 1) {
        if (coldAtlas || missingDerivative) await resetGeneratedCaches(serviceWorker);
        const measurement = await measureNavigation(context, extensionUrl);
        const shouldHaveAtlas = expectAtlas && !coldAtlas && resources.iconAtlasPlan.eligible;
        if (shouldHaveAtlas && !measurement.iconAtlasActive) {
          throw new Error(`${scenario.label} did not use the prepared atlas`);
        }
        if (resources.generatedDerivative && !missingDerivative && !measurement.backgroundDerivative) {
          throw new Error(`${scenario.label} did not use its prepared background copy`);
        }
        if (missingDerivative && measurement.backgroundDerivative) {
          throw new Error(`${scenario.label} unexpectedly used a generated background copy`);
        }
        if (coldAtlas && measurement.iconAtlasActive) {
          throw new Error(`${scenario.label} unexpectedly used a generated atlas`);
        }
        if (scenario.notesText) {
          const rendered = {
            searchVisible: true, notesVisible: true, glassMode: "glass",
            backgroundType: "upload", profileCount: scenario.extraProfiles + 1
          };
          for (const [key, expected] of Object.entries(rendered)) {
            if (measurement[key] !== expected) {
              throw new Error(`${scenario.label} rendered ${key}=${measurement[key]}, expected ${expected}`);
            }
          }
        }
        if (measurement.tileCount !== scenario.tileCount) {
          throw new Error(`${scenario.label} rendered ${measurement.tileCount} shortcuts, expected ${scenario.tileCount}`);
        }
        (run >= warmupRuns ? samples : warmupSamples).push(measurement);
      }
      const readyValues = samples.map((sample) => sample.readyMs);
      const usableValues = samples.map((sample) => sample.nextFrameMs);
      const longTasks = samples.flatMap((sample) => sample.longTasks);
      const startupStage = (start, end) => samples.map((sample) => (
        sample.startupMarks[end] - sample.startupMarks[start]
      ));
      const summarize = (values) => ({
        medianMs: rounded(percentile(values, 50)),
        p95Ms: values.length >= 20 ? rounded(percentile(values, 95)) : null,
        samples: values.length
      });
      const firstPaintValues = samples
        .map((sample) => sample.paints.find((entry) => entry.name === "first-paint")?.startTime)
        .filter(Number.isFinite);
      const stageDurations = (sample) => ({
        navigationToScriptMs: rounded(sample.startupMarks["lia:script-start"]),
        prerequisitesMs: rounded(
          sample.startupMarks["lia:prerequisites-end"] - sample.startupMarks["lia:prerequisites-start"]
        ),
        assetPreloadMs: rounded(
          sample.startupMarks["lia:asset-preload-end"] - sample.startupMarks["lia:asset-preload-start"]
        ),
        renderMs: rounded(sample.startupMarks["lia:render-end"] - sample.startupMarks["lia:render-start"])
      });
      results.push({
        id: scenario.id,
        label: scenario.label,
        runs: samples.length,
        // Warmup runs may still compile app.js before V8 caches its code, so
        // they are reported on their own and excluded from every statistic
        // below. The setup page has already loaded Lia, so they are not a
        // guaranteed cold-compile sample.
        warmupSamples: warmupSamples.map((sample) => ({
          readyMs: rounded(sample.readyMs),
          nextFrameOpportunityMs: rounded(sample.nextFrameMs),
          ...stageDurations(sample)
        })),
        ready: summarize(readyValues),
        nextFrameOpportunity: summarize(usableValues),
        // Retained for existing report consumers; these fields mean next-frame opportunity.
        medianUsableMs: rounded(percentile(usableValues, 50)),
        p95UsableMs: samples.length >= 20 ? rounded(percentile(usableValues, 95)) : null,
        minUsableMs: rounded(Math.min(...usableValues)),
        maxUsableMs: rounded(Math.max(...usableValues)),
        tileCount: samples[0].tileCount,
        iconAtlasActive: samples[0].iconAtlasActive,
        iconAtlasPlan: resources.iconAtlasPlan,
        displayedBackgroundDerivative: samples[0].backgroundDerivative,
        backgroundRequirement: samples[0].backgroundRequirement,
        longTaskCount: longTasks.length,
        maxLongTaskMs: rounded(Math.max(0, ...longTasks.map((task) => task.duration))),
        firstPaint: firstPaintValues.length ? summarize(firstPaintValues) : null,
        firstContentfulPaint: (() => {
          const values = samples.map((sample) => sample.paints
            .find((entry) => entry.name === "first-contentful-paint")?.startTime)
            .filter(Number.isFinite);
          return values.length ? summarize(values) : null;
        })(),
        postStartup: {
          requestedObservationMs: postStartupMs,
          longTaskCount: samples.reduce((count, sample) => count + sample.longTasks
            .filter((task) => task.startTime >= sample.nextFrameMs).length, 0),
          maxLongTaskMs: rounded(Math.max(0, ...samples.flatMap((sample) => sample.longTasks
            .filter((task) => task.startTime >= sample.nextFrameMs).map((task) => task.duration))))
        },
        stages: {
          navigationToScript: summarize(samples.map((sample) => (
            sample.startupMarks["lia:script-start"]
          ))),
          scriptToInit: summarize(startupStage("lia:script-start", "lia:init-start")),
          prerequisites: summarize(startupStage("lia:prerequisites-start", "lia:prerequisites-end")),
          assetPreload: summarize(startupStage("lia:asset-preload-start", "lia:asset-preload-end")),
          render: summarize(startupStage("lia:render-start", "lia:render-end")),
          commitToUsableMeasurement: summarize(samples.map((sample) => (
            sample.nextFrameMs - sample.startupMarks["lia:atomic-view-committed"]
          )))
        },
        cachedSourceBytes: resources.cachedSourceBytes,
        estimatedDecodedPixelBytes: resources.decodedPixelBytes,
        generatedDerivative: resources.generatedDerivative || null
      });
      process.stderr.write(`Measured ${scenario.label}\n`);
    }

    const report = {
      benchmark: "lia-startup",
      generatedAt: new Date().toISOString(),
      environment: {
        platform: process.platform,
        arch: process.arch,
        node: process.version,
        chromium: await context.browser().version(),
        measuredRuns,
        warmupRuns,
        headless,
        navigation: newTabNavigation ? "chrome://newtab" : "extension URL",
        viewport,
        deviceScaleFactor,
        cpuSlowdown,
        missingDerivative,
        coldAtlas,
        postStartupMs
      },
      notes: [
        "Readiness is Lia's atomic view commit; the next-frame opportunity comes from an in-page observer, without Playwright polling in its timestamp.",
        "A frame callback is not a paint. Browser first-paint and first-contentful-paint are separate entries and may be unavailable in headless extension pages.",
        "With postStartupMs=0, paint and long-task entries can be incomplete because there is no additional observation window.",
        "p95 is null with fewer than 20 samples; min/max describe short runs without claiming a stable tail percentile.",
        "Setup pages are closed during measurement; onboarding is completed and connected features are declined.",
        "One idle about:blank page stays open throughout. Navigation to the first Lia script mark takes about 150 ms with no other page open and about 60 ms with one, so an empty browser would inflate the readiness number.",
        "Missing-derivative mode clears only generated background copies before every navigation and preserves source images.",
        "Warmup runs are reported per scenario as warmupSamples and are excluded from every statistic. They follow the setup page, so V8 may already hold a code cache for them.",
        "Results are observational and intentionally have no pass/fail timing threshold.",
        "Estimated decoded pixel bytes use width x height x 4 and exclude browser overhead."
      ],
      scenarios: results
    };
    const serializedReport = `${JSON.stringify(report, null, 2)}\n`;
    if (process.env.LIA_PERF_OUTPUT) {
      fs.writeFileSync(path.resolve(process.env.LIA_PERF_OUTPUT), serializedReport);
    } else {
      process.stdout.write(serializedReport);
    }
  } finally {
    try {
      await context?.close();
    } finally {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { measureNavigation, resetGeneratedCaches, REQUIRED_STARTUP_MARKS };
