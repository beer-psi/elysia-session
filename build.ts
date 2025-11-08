import { $ } from "bun";
import { rm } from "node:fs/promises";
import { build, type Options } from "tsup";

await rm("./dist", { recursive: true, force: true });

const tsupConfig: Options = {
    entry: ["src/**/*.ts"],
    splitting: false,
    sourcemap: false,
    clean: true,
    bundle: true,
    external: ["bun"],
} satisfies Options;

await Promise.all([
    // ? tsup esm
    build({
        outDir: "dist",
        format: "esm",
        target: "node20",
        cjsInterop: false,
        ...tsupConfig,
    }),
    // ? tsup cjs
    build({
        outDir: "dist/cjs",
        format: "cjs",
        target: "node20",
        // dts: true,
        ...tsupConfig,
    }),
]);

await $`bun tsc --project tsconfig.dts.json`;
await $`cp dist/*.d.ts dist/cjs`;
