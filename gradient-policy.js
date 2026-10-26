(function initializeLiaGradientPolicy(root, factory) {
  const policy = factory();
  if (typeof module === "object" && module.exports) module.exports = policy;
  else root.LiaGradientPolicy = policy;
}(typeof globalThis === "object" ? globalThis : this, () => {
  // Gradient backgrounds are stored as bgType "default" for compatibility with
  // profiles and exports made before presets existed; bgVal holds the preset
  // ID, and the original artwork keeps the empty ID.
  //
  // Each preset is a base color under four soft color clouds. Every light
  // variant stays light and every dark variant stays dark, so automatic label
  // colors can follow the effective theme as they do for the original
  // artwork. Colors are [base, cloud 1, cloud 2, cloud 3, cloud 4].
  const GRADIENT_PRESETS = Object.freeze([
    {
      id: "",
      name: "Default",
      light: ["#e6e8ed", "#b1a5df", "#eeb8a6", "#a6c8df", "#c2cfe6"],
      dark: ["#141820", "#3c355e", "#55383e", "#254c56", "#283455"]
    },
    {
      id: "berry",
      name: "Berry",
      light: ["#efe4ee", "#d896d0", "#a8a2ea", "#f0a8b8", "#e2c6e6"],
      dark: ["#160f1c", "#5a2160", "#2e2a72", "#62243a", "#331e45"]
    },
    {
      id: "ocean",
      name: "Ocean",
      light: ["#e2ebf0", "#8cc0e2", "#9ad6cd", "#b0c1f0", "#c6e1ec"],
      dark: ["#0c151c", "#173f5c", "#124c47", "#232f63", "#173040"]
    },
    {
      id: "ember",
      name: "Ember",
      light: ["#f1e7e0", "#f3a78c", "#f4c886", "#eaa1b5", "#efcfbd"],
      dark: ["#1c1210", "#682d1d", "#62441a", "#5c2440", "#38231e"]
    },
    {
      id: "forest",
      name: "Forest",
      light: ["#e2f0ee", "#7fd6cf", "#a6e3b8", "#8cc8ec", "#c9ece4"],
      dark: ["#0a1716", "#105a55", "#1f5a3a", "#174a6a", "#143a36"]
    },
    {
      id: "sorbet",
      name: "Sorbet",
      light: ["#f4eeec", "#9fe3c6", "#f3a0b6", "#f7cf8f", "#c7e8da"],
      dark: ["#12141a", "#1c5243", "#5e2338", "#5b4219", "#233a33"]
    },
    {
      id: "slate",
      name: "Slate",
      light: ["#e8eaee", "#8193ab", "#bcc6d4", "#cfc3b6", "#edf0f3"],
      dark: ["#111316", "#2b3139", "#38322c", "#232a33", "#1c2026"]
    }
  ].map((preset) => Object.freeze({
    ...preset,
    light: Object.freeze([...preset.light]),
    dark: Object.freeze([...preset.dark])
  })));

  const DEFAULT_GRADIENT_ID = "";
  const PRESETS_BY_ID = new Map(GRADIENT_PRESETS.map((preset) => [preset.id, preset]));

  function sanitizeGradientId(value) {
    return typeof value === "string" && PRESETS_BY_ID.has(value) ? value : DEFAULT_GRADIENT_ID;
  }

  function gradientPreset(id) {
    return PRESETS_BY_ID.get(sanitizeGradientId(id));
  }

  // The base color is the page's startup backdrop while the profile restores.
  function gradientBaseColor(id, effectiveTheme) {
    const preset = gradientPreset(id);
    return (effectiveTheme === "dark" ? preset.dark : preset.light)[0];
  }

  // Both variants are exposed as custom properties, and styles.css picks one
  // with the same selectors that resolve the theme, so the CSS fallback and
  // the swatches follow a theme change without script.
  function gradientCustomProperties(id) {
    const preset = gradientPreset(id);
    const properties = {};
    for (const variant of ["light", "dark"]) {
      preset[variant].forEach((color, index) => {
        properties[`--gradient-${variant}-${index === 0 ? "base" : `cloud-${index}`}`] = color;
      });
    }
    return properties;
  }

  return Object.freeze({
    DEFAULT_GRADIENT_ID,
    GRADIENT_PRESETS,
    sanitizeGradientId,
    gradientPreset,
    gradientBaseColor,
    gradientCustomProperties
  });
}));
