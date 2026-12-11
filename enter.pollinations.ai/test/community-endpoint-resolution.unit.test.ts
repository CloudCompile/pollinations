import { assertPublicResolution } from "@shared/community-endpoint-urls.ts";
import { describe, expect, test } from "vitest";

describe("community endpoint host resolution", () => {
    test("refuses a name that resolves to a private address", async () => {
        await expect(
            assertPublicResolution("models.example.com", async () => [
                "169.254.169.254",
            ]),
        ).rejects.toThrow(/private address/);
    });

    test("refuses a name that resolves to an IPv6 private address", async () => {
        for (const address of [
            "::1",
            "fd00::1",
            "fe80::1",
            "::ffff:127.0.0.1",
        ]) {
            await expect(
                assertPublicResolution("v6.example.com", async () => [address]),
            ).rejects.toThrow(/private address/);
        }
    });

    test("allows a name that resolves only to public addresses", async () => {
        await expect(
            assertPublicResolution("models.example.com", async () => [
                "93.184.216.34",
                "2606:2800:220:1:248:1893:25c8:1946",
            ]),
        ).resolves.toBeUndefined();
    });

    test("allows the URL when the resolver cannot answer", async () => {
        // An outage must not block registration; the platform egress policy
        // still refuses a private destination.
        await expect(
            assertPublicResolution("models.example.com", async () => {
                throw new Error("resolver unavailable");
            }),
        ).resolves.toBeUndefined();
    });
});
