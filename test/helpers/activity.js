const ROWS_READ = 500;

export function activityRows(context, kind) {
  return context.activity.list({ limit: ROWS_READ }).filter((row) => row.kind === kind);
}

export function activityLog(context, { kinds, area, personId } = {}) {
  return context.activity
    .list({ limit: ROWS_READ, area, personId })
    .filter((row) => !kinds || kinds.includes(row.kind))
    .reverse();
}
