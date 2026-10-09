declare module "node-json-minify" {
  /** Remove JavaScript-style comments and insignificant whitespace from JSON. */
  export default function minify(json: string): string;
}
