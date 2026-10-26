// The CLI's version, from package.json at build time (tsup define), so it's never typed twice.
declare const __SHIPWITH_VERSION__: string | undefined;
export const VERSION: string = typeof __SHIPWITH_VERSION__ === "string" ? __SHIPWITH_VERSION__ : "0.0.0-dev";
