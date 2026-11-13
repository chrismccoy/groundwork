import { createChoice } from './choice.js';

export const TIME_FORMATS = Object.freeze([
  Object.freeze({ key: '24h', label: '24-hour' }),
  Object.freeze({ key: '12h', label: '12-hour' }),
]);

export const DEFAULT_TIME_FORMAT = '24h';

export const TIME_FORMAT_MESSAGE = 'Choose a time format: 24h or 12h.';

export const TIME_FORMAT_CHOICE = createChoice({
  options: TIME_FORMATS,
  defaultKey: DEFAULT_TIME_FORMAT,
  message: TIME_FORMAT_MESSAGE,
});

export const isTimeFormat = TIME_FORMAT_CHOICE.is;

export const timeFormatLabel = TIME_FORMAT_CHOICE.label;
