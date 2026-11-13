import { BRAND_PALETTE } from './config/brand.js';

export default {
  content: { relative: true, files: ['./views/**/*.ejs', './public/js/**/*.js'] },
  theme: {
    extend: {
      fontSize: { meta: '11.5px', ui: '13px' },
      spacing: { 4.5: '18px', sidebar: '244px' },
      maxWidth: { public: '1120px' },
      colors: { brand: BRAND_PALETTE },
    },
  },
};
