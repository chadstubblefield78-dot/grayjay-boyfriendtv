const URL_BASE = "https://www.boyfriendtv.com";
const HOME_PATH = "/";
const PLATFORM = "BoyfriendTV";
const PLATFORM_CLAIMTYPE = 3;

const EXCLUDED_TERMS_REGEX = /\b(straight|hetero|lesbian|milf|cougar|shemale|ladyboy|trans|tranny|tgirl|ts|ftm|femboy|sissy|crossdresser|pussy|vagina|clit|squirt|cuckold|solo\s*female|female\s*orgasm|pussy\s*licking|big\s*tits|small\s*tits|bbw)\b/i;
const EXCLUDED_URL_REGEX = /\/(lesbian|milf|trans|shemale|ladyboy|straight|female|femboy|sissy)(?:[\/?#_-]|$)/i;

var config = {};
var state = {};

var headers = {
	"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0",
	"Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
	"Accept-Language": "en-US,en;q=0.5"
};

function isAllowedGayMale(title, url) {
	const text = String(title || "");
	const href = String(url || "");
	if (EXCLUDED_TERMS_REGEX.test(text)) return false;
	if (EXCLUDED_URL_REGEX.test(href)) return false;
	return true;
}

function normalizeBoyfriendUrl(url) {
	if (!url) return "";
	let clean = String(url).trim();
	if (clean.startsWith("//")) clean = "https:" + clean;
	else if (clean.startsWith("/")) clean = URL_BASE + clean;
	return clean.replace(/^https?:\/\/([a-z0-9-]+\.)?boyfriend(tv)?\.(com|tv)/i, URL_BASE);
}

function extractVideoId(url) {
	const m = String(url || "").match(/\/videos\/(\d+)/i) || String(url || "").match(/(\d{4,})/);
	return m ? m[1] : String(url || "");
}

function getAttrSafe(el, name) {
	if (!el) return "";
	if (typeof el.getAttribute === "function") {
		const v = el.getAttribute(name);
		if (v !== null && v !== undefined) return String(v);
	}
	if (el.attributes && typeof el.attributes === "object") {
		if (name in el.attributes && el.attributes[name] !== null && el.attributes[name] !== undefined) {
			return String(el.attributes[name]);
		}
	}
	if (name in el && el[name] !== null && el[name] !== undefined && typeof el[name] !== "function") {
		return String(el[name]);
	}
	return "";
}

function pickImage(el) {
	if (!el) return "";
	for (const attr of ["data-src", "src", "data-original", "data-thumb", "data-poster"]) {
		let val = getAttrSafe(el, attr);
		if (!val || val.startsWith("data:image/")) continue;
		val = val.replace(/&amp;/g, "&");
		if (val.startsWith("//")) return "https:" + val;
		if (val.startsWith("/")) return URL_BASE + val;
		return val;
	}
	return "";
}

function parseDurationSec(str) {
	const clean = String(str || "").trim();
	const parts = clean.split(":").map(n => parseInt(n, 10) || 0);
	if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
	if (parts.length === 2) return parts[0] * 60 + parts[1];
	return parts[0] || 0;
}

function parseCount(str) {
	const clean = String(str || "0").trim().replace(/,/g, "");
	const m = clean.match(/^([0-9]+(?:\.[0-9]+)?)\s*([KMB])?$/i);
	if (!m) return 0;
	const mult = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] || "").toUpperCase()] || 1;
	return Math.round(parseFloat(m[1]) * mult);
}

function fetchPage(url) {
	const resp = http.GET(url, headers);
	if (!resp || !resp.isOk) {
		throw new ScriptException(`Request failed (${resp ? resp.code : -1}) for ${url}`);
	}
	return resp.body || "";
}

function buildBoyfriendUrl(mode, query, page) {
	if (mode === "search" && query) {
		const q = encodeURIComponent(query);
		return page > 1 ? `${URL_BASE}/search/?q=${q}&page=${page}` : `${URL_BASE}/search/?q=${q}`;
	}
	return page > 1 ? `${URL_BASE}/?page=${page}` : `${URL_BASE}/`;
}

function parseBoyfriendVideos(dom) {
	const rawCards = dom.querySelectorAll("li.mtile-x7, .media-listing-grid > li, [data-video-id]");
	const cards = Array.from(rawCards).filter(el => el && typeof el.querySelector === "function");
	const seen = {};
	const videos = [];

	for (const card of cards) {
		const vidAttr = getAttrSafe(card, "data-video-id");
		const wrapper = vidAttr ? card : card.querySelector("[data-video-id]");
		const link = card.querySelector(".mtile-x7__inner > a[href*='/videos/'], a[href*='/videos/']");
		if (!link) continue;

		const href = normalizeBoyfriendUrl(getAttrSafe(link, "href"));
		if (!href || !href.includes("/videos/")) continue;

		const id = (wrapper ? getAttrSafe(wrapper, "data-video-id") : "") || extractVideoId(href);
		if (!id || seen[id]) continue;

		const img = link.querySelector("img") || card.querySelector("img");
		const titleEl = card.querySelector(".mtile-x7__title, .mtile-x7__info a, h3, h4");
		const title = (
			getAttrSafe(img, "alt") ||
			getAttrSafe(img, "title") ||
			getAttrSafe(titleEl, "title") ||
			(titleEl ? titleEl.textContent : "") ||
			getAttrSafe(link, "title") ||
			""
		).trim();

		if (!title || !isAllowedGayMale(title, href)) continue;
		seen[id] = true;

		const thumb = pickImage(img);
		const infoEl = card.querySelector(".mtile-x7__info") || card;
		const durEl = infoEl.querySelector("[class*='duration'], [class*='time'], .duration, .time");
		const viewsEl = infoEl.querySelector("[class*='view'], .views");
		const viewsMatch = viewsEl ? viewsEl.textContent.match(/([0-9.,]+\s*[KMB]?)/i) : null;

		const authorEl = infoEl.querySelector("a[href*='/models/'], a[href*='/channels/'], a[href*='/studios/'], a[href*='/users/'], a[href*='/pornstars/']");
		const authorName = authorEl ? authorEl.textContent.trim() : PLATFORM;
		const authorUrl = authorEl ? normalizeBoyfriendUrl(getAttrSafe(authorEl, "href")) : URL_BASE + HOME_PATH;

		videos.push(new PlatformVideo({
			id: new PlatformID(PLATFORM, String(id), config.id),
			name: title,
			thumbnails: new Thumbnails(thumb ? [new Thumbnail(thumb, 0)] : []),
			author: new PlatformAuthorLink(new PlatformID(PLATFORM, authorName || PLATFORM, config.id), authorName || PLATFORM, authorUrl, ""),
			datetime: undefined,
			duration: parseDurationSec(durEl ? durEl.textContent : "0:00"),
			viewCount: parseCount(viewsMatch ? viewsMatch[1] : "0"),
			url: href,
			isLive: false
		}));
	}

	const nextLink = dom.querySelector("a[rel='next'], .pagination a.next, a[href*='page=']");
	const hasMore = Boolean(nextLink) || videos.length >= 20;
	return { videos, hasMore };
}

class BoyfriendTVPager extends VideoPager {
	constructor(results, hasMore, mode, query, page) {
		super(results, hasMore, { mode, query, page });
	}
	nextPage() {
		return loadBoyfriendFeed(this.context.mode, this.context.query, (this.context.page ?? 1) + 1);
	}
}

function loadBoyfriendFeed(mode, query, page) {
	const url = buildBoyfriendUrl(mode, query, page);
	const html = fetchPage(url);
	const dom = domParser.parseFromString(html, "text/html");
	const { videos, hasMore } = parseBoyfriendVideos(dom);
	return new BoyfriendTVPager(videos, hasMore, mode, query, page);
}

source.enable = function (conf, settings, savedStateStr) {
	config = conf ?? {};
	if (savedStateStr) {
		try { state = JSON.parse(savedStateStr); } catch (e) {}
	}
};

source.saveState = function () {
	return JSON.stringify(state);
};

source.getHome = function () {
	return loadBoyfriendFeed("home", "", 1);
};

source.getSearchCapabilities = () => ({
	types: [Type.Feed.Mixed],
	sorts: [Type.Order.Chronological],
	filters: []
});

source.search = function (query) {
	const q = String(query || "").trim();
	if (!q) return loadBoyfriendFeed("home", "", 1);
	return loadBoyfriendFeed("search", q, 1);
};

source.isChannelUrl = function (url) {
	return /boyfriend(tv)?\.(com|tv)\/(channel|channels|model|models|studio|studios|user|users|pornstar|pornstars)s?\/[^/?#]+/i.test(normalizeBoyfriendUrl(url));
};

source.getChannel = function (url) {
	const clean = normalizeBoyfriendUrl(url);
	const html = fetchPage(clean);
	const dom = domParser.parseFromString(html, "text/html");
	const h1 = dom.querySelector("h1");
	const name = h1 ? h1.textContent.trim() : "Channel";
	const avatar = pickImage(dom.querySelector("img[class*='avatar'], .avatar img, img"));
	const slug = clean.split("/").filter(Boolean).pop() || name;

	return new PlatformChannel({
		id: new PlatformID(PLATFORM, slug, config.id, PLATFORM_CLAIMTYPE),
		name: name,
		thumbnail: avatar,
		banner: "",
		subscribers: 0,
		description: "",
		url: clean,
		links: {}
	});
};

source.getChannelContents = function (url) {
	const clean = normalizeBoyfriendUrl(url);
	const html = fetchPage(clean);
	const dom = domParser.parseFromString(html, "text/html");
	const { videos, hasMore } = parseBoyfriendVideos(dom);
	return new VideoPager(videos, hasMore);
};

source.isContentDetailsUrl = function (url) {
	return /boyfriend(tv)?\.(com|tv)\/videos\/\d+/i.test(normalizeBoyfriendUrl(url));
};

source.getContentDetails = function (url) {
	const clean = normalizeBoyfriendUrl(url);
	const html = fetchPage(clean);
	const dom = domParser.parseFromString(html, "text/html");

	const h1 = dom.querySelector("h1");
	const ogTitle = dom.querySelector("meta[property='og:title']");
	const title = ((h1 ? h1.textContent : "") || getAttrSafe(ogTitle, "content") || "Untitled").trim();

	if (!isAllowedGayMale(title, clean)) {
		throw new ScriptException("Filtered out non-gay-male content.");
	}

	const sources = [];
	const seenUrls = {};
	const hlsMatches = html.match(/https?:\/\/[^"'\\\s<>]+\.m3u8[^"'\\\s<>]*/gi) || [];
	const mp4Matches = html.match(/https?:\/\/[^"'\\\s<>]+\.mp4[^"'\\\s<>]*/gi) || [];

	for (const raw of hlsMatches) {
		const streamUrl = raw.replace(/\\u002F/g, "/").replace(/\\\//g, "/");
		if (seenUrls[streamUrl]) continue;
		seenUrls[streamUrl] = true;
		sources.push(new HLSSource({
			name: "HLS",
			url: streamUrl,
			duration: 0,
			priority: sources.length === 0,
			requestModifier: { headers: { "Referer": clean, "User-Agent": headers["User-Agent"] } }
		}));
	}

	for (const raw of mp4Matches) {
		const mp4Url = raw.replace(/\\u002F/g, "/").replace(/\\\//g, "/");
		if (seenUrls[mp4Url] || mp4Url.includes("/preview/") || mp4Url.includes("/pv/")) continue;
		seenUrls[mp4Url] = true;
		sources.push(new VideoUrlSource({
			name: "MP4",
			url: mp4Url,
			duration: 0,
			priority: sources.length === 0,
			requestModifier: { headers: { "Referer": clean, "User-Agent": headers["User-Agent"] } }
		}));
	}

	if (sources.length === 0) {
		throw new ScriptException("No playable video streams found on BoyfriendTV page.");
	}

	const ogThumb = dom.querySelector("meta[property='og:image']");
	const thumb = getAttrSafe(ogThumb, "content") || pickImage(dom.querySelector("video"));

	return new PlatformVideoDetails({
		id: new PlatformID(PLATFORM, extractVideoId(clean), config.id),
		name: title,
		thumbnails: new Thumbnails(thumb ? [new Thumbnail(thumb, 0)] : []),
		author: new PlatformAuthorLink(new PlatformID(PLATFORM, PLATFORM, config.id), PLATFORM, URL_BASE + HOME_PATH, ""),
		datetime: undefined,
		duration: 0,
		viewCount: 0,
		url: clean,
		isLive: false,
		description: "",
		video: new VideoSourceDescriptor(sources)
	});
};

log("LOADED");
