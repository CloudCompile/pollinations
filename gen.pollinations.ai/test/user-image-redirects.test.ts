import { UserImageError, fetchUserImage } from "../src/userImage.ts";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// A one-pixel PNG signature is enough: the type is sniffed from the bytes.
const PNG = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

const redirect = (location: string) =>
    new Response(null, { status: 302, headers: { location } });

const image = () =>
    new Response(PNG, { status: 200, headers: { "content-type": "image/png" } });

describe("user image redirects", () => {
    const realFetch = globalThis.fetch;
    let calls: string[];

    beforeEach(() => {
        calls = [];
    });

    afterEach(() => {
        globalThis.fetch = realFetch;
    });

    const stub = (respond: (url: string) => Response) => {
        globalThis.fetch = (async (input: RequestInfo | URL) => {
            const url = input instanceof Request ? input.url : String(input);
            calls.push(url);
            return respond(url);
        }) as typeof fetch;
    };

    test("follows a redirect to a public host", async () => {
        stub((url) =>
            url.endsWith("/start")
                ? redirect("https://cdn.example.com/image.png")
                : image(),
        );

        const result = await fetchUserImage("https://example.com/start");

        expect(result.mimeType).toBe("image/png");
        expect(calls).toEqual([
            "https://example.com/start",
            "https://cdn.example.com/image.png",
        ]);
    });

    test("refuses a redirect to a private host without requesting it", async () => {
        stub(() => redirect("http://127.0.0.1/admin"));

        await expect(
            fetchUserImage("https://example.com/start"),
        ).rejects.toBeInstanceOf(UserImageError);
        expect(calls).toEqual(["https://example.com/start"]);
    });

    test("refuses a redirect chain longer than the limit", async () => {
        stub((url) =>
            redirect(`https://example.com/hop-${calls.length}-${url.length}`),
        );

        await expect(
            fetchUserImage("https://example.com/start"),
        ).rejects.toBeInstanceOf(UserImageError);
        expect(calls.length).toBe(4);
    });

    test("keeps the strict no-redirect behaviour when asked to", async () => {
        stub(() => redirect("https://cdn.example.com/image.png"));

        await expect(
            fetchUserImage("https://example.com/start", { redirect: "manual" }),
        ).rejects.toBeInstanceOf(UserImageError);
        expect(calls).toEqual(["https://example.com/start"]);
    });
});
