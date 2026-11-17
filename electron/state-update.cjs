const { isDeepStrictEqual } = require("node:util");

const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Apply only edits made since this renderer's previous snapshot. */
function applyStateChanges(current, next, previous) {
  if (isDeepStrictEqual(next, previous)) return current;
  if (!isObject(current) || !isObject(next) || !isObject(previous))
    return next;
  if (
    previous.version === 1 &&
    current.session?.id !== previous.session?.id &&
    next.session?.id === previous.session?.id &&
    !isDeepStrictEqual(next.session, previous.session)
  )
    return current;
  // A new task owns a new queue, answers and completion set as one unit.
  if (Object.hasOwn(next, "id") && next.id !== previous.id) return next;

  const entries = new Map(Object.entries(current));
  for (const key of new Set([...Object.keys(previous), ...Object.keys(next)])) {
    if (!Object.hasOwn(next, key)) {
      entries.delete(key);
    } else if (!Object.hasOwn(previous, key)) {
      entries.set(key, next[key]);
    } else {
      entries.set(key, applyStateChanges(current[key], next[key], previous[key]));
    }
  }
  return Object.fromEntries(entries);
}

module.exports = { applyStateChanges };
