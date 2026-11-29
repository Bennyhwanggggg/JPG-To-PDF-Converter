import '@testing-library/jest-dom/vitest';

if (typeof URL !== 'undefined') {
  let blobCounter = 0;
  if (typeof URL.createObjectURL !== 'function') {
    URL.createObjectURL = () => {
      blobCounter += 1;
      return `blob:vitest-mock-${blobCounter}`;
    };
  }
  if (typeof URL.revokeObjectURL !== 'function') {
    URL.revokeObjectURL = () => {};
  }
}

if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}
