import {
  HOME_LANE_MEMORY_KEY,
  browseLaneForRootPath,
  homeLaneAccountKey,
  readRememberedHomeLane,
  rememberHomeLane,
  rememberedHomeLanePath,
} from './homeLaneMemory';

describe('homeLaneMemory (web)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('keys by signed-in profile id and falls back to guest', () => {
    expect(homeLaneAccountKey(true, 'u1')).toBe('user:u1');
    expect(homeLaneAccountKey(false, 'u1')).toBe('guest');
    expect(homeLaneAccountKey(true, undefined)).toBe('guest');
  });

  it('remembers the lane per account', () => {
    rememberHomeLane('user:u1', 'food');
    rememberHomeLane('user:u2', 'rentals');
    expect(readRememberedHomeLane('user:u1')).toBe('food');
    expect(readRememberedHomeLane('user:u2')).toBe('rentals');
    expect(readRememberedHomeLane('guest')).toBeNull();
  });

  it('returns the remembered lane path, or Shop when nothing valid is saved', () => {
    expect(rememberedHomeLanePath('user:u1')).toBe('/items');
    rememberHomeLane('user:u1', 'exports');
    expect(rememberedHomeLanePath('user:u1')).toBe('/exports');
    window.localStorage.setItem(
      HOME_LANE_MEMORY_KEY,
      JSON.stringify({ 'user:u1': 'services' })
    );
    expect(rememberedHomeLanePath('user:u1')).toBe('/items');
    window.localStorage.setItem(HOME_LANE_MEMORY_KEY, '{bad');
    expect(rememberedHomeLanePath('user:u1')).toBe('/items');
  });

  it('maps only lane root pages to a lane', () => {
    expect(browseLaneForRootPath('/items')).toBe('shop');
    expect(browseLaneForRootPath('/items/')).toBe('shop');
    expect(browseLaneForRootPath('/foods')).toBe('food');
    expect(browseLaneForRootPath('/rentals')).toBe('rentals');
    expect(browseLaneForRootPath('/exports')).toBe('exports');
    expect(browseLaneForRootPath('/items/abc')).toBeNull();
    expect(browseLaneForRootPath('/rentals/requests')).toBeNull();
    expect(browseLaneForRootPath('/orders')).toBeNull();
    expect(browseLaneForRootPath('/')).toBeNull();
  });
});
