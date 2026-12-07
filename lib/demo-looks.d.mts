export type DemoLook = {
  id: string; title: string; reason: string; seasonAdvice: string; total: number; score: number;
  pieces: {name: string; price: number; image: string}[];
};
export function getDemoLooks(input: {date: string; occasion: string; gender: string; style: string; budget: number | null}): DemoLook[];
