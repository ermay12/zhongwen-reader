const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// `svgpack` holds the bundled stroke-order SVGs (see scripts/pack-stroke-svgs.js).
// It is deliberately not an image extension: React Native routes image assets
// through the Android resource pipeline, which is far too slow for this volume.
config.resolver.assetExts = [...config.resolver.assetExts, 'svg', 'svgpack'];

module.exports = config;
