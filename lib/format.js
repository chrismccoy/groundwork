function toDate(value) {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const pad = (n) => String(n).padStart(2, '0');

function clockText(date, timeFormat) {
  const hours = date.getUTCHours();
  const minutes = pad(date.getUTCMinutes());
  if (timeFormat !== '12h') return `${pad(hours)}:${minutes}`;
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
}

export function formatUtc(value, timeFormat = '24h') {
  const date = toDate(value);
  if (!date) return '';
  return `${date.toISOString().slice(0, 10)} ${clockText(date, timeFormat)} UTC`;
}
