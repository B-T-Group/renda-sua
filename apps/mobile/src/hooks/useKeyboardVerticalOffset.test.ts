import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

describe('useMeasuredKeyboardOffset', () => {
  const hookPath = join(__dirname, 'useKeyboardVerticalOffset.ts');
  const screenPath = join(__dirname, '../screens/shared/AssistantChatScreen.tsx');

  it('exports a measureInWindow-based offset helper', () => {
    const content = readFileSync(hookPath, 'utf-8');
    expect(content).toMatch(/export function useMeasuredKeyboardOffset/);
    expect(content).toMatch(/measureInWindow/);
  });

  it('AssistantChatScreen uses measured offset and keeps iOS padding behavior', () => {
    const content = readFileSync(screenPath, 'utf-8');
    expect(content).toMatch(/useMeasuredKeyboardOffset/);
    expect(content).toMatch(/keyboardVerticalOffset=\{keyboardOffset\}/);
    expect(content).toMatch(/behavior=\{Platform\.OS === 'ios' \? 'padding' : undefined\}/);
    expect(content).toMatch(/keyboardShouldPersistTaps="handled"/);
    // Do not regress empty-state chips / hero layout wiring
    expect(content).toMatch(/ListEmptyComponent=\{<EmptyState/);
    expect(content).toMatch(/getContextualChips/);
  });
});
