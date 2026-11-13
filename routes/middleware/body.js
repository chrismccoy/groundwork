import express from 'express';

export const FORM_TEXT_BYTES = 64 * 1024;

export function formBodies() {
  return [express.urlencoded({ extended: false, limit: FORM_TEXT_BYTES }), express.json({ limit: FORM_TEXT_BYTES })];
}
