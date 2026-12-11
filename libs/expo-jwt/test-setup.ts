/// <reference types="jest" />

Object.defineProperty(global, "__ExpoImportMetaRegistry", {
  configurable: true,
  value: {
    get url() {
      return null;
    },
  },
  writable: true,
});

const defineGlobal = (name: PropertyKey, value: unknown) => {
  try {
    Object.defineProperty(global, name, {
      configurable: true,
      value,
      writable: true,
    });
  } catch {
    // Some test environments do not allow redefining these globals.
  }
};

defineGlobal("fetch", globalThis.fetch);
defineGlobal("Headers", globalThis.Headers);
defineGlobal("Request", globalThis.Request);
defineGlobal("Response", globalThis.Response);
defineGlobal("FormData", globalThis.FormData);
defineGlobal("URL", globalThis.URL);
defineGlobal("URLSearchParams", globalThis.URLSearchParams);

if (typeof global.structuredClone === "undefined") {
  global.structuredClone = (object) => JSON.parse(JSON.stringify(object));
}

// The native module is not available in tests: `utils/proxy.ts` falls back to its JS implementation.
jest.mock("expo", () => ({
  requireOptionalNativeModule: jest.fn(() => null),
}));
