export type StylistIdentity = { id?: string; userId?: string } | null;
export type StylistHandlerOptions = {
  getUser?: (request: Request) => Promise<StylistIdentity>;
  env?: Record<string, unknown> | (() => Record<string, unknown>);
  fetchImpl?: typeof fetch;
  now?: () => number;
  randomId?: () => string;
  timeoutMs?: number;
};
export function createStylistHandlers(options?: StylistHandlerOptions): {
  integrations(request: Request): Promise<Response>;
  youtube(request: Request): Promise<Response>;
  tryon(request: Request): Promise<Response>;
};
export function validateImageDataUri(value: unknown, maximum?: number): boolean;
export function buildYoutubeQuery(payload: { date: string; occasion: 'daily' | 'date' | 'wedding'; gender: 'women' | 'men'; style: string }): string;
export function extractYoutubeKeywords(videos: { title: string }[]): string[];
