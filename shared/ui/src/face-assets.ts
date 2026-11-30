// 助理头像用的 12 张空白脸底图：id → 本 app 的 `src/assets/portraits/*.webp`。
// 脸框标定在 shared/components 的 agent-face-portraits.ts。
//
// 本文件是主应用的**资源注册模块**（文件资源随主应用入包）：只把图注册进
// asset-registry，组件一律经 `asset-registry.ts` 的 facePortrait 读（跨目录
// 宿主如组件画廊用 data: URL 注册，见 asset-registry.ts 头注）。App.tsx 顶部
// 引一次本文件即生效。

import type { ImageAsset } from "nsgo"
import type { FaceId } from "../../components/src/kit/agent-face-portraits"
import { setFaceImages } from "./asset-registry"

import monalisa from "./assets/portraits/Monalisa.webp";
import napoleon from "./assets/portraits/Napoleon.webp";
import vangogh from "./assets/portraits/Vangogh.webp";
import zeus from "./assets/portraits/Zeus.webp";
import beethoven from "./assets/portraits/Beethoven.webp";
import columbus from "./assets/portraits/Columbus.webp";
import davinci from "./assets/portraits/Davinci.webp";
import descartes from "./assets/portraits/Descartes.webp";
import einstein from "./assets/portraits/Einstein.webp";
import joan from "./assets/portraits/Joan-of-arc.webp";
import lincoln from "./assets/portraits/Lincoln.webp";
import meisje from "./assets/portraits/Meisje.webp";

const FACE_IMAGES: Record<FaceId, ImageAsset> = {
	monalisa,
	napoleon,
	vangogh,
	zeus,
	beethoven,
	columbus,
	davinci,
	descartes,
	einstein,
	joan,
	lincoln,
	meisje,
};

setFaceImages(FACE_IMAGES);
