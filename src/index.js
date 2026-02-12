import {
    getSearch,
    getAnime,
    getRecentAnime,
    getPopularAnime,
    getEpisode,
    GogoDLScrapper,
} from "./hianime";

import {
    getAnilistTrending,
    getAnilistSearch,
    getAnilistAnime,
    getAnilistUpcoming,
} from "./anilist";
import { SaveError } from "./errorHandler";
import { increaseViews } from "./statsHandler";

let HOME_CACHE = {};
let ANIME_CACHE = {};
let SEARCH_CACHE = {};
let REC_CACHE = {};
let RECENT_CACHE = {};
let GP_CACHE = {};
let AT_CACHE = {};

// For Fixing CORS issue
// CORS Fix Start

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, HEAD, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
};

function handleOptions(request) {
    if (
        request.headers.get("Origin") !== null &&
        request.headers.get("Access-Control-Request-Method") !== null &&
        request.headers.get("Access-Control-Request-Headers") !== null
    ) {
        return new Response(null, {
            headers: corsHeaders,
        });
    } else {
        return new Response(null, {
            headers: {
                Allow: "GET, HEAD, POST, OPTIONS",
            },
        });
    }
}

// CORS Fix End

export default {
    async fetch(request, env, ctx) {
        if (request.method === "OPTIONS") {
            // Handle CORS preflight requests
            return handleOptions(request);
        } else if (
            request.method === "GET" ||
            request.method === "HEAD" ||
            request.method === "POST"
        ) {
            const url = request.url;

            if (url.includes("/search/")) {
                const headers = request.headers;
                await increaseViews(headers);

                let query, page;
                try {
                    if (url.includes("?page=")) {
                        query = url.split("/search/")[1].split("?")[0];
                        page = url.split("/search/")[1].split("?page=")[1];
                    } else {
                        query = url.split("/search/")[1];
                        page = 1;
                    }
                } catch (err) {
                    query = url.split("/search/")[1];
                    page = 1;
                }

                if (SEARCH_CACHE[query + page.toString()] != null) {
                    const t1 = Math.floor(Date.now() / 1000);
                    const t2 = SEARCH_CACHE[`time_${query + page.toString()}`];
                    if (t1 - t2 < 60 * 60) {
                        const json = JSON.stringify({
                            results: SEARCH_CACHE[query + page.toString()],
                        });
                        return new Response(json, {
                            headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                        });
                    }
                }
                const data = await getSearch(query, page);

                if (data.length == 0) {
                    throw new Error("Not found");
                }

                SEARCH_CACHE[query + page.toString()] = data;
                SEARCH_CACHE[`time_${query + page.toString()}`] = Math.floor(
                    Date.now() / 1000
                );
                const json = JSON.stringify({ results: data });

                return new Response(json, {
                    headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                });
            } else if (url.includes("/home")) {
                const headers = request.headers;
                await increaseViews(headers);

                if (HOME_CACHE["data"] != null) {
                    const t1 = Math.floor(Date.now() / 1000);
                    const t2 = HOME_CACHE["time"];
                    if (t1 - t2 < 60 * 60) {
                        const json = JSON.stringify({
                            results: HOME_CACHE["data"],
                        });
                        return new Response(json, {
                            headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                        });
                    }
                }
                let anilistTrending = [];
                let gogoPopular = [];
                try {
                    anilistTrending = (await getAnilistTrending())["results"];
                } catch (err) {
                    anilistTrending = [];
                }
                try {
                    gogoPopular = await getPopularAnime();
                } catch (err) {
                    gogoPopular = [];
                }
                const data = { anilistTrending, gogoPopular };

                if ((anilistTrending.length == 0) & (gogoPopular.length == 0)) {
                    throw new Error("Something went wrong!");
                }
                if ((anilistTrending.length != 0) & (gogoPopular.length != 0)) {
                    HOME_CACHE["data"] = data;
                    HOME_CACHE["time"] = Math.floor(Date.now() / 1000);
                }
                const json = JSON.stringify({ results: data });

                return new Response(json, {
                    headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                });
            } else if (url.includes("/anime/")) {
                const headers = request.headers;
                await increaseViews(headers);

                let anime = url.split("/anime/")[1];

                if (ANIME_CACHE[anime] != null) {
                    const t1 = Math.floor(Date.now() / 1000);
                    const t2 = ANIME_CACHE[`time_${anime}`];
                    if (t1 - t2 < 60 * 60) {
                        const data = ANIME_CACHE[anime];
                        data["from_cache"] = true;
                        const json = JSON.stringify({
                            results: data,
                        });
                        return new Response(json, {
                            headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                        });
                    }
                }
                let data;
                try {
                    data = await getAnime(anime);
                    if (data.name == "") {
                        throw new Error("Not found");
                    }
                    data.source = "gogoanime";
                } catch (err) {
                    try {
                        // try to get by search on gogo
                        const search = await getSearch(anime);
                        anime = search[0].id;
                        data = await getAnime(anime);
                        data.source = "gogoanime";
                    } catch (err) {
                        // try to get by search on anilist
                        const search = await getAnilistSearch(anime);
                        anime = search["results"][0].id;
                        data = await getAnilistAnime(anime);
                        data.source = "anilist";
                    }
                }

                if (data == {}) {
                    throw new Error("Not found");
                }
                if (data.episodes.length != 0) {
                    ANIME_CACHE[anime] = data;
                    ANIME_CACHE[`time_${anime}`] = Math.floor(Date.now() / 1000);
                }
                const json = JSON.stringify({ results: data });

                return new Response(json, {
                    headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                });
            } else if (url.includes("/episode/")) {
                const headers = request.headers;
                await increaseViews(headers);

                const id = url.split("/episode/")[1];
                const data = await getEpisode(id);
                const json = JSON.stringify({ results: data });

                return new Response(json, {
                    headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                });
            } else if (url.includes("/download/")) {
                const headers = request.headers;
                await increaseViews(headers);

                const query = url.split("/download/")[1];

                const data = await GogoDLScrapper(query);

                const json = JSON.stringify({ results: data });
                return new Response(json, {
                    headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                });
            } else if (url.includes("/recent/")) {
                const headers = request.headers;
                await increaseViews(headers);

                const page = url.split("/recent/")[1];

                if (RECENT_CACHE[page] != null) {
                    const t1 = Math.floor(Date.now() / 1000);
                    const t2 = RECENT_CACHE[`time_${page}`];
                    if (t1 - t2 < 5 * 60) {
                        const json = JSON.stringify({
                            results: RECENT_CACHE[page],
                        });
                        return new Response(json, {
                            headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                        });
                    }
                }

                const data = await getRecentAnime(page);

                if (data.length == 0) {
                    throw new Error("Not found");
                }

                const json = JSON.stringify({ results: data });
                RECENT_CACHE[page] = data;
                RECENT_CACHE[`time_${page}`] = Math.floor(Date.now() / 1000);

                return new Response(json, {
                    headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                });
            } else if (url.includes("/recommendations/")) {
                const headers = request.headers;
                await increaseViews(headers);

                let query = url.split("/recommendations/")[1];

                if (REC_CACHE[query]) {
                    const json = JSON.stringify({
                        results: REC_CACHE[query],
                    });
                    return new Response(json, {
                        headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                    });
                }

                const search = await getAnilistSearch(query);
                const anime = search["results"][0].id;
                let data = await getAnilistAnime(anime);
                data = data["recommendations"];

                if (data.length == 0) {
                    throw new Error("Not found");
                }

                REC_CACHE[query] = data;
                const json = JSON.stringify({ results: data });

                return new Response(json, {
                    headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                });
            } else if (url.includes("/gogoPopular/")) {
                const headers = request.headers;
                await increaseViews(headers);

                let page = url.split("/gogoPopular/")[1];

                if (GP_CACHE[page] != null) {
                    const t1 = Math.floor(Date.now() / 1000);
                    const t2 = GP_CACHE[`time_${page}`];
                    if (t1 - t2 < 10 * 60) {
                        const json = JSON.stringify({
                            results: GP_CACHE[page],
                        });
                        return new Response(json, {
                            headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                        });
                    }
                }

                let data = await getPopularAnime(page, 20);
                GP_CACHE[page] = data;

                const json = JSON.stringify({ results: data });

                return new Response(json, {
                    headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                });
            } else if (url.includes("/upcoming/")) {
                const headers = request.headers;
                await increaseViews(headers);

                let page = url.split("/upcoming/")[1];

                if (AT_CACHE[page] != null) {
                    const t1 = Math.floor(Date.now() / 1000);
                    const t2 = AT_CACHE[`time_${page}`];
                    if (t1 - t2 < 60 * 60) {
                        const json = JSON.stringify({
                            results: AT_CACHE[page],
                        });
                        return new Response(json, {
                            headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                        });
                    }
                }

                let data = await getAnilistUpcoming(page);
                data = data["results"];
                AT_CACHE[page] = data;

                const json = JSON.stringify({ results: data });

                return new Response(json, {
                    headers: { "Access-Control-Allow-Origin": "*", Vary: "Origin" },
                });
            }

            const text =
                '<!doctype html><html lang=en><meta charset=UTF-8><meta content="width=device-width,initial-scale=1"name=viewport><title>DevzAnime API</title><style>body{font-family:"Segoe UI",Tahoma,Geneva,Verdana,sans-serif;margin:0;padding:0;background-color:#f8f9fa;color:#495057;line-height:1.6}header{background-color:#343a40;color:#fff;text-align:center;padding:1.5em 0;margin-bottom:1em}h1{margin-bottom:.5em;font-size:2em;color:#17a2b8}p{color:#6c757d;margin-bottom:1.5em}code{background-color:#f3f4f7;padding:.2em .4em;border-radius:4px;font-family:"Courier New",Courier,monospace;color:#495057}.container{margin:1em;padding:1em;background-color:#fff;border-radius:8px;box-shadow:0 0 10px rgba(0,0,0,.1)}li,ul{list-style:none;padding:0;margin:0}li{margin-bottom:.5em}li code{background-color:#e5e7eb;color:#495057}a{color:#17a2b8;text-decoration:none}a:hover{text-decoration:underline}footer{background-color:#343a40;color:#fff;padding:1em 0;text-align:center}</style><header><h1>DevzAnime API (HiAnime Edition)</h1><p>Legacy-compatible anime API endpoints now powered by HiAnime + AniList scraping.</header><div class=container><h2>API Description:</h2><p>This API keeps the classic DevzAnimeApi route usage while migrating scraping to HiAnime for core anime data. AniList-backed endpoints such as recommendations and upcoming remain available.</div><div class=container><h2>Routes:</h2><ul><li><code>/home</code> - Trending anime + popular anime list<li><code>/search/{query}?page=1</code> - Search anime (legacy response wrapper)<li><code>/anime/{id}</code> - Anime details with episode ids for <code>/episode</code><li><code>/episode/{id}</code> - Episode streaming server links (HiAnime servers)<li><code>/download/{id}</code> - Mirrors episode server links for compatibility<li><code>/recent/{page}</code> - Recently updated anime<li><code>/recommendations/{query}</code> - AniList recommendations<li><code>/gogoPopular/{page}</code> - Popular anime list (kept route name for compatibility)<li><code>/upcoming/{page}</code> - AniList upcoming anime</ul></div><div class=container><h2>Deployment:</h2><p>Cloudflare Workers is still supported as the primary target. Vercel compatibility has been added via an Edge function wrapper.</p></div><footer><p>\xA9 2026 DevzAnime API</footer>';

            return new Response(text, {
                headers: {
                    "content-type": "text/html",
                    "Access-Control-Allow-Origin": "*",
                    Vary: "Origin",
                },
            });
        } else {
            return new Response(null, {
                status: 405,
                statusText: "Method Not Allowed",
            });
        }
    },
};
