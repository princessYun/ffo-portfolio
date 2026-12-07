export type DemoPiece = {
  id: string; name: string; price: number; image: string; category: "tops" | "bottoms" | "one-pieces" | "shoes";
};
export const fittingSamplePieces: [DemoPiece, DemoPiece];
export type DemoLook = {
  id: string; title: string; reason: string; seasonAdvice: string; total: number; score: number;
  pieces: DemoPiece[];
};
export function getDemoLooks(input: {date: string; occasion: string; gender: string; style: string; budget: number | null}): DemoLook[];
