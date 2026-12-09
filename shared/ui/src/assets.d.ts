/** Static asset imports (bundler-resolved to a URL string). */
declare module "*.png" {
    const src: string;
    export default src;
}

declare module "*.webp" {
    const src: string;
    export default src;
}

declare module "*.svg" {
    const src: string;
    export default src;
}
