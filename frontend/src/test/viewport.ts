/** jsdom has no ResizeObserver, which Radix (checkboxes, tooltips) reads. A no-op is enough: nothing is measured in tests. */
export function mockResizeObserver(): void {
  window.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
}

/** jsdom has no matchMedia. Tests run on a desktop-wide viewport unless they ask for a phone. */
export function mockViewport(width: 'desktop' | 'mobile'): void {
  const mobile = width === 'mobile'
  window.matchMedia = (query: string): MediaQueryList => ({
    matches: query.includes('max-width') ? mobile : false,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })
}
