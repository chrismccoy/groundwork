import { matchesAny, normalizeIp, parseEntry } from '../../lib/ip-range.js';
import { jsonError, renderPublic, wantsJson } from '../view/respond.js';

const FORBIDDEN_MESSAGE = 'The admin area is not available from this network.';

function refuse(req, res) {
  if (wantsJson(req)) return jsonError(res, 403, 'Forbidden');
  return renderPublic(res.status(403), 'pages/error', { title: 'Forbidden', message: FORBIDDEN_MESSAGE });
}

export function adminNoStore(_req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

export function adminAllowList(allowed) {
  const entries = allowed.map(parseEntry);
  return (req, res, next) => {
    if (!entries.length) return next();
    if (matchesAny(entries, normalizeIp(req.ip))) return next();
    return refuse(req, res);
  };
}
