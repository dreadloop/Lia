const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("@playwright/test");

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
const PROFILE_ASSET_CACHE_URL_PREFIX = "https://lia-profile-assets.invalid/v1/";
const PROFILE_ASSET_REF_PREFIX = "lia-asset:v1:";
const expectAtlas = process.env.LIA_EXPECT_ATLAS !== "0";
const coldAtlas = process.env.LIA_PERF_COLD_ATLAS === "1";

const allScenarios = [
  { id: "default", label: "Default profile", tileCount: 2 },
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

    if (scenario.id !== "default") {
      profile.searchWidget = { ...profile.searchWidget, enabled: false };
      profile.tiles = Array.from({ length: scenario.tileCount }, (_, index) => ({
        id: `perf-tile-${index}`,
        title: `Performance ${index + 1}`,
        url: `https://example.invalid/${index}`,
        image: "",
        x: index % 11,
        y: Math.floor(index / 11)
      }));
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
      const assetId = `perf-upload-${scenario.id}-${index}`;
      const assetUrl = `${keys.profileAssetCacheUrlPrefix}${encodeURIComponent(assetId)}`;
      await profileAssetCache.put(assetUrl, new Response(blob, {
        headers: { "content-type": "image/png" }
      }));
      const tileIndex = (scenario.remoteIconCount ?? 0) + index;
      profile.tiles[tileIndex].image = `${keys.profileAssetRefPrefix}${assetId}:${blob.size}`;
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
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      const url = `https://lia-perf.invalid/backgrounds/${width}x${height}.png`;
      backgroundSourceIdentity = `url:${url}`;
      await backgroundCache.put(url, new Response(blob, {
        headers: { "content-type": "image/png" }
      }));
      backgroundMetadata[url] = {
        cachedAt: Date.now(),
        byteSize: blob.size,
        contentType: "image/png"
      };
      profile.settings = {
        ...profile.settings,
        bgType: "url",
        bgVal: url,
        bgColorHint: "#769bb8"
      };
      cachedSourceBytes += blob.size;
      decodedPixelBytes += width * height * 4;
    }

    const metadataBytes = new TextEncoder().encode(JSON.stringify(profile)).length;
    const index = baseline.index.map((entry) => (
      entry.id === profile.id ? { ...entry, metadataBytes } : entry
    ));
    await chrome.storage.local.set({
      [`${keys.profilePrefix}${profile.id}`]: profile,
      [keys.hotProfileKey]: profile,
      [keys.profileIndexKey]: index,
      [keys.activeProfileKey]: profile.id,
      [keys.iconMetadataKey]: iconMetadata,
      [keys.backgroundMetadataKey]: backgroundMetadata,
      [keys.backgroundDerivativeMetadataKey]: {}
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
      profileAssetCacheName: PROFILE_ASSET_CACHE_NAME,
      profileAssetCacheUrlPrefix: PROFILE_ASSET_CACHE_URL_PREFIX,
      profileAssetRefPrefix: PROFILE_ASSET_REF_PREFIX
    }
  });
}

async function measureNavigation(context, extensionUrl) {
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.addInitScript(() => {
    globalThis.__liaPerfLongTasks = [];
    if (globalThis.PerformanceObserver?.supportedEntryTypes?.includes("longtask")) {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          globalThis.__liaPerfLongTasks.push({
            startTime: entry.startTime,
            duration: entry.duration
          });
        }
      });
      observer.observe({ type: "longtask", buffered: true });
    }
  });
  try {
    await page.goto(extensionUrl, { waitUntil: "domcontentloaded" });
    await page.locator("#controlBar:not(.is-loading)").waitFor();
    const measurement = await page.evaluate(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve()));
      return {
        usableMs: performance.now(),
        tileCount: document.querySelectorAll(".tile").length,
        iconAtlasActive: Boolean(state.activeIconAtlas?.objectUrl),
        backgroundDerivative: state.displayedBackgroundDerivative,
        backgroundRequirement: currentBackgroundDerivativeRequirement(),
        longTasks: globalThis.__liaPerfLongTasks || [],
        paints: performance.getEntriesByType("paint").map((entry) => ({
          name: entry.name,
          startTime: entry.startTime
        })),
        startupMarks: Object.fromEntries(
          performance.getEntriesByType("mark")
            .filter((entry) => entry.name.startsWith("lia:"))
            .map((entry) => [entry.name, entry.startTime])
        )
      };
    });
    if (pageErrors.length) throw new Error(pageErrors.join("; "));
    return measurement;
  } finally {
    await page.close();
  }
}

async function main() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "lia-perf-"));
  let context;
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: "chromium",
      headless: true,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`
      ]
    });
    await context.route(/^https?:\/\//, (route) => route.abort());
    let [serviceWorker] = context.serviceWorkers();
    if (!serviceWorker) serviceWorker = await context.waitForEvent("serviceworker");
    const extensionUrl = `chrome-extension://${new URL(serviceWorker.url()).host}/newtab.html`;
    const setupPage = context.pages()[0] || await context.newPage();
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

    const results = [];
    for (const scenario of scenarios) {
      const resources = await configureScenario(setupPage, baseline, scenario);
      await setupPage.reload();
      await setupPage.locator("#controlBar:not(.is-loading)").waitFor();
      if (resources.backgroundSourceIdentity) {
        resources.generatedDerivative = await setupPage.evaluate(async ({
          metadataKey,
          sourceIdentity
        }) => {
          const sourceUrl = sourceIdentity.slice("url:".length);
          const response = await (await getBackgroundResponseCache()).match(sourceUrl);
          const decoded = await decodeBackgroundBlob(await response.blob());
          try {
            await createBackgroundDerivative(
              decoded.image,
              sourceIdentity,
              currentBackgroundDerivativeRequirement()
            );
            await chrome.storage.local.set({
              [metadataKey]: state.backgroundDerivatives
            });
            const entry = state.backgroundDerivatives[sourceIdentity];
            return entry ? {
              width: entry.width,
              height: entry.height,
              byteSize: entry.byteSize,
              contentType: entry.contentType
            } : null;
          } finally {
            URL.revokeObjectURL(decoded.objectUrl);
          }
        }, {
          metadataKey: BACKGROUND_DERIVATIVE_METADATA_KEY,
          sourceIdentity: resources.backgroundSourceIdentity
        });
        if (!resources.generatedDerivative) {
          throw new Error(`Failed to prepare ${scenario.label} derivative`);
        }
      }
      if (expectAtlas && scenario.iconSize && (scenario.remoteIconCount ?? scenario.tileCount) >= 16) {
        for (let attempt = 0; attempt < 100; attempt += 1) {
          const generated = await setupPage.evaluate(async () => (
            (await (await caches.open("lia-icons-v2")).keys())
              .some((request) => request.url.startsWith("https://lia-icon-atlases.invalid/"))
          ));
          if (generated) break;
          await setupPage.waitForTimeout(100);
        }
      }
      const samples = [];
      for (let run = 0; run < warmupRuns + measuredRuns; run += 1) {
        if (coldAtlas) {
          await setupPage.evaluate(async () => {
            const cache = await caches.open("lia-icons-v2");
            const atlasRequests = (await cache.keys()).filter((request) => (
              request.url.startsWith("https://lia-icon-atlases.invalid/")
            ));
            await Promise.all(atlasRequests.map((request) => cache.delete(request)));
          });
        }
        const measurement = await measureNavigation(context, extensionUrl);
        if (run >= warmupRuns) samples.push(measurement);
      }
      const usableValues = samples.map((sample) => sample.usableMs);
      const longTasks = samples.flatMap((sample) => sample.longTasks);
      const startupStage = (start, end) => samples.map((sample) => (
        sample.startupMarks[end] - sample.startupMarks[start]
      ));
      const summarize = (values) => ({
        medianMs: rounded(percentile(values, 50)),
        p95Ms: rounded(percentile(values, 95))
      });
      const firstPaintValues = samples
        .map((sample) => sample.paints.find((entry) => entry.name === "first-paint")?.startTime)
        .filter(Number.isFinite);
      results.push({
        id: scenario.id,
        label: scenario.label,
        runs: samples.length,
        medianUsableMs: rounded(percentile(usableValues, 50)),
        p95UsableMs: rounded(percentile(usableValues, 95)),
        minUsableMs: rounded(Math.min(...usableValues)),
        maxUsableMs: rounded(Math.max(...usableValues)),
        tileCount: samples[0].tileCount,
        iconAtlasActive: samples[0].iconAtlasActive,
        displayedBackgroundDerivative: samples[0].backgroundDerivative,
        backgroundRequirement: samples[0].backgroundRequirement,
        longTaskCount: longTasks.length,
        maxLongTaskMs: rounded(Math.max(0, ...longTasks.map((task) => task.duration))),
        firstPaint: firstPaintValues.length ? summarize(firstPaintValues) : null,
        stages: {
          navigationToScript: summarize(samples.map((sample) => (
            sample.startupMarks["lia:script-start"]
          ))),
          scriptToInit: summarize(startupStage("lia:script-start", "lia:init-start")),
          prerequisites: summarize(startupStage("lia:prerequisites-start", "lia:prerequisites-end")),
          assetPreload: summarize(startupStage("lia:asset-preload-start", "lia:asset-preload-end")),
          render: summarize(startupStage("lia:render-start", "lia:render-end")),
          commitToUsableMeasurement: summarize(samples.map((sample) => (
            sample.usableMs - sample.startupMarks["lia:atomic-view-committed"]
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
        warmupRuns
      },
      notes: [
        "Times are relative to navigation start and end one animation frame after Lia becomes usable.",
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
    await context?.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
