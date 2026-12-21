const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { appSource } = require("./app-source-helper.cjs");
const { gradientBaseColor } = require("../gradient-policy.js");

const stylesSource = fs.readFileSync(path.join(__dirname, "../styles.css"), "utf8");

// Returns the brace-balanced body of the first CSS rule whose selector starts
// at or after `start` within `source`.
function extractBraceBody(source, start) {
  const open = source.indexOf("{", start);
  if (open === -1) throw new Error("rule body not found");
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === "{") depth += 1;
    if (source[index] === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index);
    }
  }
  throw new Error("rule body is unterminated");
}

function ruleBody(selectorPrefix) {
  const index = stylesSource.indexOf(selectorPrefix);
  assert.notEqual(index, -1, `expected a rule starting with ${selectorPrefix}`);
  return extractBraceBody(stylesSource, index);
}

test("light glass is the default surface treatment in :root", () => {
  const root = ruleBody(":root {");
  assert.match(root, /--glass-surface:\s*rgba\(233, 237, 241, 0\.76\);/);
  assert.match(root, /--glass-surface-strong:\s*rgba\(233, 237, 241, 0\.8\);/);
});

test("light opaque is a solid surface without blur for :root[data-glass=\"opaque\"]", () => {
  const body = ruleBody(':root[data-glass="opaque"] {');
  assert.match(body, /--panel:\s*#fafbfc;/);
  assert.match(body, /--glass-surface:\s*#eef1f4;/);
  assert.match(body, /--glass-surface-strong:\s*#eef1f4;/);
  assert.match(body, /--glass-blur:\s*none;/);
});

test("auto-dark glass keeps the neutral charcoal palette in the media query", () => {
  const mediaStart = stylesSource.indexOf("@media (prefers-color-scheme: dark)");
  assert.notEqual(mediaStart, -1, "expected a dark media query");
  const mediaBlock = stylesSource.slice(
    mediaStart,
    stylesSource.indexOf("\n}\n", mediaStart) + 3
  );
  const inner = mediaBlock.indexOf(":root:not([data-theme=" + '"light"' + "])");
  assert.notEqual(inner, -1, "expected the auto-dark selector");
  const body = extractBraceBody(mediaBlock, inner);
  assert.match(body, /--glass-surface:\s*rgba\(24, 24, 24, 0\.76\);/);
  assert.match(body, /--glass-surface-strong:\s*rgba\(28, 28, 28, 0\.8\);/);
});

test("auto-dark opaque is a solid charcoal without blur within the media query", () => {
  assert.match(
    stylesSource,
    /:root:not\(\[data-theme="light"\]\)\[data-glass="opaque"\]\s*\{[^}]*--panel:\s*#2c2c2c;[^}]*--glass-surface:\s*#202020;[^}]*--glass-blur:\s*none;/
  );
  assert.match(
    stylesSource,
    /:root:not\(\[data-theme="light"\]\)\[data-glass="opaque"\]\s*\{[^}]*--glass-surface-strong:\s*#202020;/
  );
});

test("explicit dark glass mirrors the auto-dark glass surface", () => {
  const body = ruleBody(':root[data-theme="dark"] {');
  assert.match(body, /--glass-surface:\s*rgba\(24, 24, 24, 0\.76\);/);
  assert.match(body, /--glass-surface-strong:\s*rgba\(28, 28, 28, 0\.8\);/);
});

test("explicit dark opaque is a solid charcoal without blur", () => {
  const body = ruleBody(':root[data-theme="dark"][data-glass="opaque"] {');
  assert.match(body, /--panel:\s*#2c2c2c;/);
  assert.match(body, /--glass-surface:\s*#202020;/);
  assert.match(body, /--glass-surface-strong:\s*#202020;/);
  assert.match(body, /--glass-blur:\s*none;/);
});

test("selected items share one outline-free shadow token", () => {
  for (const selector of [".segmented input:checked + span {", '.search-widget-mode[aria-pressed="true"] {']) {
    assert.match(ruleBody(selector), /box-shadow:\s*var\(--selected-shadow\);/);
  }
  assert.doesNotMatch(stylesSource, /--selected-shadow:[^;]*inset/);
});

test("controls drawn over icon artwork use the solid control fill", () => {
  const body = ruleBody(".dialog-icon-action-button {");
  assert.match(body, /background:\s*var\(--panel-solid\);/);
  assert.match(ruleBody(":root {"), /--panel-solid:\s*#fafbfc;/);
  assert.match(ruleBody(':root[data-theme="dark"] {'), /--panel-solid:\s*#2c2c2c;/);
});

test("dialogs and flyout menus consume mode-responsive glass surfaces", () => {
  const dialogBody = ruleBody(".tile-dialog,");
  assert.match(dialogBody, /background:\s*var\(--glass-fill\);/);
  const flyoutBody = ruleBody(".settings-menu,");
  assert.match(flyoutBody, /background:\s*var\(--glass-fill-strong\);/);
  const noticeBody = ruleBody(".fatal-startup-notice");
  assert.match(noticeBody, /background:\s*var\(--glass-surface-strong\);/);
});

test("no fixed text surface bypasses the glass mode", () => {
  assert.doesNotMatch(stylesSource, /--glass-text-surface/);
});

test("Opaque is listed first and checked in the settings surface", () => {
  const html = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");
  const opaqueIndex = html.indexOf('<input type="radio" name="glassMode" value="opaque" checked>');
  const glassIndex = html.indexOf('<input type="radio" name="glassMode" value="glass">');
  assert.notEqual(opaqueIndex, -1, "expected a checked Opaque radio");
  assert.notEqual(glassIndex, -1, "expected an unchecked Glass radio");
  assert.ok(opaqueIndex < glassIndex, "Opaque must be listed before Glass");
});

test("appearance controls follow the documented order", () => {
  const html = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");
  const markers = [
    'name="theme"',
    'name="glassMode"',
    'id="bgTypeSelect"',
    'id="iconSizeSlider"',
    'id="showLabelsToggle"',
    'id="labelSizeSlider"',
    'id="labelColorModeSelect"'
  ].map((marker) => html.indexOf(marker));
  for (const [index, marker] of markers.entries()) {
    assert.notEqual(marker, -1, `expected appearance control ${index} in newtab.html`);
  }
  for (let i = 1; i < markers.length; i += 1) {
    assert.ok(markers[i - 1] < markers[i], `expected ${markers[i]} after ${markers[i - 1]}`);
  }
});

test("onboarding exposes the glass effect beneath the theme selector", () => {
  const html = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");
  const themeGroupIndex = html.indexOf('name="onboardingTheme"');
  const glassGroupIndex = html.indexOf('name="onboardingGlass"');
  assert.notEqual(themeGroupIndex, -1, "expected onboarding theme radios");
  assert.notEqual(glassGroupIndex, -1, "expected onboarding glass radios");
  assert.ok(themeGroupIndex < glassGroupIndex, "glass choice must follow theme");
  assert.match(html, /<input type="radio" name="onboardingGlass" value="opaque" checked>/);
  assert.match(
    appSource,
    /querySelectorAll\('input\[name="onboardingTheme"\], input\[name="onboardingGlass"\]'\)/
  );
  assert.match(appSource, /glassMode: choices \? choices\.settings\.glassMode : onboardingSetupStep\.querySelector\('input\[name="onboardingGlass"\]:checked'\)\?\.value/);
  assert.match(appSource, /document\.documentElement\.dataset\.glass = preview\.settings\.glassMode;/);
  assert.match(appSource, /function restoreCommittedOnboardingPresentation\(\) \{\s*applyTheme\(\);\s*applyGlassMode\(\);/);
});

test("applyGlassMode sets the data-glass attribute from settings", () => {
  assert.match(appSource, /function applyGlassMode\(\)/);
  assert.match(
    appSource,
    /document\.documentElement\.dataset\.glass = state\.settings\.glassMode;/
  );
});

test("glassMode is part of the per-profile settings surface", () => {
  assert.match(appSource, /glassMode: DEFAULT_GLASS_MODE,/);
  assert.match(appSource, /glassMode: sanitizeGlassMode\(source\.glassMode\),/);
});

test("applySettings and syncSettingsToUI both apply the glass mode", () => {
  const applySettingsBody = appSource.slice(
    appSource.indexOf("function applySettings()"),
    appSource.indexOf("function ", appSource.indexOf("function applySettings()") + 1)
  );
  assert.match(applySettingsBody, /applyGlassMode\(\)/);
  const syncBody = appSource.slice(
    appSource.indexOf("function syncSettingsToUI()"),
    appSource.indexOf("function ", appSource.indexOf("function syncSettingsToUI()") + 1)
  );
  assert.match(syncBody, /applyGlassMode\(\)/);
});

test("the glass policy is loaded before app.js in the script order", () => {
  const html = fs.readFileSync(path.join(__dirname, "../newtab.html"), "utf8");
  const glassIndex = html.indexOf('src="glass-policy.js"');
  const appIndex = html.indexOf('src="app.js"');
  assert.notEqual(glassIndex, -1, "expected glass-policy.js in newtab.html");
  assert.ok(glassIndex < appIndex, "glass-policy.js must load before app.js");
});

// Color helpers for the contrast checks below. Mixing follows CSS
// color-mix(in srgb) and alpha compositing over an opaque backdrop.
function parseColor(value) {
  const hex = value.match(/^#([\da-f]{6})$/i);
  if (hex) return [0, 2, 4].map((index) => parseInt(hex[1].slice(index, index + 2), 16)).concat(1);
  const rgba = value.match(/^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/);
  assert.ok(rgba, `unsupported color ${value}`);
  return rgba.slice(1).map(Number);
}

function token(body, name) {
  const match = body.match(new RegExp(`${name}:\\s*([^;]+);`));
  assert.ok(match, `expected ${name}`);
  return parseColor(match[1].trim());
}

function over([r, g, b, alpha], backdrop) {
  return [r, g, b].map((value, index) => value * alpha + backdrop[index] * (1 - alpha));
}

function mixRgb(a, percent, b) {
  return a.slice(0, 3).map((value, index) => value * percent + b[index] * (1 - percent));
}

function contrast(a, b) {
  const channel = (value) => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const palettes = {
  light: { base: ruleBody(":root {"), opaque: ruleBody(':root[data-glass="opaque"] {') },
  dark: { base: ruleBody(':root[data-theme="dark"] {'), opaque: ruleBody(':root[data-theme="dark"][data-glass="opaque"] {') }
};

test("Glass controls lift off the bar about as much as Opaque controls", () => {
  for (const [theme, { base, opaque }] of Object.entries(palettes)) {
    // The theme's default wallpaper base stands in for what shows through.
    const wallpaper = parseColor(gradientBaseColor("", theme));
    const glassSurface = over(token(base, "--glass-surface-strong"), wallpaper);
    const glassLift = contrast(over(token(base, "--panel"), glassSurface), glassSurface);
    const opaqueLift = contrast(token(opaque, "--panel"), token(opaque, "--glass-surface-strong"));
    assert.ok(Math.abs(glassLift - opaqueLift) <= 0.05,
      `${theme} Glass lift ${glassLift.toFixed(3)} should match Opaque ${opaqueLift.toFixed(3)}`);
  }
});

test("an open flyout's control-bar button is tinted with a readable icon", () => {
  const selector = '.control-bar :is(.icon-button, .profile-switcher)[aria-expanded="true"] {';
  const body = ruleBody(selector);
  assert.match(body, /background:\s*color-mix\(in srgb, var\(--accent\) 20%, var\(--panel-solid\)\);/);
  assert.match(body, /color:\s*color-mix\(in srgb, var\(--accent\) 60%, var\(--ink\)\);/);
  const hover = ruleBody(selector.replace(" {", ":hover {"));
  assert.match(hover, /background:\s*color-mix\(in srgb, var\(--accent\) 26%, var\(--panel-solid\)\);/);
  for (const [theme, { base }] of Object.entries(palettes)) {
    const accent = token(base, "--accent");
    const solid = token(base, "--panel-solid");
    const icon = mixRgb(accent, 0.6, token(base, "--ink"));
    for (const tint of [0.2, 0.26]) {
      const ratio = contrast(icon, mixRgb(accent, tint, solid));
      assert.ok(ratio >= 4.5, `${theme} icon on a ${tint * 100}% tint is ${ratio.toFixed(2)}:1`);
    }
  }
});

test("filled buttons keep white text readable at rest and on hover", () => {
  const white = [255, 255, 255];
  for (const [fill, selector] of [["--accent-fill", ".text-button.primary:hover {"], ["--danger-fill", ".text-button.danger:hover {"]]) {
    const percent = Number(ruleBody(selector).match(new RegExp(`color-mix\\(in srgb, var\\(${fill}\\) (\\d+)%, var\\(--ink\\)\\)`))[1]) / 100;
    for (const [theme, { base }] of Object.entries(palettes)) {
      // The accent fill is shared, so dark inherits it from :root.
      const color = base.includes(`${fill}:`) ? token(base, fill) : token(palettes.light.base, fill);
      for (const [state, value] of [["rest", color], ["hover", mixRgb(color, percent, token(base, "--ink"))]]) {
        const ratio = contrast(white, value);
        assert.ok(ratio >= 4.5, `${theme} ${fill} ${state} is ${ratio.toFixed(2)}:1`);
      }
    }
  }
});

test("the shared accent fill stands off the dark Opaque surface", () => {
  const surface = token(palettes.dark.opaque, "--glass-surface-strong");
  const ratio = contrast(token(palettes.light.base, "--accent-fill"), surface);
  assert.ok(ratio >= 3, `accent fill on dark Opaque is ${ratio.toFixed(2)}:1`);
});

test("Undo text stays readable on its button at rest and on hover", () => {
  assert.match(ruleBody(".shortcut-undo-button {"), /background:\s*color-mix\(in srgb, var\(--panel\) 72%, transparent\);[^}]*color:\s*var\(--accent\);/);
  assert.match(ruleBody(".shortcut-undo-button:hover {"), /background:\s*var\(--panel\);/);
  for (const [theme, { base, opaque }] of Object.entries(palettes)) {
    // Opaque is the measurable case; Glass depends on the wallpaper.
    const accent = token(base, "--accent");
    const panel = token(opaque, "--panel");
    for (const [state, backdrop] of [["rest", mixRgb(panel, 0.72, token(opaque, "--glass-surface-strong"))], ["hover", panel]]) {
      const ratio = contrast(accent, backdrop);
      assert.ok(ratio >= 4.5, `${theme} Undo ${state} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test("selected segments stand off their recessed track in every theme and style", () => {
  for (const selector of [".segmented input:checked + span {", '.search-widget-mode[aria-pressed="true"] {']) {
    assert.match(ruleBody(selector), /background:\s*var\(--selected-fill\);/);
  }
  // Light's track is an ink veil written as color-mix; dark's is a black rgba.
  const track = (body) => {
    const veil = body.match(/--control-track:\s*color-mix\(in srgb, var\(--ink\) (\d+)%, transparent\);/);
    return veil ? token(body, "--ink").slice(0, 3).concat(Number(veil[1]) / 100) : token(body, "--control-track");
  };
  const lift = (theme, base, style) => {
    const surface = style === base
      ? over(token(base, "--glass-surface-strong"), parseColor(gradientBaseColor("", theme)))
      : token(style, "--glass-surface-strong");
    const trackFill = over(track(base), surface);
    return contrast(over(token(style, "--selected-fill"), trackFill), trackFill);
  };
  const minimum = { light: 1.25, dark: 1.4 };
  for (const [theme, { base, opaque }] of Object.entries(palettes)) {
    const [glassLift, opaqueLift] = [lift(theme, base, base), lift(theme, base, opaque)];
    for (const [style, value] of [["Glass", glassLift], ["Opaque", opaqueLift]]) {
      assert.ok(value >= minimum[theme], `${theme} ${style} selected lift is ${value.toFixed(3)}`);
    }
    assert.ok(Math.abs(glassLift - opaqueLift) <= 0.05,
      `${theme} Glass selected lift ${glassLift.toFixed(3)} should match Opaque ${opaqueLift.toFixed(3)}`);
  }
});

test("every blurred glass surface tints over the grain, and Opaque fills are plain colors", () => {
  // Chromium's 8-bit blur shows rings behind glass unless the grain dithers
  // it under the tint. Walks every rule body so a new glass surface can't
  // miss it.
  const rules = [...stylesSource.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const blurred = rules.filter(([, , body]) => /backdrop-filter:\s*var\(--glass-blur\)/.test(body));
  assert.ok(blurred.length >= 9, `expected the glass surfaces, found ${blurred.length}`);
  for (const [, selector, body] of blurred) {
    assert.match(body, /background:\s*var\(--glass-fill(?:-strong)?\);/, `${selector.trim()} must use a glass fill`);
  }
  const root = ruleBody(":root {");
  assert.match(root, /--glass-grain:\s*url\("data:image\/png;base64,/);
  for (const [fill, surface] of [["--glass-fill", "--glass-surface"], ["--glass-fill-strong", "--glass-surface-strong"]]) {
    // The tint is the first, topmost layer, and the grain sits below it.
    assert.match(root, new RegExp(`${fill}:\\s*linear-gradient\\(var\\(${surface}\\), var\\(${surface}\\)\\),\\s*var\\(--glass-grain\\) 0 0 / var\\(--glass-grain-size\\);`));
  }
  const opaque = rules.filter(([, , body]) => /--glass-blur:\s*none;/.test(body));
  assert.equal(opaque.length, 3);
  for (const [, selector, body] of opaque) {
    assert.match(body, /--glass-fill:\s*var\(--glass-surface\);/, `${selector.trim()} must fill with a plain color`);
    assert.match(body, /--glass-fill-strong:\s*var\(--glass-surface-strong\);/, `${selector.trim()} must fill with a plain color`);
  }
});
