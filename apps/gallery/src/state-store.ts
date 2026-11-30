// 画廊浏览位置持久化：退出重开时恢复上一次查看的标签、条目与视图配置。
// 使用 `nsh` 的 `Storage`（跨启动保留，异步读写）；读写异常静默回退默认态，不阻塞首屏。

import { Storage } from "nsgo";
import type { GalleryTab } from "./TitleBar";
import type { Preview } from "./nav";
import type { PageViewport } from "./screens";

export const GALLERY_STATE_KEY = "pally.gallery.last_view";

export interface GallerySessionState {
	/** 快照格式版本。 */
	v: 1;
	tab: GalleryTab;
	compId: string;
	cardId: string;
	pageId: string;
	pageViewport: PageViewport;
	archId: string;
	preview: Preview;
	canvasBg: string;
	scheme: "light" | "dark";
}

const VALID_TABS: readonly GalleryTab[] = ["components", "cards", "pages", "architecture"];

function isTab(v: unknown): v is GalleryTab {
	return typeof v === "string" && (VALID_TABS as readonly string[]).includes(v);
}

function isPreview(v: unknown): v is Preview {
	return v === "desktop" || v === "mobile";
}

function isScheme(v: unknown): v is "light" | "dark" {
	return v === "light" || v === "dark";
}

/** 读取上次退出时保存的浏览快照；无记录、格式损坏或存储不可用时返回 null。 */
export async function loadGalleryState(): Promise<Partial<GallerySessionState> | null> {
	try {
		const raw = await Storage.getItem(GALLERY_STATE_KEY);
		if (!raw) return null;
		const parsed: unknown = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object") return null;
		const obj = parsed as Record<string, unknown>;
		const out: Partial<GallerySessionState> = {};
		if (isTab(obj.tab)) out.tab = obj.tab;
		if (typeof obj.compId === "string" && obj.compId.length > 0) out.compId = obj.compId;
		if (typeof obj.cardId === "string" && obj.cardId.length > 0) out.cardId = obj.cardId;
		if (typeof obj.pageId === "string" && obj.pageId.length > 0) out.pageId = obj.pageId;
		if (isPreview(obj.pageViewport)) out.pageViewport = obj.pageViewport;
		if (typeof obj.archId === "string") out.archId = obj.archId;
		if (isPreview(obj.preview)) out.preview = obj.preview;
		if (typeof obj.canvasBg === "string") out.canvasBg = obj.canvasBg;
		if (isScheme(obj.scheme)) out.scheme = obj.scheme;
		return out;
	} catch {
		return null;
	}
}

/** 写入当前浏览快照；存储异常静默忽略。 */
export function saveGalleryState(state: GallerySessionState): Promise<void> {
	return Storage.setItem(GALLERY_STATE_KEY, JSON.stringify(state)).catch(() => {});
}
