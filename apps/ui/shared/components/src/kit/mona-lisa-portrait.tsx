// MonaLisaPortrait — procedural TSX/Canvas recreation of the blank-face Mona Lisa portrait.
//
// Drawn in a 512x512 logical coordinate space and scaled smoothly to any `size`, matching
// the normalized face bounding box [0.1484, 0.2148, 0.5273, 0.5352] used by AgentFace.

import { Canvas, type CanvasRenderingContext2D } from "nsgo";
import type { AgentFacePortrait } from "./agent-face";
import { FACE_BY_ID } from "./agent-face-portraits";

const LOGICAL = 512;

/** Draw the procedural Mona Lisa blank-face portrait onto a 2D canvas context. */
export function drawMonaLisaPortrait(
	cx: CanvasRenderingContext2D,
	box: { width: number; height: number },
) {
	cx.clearRect(0, 0, box.width, box.height);
	cx.save();
	cx.scale(box.width / LOGICAL, box.height / LOGICAL);

	// -----------------------------------------------------------------------
	// 1. Back hair dome & deep dark right-side hair mass
	// -----------------------------------------------------------------------
	cx.save();
	cx.beginPath();
	cx.moveTo(86, 134);
	// Crown dome
	cx.bezierCurveTo(118, 66, 186, 36, 258, 36);
	cx.bezierCurveTo(336, 36, 404, 72, 434, 148);
	// Right back hair drape sweeping outward
	cx.bezierCurveTo(458, 210, 476, 286, 496, 354);
	cx.bezierCurveTo(504, 382, 488, 412, 456, 422);
	// Bottom edge across under-chin hair bed
	cx.bezierCurveTo(418, 434, 368, 436, 316, 434);
	cx.bezierCurveTo(256, 442, 188, 436, 132, 420);
	cx.bezierCurveTo(72, 420, 20, 398, 26, 344);
	cx.bezierCurveTo(26, 270, 46, 194, 86, 134);
	cx.closePath();

	const backHairGrad = cx.createLinearGradient(80, 40, 490, 410);
	backHairGrad.addColorStop(0, "#4b2e1d");
	backHairGrad.addColorStop(0.42, "#382116");
	backHairGrad.addColorStop(0.75, "#281915");
	backHairGrad.addColorStop(1, "#2f221f");
	cx.fillStyle = backHairGrad;
	cx.fill();

	// Subtle cool rim-light along the upper-right outer silhouette
	cx.save();
	cx.clip();
	const rimGrad = cx.createRadialGradient(468, 175, 18, 430, 195, 220);
	rimGrad.addColorStop(0, "rgba(182, 166, 162, 0.30)");
	rimGrad.addColorStop(0.45, "rgba(130, 114, 110, 0.12)");
	rimGrad.addColorStop(1, "rgba(40, 26, 22, 0)");
	cx.fillStyle = rimGrad;
	cx.fillRect(0, 0, LOGICAL, LOGICAL);

	// Warm top-left crown glow
	const crownGlow = cx.createRadialGradient(184, 84, 14, 198, 96, 145);
	crownGlow.addColorStop(0, "rgba(138, 92, 56, 0.55)");
	crownGlow.addColorStop(0.6, "rgba(92, 56, 34, 0.22)");
	crownGlow.addColorStop(1, "rgba(56, 33, 22, 0)");
	cx.fillStyle = crownGlow;
	cx.fillRect(0, 0, LOGICAL, LOGICAL);
	cx.restore();
	cx.restore();

	// -----------------------------------------------------------------------
	// 2. Blank rounded face cushion (matches face box [0.1484, 0.2148, 0.5273, 0.5352])
	// -----------------------------------------------------------------------
	cx.save();
	cx.beginPath();
	// Start at center widow's peak
	cx.moveTo(222, 106);
	// Upper-left forehead curving into left cheek
	cx.bezierCurveTo(186, 132, 128, 132, 102, 172);
	cx.bezierCurveTo(84, 200, 74, 244, 76, 294);
	// Soft plump lower-left cheek & chin
	cx.bezierCurveTo(78, 352, 122, 386, 196, 392);
	cx.bezierCurveTo(268, 398, 326, 384, 356, 338);
	// Right cheek rising back into hairline
	cx.bezierCurveTo(374, 308, 372, 246, 352, 196);
	cx.bezierCurveTo(334, 154, 282, 134, 244, 124);
	cx.bezierCurveTo(232, 120, 226, 114, 222, 106);
	cx.closePath();

	// Primary 3D skin radial gradient (soft light from upper-left)
	const skinGrad = cx.createRadialGradient(196, 198, 28, 224, 258, 215);
	skinGrad.addColorStop(0, "#fff0cc");
	skinGrad.addColorStop(0.42, "#ffe3b0");
	skinGrad.addColorStop(0.74, "#f3c78d");
	skinGrad.addColorStop(0.92, "#dfa468");
	skinGrad.addColorStop(1, "#c8864c");
	cx.fillStyle = skinGrad;
	cx.fill();

	// Clip inside face for subtle 3D ambient occlusion & warm shading
	cx.save();
	cx.clip();

	// Lower-right jaw & cheek shadow
	const jawShadow = cx.createRadialGradient(352, 352, 16, 336, 336, 180);
	jawShadow.addColorStop(0, "rgba(176, 104, 52, 0.42)");
	jawShadow.addColorStop(0.55, "rgba(196, 126, 68, 0.16)");
	jawShadow.addColorStop(1, "rgba(255, 228, 180, 0)");
	cx.fillStyle = jawShadow;
	cx.fillRect(60, 96, 330, 315);

	// Soft hairline shadow along top-left & right edge
	const hairlineShadow = cx.createLinearGradient(92, 112, 146, 178);
	hairlineShadow.addColorStop(0, "rgba(146, 86, 44, 0.36)");
	hairlineShadow.addColorStop(0.5, "rgba(176, 112, 62, 0.10)");
	hairlineShadow.addColorStop(1, "rgba(255, 232, 188, 0)");
	cx.fillStyle = hairlineShadow;
	cx.fillRect(60, 96, 330, 315);

	// Right-temple hair cast shadow onto cheek
	const rightCast = cx.createLinearGradient(372, 230, 312, 255);
	rightCast.addColorStop(0, "rgba(128, 68, 32, 0.38)");
	rightCast.addColorStop(0.6, "rgba(164, 96, 48, 0.10)");
	rightCast.addColorStop(1, "rgba(255, 228, 180, 0)");
	cx.fillStyle = rightCast;
	cx.fillRect(280, 120, 110, 270);

	// Bottom-left gentle rim bounce
	const chinBounce = cx.createRadialGradient(132, 344, 8, 142, 340, 88);
	chinBounce.addColorStop(0, "rgba(255, 246, 222, 0.32)");
	chinBounce.addColorStop(1, "rgba(255, 246, 222, 0)");
	cx.fillStyle = chinBounce;
	cx.fillRect(60, 250, 180, 160);

	cx.restore();
	cx.restore();

	// -----------------------------------------------------------------------
	// 3. Left cascading wavy curls (sunlit chestnut-brown)
	// -----------------------------------------------------------------------
	cx.save();
	cx.beginPath();
	// Start near left crown/temple
	cx.moveTo(154, 128);
	// Inner edge hugging left side of face
	cx.bezierCurveTo(116, 142, 94, 176, 84, 226);
	cx.bezierCurveTo(74, 272, 74, 316, 94, 356);
	cx.bezierCurveTo(110, 384, 134, 400, 134, 412);
	// Plump bottom curls on viewer's left
	cx.bezierCurveTo(132, 426, 108, 434, 86, 424);
	cx.bezierCurveTo(68, 428, 34, 426, 20, 404);
	// Outer wavy S-curves rising up the left side
	cx.bezierCurveTo(4, 384, 6, 354, 24, 336);
	cx.bezierCurveTo(4, 316, 4, 282, 28, 260);
	cx.bezierCurveTo(18, 232, 24, 194, 52, 168);
	cx.bezierCurveTo(64, 146, 98, 120, 154, 128);
	cx.closePath();

	const leftCurlGrad = cx.createLinearGradient(12, 160, 128, 415);
	leftCurlGrad.addColorStop(0, "#6d452a");
	leftCurlGrad.addColorStop(0.35, "#593620");
	leftCurlGrad.addColorStop(0.7, "#4d2e1b");
	leftCurlGrad.addColorStop(1, "#3b2315");
	cx.fillStyle = leftCurlGrad;
	cx.fill();

	// Clip inside left curls to paint 3D wave crests & valleys
	cx.save();
	cx.clip();

	// Wave 1 highlight (upper temple)
	const lw1 = cx.createRadialGradient(54, 198, 6, 58, 202, 48);
	lw1.addColorStop(0, "rgba(164, 114, 72, 0.78)");
	lw1.addColorStop(0.6, "rgba(126, 82, 48, 0.30)");
	lw1.addColorStop(1, "rgba(75, 45, 28, 0)");
	cx.fillStyle = lw1;
	cx.fillRect(0, 140, 140, 120);

	// Wave 2 highlight (mid cheek)
	const lw2 = cx.createRadialGradient(34, 292, 6, 42, 292, 52);
	lw2.addColorStop(0, "rgba(156, 106, 66, 0.72)");
	lw2.addColorStop(0.6, "rgba(116, 74, 44, 0.28)");
	lw2.addColorStop(1, "rgba(68, 40, 24, 0)");
	cx.fillStyle = lw2;
	cx.fillRect(0, 230, 130, 120);

	// Wave 3 highlight (lower curl)
	const lw3 = cx.createRadialGradient(36, 372, 6, 44, 372, 54);
	lw3.addColorStop(0, "rgba(148, 98, 60, 0.65)");
	lw3.addColorStop(0.6, "rgba(104, 66, 38, 0.25)");
	lw3.addColorStop(1, "rgba(60, 34, 20, 0)");
	cx.fillStyle = lw3;
	cx.fillRect(0, 315, 140, 120);

	// Inner shadow groove separating curls from face edge
	const leftGroove = cx.createLinearGradient(88, 250, 56, 265);
	leftGroove.addColorStop(0, "rgba(38, 20, 12, 0.52)");
	leftGroove.addColorStop(1, "rgba(38, 20, 12, 0)");
	cx.fillStyle = leftGroove;
	cx.fillRect(40, 140, 80, 290);

	cx.restore();
	cx.restore();

	// -----------------------------------------------------------------------
	// 4. Right cascading wavy curls (framing right cheek + twin lower curls)
	// -----------------------------------------------------------------------
	cx.save();
	cx.beginPath();
	// Start from center part sweeping across right forehead
	cx.moveTo(222, 104);
	cx.bezierCurveTo(258, 120, 314, 134, 342, 174);
	// Inner edge hugging right cheek with gentle wave indentations
	cx.bezierCurveTo(356, 198, 348, 230, 360, 260);
	cx.bezierCurveTo(370, 286, 364, 316, 346, 344);
	cx.bezierCurveTo(334, 366, 340, 392, 318, 406);
	// Twin plump bottom curls hanging slightly below chin
	cx.bezierCurveTo(300, 418, 304, 446, 330, 448);
	cx.bezierCurveTo(352, 450, 362, 434, 368, 434);
	cx.bezierCurveTo(378, 448, 404, 450, 420, 434);
	cx.bezierCurveTo(436, 418, 436, 390, 422, 368);
	// Outer right curl waves rising up
	cx.bezierCurveTo(442, 342, 442, 304, 422, 278);
	cx.bezierCurveTo(438, 250, 436, 212, 412, 184);
	cx.bezierCurveTo(388, 140, 326, 106, 242, 96);
	cx.closePath();

	const rightCurlGrad = cx.createLinearGradient(320, 140, 438, 435);
	rightCurlGrad.addColorStop(0, "#4f301e");
	rightCurlGrad.addColorStop(0.5, "#3e2416");
	rightCurlGrad.addColorStop(1, "#2a1810");
	cx.fillStyle = rightCurlGrad;
	cx.fill();

	// Clip inside right curls to add 3D volume highlights & wave grooves
	cx.save();
	cx.clip();

	// Highlight on upper-right wave
	const rw1 = cx.createRadialGradient(384, 216, 5, 386, 218, 46);
	rw1.addColorStop(0, "rgba(128, 84, 52, 0.58)");
	rw1.addColorStop(0.6, "rgba(86, 54, 32, 0.22)");
	rw1.addColorStop(1, "rgba(42, 24, 16, 0)");
	cx.fillStyle = rw1;
	cx.fillRect(330, 160, 110, 120);

	// Highlight on mid-right wave
	const rw2 = cx.createRadialGradient(392, 312, 5, 392, 314, 48);
	rw2.addColorStop(0, "rgba(122, 78, 48, 0.55)");
	rw2.addColorStop(0.6, "rgba(82, 50, 30, 0.20)");
	rw2.addColorStop(1, "rgba(42, 24, 16, 0)");
	cx.fillStyle = rw2;
	cx.fillRect(330, 255, 115, 120);

	// Highlight on twin lower curls
	const rw3 = cx.createRadialGradient(336, 418, 4, 338, 420, 36);
	rw3.addColorStop(0, "rgba(124, 80, 48, 0.58)");
	rw3.addColorStop(1, "rgba(42, 24, 16, 0)");
	cx.fillStyle = rw3;
	cx.fillRect(295, 380, 85, 75);

	const rw4 = cx.createRadialGradient(392, 414, 4, 394, 416, 38);
	rw4.addColorStop(0, "rgba(116, 74, 46, 0.54)");
	rw4.addColorStop(1, "rgba(42, 24, 16, 0)");
	cx.fillStyle = rw4;
	cx.fillRect(352, 375, 90, 80);

	// Deep shadow crease separating the two lower curls
	cx.beginPath();
	cx.moveTo(366, 360);
	cx.bezierCurveTo(362, 388, 364, 416, 368, 438);
	cx.strokeStyle = "rgba(24, 12, 8, 0.55)";
	cx.lineWidth = 5;
	cx.lineCap = "round";
	cx.stroke();

	cx.restore();
	cx.restore();

	// -----------------------------------------------------------------------
	// 5. Center hair part highlight
	// -----------------------------------------------------------------------
	cx.save();
	cx.beginPath();
	cx.moveTo(222, 106);
	cx.quadraticCurveTo(228, 84, 246, 62);
	const partGrad = cx.createLinearGradient(222, 106, 246, 62);
	partGrad.addColorStop(0, "rgba(255, 224, 174, 0.85)");
	partGrad.addColorStop(0.55, "rgba(182, 126, 82, 0.48)");
	partGrad.addColorStop(1, "rgba(92, 56, 34, 0)");
	cx.strokeStyle = partGrad;
	cx.lineWidth = 4.5;
	cx.lineCap = "round";
	cx.stroke();
	cx.restore();

	// -----------------------------------------------------------------------
	// 6. Signature translucent Mona Lisa forehead veil / headband
	// -----------------------------------------------------------------------
	cx.save();
	cx.beginPath();
	// Top edge of ribbon sweeping left-to-right across upper crown
	cx.moveTo(76, 134);
	cx.bezierCurveTo(138, 92, 224, 78, 316, 98);
	cx.bezierCurveTo(390, 116, 444, 166, 470, 246);
	cx.lineTo(484, 304);
	// Bottom edge of ribbon
	cx.lineTo(470, 294);
	cx.bezierCurveTo(444, 198, 388, 138, 310, 118);
	cx.bezierCurveTo(222, 98, 140, 110, 74, 148);
	cx.closePath();

	const bandGrad = cx.createLinearGradient(76, 120, 470, 260);
	bandGrad.addColorStop(0, "rgba(154, 112, 78, 0.62)");
	bandGrad.addColorStop(0.35, "rgba(182, 138, 102, 0.56)");
	bandGrad.addColorStop(0.68, "rgba(148, 110, 82, 0.46)");
	bandGrad.addColorStop(1, "rgba(118, 94, 82, 0.34)");
	cx.fillStyle = bandGrad;
	cx.fill();

	// Crisp subtle upper sheen edge on the ribbon
	cx.beginPath();
	cx.moveTo(78, 134);
	cx.bezierCurveTo(138, 92, 224, 78, 316, 98);
	cx.bezierCurveTo(390, 116, 444, 166, 470, 246);
	cx.strokeStyle = "rgba(224, 186, 152, 0.24)";
	cx.lineWidth = 2;
	cx.stroke();
	cx.restore();

	cx.restore();
}

/** Standalone TSX component rendering the procedural Mona Lisa blank-face portrait. */
export function MonaLisaPortrait(props: { size?: number } = {}) {
	const size = props.size ?? 320;
	return (
		<Canvas
			style={{ width: size, height: size }}
			draw={drawMonaLisaPortrait}
		/>
	);
}

/** Ready-to-use AgentFacePortrait entry backed by `<MonaLisaPortrait />`. */
export const MONA_LISA_TSX_PORTRAIT: AgentFacePortrait = {
	label: "Mona Lisa (TSX)",
	face: FACE_BY_ID.monalisa.face,
	render: (size) => <MonaLisaPortrait size={size} />,
};
