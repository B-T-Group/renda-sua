import { describe, expect, it } from 'vitest';
import { WELCOME_STORY_IDS, nextWelcomeStory, swipeWelcomeStory, welcomeStoryCopy } from './welcomeStory';

describe('welcome story', () => {
  it('rotates through three stories and supports swiping', () => {
    expect(WELCOME_STORY_IDS).toHaveLength(3);
    expect([0, 1, 2].map(nextWelcomeStory)).toEqual([1, 2, 0]);
    expect(swipeWelcomeStory(0, -80)).toBe(1);
    expect(swipeWelcomeStory(1, 80)).toBe(0);
    expect(swipeWelcomeStory(0, 80)).toBe(0);
    expect(swipeWelcomeStory(2, -80)).toBe(2);
    expect(swipeWelcomeStory(1, -5)).toBe(1);
  });

  it('provides English and French marketing-safe copy', () => {
    expect(welcomeStoryCopy('en').how).toBe('How Rendasua works');
    expect(welcomeStoryCopy('fr').how).toBe('Comment fonctionne Rendasua');
    for (const lang of ['en', 'fr']) {
      const copy = welcomeStoryCopy(lang);
      for (const id of WELCOME_STORY_IDS) {
        expect(copy.slides[id].title.length).toBeGreaterThan(0);
        expect(copy.slides[id].body.length).toBeGreaterThan(0);
      }
      const text = JSON.stringify(copy);
      expect(text).not.toMatch(/10\s?%|guaranteed|garanti|held|protected|protégé/i);
    }
    expect(welcomeStoryCopy('fr').slides.earn.body).toContain('Entreprises' + String.fromCharCode(160) + ':');
  });
});
