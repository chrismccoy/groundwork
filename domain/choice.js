export const optionButtons = (options) => options.map((option) => ({ value: option.key, label: option.label }));

export function createChoice({ options, defaultKey, message }) {
  const keys = options.map((option) => option.key);
  const is = (value) => keys.includes(value);
  return Object.freeze({
    options,
    defaultKey,
    message,
    is,
    label: (key) => options.find((option) => option.key === key)?.label ?? key,
    stored: (value) => (is(value) ? value : defaultKey),
  });
}
