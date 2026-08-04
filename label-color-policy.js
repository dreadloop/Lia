(function initializeLiaLabelColorPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaLabelColorPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  const DEFAULT_LABEL_COLOR_MODE = "auto";
  const DEFAULT_LABEL_CUSTOM_COLOR = "";
  const DARK_LABEL_COLOR = "#252b34";
  const LIGHT_LABEL_COLOR = "#f0f2f5";
  const LABEL_COLOR_MODES = new Set(["auto", "white", "black", "custom"]);

  function isHexColor(value) {
    return typeof value === "string" && /^#[\da-f]{6}$/i.test(value);
  }

  function sanitizeLabelColorMode(value) {
    return LABEL_COLOR_MODES.has(value) ? value : DEFAULT_LABEL_COLOR_MODE;
  }

  function sanitizeLabelCustomColor(value) {
    return isHexColor(value) ? value.toLowerCase() : DEFAULT_LABEL_CUSTOM_COLOR;
  }

  function srgbChannelToLinear(value) {
    const channel = value / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  }

  function relativeLuminance(color) {
    if (!isHexColor(color)) return null;
    const red = parseInt(color.slice(1, 3), 16);
    const green = parseInt(color.slice(3, 5), 16);
    const blue = parseInt(color.slice(5, 7), 16);
    return 0.2126 * srgbChannelToLinear(red)
      + 0.7152 * srgbChannelToLinear(green)
      + 0.0722 * srgbChannelToLinear(blue);
  }

  function contrastRatio(first, second) {
    const firstLuminance = relativeLuminance(first);
    const secondLuminance = relativeLuminance(second);
    if (firstLuminance == null || secondLuminance == null) return 1;
    const lighter = Math.max(firstLuminance, secondLuminance);
    const darker = Math.min(firstLuminance, secondLuminance);
    return (lighter + 0.05) / (darker + 0.05);
  }

  function automaticBackgroundColor(settings) {
    if (settings?.bgType === "solid" && isHexColor(settings.bgVal)) {
      return settings.bgVal.toLowerCase();
    }
    if ((settings?.bgType === "url" || settings?.bgType === "upload")
        && isHexColor(settings.bgColorHint)) {
      return settings.bgColorHint.toLowerCase();
    }
    return "";
  }

  const LIGHT_LABEL_LUMINANCE = relativeLuminance(LIGHT_LABEL_COLOR);
  const DARK_LABEL_LUMINANCE = relativeLuminance(DARK_LABEL_COLOR);

  function higherContrastLabelColor(backgroundColor) {
    const bgLuminance = relativeLuminance(backgroundColor);
    if (bgLuminance == null) return DARK_LABEL_COLOR;
    const lightPair = Math.max(LIGHT_LABEL_LUMINANCE, bgLuminance) + 0.05;
    const lightDiv = Math.min(LIGHT_LABEL_LUMINANCE, bgLuminance) + 0.05;
    const darkPair = Math.max(DARK_LABEL_LUMINANCE, bgLuminance) + 0.05;
    const darkDiv = Math.min(DARK_LABEL_LUMINANCE, bgLuminance) + 0.05;
    return (lightPair / lightDiv) > (darkPair / darkDiv)
      ? LIGHT_LABEL_COLOR
      : DARK_LABEL_COLOR;
  }

  function resolveLabelColor(settings, { prefersDark = false } = {}) {
    const mode = sanitizeLabelColorMode(settings?.labelColorMode);
    if (mode === "white") return LIGHT_LABEL_COLOR;
    if (mode === "black") return DARK_LABEL_COLOR;
    if (mode === "custom") {
      const customColor = settings?.labelCustomColorSet === true
        ? sanitizeLabelCustomColor(settings?.labelCustomColor)
        : "";
      if (customColor) return customColor;
    }

    const backgroundColor = automaticBackgroundColor(settings);
    return backgroundColor
      ? higherContrastLabelColor(backgroundColor)
      : (prefersDark ? LIGHT_LABEL_COLOR : DARK_LABEL_COLOR);
  }

  return Object.freeze({
    DEFAULT_LABEL_COLOR_MODE,
    DEFAULT_LABEL_CUSTOM_COLOR,
    DARK_LABEL_COLOR,
    LIGHT_LABEL_COLOR,
    sanitizeLabelColorMode,
    sanitizeLabelCustomColor,
    automaticBackgroundColor,
    higherContrastLabelColor,
    resolveLabelColor
  });
}));
