export function objectMap(object, mapFn) {
  return Object.fromEntries(Object.keys(object).map(function(key) {
    return [key, mapFn(object[key])];
  }, {}));
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
