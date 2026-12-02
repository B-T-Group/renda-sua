import type { AssistantContext } from './assistantChips';

/**
 * Detail pages publish loaded names/status here so the header and launcher
 * can open chat with real context (pathname alone has only the id).
 */
let pageContext: AssistantContext | undefined;

export function setAssistantPageContext(context: AssistantContext | undefined): void {
  pageContext = context;
}

export function getAssistantPageContext(): AssistantContext | undefined {
  return pageContext;
}

export function clearAssistantPageContext(): void {
  pageContext = undefined;
}
