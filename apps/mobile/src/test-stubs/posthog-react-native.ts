export default class PostHog {
  ready() {
    return Promise.resolve();
  }
  register() {
    return Promise.resolve();
  }
  capture() {}
  screen() {
    return Promise.resolve();
  }
  identify() {}
  reset() {}
  getDistinctId() {
    return '';
  }
  getPersistedProperty() {
    return undefined;
  }
}
