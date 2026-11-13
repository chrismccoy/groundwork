import express from 'express';
import { PUBLIC_DIR } from '../../config/root.js';
import { MS_PER_DAY, MS_PER_SECOND } from '../../lib/time.js';

export function publicFiles() {
  return express.static(PUBLIC_DIR, { index: false });
}

const FAVICON_MAX_AGE = MS_PER_DAY / MS_PER_SECOND;

export function noFavicon(_req, res) {
  res.set('Cache-Control', `public, max-age=${FAVICON_MAX_AGE}`).status(204).end();
}
