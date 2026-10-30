// Driver ids as connections and the runner protocol carry them: `driver` or `driver:flavor`
// ("openai-compatible:groq"). Open: an id this build doesn't know is reported, never fatal.
export const DRIVER_ID = /^[a-z][a-z0-9-]{1,31}(:[a-z0-9-]{1,31})?$/;

export const splitDriverId = (id: string): { driver: string; flavor: string | null } => {
  const [driver, flavor] = id.split(":");
  return { driver, flavor: flavor ?? null };
};

export const joinDriverId = (driver: string, flavor?: string | null) => (flavor ? `${driver}:${flavor}` : driver);
