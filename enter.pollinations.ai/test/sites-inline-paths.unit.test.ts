import {
    inlineSitePath,
    isPlainSitePath,
    prepareInlineFiles,
} from "../src/services/sites.ts";
import { describe, expect, test } from "vitest";

describe("site manifest paths", () => {
    test("accepts plain absolute paths", () => {
        for (const path of [
            "/index.html",
            "/a/b/c.css",
            "/.well-known/x",
            "/file-with_weird~name.js",
        ]) {
            expect(isPlainSitePath(path)).toBe(true);
        }
    });

    test("refuses traversal, empty and backslash segments", () => {
        for (const path of [
            "/../index.html",
            "/a/../../b",
            "/./index.html",
            "/a//b",
            "/a/",
            "relative.html",
            "/a\\b",
        ]) {
            expect(isPlainSitePath(path)).toBe(false);
        }
    });

    test("inline paths are made absolute and refused when not plain", () => {
        expect(inlineSitePath("index.html")).toBe("/index.html");
        expect(inlineSitePath("/nested/app.js")).toBe("/nested/app.js");
        expect(() => inlineSitePath("../escape.html")).toThrow();
        expect(() => inlineSitePath("a/../../b.html")).toThrow();
    });

    test("prepareInlineFiles never builds a manifest with a traversal path", async () => {
        const ok = await prepareInlineFiles([
            { file: "index.html", data: "<h1>hi</h1>" },
        ]);
        expect(Object.keys(ok.manifest)).toEqual(["/index.html"]);

        await expect(
            prepareInlineFiles([
                { file: "index.html", data: "<h1>hi</h1>" },
                { file: "../../escape.html", data: "x" },
            ]),
        ).rejects.toThrow();
    });
});
