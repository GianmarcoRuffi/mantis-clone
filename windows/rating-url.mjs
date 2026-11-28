export function parseRatingOrigin(value) {
  if (
    typeof value !== "string" ||
    value.trim() === "" ||
    value !== value.trim()
  ) {
    throw new Error("URL di classifica non valida");
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("URL di classifica non valida");
  }

  if (
    url.protocol !== "https:" ||
    url.username !== "" ||
    url.password !== "" ||
    !url.hostname
  ) {
    throw new Error("URL di classifica non valida");
  }

  return url.origin;
}
