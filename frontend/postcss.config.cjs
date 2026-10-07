module.exports = {
  plugins: [
    require('postcss-preset-mantine'),
    // Plain colours for browsers without color-mix() (Windows 7's Chrome / Edge 109).
    require('./postcss/colorMixFallback.cjs'),
  ],
};
