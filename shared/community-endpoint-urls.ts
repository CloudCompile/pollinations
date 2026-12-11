export function validateCommunityEndpointUrl(value: string): string {
    if (value !== value.trim()) {
        throw new Error("Endpoint URL cannot include surrounding whitespace");
    }
    const url = new URL(value);
    if (url.protocol !== "https:") {
        throw new Error("Endpoint URL must use https");
    }
    if (url.username || url.password) {
        throw new Error("Endpoint URL cannot include credentials");
    }
    if (isBlockedHostname(url.hostname)) {
        throw new Error("Endpoint URL cannot target a private host");
    }
    if (url.hash) {
        throw new Error("Endpoint URL cannot include a fragment");
    }
    return value;
}

export function normalizeCommunityAssetUrl(
    value: string,
    endpointBaseUrl: string,
): string {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error("Image URL must use http or https");
    }
    if (url.username || url.password || isBlockedHostname(url.hostname)) {
        throw new Error("Image URL cannot target a private host");
    }
    if (
        url.protocol === "http:" &&
        url.hostname !== new URL(endpointBaseUrl).hostname
    ) {
        throw new Error("HTTP image URL must use the endpoint host");
    }
    url.hash = "";
    return url.toString();
}

export function communityChatCompletionsUrl(baseUrl: string): string {
    return communityOpenAIEndpointUrl(baseUrl, "/chat/completions");
}

export function communityResponsesUrl(baseUrl: string): string {
    return communityOpenAIEndpointUrl(baseUrl, "/responses");
}

export function communityImageGenerationsUrl(baseUrl: string): string {
    return communityOpenAIEndpointUrl(baseUrl, "/images/generations");
}

export function communityImageEditsUrl(baseUrl: string): string {
    return communityOpenAIEndpointUrl(baseUrl, "/images/edits");
}

export function communityAudioTranscriptionsUrl(baseUrl: string): string {
    return communityOpenAIEndpointUrl(baseUrl, "/audio/transcriptions");
}

export function communityAudioSpeechUrl(baseUrl: string): string {
    return communityOpenAIEndpointUrl(baseUrl, "/audio/speech");
}

export function communityEmbeddingsUrl(baseUrl: string): string {
    return communityOpenAIEndpointUrl(baseUrl, "/embeddings");
}

export function communityOpenAIBaseUrl(baseUrl: string): string {
    const validated = validateCommunityEndpointUrl(baseUrl);
    const url = new URL(validated);
    const suffix = configuredCommunityEndpointSuffix(url);
    if (!suffix) return validated;
    const pathname = url.pathname.replace(/\/+$/, "");
    url.pathname = pathname.slice(0, -suffix.length);
    return url.toString();
}

const COMMUNITY_OPENAI_ENDPOINT_SUFFIXES = [
    "/chat/completions",
    "/images/generations",
    "/images/edits",
    "/audio/transcriptions",
    "/audio/speech",
    "/embeddings",
    "/responses",
] as const;

function configuredCommunityEndpointSuffix(url: URL): string | undefined {
    const pathname = url.pathname.replace(/\/+$/, "");
    return COMMUNITY_OPENAI_ENDPOINT_SUFFIXES.find((suffix) =>
        pathname.endsWith(suffix),
    );
}

function communityOpenAIEndpointUrl(baseUrl: string, suffix: string): string {
    const validated = validateCommunityEndpointUrl(baseUrl);
    if (configuredCommunityEndpointSuffix(new URL(validated)) === suffix) {
        return validated;
    }
    const url = new URL(communityOpenAIBaseUrl(validated));
    url.pathname = `${url.pathname.replace(/\/+$/, "")}${suffix}`;
    return url.toString();
}

export function isBlockedHostname(hostname: string): boolean {
    const host = hostname
        .replace(/^\[|\]$/g, "")
        .replace(/\.$/, "")
        .toLowerCase();
    if (host === "localhost" || host.endsWith(".localhost")) return true;
    if (host.endsWith(".local")) return true;
    if (host.includes(":")) return true;
    if (host.startsWith("127.") || host.startsWith("10.")) return true;
    if (host.startsWith("169.254.")) return true;
    if (host.startsWith("100.")) {
        const second = Number(host.split(".")[1]);
        if (second >= 64 && second <= 127) return true;
    }
    if (host.startsWith("192.168.")) return true;
    const ipv4 = host.split(".").map(Number);
    if (
        ipv4.length === 4 &&
        ipv4.every(
            (part) => Number.isInteger(part) && part >= 0 && part <= 255,
        ) &&
        (ipv4[0] === 0 ||
            (ipv4[0] ?? 0) >= 224 ||
            (ipv4[0] === 198 && (ipv4[1] === 18 || ipv4[1] === 19)))
    ) {
        return true;
    }
    const match172 = host.match(/^172\.(\d+)\./);
    if (match172) {
        const second = Number(match172[1]);
        if (second >= 16 && second <= 31) return true;
    }
    return false;
}

const DNS_JSON_URL = "https://cloudflare-dns.com/dns-query";
const DNS_LOOKUP_TIMEOUT_MS = 1500;
/** The record types that could reach an address; both are asked. */
const IPV4 = 1;
const IPV6 = 28;

/**
 * Refuses a hostname that a public resolver answers with a private address.
 *
 * `isBlockedHostname` reads the string, so a name the caller controls passes it
 * while resolving wherever its records say. Workers cannot resolve a name
 * itself, so this asks a resolver over its JSON API. The platform already
 * refuses private egress (`global_fetch_strictly_public`) and stays the
 * enforcing layer; this rejects the registration that points a name at a
 * private address instead of only leaning on that flag. When the resolver
 * cannot answer, the value stands: an outage must not take model registration
 * down, and the flag still holds.
 */
export async function assertPublicResolution(
    hostname: string,
    lookup: (hostname: string) => Promise<string[]> = resolveOverHttps,
): Promise<void> {
    const addresses = await lookup(hostname).catch(() => null);
    if (addresses?.some(isPrivateAddress)) {
        throw new Error("Endpoint URL cannot resolve to a private address");
    }
}

async function resolveOverHttps(hostname: string): Promise<string[]> {
    const ask = async (type: number) => {
        const query = new URL(DNS_JSON_URL);
        query.searchParams.set("name", hostname);
        query.searchParams.set("type", String(type));
        const response = await fetch(query, {
            headers: { accept: "application/dns-json" },
            redirect: "manual",
            signal: AbortSignal.timeout(DNS_LOOKUP_TIMEOUT_MS),
        });
        if (!response.ok)
            throw new Error(`DNS lookup answered ${response.status}`);
        const body = (await response.json()) as {
            Answer?: { type: number; data: string }[];
        };
        return (body.Answer ?? [])
            .filter((answer) => answer.type === type)
            .map((answer) => answer.data);
    };
    const answers = await Promise.all([ask(IPV4), ask(IPV6)]);
    return answers.flat();
}

/** A resolved address the endpoint must not reach: loopback, private, or local. */
function isPrivateAddress(address: string): boolean {
    const host = address.toLowerCase().replace(/\.$/, "");
    if (host.includes(":")) {
        return (
            host === "::" ||
            host === "::1" ||
            /^f[cd]/.test(host) ||
            /^fe[89ab]/.test(host) ||
            host.startsWith("::ffff:")
        );
    }
    return isBlockedHostname(host);
}
