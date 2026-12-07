export type LookSlot = 'tops' | 'bottoms' | 'one-pieces' | 'outerwear' | 'shoes';
export type LookCandidate = {
  id: string;
  term: string;
  slot: LookSlot;
  source: 'video' | 'suggested';
  query: string;
};
export type VideoLook = { videoId: string; title: string; items: LookCandidate[] };
export type VideoLookOptions = {
  date?: string;
  gender?: 'women' | 'men';
  style?: string;
  occasion?: 'daily' | 'date' | 'wedding';
  budget?: number | null;
};
export const candidateSlotNames: Readonly<Record<LookSlot, string>>;
export function extractVideoTerms(text: string): string[];
export function buildVideoLook(video: { id: string; title: string; outfitTerms?: string[] }, options?: VideoLookOptions): VideoLook;
export function shopSearchLinks(query: string): { name: string; url: string }[];
