// One language of a file of texts, made by the build (scripts/vite-texts.ts).
declare module "virtual:texts/*" {
  const texts: Record<string, string>;
  export default texts;
}
